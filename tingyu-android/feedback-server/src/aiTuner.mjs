import { json, rate, hash } from './security.mjs';
import { authenticateBetaDevice } from './beta.mjs';
import { authenticateProDevice, formatProEntitlementSnapshot } from './proCards.mjs';

// feedback-server/src/aiTuner.mjs
// 听屿音效 Pro 第四阶段服务端豆包 AI 调音代理：
// 1. 豆包 API Key 仅读取 env.DOUBAO_API_KEY（Worker Secret），模型与地址由服务端可信配置管理。
// 2. 支持 local_only / internal_test（默认）/ public_pro 三种模式，正式 Pro 服务默认关闭。
// 3. 严格 PoP 设备签名鉴权（Pro 设备优先，internal_test 兼容内测白名单），绝不信任客户端 isPro。
// 4. 保守 Token 预留 + 实际 usage 差额结算 + 超时不盲目退款防刷 + 每日/首轮累计/月度预算熔断。

function estimateConservativeTokens(text) {
    // 中文/混合文本按每字符 1.5 Token 保守估算，确保并发预留绝不低估输入开销
    return Math.ceil(String(text || '').length * 1.5);
}

const SYSTEM_PROMPT_TEMPLATE = [
    '你是听屿音乐播放器的专业安全调音师。仅根据用户听感描述输出严格 JSON，禁止输出 Markdown 或多余解释。',
    'JSON 字段固定为: {"name": string, "explanation": string, "gains": number[10], "effects": {"highpass": number, "lowpass": number, "drive": number, "crush": number, "wow": number, "noise": 0, "width": number, "space": number, "punch": number}}。',
    'gains 为 10 段 EQ (-9~+9 dB)，禁止靠整体拉高音量模拟好声音，默认 noise=0。explanation 用通俗人话，不超过 60 字。',
].join('\n');
const DEFAULT_DOUBAO_API_URL = 'https://ark.cn-beijing.volces.com/api/v3/chat/completions';
const DEFAULT_DOUBAO_MODEL_ID = 'doubao-seed-2-1-lite-260915';
const UPSTREAM_TIMEOUT_MS = 12000;
const MAX_PROMPT_LENGTH = 240;
const MAX_HISTORY_TURNS = 4;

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

export async function readAiConfig(env) {
    const rows = await env.DB.prepare('SELECT key, value FROM ai_tuner_config').all();
    const map = Object.create(null);
    for (const row of rows?.results || []) {
        map[row.key] = row.value;
    }
    return {
        aiEnabled: env.AI_TUNER_ENABLED === 'true' && map.ai_enabled === 'true',
        serviceMode: ['local_only', 'internal_test', 'public_pro'].includes(map.ai_service_mode)
            ? map.ai_service_mode
            : 'internal_test',
        publicProEnabled: map.public_pro_ai_enabled === 'true',
        promoAiEnabled: map.promo_ai_enabled === 'true',
        hifiProEnabled: map.hifi_pro_enabled !== 'false',
        usbExclusiveDefaultEnabled: map.usb_exclusive_default_enabled === 'true',
        doubaoApiUrl: env.DOUBAO_API_URL || map.doubao_api_url || DEFAULT_DOUBAO_API_URL,
        doubaoModelId: env.DOUBAO_MODEL_ID || map.doubao_model_id || DEFAULT_DOUBAO_MODEL_ID,
        freePoolReferenceTokens: Math.max(0, Math.floor(Number(map.free_pool_reference_tokens || 500000))),
        roundTestTokenCap: Math.max(500, Math.floor(Number(map.round_test_token_cap || 20000))),
        dailyTestTokenCap: Math.max(500, Math.floor(Number(map.daily_test_token_cap || 5000))),
        monthlyTokenCap: Math.max(1000, Math.floor(Number(map.monthly_token_cap || 100000))),
        dailyBudgetUsd: Math.max(0.001, Number(map.daily_budget_usd || 5.0)),
        perTesterDailyCalls: Math.max(1, Math.min(100, Math.floor(Number(map.per_tester_daily_calls || 10)))),
        perProDailyCalls: Math.max(1, Math.min(200, Math.floor(Number(map.per_pro_daily_calls || 30)))),
        perUserMonthlyLimit: Math.max(1, Math.min(2000, Math.floor(Number(map.per_user_monthly_limit || 200)))),
        perRequestMaxTokens: Math.max(200, Math.min(1200, Math.floor(Number(map.per_request_max_tokens || 800)))),
        reservedTokensPerCall: Math.max(200, Math.min(2000, Math.floor(Number(map.per_request_reserved_tokens || 900)))),
        costPer1kTokensUsd: Math.max(0.0001, Number(map.estimated_cost_per_1k_tokens_usd || 0.0008)),
    };
}

/**
 * 统一权益解析：
 * - 正式 Pro 账户与内测设备完全解耦。
 * - internal_test 模式下仅允许明确标记 is_internal_tester=1 的 Pro 账户或有效内测白名单设备。
 * - public_pro 模式下要求有效 Pro 账户且有剩余 AI 额度。
 */
