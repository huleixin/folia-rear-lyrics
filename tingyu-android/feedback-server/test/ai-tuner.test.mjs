import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { hash } from '../src/security.mjs';
import { handleAiTunerRequest, getAiTunerStatus, validateAndSanitizeServerAiOutput } from '../src/aiTuner.mjs';

if (!globalThis.crypto) {
    globalThis.crypto = webcrypto;
}

function createMockDb(initialConfig = { ai_enabled: 'false', daily_budget_usd: '0.008', per_user_daily_limit: '2', per_user_monthly_limit: '10', per_request_max_tokens: '800' }) {
    const devices = new Map();
    const challenges = new Map();
    const users = new Map();
    const requests = new Map();
    const budgets = new Map();
    const config = new Map(Object.entries(initialConfig));
    const counters = new Map();

    return {
        devices,
        users,
        requests,
        budgets,
        config,
        prepare(sql) {
            return {
                sql,
                args: [],
                bind(...args) {
                    this.args = args;
                    return this;
                },
                async first() {
                    if (sql.includes('FROM beta_devices WHERE install_id_hash=?')) {
                        for (const d of devices.values()) {
                            if (d.install_id_hash === this.args[0]) return { ...d };
                        }
                        return null;
                    }
                    if (sql.includes('FROM challenges WHERE hash=?')) {
                        const row = challenges.get(this.args[0]);
                        return row && row.expires_at > this.args[1] ? { ...row } : null;
                    }
                    if (sql.includes('INSERT INTO counters')) {
                        const [key, exp, limit] = this.args;
                        const cur = counters.get(key) || { value: 0, expires_at: exp };
                        if (cur.value >= limit) return null;
                        cur.value += 1;
                        counters.set(key, cur);
                        return { value: cur.value };
                    }
                    if (sql.includes('FROM ai_tuner_users WHERE device_id=?')) {
                        return users.get(this.args[0]) || null;
                    }
                    if (sql.includes('FROM ai_tuner_requests WHERE idempotency_key=?')) {
                        const row = requests.get(this.args[0]);
                        return row && row.device_id === this.args[1] ? { ...row } : null;
                    }
                    if (sql.includes('RETURNING idempotency_key')) {
                        const [key, devId, actorType, model, cost, created, updated] = this.args;
                        const prior = requests.get(key);
                        if (prior && (prior.device_id !== devId || !['refunded', 'failed_refunded'].includes(prior.status))) return null;
                        requests.set(key, { idempotency_key:key, device_id:devId, status:'reserving', actorType, model, estimated_cost_usd:cost, created_at:created, updated_at:updated });
                        return { idempotency_key:key };
                    }
                    if (sql.includes('AS total_all')) {
                        const prefix = String(this.args[0] || '').replace(/%$/, '');
                        let totalAll = 0;
                        let totalMonth = 0;
                        for (const [day, row] of budgets.entries()) {
                            const tok = Number(row.total_tokens || 0);
                            totalAll += tok;
                            if (!prefix || String(day).startsWith(prefix)) totalMonth += tok;
                        }
                        return { total_all: totalAll, total_month: totalMonth };
                    }
                    if (sql.includes('SELECT COALESCE(SUM(total_tokens), 0) AS total FROM ai_tuner_daily_budget')) {
                        return { total: 0 };
                    }
                    if (sql.includes('UPDATE ai_tuner_daily_budget') && sql.includes('RETURNING')) {
                        const [tok, cost, now, day, tokAdd, tokCap, costAdd, cap] = this.args;
                        const row = budgets.get(day);
                        if (!row || row.circuit_open !== 0 || (row.estimated_cost_usd + costAdd) > cap + 1e-9 || (row.total_tokens + tokAdd) > tokCap) return null;
                        row.total_requests += 1;
                        row.total_tokens += tok;
                        row.estimated_cost_usd = Number((row.estimated_cost_usd + cost).toFixed(6));
                        row.updated_at = now;
                        return { total_tokens: row.total_tokens, estimated_cost_usd: row.estimated_cost_usd };
                    }
                    if (sql.includes('UPDATE ai_tuner_users') && sql.includes('RETURNING daily_used')) {
                        const [now, devId, day, month, dLim, mLim] = this.args;
                        const row = users.get(devId);
                        if (!row || row.daily_reset_day !== day || row.monthly_reset_month !== month) return null;
                        if (row.daily_used >= dLim || row.monthly_used >= mLim) return null;
                        row.daily_used += 1;
                        row.monthly_used += 1;
                        row.updated_at = now;
                        return { daily_used: row.daily_used, monthly_used: row.monthly_used };
                    }
                    return null;
                },
                async all() {
                    if (sql.includes('FROM ai_tuner_config')) {
                        return { results: Array.from(config.entries()).map(([key, value]) => ({ key, value })) };
                    }
                    return { results: [] };
                },
                async run() {
                    if (sql.includes('INSERT OR REPLACE INTO challenges')) {
                        challenges.set(this.args[0], { hash: this.args[0], expires_at: this.args[1] });
                    } else if (sql.includes('INSERT INTO ai_tuner_users')) {
                        const [devId, src, day, month, now] = this.args;
                        const existing = users.get(devId);
                        if (!existing) {
                            users.set(devId, {
                                device_id: devId,
                                entitlement_source: src,
                                daily_used: 0,
                                daily_reset_day: day,
                                monthly_used: 0,
                                monthly_reset_month: month,
                                updated_at: now,
                            });
                        } else {
                            if (existing.daily_reset_day !== day) existing.daily_used = 0;
                            if (existing.monthly_reset_month !== month) existing.monthly_used = 0;
                            existing.daily_reset_day = day;
                            existing.monthly_reset_month = month;
                            existing.updated_at = now;
                        }
                    } else if (sql.includes('INSERT OR IGNORE INTO ai_tuner_daily_budget')) {
                        const [day, now] = this.args;
                        if (!budgets.has(day)) {
                            budgets.set(day, { day, total_requests: 0, total_tokens: 0, estimated_cost_usd: 0, circuit_open: 0, updated_at: now });
                        }
                    } else if (sql.includes('UPDATE ai_tuner_users') && sql.includes('MAX(0, daily_used - 1)')) {
                        const [now, devId] = this.args;
                        const row = users.get(devId);
                        if (row) {
                            row.daily_used = Math.max(0, row.daily_used - 1);
                            row.monthly_used = Math.max(0, row.monthly_used - 1);
                            row.updated_at = now;
                        }
                    } else if (sql.includes('UPDATE ai_tuner_daily_budget') && sql.includes('MAX(0, total_requests - 1)')) {
                        const [tok, cost, now, day] = this.args;
                        const row = budgets.get(day);
                        if (row) {
                            row.total_requests = Math.max(0, row.total_requests - 1);
                            row.total_tokens = Math.max(0, (row.total_tokens || 0) - tok);
                            row.estimated_cost_usd = Math.max(0, Number((row.estimated_cost_usd - cost).toFixed(6)));
                            row.updated_at = now;
                        }
                    } else if (sql.includes("SET status='reserved'")) {
                        const row = requests.get(this.args[2]);
                        if (row) row.status = 'reserved';
                    } else if (sql.includes('DELETE FROM ai_tuner_requests')) {
                        if (['reserving', 'reserved'].includes(requests.get(this.args[0])?.status)) requests.delete(this.args[0]);
                    } else if (sql.includes("SET status='refunded'") || sql.includes("SET status = 'refunded'")) {
                        const [errCode, errMsg, latency, now, key] = this.args;
                        const row = requests.get(key);
                        if (row) {
                            row.status = 'refunded';
                            row.error_code = errCode;
                            row.error_message = errMsg;
                            row.latency_ms = latency;
                            row.estimated_cost_usd = 0;
                            row.updated_at = now;
                        }
                    } else if (sql.includes("SET status = 'failed_refunded'")) {
                        const [now, key] = this.args;
                        const row = requests.get(key);
                        if (row) { row.status = 'failed_refunded'; row.estimated_cost_usd = 0; row.updated_at = now; }
                    } else if (sql.includes("SET status = 'completed'")) {
                        const hasDeviceGuard = sql.includes('AND device_id=?') || sql.includes('AND device_id = ?');
                        const key = hasDeviceGuard ? this.args[this.args.length - 2] : this.args[this.args.length - 1];
                        const updatedAt = hasDeviceGuard ? this.args[this.args.length - 3] : this.args[this.args.length - 2];
                        const resJson = hasDeviceGuard ? this.args[this.args.length - 4] : this.args[this.args.length - 3];
                        const row = requests.get(key);
                        if (row) { row.status = 'completed'; row.response_json = resJson; row.updated_at = updatedAt; }
                    } else if (sql.includes('SET total_tokens = total_tokens + ?') || sql.includes('SET total_tokens = MAX(0, total_tokens + ?)')) {
                        const [tokens, now, day] = this.args;
                        const row = budgets.get(day);
                        if (row) { row.total_tokens = Math.max(0, (row.total_tokens || 0) + tokens); row.updated_at = now; }
                    }
                    return { success: true };
                },
            };
        },
        async batch(statements) {
            const out = [];
            for (const stmt of statements) {
                const sql = String(stmt.sql || '');
                if (sql.includes('RETURNING')) {
                    const row = await stmt.first();
                    out.push({ results: row ? [row] : [], success: true });
                } else if (/^\s*SELECT\b/i.test(sql)) {
                    if (sql.includes('FROM ai_tuner_config')) {
                        const res = await stmt.all();
                        out.push({ results: res.results || [], success: true });
                    } else {
                        const row = await stmt.first();
                        out.push({ results: row ? [row] : [], success: true });
                    }
                } else {
                    await stmt.run();
                    out.push({ results: [], success: true });
                }
            }
            return out;
        },
    };
}

