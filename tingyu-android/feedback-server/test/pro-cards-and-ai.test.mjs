import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { hash } from '../src/security.mjs';
import { fixture } from './harness.mjs';
import worker from '../src/index.mjs';
import { redeemProCard, recoverProAccount, getProStatus, unbindProDevice, normalizeCardCode } from '../src/proCards.mjs';
import { handleAiTunerRequest } from '../src/aiTuner.mjs';
import { createAdminProCardsBatch, listAdminProCards, getAdminProOverview, adjustAdminProAccount, mutateAdminProCardStatus, updateAdminProAiConfig } from '../src/proAdmin.mjs';
import { adminPage, adminScript } from '../src/ui.mjs';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

async function createSignedDevice(installId) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const spki = Buffer.from(await crypto.subtle.exportKey('spki', kp.publicKey)).toString('base64');
    async function signDer(payload) {
        const sigBytes = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(payload)));
        const derInt = b => {
            let i = 0; while (i < b.length - 1 && b[i] === 0) i++;
            const slice = b[i] & 0x80 ? Uint8Array.from([0, ...b.slice(i)]) : b.slice(i);
            return Uint8Array.from([0x02, slice.length, ...slice]);
        };
        const r = derInt(sigBytes.slice(0, 32)), s = derInt(sigBytes.slice(32));
        return Buffer.from([0x30, r.length + s.length, ...r, ...s]).toString('base64');
    }
    return {
        installId,
        spki,
        async redemption(code, redeemRequestId = randomUUID(), appVersionCode) {
            const redeemProof = await signDer(`redeem|${installId}|${normalizeCardCode(code)}|${redeemRequestId}`);
            return new Request('https://feedback.20262000.xyz/api/pro/redeem', {
                method: 'POST', body: JSON.stringify({code, installId, publicKeySpki: spki, redeemRequestId, redeemProof, appVersionCode}),
            });
        },
        async signReq(path, bodyObj, deviceToken, overrides = {}) {
            const raw = JSON.stringify({ ...bodyObj, installId });
            const ts = overrides.ts ?? Date.now();
            const nonce = overrides.nonce ?? `n_${Math.random().toString(36).slice(2, 14)}`;
            const bodySha = await hash(raw);
            const canonical = `POST|${path}|${installId}|${ts}|${nonce}|${bodySha}`;
            const origin = overrides.origin ?? 'https://feedback.20262000.xyz';
            return new Request(`${origin}${path}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Pro-Token': deviceToken,
                    'X-Pro-Timestamp': String(ts),
                    'X-Pro-Nonce': nonce,
                    'X-Pro-Signature': await signDer(canonical),
                },
                body: raw,
            });
        },
    };
}

test('统一兑换原子提交，首次响应丢失可重放，同设备并发续期，且历史只对原账户开放', async () => {
    const f = fixture();
    const make = async (cardType, quantity, aiCallsGrant = 0) => {
        const req = new Request('https://test.invalid/api/admin/pro/cards/batch', {
            method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({cardType, quantity, aiCallsGrant, durationDays:30}),
        });
        return (await (await createAdminProCardsBatch(req, f.env, 'admin')).json()).codes;
    };
    const [hifi] = await make('hifi_lifetime', 1);
    const [monthA, monthB, monthExpired] = await make('monthly', 3, 4);
    const [topup] = await make('ai_topup', 1, 6);
    const device = await createSignedDevice(randomUUID());
    const another = await createSignedDevice(randomUUID());
    const key = randomUUID();

    f.sql.exec(`CREATE TRIGGER abort_device_binding BEFORE INSERT ON pro_devices
        BEGIN SELECT RAISE(ABORT, 'injected rollback'); END`);
    await assert.rejects(redeemProCard(await device.redemption(hifi, key), f.env), /injected rollback/);
    f.sql.exec('DROP TRIGGER abort_device_binding');
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_accounts').get().n, 0);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM pro_cards WHERE status='redeemed'").get().n, 0);

    const redemptionPath = '/api/pro/redemptions/redeem';
    const noProof = await f.call(redemptionPath, {method:'POST',
        body:JSON.stringify({code:hifi,installId:device.installId,publicKeySpki:device.spki})});
    assert.equal((await noProof.json()).code, 'device_proof_invalid');
    const attempt = async (card, owner = device, requestId) => {
        const request = await owner.redemption(card, requestId);
        return (await f.call(redemptionPath, {method:'POST',body:await request.text()})).json();
    };
    const [first, repeated] = await Promise.all([attempt(hifi, device, key), attempt(hifi, device, key)]);
    assert.equal(first.deviceToken, repeated.deviceToken);
    assert.equal(first.recoveryCode, repeated.recoveryCode);
    assert.equal(Number(first.replayed === true) + Number(repeated.replayed === true), 1);
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_accounts').get().n, 1);
    assert.equal((await attempt(hifi, another)).code, 'card_already_used');
    assert.equal((await attempt(topup, another)).code, 'topup_requires_pro_account');

    const [a, b] = await Promise.all([attempt(monthA), attempt(monthB)]);
    assert.equal(a.ok && b.ok, true);
    const topped = await attempt(topup);
    assert.equal(topped.receipt.aiCallsGranted, 6);
    assert.equal(topped.entitlement.aiCallsRemaining, 14);
    assert.equal(topped.entitlement.hifiIsLifetime, true);
    assert.ok(topped.entitlement.proExpiresAt >= Date.now() + 59 * 86400_000);
    assert.equal((await attempt(topup)).entitlement.aiCallsRemaining, 14);
    f.sql.prepare('UPDATE pro_cards SET expires_at=1 WHERE code_hint=?').run(monthExpired.slice(-4));
    assert.equal((await attempt(monthExpired)).code, 'card_expired');

    const historyPath = '/api/pro/redemptions';
    const history = await device.signReq(historyPath, {}, first.deviceToken);
    const list = await (await f.call(historyPath, {method:'POST', headers:history.headers, body:await history.text()})).json();
    assert.equal(list.receipts.length, 4);
    assert.equal(list.receipts.every(row => row.result === 'redeemed' && row.redeemedAt > 0), true);
    assert.equal(JSON.stringify(list).includes(hifi), false);
    const denied = await another.signReq(historyPath, {}, first.deviceToken);
    assert.equal((await f.call(historyPath, {method:'POST', headers:denied.headers, body:await denied.text()})).status, 403);
});

test('卡密全生命周期：生成脱敏、兑换、续期、补充卡、防并发双花、撤销与换机恢复（独立于内测）', async () => {
    const { env: fixtureEnv, sql } = fixture();
    sql.exec("UPDATE ai_tuner_config SET value='true' WHERE key='ai_enabled'; UPDATE ai_tuner_config SET value='public_pro' WHERE key='ai_service_mode'; UPDATE ai_tuner_config SET value='true' WHERE key='public_pro_ai_enabled'");
    const env = { ...fixtureEnv, FEEDBACK_ADMIN_TOKEN: 'admin_test_token_123456', FEEDBACK_READ_TOKEN: 'read_test_token_123456', PRO_CARD_PEPPER: 'pro_pepper_test' };

    // 0. 体验卡默认不包含云端 AI 额度（aiCallsGrant 默认 0）
    const genTrial = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardType: 'trial', quantity: 1 }),
    }), env, 'admin')).json();
    const trialDev = await createSignedDevice('dddddddd-4444-4444-8444-444444444444');
    const trialRedeem = await (await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: genTrial.codes[0], installId: trialDev.installId, publicKeySpki: trialDev.spki }),
    }), env)).json();
    assert.equal(trialRedeem.ok, true);
    assert.equal(trialRedeem.entitlement.aiCallsRemaining, 0);

    // 1. 只读管理员无权生成卡密
    const readDeny = await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardType: 'monthly', quantity: 1 }),
    }), env, 'read');
    assert.equal(readDeny.status, 403);

    // 2. 生成月卡、AI补充卡、永久卡，且 D1 中不存明文卡密
    const genMonth = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardType: 'monthly', quantity: 2, durationDays: 30, aiCallsGrant: 10, maxDevices: 1 }),
    }), env, 'admin')).json();
    assert.equal(genMonth.codes.length, 2);
    for (const row of sql.prepare('SELECT * FROM pro_cards').all()) {
        assert.notEqual(row.code_hash, normalizeCardCode(genMonth.codes[0]));
        assert.ok([...genTrial.codes, ...genMonth.codes].some(c => c.slice(-4) === row.code_hint));
    }

    const genTopup = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardType: 'ai_topup', quantity: 1, aiCallsGrant: 5, aiTokensGrant: 4500, maxDevices: 1 }),
    }), env, 'admin')).json();

    // 3. 设备 A 并发兑换同一月卡：仅 1 次成功，第 2 次被拒绝
    const devA = await createSignedDevice('aaaaaaaa-1111-4111-8111-111111111111');
    const [r1, r2] = await Promise.all([
        redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: genMonth.codes[0], installId: devA.installId, publicKeySpki: devA.spki }),
        }), env),
        redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: genMonth.codes[0], installId: devA.installId, publicKeySpki: devA.spki }),
        }), env),
    ]);
    const j1 = await r1.json(), j2 = await r2.json();
    assert.equal(Number(j1.ok) + Number(j2.ok), 1);
    const activeRes = j1.ok ? j1 : j2;
    assert.equal(activeRes.entitlement.isPro, true);
    assert.equal(activeRes.entitlement.aiCallsRemaining, 10);
    assert.ok(activeRes.recoveryCode.startsWith('TYR-'));
    const origExpires = activeRes.entitlement.proExpiresAt;

    // 4. 兑换 AI 补充卡：增加 AI 次数但不改原 Pro 有效期
    const topupRes = await (await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: genTopup.codes[0], installId: devA.installId, publicKeySpki: devA.spki }),
    }), env)).json();
    assert.equal(topupRes.ok, true);
    assert.equal(topupRes.entitlement.aiCallsRemaining, 15);
    assert.equal(topupRes.entitlement.proExpiresAt, origExpires);

    // 5. 换机限制与解绑恢复：设备上限 1 台时设备 B 直接恢复被拒；设备 A 解绑后设备 B 恢复成功
    const devB = await createSignedDevice('bbbbbbbb-2222-4222-8222-222222222222');
    const recBlocked = await recoverProAccount(new Request('https://feedback.20262000.xyz/api/pro/recover', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recoveryCode: activeRes.recoveryCode, installId: devB.installId, publicKeySpki: devB.spki }),
    }), env);
    assert.equal(recBlocked.status, 409);

    const unbindRes = await (await unbindProDevice(await devA.signReq('/api/pro/unbind', {}, activeRes.deviceToken), env)).json();
    assert.equal(unbindRes.ok, true);

    const recOk = await (await recoverProAccount(new Request('https://feedback.20262000.xyz/api/pro/recover', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recoveryCode: activeRes.recoveryCode, installId: devB.installId, publicKeySpki: devB.spki }),
    }), env)).json();
    assert.equal(recOk.ok, true);
    assert.equal(recOk.entitlement.isPro, true);

    // 6. 撤销第 2 张卡密后不可再兑换
    const secondCard = Array.from(sql.prepare('SELECT * FROM pro_cards').all()).find(c => c.code_hint === genMonth.codes[1].slice(-4));
    await mutateAdminProCardStatus(env, secondCard.id, 'revoked', 'admin');
    const revokedRedeem = await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: genMonth.codes[1], installId: devB.installId, publicKeySpki: devB.spki }),
    }), env);
    assert.equal(revokedRedeem.status, 400);
});

test('第四阶段 AI Token 预算结算、超时不盲退防刷、紧急熔断与管理后台统计', async () => {
    const { env: fixtureEnv, sql } = fixture();
    sql.exec("UPDATE ai_tuner_config SET value='true' WHERE key='ai_enabled'; UPDATE ai_tuner_config SET value='public_pro' WHERE key='ai_service_mode'; UPDATE ai_tuner_config SET value='true' WHERE key='public_pro_ai_enabled'");
    const env = {
        ...fixtureEnv,
        FEEDBACK_ADMIN_TOKEN: 'admin_test_token_123456',
        FEEDBACK_READ_TOKEN: 'read_test_token_123456',
        PRO_CARD_PEPPER: 'pro_pepper_test',
        AI_TUNER_ENABLED: 'true',
        DOUBAO_API_KEY: 'ark-secret-never-leaked',
    };

    const batch = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardType: 'lifetime', quantity: 1, aiCallsGrant: 5, aiTokensGrant: 5000 }),
    }), env, 'admin')).json();

    const dev = await createSignedDevice('cccccccc-3333-4333-8333-333333333333');
    const redeemed = await (await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: batch.codes[0], installId: dev.installId, publicKeySpki: dev.spki }),
    }), env)).json();

    // 1. 正常调用按实际 usage 结算（420 tokens 替换预留 900 tokens）
    const okFetch = async () => new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ name: '夜色温润', explanation: '柔和高频并保留人声质感', gains: [-1, 0, 1, 1, 2, 2, 1, -1, -2, -3], effects: { width: 1.15, space: 0.2, noise: 0 } }) } }],
        usage: { prompt_tokens: 260, completion_tokens: 160, total_tokens: 420 },
    }), { status: 200 });

    const ai1 = await (await handleAiTunerRequest(await dev.signReq('/api/ai/tuner', {
        isPro: true,
        prompt: '夜晚听歌想温柔一点',
        idempotencyKey: 'pro-ai-0001',
    }, redeemed.deviceToken), env, okFetch)).json();
    assert.equal(ai1.ok, true);
    assert.equal(ai1.usage.totalTokens, 420);
    assert.equal(ai1.remainingQuota, 4);

    // 2. 上游超时后不可盲目退还额度（防止超时循环刷 Token）
    const timeoutFetch = async () => { throw new Error('network timeout'); };
    const aiTimeout = await handleAiTunerRequest(await dev.signReq('/api/ai/tuner', {
        prompt: '再通透一点',
        idempotencyKey: 'pro-ai-0002',
    }, redeemed.deviceToken), env, timeoutFetch);
    assert.equal(aiTimeout.status, 504);

    const statusAfterTimeout = await (await getProStatus(await dev.signReq('/api/pro/status', {}, redeemed.deviceToken), env)).json();
    assert.equal(statusAfterTimeout.entitlement.aiCallsRemaining, 3);

    // 3. 紧急熔断后拒绝一切新请求
    await updateAdminProAiConfig(new Request('https://feedback.20262000.xyz/api/admin/pro/ai-config', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ circuitOpen: true }),
    }), env, 'admin');
    const circuitBlocked = await handleAiTunerRequest(await dev.signReq('/api/ai/tuner', {
        prompt: 'Livehouse',
        idempotencyKey: 'pro-ai-0003',
    }, redeemed.deviceToken), env, okFetch);
    assert.equal(circuitBlocked.status, 429);

    // 4. 管理后台统计不包含 API Key 且准确汇总 Token
    const ov = await (await getAdminProOverview(env, new URL('https://feedback.20262000.xyz/api/admin/pro/overview?fresh=1'))).json();
    assert.equal(ov.aiService.secretConfigured, true);
    assert.equal(JSON.stringify(ov).includes('ark-secret-never-leaked'), false);
    assert.equal(ov.aiService.metrics.todayInputTokens, 260);
    assert.equal(ov.aiService.metrics.todayOutputTokens, 160);
    assert.equal(ov.aiService.metrics.paidProTokens, 420);
    assert.equal(ov.aiService.metrics.internalTestTokens, 0);

    // 5. 内部测试卡：管理员生成、正常客户端兑换即获永久 Pro + internalTester + 自定义额度，且分开统计
    const genInternal = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'internal_test', quantity: 1, aiCallsGrant: 15, aiTokensGrant: 15000 }),
    }), env, 'admin')).json();
    const devInt = await createSignedDevice('eeeeeeee-5555-4555-8555-555555555555');
    const intRedeem = await (await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: genInternal.codes[0], installId: devInt.installId, publicKeySpki: devInt.spki }),
    }), env)).json();
    assert.equal(intRedeem.ok, true);
    assert.equal(intRedeem.entitlement.isLifetime, true);
    assert.equal(intRedeem.entitlement.isInternalTester, true);
    assert.equal(intRedeem.entitlement.aiCallsRemaining, 15);
    assert.equal(intRedeem.entitlement.hifiProActive, true);
    assert.equal(intRedeem.entitlement.entitlementScope, 'full_pro');
});

test('Hi-Fi Pro 独立卡密与全功能组合卡密：零 AI 额度隔离、与音效 Pro 叠加互不降级', async () => {
    const { env: fixtureEnv, sql } = fixture();
    sql.exec("UPDATE ai_tuner_config SET value='true' WHERE key='ai_enabled'; UPDATE ai_tuner_config SET value='public_pro' WHERE key='ai_service_mode'; UPDATE ai_tuner_config SET value='true' WHERE key='public_pro_ai_enabled'");
    const env = {
        ...fixtureEnv,
        FEEDBACK_ADMIN_TOKEN: 'admin_test_token_123456',
        FEEDBACK_READ_TOKEN: 'read_test_token_123456',
        PRO_CARD_PEPPER: 'pro_pepper_test',
        AI_TUNER_ENABLED: 'true',
        DOUBAO_API_KEY: 'ark-secret-never-leaked',
    };

    // 1. 生成 Hi-Fi Pro 永久卡（即使传入 aiCallsGrant 也会被强制归零）
    const genHifi = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'hifi_lifetime', quantity: 2, aiCallsGrant: 50 }),
    }), env, 'admin')).json();
    assert.equal(genHifi.ok, true);
    assert.equal(genHifi.entitlementScope, 'hifi_pro');
    assert.ok(genHifi.codes[0].startsWith('TYH-'));

    // 2. 设备 H 兑换 Hi-Fi Pro 永久卡：获得永久 Hi-Fi Pro，但 isPro(音效 Pro) 为 false，AI 额度为 0
    const devH = await createSignedDevice('ffffffff-6666-4666-8666-666666666666');
    const hifiRedeem = await (await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: genHifi.codes[0], installId: devH.installId, publicKeySpki: devH.spki }),
    }), env)).json();
    assert.equal(hifiRedeem.ok, true);
    assert.equal(hifiRedeem.entitlement.hifiProActive, true);
    assert.equal(hifiRedeem.entitlement.hifiIsLifetime, true);
    assert.equal(hifiRedeem.entitlement.isPro, false);
    assert.equal(hifiRedeem.entitlement.aiCallsRemaining, 0);
    assert.equal(hifiRedeem.entitlement.entitlementScope, 'hifi_pro');

    // 3. 仅拥有 Hi-Fi Pro 的设备调用云端 AI 调音被严格拦截（entitlement_required）
    const blockedAi = await handleAiTunerRequest(await devH.signReq('/api/ai/tuner', {
        prompt: '测试越权调用 AI',
        idempotencyKey: 'hifi-only-ai-001',
    }, hifiRedeem.deviceToken), env, async () => new Response('{}', { status: 200 }));
    assert.equal(blockedAi.status, 403);

    // 4. 同一设备继续兑换音效 Pro 月卡：叠加为 full_pro，保留永久 Hi-Fi Pro 且激活音效 Pro + AI 额度
    const genSoundMonth = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'monthly', quantity: 1, durationDays: 30, aiCallsGrant: 8 }),
    }), env, 'admin')).json();
    const soundRedeem = await (await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: genSoundMonth.codes[0], installId: devH.installId, publicKeySpki: devH.spki }),
    }), env)).json();
    assert.equal(soundRedeem.ok, true);
    assert.equal(soundRedeem.entitlement.isPro, true);
    assert.equal(soundRedeem.entitlement.hifiProActive, true);
    assert.equal(soundRedeem.entitlement.hifiIsLifetime, true);
    assert.equal(soundRedeem.entitlement.aiCallsRemaining, 8);
    assert.equal(soundRedeem.entitlement.entitlementScope, 'full_pro');

    // 5. 全功能组合卡 full_lifetime 一次性解锁音效 Pro + Hi-Fi Pro
    const genFull = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'full_lifetime', quantity: 1, aiCallsGrant: 20 }),
    }), env, 'admin')).json();
    assert.equal(genFull.entitlementScope, 'full_pro');
    assert.ok(genFull.codes[0].startsWith('TYF-'));
    const devF = await createSignedDevice('99999999-7777-4777-8777-777777777777');
    const fullRedeem = await (await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: genFull.codes[0], installId: devF.installId, publicKeySpki: devF.spki }),
    }), env)).json();
    assert.equal(fullRedeem.ok, true);
    assert.equal(fullRedeem.entitlement.isPro, true);
    assert.equal(fullRedeem.entitlement.isLifetime, true);
    assert.equal(fullRedeem.entitlement.hifiProActive, true);
    assert.equal(fullRedeem.entitlement.hifiIsLifetime, true);
    assert.equal(fullRedeem.entitlement.aiCallsRemaining, 20);
    assert.equal(fullRedeem.entitlement.entitlementScope, 'full_pro');
});

test('后台卡密拆分配置：Hi-Fi 月/年卡、全功能月卡、按权益范围筛选与批次备注回显', async () => {
    const { env: fixtureEnv } = fixture();
    const env = {
        ...fixtureEnv,
        FEEDBACK_ADMIN_TOKEN: 'admin_test_token_123456',
        FEEDBACK_READ_TOKEN: 'read_test_token_123456',
        PRO_CARD_PEPPER: 'pro_pepper_test',
    };

    const hifiMonth = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            cardType: 'hifi_monthly',
            entitlementScope: 'hifi_pro',
            validity: 'monthly',
            quantity: 2,
            durationDays: 30,
            aiCallsGrant: 99,
            maxDevices: 3,
            note: 'Hi-Fi 月卡批次',
        }),
    }), env, 'admin')).json();
    assert.equal(hifiMonth.ok, true);
    assert.equal(hifiMonth.cardType, 'hifi_monthly');
    assert.equal(hifiMonth.entitlementScope, 'hifi_pro');
    assert.equal(hifiMonth.durationDays, 30);
    assert.equal(hifiMonth.aiCallsGrant, 0);
    assert.equal(hifiMonth.maxDevices, 3);
    assert.ok(hifiMonth.codes[0].startsWith('TYH-'));

    const fullMonth = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            cardType: 'full_monthly',
            entitlementScope: 'full_pro',
            validity: 'monthly',
            quantity: 1,
            durationDays: 30,
            aiCallsGrant: 35,
            maxDevices: 4,
            note: '全功能月卡活动',
        }),
    }), env, 'admin')).json();
    assert.equal(fullMonth.ok, true);
    assert.equal(fullMonth.cardType, 'full_monthly');
    assert.equal(fullMonth.entitlementScope, 'full_pro');
    assert.equal(fullMonth.durationDays, 30);
    assert.equal(fullMonth.aiCallsGrant, 35);
    assert.ok(fullMonth.codes[0].startsWith('TYF-'));

    // Hi-Fi 年卡
    const hifiYear = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'hifi_yearly', quantity: 1, durationDays: 365 }),
    }), env, 'admin')).json();
    assert.equal(hifiYear.cardType, 'hifi_yearly');
    assert.equal(hifiYear.durationDays, 365);

    // 按 scope 与备注筛选
    const hifiList = await (await listAdminProCards(env, new URL('https://feedback.20262000.xyz/api/admin/pro/cards?scope=hifi_pro&q=' + encodeURIComponent('Hi-Fi 月卡批次')))).json();
    assert.equal(hifiList.total, 2);
    assert.equal(hifiList.items[0].note, 'Hi-Fi 月卡批次');

    const fullList = await (await listAdminProCards(env, new URL('https://feedback.20262000.xyz/api/admin/pro/cards?scope=full_pro&type=full_monthly'))).json();
    assert.equal(fullList.total, 1);
    assert.equal(fullList.items[0].ai_calls_grant, 35);

    // 兑换 full_monthly 验证双权益 + 35 次 AI + 有效期约 30 天
    const devM = await createSignedDevice('aaaaaaaa-1111-4111-8111-111111111111');
    const redeemed = await (await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: fullMonth.codes[0], installId: devM.installId, publicKeySpki: devM.spki }),
    }), env)).json();
    assert.equal(redeemed.ok, true);
    assert.equal(redeemed.entitlement.isPro, true);
    assert.equal(redeemed.entitlement.isLifetime, false);
    assert.equal(redeemed.entitlement.hifiProActive, true);
    assert.equal(redeemed.entitlement.hifiIsLifetime, false);
    assert.equal(redeemed.entitlement.aiCallsRemaining, 35);
    assert.equal(redeemed.entitlement.maxDevices, 4);

    // 管理员调整 maxDevices 与撤销音效 Pro 不误伤 Hi-Fi
    await adjustAdminProAccount(new Request(`https://feedback.20262000.xyz/api/admin/pro/accounts/${redeemed.entitlement.accountId}/adjust`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revokeSoundPro: true, maxDevices: 5 }),
    }), env, redeemed.entitlement.accountId, 'admin');
    const stAfter = await (await getProStatus(await devM.signReq('/api/pro/status', {}, redeemed.deviceToken), env)).json();
    assert.equal(stAfter.ok, true);
    assert.equal(stAfter.entitlement.isPro, false);
    assert.equal(stAfter.entitlement.hifiProActive, true);
    assert.equal(stAfter.entitlement.maxDevices, 5);
});

