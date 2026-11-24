import { derToP1363, base64ToBytes } from '../../shared/updateProtocol.mjs';
import { json, hash, equal, random, rate, ipKey } from './security.mjs';

// feedback-server/src/proCards.mjs
// 听屿音效 Pro 第四阶段：密码学随机卡密、Pro 权益账户、设备绑定/解绑/换机恢复（与 private_beta 完全隔离）。

const CARD_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const MAX_CLOCK_SKEW_MS = 10 * 60_000;
export const PRO_CARD_TYPES = new Set([
    'trial',
    'monthly',
    'yearly',
    'lifetime',
    'ai_topup',
    'internal_test',
    'hifi_lifetime',
    'hifi_trial',
    'full_lifetime',
    'full_yearly',
    'full_trial',
]);
export const PRO_ENTITLEMENT_SCOPES = new Set(['sound_pro', 'hifi_pro', 'full_pro']);

export function resolveCardEntitlementScope(cardType, explicitScope = '') {
    if (PRO_ENTITLEMENT_SCOPES.has(explicitScope)) return explicitScope;
    if (cardType === 'hifi_lifetime' || cardType === 'hifi_trial') return 'hifi_pro';
    if (cardType === 'full_lifetime' || cardType === 'full_yearly' || cardType === 'full_trial' || cardType === 'internal_test') return 'full_pro';
    return 'sound_pro';
}

function cleanText(val, maxLen = 64) {
    if (typeof val !== 'string') return '';
    return val.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, maxLen);
}

export function normalizeCardCode(raw) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function generateRandomCode(prefix, groups = 4, groupLen = 4) {
    const total = groups * groupLen;
    const bytes = crypto.getRandomValues(new Uint8Array(total));
    const parts = [];
    for (let g = 0; g < groups; g++) {
        let seg = '';
        for (let i = 0; i < groupLen; i++) {
            seg += CARD_ALPHABET[bytes[g * groupLen + i] % CARD_ALPHABET.length];
        }
        parts.push(seg);
    }
    return `${prefix}-${parts.join('-')}`;
}

export async function hashProSecret(env, domain, rawValue) {
    const pepper = String(env.PRO_CARD_PEPPER || env.FEEDBACK_ADMIN_TOKEN || 'ty-pro-pepper').slice(0, 32);
    return hash(`ty-pro-${domain}-v1:${pepper}:${rawValue}`);
}

async function verifyDevicePopSignature(spkiBase64, signatureBase64, payloadString) {
    try {
        const spkiBytes = base64ToBytes(spkiBase64);
        const key = await crypto.subtle.importKey(
            'spki',
            spkiBytes,
            { name: 'ECDSA', namedCurve: 'P-256' },
            false,
            ['verify'],
        );
        const derBytes = base64ToBytes(signatureBase64);
        const p1363 = derToP1363(derBytes);
        const data = new TextEncoder().encode(payloadString);
        return await crypto.subtle.verify(
            { name: 'ECDSA', hash: 'SHA-256' },
            key,
            p1363,
            data,
        );
    } catch {
        return false;
    }
}

/**
 * 校验 Pro 绑定设备的 ECDSA-P256 PoP 签名与防重放，返回可信服务端设备与账户记录。
 * 绝不信任客户端传入的 isPro / tier / 账户字段。
 */
