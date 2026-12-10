import { json, rate, hash } from './security.mjs';
import { authenticateBetaDevice } from './beta.mjs';
import { authenticateProDevice, formatProEntitlementSnapshot } from './proCards.mjs';
import { PALETTE_PROMPT, validatePaletteOutput } from './aiPalette.mjs';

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
const STALE_RESERVATION_MS = 25000;
const COALESCE_POLL_INTERVAL_MS = 250;
const MAX_COALESCE_WAIT_MS = 6000;
const MAX_PROMPT_LENGTH = 240;
const MAX_HISTORY_TURNS = 4;

async function dbBatch(db, statements) {
    if (!statements.length) return [];
    if (typeof db?.batch === 'function') {
        return db.batch(statements);
    }
    const out = [];
    for (const stmt of statements) {
        if (typeof stmt.all === 'function') {
            const res = await stmt.all();
            out.push(res);
        } else {
            out.push(await stmt.run());
        }
    }
    return out;
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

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
        rearQualityPriceCents: Math.max(1, Number(map.rear_quality_price_cents) || 390),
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
export async function resolveAiEntitlement(env, { proAuth = null, betaAuth = null, config, now = Date.now(), preloadedPromo = null }) {
    if (proAuth?.ok) {
        const acc = proAuth.account;
        const snap = formatProEntitlementSnapshot(acc, now);
        const paidLifetime = acc.tier === 'pro' && acc.pro_expires_at === 0;
        const paidOrCardProActive = acc.status === 'active'
            && (Number(acc.purchased_ai_access) === 1 || acc.tier === 'pro' && (paidLifetime || acc.pro_expires_at > now));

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
                const [claim, campaign] = preloadedPromo
                    ? [preloadedPromo.claim, preloadedPromo.campaign]
                    : await Promise.all([
                        env.DB.prepare(
                            'SELECT status FROM pro_promo_claims WHERE campaign_id=? AND account_id=? LIMIT 1',
                        ).bind(acc.promo_campaign_id, acc.id).first(),
                        env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(acc.promo_campaign_id).first(),
                    ]);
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
async function refundPreDispatchReservation(env, ent, idempotencyKey, day, month, reservedTokens, reservedCost, now, extraRequestUpdate = null) {
    const actorId = ent.actorId;
    const statements = [
        env.DB.prepare(
            `UPDATE ai_tuner_users
             SET daily_used = MAX(0, daily_used - 1),
                 monthly_used = MAX(0, monthly_used - 1),
                 updated_at = ?
             WHERE device_id = ? AND daily_reset_day = ? AND monthly_reset_month = ?`,
        ).bind(now, actorId, day, month),
    ];

    if (ent.isProAccount) {
        if (ent.isPromoTrial) {
            statements.push(
                env.DB.prepare(
                    `UPDATE pro_accounts
                     SET promo_ai_calls_remaining = promo_ai_calls_remaining + 1,
                         promo_ai_calls_used = MAX(0, promo_ai_calls_used - 1),
                         updated_at = ?
                     WHERE id = ?`,
                ).bind(now, actorId),
            );
            if (ent.campaignId) {
                statements.push(
                    env.DB.prepare(
                        `UPDATE pro_promo_campaigns
                         SET tokens_used = MAX(0, tokens_used - ?),
                             requests_count = MAX(0, requests_count - 1),
                             estimated_cost_usd = MAX(0, estimated_cost_usd - ?),
                             updated_at = ?
                         WHERE id = ?`,
                    ).bind(reservedTokens, reservedCost, now, ent.campaignId),
                    env.DB.prepare(
                        `UPDATE pro_promo_claims
                         SET ai_calls_used = MAX(0, ai_calls_used - 1),
                             ai_tokens_used = MAX(0, ai_tokens_used - ?),
                             updated_at = ?
                         WHERE campaign_id = ? AND account_id = ?`,
                    ).bind(reservedTokens, now, ent.campaignId, actorId),
                );
            }
        } else {
            statements.push(
                env.DB.prepare(
                    `UPDATE pro_accounts
                     SET ai_calls_remaining = ai_calls_remaining + 1,
                         ai_tokens_remaining = ai_tokens_remaining + ?,
                         updated_at = ?
                     WHERE id = ?`,
                ).bind(reservedTokens, now, actorId),
            );
        }
    }

    statements.push(
        env.DB.prepare(
            `UPDATE ai_tuner_daily_budget
             SET total_requests = MAX(0, total_requests - 1),
                 total_tokens = MAX(0, total_tokens - ?),
                 estimated_cost_usd = MAX(0, estimated_cost_usd - ?),
                 failed_requests = failed_requests + 1,
                 updated_at = ?
             WHERE day = ?`,
        ).bind(reservedTokens, reservedCost, now, day),
        extraRequestUpdate || env.DB.prepare(
            `UPDATE ai_tuner_requests
             SET status = 'failed_refunded', estimated_cost_usd = 0, updated_at = ?
             WHERE idempotency_key = ? AND device_id = ?`,
        ).bind(now, idempotencyKey, actorId),
    );
    await dbBatch(env.DB, statements);
}

/** Refund the user's call while keeping the provider cost in the shared budget ledger. */
async function refundInvalidPalette(env, ent, { key, day, month, reservedTokens, error, latency, totalTokens, extraBudgetStmts = [] }) {
    const now = Date.now(), id = ent.actorId;
    const db = env.DB;
    const pending = "EXISTS(SELECT 1 FROM ai_tuner_requests WHERE idempotency_key=? AND device_id=? AND status='reserved')";
    const statements = [
        ...extraBudgetStmts,
        db.prepare(`UPDATE ai_tuner_users SET daily_used = CASE WHEN daily_reset_day=? THEN MAX(0,daily_used-1) ELSE daily_used END,
                    monthly_used = CASE WHEN monthly_reset_month=? THEN MAX(0,monthly_used-1) ELSE monthly_used END,
                    updated_at=? WHERE device_id=? AND ${pending}`).bind(day, month, now, id, key, id),
        db.prepare(`UPDATE ai_tuner_daily_budget SET failed_requests=failed_requests+1, updated_at=? WHERE day=? AND ${pending}`).bind(now, day, key, id),
    ];
    if (ent.isPromoTrial) {
        statements.push(
            db.prepare(`UPDATE pro_accounts SET promo_ai_calls_remaining=promo_ai_calls_remaining+1, promo_ai_calls_used=MAX(0,promo_ai_calls_used-1), promo_ai_tokens_used=promo_ai_tokens_used+?, updated_at=? WHERE id=? AND ${pending}`).bind(totalTokens, now, id, key, id),
            db.prepare(`UPDATE pro_promo_claims SET ai_calls_used=MAX(0,ai_calls_used-1), updated_at=? WHERE campaign_id=? AND account_id=? AND ${pending}`).bind(now, ent.campaignId, id, key, id),
        );
    } else if (ent.isProAccount) {
        statements.push(db.prepare(`UPDATE pro_accounts SET ai_calls_remaining=ai_calls_remaining+1, ai_tokens_remaining=ai_tokens_remaining+?, updated_at=? WHERE id=? AND ${pending}`).bind(reservedTokens, now, id, key, id));
    }
    statements.push(db.prepare("UPDATE ai_tuner_requests SET status='palette_failed', error_code=?, error_message='未生成有效配色，已退回次数', total_tokens=?, latency_ms=?, updated_at=? WHERE idempotency_key=? AND device_id=? AND status='reserved'")
        .bind(error, totalTokens, latency, now, key, id));
    await dbBatch(db, statements);
}

function resolveTerminalRequest(row) {
    if (!row) return null;
    if (row.status === 'completed' && row.response_json) {
        try { return json(JSON.parse(row.response_json), 200); } catch { /* ignore */ }
    }
    if (row.status === 'palette_failed') {
        return json({ ok: false, code: 'upstream_failed', message: '本次配色未生成有效结果，未扣次数。' }, 502);
    }
    if (row.status === 'uncertain_billed') {
        if (row.error_code === 'unsafe_recipe_rejected') {
            return json({ ok: false, code: 'unsafe_recipe_rejected', message: 'AI 返回参数未通过安全校验，已拦截应用。' }, 422);
        }
        const status = row.error_code === 'upstream_timeout' || row.error_code === 'worker_aborted' ? 504 : 502;
        return json({ ok: false, code: 'upstream_failed', message: row.error_message || 'AI 服务暂时繁忙，为防重复扣费已冻结本次请求。' }, status);
    }
    return null;
}

async function resolveExistingRequest(env, { row, idempotencyKey, actorId, palette, isMirrorNonceFallback, coalesceWaitMs, minCoalesceAgeMs, now }) {
    const immediate = resolveTerminalRequest(row);
    if (immediate) return immediate;

    if (row && (row.status === 'reserving' || row.status === 'reserved')) {
        let current = row;
        const refTime = Number(current.updated_at || current.created_at || 0);
        let ageMs = refTime > 0 ? Math.max(0, now - refTime) : 0;

        if (coalesceWaitMs > 0 && ageMs >= minCoalesceAgeMs && ageMs < STALE_RESERVATION_MS) {
            const deadline = Date.now() + Math.min(coalesceWaitMs, MAX_COALESCE_WAIT_MS);
            while (Date.now() < deadline) {
                await sleep(COALESCE_POLL_INTERVAL_MS);
                const fresh = await env.DB.prepare(
                    'SELECT status, error_code, error_message, response_json, created_at, updated_at FROM ai_tuner_requests WHERE idempotency_key=? AND device_id=?',
                ).bind(idempotencyKey, actorId).first();
                if (!fresh) {
                    current = null;
                    break;
                }
                current = fresh;
                const resolved = resolveTerminalRequest(current);
                if (resolved) return resolved;
                if (current.status === 'failed_refunded' || current.status === 'refunded') {
                    if (!isMirrorNonceFallback) return null;
                    break;
                }
            }
        }

        if (current && (current.status === 'reserving' || current.status === 'reserved')) {
            const currRef = Number(current.updated_at || current.created_at || 0);
            ageMs = currRef > 0 ? Math.max(0, Date.now() - currRef) : 0;
            if (currRef > 0 && ageMs >= STALE_RESERVATION_MS) {
                const freezeAt = Date.now();
                await env.DB.prepare(
                    "UPDATE ai_tuner_requests SET status='uncertain_billed', error_code='worker_aborted', error_message='上次请求因连接超时未完成，为防重复扣费已冻结', updated_at=? WHERE idempotency_key=? AND device_id=? AND status IN ('reserving','reserved')",
                ).bind(freezeAt, idempotencyKey, actorId).run();
                if (palette) {
                    return json({ ok: false, code: 'upstream_failed', message: '本次配色请求已超时中断，请重新尝试。' }, 502);
                }
                return json({ ok: false, code: 'upstream_failed', message: '上次调音请求超时中断，为防重复扣费已冻结，请更换描述或重新生成。' }, 504);
            }
            return json({
                ok: false,
                code: 'rate_limited',
                message: palette ? '配色请求仍在处理，请稍后重试同一请求。' : '该请求已处理或正在结算中，请更换新的描述重试',
            }, 409);
        }
    }

    if (isMirrorNonceFallback) {
        return json({ ok: false, code: 'unauthorized', message: '当前设备未授权或签名凭证无效' }, 409);
    }
    return null;
}

function buildDailyBudgetSettleStmt(env, { tokenDelta, promptTokens, completionTokens, costDelta, ent, actualTokens, settledAt, day }) {
    const isInternalSource = ent.source === 'pro_internal_tester' || ent.source === 'beta_developer';
    const isPromoSource = ent.isPromoTrial === true;
    const isPaidProSource = !isInternalSource && !isPromoSource;
    return env.DB.prepare(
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
    );
}

async function reserveAiResources(env, { ent, idempotencyKey, day, month, reservedTokens, reservedCost, config, now }) {
    const dailyTokenLimit = (!ent.isPromoTrial && config.serviceMode === 'internal_test') ? config.dailyTestTokenCap : config.monthlyTokenCap;
    const stmts = [
        env.DB.prepare(
            `UPDATE ai_tuner_daily_budget
             SET total_requests = total_requests + 1,
                 total_tokens = total_tokens + ?,
                 estimated_cost_usd = estimated_cost_usd + ?,
                 updated_at = ?
             WHERE day = ? AND circuit_open = 0
               AND (total_tokens + ?) <= ?
               AND (estimated_cost_usd + ?) <= ?
             RETURNING total_tokens, estimated_cost_usd`,
        ).bind(reservedTokens, reservedCost, now, day, reservedTokens, dailyTokenLimit, reservedCost, config.dailyBudgetUsd),
        env.DB.prepare(
            `UPDATE ai_tuner_users
             SET daily_used = daily_used + 1,
                 monthly_used = monthly_used + 1,
                 updated_at = ?
             WHERE device_id = ? AND daily_reset_day = ? AND monthly_reset_month = ?
               AND daily_used < ? AND monthly_used < ?
             RETURNING daily_used, monthly_used`,
        ).bind(now, ent.actorId, day, month, ent.dailyCallLimit, config.perUserMonthlyLimit),
    ];

    let promoBudgetIdx = -1;
    let promoCallIdx = -1;
    let proDeductIdx = -1;
    if (ent.isPromoTrial) {
        promoBudgetIdx = stmts.length;
        stmts.push(
            env.DB.prepare(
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
            ).bind(reservedTokens, reservedCost, now, ent.campaignId, now, now, reservedTokens),
            env.DB.prepare(
                `UPDATE pro_promo_claims
                 SET ai_calls_used = ai_calls_used + 1,
                     ai_tokens_used = ai_tokens_used + ?,
                     updated_at = ?
                 WHERE campaign_id = ? AND account_id = ?
                   AND EXISTS (SELECT 1 FROM pro_accounts WHERE id = ? AND promo_ai_calls_remaining > 0 AND promo_expires_at > ?)`,
            ).bind(reservedTokens, now, ent.campaignId, ent.actorId, ent.actorId, now),
        );
        promoCallIdx = stmts.length;
        stmts.push(
            env.DB.prepare(
                `UPDATE pro_accounts
                 SET promo_ai_calls_remaining = promo_ai_calls_remaining - 1,
                     promo_ai_calls_used = promo_ai_calls_used + 1,
                     updated_at = ?
                 WHERE id = ? AND promo_ai_calls_remaining > 0 AND promo_expires_at > ?
                 RETURNING promo_ai_calls_remaining, ai_calls_remaining, promo_expires_at, tier, status, pro_expires_at, is_internal_tester`,
            ).bind(now, ent.actorId, now),
        );
    } else if (ent.isProAccount) {
        proDeductIdx = stmts.length;
        stmts.push(
            env.DB.prepare(
                `UPDATE pro_accounts
                 SET ai_calls_remaining = ai_calls_remaining - 1,
                     ai_tokens_remaining = MAX(0, ai_tokens_remaining - ?),
                     updated_at = ?
                 WHERE id = ? AND ai_calls_remaining > 0
                 RETURNING ai_calls_remaining, promo_ai_calls_remaining, promo_expires_at, tier, status, pro_expires_at, is_internal_tester`,
            ).bind(reservedTokens, now, ent.actorId),
        );
    }

    stmts.push(
        env.DB.prepare(
            "UPDATE ai_tuner_requests SET status='reserved', estimated_cost_usd=?, updated_at=? WHERE idempotency_key=? AND device_id=? AND status='reserving'",
        ).bind(reservedCost, now, idempotencyKey, ent.actorId),
    );

    const results = await dbBatch(env.DB, stmts);
    const budgetReserved = results[0]?.results?.[0] ?? null;
    const userReserved = results[1]?.results?.[0] ?? null;
    const promoBudgetReserved = promoBudgetIdx >= 0 ? (results[promoBudgetIdx]?.results?.[0] ?? null) : null;
    const promoCallDeducted = promoCallIdx >= 0 ? (results[promoCallIdx]?.results?.[0] ?? null) : null;
    const proDeducted = proDeductIdx >= 0 ? (results[proDeductIdx]?.results?.[0] ?? null) : null;

    const ok = Boolean(
        budgetReserved
        && userReserved
        && (!ent.isPromoTrial || (promoBudgetReserved && promoCallDeducted))
        && (ent.isPromoTrial || !ent.isProAccount || proDeducted),
    );
    if (ok) {
        return { ok: true, userReserved, accountRow: promoCallDeducted || proDeducted || null };
    }

    const rollbackStmts = [
        env.DB.prepare("DELETE FROM ai_tuner_requests WHERE idempotency_key=? AND device_id=? AND status IN ('reserving','reserved')").bind(idempotencyKey, ent.actorId),
    ];
    if (budgetReserved) {
        rollbackStmts.push(
            env.DB.prepare('UPDATE ai_tuner_daily_budget SET total_requests = MAX(0, total_requests - 1), total_tokens = MAX(0, total_tokens - ?), estimated_cost_usd = MAX(0, estimated_cost_usd - ?), updated_at = ? WHERE day = ?')
                .bind(reservedTokens, reservedCost, now, day),
        );
    }
    if (userReserved) {
        rollbackStmts.push(
            env.DB.prepare('UPDATE ai_tuner_users SET daily_used = MAX(0, daily_used - 1), monthly_used = MAX(0, monthly_used - 1), updated_at = ? WHERE device_id = ?')
                .bind(now, ent.actorId),
        );
    }
    if (promoBudgetReserved) {
        rollbackStmts.push(
            env.DB.prepare('UPDATE pro_promo_campaigns SET tokens_used = MAX(0, tokens_used - ?), requests_count = MAX(0, requests_count - 1), estimated_cost_usd = MAX(0, estimated_cost_usd - ?), updated_at = ? WHERE id = ?')
                .bind(reservedTokens, reservedCost, now, ent.campaignId),
        );
    }
    if (promoCallDeducted) {
        rollbackStmts.push(
            env.DB.prepare('UPDATE pro_accounts SET promo_ai_calls_remaining = promo_ai_calls_remaining + 1, promo_ai_calls_used = MAX(0, promo_ai_calls_used - 1), updated_at = ? WHERE id = ?')
                .bind(now, ent.actorId),
            env.DB.prepare('UPDATE pro_promo_claims SET ai_calls_used = MAX(0, ai_calls_used - 1), ai_tokens_used = MAX(0, ai_tokens_used - ?), updated_at = ? WHERE campaign_id = ? AND account_id = ?')
                .bind(reservedTokens, now, ent.campaignId, ent.actorId),
        );
    }
    if (proDeducted) {
        rollbackStmts.push(
            env.DB.prepare('UPDATE pro_accounts SET ai_calls_remaining = ai_calls_remaining + 1, ai_tokens_remaining = ai_tokens_remaining + ?, updated_at = ? WHERE id = ?')
                .bind(reservedTokens, now, ent.actorId),
        );
    }
    await dbBatch(env.DB, rollbackStmts);

    if (!budgetReserved) {
        return { ok: false, response: json({ ok: false, code: 'global_budget_exhausted', message: '今日云端 AI 全局 Token 或费用预算已达上限，已自动熔断。' }, 429) };
    }
    if (!userReserved) {
        return { ok: false, response: json({ ok: false, code: 'user_quota_exceeded', message: '你的 AI 调音调用次数已达上限，已保存的配方仍可免费使用。' }, 429) };
    }
    if (ent.isPromoTrial && !promoBudgetReserved) {
        return { ok: false, response: json({ ok: false, code: 'global_budget_exhausted', message: '本次限免活动 Token 预算已耗尽或活动已暂停，已保存配方仍可免费使用。' }, 429) };
    }
    if (ent.isPromoTrial) {
        return { ok: false, response: json({ ok: false, code: 'user_quota_exceeded', message: '本次限免活动赠送 AI 次数已用尽或体验期已结束，已保存配方可继续本地免费使用。' }, 429) };
    }
    return { ok: false, response: json({ ok: false, code: 'user_quota_exceeded', message: 'Pro 账户 AI 额度已用尽，可兑换额度补充卡或继续使用本地调音。' }, 429) };
}

/** POST /api/ai/tuner/status — 查询设备云端 AI 可用状态与真实剩余额度 */
export async function getAiTunerStatus(req, env) {
    const rawText = await req.text();
    const [{ proAuth, betaAuth }, config] = await Promise.all([
        authenticateCaller(req, env, '/api/ai/tuner/status', rawText),
        readAiConfig(env),
    ]);
    if (!proAuth?.ok && !betaAuth?.ok) {
        return json({ ok: false, code: 'unauthorized', message: '设备未授权或签名无效' }, 401);
    }

    const now = Date.now();
    const actorId = proAuth?.account?.id || betaAuth?.device?.id || '';
    const promoId = proAuth?.ok ? proAuth.account.promo_campaign_id : '';
    const [userRow, promoClaim, promoCampaign] = await Promise.all([
        actorId ? env.DB.prepare('SELECT * FROM ai_tuner_users WHERE device_id=?').bind(actorId).first() : Promise.resolve(null),
        promoId ? env.DB.prepare('SELECT status FROM pro_promo_claims WHERE campaign_id=? AND account_id=? LIMIT 1').bind(promoId, actorId).first() : Promise.resolve(null),
        promoId ? env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(promoId).first() : Promise.resolve(null),
    ]);
    const ent = await resolveAiEntitlement(env, {
        proAuth,
        betaAuth,
        config,
        now,
        preloadedPromo: promoId ? { claim: promoClaim, campaign: promoCampaign } : null,
    });
    const day = utcDayString(now);
    const month = utcMonthString(now);

    const dailyUsed = userRow && userRow.daily_reset_day === day ? Number(userRow.daily_used || 0) : 0;
    const monthlyUsed = userRow && userRow.monthly_reset_month === month ? Number(userRow.monthly_used || 0) : 0;
    const limit = ent.dailyCallLimit || config.perTesterDailyCalls;
    const snap = proAuth?.ok ? formatProEntitlementSnapshot(proAuth.account, now) : null;
    const remainingQuota = ent.allowed
        ? Math.max(0, Math.min(limit - dailyUsed, config.perUserMonthlyLimit - monthlyUsed, snap?.aiCallsRemaining ?? Infinity))
        : 0;

    return json({
        ok: true,
        remoteEnabled: config.aiEnabled && (config.serviceMode !== 'local_only' || config.promoAiEnabled) && Boolean(env.DOUBAO_API_KEY && config.doubaoModelId),
        serviceMode: config.serviceMode,
        promoAiEnabled: config.promoAiEnabled,
        entitled: ent.allowed,
        entitlementSource: ent.source || 'none',
        remainingQuota,
        paletteSupported: true,
        remainingDailyQuota: Math.max(0, limit - dailyUsed),
        remainingMonthlyQuota: Math.max(0, config.perUserMonthlyLimit - monthlyUsed),
        dailyCallLimit: limit,
        perUserMonthlyLimit: config.perUserMonthlyLimit,
        accountAiCallsRemaining: snap ? snap.aiCallsRemaining : undefined,
        promoAiCallsRemaining: snap ? snap.promoAiCallsRemaining : undefined,
        availableQuota: remainingQuota,
    });
}

/** POST /api/ai/tuner — 受保护的服务端真实豆包调音代理（带保守 Token 预留与实际 usage 结算） */
export async function handleAiTunerRequest(req, env, fetchImpl = fetch, feature = 'tuner', options = {}) {
    const rawText = await req.text();
    if (rawText.length > 16384) {
        return json({ ok: false, code: 'unauthorized', message: '请求体积过大' }, 413);
    }

    const palette = feature === 'palette';
    const [{ proAuth, betaAuth, body }, config] = await Promise.all([
        authenticateCaller(req, env, palette ? '/api/ai/palette' : '/api/ai/tuner', rawText),
        readAiConfig(env),
    ]);
    if (!proAuth?.ok && !betaAuth?.ok) {
        return json({ ok: false, code: 'unauthorized', message: '当前设备未授权或签名凭证无效' }, proAuth?.status || betaAuth?.status || 401);
    }

    const now = Date.now();
    const recordDenied = async (actorId, actorType, errorCode, errorMessage) => {
        try {
            const key = `${palette ? 'palette:' : ''}deny_${now}_${Math.random().toString(36).slice(2, 10)}`;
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
    const submittedKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const idempotencyKey = palette ? 'palette:' + submittedKey : submittedKey;
    const targetChannel = body?.targetChannel === 'web_audio' ? 'web_audio' : 'media3';

    if (!prompt || prompt.length > MAX_PROMPT_LENGTH) {
        return json({ ok: false, code: 'unsafe_recipe_rejected', message: palette ? '配色描述长度须为 1～240 字' : '调音描述长度不合法（1~240 字）' }, 400);
    }
    if (!/^[a-zA-Z0-9_-]{8,96}$/.test(submittedKey)) {
        return json({ ok: false, code: 'unsafe_recipe_rejected', message: '缺少合法的幂等请求标识' }, 400);
    }

    const day = utcDayString(now);
    const month = utcMonthString(now);
    const callerActorId = proAuth?.account?.id || betaAuth?.device?.id || '';
    const promoId = proAuth?.ok ? proAuth.account.promo_campaign_id : '';
    const [existingEarly, aggRow, promoClaim, promoCampaign] = await Promise.all([
        callerActorId
            ? env.DB.prepare('SELECT status, error_code, error_message, response_json, created_at, updated_at FROM ai_tuner_requests WHERE idempotency_key=? AND device_id=?').bind(idempotencyKey, callerActorId).first()
            : Promise.resolve(null),
        env.DB.prepare('SELECT COALESCE(SUM(total_tokens), 0) AS total_all, COALESCE(SUM(CASE WHEN day LIKE ? THEN total_tokens ELSE 0 END), 0) AS total_month FROM ai_tuner_daily_budget').bind(`${month}%`).first(),
        promoId
            ? env.DB.prepare('SELECT status FROM pro_promo_claims WHERE campaign_id=? AND account_id=? LIMIT 1').bind(promoId, callerActorId).first()
            : Promise.resolve(null),
        promoId
            ? env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(promoId).first()
            : Promise.resolve(null),
    ]);

    // 幂等优先于剩余额度检查：确保弱网/跨节点重试时可取回已成功或进行中请求，不被 quota_exceeded 误拦
    if (callerActorId) {
        const existingRes = await resolveExistingRequest(env, {
            row: existingEarly,
            idempotencyKey,
            actorId: callerActorId,
            palette,
            isMirrorNonceFallback: Boolean(proAuth?.isMirrorNonceFallback),
            coalesceWaitMs: Number(options?.coalesceWaitMs ?? 5500),
            minCoalesceAgeMs: Number(options?.minCoalesceAgeMs ?? 1500),
            now,
        });
        if (existingRes) return existingRes;
    }

    const ent = await resolveAiEntitlement(env, {
        proAuth,
        betaAuth,
        config,
        now,
        preloadedPromo: promoId ? { claim: promoClaim, campaign: promoCampaign } : null,
    });
    if (!ent.allowed) {
        await recordDenied(callerActorId || 'anonymous', 'denied', ent.code, ent.message);
        return json({ ok: false, code: ent.code, message: ent.message }, 403);
    }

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
    const safeHistory = !palette && Array.isArray(body?.history)
        ? body.history.slice(-MAX_HISTORY_TURNS).map(h => ({
            role: h?.role === 'assistant' ? 'assistant' : 'user',
            content: String(h?.content || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 160),
        })).filter(h => h.content)
        : [];

    // 可选：连续追加调音携带当前生效配方摘要，确保豆包基于当前配方做增量微调而非重头再来
    let baseRecipeSummary = '';
    if (!palette && body?.baseRecipe && typeof body.baseRecipe === 'object' && Array.isArray(body.baseRecipe.gains) && body.baseRecipe.gains.length === 10) {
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

    const systemPrompt = palette ? PALETTE_PROMPT : `${SYSTEM_PROMPT_TEMPLATE}\n目标通道: ${targetChannel}。`
        + (baseRecipeSummary ? `\n当前配方基线（请在此基础上按用户最新追加要求微调，不得推翻重来）：${baseRecipeSummary}` : '');
    const estimatedInputTokens = estimateConservativeTokens(systemPrompt)
        + estimateConservativeTokens(prompt)
        + safeHistory.reduce((sum, h) => sum + estimateConservativeTokens(h.content) + 12, 0)
        + 32;
    const reservedTokens = Math.max(
        config.reservedTokensPerCall,
        estimatedInputTokens + (palette ? Math.min(700, config.perRequestMaxTokens) : config.perRequestMaxTokens),
    );
    const reservedCost = Number(((reservedTokens / 1000) * config.costPer1kTokensUsd).toFixed(6));

    // 1. 检查累计测试预算与月度预算
    const cumulativeTokens = Number(aggRow?.total_all ?? aggRow?.total ?? 0);
    const monthlyTokens = Number(aggRow?.total_month ?? 0);
    if (!ent.isPromoTrial && config.serviceMode === 'internal_test' && (cumulativeTokens + reservedTokens) > config.roundTestTokenCap) {
        return json({ ok: false, code: 'global_budget_exhausted', message: '首轮内部测试累计 Token 预算已达上限，已自动熔断保护免费额度。' }, 429);
    }
    if ((monthlyTokens + reservedTokens) > config.monthlyTokenCap) {
        return json({ ok: false, code: 'global_budget_exhausted', message: '本月全局 Token 预算已达上限，已暂停云端调用。' }, 429);
    }

    // 2. 初始化用户/日预算记录并抢占幂等请求
    const actorType = ent.isPromoTrial ? 'promo'
        : (ent.source === 'pro_internal_tester' || ent.source === 'beta_developer') ? 'internal_test' : 'pro';
    const claimBatch = await dbBatch(env.DB, [
        env.DB.prepare(
            `INSERT INTO ai_tuner_users(device_id, entitlement_source, daily_used, daily_reset_day, monthly_used, monthly_reset_month, updated_at)
             VALUES(?, ?, 0, ?, 0, ?, ?)
             ON CONFLICT(device_id) DO UPDATE SET
                daily_used = CASE WHEN daily_reset_day = excluded.daily_reset_day THEN daily_used ELSE 0 END,
                daily_reset_day = excluded.daily_reset_day,
                monthly_used = CASE WHEN monthly_reset_month = excluded.monthly_reset_month THEN monthly_used ELSE 0 END,
                monthly_reset_month = excluded.monthly_reset_month,
                updated_at = excluded.updated_at`,
        ).bind(ent.actorId, ent.source, day, month, now),
        env.DB.prepare(
            `INSERT OR IGNORE INTO ai_tuner_daily_budget(day, total_requests, total_tokens, estimated_cost_usd, circuit_open, updated_at)
             VALUES(?, 0, 0, 0, 0, ?)`,
        ).bind(day, now),
        env.DB.prepare(
            `INSERT INTO ai_tuner_requests(idempotency_key, device_id, status, actor_type, model, estimated_cost_usd, created_at, updated_at)
             VALUES(?, ?, 'reserving', ?, ?, ?, ?, ?)
             ON CONFLICT(idempotency_key) DO UPDATE SET status='reserving', updated_at=excluded.updated_at
             WHERE ai_tuner_requests.device_id=excluded.device_id AND ai_tuner_requests.status IN ('failed_refunded','refunded')
             RETURNING idempotency_key`,
        ).bind(idempotencyKey, ent.actorId, actorType, config.doubaoModelId, reservedCost, now, now),
    ]);
    if (!claimBatch?.[2]?.results?.[0]) {
        return json({ ok: false, code: 'rate_limited', message: '请求正在处理，请用原请求重试。' }, 409);
    }

    // 3. 单次原子批处理预留预算、用户配额、Pro/活动次数并置为 reserved
    const reservation = await reserveAiResources(env, {
        ent,
        idempotencyKey,
        day,
        month,
        reservedTokens,
        reservedCost,
        config,
        now,
    });
    if (!reservation.ok) return reservation.response;
    const { userReserved, accountRow } = reservation;

    // 4. 发起豆包真实请求（关闭深度思考与联网，强制结构化 JSON 输出）
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    const startedAt = Date.now();
    let paletteRefunded = false;
    let settledTokens = reservedTokens;
    const paletteFailure = async (error, status, extraBudgetStmts = []) => {
        if (!paletteRefunded) {
            await refundInvalidPalette(env, ent, {
                key: idempotencyKey,
                day,
                month,
                reservedTokens,
                error,
                latency: Date.now() - startedAt,
                totalTokens: settledTokens,
                extraBudgetStmts,
            });
            paletteRefunded = true;
        }
        return json({ ok: false, code: error, message: '本次配色未生成有效结果，未扣次数。' }, status);
    };

    try {
        const upstreamRes = await fetchImpl(config.doubaoApiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${env.DOUBAO_API_KEY}`,
            },
            body: JSON.stringify({
                model: config.doubaoModelId,
                max_tokens: palette ? Math.min(700, config.perRequestMaxTokens) : config.perRequestMaxTokens,
                temperature: palette ? 0.75 : 0.4,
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

        // 明确未计费的鉴权/参数拒绝：可安全退款（原子合批）
        if (upstreamRes.status === 400 || upstreamRes.status === 401 || upstreamRes.status === 403) {
            const refundedAt = Date.now();
            await refundPreDispatchReservation(
                env, ent, idempotencyKey, day, month, reservedTokens, reservedCost, refundedAt,
                env.DB.prepare(
                    "UPDATE ai_tuner_requests SET status='refunded', estimated_cost_usd=0, error_code=?, error_message=?, latency_ms=?, updated_at=? WHERE idempotency_key=? AND device_id=?",
                ).bind(`http_${upstreamRes.status}`, '上游鉴权或参数拒绝，已退回预留额度', latencyMs, refundedAt, idempotencyKey, ent.actorId),
            );
            return json({ ok: false, code: 'upstream_failed', message: 'AI 上游配置校验未通过，已退回本次预留额度。' }, 502);
        }

        if (!upstreamRes.ok) {
            if (palette) return await paletteFailure('upstream_failed', 502);
            const failAt = Date.now();
            await dbBatch(env.DB, [
                env.DB.prepare(
                    "UPDATE ai_tuner_requests SET status='uncertain_billed', error_code=?, error_message=?, latency_ms=?, updated_at=? WHERE idempotency_key=? AND device_id=?",
                ).bind(`http_${upstreamRes.status}`, '上游返回非 2xx 状态，已冻结防重复扣费', latencyMs, failAt, idempotencyKey, ent.actorId),
                env.DB.prepare('UPDATE ai_tuner_daily_budget SET failed_requests = failed_requests + 1, updated_at = ? WHERE day = ?').bind(failAt, day),
            ]);
            return json({ ok: false, code: 'upstream_failed', message: 'AI 服务暂时繁忙，为防重复扣费已冻结本次请求。' }, 502);
        }

        const upstreamData = await upstreamRes.json();
        const promptTokens = Number(upstreamData?.usage?.prompt_tokens || 0);
        const completionTokens = Number(upstreamData?.usage?.completion_tokens || 0);
        const actualTokens = Number(upstreamData?.usage?.total_tokens || (promptTokens + completionTokens) || reservedTokens);
        settledTokens = actualTokens;
        const actualCost = Number(((actualTokens / 1000) * config.costPer1kTokensUsd).toFixed(6));

        const tokenDelta = actualTokens - reservedTokens;
        const costDelta = Number((actualCost - reservedCost).toFixed(6));
        const isPromoSource = ent.isPromoTrial === true;
        const settledAt = Date.now();
        const budgetSettleStmt = buildDailyBudgetSettleStmt(env, {
            tokenDelta,
            promptTokens,
            completionTokens,
            costDelta,
            ent,
            actualTokens,
            settledAt,
            day,
        });

        const content = upstreamData?.choices?.[0]?.message?.content;
        const validated = palette ? validatePaletteOutput(content) : validateAndSanitizeServerAiOutput(content);
        if (palette && !validated.ok) {
            const extraStmts = [budgetSettleStmt];
            if (isPromoSource) {
                extraStmts.push(
                    env.DB.prepare('UPDATE pro_promo_campaigns SET tokens_used=MAX(0,tokens_used+?), estimated_cost_usd=MAX(0,estimated_cost_usd+?), updated_at=? WHERE id=?').bind(tokenDelta, costDelta, settledAt, ent.campaignId),
                    env.DB.prepare('UPDATE pro_promo_claims SET ai_tokens_used=MAX(0,ai_tokens_used+?), updated_at=? WHERE campaign_id=? AND account_id=?').bind(tokenDelta, settledAt, ent.campaignId, ent.actorId),
                );
            }
            return await paletteFailure('invalid_palette_result', 422, extraStmts);
        }

        const accountSettleStmts = [];
        if (isPromoSource) {
            accountSettleStmts.push(
                env.DB.prepare('UPDATE pro_accounts SET promo_ai_tokens_used = promo_ai_tokens_used + ?, updated_at = ? WHERE id = ?')
                    .bind(actualTokens, settledAt, ent.actorId),
                env.DB.prepare(
                    `UPDATE pro_promo_campaigns
                     SET tokens_used = MAX(0, tokens_used + ?),
                         estimated_cost_usd = MAX(0, estimated_cost_usd + ?),
                         updated_at = ?
                     WHERE id = ?`,
                ).bind(tokenDelta, costDelta, settledAt, ent.campaignId),
                env.DB.prepare(
                    `UPDATE pro_promo_claims
                     SET ai_tokens_used = MAX(0, ai_tokens_used + ?),
                         updated_at = ?
                     WHERE campaign_id = ? AND account_id = ?`,
                ).bind(tokenDelta, settledAt, ent.campaignId, ent.actorId),
            );
        } else if (ent.isProAccount) {
            accountSettleStmts.push(
                env.DB.prepare(
                    'UPDATE pro_accounts SET ai_tokens_remaining = MAX(0, ai_tokens_remaining - ?), ai_calls_used = ai_calls_used + 1, ai_tokens_used = ai_tokens_used + ?, updated_at = ? WHERE id = ?',
                ).bind(tokenDelta, actualTokens, settledAt, ent.actorId),
            );
        }

        if (!validated.ok) {
            // 上游已返回并产生了 Token 消耗，不可退还全局 Token 预算，原子落账并标记拦截
            await dbBatch(env.DB, [
                budgetSettleStmt,
                ...accountSettleStmts,
                env.DB.prepare(
                    "UPDATE ai_tuner_requests SET status='uncertain_billed', error_code='unsafe_recipe_rejected', error_message='模型返回未通过安全参数校验', prompt_tokens=?, completion_tokens=?, total_tokens=?, latency_ms=?, updated_at=? WHERE idempotency_key=? AND device_id=?",
                ).bind(promptTokens, completionTokens, actualTokens, latencyMs, settledAt, idempotencyKey, ent.actorId),
                env.DB.prepare('UPDATE ai_tuner_daily_budget SET failed_requests = failed_requests + 1, updated_at = ? WHERE day = ?').bind(settledAt, day),
            ]);
            return json({ ok: false, code: 'unsafe_recipe_rejected', message: 'AI 返回参数未通过安全校验，已拦截应用。' }, 422);
        }

        let remainingQuota;
        if (ent.isProAccount && accountRow) {
            const paidAiCalls = Math.max(0, Number(accountRow.ai_calls_remaining || 0));
            const promoExpiresAt = Number(accountRow.promo_expires_at || 0);
            const promoActive = accountRow.status === 'active' && promoExpiresAt > settledAt;
            const promoAiCalls = promoActive ? Math.max(0, Number(accountRow.promo_ai_calls_remaining || 0)) : 0;
            remainingQuota = paidAiCalls + promoAiCalls;
        } else if (ent.isProAccount) {
            remainingQuota = formatProEntitlementSnapshot(await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(ent.actorId).first(), settledAt).aiCallsRemaining;
        } else {
            remainingQuota = Math.max(0, ent.dailyCallLimit - Number(userReserved.daily_used));
        }
        const remainingDailyQuota = Math.max(0, ent.dailyCallLimit - Number(userReserved.daily_used));
        const remainingMonthlyQuota = Math.max(0, config.perUserMonthlyLimit - Number(userReserved.monthly_used));
        const availableQuota = Math.max(0, Math.min(remainingQuota, remainingDailyQuota, remainingMonthlyQuota));

        const responseBody = {
            ok: true,
            ...(palette ? { palettes: validated.palettes } : { recipe: validated.recipe, explanation: validated.explanation }),
            remainingQuota,
            availableQuota,
            remainingDailyQuota,
            remainingMonthlyQuota,
            usage: { promptTokens, completionTokens, totalTokens: actualTokens },
        };

        // 单次原子提交预算结算、账户扣减与完成响应，杜绝半落库状态
        await dbBatch(env.DB, [
            budgetSettleStmt,
            ...accountSettleStmts,
            env.DB.prepare(
                `UPDATE ai_tuner_requests
                 SET status = 'completed', error_code = '', error_message = '', estimated_cost_usd = ?, prompt_tokens = ?, completion_tokens = ?, total_tokens = ?, latency_ms = ?, response_json = ?, updated_at = ?
                 WHERE idempotency_key = ? AND device_id = ?`,
            ).bind(actualCost, promptTokens, completionTokens, actualTokens, latencyMs, JSON.stringify(responseBody), Date.now(), idempotencyKey, ent.actorId),
        ]);

        const promptHash = (await hash(prompt)).slice(0, 12);
        console.info(`[ai-tuner] completed actor=${ent.actorId} promptHash=${promptHash} totalTokens=${actualTokens} latencyMs=${latencyMs}`);
        return json(responseBody, 200);
    } catch {
        if (palette) return await paletteFailure('upstream_timeout', 504);
        // 超时或连接中断：上游可能已经开始计费，按保守预留保留额度，不盲目退款
        const timeoutAt = Date.now();
        await dbBatch(env.DB, [
            env.DB.prepare(
                "UPDATE ai_tuner_requests SET status='uncertain_billed', error_code='upstream_timeout', error_message='请求超时或连接中断', latency_ms=?, updated_at=? WHERE idempotency_key=? AND device_id=?",
            ).bind(timeoutAt - startedAt, timeoutAt, idempotencyKey, ent.actorId),
            env.DB.prepare('UPDATE ai_tuner_daily_budget SET failed_requests = failed_requests + 1, updated_at = ? WHERE day = ?').bind(timeoutAt, day),
        ]);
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