test('开发者控制台 UI 脚本语法与移动端卡密拆分构建器结构校验', () => {
    assert.doesNotThrow(() => new Function(adminScript), 'adminScript 必须通过 JS 语法校验');
    assert.equal(adminScript.includes('innerHTML'), false, 'CSP 要求禁止 innerHTML');
    assert.ok(adminPage.includes('id="pro-card-mode-group"'));
    assert.ok(adminPage.includes('id="perk-sound-pro"'));
    assert.ok(adminPage.includes('id="perk-hifi-pro"'));
    assert.ok(adminPage.includes('id="pro-card-validity-group"'));
    assert.ok(adminPage.includes('id="pro-card-ai-presets"'));
    assert.ok(adminPage.includes('id="pro-card-preview-box"'));
    assert.ok(adminPage.includes('id="pro-cards-scope-pills"'));
    assert.ok(adminPage.includes('id="pro-cards-status-pills"'));
    assert.ok(adminPage.includes('id="pro-adj-max-devices"'));
    assert.equal(adminPage.includes('id="pro-card-type"'), false, '应移除手机端难操作的大单选下拉框');
});

test('AI 调音与配色多节点故障转移热修复：进行中合并、旧版同 nonce 镜像容错、孤儿预占解冻与 waitUntil 结算', async () => {
    const { env: fixtureEnv, sql } = fixture();
    sql.exec("UPDATE ai_tuner_config SET value='true' WHERE key='ai_enabled'; UPDATE ai_tuner_config SET value='public_pro' WHERE key='ai_service_mode'; UPDATE ai_tuner_config SET value='true' WHERE key='public_pro_ai_enabled'");
    const env = {
        ...fixtureEnv,
        FEEDBACK_ADMIN_TOKEN: 'admin_test_token_123456',
        FEEDBACK_READ_TOKEN: 'read_test_token_123456',
        PRO_CARD_PEPPER: 'pro_pepper_test',
        AI_TUNER_ENABLED: 'true',
        DOUBAO_API_KEY: 'ark-secret-never-leaked',
        DOUBAO_MODEL_ID: 'doubao-seed-2-1-lite-260915',
    };

    const batch = await (await createAdminProCardsBatch(new Request('https://feedback.20262000.xyz/api/admin/pro/cards/batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cardType: 'lifetime', quantity: 1, aiCallsGrant: 5, aiTokensGrant: 10000 }),
    }), env, 'admin')).json();

    const dev = await createSignedDevice('eeeeeeee-5555-4555-8555-555555555555');
    const redeemed = await (await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: batch.codes[0], installId: dev.installId, publicKeySpki: dev.spki }),
    }), env)).json();
    assert.equal(redeemed.entitlement.aiCallsRemaining, 5);

    // 1. 并发极短间隔（< minCoalesceAgeMs）仍返回 409 rate_limited；超过合并阈值后（模拟客户端 6~8s 切换备用节点）等第一路落账并合并返回 200
    let releaseSlowTuner;
    let slowFetchCalls = 0;
    const slowTunerFetch = async () => {
        slowFetchCalls += 1;
        await new Promise(resolve => { releaseSlowTuner = resolve; });
        return new Response(JSON.stringify({
            choices: [{ message: { content: JSON.stringify({ name: '耳畔温润', explanation: '人声贴近自然且高频顺滑', gains: [1, 1, 0, 1, 2, 2, 1, 0, -1, -2], effects: { width: 1.1, space: 0.25, noise: 0 } }) } }],
            usage: { prompt_tokens: 180, completion_tokens: 120, total_tokens: 300 },
        }), { status: 200 });
    };

    const p1Req = await dev.signReq('/api/ai/tuner', { prompt: '人声就在面前', idempotencyKey: 'ait-coalesce-0001' }, redeemed.deviceToken);
    const p1Promise = handleAiTunerRequest(p1Req, env, slowTunerFetch, 'tuner', { coalesceWaitMs: 3000, minCoalesceAgeMs: 1500 });
    while (!releaseSlowTuner) await new Promise(r => setTimeout(r, 10));

    // 1a. 瞬时并发重复请求不等待、直接 409（保持现有防并发契约）
    const instantDupReq = await dev.signReq('/api/ai/tuner', { prompt: '人声就在面前', idempotencyKey: 'ait-coalesce-0001' }, redeemed.deviceToken);
    const instantDupRes = await handleAiTunerRequest(instantDupReq, env, slowTunerFetch, 'tuner', { coalesceWaitMs: 3000, minCoalesceAgeMs: 1500 });
    assert.equal(instantDupRes.status, 409);

    // 1b. 经过 80ms 后备用节点重试进来并启用 minCoalesceAgeMs=30，等第 1 路放行完成后直接拿到 200 结果且只扣 1 次
    await new Promise(r => setTimeout(r, 60));
    const mirrorReq = await dev.signReq('/api/ai/tuner', { prompt: '人声就在面前', idempotencyKey: 'ait-coalesce-0001' }, redeemed.deviceToken, { origin: 'https://tingyu-feedback-api.2473297053.workers.dev' });
    const mirrorPromise = handleAiTunerRequest(mirrorReq, env, slowTunerFetch, 'tuner', { coalesceWaitMs: 3000, minCoalesceAgeMs: 30 });
    setTimeout(() => releaseSlowTuner(), 120);

    const [p1Res, mirrorRes] = await Promise.all([p1Promise, mirrorPromise]);
    assert.equal(p1Res.status, 200);
    assert.equal(mirrorRes.status, 200);
    const p1Body = await p1Res.json();
    const mirrorBody = await mirrorRes.json();
    assert.equal(p1Body.recipe.name, '耳畔温润');
    assert.equal(mirrorBody.recipe.name, '耳畔温润');
    assert.equal(slowFetchCalls, 1);
    const st1 = await (await getProStatus(await dev.signReq('/api/pro/status', {}, redeemed.deviceToken), env)).json();
    assert.equal(st1.entitlement.aiCallsRemaining, 4);

    // 2. 旧版客户端多节点切换复用同一个 X-Pro-Nonce 与同一请求体：tuner/palette 允许幂等重放；篡改 body/新 key/非 AI 接口一律拒绝且不扣新额度
    const fixedTs = Date.now();
    const tunerMirrorNonce = 'mirror_tuner_nonce_12345';
    const tunerPayload = { prompt: '人声就在面前', idempotencyKey: 'ait-coalesce-0001' };
    await handleAiTunerRequest(
        await dev.signReq('/api/ai/tuner', tunerPayload, redeemed.deviceToken, { ts: fixedTs, nonce: tunerMirrorNonce }),
        env,
        slowTunerFetch,
    );
    const legacyMirrorReplay = await handleAiTunerRequest(
        await dev.signReq('/api/ai/tuner', tunerPayload, redeemed.deviceToken, { ts: fixedTs, nonce: tunerMirrorNonce, origin: 'https://tingyu-feedback-api.2473297053.workers.dev' }),
        env,
        slowTunerFetch,
    );
    assert.equal(legacyMirrorReplay.status, 200);
    assert.equal((await legacyMirrorReplay.json()).recipe.name, '耳畔温润');

    // 2a. 篡改请求体但复用同 nonce -> 409 pro_nonce_replayed
    const tamperedBodyReq = await dev.signReq('/api/ai/tuner', { prompt: '完全不同描述', idempotencyKey: 'ait-coalesce-0001' }, redeemed.deviceToken, { ts: fixedTs, nonce: tunerMirrorNonce });
    const tamperedRes = await handleAiTunerRequest(tamperedBodyReq, env, slowTunerFetch);
    assert.equal(tamperedRes.status, 409);

    // 2b. 即使先发出一个尚未落库成功的 idempotencyKey+nonce，fallback 复查不得借机触发新扣费
    const preUnseenNonce = 'mirror_new_charge_block_99';
    const preUnseenTs = Date.now();
    const seedOkStatus = await handleAiTunerRequest(
        await dev.signReq('/api/ai/tuner', { prompt: '新key首次失败回落测试', idempotencyKey: 'ait-fail-first-999' }, redeemed.deviceToken, { ts: preUnseenTs, nonce: preUnseenNonce }),
        env,
        async () => new Response('unauthorized', { status: 401 }),
    );
    assert.equal(seedOkStatus.status, 502);
    const fallbackAfterRefund = await handleAiTunerRequest(
        await dev.signReq('/api/ai/tuner', { prompt: '新key首次失败回落测试', idempotencyKey: 'ait-fail-first-999' }, redeemed.deviceToken, { ts: preUnseenTs, nonce: preUnseenNonce, origin: 'https://tingyu-feedback-api.2473297053.workers.dev' }),
        env,
        slowTunerFetch,
    );
    assert.equal(fallbackAfterRefund.status, 409);
    assert.equal(slowFetchCalls, 1);

    // 2c. 非 AI 路径（/api/pro/status）严禁复用同 nonce
    const statusNonce = 'status_once_nonce_123456';
    const statusTs = Date.now();
    const statusAttempt1 = await dev.signReq('/api/pro/status', {}, redeemed.deviceToken, { ts: statusTs, nonce: statusNonce });
    const statusRes1 = await getProStatus(statusAttempt1, env);
    assert.equal(statusRes1.status, 200);
    const nonAiReplay = await getProStatus(
        await dev.signReq('/api/pro/status', {}, redeemed.deviceToken, { ts: statusTs, nonce: statusNonce }),
        env,
    );
    assert.equal(nonAiReplay.status, 409);

    // 3. 超过 25s 的残留 reserved 孤儿行自动转 uncertain_billed，返回 504 (tuner) / 502 (palette) 解锁客户端，不卡死在 409
    const staleAt = Date.now() - 30_000;
    sql.prepare(
        `INSERT INTO ai_tuner_requests(idempotency_key, device_id, status, actor_type, model, estimated_cost_usd, created_at, updated_at)
         VALUES(?, ?, 'reserved', 'pro', 'doubao-seed-2-1-lite-260915', 0.0005, ?, ?)`,
    ).run('ait-stale-tuner-1', redeemed.entitlement.accountId, staleAt, staleAt);
    sql.prepare(
        `INSERT INTO ai_tuner_requests(idempotency_key, device_id, status, actor_type, model, estimated_cost_usd, created_at, updated_at)
         VALUES(?, ?, 'reserved', 'pro', 'doubao-seed-2-1-lite-260915', 0.0005, ?, ?)`,
    ).run('palette:pal-stale-1', redeemed.entitlement.accountId, staleAt, staleAt);

    const staleTunerRes = await handleAiTunerRequest(
        await dev.signReq('/api/ai/tuner', { prompt: '超时中断解锁测试', idempotencyKey: 'ait-stale-tuner-1' }, redeemed.deviceToken),
        env,
        slowTunerFetch,
        'tuner',
    );
    assert.equal(staleTunerRes.status, 504);
    assert.equal((await staleTunerRes.json()).code, 'upstream_failed');
    assert.equal(sql.prepare('SELECT status, error_code FROM ai_tuner_requests WHERE idempotency_key=?').get('ait-stale-tuner-1').status, 'uncertain_billed');

    const stalePaletteRes = await handleAiTunerRequest(
        await dev.signReq('/api/ai/palette', { prompt: '夜色霓虹', idempotencyKey: 'pal-stale-1' }, redeemed.deviceToken),
        env,
        slowTunerFetch,
        'palette',
    );
    assert.equal(stalePaletteRes.status, 502);
    assert.equal((await stalePaletteRes.json()).code, 'upstream_failed');
    assert.equal(sql.prepare('SELECT status, error_code FROM ai_tuner_requests WHERE idempotency_key=?').get('palette:pal-stale-1').status, 'uncertain_billed');

    // 4. worker.fetch 对 /api/ai/tuner 与 /api/ai/palette 注册 ctx.waitUntil，且 palette 镜像重试正常生效
    const origFetch = globalThis.fetch;
    try {
        globalThis.fetch = async (url) => {
            if (String(url).includes('ark.') || String(url).includes('volces') || String(url).includes('chat/completions')) {
                await new Promise(r => setTimeout(r, 30));
                if (url && globalThis.__nextAiKind === 'palette') {
                    return new Response(JSON.stringify({
                        choices: [{
                            message: {
                                content: JSON.stringify({
                                    palettes: [
                                        { name: '晨雾蓝调', description: '柔和低饱和的青蓝色系', primary: '#3A7AFE', secondary: '#80A9FF', accent: '#FFB86C' },
                                        { name: '暮光琥珀', description: '温暖松弛的日落暖调', primary: '#D97706', secondary: '#F59E0B', accent: '#10B981' },
                                        { name: '暗夜霓虹', description: '深邃高对比度的紫红撞色', primary: '#1E1B4B', secondary: '#EC4899', accent: '#22D3EE' },
                                    ],
                                }),
                            },
                        }],
                        usage: { prompt_tokens: 160, completion_tokens: 140, total_tokens: 300 },
                    }), { status: 200 });
                }
                return new Response(JSON.stringify({
                    choices: [{ message: { content: JSON.stringify({ name: '黑胶暖意', explanation: '暖厚顺滑不刺耳', gains: [1, 2, 1, 0, 1, 1, 0, -1, -2, -2], effects: { width: 1.05, space: 0.15, noise: 0 } }) } }],
                    usage: { prompt_tokens: 150, completion_tokens: 110, total_tokens: 260 },
                }), { status: 200 });
            }
            return origFetch(url);
        };

        const waitTasksTuner = [];
        globalThis.__nextAiKind = 'tuner';
        const wTunerRes = await worker.fetch(
            await dev.signReq('/api/ai/tuner', { prompt: '黑胶暖意一点', idempotencyKey: 'ait-worker-wt-1' }, redeemed.deviceToken),
            env,
            { waitUntil(p) { waitTasksTuner.push(p); } },
        );
        assert.equal(waitTasksTuner.length, 1);
        assert.equal(wTunerRes.status, 200);
        await Promise.all(waitTasksTuner);

        const waitTasksPalette = [];
        globalThis.__nextAiKind = 'palette';
        const palTs = Date.now();
        const palNonce = 'palette_mirror_nonce_123';
        const palPayload = { prompt: '清晨湖面微光', idempotencyKey: 'pal-worker-wt-1' };
        const wPalRes = await worker.fetch(
            await dev.signReq('/api/ai/palette', palPayload, redeemed.deviceToken, { ts: palTs, nonce: palNonce }),
            env,
            { waitUntil(p) { waitTasksPalette.push(p); } },
        );
        assert.equal(waitTasksPalette.length, 1);
        assert.equal(wPalRes.status, 200);
        await Promise.all(waitTasksPalette);
        const wPalJson = await wPalRes.json();
        assert.equal(wPalJson.palettes.length, 3);
        assert.equal(wPalJson.remainingQuota, 2);

        const palMirrorReplay = await worker.fetch(
            await dev.signReq('/api/ai/palette', palPayload, redeemed.deviceToken, { ts: palTs, nonce: palNonce, origin: 'https://tingyu-feedback-api.2473297053.workers.dev' }),
            env,
            { waitUntil() {} },
        );
        assert.equal(palMirrorReplay.status, 200);
        assert.equal((await palMirrorReplay.json()).palettes.length, 3);

        const stEnd = await (await getProStatus(await dev.signReq('/api/pro/status', {}, redeemed.deviceToken), env)).json();
        assert.equal(stEnd.entitlement.aiCallsRemaining, 2);
    } finally {
        delete globalThis.__nextAiKind;
        globalThis.fetch = origFetch;
    }
});