export async function authenticateProDevice(req, env, path, rawBodyText) {
    let body;
    try {
        body = rawBodyText ? JSON.parse(rawBodyText) : {};
    } catch {
        return { ok: false, status: 400, error: 'invalid_json' };
    }
    const installId = String(body.installId || '').trim();
    const deviceToken = String(req.headers.get('X-Pro-Token') || body.deviceToken || '').trim();
    const timestamp = Number(req.headers.get('X-Pro-Timestamp') || body.timestamp || 0);
    const nonce = String(req.headers.get('X-Pro-Nonce') || body.nonce || '').trim();
    const signature = String(req.headers.get('X-Pro-Signature') || body.signature || '').trim();

    if (!/^[0-9a-f-]{36}$/i.test(installId) || deviceToken.length < 32 || !/^[a-zA-Z0-9_-]{12,96}$/.test(nonce) || signature.length < 64) {
        return { ok: false, status: 401, error: 'pro_credentials_missing' };
    }
    const now = Date.now();
    if (!Number.isFinite(timestamp) || Math.abs(now - timestamp) > MAX_CLOCK_SKEW_MS) {
        return { ok: false, status: 401, error: 'pro_timestamp_skew' };
    }

    const installHash = await hashProSecret(env, 'install', installId.toLowerCase());
    const device = await env.DB.prepare('SELECT * FROM pro_devices WHERE install_id_hash=?').bind(installHash).first();
    if (!device) {
        return { ok: false, status: 403, error: 'pro_device_not_bound' };
    }
    if (device.status !== 'active') {
        return { ok: false, status: 403, error: `pro_device_${device.status}` };
    }
    if (!(await equal(await hash(deviceToken), device.token_hash))) {
        return { ok: false, status: 403, error: 'pro_token_invalid' };
    }

    const bodySha256 = await hash(rawBodyText || '');
    const canonical = `${req.method.toUpperCase()}|${path}|${installId}|${timestamp}|${nonce}|${bodySha256}`;
    if (!(await verifyDevicePopSignature(device.public_key_spki, signature, canonical))) {
        return { ok: false, status: 403, error: 'pro_pop_signature_invalid' };
    }

    const replayKey = await hash(`pro-pop:${device.id}:${nonce}`);
    const seen = await env.DB.prepare('SELECT hash FROM challenges WHERE hash=? AND expires_at>?').bind(replayKey, now).first();
    if (seen) {
        return { ok: false, status: 409, error: 'pro_nonce_replayed' };
    }
    await env.DB.prepare('INSERT OR REPLACE INTO challenges(hash, expires_at) VALUES(?, ?)').bind(replayKey, now + 15 * 60_000).run();

    const account = await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(device.account_id).first();
    if (!account || account.status !== 'active') {
        return { ok: false, status: 403, error: 'pro_account_inactive' };
    }

    await env.DB.prepare('UPDATE pro_devices SET last_verified_at=? WHERE id=?').bind(now, device.id).run();
    return { ok: true, device, account, body, now };
}

export function formatProEntitlementSnapshot(account, now = Date.now()) {
    const paidIsLifetime = account.pro_expires_at === 0 && account.tier === 'pro';
    const paidProActive = account.status === 'active'
        && account.tier === 'pro'
        && (paidIsLifetime || account.pro_expires_at > now);
    const promoExpiresAt = Number(account.promo_expires_at || 0);
    const promoActive = account.status === 'active' && promoExpiresAt > now;
    const isProActive = paidProActive || promoActive;
    const paidAiCalls = Math.max(0, Number(account.ai_calls_remaining || 0));
    const promoAiCalls = promoActive ? Math.max(0, Number(account.promo_ai_calls_remaining || 0)) : 0;
    const effectiveExpiresAt = paidIsLifetime
        ? 0
        : Math.max(paidProActive ? Number(account.pro_expires_at || 0) : 0, promoActive ? promoExpiresAt : 0);
    const entitlementSource = account.is_internal_tester === 1
        ? 'internal_test'
        : paidProActive
            ? 'paid_pro'
            : promoActive
                ? 'promo_trial'
                : 'free';
    const rawHifiActive = Number(account.hifi_pro_active || 0) === 1;
    const hifiExpiresAt = Number(account.hifi_expires_at || 0);
    const hifiIsLifetime = rawHifiActive && hifiExpiresAt === 0;
    const hifiProActive = account.status === 'active'
        && (account.is_internal_tester === 1 || (rawHifiActive && (hifiIsLifetime || hifiExpiresAt > now)));
    const hifiSource = account.is_internal_tester === 1
        ? 'internal_test'
        : hifiProActive
            ? (account.hifi_source && account.hifi_source !== 'free' ? account.hifi_source : 'hifi_card')
            : 'free';
    const entitlementScope = isProActive && hifiProActive
        ? 'full_pro'
        : hifiProActive
            ? 'hifi_pro'
            : isProActive
                ? 'sound_pro'
                : 'free';
    return {
        accountId: account.id,
        tier: isProActive ? 'pro' : 'free',
        isPro: isProActive,
        isLifetime: paidIsLifetime,
        proExpiresAt: effectiveExpiresAt,
        aiCallsRemaining: paidAiCalls + promoAiCalls,
        paidAiCallsRemaining: paidAiCalls,
        promoAiCallsRemaining: promoAiCalls,
        promoCampaignId: account.promo_campaign_id || '',
        promoExpiresAt,
        entitlementSource,
        aiTokensRemaining: Math.max(0, Number(account.ai_tokens_remaining || 0)),
        maxDevices: Number(account.max_devices || 2),
        isInternalTester: account.is_internal_tester === 1,
        workshopAccess: paidProActive, // 第五阶段声境创意工坊预留权益位仅归属正式 Pro
        hifiProActive,
        hifiIsLifetime: hifiProActive && hifiExpiresAt === 0,
        hifiExpiresAt: hifiProActive ? hifiExpiresAt : 0,
        hifiSource,
        entitlementScope,
        hifiPro: {
            active: hifiProActive,
            isLifetime: hifiProActive && hifiExpiresAt === 0,
            expiresAt: hifiProActive ? hifiExpiresAt : 0,
            source: hifiSource,
        },
    };
}

