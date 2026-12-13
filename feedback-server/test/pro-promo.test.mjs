import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { fixture, admin, read } from './harness.mjs';
import { handleAiTunerRequest } from '../src/aiTuner.mjs';

function makeDeviceIdentity(label = 'Pixel-9-Pro') {
    const installId = randomUUID();
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const publicKeySpki = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
    return {
        installId,
        publicKeySpki,
        privateKey,
        deviceModel: label,
        appVersionName: '1.5.144',
        appVersionCode: 360,
        deviceToken: '',
    };
}

function signProHeaders(identity, path, rawBody, method = 'POST') {
    const timestamp = Date.now();
    const nonce = randomUUID().replace(/-/g, '').slice(0, 20);
    const bodySha = createHash('sha256').update(rawBody).digest('hex');
    const canonical = `${method.toUpperCase()}|${path}|${identity.installId}|${timestamp}|${nonce}|${bodySha}`;
    const signature = sign('sha256', Buffer.from(canonical), identity.privateKey).toString('base64');
    return {
        'Content-Type': 'application/json',
        'X-Pro-Token': identity.deviceToken,
        'X-Pro-Timestamp': String(timestamp),
        'X-Pro-Nonce': nonce,
        'X-Pro-Signature': signature,
    };
}

function mockDoubaoFetch(tokens = { prompt_tokens: 180, completion_tokens: 140, total_tokens: 320 }) {
    return async () => new Response(JSON.stringify({
        choices: [{
            message: {
                content: JSON.stringify({
                    name: '清澈人声 · 限免实测',
                    explanation: '增强中频质感与适度声场延展，适配日常耳机。',
                    gains: [0, 0.5, 1.0, 1.5, 2.0, 2.2, 1.8, 1.2, 0.8, 0.5],
                    effects: { highpass: 25, lowpass: 18500, drive: 0.1, crush: 0, wow: 0, noise: 0, width: 1.12, space: 0.35, punch: 0.25 },
                }),
            },
        }],
        usage: tokens,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

test('限免活动默认关闭且安全隔离：草稿不泄露、免费零AI、独立门控不影响正式Pro、公告仅生成草稿', async () => {
    const f = fixture();
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    f.env.UPDATE_SIGNING_PRIVATE_KEY_JWK = JSON.stringify({
        keyId: 'tingyu-promo-test-k1',
        privateKeyJwk: privateKey.export({ format: 'jwk' }),
    });
    f.env.RELEASE_PUBLISH_SECRET = 'test-publish-secret-promo';
    assert.ok(publicKey);
    f.env.AI_TUNER_ENABLED = 'true';
    f.env.DOUBAO_API_KEY = 'mock-doubao-key-not-secret';
    f.env.PRO_CARD_PEPPER = 'test-pepper-promo';

    // 默认未发布任何活动：公开查询与设备状态查询均不可见
    const pubBefore = await (await f.call('/api/pro/promo/current')).json();
    assert.equal(pubBefore.ok, true);
    assert.equal(pubBefore.active, false);
    assert.equal(pubBefore.visible, false);

    const freeDev = makeDeviceIdentity();
    const statusBefore = await (await f.call('/api/pro/promo/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installId: freeDev.installId }),
    })).json();
    assert.equal(statusBefore.active, false);
    assert.equal(statusBefore.visible, false);

    // 免费用户与伪造参数无法调用真实 AI
    const unauthAi = await f.call('/api/ai/tuner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installId: freeDev.installId, isPro: true, prompt: '人声更贴耳', idempotencyKey: 'free_attempt_1' }),
    });
    assert.equal(unauthAi.status, 401);

    // 权限校验：read 角色无法创建/发布/生成公告草稿
    const denyCreate = await f.call('/api/admin/pro/promos', {
        method: 'POST',
        headers: { ...read, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '非法创建' }),
    });
    assert.equal(denyCreate.status, 403);

    // 管理员创建并发布首个限量活动（2 个名额、7 天、每人 2 次 AI、5000 Token 预算）
    const createRes = await f.call('/api/admin/pro/promos', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            id: 'promo_alpha_launch',
            name: '听屿音效 Pro · 首批限免',
            maxClaims: 2,
            trialDays: 7,
            aiCallsPerClaim: 2,
            tokenBudget: 5000,
        }),
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.equal(created.item.status, 'draft');

    // 草稿态不可领取
    const draftClaim = await f.call('/api/pro/promo/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            campaignId: 'promo_alpha_launch',
            installId: freeDev.installId,
            publicKeySpki: freeDev.publicKeySpki,
        }),
    });
    assert.equal(draftClaim.status, 403);

    // 发布上线，但 promo_ai_enabled 仍为默认关闭
    const pubAction = await f.call('/api/admin/pro/promos/promo_alpha_launch/publish', { method: 'POST', headers: admin });
    assert.equal(pubAction.status, 200);

    // 生成活动公告草稿 -> 必须是 draft，绝不自动上线公共公告
    const draftRes = await f.call('/api/admin/pro/promos/promo_alpha_launch/announcement-draft', {
        method: 'POST',
        headers: admin,
        body: '{}',
    });
    assert.equal(draftRes.status, 201);
    const draftJson = await draftRes.json();
    assert.equal(draftJson.item.status, 'draft');
    assert.equal(draftJson.item.primaryButton.target, 'effects_promo');
    const pubAnn = await (await f.call('/api/public/announcements')).json();
    assert.ok(!pubAnn.items.some(a => a.id === draftJson.item.id));

    // 用户领取限免资格 -> 即刻获得 7 天 Pro 声境 + 2 次待激活 AI
    const claimBody = JSON.stringify({
        installId: freeDev.installId,
        publicKeySpki: freeDev.publicKeySpki,
        deviceModel: freeDev.deviceModel,
        appVersionName: freeDev.appVersionName,
        appVersionCode: freeDev.appVersionCode,
    });
    const claimRes = await f.call('/api/pro/promo/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: claimBody,
    });
    assert.equal(claimRes.status, 200);
    const claimJson = await claimRes.json();
    freeDev.deviceToken = claimJson.deviceToken;
    assert.equal(claimJson.entitlement.isPro, true);
    assert.equal(claimJson.entitlement.entitlementSource, 'promo_trial');
    assert.equal(claimJson.entitlement.promoAiCallsRemaining, 2);
    assert.equal(claimJson.entitlement.isInternalTester, false);
    assert.equal(claimJson.entitlement.workshopAccess, false);

    // 未开启 promo_ai_enabled 时，活动用户也无法调用真实豆包 AI
    const aiClosedRaw = JSON.stringify({ installId: freeDev.installId, prompt: '人声通透', idempotencyKey: 'promo_call_closed_1' });
    const aiClosedRes = await handleAiTunerRequest(new Request('https://test.invalid/api/ai/tuner', {
        method: 'POST',
        headers: signProHeaders(freeDev, '/api/ai/tuner', aiClosedRaw),
        body: aiClosedRaw,
    }), f.env, mockDoubaoFetch());
    assert.equal(aiClosedRes.status, 403);

    // 管理员仅开启「限免活动 AI 门控」（保持 publicProEnabled=false, serviceMode=internal_test）
    const openPromoGate = await f.call('/api/admin/pro/ai-config', {
        method: 'PATCH',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ aiEnabled: true, promoAiEnabled: true, publicProEnabled: false, serviceMode: 'internal_test' }),
    });
    assert.equal(openPromoGate.status, 200);

    // 即使开启了活动 AI，未领取的普通月卡 Pro 仍不得提前开启正式 Pro AI（确保不开放公众 AI）
    const cardBatch = await (await f.call('/api/admin/pro/cards/batch', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'monthly', quantity: 1, durationDays: 30, aiCallsGrant: 50 }),
    })).json();
    const formalDev = makeDeviceIdentity('Galaxy-Formal');
    const redeemFormal = await (await f.call('/api/pro/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            code: cardBatch.codes[0],
            installId: formalDev.installId,
            publicKeySpki: formalDev.publicKeySpki,
            deviceModel: formalDev.deviceModel,
        }),
    })).json();
    formalDev.deviceToken = redeemFormal.deviceToken;

    const formalRaw = JSON.stringify({ installId: formalDev.installId, prompt: '低频加强', idempotencyKey: 'formal_blocked_1' });
    const formalAiRes = await handleAiTunerRequest(new Request('https://test.invalid/api/ai/tuner', {
        method: 'POST',
        headers: signProHeaders(formalDev, '/api/ai/tuner', formalRaw),
        body: formalRaw,
    }), f.env, mockDoubaoFetch());
    assert.equal(formalAiRes.status, 403);

    // A bad palette leaves promotional calls intact. It cannot escape validation by adding layout fields.
    const palettePath = '/api/ai/palette';
    const paletteRequest = key => {
        const raw = JSON.stringify({installId:freeDev.installId,prompt:'雨夜都市',idempotencyKey:key});
        return new Request('https://test.invalid'+palettePath,{method:'POST',headers:signProHeaders(freeDev,palettePath,raw),body:raw});
    };
    const qa = key => f.sql.prepare('SELECT status,response_json FROM ai_tuner_requests WHERE idempotency_key=?').get('palette:'+key);
    const left = () => f.sql.prepare('SELECT promo_ai_calls_remaining FROM pro_accounts WHERE id=?').get(claimJson.entitlement.accountId)?.promo_ai_calls_remaining;
    const beforeBad = left();
    assert.equal(beforeBad,2);
    const bad = await handleAiTunerRequest(paletteRequest('bad_palette_once'), f.env, mockDoubaoFetch(), 'palette');
    assert.equal(bad.status,422);
    assert.equal(left(),beforeBad);
    assert.equal(qa('bad_palette_once').status,'palette_failed');
    const badReplay = await handleAiTunerRequest(paletteRequest('bad_palette_once'), f.env, () => assert.fail('retried finished failure'), 'palette');
    assert.equal(badReplay.status,502);

    // 活动领取用户可正常调用两次真实 AI，第三次（含跨天）均被拒绝（不每日刷新），后台统计独立记录
    for (const idx of [1]) {
        const aiRaw = JSON.stringify({ installId: freeDev.installId, prompt: `第${idx}次清澈调音`, idempotencyKey: `promo_ok_call_${idx}` });
        const okRes = await handleAiTunerRequest(new Request('https://test.invalid/api/ai/tuner', {
            method: 'POST',
            headers: signProHeaders(freeDev, '/api/ai/tuner', aiRaw),
            body: aiRaw,
        }), f.env, mockDoubaoFetch());
        assert.equal(okRes.status, 200);
        const okJson = await okRes.json();
        assert.equal(okJson.remainingQuota, 2 - idx);
    }

    const palettes = [
        {name:'暮色',description:'温和紫色',primary:'#9575BC',secondary:'#47517C',accent:'#D08782',layout:'removed'},
        {name:'灯雨',description:'低饱和蓝绿',primary:'#5889B8',secondary:'#2D8991',accent:'#E4AA4C'},
        {name:'灰粉',description:'柔和玫瑰色',primary:'#AB4C71',secondary:'#E3C0AE',accent:'#454444'},
    ];
    let allowResponse, started;
    const upstreamStarted = new Promise(resolve=>{ started=resolve; });
    const delayedResponse = new Promise(resolve=>{ allowResponse=resolve; });
    const success = handleAiTunerRequest(paletteRequest('good_palette_once'), f.env, async ()=>{
        started();
        await delayedResponse;
        return Response.json({choices:[{message:{content:JSON.stringify({palettes})}}],usage:{total_tokens:320}});
    }, 'palette');
    await upstreamStarted;
    const [duplicate, other] = await Promise.all([
        handleAiTunerRequest(paletteRequest('good_palette_once'),f.env,()=>assert.fail('duplicate charged'),'palette'),
        handleAiTunerRequest(paletteRequest('another_palette_now'),f.env,()=>assert.fail('shared quota overspent'),'palette'),
    ]);
    allowResponse();
    assert.equal(duplicate.status,409);
    assert.equal(other.status,403);
    const generated = await (await success).json();
    assert.equal(generated.palettes.length,3);
    assert.equal(generated.palettes[0].layout,undefined);
    assert.equal(generated.remainingQuota,0);
    const replayRes = await handleAiTunerRequest(paletteRequest('good_palette_once'), f.env, () => assert.fail('completed replay charged'), 'palette');
    assert.equal(replayRes.status, 200);

    // 第 3 次请求直接拒绝（403 user_quota_exceeded），且即使跨天重置 daily_reset_day 也不刷新赠送次数
    const call3Raw = JSON.stringify({ installId: freeDev.installId, prompt: '超额第3次', idempotencyKey: 'promo_exceed_3' });
    const call3Res = await handleAiTunerRequest(new Request('https://test.invalid/api/ai/tuner', {
        method: 'POST',
        headers: signProHeaders(freeDev, '/api/ai/tuner', call3Raw),
        body: call3Raw,
    }), f.env, mockDoubaoFetch());
    assert.equal(call3Res.status, 403);
    assert.equal((await call3Res.json()).code, 'user_quota_exceeded');

    f.sql.exec("UPDATE ai_tuner_users SET daily_reset_day='2000-01-01', daily_used=0");
    const nextDayRaw = JSON.stringify({ installId: freeDev.installId, prompt: '次日尝试恢复次数', idempotencyKey: 'promo_next_day_4' });
    const nextDayRes = await handleAiTunerRequest(new Request('https://test.invalid/api/ai/tuner', {
        method: 'POST',
        headers: signProHeaders(freeDev, '/api/ai/tuner', nextDayRaw),
        body: nextDayRaw,
    }), f.env, mockDoubaoFetch());
    assert.equal(nextDayRes.status, 403);
    assert.equal((await nextDayRes.json()).code, 'user_quota_exceeded');

    // 校验后台统计分离与活动看板数据
    const ov = await (await f.call('/api/admin/pro/overview?fresh=1', { headers: admin })).json();
    assert.equal(ov.operations.promoTrialAccounts, 1);
    assert.equal(ov.aiService.metrics.promoRequests, 3);
    assert.equal(ov.aiService.metrics.promoTokens, 960);
    assert.equal(ov.aiService.metrics.internalTestRequests, 0);

    const promosList = await (await f.call('/api/admin/pro/promos', { headers: admin })).json();
    const launch = promosList.items.find(x => x.id === 'promo_alpha_launch');
    assert.equal(launch.claimedCount, 1);
    assert.equal(launch.remainingClaims, 1);
    assert.equal(launch.actualAiUsersCount, 1);
    assert.equal(launch.totalCallsUsed, 2);
    assert.equal(launch.tokensUsed, 960);
});