test('背屏永久卡隔离权益，重复兑换不消耗卡，正式音效老记录可继承并换机', async () => {
    const f = fixture();
    async function cards(type, quantity = 1) {
        const res = await createAdminProCardsBatch(new Request('https://test.invalid', { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cardType: type, quantity, aiCallsGrant: 17, aiTokensGrant: 1234, entitlementScope: 'full_pro' }) }), f.env, 'admin');
        assert.equal(res.status, 201);
        return (await res.json()).codes;
    }
    const [rear, duplicate] = await cards('rear_quality_lifetime', 2);
    const phone = await createSignedDevice(randomUUID());
    const initial = await (await redeemProCard(await phone.redemption(rear), f.env)).json();
    assert.equal(initial.entitlement.rearQualitySource, 'card');
    assert.equal(initial.entitlement.isPro, false);
    assert.equal(initial.entitlement.hifiProActive, false);
    assert.equal(initial.entitlement.aiCallsRemaining, 0);
    assert.equal(initial.entitlement.aiTokensRemaining, 0);
    const retry = await (await redeemProCard(await phone.redemption(duplicate), f.env)).json();
    assert.equal(retry.code, 'rear_quality_already_owned');
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM pro_cards WHERE card_type='rear_quality_lifetime' AND status='active'").get().n, 1);
    const nextDevice = await createSignedDevice(randomUUID());
    const recover = (ent, device) => recoverProAccount(new Request('https://test.invalid/api/pro/recover', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recoveryCode: ent.recoveryCode, installId: device.installId, publicKeySpki: device.spki }),
    }), f.env).then(r => r.json());
    assert.equal((await recover(initial, nextDevice)).entitlement.rearQualitySource, 'card');

    const cutoff = Date.now() - 2000;
    const [monthly] = await cards('monthly');
    const [yearly] = await cards('full_yearly');
    const [trial] = await cards('full_trial');
    for (const [code, shouldInherit, expires] of [[monthly, true, cutoff], [yearly, true, Date.now() + 30000], [trial, false, cutoff]]) {
        const device = await createSignedDevice(randomUUID());
        f.env.REAR_QUALITY_LEGACY_CUTOFF_MS = '';
        const opened = await (await redeemProCard(await device.redemption(code), f.env)).json();
        const account = opened.entitlement.accountId;
        f.sql.prepare('UPDATE pro_cards SET redeemed_at=? WHERE redeemed_account_id=?').run(cutoff - 1, account);
        f.sql.prepare('UPDATE pro_accounts SET pro_expires_at=? WHERE id=?').run(expires, account);
        f.env.REAR_QUALITY_LEGACY_CUTOFF_MS = String(cutoff);
        const status = await (await getProStatus(await device.signReq('/api/pro/status', {}, opened.deviceToken), f.env)).json();
        assert.equal(status.entitlement.rearQualitySource, shouldInherit ? 'legacy_sound_pro' : '');
        assert.equal(status.entitlement.isPro, expires > Date.now());
        assert.equal((await recover(opened, await createSignedDevice(randomUUID()))).entitlement.rearQualitySource, status.entitlement.rearQualitySource);
        assert.equal(f.sql.prepare('SELECT pro_expires_at FROM pro_accounts WHERE id=?').get(account).pro_expires_at, expires);
    }
});


