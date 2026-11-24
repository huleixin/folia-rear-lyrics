import { json, rate, hash } from './security.mjs';
import { authenticateBetaDevice } from './beta.mjs';

// feedback-server/src/aiTuner.mjs
// 听屿音效 Pro 第三阶段服务端 AI 调音代理：
// 1. 豆包 API Key 仅读取 env.DOUBAO_API_KEY（Worker Secret），绝不下发客户端或写入日志。
// 2. 第三阶段默认关闭真实豆包调用（需 env.AI_TUNER_ENABLED === 'true' 且 D1 ai_enabled === 'true'）。
// 3. 复用 Keystore ECDSA-P256 PoP 设备验签，绝不信任客户端 isPro / 本地布尔值。
// 4. 实现并发原子额度预留、幂等防重、失败退款、每日全局预算熔断与响应 Schema 严格校验。

const DOUBAO_ARK_ENDPOINT = 'https://ark.cn-beijing.volces.com/api/v3/chat/completions';
const DEFAULT_MAX_TOKENS = 800;
const UPSTREAM_TIMEOUT_MS = 10000;
const MAX_PROMPT_LENGTH = 240;
const ESTIMATED_COST_PER_REQUEST_USD = 0.004;

const ALLOWED_EFFECT_BOUNDS = {
    highpass: { min: 20, max: 600, neutral: 20, round: true },
    lowpass: { min: 2500, max: 20000, neutral: 20000, round: true },
    drive: { min: 0, max: 0.65, neutral: 0, round: false },
    crush: { min: 0, max: 0.55, neutral: 0, round: false },
    wow: { min: 0, max: 0.5, neutral: 0, round: false },
    noise: { min: 0, max: 0.12, neutral: 0, round: false },
    width: { min: 0.25, max: 1.5, neutral: 1, round: false },
    space: { min: 0, max: 0.7, neutral: 0, round: false },
    punch: { min: 0, max: 0.7, neutral: 0, round: false },
};
const ALLOWED_EFFECT_KEYS = new Set(Object.keys(ALLOWED_EFFECT_BOUNDS));

function utcDayString(now = Date.now()) {
    return new Date(now).toISOString().slice(0, 10);
}

function utcMonthString(now = Date.now()) {
    return new Date(now).toISOString().slice(0, 7);
}

async function readAiConfig(env) {
    const rows = await env.DB.prepare('SELECT key, value FROM ai_tuner_config').all();
    const map = Object.create(null);
    for (const row of rows?.results || []) {
        map[row.key] = row.value;
    }
    return {
        aiEnabled: env.AI_TUNER_ENABLED === 'true' && map.ai_enabled === 'true',
        dailyBudgetUsd: Math.max(0.001, Number(map.daily_budget_usd || 5.0)),
        perUserDailyLimit: Math.max(1, Math.min(200, Math.floor(Number(map.per_user_daily_limit || 20)))),
        perUserMonthlyLimit: Math.max(1, Math.min(2000, Math.floor(Number(map.per_user_monthly_limit || 200)))),
        perRequestMaxTokens: Math.max(200, Math.min(1200, Math.floor(Number(map.per_request_max_tokens || DEFAULT_MAX_TOKENS)))),
    };
}

/**
 * 第四阶段卡密权益适配器：
 * 第三阶段基于已授权的内测设备身份（beta_devices）；第四阶段只需在此接入正式卡密/订阅状态即可无缝复用。
 */
export async function resolveAiEntitlement(env, device) {
    if (!device || device.status !== 'active') {
        return { allowed: false, code: 'entitlement_required', source: 'none' };
    }
    if (!['developer', 'tester'].includes(device.role)) {
        return { allowed: false, code: 'entitlement_required', source: 'none' };
    }
    return { allowed: true, source: 'beta_tester' };
}

