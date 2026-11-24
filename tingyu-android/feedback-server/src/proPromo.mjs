import { json, rate, ipKey, globalAdmission, limitedJson } from './security.mjs';
import { appendAuditLog } from './releases.mjs';
import { authenticateBetaDevice } from './beta.mjs';
import {
    authenticateProDevice,
    formatProEntitlementSnapshot,
    generateRandomCode,
    hashProSecret,
    normalizeCardCode,
} from './proCards.mjs';
import { createAnnouncementDraftItem } from './announcements.mjs';

// feedback-server/src/proPromo.mjs
// 听屿音效 Pro · 限量免费体验活动引擎：
// 1. 活动参数全服务端 D1 驱动（默认关闭，支持配置名额、体验天数、AI 赠送次数、Token 硬预算与时间窗）。
// 2. 支持未发布（draft/paused）活动的授权内部测试账号及指定私有内测设备真机预览（严格不占名额、不发权益、不扣 AI）。
// 3. 原子名额扣减（claimed_count < max_claims）与每账户/每绑定设备限领一次保护。
// 4. 复用 Keystore ECDSA-P256 PoP 设备签名与独立限免字段，绝不降级或覆盖原有正式 Pro / 内部测试权益。
// 5. 后台活动数据真实统计、紧急停领/停 AI 控制及未发布态活动公告草稿生成。

const USD_TO_RMB = 7.25;
const PREVIEW_BETA_DEVICE_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;

function cleanText(val, maxLen = 120) {
    if (typeof val !== 'string') return '';
    return val.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, maxLen);
}

function parsePreviewBetaDeviceIds(raw) {
    let parsed = raw;
    if (typeof raw === 'string') {
        try { parsed = JSON.parse(raw); } catch { parsed = []; }
    }
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    for (const item of parsed) {
        const id = typeof item === 'string' ? item.trim() : '';
        if (PREVIEW_BETA_DEVICE_ID_RE.test(id)) seen.add(id);
        if (seen.size >= 50) break;
    }
    return [...seen];
}

function isDeviceAuthorizedForPromoPreview(campaign, proAuth, betaAuth) {
    if (!campaign || campaign.preview_enabled !== 1) return false;
    if (campaign.status !== 'draft' && campaign.status !== 'paused') return false;
    if (campaign.preview_internal_testers === 1 && proAuth?.ok && proAuth.account?.is_internal_tester === 1) {
        return true;
    }
    const allowedBetaIds = parsePreviewBetaDeviceIds(campaign.preview_beta_device_ids_json);
    if (betaAuth?.ok && betaAuth.device?.id && allowedBetaIds.includes(betaAuth.device.id)) {
        return true;
    }
    return false;
}

async function readAuthorizedPreviewCampaign(env, proAuth, betaAuth) {
    const canBeInternalTester = Boolean(proAuth?.ok && proAuth.account?.is_internal_tester === 1);
    const hasBetaDevice = Boolean(betaAuth?.ok && betaAuth.device?.id);
    if (!canBeInternalTester && !hasBetaDevice) return null;
    const rows = (await env.DB.prepare(
        "SELECT * FROM pro_promo_campaigns WHERE preview_enabled=1 AND status IN ('draft','paused') ORDER BY updated_at DESC LIMIT 10",
    ).all())?.results || [];
    return rows.find(r => isDeviceAuthorizedForPromoPreview(r, proAuth, betaAuth)) || null;
}

export function isPromoWithinWindow(campaign, now = Date.now()) {
    if (!campaign || campaign.status !== 'active') return false;
    const startsAt = Number(campaign.starts_at || 0);
    const endsAt = Number(campaign.ends_at || 0);
    if (startsAt > 0 && startsAt > now) return false;
    if (endsAt > 0 && endsAt <= now) return false;
    return true;
}

export async function readActivePromoCampaign(env, now = Date.now()) {
    const rows = (await env.DB.prepare(
        "SELECT * FROM pro_promo_campaigns WHERE status='active' ORDER BY updated_at DESC LIMIT 5",
    ).all())?.results || [];
    return rows.find(r => isPromoWithinWindow(r, now)) || null;
}

export function formatPromoCampaignPublic(campaign, extra = {}) {
    if (!campaign) return null;
    const maxClaims = Math.max(0, Number(campaign.max_claims || 0));
    const claimedCount = Math.max(0, Number(campaign.claimed_count || 0));
    const remainingClaims = Math.max(0, maxClaims - claimedCount);
    const isPreview = Boolean(extra.isPreview);
    const soldOut = Boolean(extra.soldOut ?? (maxClaims > 0 && remainingClaims <= 0));
    return {
        id: campaign.id,
        name: campaign.name,
        subtitle: campaign.subtitle || '',
        description: campaign.description || '',
        status: campaign.status,
        aiEnabled: campaign.ai_enabled === 1,
        claimPaused: campaign.claim_paused === 1,
        maxClaims,
        claimedCount,
        remainingClaims,
        trialDays: Math.max(1, Number(campaign.trial_days || 7)),
        aiCallsPerClaim: Math.max(0, Number(campaign.ai_calls_per_claim || 0)),
        startsAt: Number(campaign.starts_at || 0),
        endsAt: Number(campaign.ends_at || 0),
        claimed: Boolean(extra.claimed),
        claimStatus: extra.claimStatus || '',
        isPreview,
        previewOnly: isPreview,
        soldOut,
    };
}