export async function resolveAiEntitlement(env, { proAuth = null, betaAuth = null, config, now = Date.now() }) {
    if (proAuth?.ok) {
        const acc = proAuth.account;
        const snap = formatProEntitlementSnapshot(acc, now);
        const paidLifetime = acc.tier === 'pro' && acc.pro_expires_at === 0;
        const paidOrCardProActive = acc.status === 'active'
            && acc.tier === 'pro'
            && (paidLifetime || acc.pro_expires_at > now);

        if (config.serviceMode === 'internal_test' && snap.isInternalTester && snap.paidAiCallsRemaining > 0) {
            return {
                allowed: true,
                source: 'pro_internal_tester',
                actorId: acc.id,
                account: acc,
                dailyCallLimit: config.perTesterDailyCalls,
                isProAccount: true,
                isPromoTrial: false,
            };
        }
        if (config.serviceMode === 'public_pro' && config.publicProEnabled && paidOrCardProActive && snap.paidAiCallsRemaining > 0) {
            return {
                allowed: true,
                source: 'pro_card',
                actorId: acc.id,
                account: acc,
                dailyCallLimit: config.perProDailyCalls,
                isProAccount: true,
                isPromoTrial: false,
            };
        }

        // 独立活动体验 AI 通道：管理员可仅开放限免活动而无须开启正式 Pro 公测或内部白名单
        const promoExpiresAt = Number(acc.promo_expires_at || 0);
        const promoCallsRemaining = Math.max(0, Number(acc.promo_ai_calls_remaining || 0));
        if (acc.promo_campaign_id) {
            if (promoExpiresAt <= now) {
                if (config.serviceMode === 'public_pro' && paidOrCardProActive && snap.paidAiCallsRemaining <= 0) {
                    return { allowed: false, code: 'user_quota_exceeded', message: '你的云端 AI 调音额度已用尽，可使用本地调音或兑换补充卡。' };
                }
                if (acc.promo_ai_calls_remaining <= 0 || promoExpiresAt > 0) {
                    return { allowed: false, code: 'entitlement_required', message: '限免活动体验期已结束，你已保存的音效配方仍可永久免费在本地使用。' };
                }
            } else if (promoCallsRemaining <= 0) {
                return { allowed: false, code: 'user_quota_exceeded', message: '本次限免活动赠送的 AI 调音次数已用尽（不每日刷新），已保存配方仍可永久本地使用。' };
            } else if (!config.promoAiEnabled) {
                return { allowed: false, code: 'entitlement_required', message: '限免活动云端 AI 调音暂未开放或已暂停，本地音效仍可免费使用。' };
            } else {
                const claim = await env.DB.prepare(
                    'SELECT status FROM pro_promo_claims WHERE campaign_id=? AND account_id=? LIMIT 1',
                ).bind(acc.promo_campaign_id, acc.id).first();
                const campaign = await env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(acc.promo_campaign_id).first();
                if (claim && claim.status !== 'active') {
                    return { allowed: false, code: 'entitlement_required', message: '该活动体验资格已被管理员撤销。' };
                }
                const windowOk = campaign && campaign.status === 'active'
                    && campaign.ai_enabled === 1
                    && (Number(campaign.starts_at || 0) === 0 || Number(campaign.starts_at || 0) <= now)
                    && (Number(campaign.ends_at || 0) === 0 || Number(campaign.ends_at || 0) > now);
                if (!windowOk) {
                    return { allowed: false, code: 'entitlement_required', message: '本次限免活动 AI 调用已暂停或已结束，已保存配方仍可免费使用。' };
                }
                if (Number(campaign.tokens_used || 0) >= Number(campaign.token_budget || 0)) {
                    return { allowed: false, code: 'global_budget_exhausted', message: '本次限免活动累计 Token 预算已耗尽，已自动熔断保护额度。' };
                }
                return {
                    allowed: true,
                    source: 'promo_trial',
                    actorId: acc.id,
                    account: acc,
                    campaignId: campaign.id,
                    campaign,
                    dailyCallLimit: config.perProDailyCalls,
                    isProAccount: true,
                    isPromoTrial: true,
                };
            }
        }

        if (config.serviceMode === 'internal_test') {
            if (!snap.isInternalTester) {
                return { allowed: false, code: 'entitlement_required', message: '云端豆包 AI 仅对已授权的内部测试身份或有效活动/Pro 账户开放。' };
            }
            return { allowed: false, code: 'user_quota_exceeded', message: '当前测试账户剩余 AI 额度为 0，请使用本地调音或由管理员配置测试卡额度。' };
        }
        if (config.serviceMode === 'public_pro') {
            if (!config.publicProEnabled || !paidOrCardProActive) {
                return { allowed: false, code: 'entitlement_required', message: '请先激活有效的听屿音效 Pro 权益或参与限免活动后再使用云端 AI。' };
            }
            return { allowed: false, code: 'user_quota_exceeded', message: '你的云端 AI 调音额度已用尽，可使用本地调音或兑换补充卡。' };
        }
        return { allowed: false, code: 'entitlement_required', message: '正式 Pro 云端服务暂未开放，请先参与官方限免体验活动或使用本地调音。' };
    }

    if (betaAuth?.ok && config.serviceMode === 'internal_test') {
        if (betaAuth.device.role !== 'developer') {
            return { allowed: false, code: 'entitlement_required', message: '免费版与普通内测设备默认不包含云端 AI 额度，请使用本地调音或专用测试卡。' };
        }
        return {
            allowed: true,
            source: 'beta_developer',
            actorId: betaAuth.device.id,
            account: null,
            dailyCallLimit: config.perTesterDailyCalls,
            isProAccount: false,
            isPromoTrial: false,
        };
    }

    return { allowed: false, code: 'entitlement_required', message: '普通用户默认零免费 AI 额度，请先领取限免活动或兑换 Pro 卡密。' };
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

async function authenticateCaller(req, env, path, rawText) {
    if (req.headers.has('X-Pro-Signature') || req.headers.has('X-Pro-Token')) {
        const proAuth = await authenticateProDevice(req, env, path, rawText);
        return { proAuth, betaAuth: null, body: proAuth.body };
    }
    if (req.headers.has('X-Beta-Signature') || req.headers.has('X-Beta-Token')) {
        const betaAuth = await authenticateBetaDevice(req, env, path, rawText);
        return { proAuth: null, betaAuth, body: betaAuth.body };
    }
    return { proAuth: null, betaAuth: null, body: null };
}

/** 仅在未真正发起计费请求前失败时退还预留额度 */
async function refundPreDispatchReservation(env, ent, idempotencyKey, day, month, reservedTokens, reservedCost, now) {
    const actorId = ent.actorId;
    await env.DB.prepare(
        `UPDATE ai_tuner_users
         SET daily_used = MAX(0, daily_used - 1),
             monthly_used = MAX(0, monthly_used - 1),
             updated_at = ?
         WHERE device_id = ? AND daily_reset_day = ? AND monthly_reset_month = ?`,
    ).bind(now, actorId, day, month).run();

    if (ent.isProAccount) {
        if (ent.isPromoTrial) {
            await env.DB.prepare(
                `UPDATE pro_accounts
                 SET promo_ai_calls_remaining = promo_ai_calls_remaining + 1,
                     promo_ai_calls_used = MAX(0, promo_ai_calls_used - 1),
                     updated_at = ?
                 WHERE id = ?`,
            ).bind(now, actorId).run();
            if (ent.campaignId) {
                await env.DB.prepare(
                    `UPDATE pro_promo_campaigns
                     SET tokens_used = MAX(0, tokens_used - ?),
                         requests_count = MAX(0, requests_count - 1),
                         estimated_cost_usd = MAX(0, estimated_cost_usd - ?),
                         updated_at = ?
                     WHERE id = ?`,
                ).bind(reservedTokens, reservedCost, now, ent.campaignId).run();
                await env.DB.prepare(
                    `UPDATE pro_promo_claims
                     SET ai_calls_used = MAX(0, ai_calls_used - 1),
                         ai_tokens_used = MAX(0, ai_tokens_used - ?),
                         updated_at = ?
                     WHERE campaign_id = ? AND account_id = ?`,
                ).bind(reservedTokens, now, ent.campaignId, actorId).run();
            }
        } else {
            await env.DB.prepare(
                `UPDATE pro_accounts
                 SET ai_calls_remaining = ai_calls_remaining + 1,
                     ai_tokens_remaining = ai_tokens_remaining + ?,
                     updated_at = ?
                 WHERE id = ?`,
            ).bind(reservedTokens, now, actorId).run();
        }
    }

    await env.DB.prepare(
        `UPDATE ai_tuner_daily_budget
         SET total_requests = MAX(0, total_requests - 1),
             total_tokens = MAX(0, total_tokens - ?),
             estimated_cost_usd = MAX(0, estimated_cost_usd - ?),
             failed_requests = failed_requests + 1,
             updated_at = ?
         WHERE day = ?`,
    ).bind(reservedTokens, reservedCost, now, day).run();

    await env.DB.prepare(
        `UPDATE ai_tuner_requests
         SET status = 'failed_refunded', estimated_cost_usd = 0, updated_at = ?
         WHERE idempotency_key = ? AND device_id = ?`,
    ).bind(now, idempotencyKey, actorId).run();
}

/** POST /api/ai/tuner/status — 查询设备云端 AI 可用状态与真实剩余额度 */
export async function getAiTunerStatus(req, env) {
    const rawText = await req.text();
    const { proAuth, betaAuth } = await authenticateCaller(req, env, '/api/ai/tuner/status', rawText);
    if (!proAuth?.ok && !betaAuth?.ok) {
        return json({ ok: false, code: 'unauthorized', message: '设备未授权或签名无效' }, 401);
    }

    const config = await readAiConfig(env);
    const now = Date.now();
    const ent = await resolveAiEntitlement(env, { proAuth, betaAuth, config, now });
    const day = utcDayString(now);
    const month = utcMonthString(now);

    const actorId = ent.actorId || proAuth?.account?.id || betaAuth?.device?.id || '';
    const userRow = actorId
        ? await env.DB.prepare('SELECT * FROM ai_tuner_users WHERE device_id=?').bind(actorId).first()
        : null;
    const dailyUsed = userRow && userRow.daily_reset_day === day ? Number(userRow.daily_used || 0) : 0;
    const monthlyUsed = userRow && userRow.monthly_reset_month === month ? Number(userRow.monthly_used || 0) : 0;
    const limit = ent.dailyCallLimit || config.perTesterDailyCalls;
    const snap = proAuth?.ok ? formatProEntitlementSnapshot(proAuth.account, now) : null;

    return json({
        ok: true,
        remoteEnabled: config.aiEnabled && (config.serviceMode !== 'local_only' || config.promoAiEnabled) && Boolean(env.DOUBAO_API_KEY && config.doubaoModelId),
        serviceMode: config.serviceMode,
        promoAiEnabled: config.promoAiEnabled,
        entitled: ent.allowed,
        entitlementSource: ent.source || 'none',
        remainingDailyQuota: Math.max(0, limit - dailyUsed),
        remainingMonthlyQuota: Math.max(0, config.perUserMonthlyLimit - monthlyUsed),
        accountAiCallsRemaining: snap ? snap.aiCallsRemaining : undefined,
        promoAiCallsRemaining: snap ? snap.promoAiCallsRemaining : undefined,
    });
}

/** POST /api/ai/tuner — 受保护的服务端真实豆包调音代理（带保守 Token 预留与实际 usage 结算） */
export async function handleAiTunerRequest(req, env, fetchImpl = fetch) {
    const rawText = await req.text();
    if (rawText.length > 16384) {
        return json({ ok: false, code: 'unauthorized', message: '请求体积过大' }, 413);
    }

    const { proAuth, betaAuth, body } = await authenticateCaller(req, env, '/api/ai/tuner', rawText);
    if (!proAuth?.ok && !betaAuth?.ok) {
        return json({ ok: false, code: 'unauthorized', message: '当前设备未授权或签名凭证无效' }, proAuth?.status || betaAuth?.status || 401);
    }

    const config = await readAiConfig(env);
    const now = Date.now();
    const recordDenied = async (actorId, actorType, errorCode, errorMessage) => {
        try {
            const key = `deny_${now}_${Math.random().toString(36).slice(2, 10)}`;
            await env.DB.prepare(
                `INSERT INTO ai_tuner_requests(idempotency_key, device_id, status, actor_type, error_code, error_message, model, created_at, updated_at)
                 VALUES(?, ?, 'denied', ?, ?, ?, ?, ?, ?)`,
            ).bind(
                key,
                String(actorId || 'anonymous').slice(0, 64),
                actorType,
                String(errorCode || '').slice(0, 48),
                String(errorMessage || '').slice(0, 160),
                config.doubaoModelId || '',
                now,
                now,
            ).run();
        } catch {
            // 审计写入失败不阻塞主错误响应
        }
    };
    if (!config.aiEnabled || (config.serviceMode === 'local_only' && !config.promoAiEnabled)) {
        await recordDenied(proAuth?.account?.id || betaAuth?.device?.id || 'anonymous', 'denied', 'service_disabled', '云端豆包 AI 调音暂未开启');
        return json({
            ok: false,
            code: 'entitlement_required',
            message: '云端豆包 AI 调音暂未开启，当前请使用本地调音模式。',
        }, 403);
    }

    const prompt = typeof body?.prompt === 'string' ? body.prompt.replace(/[\u0000-\u001f]/g, ' ').trim() : '';
    const idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const targetChannel = body?.targetChannel === 'web_audio' ? 'web_audio' : 'media3';

    if (!prompt || prompt.length > MAX_PROMPT_LENGTH) {
        return json({ ok: false, code: 'unsafe_recipe_rejected', message: '调音描述长度不合法（1~240 字）' }, 400);
    }
    if (!/^[a-zA-Z0-9_-]{8,96}$/.test(idempotencyKey)) {
        return json({ ok: false, code: 'unsafe_recipe_rejected', message: '缺少合法的幂等请求标识' }, 400);
    }

    // 幂等优先于剩余额度检查：确保最后 1 次调用在弱网重试时仍可取回已成功的结果，不被 quota_exceeded 误拦
    const callerActorId = proAuth?.account?.id || betaAuth?.device?.id || '';
    if (callerActorId) {
        const existingEarly = await env.DB.prepare(
            'SELECT status, response_json FROM ai_tuner_requests WHERE idempotency_key=? AND device_id=?',
        ).bind(idempotencyKey, callerActorId).first();
        if (existingEarly) {
            if (existingEarly.status === 'completed' && existingEarly.response_json) {
                try { return json(JSON.parse(existingEarly.response_json), 200); } catch { /* ignore */ }
            }
            if (existingEarly.status === 'reserved' || existingEarly.status === 'uncertain_billed') {
                return json({ ok: false, code: 'rate_limited', message: '该请求已处理或正在结算中，请更换新的描述重试' }, 409);
            }
        }
    }

    const ent = await resolveAiEntitlement(env, { proAuth, betaAuth, config, now });
    if (!ent.allowed) {
        await recordDenied(callerActorId || 'anonymous', 'denied', ent.code, ent.message);
        return json({ ok: false, code: ent.code, message: ent.message }, 403);
    }

    const day = utcDayString(now);
    const month = utcMonthString(now);

    if (!(await rate(env, `aituner:${ent.actorId}:${Math.floor(now / 60000)}`, 8, 120000))) {
        await env.DB.prepare(
            'INSERT INTO ai_tuner_daily_budget(day, total_requests, total_tokens, estimated_cost_usd, circuit_open, rate_limited_requests, updated_at) VALUES(?, 0, 0, 0, 0, 1, ?) ON CONFLICT(day) DO UPDATE SET rate_limited_requests = rate_limited_requests + 1, updated_at = excluded.updated_at',
        ).bind(day, now).run();
        return json({ ok: false, code: 'rate_limited', message: '调音请求过于频繁，请稍后再试' }, 429);
    }

    if (!env.DOUBAO_API_KEY || !config.doubaoModelId) {
        return json({ ok: false, code: 'upstream_failed', message: '服务端豆包模型或 API Key 尚未配置' }, 503);
    }

    // 构建有界对话上下文（最多 4 条历史，严禁无限增长）
    const safeHistory = Array.isArray(body?.history)
        ? body.history.slice(-MAX_HISTORY_TURNS).map(h => ({
            role: h?.role === 'assistant' ? 'assistant' : 'user',
            content: String(h?.content || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 160),
        })).filter(h => h.content)
        : [];

    // 可选：连续追加调音携带当前生效配方摘要，确保豆包基于当前配方做增量微调而非重头再来
    let baseRecipeSummary = '';
    if (body?.baseRecipe && typeof body.baseRecipe === 'object' && Array.isArray(body.baseRecipe.gains) && body.baseRecipe.gains.length === 10) {
        const cleanGains = body.baseRecipe.gains.map(g => Math.max(-9, Math.min(9, Number(Number(g || 0).toFixed(1)))));
        const cleanEff = {};
        if (body.baseRecipe.effects && typeof body.baseRecipe.effects === 'object') {
            for (const [k, b] of Object.entries(ALLOWED_EFFECT_BOUNDS)) {
                const rawVal = Number(body.baseRecipe.effects[k]);
                if (Number.isFinite(rawVal)) {
                    cleanEff[k] = Math.max(b.min, Math.min(b.max, b.round ? Math.round(rawVal) : Number(rawVal.toFixed(3))));
                }
            }
        }
        const safeName = String(body.baseRecipe.name || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 32);
        baseRecipeSummary = JSON.stringify({ name: safeName, gains: cleanGains, effects: cleanEff }).slice(0, 360);
    }

    const systemPrompt = `${SYSTEM_PROMPT_TEMPLATE}\n目标通道: ${targetChannel}。`
        + (baseRecipeSummary ? `\n当前配方基线（请在此基础上按用户最新追加要求微调，不得推翻重来）：${baseRecipeSummary}` : '');
    const estimatedInputTokens = estimateConservativeTokens(systemPrompt)
        + estimateConservativeTokens(prompt)
        + safeHistory.reduce((sum, h) => sum + estimateConservativeTokens(h.content) + 12, 0)
        + 32;
    const reservedTokens = Math.max(
        config.reservedTokensPerCall,
        estimatedInputTokens + config.perRequestMaxTokens,
    );
    const reservedCost = Number(((reservedTokens / 1000) * config.costPer1kTokensUsd).toFixed(6));

    // 1. 检查累计测试预算（50万参考额度下的首轮2万/月度预算）与限免活动预算
    const totalAgg = await env.DB.prepare('SELECT COALESCE(SUM(total_tokens), 0) AS total FROM ai_tuner_daily_budget').first();
    const cumulativeTokens = Number(totalAgg?.total || 0);
    if (!ent.isPromoTrial && config.serviceMode === 'internal_test' && (cumulativeTokens + reservedTokens) > config.roundTestTokenCap) {
        return json({ ok: false, code: 'global_budget_exhausted', message: '首轮内部测试累计 Token 预算已达上限，已自动熔断保护免费额度。' }, 429);
    }
    const monthAgg = await env.DB.prepare('SELECT COALESCE(SUM(total_tokens), 0) AS total FROM ai_tuner_daily_budget WHERE day LIKE ?').bind(`${month}%`).first();
    if ((Number(monthAgg?.total || 0) + reservedTokens) > config.monthlyTokenCap) {
        return json({ ok: false, code: 'global_budget_exhausted', message: '本月全局 Token 预算已达上限，已暂停云端调用。' }, 429);
    }

    // 2. 初始化用户额度与今日预算记录
    await env.DB.prepare(
        `INSERT INTO ai_tuner_users(device_id, entitlement_source, daily_used, daily_reset_day, monthly_used, monthly_reset_month, updated_at)
         VALUES(?, ?, 0, ?, 0, ?, ?)
         ON CONFLICT(device_id) DO UPDATE SET
            daily_used = CASE WHEN daily_reset_day = excluded.daily_reset_day THEN daily_used ELSE 0 END,
            daily_reset_day = excluded.daily_reset_day,
            monthly_used = CASE WHEN monthly_reset_month = excluded.monthly_reset_month THEN monthly_used ELSE 0 END,
            monthly_reset_month = excluded.monthly_reset_month,
            updated_at = excluded.updated_at`,
    ).bind(ent.actorId, ent.source, day, month, now).run();

    await env.DB.prepare(
        `INSERT OR IGNORE INTO ai_tuner_daily_budget(day, total_requests, total_tokens, estimated_cost_usd, circuit_open, updated_at)
         VALUES(?, 0, 0, 0, 0, ?)`,
    ).bind(day, now).run();

    // 3. 原子预留全局日预算（Token 上限 + 美元费用上限双重硬约束）
    const dailyTokenLimit = (!ent.isPromoTrial && config.serviceMode === 'internal_test') ? config.dailyTestTokenCap : config.monthlyTokenCap;
    const budgetReserved = await env.DB.prepare(
        `UPDATE ai_tuner_daily_budget
         SET total_requests = total_requests + 1,
             total_tokens = total_tokens + ?,
             estimated_cost_usd = estimated_cost_usd + ?,
             updated_at = ?
         WHERE day = ? AND circuit_open = 0
           AND (total_tokens + ?) <= ?
           AND (estimated_cost_usd + ?) <= ?
         RETURNING total_tokens, estimated_cost_usd`,
    ).bind(reservedTokens, reservedCost, now, day, reservedTokens, dailyTokenLimit, reservedCost, config.dailyBudgetUsd).first();

    if (!budgetReserved) {
        return json({ ok: false, code: 'global_budget_exhausted', message: '今日云端 AI 全局 Token 或费用预算已达上限，已自动熔断。' }, 429);
    }

    // 4. 原子预留用户日/月调用次数（及活动 Token 硬预算 / Pro 账户剩余额度）
    const userReserved = await env.DB.prepare(
        `UPDATE ai_tuner_users
         SET daily_used = daily_used + 1,
             monthly_used = monthly_used + 1,
             updated_at = ?
         WHERE device_id = ? AND daily_reset_day = ? AND monthly_reset_month = ?
           AND daily_used < ? AND monthly_used < ?
         RETURNING daily_used, monthly_used`,
    ).bind(now, ent.actorId, day, month, ent.dailyCallLimit, config.perUserMonthlyLimit).first();

    if (!userReserved) {
        await env.DB.prepare(
            `UPDATE ai_tuner_daily_budget SET total_requests = MAX(0, total_requests - 1), total_tokens = MAX(0, total_tokens - ?), estimated_cost_usd = MAX(0, estimated_cost_usd - ?), updated_at = ? WHERE day = ?`,
        ).bind(reservedTokens, reservedCost, now, day).run();
        return json({ ok: false, code: 'user_quota_exceeded', message: '你的 AI 调音调用次数已达上限，已保存的配方仍可免费使用。' }, 429);
    }

    if (ent.isPromoTrial) {
        const promoBudgetReserved = await env.DB.prepare(
            `UPDATE pro_promo_campaigns
             SET tokens_used = tokens_used + ?,
                 requests_count = requests_count + 1,
                 estimated_cost_usd = estimated_cost_usd + ?,
                 updated_at = ?
             WHERE id = ?
               AND status = 'active'
               AND ai_enabled = 1
               AND (starts_at = 0 OR starts_at <= ?)
               AND (ends_at = 0 OR ends_at > ?)
               AND (tokens_used + ?) <= token_budget
             RETURNING tokens_used, token_budget`,
        ).bind(reservedTokens, reservedCost, now, ent.campaignId, now, now, reservedTokens).first();

        if (!promoBudgetReserved) {
            await env.DB.prepare('UPDATE ai_tuner_users SET daily_used = MAX(0, daily_used - 1), monthly_used = MAX(0, monthly_used - 1), updated_at = ? WHERE device_id = ?').bind(now, ent.actorId).run();
            await env.DB.prepare('UPDATE ai_tuner_daily_budget SET total_requests = MAX(0, total_requests - 1), total_tokens = MAX(0, total_tokens - ?), estimated_cost_usd = MAX(0, estimated_cost_usd - ?), updated_at = ? WHERE day = ?').bind(reservedTokens, reservedCost, now, day).run();
            return json({ ok: false, code: 'global_budget_exhausted', message: '本次限免活动 Token 预算已耗尽或活动已暂停，已保存配方仍可免费使用。' }, 429);
        }

        const promoCallDeducted = await env.DB.prepare(
            `UPDATE pro_accounts
             SET promo_ai_calls_remaining = promo_ai_calls_remaining - 1,
                 promo_ai_calls_used = promo_ai_calls_used + 1,
                 updated_at = ?
             WHERE id = ? AND promo_ai_calls_remaining > 0 AND promo_expires_at > ?
             RETURNING promo_ai_calls_remaining`,
        ).bind(now, ent.actorId, now).first();

        if (!promoCallDeducted) {
            await env.DB.prepare(
                'UPDATE pro_promo_campaigns SET tokens_used = MAX(0, tokens_used - ?), requests_count = MAX(0, requests_count - 1), estimated_cost_usd = MAX(0, estimated_cost_usd - ?), updated_at = ? WHERE id = ?',
            ).bind(reservedTokens, reservedCost, now, ent.campaignId).run();
            await env.DB.prepare('UPDATE ai_tuner_users SET daily_used = MAX(0, daily_used - 1), monthly_used = MAX(0, monthly_used - 1), updated_at = ? WHERE device_id = ?').bind(now, ent.actorId).run();
            await env.DB.prepare('UPDATE ai_tuner_daily_budget SET total_requests = MAX(0, total_requests - 1), total_tokens = MAX(0, total_tokens - ?), estimated_cost_usd = MAX(0, estimated_cost_usd - ?), updated_at = ? WHERE day = ?').bind(reservedTokens, reservedCost, now, day).run();
            return json({ ok: false, code: 'user_quota_exceeded', message: '本次限免活动赠送 AI 次数已用尽或体验期已结束，已保存配方可继续本地免费使用。' }, 429);
        }

        await env.DB.prepare(
            `UPDATE pro_promo_claims
             SET ai_calls_used = ai_calls_used + 1,
                 ai_tokens_used = ai_tokens_used + ?,
                 updated_at = ?
             WHERE campaign_id = ? AND account_id = ?`,
        ).bind(reservedTokens, now, ent.campaignId, ent.actorId).run();
    } else if (ent.isProAccount) {
        const proDeducted = await env.DB.prepare(
            `UPDATE pro_accounts
             SET ai_calls_remaining = ai_calls_remaining - 1,
                 ai_tokens_remaining = MAX(0, ai_tokens_remaining - ?),
                 updated_at = ?
             WHERE id = ? AND ai_calls_remaining > 0
             RETURNING ai_calls_remaining`,
        ).bind(reservedTokens, now, ent.actorId).first();
        if (!proDeducted) {
            await env.DB.prepare('UPDATE ai_tuner_users SET daily_used = MAX(0, daily_used - 1), monthly_used = MAX(0, monthly_used - 1), updated_at = ? WHERE device_id = ?').bind(now, ent.actorId).run();
            await env.DB.prepare('UPDATE ai_tuner_daily_budget SET total_requests = MAX(0, total_requests - 1), total_tokens = MAX(0, total_tokens - ?), estimated_cost_usd = MAX(0, estimated_cost_usd - ?), updated_at = ? WHERE day = ?').bind(reservedTokens, reservedCost, now, day).run();
            return json({ ok: false, code: 'user_quota_exceeded', message: 'Pro 账户 AI 额度已用尽，可兑换额度补充卡或继续使用本地调音。' }, 429);
        }
    }

    // 5. 写入幂等占位记录
    const actorType = ent.isPromoTrial
        ? 'promo'
        : (ent.source === 'pro_internal_tester' || ent.source === 'beta_developer')
            ? 'internal_test'
            : 'pro';
    await env.DB.prepare(
        `INSERT OR REPLACE INTO ai_tuner_requests(idempotency_key, device_id, status, actor_type, model, estimated_cost_usd, response_json, created_at, updated_at)
         VALUES(?, ?, 'reserved', ?, ?, ?, '', ?, ?)`,
    ).bind(idempotencyKey, ent.actorId, actorType, config.doubaoModelId, reservedCost, now, now).run();

    // 6. 发起豆包真实请求（关闭深度思考与联网，强制结构化 JSON 输出）
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    const startedAt = Date.now();

    try {
        const upstreamRes = await fetchImpl(config.doubaoApiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${env.DOUBAO_API_KEY}`,
            },
            body: JSON.stringify({
                model: config.doubaoModelId,
                max_tokens: config.perRequestMaxTokens,
                temperature: 0.4,
                thinking: { type: 'disabled' },
                response_format: { type: 'json_object' },
                messages: [
                    { role: 'system', content: systemPrompt },
                    ...safeHistory,
                    { role: 'user', content: prompt },
                ],
            }),
            signal: controller.signal,
        });

        const latencyMs = Date.now() - startedAt;

        // 明确未计费的鉴权/参数拒绝：可安全退款
        if (upstreamRes.status === 400 || upstreamRes.status === 401 || upstreamRes.status === 403) {
            await refundPreDispatchReservation(env, ent, idempotencyKey, day, month, reservedTokens, reservedCost, Date.now());
            await env.DB.prepare(
                "UPDATE ai_tuner_requests SET status='refunded', error_code=?, error_message=?, latency_ms=?, updated_at=? WHERE idempotency_key=?",
            ).bind(`http_${upstreamRes.status}`, '上游鉴权或参数拒绝，已退回预留额度', latencyMs, Date.now(), idempotencyKey).run();
            return json({ ok: false, code: 'upstream_failed', message: 'AI 上游配置校验未通过，已退回本次预留额度。' }, 502);
        }

        if (!upstreamRes.ok) {
            await env.DB.prepare(
                "UPDATE ai_tuner_requests SET status='uncertain_billed', error_code=?, error_message=?, latency_ms=?, updated_at=? WHERE idempotency_key=?",
            ).bind(`http_${upstreamRes.status}`, '上游返回非 2xx 状态，已冻结防重复扣费', latencyMs, Date.now(), idempotencyKey).run();
            await env.DB.prepare('UPDATE ai_tuner_daily_budget SET failed_requests = failed_requests + 1, updated_at = ? WHERE day = ?').bind(Date.now(), day).run();
            return json({ ok: false, code: 'upstream_failed', message: 'AI 服务暂时繁忙，为防重复扣费已冻结本次请求。' }, 502);
        }

        const upstreamData = await upstreamRes.json();
        const promptTokens = Number(upstreamData?.usage?.prompt_tokens || 0);
        const completionTokens = Number(upstreamData?.usage?.completion_tokens || 0);
        const actualTokens = Number(upstreamData?.usage?.total_tokens || (promptTokens + completionTokens) || reservedTokens);
        const actualCost = Number(((actualTokens / 1000) * config.costPer1kTokensUsd).toFixed(6));

        // 结算预留 Token 与实际消耗差额，并严格分开统计内部测试 / 限免活动 / 正式 Pro
        const tokenDelta = actualTokens - reservedTokens;
        const costDelta = Number((actualCost - reservedCost).toFixed(6));
        const isInternalSource = ent.source === 'pro_internal_tester' || ent.source === 'beta_developer';
        const isPromoSource = ent.isPromoTrial === true;
        const isPaidProSource = !isInternalSource && !isPromoSource;
        const settledAt = Date.now();
        await env.DB.prepare(
            `UPDATE ai_tuner_daily_budget
             SET total_tokens = MAX(0, total_tokens + ?),
                 input_tokens = input_tokens + ?,
                 output_tokens = output_tokens + ?,
                 estimated_cost_usd = MAX(0, estimated_cost_usd + ?),
                 internal_test_requests = internal_test_requests + ?,
                 internal_test_tokens = internal_test_tokens + ?,
                 pro_requests = pro_requests + ?,
                 pro_tokens = pro_tokens + ?,
                 promo_requests = promo_requests + ?,
                 promo_tokens = promo_tokens + ?,
                 updated_at = ?
             WHERE day = ?`,
        ).bind(
            tokenDelta,
            promptTokens,
            completionTokens,
            costDelta,
            isInternalSource ? 1 : 0,
            isInternalSource ? actualTokens : 0,
            isPaidProSource ? 1 : 0,
            isPaidProSource ? actualTokens : 0,
            isPromoSource ? 1 : 0,
            isPromoSource ? actualTokens : 0,
            settledAt,
            day,
        ).run();

        if (isPromoSource) {
            await env.DB.prepare(
                'UPDATE pro_accounts SET promo_ai_tokens_used = promo_ai_tokens_used + ?, updated_at = ? WHERE id = ?',
            ).bind(actualTokens, settledAt, ent.actorId).run();
            await env.DB.prepare(
                `UPDATE pro_promo_campaigns
                 SET tokens_used = MAX(0, tokens_used + ?),
                     estimated_cost_usd = MAX(0, estimated_cost_usd + ?),
                     updated_at = ?
                 WHERE id = ?`,
            ).bind(tokenDelta, costDelta, settledAt, ent.campaignId).run();
            await env.DB.prepare(
                `UPDATE pro_promo_claims
                 SET ai_tokens_used = MAX(0, ai_tokens_used + ?),
                     updated_at = ?
                 WHERE campaign_id = ? AND account_id = ?`,
            ).bind(tokenDelta, settledAt, ent.campaignId, ent.actorId).run();
        } else if (ent.isProAccount) {
            await env.DB.prepare(
                'UPDATE pro_accounts SET ai_tokens_remaining = MAX(0, ai_tokens_remaining - ?), ai_calls_used = ai_calls_used + 1, ai_tokens_used = ai_tokens_used + ?, updated_at = ? WHERE id = ?',
            ).bind(tokenDelta, actualTokens, settledAt, ent.actorId).run();
        }

        const content = upstreamData?.choices?.[0]?.message?.content;
        const validated = validateAndSanitizeServerAiOutput(content);
        if (!validated.ok) {
            // 上游已返回并产生了 Token 消耗，不可退还全局 Token 预算，仅记录失败
            await env.DB.prepare(
                "UPDATE ai_tuner_requests SET status='uncertain_billed', error_code='unsafe_recipe_rejected', error_message='模型返回未通过安全参数校验', prompt_tokens=?, completion_tokens=?, total_tokens=?, latency_ms=?, updated_at=? WHERE idempotency_key=?",
            ).bind(promptTokens, completionTokens, actualTokens, latencyMs, Date.now(), idempotencyKey).run();
            await env.DB.prepare('UPDATE ai_tuner_daily_budget SET failed_requests = failed_requests + 1, updated_at = ? WHERE day = ?').bind(Date.now(), day).run();
            return json({ ok: false, code: 'unsafe_recipe_rejected', message: 'AI 返回参数未通过安全校验，已拦截应用。' }, 422);
        }

        const remainingQuota = ent.isProAccount
            ? formatProEntitlementSnapshot(await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(ent.actorId).first(), settledAt).aiCallsRemaining
            : Math.max(0, ent.dailyCallLimit - Number(userReserved.daily_used));

        const responseBody = {
            ok: true,
            recipe: validated.recipe,
            explanation: validated.explanation,
            remainingQuota,
            usage: { promptTokens, completionTokens, totalTokens: actualTokens },
        };

        await env.DB.prepare(
            `UPDATE ai_tuner_requests
             SET status = 'completed', error_code = '', error_message = '', estimated_cost_usd = ?, prompt_tokens = ?, completion_tokens = ?, total_tokens = ?, latency_ms = ?, response_json = ?, updated_at = ?
             WHERE idempotency_key = ?`,
        ).bind(actualCost, promptTokens, completionTokens, actualTokens, latencyMs, JSON.stringify(responseBody), Date.now(), idempotencyKey).run();

        const promptHash = (await hash(prompt)).slice(0, 12);
        console.info(`[ai-tuner] completed actor=${ent.actorId} promptHash=${promptHash} totalTokens=${actualTokens} latencyMs=${latencyMs}`);
        return json(responseBody, 200);
    } catch {
        // 超时或连接中断：上游可能已经开始计费，按保守预留保留额度，不盲目退款
        await env.DB.prepare(
            "UPDATE ai_tuner_requests SET status='uncertain_billed', error_code='upstream_timeout', error_message='请求超时或连接中断', latency_ms=?, updated_at=? WHERE idempotency_key=?",
        ).bind(Date.now() - startedAt, Date.now(), idempotencyKey).run();
        await env.DB.prepare('UPDATE ai_tuner_daily_budget SET failed_requests = failed_requests + 1, updated_at = ? WHERE day = ?').bind(Date.now(), day).run();
        return json({ ok: false, code: 'upstream_failed', message: 'AI 模型请求超时，为防止重复计费已保留本次记录，请稍后重试。' }, 504);
    } finally {
        clearTimeout(timer);
    }
}

/** 管理员受控 AI 连通性测试（遵守全局预算、记录使用明细、不泄露密钥） */
export async function runAdminConnectivityTest(env, fetchImpl = fetch) {
    const config = await readAiConfig(env);
    if (!env.DOUBAO_API_KEY || !config.doubaoModelId) {
        return { ok: false, status: 503, code: 'missing_credentials', message: '服务端 DOUBAO_API_KEY 或 Model ID 未配置' };
    }
    const now = Date.now();
    const day = utcDayString(now);
    const month = utcMonthString(now);
    const testReserved = 96;
    const totalAgg = await env.DB.prepare('SELECT COALESCE(SUM(total_tokens), 0) AS total FROM ai_tuner_daily_budget').first();
    if ((Number(totalAgg?.total || 0) + testReserved) > config.roundTestTokenCap && config.serviceMode === 'internal_test') {
        return { ok: false, status: 429, code: 'global_budget_exhausted', message: '累计测试 Token 预算已达上限，无法执行连通性测试' };
    }
    const monthAgg = await env.DB.prepare('SELECT COALESCE(SUM(total_tokens), 0) AS total FROM ai_tuner_daily_budget WHERE day LIKE ?').bind(`${month}%`).first();
    if ((Number(monthAgg?.total || 0) + testReserved) > config.monthlyTokenCap) {
        return { ok: false, status: 429, code: 'global_budget_exhausted', message: '本月全局 Token 预算已达上限' };
    }
    await env.DB.prepare(
        `INSERT OR IGNORE INTO ai_tuner_daily_budget(day, total_requests, total_tokens, estimated_cost_usd, circuit_open, updated_at)
         VALUES(?, 0, 0, 0, 0, ?)`,
    ).bind(day, now).run();

    const idempotencyKey = `admin_ping_${now}_${Math.random().toString(36).slice(2, 8)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    const startedAt = Date.now();
    try {
        const res = await fetchImpl(config.doubaoApiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${env.DOUBAO_API_KEY}`,
            },
            body: JSON.stringify({
                model: config.doubaoModelId,
                max_tokens: 16,
                temperature: 0,
                thinking: { type: 'disabled' },
                messages: [{ role: 'user', content: 'ping' }],
            }),
            signal: controller.signal,
        });
        const latencyMs = Date.now() - startedAt;
        if (!res.ok) {
            await env.DB.prepare(
                `INSERT INTO ai_tuner_requests(idempotency_key, device_id, status, actor_type, error_code, error_message, model, latency_ms, created_at, updated_at)
                 VALUES(?, 'admin_console', 'failed', 'admin_test', ?, '管理员连通性测试上游返回错误', ?, ?, ?, ?)`,
            ).bind(idempotencyKey, `http_${res.status}`, config.doubaoModelId, latencyMs, now, Date.now()).run();
            return { ok: false, status: 502, code: 'upstream_failed', message: `豆包上游返回 HTTP ${res.status}`, latencyMs };
        }
        const data = await res.json();
        const promptTokens = Number(data?.usage?.prompt_tokens || 0);
        const completionTokens = Number(data?.usage?.completion_tokens || 0);
        const totalTokens = Number(data?.usage?.total_tokens || (promptTokens + completionTokens) || 0);
        const actualCost = Number(((totalTokens / 1000) * config.costPer1kTokensUsd).toFixed(6));
        await env.DB.prepare(
            `UPDATE ai_tuner_daily_budget
             SET total_requests = total_requests + 1, total_tokens = total_tokens + ?, input_tokens = input_tokens + ?, output_tokens = output_tokens + ?,
                 estimated_cost_usd = estimated_cost_usd + ?, internal_test_requests = internal_test_requests + 1, internal_test_tokens = internal_test_tokens + ?, updated_at = ?
             WHERE day = ?`,
        ).bind(totalTokens, promptTokens, completionTokens, actualCost, totalTokens, Date.now(), day).run();
        await env.DB.prepare(
            `INSERT INTO ai_tuner_requests(idempotency_key, device_id, status, actor_type, model, prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, latency_ms, created_at, updated_at)
             VALUES(?, 'admin_console', 'completed', 'admin_test', ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).bind(idempotencyKey, config.doubaoModelId, promptTokens, completionTokens, totalTokens, actualCost, latencyMs, now, Date.now()).run();
        return { ok: true, status: 200, model: config.doubaoModelId, latencyMs, usage: { promptTokens, completionTokens, totalTokens } };
    } catch {
        const latencyMs = Date.now() - startedAt;
        await env.DB.prepare(
            `INSERT INTO ai_tuner_requests(idempotency_key, device_id, status, actor_type, error_code, error_message, model, latency_ms, created_at, updated_at)
             VALUES(?, 'admin_console', 'failed', 'admin_test', 'upstream_timeout', '管理员连通性测试超时', ?, ?, ?, ?)`,
        ).bind(idempotencyKey, config.doubaoModelId, latencyMs, now, Date.now()).run();
        return { ok: false, status: 504, code: 'upstream_timeout', message: '豆包连通性测试超时', latencyMs };
    } finally {
        clearTimeout(timer);
    }
}