function clampHeadroomDb(gains, effects) {
    const maxBoost = gains.reduce((acc, g) => (g > acc ? g : acc), 0);
    const positiveSum = gains.reduce((acc, g) => (g > 0 ? acc + g : acc), 0);
    const eqMargin = Math.max(maxBoost * 0.55, positiveSum * 0.14);
    const punchMargin = (effects.punch || 0) * 2.5;
    const spaceMargin = (effects.space || 0) * 1.5;
    const widthMargin = (effects.width || 1) > 1 ? ((effects.width || 1) - 1) * 1.5 : 0;
    const total = Math.min(9, Math.max(0, eqMargin + punchMargin + spaceMargin + widthMargin));
    return Number((-Math.round(total * 10) / 10).toFixed(1));
}

export function validateAndSanitizeServerAiOutput(rawContent) {
    let parsed = rawContent;
    if (typeof rawContent === 'string') {
        const trimmed = rawContent.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        try {
            parsed = JSON.parse(trimmed);
        } catch {
            return { ok: false, error: 'ai_invalid_json' };
        }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: 'ai_not_object' };
    }
    const gainsRaw = parsed.gains;
    const effectsRaw = parsed.effects;
    if (!Array.isArray(gainsRaw) || gainsRaw.length !== 10) {
        return { ok: false, error: 'ai_invalid_gains' };
    }
    if (!effectsRaw || typeof effectsRaw !== 'object' || Array.isArray(effectsRaw)) {
        return { ok: false, error: 'ai_invalid_effects' };
    }
    for (const key of Object.keys(effectsRaw)) {
        if (!ALLOWED_EFFECT_KEYS.has(key)) {
            return { ok: false, error: `ai_unknown_param:${key}` };
        }
    }
    const gains = gainsRaw.map((v) => {
        const num = Number(v);
        if (!Number.isFinite(num)) return null;
        return Number(Math.min(9, Math.max(-9, num)).toFixed(2));
    });
    if (gains.some(v => v === null)) {
        return { ok: false, error: 'ai_non_finite_gain' };
    }
    const effects = {};
    for (const [key, bound] of Object.entries(ALLOWED_EFFECT_BOUNDS)) {
        const rawVal = effectsRaw[key];
        const num = rawVal === undefined ? bound.neutral : Number(rawVal);
        if (!Number.isFinite(num)) return { ok: false, error: `ai_non_finite_effect:${key}` };
        const clamped = Math.min(bound.max, Math.max(bound.min, num));
        effects[key] = bound.round ? Math.round(clamped) : Number(clamped.toFixed(4));
    }
    // 默认关闭底噪，避免静音底噪误报
    if (effectsRaw.noise === undefined) effects.noise = 0;

    const name = typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim().slice(0, 48)
        : 'AI 智能调音';
    const explanation = typeof parsed.explanation === 'string' && parsed.explanation.trim()
        ? parsed.explanation.trim().slice(0, 180)
        : '已根据你的描述生成安全音效配方。';

    const now = Date.now();
    return {
        ok: true,
        recipe: {
            schemaVersion: 1,
            id: `ai-${now.toString(36)}`,
            name,
            description: explanation,
            version: 1,
            source: 'ai',
            tier: 'user_custom',
            compatibility: {
                minEngineVersion: 1,
                supportedChannels: ['media3', 'web_audio'],
                requiresStereoForWidth: true,
            },
            params: {
                gains,
                effects,
                headroomDb: clampHeadroomDb(gains, effects),
            },
            createdAt: now,
            updatedAt: now,
        },
        explanation,
    };
}

async function refundReservedQuota(env, deviceId, idempotencyKey, day, month, costUsd, now) {
    await env.DB.prepare(
        `UPDATE ai_tuner_users
         SET daily_used = MAX(0, daily_used - 1),
             monthly_used = MAX(0, monthly_used - 1),
             updated_at = ?
         WHERE device_id = ? AND daily_reset_day = ? AND monthly_reset_month = ?`,
    ).bind(now, deviceId, day, month).run();

    await env.DB.prepare(
        `UPDATE ai_tuner_daily_budget
         SET total_requests = MAX(0, total_requests - 1),
             estimated_cost_usd = MAX(0, estimated_cost_usd - ?),
             updated_at = ?
         WHERE day = ?`,
    ).bind(costUsd, now, day).run();

    await env.DB.prepare(
        `UPDATE ai_tuner_requests
         SET status = 'failed_refunded', estimated_cost_usd = 0, updated_at = ?
         WHERE idempotency_key = ? AND device_id = ?`,
    ).bind(now, idempotencyKey, deviceId).run();
}

