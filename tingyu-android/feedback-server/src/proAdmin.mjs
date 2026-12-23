import { readProProducts } from './proProducts.mjs';
import { json, limitedJson } from './security.mjs';
import { appendAuditLog } from './releases.mjs';
import { readAiConfig, runAdminConnectivityTest } from './aiTuner.mjs';
import {
    PRO_CARD_TYPES,
    PRO_ENTITLEMENT_SCOPES,
    resolveCardEntitlementScope,
    generateRandomCode,
    hashProSecret,
    normalizeCardCode,
    currentProRecoveryRevision,
} from './proCards.mjs';

// feedback-server/src/proAdmin.mjs
// 听屿音效 Pro 开发者管理后台接口：卡密批量生成/停用/撤销、Pro 设备解绑、AI 服务配置/预算/白名单/熔断与缓存统计。

const STATS_CACHE_TTL_MS = 60_000;

function utcDayString(now = Date.now()) {
    return new Date(now).toISOString().slice(0, 10);
}

function utcMonthString(now = Date.now()) {
    return new Date(now).toISOString().slice(0, 7);
}

/** GET /api/admin/pro/overview — 听屿音效 Pro 总览与 AI Token 监控（带 60 秒聚合缓存） */
export async function getAdminProOverview(env, url) {
    const force = url.searchParams.get('fresh') === '1';
    const now = Date.now();
    if (!force) {
        const cached = await env.DB.prepare('SELECT payload_json, updated_at FROM pro_stats_cache WHERE key=?').bind('pro_overview').first();
        if (cached && (now - Number(cached.updated_at || 0)) < STATS_CACHE_TTL_MS) {
            try { return json(JSON.parse(cached.payload_json), 200); } catch { /* ignore */ }
        }
    }

    const config = await readAiConfig(env);
    const day = utcDayString(now);
    const month = utcMonthString(now);

    const [
        todayBudget,
        monthAgg,
        totalAgg,
        proStats,
        cardStats,
        aiUsersCount,
        recentAlerts,
    ] = await Promise.all([
        env.DB.prepare('SELECT * FROM ai_tuner_daily_budget WHERE day=?').bind(day).first(),
        env.DB.prepare('SELECT COALESCE(SUM(total_requests),0) AS reqs, COALESCE(SUM(total_tokens),0) AS tokens, COALESCE(SUM(input_tokens),0) AS in_tokens, COALESCE(SUM(output_tokens),0) AS out_tokens, COALESCE(SUM(estimated_cost_usd),0) AS cost FROM ai_tuner_daily_budget WHERE day LIKE ?').bind(`${month}%`).first(),
        env.DB.prepare('SELECT COALESCE(SUM(total_requests),0) AS reqs, COALESCE(SUM(total_tokens),0) AS tokens, COALESCE(SUM(input_tokens),0) AS in_tokens, COALESCE(SUM(output_tokens),0) AS out_tokens, COALESCE(SUM(estimated_cost_usd),0) AS cost, COALESCE(SUM(failed_requests),0) AS failed, COALESCE(SUM(rate_limited_requests),0) AS rate_limited, COALESCE(SUM(internal_test_requests),0) AS it_reqs, COALESCE(SUM(internal_test_tokens),0) AS it_tokens, COALESCE(SUM(pro_requests),0) AS pro_reqs, COALESCE(SUM(pro_tokens),0) AS pro_tokens, COALESCE(SUM(promo_requests),0) AS promo_reqs, COALESCE(SUM(promo_tokens),0) AS promo_tokens FROM ai_tuner_daily_budget').first(),
        env.DB.prepare(
            `SELECT COUNT(*) AS total_accounts,
                    SUM(CASE WHEN status='active' AND tier='pro' AND is_internal_tester=0 AND (pro_expires_at=0 OR pro_expires_at>?)
                              AND EXISTS (SELECT 1 FROM pro_cards c WHERE c.redeemed_account_id = pro_accounts.id AND c.card_type IN ('monthly','yearly','lifetime','full_monthly','full_yearly','full_lifetime'))
                        THEN 1 ELSE 0 END) AS paid_pro,
                    SUM(CASE WHEN status='active' AND promo_expires_at>? AND is_internal_tester=0
                              AND NOT (tier='pro' AND (pro_expires_at=0 OR pro_expires_at>?))
                        THEN 1 ELSE 0 END) AS promo_trial,
                    SUM(CASE WHEN status='active' AND tier='pro' AND is_internal_tester=0 AND (pro_expires_at=0 OR pro_expires_at>?)
                              AND NOT EXISTS (SELECT 1 FROM pro_cards c WHERE c.redeemed_account_id = pro_accounts.id AND c.card_type IN ('monthly','yearly','lifetime','full_monthly','full_yearly','full_lifetime'))
                        THEN 1 ELSE 0 END) AS trial_pro,
                    SUM(CASE WHEN status='active' AND (is_internal_tester=1 OR (COALESCE(hifi_pro_active,0)=1 AND (COALESCE(hifi_expires_at,0)=0 OR COALESCE(hifi_expires_at,0)>?)))
                        THEN 1 ELSE 0 END) AS hifi_pro,
                    SUM(CASE WHEN status='active' AND tier='pro' AND (pro_expires_at=0 OR pro_expires_at>?)
                              AND (is_internal_tester=1 OR (COALESCE(hifi_pro_active,0)=1 AND (COALESCE(hifi_expires_at,0)=0 OR COALESCE(hifi_expires_at,0)>?)))
                        THEN 1 ELSE 0 END) AS full_pro,
                    SUM(CASE WHEN status='active' AND is_internal_tester=1 THEN 1 ELSE 0 END) AS internal_testers
             FROM pro_accounts`,
        ).bind(now, now, now, now, now, now, now).first(),
        env.DB.prepare("SELECT card_type, COALESCE(entitlement_scope, 'sound_pro') AS entitlement_scope, status, COUNT(*) AS cnt FROM pro_cards GROUP BY card_type, entitlement_scope, status").all(),
        env.DB.prepare('SELECT COUNT(*) AS cnt FROM ai_tuner_users').first(),
        env.DB.prepare('SELECT device_id, daily_used, monthly_used, daily_reset_day FROM ai_tuner_users WHERE daily_reset_day=? ORDER BY daily_used DESC LIMIT 5').bind(day).all(),
    ]);

    const totalReqs = Number(totalAgg?.reqs || 0);
    const totalTokens = Number(totalAgg?.tokens || 0);
    const totalCost = Number(totalAgg?.cost || 0);
    const USD_TO_RMB = 7.25;
    const todayCostUsd = Number(todayBudget?.estimated_cost_usd || 0);
    const monthCostUsd = Number(monthAgg?.cost || 0);
    const payload = {
        ok: true,
        cachedAt: now,
        aiService: {
            secretConfigured: Boolean(env.DOUBAO_API_KEY),
            envFlagEnabled: env.AI_TUNER_ENABLED === 'true',
            aiEnabled: config.aiEnabled,
            serviceMode: config.serviceMode,
            publicProEnabled: config.publicProEnabled,
            promoAiEnabled: config.promoAiEnabled,
            rearQualityPriceCents: config.rearQualityPriceCents,
            hifiProEnabled: config.hifiProEnabled,
            usbExclusiveDefaultEnabled: config.usbExclusiveDefaultEnabled,
            doubaoModelId: config.doubaoModelId || '未配置',
            doubaoApiUrl: config.doubaoApiUrl,
            circuitOpen: todayBudget?.circuit_open === 1,
            budgets: {
                freePoolReferenceTokens: config.freePoolReferenceTokens,
                roundTestTokenCap: config.roundTestTokenCap,
                dailyTestTokenCap: config.dailyTestTokenCap,
                monthlyTokenCap: config.monthlyTokenCap,
                dailyBudgetUsd: config.dailyBudgetUsd,
                perTesterDailyCalls: config.perTesterDailyCalls,
                perProDailyCalls: config.perProDailyCalls,
                perRequestMaxTokens: config.perRequestMaxTokens,
                reservedTokensPerCall: config.reservedTokensPerCall,
            },
            metrics: {
                todayRequests: Number(todayBudget?.total_requests || 0),
                todayTokens: Number(todayBudget?.total_tokens || 0),
                todayInputTokens: Number(todayBudget?.input_tokens || 0),
                todayOutputTokens: Number(todayBudget?.output_tokens || 0),
                todayEstimatedCostUsd: todayCostUsd,
                todayEstimatedCostRmb: Number((todayCostUsd * USD_TO_RMB).toFixed(4)),
                monthRequests: Number(monthAgg?.reqs || 0),
                monthTokens: Number(monthAgg?.tokens || 0),
                monthEstimatedCostUsd: monthCostUsd,
                monthEstimatedCostRmb: Number((monthCostUsd * USD_TO_RMB).toFixed(4)),
                totalRequests: totalReqs,
                totalTokens,
                totalInputTokens: Number(totalAgg?.in_tokens || 0),
                totalOutputTokens: Number(totalAgg?.out_tokens || 0),
                internalTestRequests: Number(totalAgg?.it_reqs || 0),
                internalTestTokens: Number(totalAgg?.it_tokens || 0),
                paidProRequests: Number(totalAgg?.pro_reqs || 0),
                paidProTokens: Number(totalAgg?.pro_tokens || 0),
                promoRequests: Number(totalAgg?.promo_reqs || 0),
                promoTokens: Number(totalAgg?.promo_tokens || 0),
                totalEstimatedCostUsd: totalCost,
                totalEstimatedCostRmb: Number((totalCost * USD_TO_RMB).toFixed(4)),
                avgCostPerCallUsd: totalReqs > 0 ? Number((totalCost / totalReqs).toFixed(6)) : 0,
                avgCostPerCallRmb: totalReqs > 0 ? Number(((totalCost / totalReqs) * USD_TO_RMB).toFixed(4)) : 0,
                failedRequests: Number(totalAgg?.failed || 0),
                rateLimitedRequests: Number(totalAgg?.rate_limited || 0),
                billingNote: 'RMB 费用按本地 Token 记录与单价估算（仅供参考），实际免费额度余额与官方账单请以火山方舟控制台为准。',
            },
            topDailyActors: recentAlerts?.results || [],
        },
        operations: {
            totalAccounts: Number(proStats?.total_accounts || 0),
            activeProAccounts: Number(proStats?.paid_pro || 0),
            promoTrialAccounts: Number(proStats?.promo_trial || 0),
            trialProAccounts: Number(proStats?.trial_pro || 0),
            hifiProAccounts: Number(proStats?.hifi_pro || 0),
            fullProAccounts: Number(proStats?.full_pro || 0),
            internalTesterAccounts: Number(proStats?.internal_testers || 0),
            aiActiveUsers: Number(aiUsersCount?.cnt || 0),
            cardBreakdown: cardStats?.results || [],
        },
    };

    await env.DB.prepare('INSERT OR REPLACE INTO pro_stats_cache(key, payload_json, updated_at) VALUES(?,?,?)')
        .bind('pro_overview', JSON.stringify(payload), now).run();
    return json(payload, 200);
}