/** GET /api/pro/promo/current — 轻量查询当前开放中的限免活动（关闭时不曝光草稿/已结束活动；名额领完在活动期内明确标识 soldOut） */
export async function getPublicCurrentPromo(req, env) {
    const ip = await ipKey(req, env);
    if (!(await rate(env, `promocur:${ip}:${Math.floor(Date.now() / 60_000)}`, 60, 120_000))) {
        return json({ ok: false, code: 'rate_limit', message: '请求过于频繁，请稍后再试' }, 429);
    }
    const now = Date.now();
    const campaign = await readActivePromoCampaign(env, now);
    if (!campaign || campaign.claim_paused === 1) {
        return json({ ok: true, active: false, visible: false, soldOut: false, isPreview: false, campaign: null });
    }
    const soldOut = Number(campaign.claimed_count || 0) >= Number(campaign.max_claims || 0);
    return json({
        ok: true,
        active: true,
        visible: true,
        soldOut,
        isPreview: false,
        campaign: formatPromoCampaignPublic(campaign, { claimed: false, soldOut, isPreview: false }),
    });
}

/** POST /api/pro/promo/status — 结合设备身份查询限免活动入口可见性、未发布预览权限、已领取状态与最新 Pro 权益 */
export async function getPromoStatusForDevice(req, env) {
    const ip = await ipKey(req, env);
    if (!(await rate(env, `promostat:${ip}:${Math.floor(Date.now() / 60_000)}`, 60, 120_000))) {
        return json({ ok: false, code: 'rate_limit', message: '请求过于频繁，请稍后再试' }, 429);
    }
    const rawText = await req.text();
    if (rawText.length > 8192) return json({ ok: false, code: 'body_too_large', message: '请求体积过大' }, 413);

    let proAuth = null;
    let betaAuth = null;
    let body = {};
    if (rawText.trim()) {
        try { body = JSON.parse(rawText); } catch { body = {}; }
    }
    if (req.headers.has('X-Pro-Signature') || req.headers.has('X-Pro-Token')) {
        proAuth = await authenticateProDevice(req, env, '/api/pro/promo/status', rawText);
        if (proAuth?.body) body = proAuth.body;
    }
    if (req.headers.has('X-Beta-Signature') || req.headers.has('X-Beta-Token')) {
        const betaField = body.betaInstallId ? 'betaInstallId' : 'installId';
        betaAuth = await authenticateBetaDevice(req, env, '/api/pro/promo/status', rawText, betaField);
    }

    const now = Date.now();
    const entitlement = proAuth?.ok ? formatProEntitlementSnapshot(proAuth.account, now) : undefined;
    const previewCampaign = await readAuthorizedPreviewCampaign(env, proAuth, betaAuth);
    if (previewCampaign) {
        const soldOut = Number(previewCampaign.max_claims || 0) > 0
            && Number(previewCampaign.claimed_count || 0) >= Number(previewCampaign.max_claims || 0);
        return json({
            ok: true,
            active: true,
            visible: true,
            claimed: false,
            isPreview: true,
            preview: true,
            soldOut,
            campaign: formatPromoCampaignPublic(previewCampaign, {
                claimed: false,
                claimStatus: 'preview',
                isPreview: true,
                soldOut,
            }),
            entitlement,
        });
    }

    const campaign = await readActivePromoCampaign(env, now);
    if (!campaign) {
        return json({
            ok: true,
            active: false,
            visible: false,
            claimed: false,
            isPreview: false,
            preview: false,
            soldOut: false,
            campaign: null,
            entitlement,
        });
    }

    const installId = String(body.installId || '').trim();
    const installHash = /^[0-9a-f-]{36}$/i.test(installId)
        ? await hashProSecret(env, 'install', installId.toLowerCase())
        : '';
    const accountId = proAuth?.ok ? proAuth.account.id : '';

    let claimRow = null;
    if (accountId && installHash) {
        claimRow = await env.DB.prepare(
            'SELECT * FROM pro_promo_claims WHERE campaign_id=? AND (account_id=? OR install_id_hash=?) LIMIT 1',
        ).bind(campaign.id, accountId, installHash).first();
    } else if (accountId) {
        claimRow = await env.DB.prepare(
            'SELECT * FROM pro_promo_claims WHERE campaign_id=? AND account_id=? LIMIT 1',
        ).bind(campaign.id, accountId).first();
    } else if (installHash) {
        claimRow = await env.DB.prepare(
            'SELECT * FROM pro_promo_claims WHERE campaign_id=? AND install_id_hash=? LIMIT 1',
        ).bind(campaign.id, installHash).first();
    }

    const claimed = Boolean(claimRow);
    const hasRemaining = Number(campaign.claimed_count || 0) < Number(campaign.max_claims || 0);
    const soldOut = !hasRemaining;
    const isPrivilegedViewer = Boolean(
        (proAuth?.ok && (proAuth.account?.is_internal_tester === 1 || (proAuth.account?.tier === 'pro' && proAuth.account?.pro_expires_at === 0)))
        || (betaAuth?.ok && betaAuth.device?.role === 'developer'),
    );
    const visible = Boolean(!campaign.claim_paused || claimed || isPrivilegedViewer);

    return json({
        ok: true,
        active: true,
        visible,
        claimed,
        isPreview: false,
        preview: false,
        soldOut,
        campaign: formatPromoCampaignPublic(campaign, {
            claimed,
            claimStatus: claimRow?.status || '',
            isPreview: false,
            soldOut,
        }),
        entitlement,
    });
}

async function bumpBlockedClaim(env, campaignId, now) {
    if (!campaignId) return;
    await env.DB.prepare(
        'UPDATE pro_promo_campaigns SET blocked_claim_attempts = blocked_claim_attempts + 1, updated_at = ? WHERE id = ?',
    ).bind(now, campaignId).run().catch(() => {});
}