/** POST /api/ai/tuner/status — 查询当前设备 AI 调音师可用状态与剩余额度（走 PoP 鉴权） */
export async function getAiTunerStatus(req, env) {
    const rawText = await req.text();
    const auth = await authenticateBetaDevice(req, env, '/api/ai/tuner/status', rawText);
    if (!auth.ok) {
        return json({ ok: false, code: 'unauthorized', message: auth.error }, auth.status);
    }
    const config = await readAiConfig(env);
    const entitlement = await resolveAiEntitlement(env, auth.device);
    const now = Date.now();
    const day = utcDayString(now);
    const month = utcMonthString(now);

    const userRow = await env.DB.prepare('SELECT * FROM ai_tuner_users WHERE device_id=?').bind(auth.device.id).first();
    const dailyUsed = userRow && userRow.daily_reset_day === day ? Number(userRow.daily_used || 0) : 0;
    const monthlyUsed = userRow && userRow.monthly_reset_month === month ? Number(userRow.monthly_used || 0) : 0;

    return json({
        ok: true,
        remoteEnabled: config.aiEnabled,
        entitled: entitlement.allowed,
        entitlementSource: entitlement.source,
        remainingDailyQuota: Math.max(0, config.perUserDailyLimit - dailyUsed),
        remainingMonthlyQuota: Math.max(0, config.perUserMonthlyLimit - monthlyUsed),
    });
}