/** PATCH /api/admin/pro/ai-config — 调整 AI 开关、模式、模型、预算或紧急熔断 */
export async function updateAdminProAiConfig(req, env, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const body = await limitedJson(req, 4096);
    const now = Date.now();
    const updates = [];

    const setCfg = (k, v) => updates.push(env.DB.prepare('INSERT OR REPLACE INTO ai_tuner_config(key, value, updated_at) VALUES(?,?,?)').bind(k, String(v), now));

    if (typeof body.aiEnabled === 'boolean') setCfg('ai_enabled', body.aiEnabled);
    if (typeof body.publicProEnabled === 'boolean') setCfg('public_pro_ai_enabled', body.publicProEnabled);
    if (typeof body.promoAiEnabled === 'boolean') setCfg('promo_ai_enabled', body.promoAiEnabled);
    if (Number.isSafeInteger(body.rearQualityPriceCents) && body.rearQualityPriceCents > 0) setCfg('rear_quality_price_cents', body.rearQualityPriceCents);
    if (typeof body.hifiProEnabled === 'boolean') setCfg('hifi_pro_enabled', body.hifiProEnabled);
    if (typeof body.usbExclusiveDefaultEnabled === 'boolean') setCfg('usb_exclusive_default_enabled', body.usbExclusiveDefaultEnabled);
    if (['local_only', 'internal_test', 'public_pro'].includes(body.serviceMode)) setCfg('ai_service_mode', body.serviceMode);
    if (typeof body.doubaoModelId === 'string') setCfg('doubao_model_id', body.doubaoModelId.trim().slice(0, 96));
    if (Number.isFinite(body.dailyTestTokenCap) && body.dailyTestTokenCap >= 500) setCfg('daily_test_token_cap', Math.floor(body.dailyTestTokenCap));
    if (Number.isFinite(body.roundTestTokenCap) && body.roundTestTokenCap >= 500) setCfg('round_test_token_cap', Math.floor(body.roundTestTokenCap));
    if (Number.isFinite(body.monthlyTokenCap) && body.monthlyTokenCap >= 1000) setCfg('monthly_token_cap', Math.floor(body.monthlyTokenCap));
    if (Number.isFinite(body.perTesterDailyCalls) && body.perTesterDailyCalls >= 1) setCfg('per_tester_daily_calls', Math.floor(body.perTesterDailyCalls));
    if (Number.isFinite(body.perProDailyCalls) && body.perProDailyCalls >= 1) setCfg('per_pro_daily_calls', Math.floor(body.perProDailyCalls));
    if (Number.isFinite(body.dailyBudgetUsd) && body.dailyBudgetUsd >= 0.01) setCfg('daily_budget_usd', Number(body.dailyBudgetUsd));

    if (typeof body.circuitOpen === 'boolean') {
        const day = utcDayString(now);
        updates.push(env.DB.prepare('INSERT OR IGNORE INTO ai_tuner_daily_budget(day, total_requests, total_tokens, estimated_cost_usd, circuit_open, updated_at) VALUES(?, 0, 0, 0, ?, ?)').bind(day, body.circuitOpen ? 1 : 0, now));
        updates.push(env.DB.prepare('UPDATE ai_tuner_daily_budget SET circuit_open=?, updated_at=? WHERE day=?').bind(body.circuitOpen ? 1 : 0, now, day));
    }

    if (updates.length > 0) {
        await env.DB.batch(updates);
        await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run();
        await appendAuditLog(env, { actorRole: role, action: 'pro_ai_config_updated', channel: 'sound_pro', releaseId: 'ai_tuner_config', detail: Object.keys(body) });
    }
    return json({ ok: true });
}