/** POST /api/pro/promo/claim — 原子抢占限免名额并安全发放体验权益（严格防超领、防重领、保原权益） */
export async function claimPromoCampaign(req, env) {
    const ip = await ipKey(req, env);
    const now = Date.now();
    if (!(await globalAdmission(env, 'promo_claim', 2000)) || !(await rate(env, `promoclaim:${ip}:${Math.floor(now / 3600_000)}`, 10, 7200_000))) {
        return json({ ok: false, code: 'rate_limit', message: '领取操作过于频繁，请稍后再试' }, 429);
    }

    const rawText = await req.text();
    if (rawText.length > 8192) return json({ ok: false, code: 'body_too_large', message: '请求体积过大' }, 413);

    let body;
    try {
        body = rawText ? JSON.parse(rawText) : {};
    } catch {
        return json({ ok: false, code: 'invalid_json', message: '请求格式错误' }, 400);
    }

    const installId = String(body.installId || '').trim();
    const publicKeySpki = String(body.publicKeySpki || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(installId) || publicKeySpki.length < 64) {
        return json({ ok: false, code: 'device_credentials_missing', message: '缺少设备安全签名凭证' }, 400);
    }

    const reqCampaignId = cleanText(String(body.campaignId || ''), 64);
    const campaign = reqCampaignId
        ? await env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(reqCampaignId).first()
        : await readActivePromoCampaign(env, now);

    if (!campaign || !isPromoWithinWindow(campaign, now) || campaign.claim_paused === 1) {
        if (campaign?.id && campaign.status === 'active') await bumpBlockedClaim(env, campaign.id, now);
        return json({ ok: false, code: 'promo_not_active', message: '限免活动尚未开启（或处于预览模式）、已暂停领取或已结束' }, 403);
    }

    const installHash = await hashProSecret(env, 'install', installId.toLowerCase());
    const existingDevice = await env.DB.prepare('SELECT * FROM pro_devices WHERE install_id_hash=?').bind(installHash).first();
    let proAuth = null;
    let targetAccountId = '';

    if (req.headers.has('X-Pro-Signature') || req.headers.has('X-Pro-Token')) {
        proAuth = await authenticateProDevice(req, env, '/api/pro/promo/claim', rawText);
        if (!proAuth.ok) {
            await bumpBlockedClaim(env, campaign.id, now);
            return json({ ok: false, code: proAuth.error, message: '设备签名验证未通过，无法领取活动权益' }, proAuth.status);
        }
        targetAccountId = proAuth.account.id;
    } else if (existingDevice && existingDevice.status === 'active') {
        await bumpBlockedClaim(env, campaign.id, now);
        return json({ ok: false, code: 'pro_pop_required', message: '该设备已存在绑定账户，请携带设备安全签名后领取' }, 403);
    }

    // 预检同账户或同设备是否已领取过本活动
    const dupClaim = targetAccountId
        ? await env.DB.prepare('SELECT id FROM pro_promo_claims WHERE campaign_id=? AND (account_id=? OR install_id_hash=?) LIMIT 1')
            .bind(campaign.id, targetAccountId, installHash).first()
        : await env.DB.prepare('SELECT id FROM pro_promo_claims WHERE campaign_id=? AND install_id_hash=? LIMIT 1')
            .bind(campaign.id, installHash).first();
    if (dupClaim) {
        await bumpBlockedClaim(env, campaign.id, now);
        return json({ ok: false, code: 'promo_already_claimed', message: '你已领取过本次限免体验，每个身份限领一次' }, 409);
    }

    // 原子抢占活动名额（单语句防并发超领）
    const reservedCampaign = await env.DB.prepare(
        `UPDATE pro_promo_campaigns
         SET claimed_count = claimed_count + 1, updated_at = ?
         WHERE id = ?
           AND status = 'active'
           AND claim_paused = 0
           AND claimed_count < max_claims
           AND (starts_at = 0 OR starts_at <= ?)
           AND (ends_at = 0 OR ends_at > ?)
         RETURNING *`,
    ).bind(now, campaign.id, now, now).first();

    if (!reservedCampaign) {
        await bumpBlockedClaim(env, campaign.id, now);
        return json({ ok: false, code: 'promo_sold_out', message: '本次限免体验名额已领完或活动已暂停' }, 409);
    }

    const promoExpiresAt = now + Math.max(1, Number(reservedCampaign.trial_days || 7)) * 86400_000;
    const callsGrant = Math.max(0, Number(reservedCampaign.ai_calls_per_claim || 0));
    const claimId = `pclaim_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const fpRaw = cleanText(String(body.deviceFingerprint || ''), 128);
    const fpHash = fpRaw ? await hashProSecret(env, 'promo-fp', fpRaw) : '';
    const deviceLabel = cleanText(body.deviceModel || 'Android', 48);
    const appVerName = cleanText(body.appVersionName || '', 32);
    const appVerCode = Number.isInteger(body.appVersionCode) ? body.appVersionCode : 0;

    let createdAccount = false;
    let createdRecoveryCode = '';
    let issuedDeviceToken = '';
    let preservedExistingPro = 0;

    try {
        if (targetAccountId) {
            const existingAccount = proAuth.account;
            const hasPaidOrTester = existingAccount.is_internal_tester === 1
                || (existingAccount.tier === 'pro' && (existingAccount.pro_expires_at === 0 || existingAccount.pro_expires_at > now));
            preservedExistingPro = hasPaidOrTester ? 1 : 0;
        } else {
            targetAccountId = `pro_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
            createdAccount = true;
            createdRecoveryCode = generateRandomCode('TYR', 3, 4);
            const recoveryHash = await hashProSecret(env, 'recovery', normalizeCardCode(createdRecoveryCode));
            await env.DB.prepare(
                `INSERT INTO pro_accounts(
                    id, recovery_code_hash, tier, pro_expires_at, ai_calls_remaining, ai_tokens_remaining,
                    max_devices, is_internal_tester, status, note,
                    promo_campaign_id, promo_expires_at, promo_ai_calls_remaining, promo_ai_calls_used, promo_ai_tokens_used,
                    created_at, updated_at
                 ) VALUES(?, ?, 'free', 0, 0, 0, 2, 0, 'active', 'promo_trial', ?, ?, ?, 0, 0, ?, ?)`,
            ).bind(targetAccountId, recoveryHash, reservedCampaign.id, promoExpiresAt, callsGrant, now, now).run();
        }

        // 先插入唯一领取记录，若同身份并发抢领触发唯一键冲突立即回滚名额
        await env.DB.prepare(
            `INSERT INTO pro_promo_claims(
                id, campaign_id, account_id, install_id_hash, device_fingerprint_hash, ip_key,
                device_label, app_version_name, app_version_code, pro_expires_at,
                ai_calls_granted, ai_calls_used, ai_tokens_used, status, preserved_existing_pro,
                created_at, updated_at
             ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'active',?,?,?)`,
        ).bind(
            claimId, reservedCampaign.id, targetAccountId, installHash, fpHash, ip,
            deviceLabel, appVerName, appVerCode, promoExpiresAt,
            callsGrant, 0, 0, preservedExistingPro, now, now,
        ).run();

        if (!createdAccount) {
            // 仅写入独立活动字段，绝不降级或覆盖 tier / pro_expires_at / ai_calls_remaining / is_internal_tester
            await env.DB.prepare(
                `UPDATE pro_accounts
                 SET promo_campaign_id = ?,
                     promo_expires_at = CASE WHEN promo_expires_at > ? THEN promo_expires_at ELSE ? END,
                     promo_ai_calls_remaining = promo_ai_calls_remaining + ?,
                     updated_at = ?
                 WHERE id = ?`,
            ).bind(reservedCampaign.id, promoExpiresAt, promoExpiresAt, callsGrant, now, targetAccountId).run();
        }

        if (!existingDevice || existingDevice.status !== 'active') {
            issuedDeviceToken = Array.from(crypto.getRandomValues(new Uint8Array(32))).map(b => b.toString(16).padStart(2, '0')).join('');
            const deviceId = existingDevice?.id || `pdev_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
            const tokenDigest = await (await import('./security.mjs')).hash(issuedDeviceToken);
            await env.DB.prepare(
                `INSERT OR REPLACE INTO pro_devices(id, account_id, install_id_hash, token_hash, public_key_spki, device_label, app_version_name, app_version_code, status, bound_at, last_verified_at)
                 VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
            ).bind(deviceId, targetAccountId, installHash, tokenDigest, publicKeySpki, deviceLabel, appVerName, appVerCode, now, now).run();
        }
    } catch (err) {
        // 并发重复领取或写库异常：严格回滚已抢占名额与新建临时账户
        await env.DB.prepare(
            'UPDATE pro_promo_campaigns SET claimed_count = MAX(0, claimed_count - 1), blocked_claim_attempts = blocked_claim_attempts + 1, updated_at = ? WHERE id = ?',
        ).bind(now, reservedCampaign.id).run().catch(() => {});
        if (createdAccount) {
            await env.DB.prepare('DELETE FROM pro_accounts WHERE id = ?').bind(targetAccountId).run().catch(() => {});
        }
        const msg = String(err?.message || '');
        if (/UNIQUE/i.test(msg)) {
            return json({ ok: false, code: 'promo_already_claimed', message: '当前账户或设备已领取过本次活动，每个身份限领一次' }, 409);
        }
        return json({ ok: false, code: 'promo_claim_failed', message: '活动名额发放失败，请稍后重试' }, 500);
    }

    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run().catch(() => {});
    await appendAuditLog(env, {
        actorRole: 'device',
        action: 'pro_promo_claimed',
        channel: 'sound_pro',
        releaseId: reservedCampaign.id,
        detail: { claimId, accountId: targetAccountId, preservedExistingPro: preservedExistingPro === 1 },
    }).catch(() => {});

    const updatedAccount = await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(targetAccountId).first();
    return json({
        ok: true,
        preservedExistingPro: preservedExistingPro === 1,
        entitlement: formatProEntitlementSnapshot(updatedAccount, now),
        campaign: formatPromoCampaignPublic(reservedCampaign, { claimed: true, claimStatus: 'active' }),
        deviceToken: issuedDeviceToken || undefined,
        recoveryCode: createdRecoveryCode || undefined,
        message: preservedExistingPro
            ? `已领取活动赠送 ${callsGrant} 次 AI 调音，你原有的 Pro / 内部测试权益保持不变。`
            : `已领取 ${reservedCampaign.trial_days} 天高级声境与 ${callsGrant} 次真实 AI 调音，立即生效！`,
    }, 200);
}