test('统一会员目录仅公开听屿 Pro 与 AI 补充，旧商品继续支持历史卡密', async () => {
    const f = fixture();
    const get = async () => (await f.call('/api/pro/products')).json();
    const adminHeaders = {Authorization:'Bearer test-admin-only-not-a-secret','Content-Type':'application/json'};
    const initial = await get();
    assert.deepEqual(Object.keys(initial.groups), ['full', 'ai']);
    assert.deepEqual(initial.products.filter(p => p.group === 'full').map(p =>
        [p.id,p.title,p.priceCents,p.aiCalls]), [
        ['full-year','听屿 Pro',1990,10], ['full-life','听屿 Pro',2490,30],
    ]);
    assert.ok(initial.products.every(p => p.referencePriceCents === undefined));
    assert.ok(initial.products.every(p => p.saleEnabled));
    const products = Object.fromEntries(initial.products.map(p => [p.id, {
        priceCents:p.priceCents, aiCalls:p.aiCalls,
    }]));
    const patch = (groups, configured = products) => f.call('/api/admin/pro/products', {method:'PATCH',
        headers:adminHeaders, body:JSON.stringify({groups,contacts:{qq:'2473297053'},products:configured})});
    assert.equal((await patch({full:{afdianUrl:'https://afdian.com.evil/item/a',enabled:true}})).status,400);
    assert.equal((await patch(initial.groups)).status,200);
    assert.deepEqual(await get(),initial);
    const adminCatalog = await (await f.call('/api/admin/pro/products',{headers:adminHeaders})).json();
    assert.ok(adminCatalog.products.some(p => p.id === 'sound-life' && p.saleEnabled === false));
    assert.equal((await patch({sound:{afdianUrl:adminCatalog.groups.sound.afdianUrl,enabled:true}})).status,200);
    assert.deepEqual(await get(),initial);
    const alternate = initial.groups.full.afdianUrl.replace('afdian.com','ifdian.net');
    assert.equal((await patch({full:{afdianUrl:alternate+'?from=mobile#detail',enabled:true}})).status,200);
    const mobile = await get();
    assert.deepEqual(mobile.groups.full,{afdianUrl:initial.groups.full.afdianUrl,purchaseUrl:alternate,enabled:true});
    assert.deepEqual(mobile.products,initial.products);
    const withFakeRef = Object.fromEntries(initial.products.map(p => [p.id,{priceCents:p.priceCents,aiCalls:p.aiCalls,referencePriceCents:3990}]));
    assert.equal((await patch(undefined,withFakeRef)).status,200);
    assert.ok((await get()).products.every(p => p.referencePriceCents === undefined));
    const legacy = await createAdminProCardsBatch(new Request('https://test.invalid',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({productId:'sound-life'})}),f.env,'admin');
    assert.equal(legacy.status,201);
    assert.equal((await legacy.json()).cardType,'lifetime');
});