/** POST /api/admin/pro/cards/batch — 单张/批量生成 Pro 卡密（仅返回一次明文用于安全导出） */
// Administrative dimensions only: preserve the existing redemption and OTA entitlement protocols.
function cardDimensions(cardType,duration,scope,maxDevices){
 const authorizationChannel=(cardType==='internal_test'||cardType==='stage_trial')?'beta':'formal';
 const validityType=cardType==='ai_topup'?'quantity':Number(duration)>0?'limited':'permanent';
 const entitlementType=cardType==='internal_test'?'internal_test':cardType==='ai_topup'?'ai_topup':scope||'sound_pro';
 return {authorizationChannel,validityType,entitlementType,durationDays:Number(duration),deviceLimit:Number(maxDevices)};
}
export async function createAdminProCardsBatch(req, env, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const body = await limitedJson(req, 4096);
    const productId = String(body.productId || '');
    const product = productId ? (await readProProducts(env)).products.find(item => item.id === productId) : null;
    if (productId && !product) return json({ error: 'invalid_product' }, 400);
    const cardType = product?.cardType ?? String(body.cardType || '');
    if (!PRO_CARD_TYPES.has(cardType)) return json({ error: 'invalid_card_type' }, 400);
    const isTopup = cardType === 'ai_topup';
    const rearOnly = cardType === 'rear_quality_lifetime';
    const stageOnly = cardType === 'stage_lifetime' || cardType === 'stage_trial';
    const stageTest = cardType === 'stage_trial' && !product && env.STAGE_PRO_TEST_CARDS_ENABLED === 'true';
    if (stageOnly && !stageTest) {
        const catalog = env.STAGE_PRO_SALES_ENABLED === 'true' && product?.group === 'stage'
            ? await readProProducts(env) : null;
        if (!catalog?.groups.stage?.enabled || !catalog.groups.stage.afdianUrl || !(product.priceCents > 0))
            return json({ error: 'stage_card_issuance_disabled' }, 409);
    }
    const rearQualityIncluded = rearOnly || product?.group === 'full' ||
        (!product && !isTopup && !stageOnly && cardType !== 'internal_test' && body.rearQualityIncluded === true);
    const entitlementScope = isTopup ? 'sound_pro' : resolveCardEntitlementScope(cardType, product ? '' : String(body.entitlementScope || ''));

    const quantity = Math.max(1, Math.min(stageTest ? 10 : 100, Math.floor(Number(body.quantity || 1))));
    const isLifetimeType =
        rearOnly || cardType === 'stage_lifetime' || cardType === 'lifetime' ||
        cardType === 'hifi_lifetime' ||
        cardType === 'full_lifetime' ||
        cardType === 'ai_topup' ||
        cardType === 'internal_test' ||
        body.validity === 'lifetime';
    const defaultDays =
        cardType === 'stage_trial' || cardType === 'trial' || cardType === 'hifi_trial' || cardType === 'full_trial'
            ? 7
            : cardType === 'monthly' || cardType === 'hifi_monthly' || cardType === 'full_monthly'
                ? 30
                : 365;
    const durationDays = stageTest ? 7 : product?.durationDays ?? (isLifetimeType && cardType !== 'stage_trial'
        ? 0
        : Math.max(1, Math.min(3650, Math.floor(Number(body.durationDays || defaultDays)))));
    // 商业权益红线：默认不赠送任何免费 AI 额度，Hi-Fi Pro 独立卡密强制 0 次 AI
    const defaultAiCalls = 0;
    const rawAiCalls = Math.max(0, Math.min(10000, Math.floor(Number(body.aiCallsGrant ?? defaultAiCalls))));
    const aiCallsGrant = product?.aiCalls ?? ((rearOnly || stageOnly || entitlementScope === 'hifi_pro' && !isTopup) ? 0 : rawAiCalls);
    const aiTokensGrant = rearOnly || stageOnly || entitlementScope === 'hifi_pro' && !isTopup
        ? 0
        : Math.max(0, Math.min(10_000_000, Math.floor(Number(product ? aiCallsGrant * 900 : body.aiTokensGrant ?? aiCallsGrant * 900))));
    const maxDevices = stageTest ? 1 : Math.max(1, Math.min(10, Math.floor(Number(body.maxDevices ?? 2))));
    const dimensions=cardDimensions(cardType,durationDays,entitlementScope,maxDevices);
    if(body.product!==undefined&&body.product!=='android')return json({error:'product_mismatch'},400);
    if(body.entitlementType!==undefined&&body.entitlementType!==dimensions.entitlementType)return json({error:'card_dimensions_mismatch'},400);
    if(body.authorizationChannel!==undefined||body.validityType!==undefined){
        if(body.authorizationChannel!==dimensions.authorizationChannel||body.validityType!==dimensions.validityType||
          !Number.isInteger(Number(body.quantity))||Number(body.quantity)<1||Number(body.quantity)>100||
          !Number.isInteger(Number(body.maxDevices))||Number(body.maxDevices)<1||Number(body.maxDevices)>10||
          (dimensions.validityType==='limited'&&(!Number.isInteger(Number(body.durationDays))||Number(body.durationDays)!==durationDays))||
          (dimensions.validityType!=='limited'&&body.durationDays!=null&&Number(body.durationDays)!==0))
          return json({error:'card_dimensions_mismatch'},400);
    }
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 80) : product?.note ?? '';
    const now = Date.now();
    const batchId = `batch_${now.toString(36)}_${crypto.randomUUID().slice(0, 6)}`;
    const codePrefix = stageOnly ? 'TYS' : rearOnly ? 'TYQ' : isTopup ? 'TYP' : entitlementScope === 'hifi_pro' ? 'TYH' : entitlementScope === 'full_pro' ? 'TYF' : 'TYP';

    const stmts = [
        env.DB.prepare(
            'INSERT INTO pro_card_batches(id, card_type, entitlement_scope, quantity, duration_days, ai_calls_grant, ai_tokens_grant, max_devices, note, created_at, product_id, rear_quality_included) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        ).bind(batchId, cardType, entitlementScope, quantity, durationDays, aiCallsGrant, aiTokensGrant, maxDevices, note, now, productId, Number(rearQualityIncluded)),
    ];

    const plainCodes = [];
    for (let i = 0; i < quantity; i++) {
        const rawCode = generateRandomCode(codePrefix, 4, 4);
        const norm = normalizeCardCode(rawCode);
        const codeHash = await hashProSecret(env, 'card', norm);
        const cardId = `card_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
        const codeHint = rawCode.slice(-4);
        plainCodes.push(rawCode);
        stmts.push(
            env.DB.prepare(
                "INSERT INTO pro_cards(id, batch_id, code_hash, code_hint, card_type, entitlement_scope, duration_days, ai_calls_grant, ai_tokens_grant, max_devices, status, redeemed_account_id, redeemed_at, expires_at, created_at, product_id, rear_quality_included) VALUES(?,?,?,?,?,?,?,?,?,?,'active','',0,0,?,?,?)",
            ).bind(cardId, batchId, codeHash, codeHint, cardType, entitlementScope, durationDays, aiCallsGrant, aiTokensGrant, maxDevices, now, productId, Number(rearQualityIncluded)),
        );
    }

    await env.DB.batch(stmts);
    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run();
    await appendAuditLog(env, { actorRole: role, action: 'pro_cards_generated', channel: entitlementScope, releaseId: batchId, detail: { cardType, entitlementScope, rearQualityIncluded, quantity, durationDays, aiCallsGrant, maxDevices } });

    return json({ ok: true, batchId, cardType, entitlementScope, rearQualityIncluded, quantity, durationDays, aiCallsGrant, maxDevices, note, productId, priceCents: product?.priceCents, codes: plainCodes }, 201);
}

/** GET /api/admin/pro/cards — 分页查询卡密列表（脱敏，不含明文卡密） */
export async function listAdminProCards(env, url) {
    const status = url.searchParams.get('status') || '';
    const cardType = url.searchParams.get('type') || '';
    const authorizationChannel=url.searchParams.get('authorizationChannel')||'',validityType=url.searchParams.get('validityType')||'';
    if((authorizationChannel&&!['formal','beta'].includes(authorizationChannel))||(validityType&&!['permanent','limited','quantity'].includes(validityType)))return json({error:'invalid_query'},400);
    const scope = url.searchParams.get('scope') || '';
    const hint = (url.searchParams.get('q') || '').trim().toUpperCase().slice(0, 24);
    const page = Math.max(1, Math.floor(Number(url.searchParams.get('page') || 1)));
    const pageSize = Math.max(5, Math.min(100, Math.floor(Number(url.searchParams.get('pageSize') || 20))));
    const offset = (page - 1) * pageSize;

    const clauses = [];
    const params = [];
    if (status && ['active', 'redeemed', 'disabled', 'revoked', 'expired'].includes(status)) {
        clauses.push('c.status = ?');
        params.push(status);
    }
    if (cardType && PRO_CARD_TYPES.has(cardType)) {
        clauses.push('c.card_type = ?');
        params.push(cardType);
    }
    if(authorizationChannel)clauses.push(authorizationChannel==='beta'?"c.card_type IN ('internal_test','stage_trial')":"c.card_type NOT IN ('internal_test','stage_trial')");
    if(validityType)clauses.push(validityType==='quantity'?"c.card_type='ai_topup'":validityType==='limited'?"c.card_type<>'ai_topup' AND c.duration_days>0":"c.card_type<>'ai_topup' AND c.duration_days=0");
    if (scope === 'rear_quality') {
        clauses.push("c.rear_quality_included=1");
    } else if (scope === 'stage_pro') {
        clauses.push("c.entitlement_scope = 'stage_pro'");
    } else if (scope && PRO_ENTITLEMENT_SCOPES.has(scope)) {
        clauses.push('c.entitlement_scope = ?');
        params.push(scope);
    }
    if (hint) {
        clauses.push("(c.code_hint LIKE ? OR c.batch_id LIKE ? OR c.redeemed_account_id LIKE ? OR COALESCE(b.note, '') LIKE ?)");
        params.push(`%${hint}%`, `%${hint.toLowerCase()}%`, `%${hint.toLowerCase()}%`, `%${hint}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const countRow = await env.DB.prepare(`SELECT COUNT(*) AS total FROM pro_cards c LEFT JOIN pro_card_batches b ON b.id = c.batch_id ${where}`).bind(...params).first();
    const rows = await env.DB.prepare(
        `SELECT c.id, c.batch_id, c.code_hint, c.card_type, c.product_id, c.rear_quality_included, COALESCE(c.entitlement_scope, 'sound_pro') AS entitlement_scope, c.duration_days, c.ai_calls_grant, c.ai_tokens_grant, c.max_devices, c.status, c.redeemed_account_id, c.redeemed_at, c.expires_at, c.created_at, COALESCE(b.note, '') AS note
         FROM pro_cards c LEFT JOIN pro_card_batches b ON b.id = c.batch_id ${where} ORDER BY c.created_at DESC LIMIT ? OFFSET ?`,
    ).bind(...params, pageSize, offset).all();
    return json({ ok:true,items:(rows?.results||[]).map(r=>({...r,product:'android',...cardDimensions(r.card_type,r.duration_days,r.entitlement_scope,r.max_devices)})),total:Number(countRow?.total||0),page,pageSize });
}

/** POST /api/admin/pro/cards/:id/(disable|revoke) — 停用或撤销卡密 */
export async function mutateAdminProCardStatus(env, cardId, nextStatus, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    if (!['disabled', 'revoked'].includes(nextStatus)) return json({ error: 'invalid_status' }, 400);
    await env.DB.prepare('UPDATE pro_cards SET status=? WHERE id=?').bind(nextStatus, cardId).run();
    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run();
    await appendAuditLog(env, { actorRole: role, action: `pro_card_${nextStatus}`, channel: 'sound_pro', releaseId: cardId });
    return json({ ok: true, status: nextStatus });
}

/** POST /api/admin/pro/cards/batch-mutate — 批量停用或撤销卡密 */
export async function batchMutateAdminProCards(req, env, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const body = await limitedJson(req, 8192);
    const nextStatus = String(body.nextStatus || '');
    const ids = Array.isArray(body.ids) ? body.ids.map(v => String(v || '').trim()).filter(Boolean).slice(0, 100) : [];
    if (!['disabled', 'revoked'].includes(nextStatus) || ids.length === 0) {
        return json({ error: 'invalid_batch_request' }, 400);
    }
    const stmts = ids.map(id => env.DB.prepare('UPDATE pro_cards SET status=? WHERE id=?').bind(nextStatus, id));
    await env.DB.batch(stmts);
    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run();
    await appendAuditLog(env, { actorRole: role, action: `pro_cards_batch_${nextStatus}`, channel: 'sound_pro', releaseId: 'batch', detail: { count: ids.length } });
    return json({ ok: true, count: ids.length, status: nextStatus });
}

/** GET /api/admin/pro/accounts — 分页查看 Pro 账户与绑定设备摘要（脱敏） */
export async function listAdminProAccounts(env, url) {
    const q = (url?.searchParams?.get('q') || '').trim().slice(0, 48);
    const filter = url?.searchParams?.get('filter') || 'all';
    const page = Math.max(1, Math.floor(Number(url?.searchParams?.get('page') || 1)));
    const pageSize = Math.max(5, Math.min(100, Math.floor(Number(url?.searchParams?.get('pageSize') || 20))));
    const offset = (page - 1) * pageSize;
    const now = Date.now();

    const clauses = [];
    const params = [];
    if (filter === 'internal') {
        clauses.push('a.is_internal_tester = 1');
    } else if (filter === 'paid') {
        clauses.push("a.status='active' AND a.tier='pro' AND a.is_internal_tester=0 AND (a.pro_expires_at=0 OR a.pro_expires_at>?) AND EXISTS (SELECT 1 FROM pro_cards c WHERE c.redeemed_account_id=a.id AND c.card_type IN ('monthly','yearly','lifetime'))");
        params.push(now);
    } else if (filter === 'promo') {
        clauses.push("a.status='active' AND a.promo_expires_at>? AND a.is_internal_tester=0");
        params.push(now);
    } else if (filter === 'trial') {
        clauses.push("a.status='active' AND a.tier='pro' AND a.is_internal_tester=0 AND (a.pro_expires_at=0 OR a.pro_expires_at>?) AND NOT EXISTS (SELECT 1 FROM pro_cards c WHERE c.redeemed_account_id=a.id AND c.card_type IN ('monthly','yearly','lifetime'))");
        params.push(now);
    } else if (filter === 'hifi') {
        clauses.push("a.status='active' AND (a.is_internal_tester=1 OR (COALESCE(a.hifi_pro_active,0)=1 AND (COALESCE(a.hifi_expires_at,0)=0 OR COALESCE(a.hifi_expires_at,0)>?)))");
        params.push(now);
    } else if (filter === 'full') {
        clauses.push("a.status='active' AND a.tier='pro' AND (a.pro_expires_at=0 OR a.pro_expires_at>?) AND (a.is_internal_tester=1 OR (COALESCE(a.hifi_pro_active,0)=1 AND (COALESCE(a.hifi_expires_at,0)=0 OR COALESCE(a.hifi_expires_at,0)>?)))");
        params.push(now, now);
    } else if (filter === 'suspended') {
        clauses.push("a.status != 'active'");
    }
    if (q) {
        clauses.push('(a.id LIKE ? OR EXISTS (SELECT 1 FROM pro_devices d WHERE d.account_id=a.id AND d.device_label LIKE ?))');
        params.push(`%${q}%`, `%${q}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const countRow = await env.DB.prepare(`SELECT COUNT(*) AS total FROM pro_accounts a ${where}`).bind(...params).first();
    const accounts = await env.DB.prepare(
        `SELECT a.id, a.tier, a.pro_expires_at, a.ai_calls_remaining, a.ai_tokens_remaining,
                COALESCE(a.ai_calls_used, 0) AS ai_calls_used, COALESCE(a.ai_tokens_used, 0) AS ai_tokens_used,
                COALESCE(a.promo_campaign_id, '') AS promo_campaign_id, COALESCE(a.promo_expires_at, 0) AS promo_expires_at,
                COALESCE(a.promo_ai_calls_remaining, 0) AS promo_ai_calls_remaining,
                COALESCE(a.promo_ai_calls_used, 0) AS promo_ai_calls_used,
                COALESCE(a.promo_ai_tokens_used, 0) AS promo_ai_tokens_used,
                COALESCE(a.hifi_pro_active, 0) AS hifi_pro_active,
                COALESCE(a.hifi_expires_at, 0) AS hifi_expires_at,
                COALESCE(a.hifi_source, 'free') AS hifi_source,
                a.rear_quality_source, a.rear_quality_expires_at, a.rear_quality_granted_at, a.max_devices, a.is_internal_tester, a.status, a.created_at, a.updated_at,
                (SELECT COUNT(*) FROM pro_devices d WHERE d.account_id = a.id AND d.status = 'active') AS active_device_count,
                CASE WHEN a.status<>'active' THEN 'suspended' WHEN length(a.recovery_code_hash)>0 THEN 'available' ELSE 'unknown' END AS recovery_state,
                COALESCE((SELECT MAX(created_at) FROM pro_recovery_audit x WHERE x.account_id=a.id AND x.action='unbind'),(SELECT MAX(last_verified_at) FROM pro_devices d WHERE d.account_id=a.id AND d.status='unbound')) AS last_unbound_at,
                (SELECT created_at FROM pro_recovery_audit x WHERE x.account_id=a.id AND x.action='recover' ORDER BY created_at DESC,id DESC LIMIT 1) AS last_recovery_at,
                (SELECT result FROM pro_recovery_audit x WHERE x.account_id=a.id AND x.action='recover' ORDER BY created_at DESC,id DESC LIMIT 1) AS last_recovery_result,
                (SELECT reason FROM pro_recovery_audit x WHERE x.account_id=a.id AND x.action='recover' ORDER BY created_at DESC,id DESC LIMIT 1) AS last_recovery_reason,
                (SELECT GROUP_CONCAT(DISTINCT c.card_type) FROM pro_cards c WHERE c.redeemed_account_id = a.id) AS card_types
         FROM pro_accounts a ${where} ORDER BY a.updated_at DESC LIMIT ? OFFSET ?`,
    ).bind(...params, pageSize, offset).all();
    const accountIds = (accounts?.results || []).map(a => a.id);
    let devices = [];
    if (accountIds.length > 0) {
        const placeholders = accountIds.map(() => '?').join(',');
        const devRows = await env.DB.prepare(
            `SELECT id, account_id, device_label, app_version_name, status, bound_at, last_verified_at
             FROM pro_devices WHERE status='active' AND account_id IN (${placeholders}) ORDER BY last_verified_at DESC`,
        ).bind(...accountIds).all();
        devices = devRows?.results || [];
    }
    return json({ ok: true, items: accounts?.results || [], accounts: accounts?.results || [], devices, total: Number(countRow?.total || 0), page, pageSize });
}

/** POST /api/admin/pro/accounts/:id/tester — 设置或取消内部真实 AI 测试白名单 */
export async function setAdminProInternalTester(req, env, accountId, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const body = await limitedJson(req, 512);
    const enabled = body.enabled === true ? 1 : 0;
    await env.DB.prepare('UPDATE pro_accounts SET is_internal_tester=?, updated_at=? WHERE id=?').bind(enabled, Date.now(), accountId).run();
    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run();
    await appendAuditLog(env, { actorRole: role, action: 'pro_tester_whitelist_updated', channel: 'sound_pro', releaseId: accountId, detail: { enabled: enabled === 1 } });
    return json({ ok: true, isInternalTester: enabled === 1 });
}

/** POST /api/admin/pro/accounts/:id/adjust — 管理员调整账户 AI 额度、有效期、设备上限与内部测试标识 */
export async function adjustAdminProAccount(req, env, accountId, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const body = await limitedJson(req, 2048);
    const acc = await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(accountId).first();
    if (!acc) return json({ error: 'account_not_found' }, 404);

    const now = Date.now();
    const callsDelta = Number.isFinite(Number(body.aiCallsDelta)) ? Math.trunc(Number(body.aiCallsDelta)) : 0;
    const nextCalls = Math.max(0, Math.min(100000, Number(acc.ai_calls_remaining || 0) + callsDelta));
    const tokensDelta = callsDelta * 900;
    const nextTokens = Math.max(0, Number(acc.ai_tokens_remaining || 0) + tokensDelta);

    let nextTier = acc.tier || 'free';
    let nextExpiresAt = Number(acc.pro_expires_at || 0);
    if (body.revokeSoundPro === true) {
        nextTier = 'free';
        nextExpiresAt = 0;
    } else if (body.setLifetime === true) {
        nextTier = 'pro';
        nextExpiresAt = 0;
    } else if (Number.isFinite(Number(body.extendDays)) && Number(body.extendDays) !== 0) {
        nextTier = 'pro';
        const extendMs = Math.trunc(Number(body.extendDays)) * 86_400_000;
        const base = nextExpiresAt > now ? nextExpiresAt : now;
        nextExpiresAt = Math.max(now, base + extendMs);
    }

    let nextHifiActive = Number(acc.hifi_pro_active || 0) === 1 ? 1 : 0;
    let nextHifiExpiresAt = Number(acc.hifi_expires_at || 0);
    let nextHifiSource = acc.hifi_source || 'free';
    if (body.revokeHifiPro === true || body.hifiProActive === false) {
        nextHifiActive = 0;
        nextHifiExpiresAt = 0;
        nextHifiSource = 'free';
    } else if (body.setHifiLifetime === true || (body.hifiProActive === true && !Number.isFinite(Number(body.hifiExtendDays)))) {
        nextHifiActive = 1;
        nextHifiExpiresAt = 0;
        if (nextHifiSource === 'free') nextHifiSource = 'hifi_card';
    } else if (Number.isFinite(Number(body.hifiExtendDays)) && Number(body.hifiExtendDays) !== 0) {
        nextHifiActive = 1;
        const extendMs = Math.trunc(Number(body.hifiExtendDays)) * 86_400_000;
        const base = nextHifiExpiresAt > now ? nextHifiExpiresAt : now;
        nextHifiExpiresAt = Math.max(now, base + extendMs);
        if (nextHifiSource === 'free') nextHifiSource = 'hifi_card';
    }

    const nextTester = typeof body.isInternalTester === 'boolean' ? (body.isInternalTester ? 1 : 0) : Number(acc.is_internal_tester || 0);
    const nextMaxDevices = Number.isFinite(Number(body.maxDevices))
        ? Math.max(1, Math.min(10, Math.trunc(Number(body.maxDevices))))
        : Number(acc.max_devices || 2);

    await env.DB.prepare(
        `UPDATE pro_accounts
         SET tier=?, pro_expires_at=?, ai_calls_remaining=?, ai_tokens_remaining=?, max_devices=?, is_internal_tester=?,
             hifi_pro_active=?, hifi_expires_at=?, hifi_source=?, updated_at=?
         WHERE id=?`,
    ).bind(
        nextTier,
        nextExpiresAt,
        nextCalls,
        nextTokens,
        nextMaxDevices,
        nextTester,
        nextHifiActive,
        nextHifiExpiresAt,
        nextHifiSource,
        now,
        accountId,
    ).run();

    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run();
    await appendAuditLog(env, {
        actorRole: role,
        action: 'pro_account_adjusted',
        channel: 'sound_pro',
        releaseId: accountId,
        detail: {
            callsDelta,
            extendDays: body.extendDays || 0,
            setLifetime: Boolean(body.setLifetime),
            revokeSoundPro: Boolean(body.revokeSoundPro),
            hifiProActive: nextHifiActive === 1,
            hifiExpiresAt: nextHifiExpiresAt,
            isInternalTester: nextTester === 1,
        },
    });
    return json({
        ok: true,
        tier: nextTier,
        aiCallsRemaining: nextCalls,
        proExpiresAt: nextExpiresAt,
        hifiProActive: nextHifiActive === 1,
        hifiExpiresAt: nextHifiExpiresAt,
        isInternalTester: nextTester === 1,
    });
}

/** POST /api/admin/pro/accounts/:id/status — 停用或恢复 Pro 账户 */
export async function setAdminProAccountStatus(req, env, accountId, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const body = await limitedJson(req, 512);
    const nextStatus = body.status === 'suspended' ? 'suspended' : 'active';
    await env.DB.prepare('UPDATE pro_accounts SET status=?, updated_at=? WHERE id=?').bind(nextStatus, Date.now(), accountId).run();
    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run();
    await appendAuditLog(env, { actorRole: role, action: `pro_account_${nextStatus}`, channel: 'sound_pro', releaseId: accountId });
    return json({ ok: true, status: nextStatus });
}

/** POST /api/admin/pro/accounts/:id/reset-recovery — 管理员为账户重置换机恢复码（旧码立即失效，仅返回一次新明文） */
export async function adminResetProRecoveryCode(env, accountId, role, req) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    let body;try{body=req?await limitedJson(req,512):null;}catch{return json({error:'confirmation_required'},400);}
    if(body?.confirm!==true||body?.verifiedPurchase!==true)return json({error:'confirmation_required'},400);
    const account=await env.DB.prepare('SELECT id,status,recovery_code_hash FROM pro_accounts WHERE id=?').bind(accountId).first();
    if(!account)return json({error:'account_not_found'},404);
    if(account.status!=='active')return json({error:'account_suspended'},403);
    const newCode=generateRandomCode('TYR',4,4), nextHash=await hashProSecret(env,'recovery',normalizeCardCode(newCode));
    const now=Date.now(), revision=Math.max(now,Number(await currentProRecoveryRevision(env,accountId)||0)+1);
    const result=await env.DB.batch([env.DB.prepare("UPDATE pro_accounts SET recovery_code_hash=?,updated_at=? WHERE id=? AND status='active' AND recovery_code_hash=?").bind(nextHash,now,accountId,account.recovery_code_hash),
       env.DB.prepare('INSERT INTO pro_recovery_state(account_id,revision) SELECT ?,? WHERE changes()=1 ON CONFLICT(account_id) DO UPDATE SET revision=excluded.revision').bind(accountId,revision),
       env.DB.prepare("INSERT INTO pro_recovery_audit(id,account_id,action,result,reason,created_at) SELECT ?,?,'reset','success','admin_verified_reset',? WHERE changes()=1").bind(crypto.randomUUID(),accountId,now)]);
    if(Number(result[0]?.meta?.changes||0)!==1)return json({error:'recovery_conflict'},409);
    // The dedicated reset audit is already committed atomically. A secondary release audit failure must not hide the newly issued code.
    await appendAuditLog(env,{actorRole:role,action:'pro_recovery_reset_by_admin',channel:'sound_pro',releaseId:accountId}).catch(()=>{});
    return json({ok:true,recoveryCode:newCode,recoveryRevision:revision});
}

/** POST /api/admin/pro/devices/:id/unbind — 管理员解绑设备以支持换机 */
export async function adminUnbindProDevice(env, deviceId, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const now=Date.now();
    await env.DB.batch([env.DB.prepare("UPDATE pro_devices SET status='unbound',last_verified_at=? WHERE id=? AND status='active'").bind(now,deviceId),
      env.DB.prepare("INSERT INTO pro_recovery_audit(id,account_id,action,result,reason,created_at) SELECT ?,account_id,'unbind','success','admin_unbound',? FROM pro_devices WHERE id=? AND changes()=1").bind(crypto.randomUUID(),now,deviceId)]);
    await appendAuditLog(env, { actorRole: role, action: 'pro_device_unbound', channel: 'sound_pro', releaseId: deviceId });
    return json({ ok: true });
}

/** GET /api/admin/pro/requests — 分页查看 AI 调用使用记录与拦截明细（脱敏，不含密钥/卡密/恢复码） */
export async function listAdminProRequests(env, url) {
    const status = url.searchParams.get('status') || '';
    const actorType = url.searchParams.get('actorType') || '';
    const feature = url.searchParams.get('feature') || '';
    const q = (url.searchParams.get('q') || '').trim().slice(0, 48);
    const page = Math.max(1, Math.floor(Number(url.searchParams.get('page') || 1)));
    const pageSize = Math.max(5, Math.min(100, Math.floor(Number(url.searchParams.get('pageSize') || 20))));
    const offset = (page - 1) * pageSize;

    const clauses = [];
    const params = [];
    if (status && ['completed', 'denied', 'uncertain_billed', 'refunded', 'failed', 'reserved', 'palette_failed'].includes(status)) {
        clauses.push('status = ?');
        params.push(status);
    }
    if (actorType && ['internal_test', 'promo', 'pro', 'admin_test', 'denied'].includes(actorType)) {
        clauses.push('actor_type = ?');
        params.push(actorType);
    }
    if (feature === 'palette') clauses.push("idempotency_key LIKE 'palette:%'");
    if (feature === 'tuner') clauses.push("idempotency_key NOT LIKE 'palette:%'");
    if (q) {
        clauses.push('(device_id LIKE ? OR error_code LIKE ?)');
        params.push(`%${q}%`, `%${q}%`);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const countRow = await env.DB.prepare(`SELECT COUNT(*) AS total FROM ai_tuner_requests ${where}`).bind(...params).first();
    const rows = await env.DB.prepare(
        `SELECT idempotency_key, device_id, status, COALESCE(actor_type, '') AS actor_type, COALESCE(error_code, '') AS error_code,
                COALESCE(error_message, '') AS error_message, COALESCE(model, '') AS model,
                prompt_tokens, completion_tokens, total_tokens, estimated_cost_usd, COALESCE(latency_ms, 0) AS latency_ms, created_at
         FROM ai_tuner_requests ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    ).bind(...params, pageSize, offset).all();
    const USD_TO_RMB = 7.25;
    const items = (rows?.results || []).map(r => ({
        ...r,
        feature: r.idempotency_key.startsWith('palette:') ? 'palette' : 'tuner',
        estimated_cost_rmb: Number((Number(r.estimated_cost_usd || 0) * USD_TO_RMB).toFixed(4)),
    }));
    return json({ ok: true, items, total: Number(countRow?.total || 0), page, pageSize });
}

/** POST /api/admin/pro/test-connectivity — 管理员受控测试豆包 AI 连通性 */
export async function adminTestProConnectivity(env, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const result = await runAdminConnectivityTest(env);
    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run();
    await appendAuditLog(env, { actorRole: role, action: 'pro_ai_connectivity_test', channel: 'sound_pro', releaseId: 'doubao', detail: { ok: result.ok, code: result.code || 'ok' } });
    return json(result, result.status || (result.ok ? 200 : 500));
}