// ========================= 管理员后台限免活动管理接口 =========================

function formatAdminPromoRow(c, stats = {}) {
    const maxClaims = Math.max(0, Number(c.max_claims || 0));
    const claimedCount = Math.max(0, Number(c.claimed_count || 0));
    const tokensUsed = Math.max(0, Number(c.tokens_used || 0));
    const tokenBudget = Math.max(0, Number(c.token_budget || 0));
    const costUsd = Number(c.estimated_cost_usd || 0);
    return {
        id: c.id,
        name: c.name,
        subtitle: c.subtitle || '',
        description: c.description || '',
        status: c.status,
        campaignScope: c.campaign_scope || 'sound_pro',
        aiEnabled: c.ai_enabled === 1,
        claimPaused: c.claim_paused === 1,
        maxClaims,
        claimedCount,
        remainingClaims: Math.max(0, maxClaims - claimedCount),
        trialDays: Number(c.trial_days || 7),
        aiCallsPerClaim: Number(c.ai_calls_per_claim || 2),
        tokenBudget,
        tokensUsed,
        remainingTokenBudget: Math.max(0, tokenBudget - tokensUsed),
        requestsCount: Number(c.requests_count || 0),
        estimatedCostUsd: Number(costUsd.toFixed(6)),
        estimatedCostRmb: Number((costUsd * USD_TO_RMB).toFixed(4)),
        blockedClaimAttempts: Number(c.blocked_claim_attempts || 0),
        startsAt: Number(c.starts_at || 0),
        endsAt: Number(c.ends_at || 0),
        announcementId: c.announcement_id || '',
        actualAiUsersCount: Number(stats.actualUsersCount || 0),
        totalCallsGranted: Number(stats.totalCallsGranted || 0),
        totalCallsUsed: Number(stats.totalCallsUsed || 0),
        revokedClaimsCount: Number(stats.revokedCount || 0),
        previewEnabled: c.preview_enabled === 1 && (c.status === 'draft' || c.status === 'paused'),
        previewInternalTesters: c.preview_internal_testers === 1,
        previewBetaDeviceIds: parsePreviewBetaDeviceIds(c.preview_beta_device_ids_json),
        createdAt: Number(c.created_at || 0),
        updatedAt: Number(c.updated_at || 0),
    };
}