/**
 * POST /api/pro/redeem — 兑换卡密（支持首次激活、已有设备续期、AI 额度补充；防并发重复兑换）
 */
export async function redeemProCard(req, env) {
    const ip = await ipKey(req, env);
    if (!(await rate(env, `prored:${ip}:${Math.floor(Date.now() / 900_000)}`, 15, 1800_000))) {
        return json({ ok: false, code: 'rate_limit', message: '操作过于频繁，请稍后再试' }, 429);
    }

    let rawText = '';
    let body;
    try {
        rawText = await req.text();
        if (rawText.length > 8192) return json({ ok: false, code: 'body_too_large', message: '请求体积过大' }, 413);
        body = JSON.parse(rawText);
    } catch {
        return json({ ok: false, code: 'invalid_json', message: '请求格式错误' }, 400);
    }

    const codeNorm = normalizeCardCode(body.code);
    const installId = String(body.installId || '').trim();
    const publicKeySpki = String(body.publicKeySpki || '').trim();
    if (codeNorm.length < 12 || codeNorm.length > 32) {
        return json({ ok: false, code: 'card_invalid', message: '请输入有效的 Pro 卡密' }, 400);
    }
    if (!/^[0-9a-f-]{36}$/i.test(installId) || publicKeySpki.length < 64) {
        return json({ ok: false, code: 'device_credentials_missing', message: '缺少设备安全签名公钥' }, 400);
    }

    const now = Date.now();
    const codeHash = await hashProSecret(env, 'card', codeNorm);
    const installHash = await hashProSecret(env, 'install', installId.toLowerCase());

    // 先检查是否已有绑定账户（续期或补充额度）
    const existingDevice = await env.DB.prepare('SELECT * FROM pro_devices WHERE install_id_hash=?').bind(installHash).first();
    let targetAccountId = existingDevice?.status === 'active' ? existingDevice.account_id : '';
    let createdRecoveryCode = '';

    // 原子抢占卡密，防止并发双花兑换
    const card = await env.DB.prepare(
        `UPDATE pro_cards
         SET status = 'redeemed',
             redeemed_at = ?
         WHERE code_hash = ? AND status = 'active' AND (expires_at = 0 OR expires_at > ?)
         RETURNING *`,
    ).bind(now, codeHash, now).first();

    if (!card) {
        return json({ ok: false, code: 'card_unavailable', message: '卡密无效、已使用、已停用或已过期' }, 400);
    }

    let account;
    let issuedDeviceToken = '';

    if (targetAccountId) {
        account = await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=? AND status=?').bind(targetAccountId, 'active').first();
        if (!account) {
            // 回滚卡密状态
            await env.DB.prepare("UPDATE pro_cards SET status='active', redeemed_at=0 WHERE id=?").bind(card.id).run();
            return json({ ok: false, code: 'account_suspended', message: '当前 Pro 账户已被停用，无法续期' }, 403);
        }
    } else {
        if (card.card_type === 'ai_topup') {
            await env.DB.prepare("UPDATE pro_cards SET status='active', redeemed_at=0 WHERE id=?").bind(card.id).run();
            return json({ ok: false, code: 'topup_requires_pro_account', message: 'AI 额度补充卡需在已激活 Pro 的设备上兑换，或先兑换权益卡。' }, 400);
        }
        targetAccountId = `pro_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        createdRecoveryCode = generateRandomCode('TYR', 3, 4);
        const recoveryHash = await hashProSecret(env, 'recovery', normalizeCardCode(createdRecoveryCode));
        await env.DB.prepare(
            `INSERT INTO pro_accounts(id, recovery_code_hash, tier, pro_expires_at, ai_calls_remaining, ai_tokens_remaining, max_devices, is_internal_tester, status, note, created_at, updated_at)
             VALUES(?, ?, 'free', 0, 0, 0, ?, 0, 'active', '', ?, ?)`,
        ).bind(targetAccountId, recoveryHash, card.max_devices || 2, now, now).run();
        account = await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(targetAccountId).first();
    }

    // 计算新有效期与额度（严格区分 sound_pro / hifi_pro / full_pro，绝不互相覆盖或降级）
    const cardScope = resolveCardEntitlementScope(card.card_type, card.entitlement_scope);
    let nextTier = account.tier;
    let nextExpiresAt = Number(account.pro_expires_at || 0);
    let nextInternalTester = account.is_internal_tester === 1 ? 1 : 0;
    let nextHifiActive = Number(account.hifi_pro_active || 0) === 1 ? 1 : 0;
    let nextHifiExpiresAt = Number(account.hifi_expires_at || 0);
    let nextHifiSource = account.hifi_source || 'free';

    const touchesSoundPro = cardScope === 'sound_pro' || cardScope === 'full_pro';
    const touchesHifiPro = cardScope === 'hifi_pro' || cardScope === 'full_pro';

    if (touchesSoundPro) {
        if (card.card_type === 'lifetime' || card.card_type === 'full_lifetime' || card.card_type === 'internal_test') {
            nextTier = 'pro';
            nextExpiresAt = 0;
            if (card.card_type === 'internal_test') nextInternalTester = 1;
        } else if (card.card_type !== 'ai_topup') {
            nextTier = 'pro';
            if (nextExpiresAt !== 0 || account.tier !== 'pro') {
                const baseTime = Math.max(now, nextExpiresAt > 0 ? nextExpiresAt : now);
                nextExpiresAt = baseTime + Number(card.duration_days || 30) * 86400_000;
            }
        }
    }

    if (touchesHifiPro) {
        nextHifiActive = 1;
        const isLifetimeHifiCard =
            card.card_type === 'hifi_lifetime' ||
            card.card_type === 'full_lifetime' ||
            card.card_type === 'internal_test' ||
            Number(card.duration_days || 0) === 0;
        const alreadyLifetimeHifi = Number(account.hifi_pro_active || 0) === 1 && Number(account.hifi_expires_at || 0) === 0;
        if (isLifetimeHifiCard || alreadyLifetimeHifi) {
            nextHifiExpiresAt = 0;
        } else {
            const baseTime = Math.max(now, nextHifiExpiresAt > 0 ? nextHifiExpiresAt : now);
            nextHifiExpiresAt = baseTime + Number(card.duration_days || 30) * 86400_000;
        }
        nextHifiSource = card.card_type === 'internal_test'
            ? 'internal_test'
            : cardScope === 'full_pro'
                ? 'full_pro'
                : 'hifi_card';
    }

    // Hi-Fi Pro 独立卡密不包含任何云端 AI 调音额度
    const effectiveAiCallsGrant = cardScope === 'hifi_pro' ? 0 : Number(card.ai_calls_grant || 0);
    const effectiveAiTokensGrant = cardScope === 'hifi_pro' ? 0 : Number(card.ai_tokens_grant || 0);
    const nextMaxDevices = Math.max(Number(account.max_devices || 2), Number(card.max_devices || 2));

    await env.DB.prepare(
        `UPDATE pro_accounts
         SET tier = ?,
             pro_expires_at = ?,
             ai_calls_remaining = ai_calls_remaining + ?,
             ai_tokens_remaining = ai_tokens_remaining + ?,
             max_devices = ?,
             is_internal_tester = ?,
             hifi_pro_active = ?,
             hifi_expires_at = ?,
             hifi_source = ?,
             updated_at = ?
         WHERE id = ?`,
    ).bind(
        nextTier,
        nextExpiresAt,
        effectiveAiCallsGrant,
        effectiveAiTokensGrant,
        nextMaxDevices,
        nextInternalTester,
        nextHifiActive,
        nextHifiExpiresAt,
        nextHifiSource,
        now,
        targetAccountId,
    ).run();

    await env.DB.prepare('UPDATE pro_cards SET redeemed_account_id=? WHERE id=?').bind(targetAccountId, card.id).run();

    // 若当前设备尚未绑定（或已解绑），签发新设备凭证并绑定
    if (!existingDevice || existingDevice.status !== 'active') {
        issuedDeviceToken = random();
        const deviceId = existingDevice?.id || `pdev_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
        const deviceLabel = cleanText(body.deviceModel || 'Android', 48);
        await env.DB.prepare(
            `INSERT OR REPLACE INTO pro_devices(id, account_id, install_id_hash, token_hash, public_key_spki, device_label, app_version_name, app_version_code, status, bound_at, last_verified_at)
             VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        ).bind(
            deviceId,
            targetAccountId,
            installHash,
            await hash(issuedDeviceToken),
            publicKeySpki,
            deviceLabel,
            cleanText(body.appVersionName || '', 32),
            Number.isInteger(body.appVersionCode) ? body.appVersionCode : 0,
            now,
            now,
        ).run();
    }

    const updatedAccount = await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(targetAccountId).first();
    return json({
        ok: true,
        entitlement: formatProEntitlementSnapshot(updatedAccount, now),
        deviceToken: issuedDeviceToken || undefined,
        recoveryCode: createdRecoveryCode || undefined, // 仅首次激活返回一次，用于换机/重装恢复
        cardType: card.card_type,
        entitlementScope: cardScope,
    });
}

/**
 * POST /api/pro/recover — 使用账户恢复码在重装/换机后恢复 Pro 权益并校验设备数上限
 */
export async function recoverProAccount(req, env) {
    const ip = await ipKey(req, env);
    if (!(await rate(env, `prorec:${ip}:${Math.floor(Date.now() / 900_000)}`, 10, 1800_000))) {
        return json({ ok: false, code: 'rate_limit', message: '恢复尝试过于频繁，请稍后再试' }, 429);
    }

    let body;
    try {
        const rawText = await req.text();
        if (rawText.length > 8192) return json({ ok: false, code: 'body_too_large', message: '请求体积过大' }, 413);
        body = JSON.parse(rawText);
    } catch {
        return json({ ok: false, code: 'invalid_json', message: '请求格式错误' }, 400);
    }

    const recoveryNorm = normalizeCardCode(body.recoveryCode);
    const installId = String(body.installId || '').trim();
    const publicKeySpki = String(body.publicKeySpki || '').trim();
    if (recoveryNorm.length < 10 || !/^[0-9a-f-]{36}$/i.test(installId) || publicKeySpki.length < 64) {
        return json({ ok: false, code: 'invalid_recovery_input', message: '请输入有效的恢复码与设备签名' }, 400);
    }

    const recoveryHash = await hashProSecret(env, 'recovery', recoveryNorm);
    const account = await env.DB.prepare('SELECT * FROM pro_accounts WHERE recovery_code_hash=? AND status=?').bind(recoveryHash, 'active').first();
    if (!account) {
        return json({ ok: false, code: 'recovery_not_found', message: '恢复码无效或账户已停用' }, 404);
    }

    const now = Date.now();
    const installHash = await hashProSecret(env, 'install', installId.toLowerCase());
    const activeDevices = await env.DB.prepare("SELECT * FROM pro_devices WHERE account_id=? AND status='active'").bind(account.id).all();
    const rows = activeDevices?.results || [];
    const alreadyBound = rows.find(d => d.install_id_hash === installHash);

    if (!alreadyBound && rows.length >= Number(account.max_devices || 2)) {
        return json({
            ok: false,
            code: 'device_limit_reached',
            message: `该 Pro 账户已绑定 ${rows.length} 台设备（上限 ${account.max_devices} 台），请先在旧设备解绑或联系管理员解绑。`,
        }, 409);
    }

    const deviceToken = random();
    const deviceId = alreadyBound?.id || `pdev_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    await env.DB.prepare(
        `INSERT OR REPLACE INTO pro_devices(id, account_id, install_id_hash, token_hash, public_key_spki, device_label, app_version_name, app_version_code, status, bound_at, last_verified_at)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    ).bind(
        deviceId,
        account.id,
        installHash,
        await hash(deviceToken),
        publicKeySpki,
        cleanText(body.deviceModel || 'Android', 48),
        cleanText(body.appVersionName || '', 32),
        Number.isInteger(body.appVersionCode) ? body.appVersionCode : 0,
        now,
        now,
    ).run();

    return json({
        ok: true,
        entitlement: formatProEntitlementSnapshot(account, now),
        deviceToken,
    });
}

/** POST /api/pro/status — 走 PoP 鉴权实时刷新 Pro 权益与剩余 AI 额度 */
export async function getProStatus(req, env) {
    const rawText = await req.text();
    const auth = await authenticateProDevice(req, env, '/api/pro/status', rawText);
    if (!auth.ok) {
        return json({ ok: false, code: auth.error, message: '设备尚未激活或授权已失效' }, auth.status);
    }
    return json({
        ok: true,
        entitlement: formatProEntitlementSnapshot(auth.account, auth.now),
    });
}

/** POST /api/pro/unbind — 当前设备主动解绑，释放设备配额以便换机 */
export async function unbindProDevice(req, env) {
    const rawText = await req.text();
    const auth = await authenticateProDevice(req, env, '/api/pro/unbind', rawText);
    if (!auth.ok) {
        return json({ ok: false, code: auth.error, message: '当前设备未授权或已解绑' }, auth.status);
    }
    await env.DB.prepare("UPDATE pro_devices SET status='unbound', last_verified_at=? WHERE id=?").bind(auth.now, auth.device.id).run();
    return json({ ok: true, unbound: true });
}

/** POST /api/pro/reset-recovery — 已授权设备重置换机恢复码（旧恢复码立即失效，仅返回一次新明文） */
export async function resetProRecoveryCode(req, env) {
    const rawText = await req.text();
    const auth = await authenticateProDevice(req, env, '/api/pro/reset-recovery', rawText);
    if (!auth.ok) {
        return json({ ok: false, code: auth.error, message: '当前设备未授权或授权已失效' }, auth.status);
    }
    const newRecoveryCode = generateRandomCode('TYR', 4, 4);
    const recoveryCodeHash = await hashProSecret(env, 'recovery', newRecoveryCode);
    await env.DB.prepare(
        'UPDATE pro_accounts SET recovery_code_hash = ?, updated_at = ? WHERE id = ?',
    ).bind(recoveryCodeHash, auth.now, auth.account.id).run();
    return json({ ok: true, recoveryCode: newRecoveryCode });
}