test('限量并发防超领、防重复领取、Token 硬预算耗尽、紧急停领/停AI与既有Pro/内测权益保护', async () => {
    const f = fixture();
    f.env.AI_TUNER_ENABLED = 'true';
    f.env.DOUBAO_API_KEY = 'mock-doubao-key-not-secret';
    f.env.PRO_CARD_PEPPER = 'test-pepper-promo-2';

    await f.call('/api/admin/pro/promos', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            id: 'promo_cap_race',
            name: '并发限量测试',
            maxClaims: 2,
            trialDays: 7,
            aiCallsPerClaim: 2,
            tokenBudget: 1900,
        }),
    });
    await f.call('/api/admin/pro/promos/promo_cap_race/publish', { method: 'POST', headers: admin });
    await f.call('/api/admin/pro/ai-config', {
        method: 'PATCH',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ aiEnabled: true, promoAiEnabled: true, publicProEnabled: false, serviceMode: 'internal_test' }),
    });

    // 先建立一个永久正式 Pro 用户（lifetime, internal_tester=1）
    const lifeBatch = await (await f.call('/api/admin/pro/cards/batch', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'internal_test', quantity: 1, durationDays: 0, aiCallsGrant: 50 }),
    })).json();
    const lifetimeDev = makeDeviceIdentity('Tester-Lifetime');
    const lifeRedeem = await (await f.call('/api/pro/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            code: lifeBatch.codes[0],
            installId: lifetimeDev.installId,
            publicKeySpki: lifetimeDev.publicKeySpki,
            deviceModel: lifetimeDev.deviceModel,
        }),
    })).json();
    lifetimeDev.deviceToken = lifeRedeem.deviceToken;
    assert.equal(lifeRedeem.entitlement.isLifetime, true);
    assert.equal(lifeRedeem.entitlement.isInternalTester, true);

    // 永久内部测试用户 + 3 个全新设备并发抢 2 个名额：严格仅 2 成功、2 被拒
    const racers = [
        lifetimeDev,
        makeDeviceIdentity('Racer-1'),
        makeDeviceIdentity('Racer-2'),
        makeDeviceIdentity('Racer-3'),
    ];
    const raceResults = await Promise.all(racers.map(dev => {
        const body = JSON.stringify({
            campaignId: 'promo_cap_race',
            installId: dev.installId,
            publicKeySpki: dev.publicKeySpki,
            deviceModel: dev.deviceModel,
        });
        const headers = dev.deviceToken
            ? signProHeaders(dev, '/api/pro/promo/claim', body)
            : { 'Content-Type': 'application/json' };
        return f.call('/api/pro/promo/claim', { method: 'POST', headers, body });
    }));
    const okResponses = [];
    const rejectStatuses = [];
    for (let i = 0; i < raceResults.length; i++) {
        if (raceResults[i].status === 200) {
            const payload = await raceResults[i].json();
            if (!racers[i].deviceToken && payload.deviceToken) racers[i].deviceToken = payload.deviceToken;
            okResponses.push({ idx: i, payload });
        } else {
            rejectStatuses.push(raceResults[i].status);
        }
    }
    assert.equal(okResponses.length, 2);
    assert.equal(rejectStatuses.filter(s => s === 409).length, 2);

    // 确保其中任意成功者的状态查验：同一设备重复领取被 409 拒绝
    const winner = racers[okResponses[0].idx];
    const dupBody = JSON.stringify({
        campaignId: 'promo_cap_race',
        installId: winner.installId,
        publicKeySpki: winner.publicKeySpki,
    });
    const dupRes = await f.call('/api/pro/promo/claim', {
        method: 'POST',
        headers: signProHeaders(winner, '/api/pro/promo/claim', dupBody),
        body: dupBody,
    });
    assert.equal(dupRes.status, 409);

    // 如果永久测试用户没抢到，单独扩容名额让他也领一次，验证绝不覆盖原有永久/内测权益
    const lifeWinner = okResponses.find(r => r.idx === 0)?.payload;
    if (!lifeWinner) {
        await f.call('/api/admin/pro/promos/promo_cap_race', {
            method: 'PATCH',
            headers: { ...admin, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: '并发限量测试',
                maxClaims: 3,
                trialDays: 7,
                aiCallsPerClaim: 2,
                tokenBudget: 1900,
            }),
        });
        const lifeClaimBody = JSON.stringify({
            campaignId: 'promo_cap_race',
            installId: lifetimeDev.installId,
            publicKeySpki: lifetimeDev.publicKeySpki,
            deviceModel: lifetimeDev.deviceModel,
        });
        const lifeClaim = await (await f.call('/api/pro/promo/claim', {
            method: 'POST',
            headers: signProHeaders(lifetimeDev, '/api/pro/promo/claim', lifeClaimBody),
            body: lifeClaimBody,
        })).json();
        assert.equal(lifeClaim.preservedExistingPro, true);
        assert.equal(lifeClaim.entitlement.isLifetime, true);
        assert.equal(lifeClaim.entitlement.isInternalTester, true);
        assert.equal(lifeClaim.entitlement.paidAiCallsRemaining, 50);
    } else {
        assert.equal(lifeWinner.preservedExistingPro, true);
        assert.equal(lifeWinner.entitlement.isLifetime, true);
        assert.equal(lifeWinner.entitlement.isInternalTester, true);
        assert.equal(lifeWinner.entitlement.paidAiCallsRemaining, 50);
    }

    // 找一个纯限免获胜者测试 Token 硬预算耗尽 + 管理员急停 AI + 撤销单个领取记录
    const nonTesterWinnerIdx = okResponses.find(r => r.idx > 0).idx;
    const promoOnlyDev = racers[nonTesterWinnerIdx];

    // 第一通 AI 成功消耗 1100 tokens（剩余活动预算 800 < 保守预留 >=900，第二次必定触发活动硬预算熔断）
    const p1Raw = JSON.stringify({ installId: promoOnlyDev.installId, prompt: '暖声复古', idempotencyKey: 'budget_burn_1' });
    const p1Res = await handleAiTunerRequest(new Request('https://test.invalid/api/ai/tuner', {
        method: 'POST',
        headers: signProHeaders(promoOnlyDev, '/api/ai/tuner', p1Raw),
        body: p1Raw,
    }), f.env, mockDoubaoFetch({ prompt_tokens: 700, completion_tokens: 400, total_tokens: 1100 }));
    assert.equal(p1Res.status, 200);

    const p2Raw = JSON.stringify({ installId: promoOnlyDev.installId, prompt: '再调亮一点', idempotencyKey: 'budget_burn_2' });
    const p2Res = await handleAiTunerRequest(new Request('https://test.invalid/api/ai/tuner', {
        method: 'POST',
        headers: signProHeaders(promoOnlyDev, '/api/ai/tuner', p2Raw),
        body: p2Raw,
    }), f.env, mockDoubaoFetch());
    assert.equal(p2Res.status, 429);
    assert.equal((await p2Res.json()).code, 'global_budget_exhausted');

    // 验证撤销永久用户所领活动记录时，永久 Pro + 内测权限丝毫不损
    const claimsList = await (await f.call('/api/admin/pro/promos/promo_cap_race/claims', { headers: admin })).json();
    const lifeClaimRow = claimsList.items.find(c => c.preserved_existing_pro === 1);
    assert.ok(lifeClaimRow);
    const revokeRes = await f.call(`/api/admin/pro/promo-claims/${lifeClaimRow.id}/revoke`, { method: 'POST', headers: admin });
    assert.equal(revokeRes.status, 200);

    const lifeStatusBody = JSON.stringify({ installId: lifetimeDev.installId });
    const lifeStatus = await (await f.call('/api/pro/status', {
        method: 'POST',
        headers: signProHeaders(lifetimeDev, '/api/pro/status', lifeStatusBody),
        body: lifeStatusBody,
    })).json();
    assert.equal(lifeStatus.entitlement.isPro, true);
    assert.equal(lifeStatus.entitlement.isLifetime, true);
    assert.equal(lifeStatus.entitlement.isInternalTester, true);
    assert.equal(lifeStatus.entitlement.paidAiCallsRemaining, 50);

    // 管理员一键结束活动后：不可继续恢复/发布，且公开接口不再显示活动入口
    const endRes = await f.call('/api/admin/pro/promos/promo_cap_race/end', { method: 'POST', headers: admin });
    assert.equal(endRes.status, 200);
    const resumeEnded = await f.call('/api/admin/pro/promos/promo_cap_race/resume', { method: 'POST', headers: admin });
    assert.equal(resumeEnded.status, 409);
    const pubAfter = await (await f.call('/api/pro/promo/current')).json();
    assert.equal(pubAfter.visible, false);
});