/** GET /api/admin/pro/promos — 获取全部限免活动及真实统计汇总 */
export async function listAdminPromoCampaigns(env) {
    const [campaignsRes, statsRes, cfgRows] = await Promise.all([
        env.DB.prepare('SELECT * FROM pro_promo_campaigns ORDER BY created_at DESC, updated_at DESC').all(),
        env.DB.prepare(
            `SELECT campaign_id,
                    SUM(CASE WHEN ai_calls_used > 0 THEN 1 ELSE 0 END) AS actual_users,
                    COALESCE(SUM(ai_calls_granted), 0) AS calls_granted,
                    COALESCE(SUM(ai_calls_used), 0) AS calls_used,
                    SUM(CASE WHEN status = 'revoked' THEN 1 ELSE 0 END) AS revoked_cnt
             FROM pro_promo_claims
             GROUP BY campaign_id`,
        ).all(),
        env.DB.prepare('SELECT key, value FROM ai_tuner_config WHERE key IN (?, ?, ?, ?)').bind(
            'ai_enabled', 'ai_service_mode', 'public_pro_ai_enabled', 'promo_ai_enabled',
        ).all(),
    ]);

    const statMap = new Map();
    for (const s of statsRes?.results || []) {
        statMap.set(s.campaign_id, {
            actualUsersCount: Number(s.actual_users || 0),
            totalCallsGranted: Number(s.calls_granted || 0),
            totalCallsUsed: Number(s.calls_used || 0),
            revokedCount: Number(s.revoked_cnt || 0),
        });
    }
    const cfg = Object.create(null);
    for (const row of cfgRows?.results || []) cfg[row.key] = row.value;

    const items = (campaignsRes?.results || []).map(c => formatAdminPromoRow(c, statMap.get(c.id)));
    return json({
        ok: true,
        items,
        gates: {
            aiMasterEnabled: env.AI_TUNER_ENABLED === 'true' && cfg.ai_enabled === 'true',
            promoAiEnabled: cfg.promo_ai_enabled === 'true',
            publicProEnabled: cfg.public_pro_ai_enabled === 'true',
            serviceMode: cfg.ai_service_mode || 'internal_test',
        },
    });
}

async function validatePreviewTargets(env, rawBody, existing, now) {
    const hasPreviewFields = Object.prototype.hasOwnProperty.call(rawBody, 'previewEnabled')
        || Object.prototype.hasOwnProperty.call(rawBody, 'previewInternalTesters')
        || Object.prototype.hasOwnProperty.call(rawBody, 'previewBetaDeviceIds');
    const previewEnabled = Object.prototype.hasOwnProperty.call(rawBody, 'previewEnabled')
        ? (rawBody.previewEnabled === true ? 1 : 0)
        : (existing ? Number(existing.preview_enabled || 0) : 0);
    const previewInternalTesters = Object.prototype.hasOwnProperty.call(rawBody, 'previewInternalTesters')
        ? (rawBody.previewInternalTesters === true ? 1 : 0)
        : (existing ? Number(existing.preview_internal_testers || 0) : 0);

    let previewBetaIds = existing ? parsePreviewBetaDeviceIds(existing.preview_beta_device_ids_json) : [];
    if (Object.prototype.hasOwnProperty.call(rawBody, 'previewBetaDeviceIds')) {
        if (rawBody.previewBetaDeviceIds != null && !Array.isArray(rawBody.previewBetaDeviceIds)) {
            return { error: 'invalid_preview_beta_devices', message: '预览设备列表格式无效', status: 400 };
        }
        const rawList = rawBody.previewBetaDeviceIds || [];
        if (rawList.length > 50 || rawList.some(id => typeof id !== 'string' || !PREVIEW_BETA_DEVICE_ID_RE.test(id.trim()))) {
            return { error: 'invalid_preview_beta_devices', message: '选择中包含无效的内测设备 ID', status: 400 };
        }
        previewBetaIds = [...new Set(rawList.map(id => id.trim()))];
        if (previewBetaIds.length > 0) {
            const slots = previewBetaIds.map(() => '?').join(',');
            const row = await env.DB.prepare(
                `SELECT COUNT(*) AS count FROM beta_devices WHERE id IN (${slots}) AND status='active' AND (expires_at=0 OR expires_at>?)`,
            ).bind(...previewBetaIds, now).first();
            if (Number(row?.count || 0) !== previewBetaIds.length) {
                return { error: 'invalid_preview_beta_devices', message: '所选设备中包含已过期或已撤销的内测设备，请重新加载设备列表', status: 400 };
            }
        }
    }

    if (hasPreviewFields && previewEnabled === 1) {
        if (existing?.status === 'ended') {
            return { error: 'promo_already_ended', message: '已结束的活动不可开启未发布预览', status: 409 };
        }
        if (previewInternalTesters !== 1 && previewBetaIds.length === 0) {
            return { error: 'preview_target_required', message: '开启未发布预览时，请至少勾选「内部测试账号」或指定一台私有内测设备', status: 400 };
        }
    }

    return {
        previewEnabled: existing?.status === 'ended' ? 0 : previewEnabled,
        previewInternalTesters,
        previewBetaIdsJson: JSON.stringify(previewBetaIds),
        previewBetaIds,
    };
}