/** POST /api/ai/tuner — 受保护的服务端豆包 AI 调音代理 */
export async function handleAiTunerRequest(req, env, fetchImpl = fetch) {
    const rawText = await req.text();
    if (rawText.length > 8192) {
        return json({ ok: false, code: 'unauthorized', message: '请求体积过大' }, 413);
    }

    const auth = await authenticateBetaDevice(req, env, '/api/ai/tuner', rawText);
    if (!auth.ok) {
        return json({ ok: false, code: 'unauthorized', message: '当前设备未授权或测试凭证无效' }, auth.status);
    }

    const config = await readAiConfig(env);
    if (!config.aiEnabled) {
        return json({
            ok: false,
            code: 'entitlement_required',
            message: 'AI 调音师云端模型测试尚未开放，当前请使用本地测试模式。',
        }, 403);
    }

    const entitlement = await resolveAiEntitlement(env, auth.device);
    if (!entitlement.allowed) {
        return json({
            ok: false,
            code: 'entitlement_required',
            message: '当前设备暂未开通 AI 调音师云端测试权限。',
        }, 403);
    }

    const body = auth.body || {};
    const prompt = typeof body.prompt === 'string' ? body.prompt.replace(/[\u0000-\u001f]/g, ' ').trim() : '';
    const idempotencyKey = typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const targetChannel = body.targetChannel === 'web_audio' ? 'web_audio' : 'media3';

    if (!prompt || prompt.length > MAX_PROMPT_LENGTH) {
        return json({ ok: false, code: 'unsafe_recipe_rejected', message: '调音描述长度不合法（1~240 字）' }, 400);
    }
    if (!/^[a-zA-Z0-9_-]{8,96}$/.test(idempotencyKey)) {
        return json({ ok: false, code: 'unsafe_recipe_rejected', message: '缺少合法的幂等请求标识' }, 400);
    }

    // 速率限制：每设备每分钟最多 8 次请求
    if (!(await rate(env, `aituner:${auth.device.id}:${Math.floor(Date.now() / 60000)}`, 8, 120000))) {
        return json({ ok: false, code: 'rate_limited', message: '调音请求过于频繁，请稍后再试' }, 429);
    }

    // 幂等检查：已完成请求直接返回缓存结果，不重复扣费与调模型
    const existingReq = await env.DB.prepare(
        'SELECT status, response_json FROM ai_tuner_requests WHERE idempotency_key=? AND device_id=?',
    ).bind(idempotencyKey, auth.device.id).first();
    if (existingReq) {
        if (existingReq.status === 'completed' && existingReq.response_json) {
            try {
                return json(JSON.parse(existingReq.response_json), 200);
            } catch {
                // fallback
            }
        }
        if (existingReq.status === 'reserved') {
            return json({ ok: false, code: 'rate_limited', message: '相同调音请求正在处理中' }, 409);
        }
    }

    if (!env.DOUBAO_API_KEY || !env.DOUBAO_MODEL_ID) {
        return json({ ok: false, code: 'upstream_failed', message: '服务端 AI 模型凭据尚未配置' }, 503);
    }

    const now = Date.now();
    const day = utcDayString(now);
    const month = utcMonthString(now);

    // 1. 初始化/跨日跨月重置用户额度记录
    await env.DB.prepare(
        `INSERT INTO ai_tuner_users(device_id, entitlement_source, daily_used, daily_reset_day, monthly_used, monthly_reset_month, updated_at)
         VALUES(?, ?, 0, ?, 0, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET
            daily_used = CASE WHEN daily_reset_day = excluded.daily_reset_day THEN daily_used ELSE 0 END,
            daily_reset_day = excluded.daily_reset_day,
            monthly_used = CASE WHEN monthly_reset_month = excluded.monthly_reset_month THEN monthly_used ELSE 0 END,
            monthly_reset_month = excluded.monthly_reset_month,
            updated_at = excluded.updated_at`,
    ).bind(auth.device.id, entitlement.source, day, month, now).run();

    // 2. 初始化全局日预算记录
    await env.DB.prepare(
        `INSERT OR IGNORE INTO ai_tuner_daily_budget(day, total_requests, total_tokens, estimated_cost_usd, circuit_open, updated_at)
         VALUES(?, 0, 0, 0, 0, ?)`,
    ).bind(day, now).run();

    // 3. 原子检查并预留全局日预算（严格先拦截后调用）
    const budgetReserved = await env.DB.prepare(
        `UPDATE ai_tuner_daily_budget
         SET total_requests = total_requests + 1,
             estimated_cost_usd = estimated_cost_usd + ?,
             updated_at = ?
         WHERE day = ? AND circuit_open = 0 AND (estimated_cost_usd + ?) <= ?
         RETURNING estimated_cost_usd`,
    ).bind(ESTIMATED_COST_PER_REQUEST_USD, now, day, ESTIMATED_COST_PER_REQUEST_USD, config.dailyBudgetUsd).first();

    if (!budgetReserved) {
        return json({
            ok: false,
            code: 'global_budget_exhausted',
            message: '今日云端 AI 调音全局预算已达上限，已自动切换保护状态，请使用本地官方声境。',
        }, 429);
    }

    // 4. 原子检查并预留用户日/月额度（防并发超发）
    const userReserved = await env.DB.prepare(
        `UPDATE ai_tuner_users
         SET daily_used = daily_used + 1,
             monthly_used = monthly_used + 1,
             updated_at = ?
         WHERE device_id = ? AND daily_reset_day = ? AND monthly_reset_month = ?
           AND daily_used < ? AND monthly_used < ?
         RETURNING daily_used, monthly_used`,
    ).bind(now, auth.device.id, day, month, config.perUserDailyLimit, config.perUserMonthlyLimit).first();

    if (!userReserved) {
        // 回滚刚才预留的全局预算
        await env.DB.prepare(
            `UPDATE ai_tuner_daily_budget
             SET total_requests = MAX(0, total_requests - 1),
                 estimated_cost_usd = MAX(0, estimated_cost_usd - ?),
                 updated_at = ?
             WHERE day = ?`,
        ).bind(ESTIMATED_COST_PER_REQUEST_USD, now, day).run();

        return json({
            ok: false,
            code: 'user_quota_exceeded',
            message: '你的 AI 调音额度已用尽，已保存的本地配方仍可无限免费使用。',
        }, 429);
    }

    // 5. 写入幂等占位记录
    await env.DB.prepare(
        `INSERT OR REPLACE INTO ai_tuner_requests(idempotency_key, device_id, status, estimated_cost_usd, response_json, created_at, updated_at)
         VALUES(?, ?, 'reserved', ?, '', ?, ?)`,
    ).bind(idempotencyKey, auth.device.id, ESTIMATED_COST_PER_REQUEST_USD, now, now).run();

    // 6. 发起受约束的豆包上游调用（不发送音频、Cookie 或隐私，只发调音描述与通道能力）
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
        const systemPrompt = [
            '你是听屿音乐播放器的专业安全调音师。仅根据用户听感描述输出严格 JSON，禁止输出 Markdown 或多余解释。',
            'JSON 字段固定为: {"name": string, "explanation": string, "gains": number[10], "effects": {"highpass": number, "lowpass": number, "drive": number, "crush": number, "wow": number, "noise": 0, "width": number, "space": number, "punch": number}}。',
            'gains 为 10 段 EQ (-9~+9 dB)，禁止靠整体拉高音量模拟好声音，默认 noise=0。',
            `当前目标通道: ${targetChannel}。`,
        ].join('\n');

        const upstreamRes = await fetchImpl(DOUBAO_ARK_ENDPOINT, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${env.DOUBAO_API_KEY}`,
            },
            body: JSON.stringify({
                model: env.DOUBAO_MODEL_ID,
                max_tokens: config.perRequestMaxTokens,
                temperature: 0.4,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: prompt },
                ],
            }),
            signal: controller.signal,
        });

        if (!upstreamRes.ok) {
            await refundReservedQuota(env, auth.device.id, idempotencyKey, day, month, ESTIMATED_COST_PER_REQUEST_USD, Date.now());
            return json({ ok: false, code: 'upstream_failed', message: 'AI 模型服务响应异常，已退回本次额度。' }, 502);
        }

        const upstreamData = await upstreamRes.json();
        const content = upstreamData?.choices?.[0]?.message?.content;
        const validated = validateAndSanitizeServerAiOutput(content);
        if (!validated.ok) {
            await refundReservedQuota(env, auth.device.id, idempotencyKey, day, month, ESTIMATED_COST_PER_REQUEST_USD, Date.now());
            return json({ ok: false, code: 'unsafe_recipe_rejected', message: 'AI 返回参数未通过安全校验，已退回本次额度。' }, 422);
        }

        const totalTokens = Number(upstreamData?.usage?.total_tokens || 0);
        if (totalTokens > 0) {
            await env.DB.prepare(
                'UPDATE ai_tuner_daily_budget SET total_tokens = total_tokens + ?, updated_at = ? WHERE day = ?',
            ).bind(totalTokens, Date.now(), day).run();
        }

        const responseBody = {
            ok: true,
            recipe: validated.recipe,
            explanation: validated.explanation,
            remainingQuota: Math.max(0, config.perUserDailyLimit - Number(userReserved.daily_used)),
        };

        await env.DB.prepare(
            `UPDATE ai_tuner_requests SET status = 'completed', response_json = ?, updated_at = ? WHERE idempotency_key = ?`,
        ).bind(JSON.stringify(responseBody), Date.now(), idempotencyKey).run();

        // 脱敏日志：仅记录哈希后的请求摘要，绝不记录 API Key 或完整用户隐私
        const promptHash = (await hash(prompt)).slice(0, 12);
        console.info(`[ai-tuner] completed device=${auth.device.id} promptHash=${promptHash} tokens=${totalTokens}`);

        return json(responseBody, 200);
    } catch {
        await refundReservedQuota(env, auth.device.id, idempotencyKey, day, month, ESTIMATED_COST_PER_REQUEST_USD, Date.now());
        return json({ ok: false, code: 'upstream_failed', message: 'AI 模型请求超时或失败，已退回本次额度。' }, 504);
    } finally {
        clearTimeout(timer);
    }
}