test('商品规格从后台配置发卡，听屿 Pro 按期解锁四权，单购 AI 不混入会员权益', async () => {
    const f = fixture();
    const get = async () => (await f.call('/api/pro/products')).json();
    const initial = await get();
    assert.equal(initial.products.length, 6);
    assert.deepEqual(initial.contacts, { qq: '2473297053' });
    const configured = Object.fromEntries(initial.products.map(p => [p.id, { priceCents:p.priceCents, aiCalls:p.aiCalls }]));
    configured['full-year'] = { priceCents:1991, aiCalls:11 };
    const configBody = JSON.stringify({ products:configured, contacts:{ qq:'1234567890' } });
    const patch = await f.call('/api/admin/pro/products', {method:'PATCH', headers:{Authorization:'Bearer test-admin-only-not-a-secret','Content-Type':'application/json'}, body:configBody});
    assert.equal(patch.status, 200);
    assert.equal((await get()).contacts.qq,'1234567890');
    const issue = async id => {
        const response = await createAdminProCardsBatch(new Request('https://test.invalid', {method:'POST', headers:{'Content-Type':'application/json'},
            body:JSON.stringify({productId:id, cardType:'trial', validity:'lifetime', aiCallsGrant:90, durationDays:1})}), f.env, 'admin');
        assert.equal(response.status,201);
        return response.json();
    };
    const yearly = await issue('full-year');
    assert.equal(yearly.priceCents, 1991);
    assert.equal(yearly.note, '听屿 Pro 年卡');
    assert.equal(yearly.durationDays, 365);
    assert.equal(yearly.aiCallsGrant, 11);
    const d = await createSignedDevice(randomUUID());
    const reqId = randomUUID();
    const post = async (device, card, key) => (await redeemProCard(await device.redemption(card.codes[0],key), f.env)).json();
    const opened = await post(d, yearly, reqId);
    const snap = opened.entitlement;
    assert.equal(snap.rearQualitySource,'bundle');
    assert.equal(snap.rearQualityExpiresAt,snap.hifiExpiresAt);
    assert.equal(snap.rearQualityExpiresAt,snap.proExpiresAt);
    assert.equal(snap.stageProExpiresAt,snap.proExpiresAt);
    assert.equal(snap.stageProEntitled,true);
    assert.equal(snap.aiCallsRemaining, 11);
    assert.equal((await post(d, yearly, reqId)).entitlement.aiCallsRemaining, 11);
    f.sql.prepare('UPDATE pro_accounts SET pro_expires_at=1,hifi_expires_at=1,rear_quality_expires_at=1 WHERE id=?').run(snap.accountId);
    const expired = (await (await getProStatus(await d.signReq('/api/pro/status',{},opened.deviceToken), f.env)).json()).entitlement;
    assert.equal(expired.isPro, false);
    assert.equal(expired.hifiProActive, false);
    assert.equal(expired.rearQualityExpiresAt, 1);
    assert.equal(expired.aiCallsRemaining, 11);

    const ai = await issue('ai-5');
    const pureAi = await post(await createSignedDevice(randomUUID()),ai,randomUUID());
    assert.equal(pureAi.entitlement.aiCallsRemaining, 5);
    assert.equal(pureAi.entitlement.isPro,false);
    assert.equal(pureAi.entitlement.hifiProActive,false);
    assert.equal(pureAi.entitlement.rearQualitySource,'');
    const lifetime = await issue('full-life');
    const all = await post(d,lifetime,randomUUID());
    assert.equal(all.entitlement.rearQualityExpiresAt,0);
    assert.equal(all.entitlement.aiCallsRemaining,41);
    const rear = await issue('rear-life');
    assert.equal((await post(d,rear,randomUUID())).code,'rear_quality_already_owned');
    assert.equal(f.sql.prepare("SELECT status FROM pro_cards WHERE product_id='rear-life'").get().status,'active');
});