async function makeDeviceFixture(db, env) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const spki = Buffer.from(await crypto.subtle.exportKey('spki', kp.publicKey)).toString('base64');
    const installId = '11111111-2222-4333-8444-555555555555';
    const deviceToken = 'tok_abcdefghijklmnopqrstuvwxyz_0123456789';
    const pepper = String(env.FEEDBACK_ADMIN_TOKEN).slice(0, 24);
    const installHash = await hash(`ty-beta-device-v1:${pepper}:${installId}`);
    const tokenHash = await hash(deviceToken);
    db.devices.set('dev-1', {
        id: 'dev-1',
        install_id_hash: installHash,
        token_hash: tokenHash,
        public_key_spki: spki,
        role: 'developer',
        status: 'active',
        expires_at: 0,
        app_version_name: '1.5.138',
        app_version_code: 354,
        active_channel: 'private_beta',
    });
    return {
        installId,
        deviceToken,
        async buildSignedReq(path, bodyObj) {
            const raw = JSON.stringify({ ...bodyObj, installId });
            const ts = Date.now();
            const nonce = `nonce_${Math.random().toString(36).slice(2, 14)}`;
            const bodySha = await hash(raw);
            const canonical = `POST|${path}|${installId}|${ts}|${nonce}|${bodySha}`;
            const sigBytes = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(canonical));
            // Node crypto.subtle ECDSA returns P1363; convert to minimal DER for derToP1363
            const p1363 = new Uint8Array(sigBytes);
            const r = p1363.slice(0, 32), s = p1363.slice(32, 64);
            const derInt = (b) => {
                let i = 0; while (i < b.length - 1 && b[i] === 0) i++;
                const slice = b[i] & 0x80 ? Uint8Array.from([0, ...b.slice(i)]) : b.slice(i);
                return Uint8Array.from([0x02, slice.length, ...slice]);
            };
            const rDer = derInt(r), sDer = derInt(s);
            const der = Uint8Array.from([0x30, rDer.length + sDer.length, ...rDer, ...sDer]);
            return new Request(`https://feedback.20262000.xyz${path}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Beta-Token': deviceToken,
                    'X-Beta-Timestamp': String(ts),
                    'X-Beta-Nonce': nonce,
                    'X-Beta-Signature': Buffer.from(der).toString('base64'),
                },
                body: raw,
            });
        },
    };
}

test('服务端默认关闭真实豆包调用，且拒绝未授权与伪造 isPro', async () => {
    const db = createMockDb();
    const env = { DB: db, FEEDBACK_ADMIN_TOKEN: 'admin_secret_token_for_test_only', FEEDBACK_READ_TOKEN: 'read_token', AI_TUNER_ENABLED: 'false' };
    const dev = await makeDeviceFixture(db, env);

    const unauthRes = await handleAiTunerRequest(new Request('https://feedback.20262000.xyz/api/ai/tuner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPro: true, prompt: '震撼低音', idempotencyKey: 'ait-12345678' }),
    }), env);
    assert.equal(unauthRes.status, 401);

    const closedRes = await handleAiTunerRequest(await dev.buildSignedReq('/api/ai/tuner', {
        isPro: true,
        prompt: '震撼低音',
        idempotencyKey: 'ait-closed-1234',
    }), env);
    assert.equal(closedRes.status, 403);
    const closedJson = await closedRes.json();
    assert.equal(closedJson.code, 'entitlement_required');
});

test('服务端原子扣减、幂等重放、失败退款与全局日预算熔断', async () => {
    const db = createMockDb({ ai_enabled: 'true', daily_budget_usd: '0.0024', per_user_daily_limit: '5', per_user_monthly_limit: '10', per_request_max_tokens: '800' });
    const env = {
        DB: db,
        FEEDBACK_ADMIN_TOKEN: 'admin_secret_token_for_test_only',
        FEEDBACK_READ_TOKEN: 'read_token',
        AI_TUNER_ENABLED: 'true',
        DOUBAO_API_KEY: 'test-secret-key',
        DOUBAO_MODEL_ID: 'doubao-seed-test',
    };
    const dev = await makeDeviceFixture(db, env);

    // 1. 上游明确未计费拒绝（401/403）时自动退款
    const failFetch = async () => new Response('upstream unauthorized', { status: 401 });
    const failRes = await handleAiTunerRequest(await dev.buildSignedReq('/api/ai/tuner', {
        prompt: '像在 Livehouse',
        idempotencyKey: 'ait-fail-0001',
    }), env, failFetch);
    assert.equal(failRes.status, 502);
    assert.equal(db.users.get('dev-1').daily_used, 0);

    // 2. 正常响应 + 幂等重放不重复扣费
    let fetchCount = 0;
    const okFetch = async () => {
        fetchCount += 1;
        return new Response(JSON.stringify({
            choices: [{ message: { content: JSON.stringify({ name: 'Livehouse', explanation: '开阔氛围', gains: [2, 1, 0, -1, 0, 1, 2, 2, 1, 0], effects: { width: 1.35, space: 0.4, noise: 0 } }) } }],
            usage: { total_tokens: 320 },
        }), { status: 200 });
    };
    const ok1 = await handleAiTunerRequest(await dev.buildSignedReq('/api/ai/tuner', {
        prompt: '像在 Livehouse',
        idempotencyKey: 'ait-ok-0001',
    }), env, okFetch);
    assert.equal(ok1.status, 200);
    assert.equal(db.users.get('dev-1').daily_used, 1);

    const replay = await handleAiTunerRequest(await dev.buildSignedReq('/api/ai/tuner', {
        prompt: '像在 Livehouse',
        idempotencyKey: 'ait-ok-0001',
    }), env, okFetch);
    assert.equal(replay.status, 200);
    assert.equal(fetchCount, 1);
    assert.equal(db.users.get('dev-1').daily_used, 1);

    // 3. 第 2 次成功耗尽日预算 0.008 USD，第 3 次触发全局预算熔断
    const ok2 = await handleAiTunerRequest(await dev.buildSignedReq('/api/ai/tuner', {
        prompt: '温柔一点',
        idempotencyKey: 'ait-ok-0002',
    }), env, okFetch);
    assert.equal(ok2.status, 200);

    const budgetBlocked = await handleAiTunerRequest(await dev.buildSignedReq('/api/ai/tuner', {
        prompt: '再来一次',
        idempotencyKey: 'ait-ok-0003',
    }), env, okFetch);
    assert.equal(budgetBlocked.status, 429);
    const budgetJson = await budgetBlocked.json();
    assert.equal(budgetJson.code, 'global_budget_exhausted');

    const statusRes = await getAiTunerStatus(await dev.buildSignedReq('/api/ai/tuner/status', {}), env);
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.remainingDailyQuota, 8);
});

test('服务端 Schema 校验拒绝未知参数', () => {
    const bad = validateAndSanitizeServerAiOutput({ gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], effects: { hack: 1 } });
    assert.equal(bad.ok, false);
});