/** POST /api/admin/pro/promos & PATCH /api/admin/pro/promos/:id — 创建或编辑限免活动（新建默认 draft 关闭） */
export async function saveAdminPromoCampaign(req, env, role, campaignId = null) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const body = await limitedJson(req, 8192);
    const now = Date.now();

    const name = cleanText(String(body.name || ''), 80);
    if (!name) return json({ error: 'name_required', message: '请输入活动名称' }, 400);
    const campaignScope = ['sound_pro', 'hifi_pro', 'full_pro'].includes(body.campaignScope) ? body.campaignScope : 'sound_pro';
    const subtitle = cleanText(String(body.subtitle || ''), 120);
    const description = cleanText(String(body.description || ''), 360);
    const maxClaims = Math.max(1, Math.min(100000, Math.floor(Number(body.maxClaims ?? 100))));
    const trialDays = Math.max(1, Math.min(365, Math.floor(Number(body.trialDays ?? 7))));
    const aiCallsPerClaim = Math.max(0, Math.min(100, Math.floor(Number(body.aiCallsPerClaim ?? 2))));
    const tokenBudget = Math.max(1000, Math.min(100_000_000, Math.floor(Number(body.tokenBudget ?? 100000))));
    const startsAt = Number.isFinite(Number(body.startsAt)) && Number(body.startsAt) > 0 ? Math.floor(Number(body.startsAt)) : 0;
    const endsAt = Number.isFinite(Number(body.endsAt)) && Number(body.endsAt) > 0 ? Math.floor(Number(body.endsAt)) : 0;
    if (startsAt > 0 && endsAt > 0 && endsAt <= startsAt) {
        return json({ error: 'invalid_time_range', message: '结束时间必须晚于开始时间' }, 400);
    }

    if (campaignId) {
        const existing = await env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(campaignId).first();
        if (!existing) return json({ error: 'promo_not_found' }, 404);
        if (maxClaims < Number(existing.claimed_count || 0)) {
            return json({ error: 'max_claims_below_claimed', message: `名额上限不能低于已领取人数 (${existing.claimed_count})` }, 400);
        }
        const prevTargetCheck = await validatePreviewTargets(env, body, existing, now);
        if (prevTargetCheck.error) {
            return json({ error: prevTargetCheck.error, message: prevTargetCheck.message }, prevTargetCheck.status || 400);
        }
        await env.DB.prepare(
            `UPDATE pro_promo_campaigns
             SET name=?, subtitle=?, description=?, campaign_scope=?, max_claims=?, trial_days=?, ai_calls_per_claim=?, token_budget=?,
                 starts_at=?, ends_at=?, preview_enabled=?, preview_internal_testers=?, preview_beta_device_ids_json=?, updated_at=?
             WHERE id=?`,
        ).bind(
            name, subtitle, description, campaignScope, maxClaims, trialDays, aiCallsPerClaim, tokenBudget,
            startsAt, endsAt,
            prevTargetCheck.previewEnabled,
            prevTargetCheck.previewInternalTesters,
            prevTargetCheck.previewBetaIdsJson,
            now, campaignId,
        ).run();
        await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run().catch(() => {});
        await appendAuditLog(env, {
            actorRole: role,
            action: 'pro_promo_updated',
            channel: 'sound_pro',
            releaseId: campaignId,
            detail: { maxClaims, trialDays, aiCallsPerClaim, tokenBudget, previewEnabled: prevTargetCheck.previewEnabled === 1 },
        }).catch(() => {});
        const updated = await env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(campaignId).first();
        return json({ ok: true, item: formatAdminPromoRow(updated) });
    }

    const prevTargetCheck = await validatePreviewTargets(env, body, null, now);
    if (prevTargetCheck.error) {
        return json({ error: prevTargetCheck.error, message: prevTargetCheck.message }, prevTargetCheck.status || 400);
    }
    const newId = cleanText(String(body.id || ''), 48).replace(/[^a-zA-Z0-9_-]/g, '') || `promo_${now.toString(36)}_${crypto.randomUUID().slice(0, 6)}`;
    await env.DB.prepare(
        `INSERT INTO pro_promo_campaigns(
            id, name, subtitle, description, campaign_scope, status, ai_enabled, claim_paused,
            max_claims, claimed_count, trial_days, ai_calls_per_claim,
            token_budget, tokens_used, requests_count, estimated_cost_usd,
            blocked_claim_attempts, starts_at, ends_at, announcement_id,
            preview_enabled, preview_internal_testers, preview_beta_device_ids_json, created_at, updated_at
         ) VALUES(?,?,?,?,?,'draft',1,0,?,0,?,?,?,0,0,0,0,?,?,'',?,?,?,?,?)`,
    ).bind(
        newId, name, subtitle, description, campaignScope, maxClaims, trialDays, aiCallsPerClaim, tokenBudget, startsAt, endsAt,
        prevTargetCheck.previewEnabled, prevTargetCheck.previewInternalTesters, prevTargetCheck.previewBetaIdsJson, now, now,
    ).run();
    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run().catch(() => {});
    await appendAuditLog(env, { actorRole: role, action: 'pro_promo_created', channel: 'sound_pro', releaseId: newId, detail: { maxClaims, trialDays, aiCallsPerClaim, tokenBudget } }).catch(() => {});
    const created = await env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(newId).first();
    return json({ ok: true, item: formatAdminPromoRow(created) }, 201);
}