test('手动画质组合保持独立权益，历史赠送只写入上线前正式音效账户', async () => {
    const f = fixture();
    const redeem = async spec => {
        const result = await createAdminProCardsBatch(new Request('https://test.invalid', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(spec),
        }), f.env, 'admin');
        assert.equal(result.status, 201);
        const card = await result.json();
        const phone = await createSignedDevice(randomUUID());
        const response = await redeemProCard(await phone.redemption(card.codes[0]), f.env);
        assert.equal(response.status, 200);
        return (await response.json()).entitlement;
    };
    const hifiRear = await redeem({ cardType: 'hifi_yearly', rearQualityIncluded: true, aiCallsGrant: 9 });
    assert.equal(hifiRear.isPro, false);
    assert.equal(hifiRear.hifiProActive, true);
    assert.equal(hifiRear.rearQualityExpiresAt, hifiRear.hifiExpiresAt);
    assert.equal(hifiRear.aiCallsRemaining, 0);
    const soundRear = await redeem({ cardType: 'lifetime', rearQualityIncluded: true });
    assert.equal(soundRear.isPro, true);
    assert.equal(soundRear.hifiProActive, false);
    assert.equal(soundRear.rearQualityExpiresAt, 0);
    assert.equal(soundRear.rearQualitySource, 'bundle');
    const plainCombo = await redeem({ cardType: 'full_yearly' });
    assert.equal(plainCombo.rearQualitySource, '');
    const expired = await redeem({ cardType: 'monthly' });
    const trial = await redeem({ cardType: 'trial' });
    const late = await redeem({ cardType: 'yearly' });
    const cutoff = Date.now();
    f.sql.prepare("INSERT INTO ai_tuner_config(key,value,updated_at) VALUES('rear_quality_launched_at',?,?)").run(String(cutoff), cutoff);
    f.sql.prepare('UPDATE pro_accounts SET pro_expires_at=1 WHERE id=?').run(expired.accountId);
    f.sql.prepare('UPDATE pro_cards SET redeemed_at=?').run(cutoff - 1);
    f.sql.prepare('UPDATE pro_cards SET redeemed_at=? WHERE redeemed_account_id=?').run(cutoff, late.accountId);

    const launch = readFileSync(new URL('../ops/launch-rear-quality.sql', import.meta.url), 'utf8');
    f.sql.exec(launch);
    const rows = () => f.sql.prepare('SELECT id,pro_expires_at,rear_quality_source,rear_quality_granted_at,rear_quality_evidence_id FROM pro_accounts ORDER BY id').all();
    const after = rows();
    const account = id => after.find(row => row.id === id);
    assert.equal(account(expired.accountId).pro_expires_at, 1);
    assert.equal(account(expired.accountId).rear_quality_source, 'legacy_sound_pro');
    assert.ok(account(expired.accountId).rear_quality_evidence_id);
    assert.equal(account(plainCombo.accountId).rear_quality_source, 'legacy_sound_pro');
    assert.equal(account(hifiRear.accountId).rear_quality_source, 'bundle');
    assert.equal(account(soundRear.accountId).rear_quality_source, 'bundle');
    assert.equal(account(trial.accountId).rear_quality_source, '');
    assert.equal(account(late.accountId).rear_quality_source, '');
    f.sql.exec(launch);
    assert.deepEqual(rows(), after);
});

