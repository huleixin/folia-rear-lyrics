import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { hash } from '../src/security.mjs';
import { redeemProCard, recoverProAccount, getProStatus, unbindProDevice, normalizeCardCode } from '../src/proCards.mjs';
import { handleAiTunerRequest } from '../src/aiTuner.mjs';
import { createAdminProCardsBatch, getAdminProOverview, mutateAdminProCardStatus, updateAdminProAiConfig } from '../src/proAdmin.mjs';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

function createStage4MockDb() {
    const tables = {
        pro_accounts: new Map(),
        pro_devices: new Map(),
        pro_card_batches: new Map(),
        pro_cards: new Map(),
        challenges: new Map(),
        counters: new Map(),
        ai_tuner_users: new Map(),
        ai_tuner_requests: new Map(),
        ai_tuner_daily_budget: new Map(),
        pro_stats_cache: new Map(),
        audit_logs: [],
        ai_tuner_config: new Map([
            ['ai_enabled', 'true'],
            ['ai_service_mode', 'public_pro'],
            ['public_pro_ai_enabled', 'true'],
            ['doubao_model_id', 'doubao-seed-test'],
            ['daily_test_token_cap', '5000'],
            ['round_test_token_cap', '20000'],
            ['monthly_token_cap', '100000'],
            ['daily_budget_usd', '5.0'],
            ['per_tester_daily_calls', '10'],
            ['per_pro_daily_calls', '30'],
            ['per_user_monthly_limit', '200'],
            ['per_request_max_tokens', '800'],
            ['per_request_reserved_tokens', '900'],
            ['estimated_cost_per_1k_tokens_usd', '0.0008'],
        ]),
    };

    const runStmt = (sql, args) => {
        if (sql.includes('INSERT INTO pro_card_batches')) {
            tables.pro_card_batches.set(args[0], { id: args[0], card_type: args[1], entitlement_scope: args[2], quantity: args[3] });
        } else if (sql.includes('INSERT INTO pro_cards')) {
            const hasScope = sql.includes('entitlement_scope');
            tables.pro_cards.set(args[0], {
                id: args[0], batch_id: args[1], code_hash: args[2], code_hint: args[3], card_type: args[4],
                entitlement_scope: hasScope ? args[5] : 'sound_pro',
                duration_days: hasScope ? args[6] : args[5],
                ai_calls_grant: hasScope ? args[7] : args[6],
                ai_tokens_grant: hasScope ? args[8] : args[7],
                max_devices: hasScope ? args[9] : args[8],
                status: 'active', redeemed_account_id: '', redeemed_at: 0, expires_at: 0,
                created_at: hasScope ? args[10] : args[9],
            });
        } else if (sql.includes('UPDATE pro_cards SET status=? WHERE id=?')) {
            const c = tables.pro_cards.get(args[1]);
            if (c) c.status = args[0];
        } else if (sql.includes("UPDATE pro_cards SET status='active', redeemed_at=0 WHERE id=?")) {
            const c = tables.pro_cards.get(args[0]);
            if (c) { c.status = 'active'; c.redeemed_at = 0; }
        } else if (sql.includes('UPDATE pro_cards SET redeemed_account_id=? WHERE id=?')) {
            const c = tables.pro_cards.get(args[1]);
            if (c) c.redeemed_account_id = args[0];
        } else if (sql.includes('INSERT INTO pro_accounts')) {
            tables.pro_accounts.set(args[0], {
                id: args[0], recovery_code_hash: args[1], tier: 'free', pro_expires_at: 0,
                ai_calls_remaining: 0, ai_tokens_remaining: 0, max_devices: args[2],
                is_internal_tester: 0, hifi_pro_active: 0, hifi_expires_at: 0, hifi_source: 'free',
                status: 'active', note: '', created_at: args[3], updated_at: args[4],
            });
        } else if (sql.includes('UPDATE pro_accounts') && sql.includes('SET tier = ?')) {
            const a = tables.pro_accounts.get(args[args.length - 1]);
            if (a) {
                a.tier = args[0]; a.pro_expires_at = args[1];
                a.ai_calls_remaining += args[2]; a.ai_tokens_remaining += args[3];
                a.max_devices = args[4]; a.is_internal_tester = args[5];
                if (sql.includes('hifi_pro_active')) {
                    a.hifi_pro_active = args[6];
                    a.hifi_expires_at = args[7];
                    a.hifi_source = args[8];
                    a.updated_at = args[9];
                } else {
                    a.updated_at = args[6];
                }
            }
        } else if (sql.includes('INSERT OR REPLACE INTO pro_devices')) {
            tables.pro_devices.set(args[0], {
                id: args[0], account_id: args[1], install_id_hash: args[2], token_hash: args[3],
                public_key_spki: args[4], device_label: args[5], app_version_name: args[6],
                app_version_code: args[7], status: 'active', bound_at: args[8], last_verified_at: args[9],
            });
        } else if (sql.includes("UPDATE pro_devices SET status='unbound'")) {
            const d = tables.pro_devices.get(args[1]);
            if (d) { d.status = 'unbound'; d.last_verified_at = args[0]; }
        } else if (sql.includes('UPDATE pro_devices SET last_verified_at=? WHERE id=?')) {
            const d = tables.pro_devices.get(args[1]);
            if (d) d.last_verified_at = args[0];
        } else if (sql.includes('INSERT OR REPLACE INTO challenges')) {
            tables.challenges.set(args[0], { hash: args[0], expires_at: args[1] });
        } else if (sql.includes('INSERT OR REPLACE INTO ai_tuner_config')) {
            tables.ai_tuner_config.set(args[0], args[1]);
        } else if (sql.includes('INSERT INTO ai_tuner_users')) {
            const existing = tables.ai_tuner_users.get(args[0]);
            if (!existing) {
                tables.ai_tuner_users.set(args[0], { device_id: args[0], entitlement_source: args[1], daily_used: 0, daily_reset_day: args[2], monthly_used: 0, monthly_reset_month: args[3], updated_at: args[4] });
            } else {
                if (existing.daily_reset_day !== args[2]) existing.daily_used = 0;
                if (existing.monthly_reset_month !== args[3]) existing.monthly_used = 0;
                existing.daily_reset_day = args[2]; existing.monthly_reset_month = args[3]; existing.updated_at = args[4];
            }
        } else if (sql.includes('INSERT OR IGNORE INTO ai_tuner_daily_budget')) {
            if (!tables.ai_tuner_daily_budget.has(args[0])) {
                tables.ai_tuner_daily_budget.set(args[0], { day: args[0], total_requests: 0, total_tokens: 0, input_tokens: 0, output_tokens: 0, estimated_cost_usd: 0, circuit_open: args.length === 3 ? args[1] : 0, failed_requests: 0, rate_limited_requests: 0, updated_at: args[args.length - 1] });
            }
        } else if (sql.includes('UPDATE ai_tuner_daily_budget SET circuit_open=?')) {
            const b = tables.ai_tuner_daily_budget.get(args[2]);
            if (b) { b.circuit_open = args[0]; b.updated_at = args[1]; }
        } else if (sql.includes('INSERT OR REPLACE INTO ai_tuner_requests')) {
            tables.ai_tuner_requests.set(args[0], { idempotency_key: args[0], device_id: args[1], status: args[2], estimated_cost_usd: args[3], response_json: args[4], created_at: args[5], updated_at: args[6] });
        } else if (sql.includes("UPDATE ai_tuner_requests SET status='uncertain_billed'")) {
            const r = tables.ai_tuner_requests.get(args[args.length - 1]);
            if (r) { r.status = 'uncertain_billed'; }
        } else if (sql.includes("SET status = 'completed'")) {
            const r = tables.ai_tuner_requests.get(args[args.length - 1]);
            if (r) { r.status = 'completed'; r.total_tokens = args[3]; r.response_json = args[5]; }
        } else if (sql.includes('UPDATE ai_tuner_daily_budget') && sql.includes('input_tokens = input_tokens + ?')) {
            const b = tables.ai_tuner_daily_budget.get(args[11]);
            if (b) {
                b.total_tokens = Math.max(0, b.total_tokens + args[0]);
                b.input_tokens += args[1];
                b.output_tokens += args[2];
                b.estimated_cost_usd = Math.max(0, b.estimated_cost_usd + args[3]);
                b.internal_test_requests = (b.internal_test_requests || 0) + args[4];
                b.internal_test_tokens = (b.internal_test_tokens || 0) + args[5];
                b.pro_requests = (b.pro_requests || 0) + args[6];
                b.pro_tokens = (b.pro_tokens || 0) + args[7];
                b.promo_requests = (b.promo_requests || 0) + args[8];
                b.promo_tokens = (b.promo_tokens || 0) + args[9];
            }
        } else if (sql.includes('UPDATE pro_accounts SET ai_tokens_remaining')) {
            const a = tables.pro_accounts.get(args[3]);
            if (a) a.ai_tokens_remaining = Math.max(0, a.ai_tokens_remaining - args[0]);
        } else if (sql.includes('DELETE FROM pro_stats_cache')) {
            tables.pro_stats_cache.clear();
        } else if (sql.includes('INSERT OR REPLACE INTO pro_stats_cache')) {
            tables.pro_stats_cache.set(args[0], { key: args[0], payload_json: args[1], updated_at: args[2] });
        } else if (sql.includes('INSERT INTO audit_logs')) {
            tables.audit_logs.push(args);
        } else if (sql.includes('UPDATE ai_tuner_daily_budget SET failed_requests')) {
            const b = tables.ai_tuner_daily_budget.get(args[1]);
            if (b) b.failed_requests += 1;
        }
    };

    const firstStmt = (sql, args) => {
        if (sql.includes('FROM pro_devices WHERE install_id_hash=?')) {
            for (const d of tables.pro_devices.values()) if (d.install_id_hash === args[0]) return { ...d };
            return null;
        }
        if (sql.includes('UPDATE pro_cards') && sql.includes("SET status = 'redeemed'")) {
            for (const c of tables.pro_cards.values()) {
                if (c.code_hash === args[1] && c.status === 'active' && (c.expires_at === 0 || c.expires_at > args[2])) {
                    c.status = 'redeemed'; c.redeemed_at = args[0];
                    return { ...c };
                }
            }
            return null;
        }
        if (sql.includes('FROM pro_accounts WHERE id=?')) return tables.pro_accounts.get(args[0]) ? { ...tables.pro_accounts.get(args[0]) } : null;
        if (sql.includes('FROM pro_accounts WHERE recovery_code_hash=?')) {
            for (const a of tables.pro_accounts.values()) if (a.recovery_code_hash === args[0] && a.status === args[1]) return { ...a };
            return null;
        }
        if (sql.includes('FROM challenges WHERE hash=?')) {
            const c = tables.challenges.get(args[0]);
            return c && c.expires_at > args[1] ? { ...c } : null;
        }
        if (sql.includes('INSERT INTO counters')) {
            const cur = tables.counters.get(args[0]) || { value: 0, expires_at: args[1] };
            if (cur.value >= args[2]) return null;
            cur.value += 1; tables.counters.set(args[0], cur);
            return { value: cur.value };
        }
        if (sql.includes('FROM ai_tuner_requests WHERE idempotency_key=?')) {
            const r = tables.ai_tuner_requests.get(args[0]);
            return r && r.device_id === args[1] ? { ...r } : null;
        }
        if (sql.includes('SELECT COALESCE(SUM(total_tokens), 0) AS total FROM ai_tuner_daily_budget')) {
            let sum = 0;
            for (const b of tables.ai_tuner_daily_budget.values()) {
                if (!args.length || b.day.startsWith(args[0].replace('%', ''))) sum += b.total_tokens;
            }
            return { total: sum };
        }
        if (sql.includes('UPDATE ai_tuner_daily_budget') && sql.includes('RETURNING total_tokens')) {
            const b = tables.ai_tuner_daily_budget.get(args[3]);
            if (!b || b.circuit_open !== 0 || (b.total_tokens + args[4]) > args[5] || (b.estimated_cost_usd + args[6]) > args[7]) return null;
            b.total_requests += 1; b.total_tokens += args[0]; b.estimated_cost_usd += args[1];
            return { total_tokens: b.total_tokens, estimated_cost_usd: b.estimated_cost_usd };
        }
        if (sql.includes('UPDATE ai_tuner_users') && sql.includes('RETURNING daily_used')) {
            const u = tables.ai_tuner_users.get(args[1]);
            if (!u || u.daily_used >= args[4] || u.monthly_used >= args[5]) return null;
            u.daily_used += 1; u.monthly_used += 1;
            return { daily_used: u.daily_used, monthly_used: u.monthly_used };
        }
        if (sql.includes('UPDATE pro_accounts') && sql.includes('RETURNING ai_calls_remaining')) {
            const a = tables.pro_accounts.get(args[2]);
            if (!a || a.ai_calls_remaining <= 0) return null;
            a.ai_calls_remaining -= 1; a.ai_tokens_remaining = Math.max(0, a.ai_tokens_remaining - args[0]);
            return { ai_calls_remaining: a.ai_calls_remaining };
        }
        if (sql.includes('SELECT ai_calls_remaining FROM pro_accounts')) {
            const a = tables.pro_accounts.get(args[0]);
            return a ? { ai_calls_remaining: a.ai_calls_remaining } : null;
        }
        if (sql.includes('FROM pro_stats_cache')) return tables.pro_stats_cache.get(args[0]) || null;
        if (sql.includes('FROM ai_tuner_daily_budget WHERE day=?')) return tables.ai_tuner_daily_budget.get(args[0]) || null;
        if (sql.includes('SUM(total_requests)')) {
            let reqs = 0, tokens = 0, in_tokens = 0, out_tokens = 0, cost = 0, failed = 0, rate_limited = 0, it_reqs = 0, it_tokens = 0, pro_reqs = 0, pro_tokens = 0, promo_reqs = 0, promo_tokens = 0;
            for (const b of tables.ai_tuner_daily_budget.values()) {
                reqs += b.total_requests; tokens += b.total_tokens; in_tokens += b.input_tokens;
                out_tokens += b.output_tokens; cost += b.estimated_cost_usd; failed += b.failed_requests;
                rate_limited += b.rate_limited_requests;
                it_reqs += (b.internal_test_requests || 0); it_tokens += (b.internal_test_tokens || 0);
                pro_reqs += (b.pro_requests || 0); pro_tokens += (b.pro_tokens || 0);
                promo_reqs += (b.promo_requests || 0); promo_tokens += (b.promo_tokens || 0);
            }
            return { reqs, tokens, in_tokens, out_tokens, cost, failed, rate_limited, it_reqs, it_tokens, pro_reqs, pro_tokens, promo_reqs, promo_tokens };
        }
        if (sql.includes('FROM pro_accounts') && sql.includes('active_pro')) {
            return { total_accounts: tables.pro_accounts.size, active_pro: tables.pro_accounts.size, internal_testers: 0 };
        }
        if (sql.includes('FROM ai_tuner_users') && sql.includes('COUNT(*)')) return { cnt: tables.ai_tuner_users.size };
        return null;
    };

    const allStmt = (sql, args) => {
        if (sql.includes('FROM ai_tuner_config')) {
            return { results: Array.from(tables.ai_tuner_config.entries()).map(([key, value]) => ({ key, value })) };
        }
        if (sql.includes('FROM pro_devices WHERE account_id=?')) {
            return { results: Array.from(tables.pro_devices.values()).filter(d => d.account_id === args[0] && d.status === 'active') };
        }
        return { results: [] };
    };

    return {
        tables,
        prepare(sql) {
            return {
                sql, args: [],
                bind(...args) { this.args = args; return this; },
                async first() { return firstStmt(sql, this.args); },
                async all() { return allStmt(sql, this.args); },
                async run() { runStmt(sql, this.args); return { success: true }; },
            };
        },
        async batch(stmts) {
            for (const s of stmts) await s.run();
            return [];
        },
    };
}