/** POST /api/admin/pro/promos/:id/:action — 发布 / 暂停 / 恢复 / 结束 / 停领 / 急停 AI / 未发布真机预览开关 */
export async function mutateAdminPromoCampaign(env, campaignId, action, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const existing = await env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(campaignId).first();
    if (!existing) return json({ error: 'promo_not_found' }, 404);

    const now = Date.now();
    if (action === 'publish' || action === 'resume') {
        if (existing.status === 'ended') {
            return json({ error: 'promo_already_ended', message: '已结束的活动不可重新发布或恢复，请新建活动' }, 409);
        }
        await env.DB.prepare(
            "UPDATE pro_promo_campaigns SET status='active', claim_paused=0, ai_enabled=1, preview_enabled=0, updated_at=? WHERE id=?",
        ).bind(now, campaignId).run();
        // 同时确保持久开关按管理员意愿在发布时不自动开公网付费 AI，仅提示可独立开关 promo_ai_enabled
    } else if (action === 'pause') {
        await env.DB.prepare("UPDATE pro_promo_campaigns SET status='paused', updated_at=? WHERE id=?").bind(now, campaignId).run();
    } else if (action === 'end') {
        await env.DB.prepare("UPDATE pro_promo_campaigns SET status='ended', claim_paused=1, ai_enabled=0, preview_enabled=0, updated_at=? WHERE id=?").bind(now, campaignId).run();
    } else if (action === 'stop_claims') {
        await env.DB.prepare('UPDATE pro_promo_campaigns SET claim_paused=1, updated_at=? WHERE id=?').bind(now, campaignId).run();
    } else if (action === 'resume_claims') {
        await env.DB.prepare('UPDATE pro_promo_campaigns SET claim_paused=0, updated_at=? WHERE id=?').bind(now, campaignId).run();
    } else if (action === 'stop_ai') {
        await env.DB.prepare('UPDATE pro_promo_campaigns SET ai_enabled=0, updated_at=? WHERE id=?').bind(now, campaignId).run();
    } else if (action === 'resume_ai') {
        await env.DB.prepare('UPDATE pro_promo_campaigns SET ai_enabled=1, updated_at=? WHERE id=?').bind(now, campaignId).run();
    } else if (action === 'enable_preview') {
        if (existing.status === 'ended') {
            return json({ error: 'promo_already_ended', message: '已结束的活动不可开启未发布预览' }, 409);
        }
        if (existing.status === 'active') {
            return json({ error: 'promo_already_active', message: '活动已正式上线，所有用户与测试设备均可直接查看，无需未发布预览模式' }, 409);
        }
        const existingBetaIds = parsePreviewBetaDeviceIds(existing.preview_beta_device_ids_json);
        const nextInternalTesters = (existing.preview_internal_testers === 1 || existingBetaIds.length === 0) ? 1 : 0;
        await env.DB.prepare(
            'UPDATE pro_promo_campaigns SET preview_enabled=1, preview_internal_testers=?, updated_at=? WHERE id=?',
        ).bind(nextInternalTesters, now, campaignId).run();
    } else if (action === 'disable_preview') {
        await env.DB.prepare('UPDATE pro_promo_campaigns SET preview_enabled=0, updated_at=? WHERE id=?').bind(now, campaignId).run();
    } else {
        return json({ error: 'invalid_action' }, 400);
    }

    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run().catch(() => {});
    await appendAuditLog(env, { actorRole: role, action: `pro_promo_${action}`, channel: 'sound_pro', releaseId: campaignId }).catch(() => {});
    const updated = await env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(campaignId).first();
    return json({ ok: true, item: formatAdminPromoRow(updated) });
}