test('Stage Pro standalone and actual combos grant distinct account-bound privileges only', async () => {
    const f = fixture();
    const issue = async (cardType, durationDays, role = 'admin') => {
        const r = await createAdminProCardsBatch(new Request('https://test.invalid/', {
            method: 'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({cardType,durationDays,quantity:1,rearQualityIncluded:true,aiCallsGrant:22}),
        }), f.env, role);
        const body = await r.json();
        return {status:r.status,...body};
    };
    const device = await createSignedDevice(randomUUID());
    const comboDevice = await createSignedDevice(randomUUID());
    const confirm = async (d, code) => {
        const req = await d.redemption(code,randomUUID(),569);
        const r = await f.call('/api/pro/redemptions/redeem', {method:'POST',body:await req.text()});
        assert.equal(r.status,200);
        return r.json();
    };
    const denied = await issue('stage_lifetime', 0, 'read');
    assert.equal(denied.status,403);
    assert.equal((await issue('stage_trial',7)).status,409);
    f.env.STAGE_PRO_TEST_CARDS_ENABLED='true';
    assert.equal((await issue('stage_lifetime',0)).status,409);
    const trial = await issue('stage_trial', 90);
    assert.equal(trial.durationDays,7);
    assert.equal(trial.maxDevices,1);
    const unsupported = await device.redemption(trial.codes[0],randomUUID(),568);
    const rejected = await f.call('/api/pro/redemptions/redeem',{method:'POST',body:await unsupported.text()});
    assert.equal((await rejected.json()).code,'stage_client_update_required');
    assert.equal(trial.aiCallsGrant,0);
    assert.equal(trial.rearQualityIncluded,false);
    const pr = await confirm(device,trial.codes[0]);
    assert.equal(pr.entitlement.stageProEntitled,true);
    assert.ok(pr.entitlement.stageProExpiresAt>Date.now());
    assert.equal(pr.entitlement.isPro,false);
    assert.equal(pr.entitlement.hifiProActive,false);
    assert.equal(pr.entitlement.rearQualitySource,'');
    assert.equal(pr.entitlement.aiCallsRemaining,0);
    const accountRow = f.sql.prepare('SELECT stage_pro_expires_at FROM pro_accounts WHERE id=?').get(pr.entitlement.accountId);
    assert.equal(accountRow.stage_pro_expires_at,pr.entitlement.stageProExpiresAt);
    const unbind = await unbindProDevice(await device.signReq('/api/pro/unbind', {}, pr.deviceToken),f.env);
    assert.equal((await unbind.json()).ok,true);
    const replacement = await createSignedDevice(randomUUID());
    const recovery = await recoverProAccount(new Request('https://test.invalid/api/pro/recover',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
            recoveryCode:pr.recoveryCode,installId:replacement.installId,publicKeySpki:replacement.spki,
        }),
    }),f.env);
    const recovered = await recovery.json();
    assert.equal(recovered.entitlement.accountId,pr.entitlement.accountId);
    assert.equal(recovered.entitlement.stageProExpiresAt,pr.entitlement.stageProExpiresAt);
    assert.equal(recovered.entitlement.isPro,false);
    const sound = (await issue('lifetime',0)).codes[0];
    const hifi = (await issue('hifi_lifetime',0)).codes[0];
    await confirm(comboDevice,sound);
    const unrelated = await confirm(comboDevice,hifi);
    assert.equal(unrelated.entitlement.entitlementScope,'full_pro');
    assert.equal(unrelated.entitlement.stageProEntitled,false);
    const combo = await confirm(comboDevice,(await issue('full_lifetime',0)).codes[0]);
    assert.equal(combo.entitlement.stageProEntitled,true);
    assert.equal(combo.entitlement.stageProExpiresAt,-1);
    const read = new Request('https://test.invalid/api/pro/products');
    const workerResponse = await worker.fetch(read,f.env);
    const publicCatalog = await workerResponse.json();
    assert.equal(publicCatalog.products.some(p=>p.group==='stage'),false);
});