async function createSignedDevice(installId) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const spki = Buffer.from(await crypto.subtle.exportKey('spki', kp.publicKey)).toString('base64');
    return {
        installId,
        spki,
        async signReq(path, bodyObj, deviceToken) {
            const raw = JSON.stringify({ ...bodyObj, installId });
            const ts = Date.now();
            const nonce = `n_${Math.random().toString(36).slice(2, 14)}`;
            const bodySha = await hash(raw);
            const canonical = `POST|${path}|${installId}|${ts}|${nonce}|${bodySha}`;
            const sigBytes = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(canonical)));
            const derInt = (b) => {
                let i = 0; while (i < b.length - 1 && b[i] === 0) i++;
                const slice = b[i] & 0x80 ? Uint8Array.from([0, ...b.slice(i)]) : b.slice(i);
                return Uint8Array.from([0x02, slice.length, ...slice]);
            };
            const rDer = derInt(sigBytes.slice(0, 32)), sDer = derInt(sigBytes.slice(32, 64));
            const der = Uint8Array.from([0x30, rDer.length + sDer.length, ...rDer, ...sDer]);
            return new Request(`https://feedback.20262000.xyz${path}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Pro-Token': deviceToken,
                    'X-Pro-Timestamp': String(ts),
                    'X-Pro-Nonce': nonce,
                    'X-Pro-Signature': Buffer.from(der).toString('base64'),
                },
                body: raw,
            });
        },
    };
}

test('卡密全生命周期：生成脱敏、兑换、续期、补充卡、防并发双花、撤销与换机恢复（独立于内测）', async () => {
    const db = createStage4MockDb();
    const env = { DB: db, FEEDBACK_ADMIN_TOKEN: 'admin_test_token_123456', FEEDBACK_READ_TOKEN: 'read_test_token_123456', PRO_CARD_PEPPER: 'pro_pepper_test' };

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
    for (const row of db.tables.pro_cards.values()) {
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
    const secondCard = Array.from(db.tables.pro_cards.values()).find(c => c.code_hint === genMonth.codes[1].slice(-4));
    await mutateAdminProCardStatus(env, secondCard.id, 'revoked', 'admin');
    const revokedRedeem = await redeemProCard(new Request('https://feedback.20262000.xyz/api/pro/redeem', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: genMonth.codes[1], installId: devB.installId, publicKeySpki: devB.spki }),
    }), env);
    assert.equal(revokedRedeem.status, 400);
});

test('第四阶段 AI Token 预算结算、超时不盲退防刷、紧急熔断与管理后台统计', async () => {
    const db = createStage4MockDb();
    const env = {
        DB: db,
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
    const db = createStage4MockDb();
    const env = {
        DB: db,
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