/** GET /api/admin/pro/promos/:id/claims — 分页查询脱敏活动领取记录与异常摘要 */
export async function listAdminPromoClaims(env, campaignId, url) {
    const campaign = await env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(campaignId).first();
    if (!campaign) return json({ error: 'promo_not_found' }, 404);

    const q = (url?.searchParams?.get('q') || '').trim().slice(0, 48);
    const page = Math.max(1, Math.floor(Number(url?.searchParams?.get('page') || 1)));
    const pageSize = Math.max(5, Math.min(100, Math.floor(Number(url?.searchParams?.get('pageSize') || 20))));
    const offset = (page - 1) * pageSize;

    const clauses = ['campaign_id = ?'];
    const params = [campaignId];
    if (q) {
        clauses.push('(account_id LIKE ? OR device_label LIKE ? OR status LIKE ?)');
        params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    const where = `WHERE ${clauses.join(' AND ')}`;
    const [countRow, rows, summary] = await Promise.all([
        env.DB.prepare(`SELECT COUNT(*) AS total FROM pro_promo_claims ${where}`).bind(...params).first(),
        env.DB.prepare(
            `SELECT id, campaign_id, account_id, device_label, app_version_name, pro_expires_at,
                    ai_calls_granted, ai_calls_used, ai_tokens_used, status, preserved_existing_pro, created_at
             FROM pro_promo_claims ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
        ).bind(...params, pageSize, offset).all(),
        env.DB.prepare(
            `SELECT SUM(CASE WHEN ai_calls_used > 0 THEN 1 ELSE 0 END) AS actual_users,
                    COALESCE(SUM(ai_calls_granted), 0) AS calls_granted,
                    COALESCE(SUM(ai_calls_used), 0) AS calls_used,
                    SUM(CASE WHEN status = 'revoked' THEN 1 ELSE 0 END) AS revoked_cnt
             FROM pro_promo_claims WHERE campaign_id=?`,
        ).bind(campaignId).first(),
    ]);

    return json({
        ok: true,
        campaign: formatAdminPromoRow(campaign, {
            actualUsersCount: summary?.actual_users,
            totalCallsGranted: summary?.calls_granted,
            totalCallsUsed: summary?.calls_used,
            revokedCount: summary?.revoked_cnt,
        }),
        items: rows?.results || [],
        total: Number(countRow?.total || 0),
        page,
        pageSize,
    });
}

/** POST /api/admin/pro/promo-claims/:id/revoke — 管理员撤销单条活动体验资格（绝不伤及原有付费/测试权益） */
export async function revokeAdminPromoClaim(env, claimId, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const claim = await env.DB.prepare('SELECT * FROM pro_promo_claims WHERE id=?').bind(claimId).first();
    if (!claim) return json({ error: 'claim_not_found' }, 404);
    const now = Date.now();
    await env.DB.batch([
        env.DB.prepare("UPDATE pro_promo_claims SET status='revoked', updated_at=? WHERE id=?").bind(now, claimId),
        env.DB.prepare(
            'UPDATE pro_accounts SET promo_expires_at=0, promo_ai_calls_remaining=0, updated_at=? WHERE id=?',
        ).bind(now, claim.account_id),
    ]);
    await env.DB.prepare("DELETE FROM pro_stats_cache WHERE key='pro_overview'").run().catch(() => {});
    await appendAuditLog(env, { actorRole: role, action: 'pro_promo_claim_revoked', channel: 'sound_pro', releaseId: claimId, detail: { accountId: claim.account_id } }).catch(() => {});
    return json({ ok: true, id: claimId, status: 'revoked' });
}

/** POST /api/admin/pro/promos/:id/announcement-draft — 为已创建/发布的限免活动生成富文本公告草稿（绝不自动群发） */
export async function createPromoAnnouncementDraft(req, env, campaignId, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const campaign = await env.DB.prepare('SELECT * FROM pro_promo_campaigns WHERE id=?').bind(campaignId).first();
    if (!campaign) return json({ error: 'promo_not_found' }, 404);

    let body = {};
    try {
        const raw = await req.text();
        if (raw.trim()) body = JSON.parse(raw);
    } catch { /* optional */ }

    const trialDays = Math.max(1, Number(campaign.trial_days || 7));
    const aiCalls = Math.max(0, Number(campaign.ai_calls_per_claim || 2));
    const maxClaims = Math.max(1, Number(campaign.max_claims || 100));
    const endDateText = campaign.ends_at > 0
        ? new Date(campaign.ends_at).toLocaleDateString('zh-CN')
        : '名额领完或活动结束为止';

    const payload = {
        title: `${campaign.name}`,
        summary: `限量 ${maxClaims} 名免费领取：解锁 ${trialDays} 天官方鲜明声境与 ${aiCalls} 次真实 AI 调音`,
        kind: 'feature',
        scope: ['all', 'stable', 'private_beta', 'specific_beta_devices', 'version_range'].includes(body.scope) ? body.scope : 'all',
        frequencyCap: 'once_per_device',
        priority: 300,
        startsAtEpochMs: Number(campaign.starts_at || 0),
        endsAtEpochMs: Number(campaign.ends_at || 0),
        richContent: {
            schemaVersion: 1,
            blocks: [
                { type: 'heading', level: 1, runs: [{ text: campaign.name, bold: true }] },
                {
                    type: 'callout',
                    tone: 'accent',
                    runs: [{ text: `限量 ${maxClaims} 名免费体验：解锁 ${trialDays} 天官方 Pro 声境，并赠送 ${aiCalls} 次云端 AI 调音。` }],
                },
                {
                    type: 'list',
                    ordered: false,
                    items: [
                        [{ text: `高级声境：立即开启 ${trialDays} 天官方「自然 / 鲜明」声境完整体验` }],
                        [{ text: `AI 调音师：获赠 ${aiCalls} 次真实 AI 调音（不每日刷新，用完即止）` }],
                        [{ text: `永久保留：体验期满或活动结束后，你保存的个人音效配方永久免费可用` }],
                        [{ text: `活动有效期：${endDateText}，每个身份限领一次` }],
                    ],
                },
            ],
        },
        primaryButton: { label: '前往限免活动', action: 'open_route', target: 'effects_promo' },
        secondaryButton: { label: '稍后再说', action: 'close', target: '' },
        publishNow: false, // 严格只保存草稿，由管理员确认并手动选择发布范围后发送！
    };

    const res = await createAnnouncementDraftItem(env, payload, role);
    if (!res.ok) {
        return json({ error: res.error || 'draft_create_failed' }, res.status || 400);
    }
    await env.DB.prepare('UPDATE pro_promo_campaigns SET announcement_id=?, updated_at=? WHERE id=?')
        .bind(res.item.id, Date.now(), campaign.id).run();
    return json({ ok: true, item: res.item, campaignId: campaign.id }, 201);
}