test('Stage Pro migration inherits original combo timeline but retains product isolation', async () => {
    const f = fixture({includeStagePro:false});
    const expiry = Date.now() - 60 * 86400_000;
    const issue = await createAdminProCardsBatch(new Request('https://test.invalid/',{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cardType:'full_monthly',durationDays:30,quantity:3}),
    }),f.env,'admin');
    const {codes} = await issue.json();
    const set = f.sql.prepare("UPDATE pro_cards SET status='redeemed',redeemed_account_id=?,redeemed_at=?,entitlement_scope=? WHERE code_hint=?");
    const insert = f.sql.prepare("INSERT INTO pro_accounts (id,recovery_code_hash,tier,max_devices,created_at,updated_at) VALUES (?,?,'pro',2,?,?)");
    insert.run('legacy-combo','unused-1',expiry,expiry);
    insert.run('other-pro','unused-2',expiry,expiry);
    set.run('legacy-combo',expiry,'full_pro',codes[0].slice(-4));
    set.run('legacy-combo',expiry+10*86400_000,'full_pro',codes[1].slice(-4));
    set.run('other-pro',expiry+10*86400_000,'sound_pro',codes[2].slice(-4));
    f.sql.exec(readFileSync(new URL('../migrations/0020_stage_pro.sql',import.meta.url),'utf8'));
    const state = id=>f.sql.prepare('SELECT stage_pro_expires_at AS expiry FROM pro_accounts WHERE id=?').get(id).expiry;
    assert.equal(state('legacy-combo'),expiry+60*86400_000);
    assert.equal(state('other-pro'),0);
});