function signBetaHeaders(identity, path, rawBody, installIdForCanonical) {
    const timestamp = Date.now();
    const nonce = randomUUID();
    const bodySha = createHash('sha256').update(rawBody).digest('hex');
    const canonical = `POST|${path}|${installIdForCanonical}|${timestamp}|${nonce}|${bodySha}`;
    const signature = sign('sha256', Buffer.from(canonical), identity.privateKey).toString('base64');
    return {
        'X-Beta-Token': identity.deviceToken,
        'X-Beta-Timestamp': String(timestamp),
        'X-Beta-Nonce': nonce,
        'X-Beta-Signature': signature,
    };
}

test('未发布活动预览、指定内测设备预览、永久Pro开发者预览及名额领完状态展示与结束后自动隐藏', async () => {
    const f = fixture();
    f.env.PRO_CARD_PEPPER = 'test-pepper-preview-only';

    // 1. 准备一台永久 Pro + 内部测试员设备、一台指定内测设备(developer)、一台普通免费设备、一台未授权预览的内测设备
    const testerBatch = await (await f.call('/api/admin/pro/cards/batch', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'internal_test', quantity: 1, durationDays: 0, aiCallsGrant: 500 }),
    })).json();
    const testerDev = makeDeviceIdentity('Mi-Dev-Lifetime');
    const testerRedeem = await (await f.call('/api/pro/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            code: testerBatch.codes[0],
            installId: testerDev.installId,
            publicKeySpki: testerDev.publicKeySpki,
            deviceModel: testerDev.deviceModel,
        }),
    })).json();
    testerDev.deviceToken = testerRedeem.deviceToken;

    const betaInviteDev = await (await f.call('/api/admin/beta/invites', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'developer', note: '主开发测试机' }),
    })).json();
    const allowedBeta = makeDeviceIdentity('Mi-14-Ultra');
    const betaRedeemRes = await (await f.call('/api/beta/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            code: betaInviteDev.invite.code,
            installId: allowedBeta.installId,
            publicKeySpki: allowedBeta.publicKeySpki,
            deviceModel: allowedBeta.deviceModel,
        }),
    })).json();
    allowedBeta.deviceId = betaRedeemRes.deviceId;
    allowedBeta.deviceToken = betaRedeemRes.deviceToken;

    const betaInviteOther = await (await f.call('/api/admin/beta/invites', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'tester', note: '普通内测员' }),
    })).json();
    const otherBeta = makeDeviceIdentity('Other-Beta-Phone');
    const otherBetaRedeem = await (await f.call('/api/beta/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            code: betaInviteOther.invite.code,
            installId: otherBeta.installId,
            publicKeySpki: otherBeta.publicKeySpki,
            deviceModel: otherBeta.deviceModel,
        }),
    })).json();
    otherBeta.deviceId = otherBetaRedeem.deviceId;
    otherBeta.deviceToken = otherBetaRedeem.deviceToken;

    const freeDev = makeDeviceIdentity('Free-User-Phone');

    // 2. 创建草稿活动并配置「仅指定内测设备 + 内部测试账号预览」，绝不发布
    const createPreviewRes = await f.call('/api/admin/pro/promos', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            id: 'promo_preview_draft',
            name: '听屿音效 Pro · 预览测试活动',
            maxClaims: 1,
            trialDays: 7,
            aiCallsPerClaim: 2,
            tokenBudget: 10000,
            previewEnabled: true,
            previewInternalTesters: true,
            previewBetaDeviceIds: [allowedBeta.deviceId],
        }),
    });
    assert.equal(createPreviewRes.status, 201);
    const createdJson = await createPreviewRes.json();
    assert.equal(createdJson.item.status, 'draft');
    assert.equal(createdJson.item.previewEnabled, true);

    // 非授权普通用户 & 未入选的其他内测机 & /current 公开接口：全部不可见
    const pubDuringDraft = await (await f.call('/api/pro/promo/current')).json();
    assert.equal(pubDuringDraft.visible, false);
    const freeStatus = await (await f.call('/api/pro/promo/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installId: freeDev.installId }),
    })).json();
    assert.equal(freeStatus.visible, false);
    const otherBetaBody = JSON.stringify({ installId: randomUUID(), betaInstallId: otherBeta.installId });
    const otherBetaStatus = await (await f.call('/api/pro/promo/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...signBetaHeaders(otherBeta, '/api/pro/promo/status', otherBetaBody, otherBeta.installId) },
        body: otherBetaBody,
    })).json();
    assert.equal(otherBetaStatus.visible, false);

    // 内部测试员（含已激活永久 Pro）：可见未发布预览，且保留完整永久权益
    const testerBody = JSON.stringify({ installId: testerDev.installId });
    const testerStatus = await (await f.call('/api/pro/promo/status', {
        method: 'POST',
        headers: signProHeaders(testerDev, '/api/pro/promo/status', testerBody),
        body: testerBody,
    })).json();
    assert.equal(testerStatus.visible, true);
    assert.equal(testerStatus.isPreview, true);
    assert.equal(testerStatus.entitlement.isLifetime, true);
    assert.equal(testerStatus.campaign.isPreview, true);

    // 被选中的私有内测设备（即使无 Pro 或同时带 Pro）：同样可见未发布预览
    const allowedBetaBody = JSON.stringify({ installId: randomUUID(), betaInstallId: allowedBeta.installId });
    const allowedBetaStatus = await (await f.call('/api/pro/promo/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...signBetaHeaders(allowedBeta, '/api/pro/promo/status', allowedBetaBody, allowedBeta.installId) },
        body: allowedBetaBody,
    })).json();
    assert.equal(allowedBetaStatus.visible, true);
    assert.equal(allowedBetaStatus.isPreview, true);

    // 预览模式下尝试领取：被 403 拒绝，不占用任何名额、不产生记录
    const claimDraftAttempt = await f.call('/api/pro/promo/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            campaignId: 'promo_preview_draft',
            installId: testerDev.installId,
            publicKeySpki: testerDev.publicKeySpki,
        }),
    });
    assert.equal(claimDraftAttempt.status, 403);
    const adminCheckDraft = await (await f.call('/api/admin/pro/promos', { headers: admin })).json();
    const draftRow = adminCheckDraft.items.find(x => x.id === 'promo_preview_draft');
    assert.equal(draftRow.claimedCount, 0);
    assert.equal(draftRow.blockedClaimAttempts, 0);

    // 3. 正式发布后：普通用户立刻可见（无需发新版），名额领完后仍明确显示 soldOut 状态，活动结束后自动隐藏
    const pubNow = await f.call('/api/admin/pro/promos/promo_preview_draft/publish', { method: 'POST', headers: admin });
    assert.equal(pubNow.status, 200);
    const freeAfterPub = await (await f.call('/api/pro/promo/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installId: freeDev.installId }),
    })).json();
    assert.equal(freeAfterPub.visible, true);
    assert.equal(freeAfterPub.isPreview, false);
    assert.equal(freeAfterPub.soldOut, false);

    // 第一位普通用户抢走唯一 1 个名额
    const claimWin = await f.call('/api/pro/promo/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            campaignId: 'promo_preview_draft',
            installId: freeDev.installId,
            publicKeySpki: freeDev.publicKeySpki,
            deviceModel: freeDev.deviceModel,
        }),
    });
    assert.equal(claimWin.status, 200);

    // 另一位未领取用户在活动有效期内查询：明确展示 visible=true + soldOut=true（名额已领完）
    const lateDev = makeDeviceIdentity('Late-User-Phone');
    const lateStatus = await (await f.call('/api/pro/promo/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installId: lateDev.installId }),
    })).json();
    assert.equal(lateStatus.active, true);
    assert.equal(lateStatus.visible, true);
    assert.equal(lateStatus.soldOut, true);
    assert.equal(lateStatus.campaign.remainingClaims, 0);

    // 结束活动后：入口立即自动隐藏，预览开关也同时清零
    await f.call('/api/admin/pro/promos/promo_preview_draft/end', { method: 'POST', headers: admin });
    const lateAfterEnd = await (await f.call('/api/pro/promo/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installId: lateDev.installId }),
    })).json();
    assert.equal(lateAfterEnd.active, false);
    assert.equal(lateAfterEnd.visible, false);
});
