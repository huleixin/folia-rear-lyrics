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
    'hifi_trial',
    'hifi_monthly',
    'hifi_yearly',
    'hifi_lifetime',
    'full_trial',
    'full_monthly',
    'full_yearly',
    'full_lifetime',
    'rear_quality_lifetime',
]);
export const PRO_ENTITLEMENT_SCOPES = new Set(['sound_pro', 'hifi_pro', 'full_pro']);

export function resolveCardEntitlementScope(cardType, explicitScope = '') {
    if (cardType === 'rear_quality_lifetime') return 'rear_quality';
    if (PRO_ENTITLEMENT_SCOPES.has(explicitScope)) return explicitScope;
    if (cardType === 'hifi_lifetime' || cardType === 'hifi_trial' || cardType === 'hifi_monthly' || cardType === 'hifi_yearly') return 'hifi_pro';
    if (cardType === 'full_lifetime' || cardType === 'full_yearly' || cardType === 'full_monthly' || cardType === 'full_trial' || cardType === 'internal_test') return 'full_pro';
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

const AI_MIRROR_RETRY_PATHS = new Set(['/api/ai/tuner', '/api/ai/palette', '/api/ai/tuner/status']);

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
    const isAiMirrorPath = AI_MIRROR_RETRY_PATHS.has(path);
    const mirrorKey = isAiMirrorPath ? await hash(`pro-pop-mirror:${device.id}:${nonce}:${bodySha256}`) : null;
    const [seen, mirrorSeen, account] = await Promise.all([
        env.DB.prepare('SELECT hash FROM challenges WHERE hash=? AND expires_at>?').bind(replayKey, now).first(),
        mirrorKey ? env.DB.prepare('SELECT hash FROM challenges WHERE hash=? AND expires_at>?').bind(mirrorKey, now).first() : Promise.resolve(null),
        env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(device.account_id).first(),
    ]);
    if (seen) {
        // 兼容旧版客户端多节点故障转移时沿用同一 nonce 与同一请求体的短窗口幂等回查
        if (mirrorKey && mirrorSeen) {
            if (!account || account.status !== 'active') {
                return { ok: false, status: 403, error: 'pro_account_inactive' };
            }
            return { ok: true, device, account, body, now, isMirrorNonceFallback: true };
        }
        return { ok: false, status: 409, error: 'pro_nonce_replayed' };
    }

    if (!account || account.status !== 'active') {
        return { ok: false, status: 403, error: 'pro_account_inactive' };
    }

    const authStatements = [
        env.DB.prepare('DELETE FROM challenges WHERE hash=? AND expires_at<=?').bind(replayKey, now),
        env.DB.prepare('INSERT OR IGNORE INTO challenges(hash, expires_at) VALUES(?, ?) RETURNING hash').bind(replayKey, now + 15 * 60_000),
    ];
    if (mirrorKey) {
        authStatements.push(
            env.DB.prepare('INSERT OR REPLACE INTO challenges(hash, expires_at) VALUES(?, ?)').bind(mirrorKey, now + 25_000),
        );
    }
    if (now - Number(device.last_verified_at || 0) > 60_000) {
        authStatements.push(
            env.DB.prepare('UPDATE pro_devices SET last_verified_at=? WHERE id=?').bind(now, device.id),
        );
    }
    const authBatch = await env.DB.batch(authStatements);
    if (!authBatch?.[1]?.results?.length) {
        return { ok: false, status: 409, error: 'pro_nonce_replayed' };
    }

    return { ok: true, device, account, body, now, isMirrorNonceFallback: false };
}

// Receipt-based grant, attached to the account and written once. Leave the cutoff unset
// on deployments that have yet to launch the feature.
async function inheritRearQuality(env, account, now) {
    if (!account || account.status !== 'active' || hasPermanentRearQuality(account)) return account;
    const setting = env.REAR_QUALITY_LEGACY_CUTOFF_MS ??
        (await env.DB.prepare("SELECT value FROM ai_tuner_config WHERE key='rear_quality_launched_at'").first())?.value;
    const cutoff = Number(setting);
    if (!Number.isSafeInteger(cutoff) || cutoff <= 0 || cutoff > now) return account;
    const receipt = await env.DB.prepare(`SELECT id FROM pro_cards
        WHERE redeemed_account_id=? AND status='redeemed' AND redeemed_at>0 AND redeemed_at<?
        AND card_type IN ('monthly','yearly','lifetime','full_monthly','full_yearly','full_lifetime')
        AND entitlement_scope IN ('sound_pro','full_pro') ORDER BY redeemed_at,id LIMIT 1`).bind(account.id, cutoff).first();
    if (!receipt) return account;
    await env.DB.prepare(`UPDATE pro_accounts SET rear_quality_source='legacy_sound_pro',
        rear_quality_granted_at=?, rear_quality_evidence_id=?, rear_quality_expires_at=0
        WHERE id=? AND status='active' AND (rear_quality_source='' OR rear_quality_expires_at>0)`).bind(now, receipt.id, account.id).run();
    return env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(account.id).first();
}

const hasPermanentRearQuality = account => Boolean(account?.rear_quality_source) && !Number(account.rear_quality_expires_at || 0);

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
        rearQualitySource: account.status === 'active' ? account.rear_quality_source || '' : '',
        rearQualityExpiresAt: Number(account.rear_quality_expires_at || 0),
        hifiPro: {
            active: hifiProActive,
            isLifetime: hifiProActive && hifiExpiresAt === 0,
            expiresAt: hifiProActive ? hifiExpiresAt : 0,
            source: hifiSource,
        },
    };
}

/** Make card consumption, account changes and initial device binding a single transaction. */
async function applyCardRedemption(env, { card, accountId, device, installHash, publicKeySpki, body, now, secrets }) {
    const db = env.DB;
    const existing = device?.status === 'active';
    const proofOfClaim = 'EXISTS (SELECT 1 FROM pro_cards WHERE id=? AND redeemed_account_id=?)';
    const claim = `pending_${crypto.randomUUID()}`;
    const hasBoundAccount = existing
        ? "EXISTS (SELECT 1 FROM pro_devices d JOIN pro_accounts a ON a.id=d.account_id WHERE d.install_id_hash=? AND d.public_key_spki=? AND d.status='active' AND a.status='active' AND a.id=?)"
        : "NOT EXISTS (SELECT 1 FROM pro_devices WHERE install_id_hash=? AND status='active')";
    const deviceCondition = existing ? [installHash, publicKeySpki, accountId] : [installHash];
    const rearOnly = card.card_type === 'rear_quality_lifetime';
    const noExistingRearGrant = rearOnly && existing
        ? "AND EXISTS (SELECT 1 FROM pro_accounts WHERE id=? AND (rear_quality_source='' OR rear_quality_expires_at>0))" : '';
    const statements = [db.prepare(`UPDATE pro_cards SET status='redeemed', redeemed_at=?, redeemed_account_id=?
        WHERE id=? AND status='active' AND (expires_at=0 OR expires_at>?) AND ${hasBoundAccount} ${noExistingRearGrant}`)
        .bind(now, claim, card.id, now, ...deviceCondition, ...(noExistingRearGrant ? [accountId] : []))];

    if (!existing) {
        statements.push(db.prepare(`INSERT INTO pro_accounts(id, recovery_code_hash, tier, max_devices, created_at, updated_at)
            SELECT ?, ?, 'free', ?, ?, ? WHERE ${proofOfClaim}`)
            .bind(accountId, secrets.recoveryHash, card.max_devices || 2, now, now, card.id, claim));
        statements.push(db.prepare(`INSERT INTO pro_devices(id, account_id, install_id_hash, token_hash, public_key_spki, device_label,
            app_version_name, app_version_code, status, bound_at, last_verified_at)
            SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ? WHERE ${proofOfClaim}
            ON CONFLICT(install_id_hash) DO UPDATE SET account_id=excluded.account_id, token_hash=excluded.token_hash,
                public_key_spki=excluded.public_key_spki, device_label=excluded.device_label,
                app_version_name=excluded.app_version_name, app_version_code=excluded.app_version_code,
                status='active', bound_at=excluded.bound_at, last_verified_at=excluded.last_verified_at`)
            .bind(device?.id || `pdev_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`, accountId, installHash,
                secrets.tokenHash, publicKeySpki, cleanText(body.deviceModel || 'Android', 48),
                cleanText(body.appVersionName || '', 32), Number.isInteger(body.appVersionCode) ? body.appVersionCode : 0,
                now, now, card.id, claim));
    }

    const perks = cardPerks(card);
    if (rearOnly) statements.push(db.prepare(`UPDATE pro_accounts SET rear_quality_source='card',
        rear_quality_granted_at=?,rear_quality_evidence_id=?,rear_quality_expires_at=0 WHERE id=? AND ${proofOfClaim}`)
        .bind(now, card.id, accountId, card.id, claim));
    const isFormalCombo = perks.scope === 'full_pro' && ['full_yearly','full_lifetime'].includes(card.card_type);
    if (!rearOnly && perks.rear) {
        statements.push(db.prepare(`UPDATE pro_accounts SET rear_quality_source='bundle',
            rear_quality_granted_at=?, rear_quality_evidence_id=?,
            rear_quality_expires_at=CASE WHEN ? THEN 0 ELSE MAX(?,rear_quality_expires_at)+? END
            WHERE id=? AND (rear_quality_source='' OR rear_quality_expires_at>0) AND ${proofOfClaim}`)
            .bind(now, card.id, Number(perks.duration === 0), now, perks.duration, accountId, card.id, claim));
    }
    if ((isFormalCombo && perks.aiCalls > 0) || card.card_type === 'ai_topup' && card.product_id) {
        statements.push(db.prepare(`UPDATE pro_accounts SET purchased_ai_access=1 WHERE id=? AND ${proofOfClaim}`)
            .bind(accountId, card.id, claim));
    }
    // SQLite evaluates the assignments from the current row, including renewals by another device.
    if (!rearOnly) statements.push(db.prepare(`UPDATE pro_accounts SET
        tier=CASE WHEN ? THEN 'pro' ELSE tier END,
        pro_expires_at=CASE WHEN NOT ? THEN pro_expires_at WHEN ? OR (tier='pro' AND pro_expires_at=0) THEN 0
            ELSE MAX(?, pro_expires_at)+? END,
        is_internal_tester=MAX(is_internal_tester, ?),
        hifi_pro_active=CASE WHEN ? THEN 1 ELSE hifi_pro_active END,
        hifi_expires_at=CASE WHEN NOT ? THEN hifi_expires_at WHEN ? OR (hifi_pro_active=1 AND hifi_expires_at=0) THEN 0
            ELSE MAX(?, hifi_expires_at)+? END,
        hifi_source=CASE WHEN ? THEN ? ELSE hifi_source END,
        ai_calls_remaining=ai_calls_remaining+?, ai_tokens_remaining=ai_tokens_remaining+?,
        max_devices=MAX(max_devices, ?), updated_at=?
        WHERE id=? AND ${proofOfClaim}`).bind(
            perks.sound, perks.sound, perks.soundLifetime, now, perks.duration,
            perks.sound && card.card_type === 'internal_test' ? 1 : 0,
            perks.hifi, perks.hifi, perks.hifiLifetime, now, perks.duration, perks.hifi, perks.hifiSource,
            perks.aiCalls, perks.aiTokens, card.max_devices || 2, now, accountId, card.id, claim));
    statements.push(db.prepare('UPDATE pro_cards SET redeemed_account_id=? WHERE id=? AND redeemed_account_id=?')
        .bind(accountId, card.id, claim));
    const [result] = await db.batch(statements);
    return result.meta.changes === 1;
}

function cardPerks(card) {
    const type = card.card_type;
    const scope = resolveCardEntitlementScope(type, card.entitlement_scope);
    const isTopup = type === 'ai_topup';
    if (scope === 'rear_quality') return { scope, rear: true, aiCalls: 0, aiTokens: 0 };
    const isLifetimeDuration = ['lifetime', 'hifi_lifetime', 'full_lifetime', 'internal_test'].includes(type)
        || (!isTopup && Number(card.duration_days || 0) === 0);
    const sound = (scope === 'sound_pro' || scope === 'full_pro') && !isTopup ? 1 : 0;
    const hifi = (scope === 'hifi_pro' || scope === 'full_pro') && !isTopup ? 1 : 0;
    return {
        scope,
        sound,
        hifi,
        rear: !isTopup && Number(card.rear_quality_included) === 1,
        soundLifetime: sound && isLifetimeDuration ? 1 : 0,
        hifiLifetime: hifi && isLifetimeDuration ? 1 : 0,
        hifiSource: type === 'internal_test' ? 'internal_test' : scope === 'full_pro' ? 'full_pro' : 'hifi_card',
        duration: isTopup || isLifetimeDuration ? 0 : Number(card.duration_days || 30) * 86400_000,
        aiCalls: scope === 'hifi_pro' && !isTopup ? 0 : Number(card.ai_calls_grant || 0),
        aiTokens: scope === 'hifi_pro' && !isTopup ? 0 : Number(card.ai_tokens_grant || 0),
    };
}

function cardReceipt(card, redeemedAt = card.redeemed_at) {
    const perks = cardPerks(card);
    return {
        id: card.id, redeemedAt, cardType: card.card_type, productId: card.product_id || '', entitlementScope: perks.scope,
        rearQualityIncluded: perks.rear, aiCallsGranted: perks.aiCalls,
        durationDays: Number(card.duration_days || 0), result: 'redeemed',
    };
}

async function initialRedemptionSecrets(env, card, installHash, requestId) {
    let deviceToken = random();
    let recoveryCode = generateRandomCode('TYR', 3, 4);
    if (requestId) {
        const seed = `${card.id}:${installHash}:${requestId}`;
        deviceToken = await hashProSecret(env, 'redeem-token', seed);
        const recoverySeed = await hashProSecret(env, 'redeem-recovery', seed);
        const characters = recoverySeed.match(/.{2}/g).slice(0, 12)
            .map(byte => CARD_ALPHABET[parseInt(byte, 16) % CARD_ALPHABET.length]).join('');
        recoveryCode = 'TYR-' + characters.match(/.{4}/g).join('-');
    }
    return {
        deviceToken, recoveryCode,
        tokenHash: await hash(deviceToken),
        recoveryHash: await hashProSecret(env, 'recovery', normalizeCardCode(recoveryCode)),
    };
}

/** POST /api/pro/redeem — same card hashes, types and legacy response fields. */
export async function redeemProCard(req, env, { requireProof = false } = {}) {
    const ip = await ipKey(req, env);
    if (!(await rate(env, `prored:${ip}:${Math.floor(Date.now() / 900_000)}`, 15, 1800_000))) {
        return json({ ok: false, code: 'rate_limit', message: '操作过于频繁，请稍后再试' }, 429);
    }
    let body;
    try {
        const raw = await req.text();
        if (raw.length > 8192) return json({ ok: false, code: 'body_too_large', message: '请求体积过大' }, 413);
        body = JSON.parse(raw);
        if (!body || typeof body !== 'object') throw new Error('invalid_json');
    } catch {
        return json({ ok: false, code: 'invalid_json', message: '请求格式错误' }, 400);
    }

    const code = normalizeCardCode(body.code);
    const installId = String(body.installId || '').trim().toLowerCase();
    const publicKeySpki = String(body.publicKeySpki || '').trim();
    const requestId = String(body.redeemRequestId || '');
    const responseV2 = requestId.length > 0;
    if (code.length < 12 || code.length > 32) {
        return json({ ok: false, code: 'card_invalid', message: '请输入有效的卡密' }, 400);
    }
    if (!/^[0-9a-f-]{36}$/.test(installId) || publicKeySpki.length < 64 || publicKeySpki.length > 256) {
        return json({ ok: false, code: 'device_credentials_missing', message: '缺少设备安全签名公钥' }, 400);
    }
    if ((requireProof || responseV2) && (!/^[a-zA-Z0-9_-]{32,96}$/.test(requestId) ||
        !await verifyDevicePopSignature(publicKeySpki, String(body.redeemProof || ''), `redeem|${installId}|${code}|${requestId}`))) {
        return json({ ok: false, code: 'device_proof_invalid', message: '设备签名验证失败' }, 403);
    }

    const codeHash = await hashProSecret(env, 'card', code);
    const installHash = await hashProSecret(env, 'install', installId);
    const now = Date.now();
    const unavailable = (error, message) => responseV2
        ? json({ ok: false, code: error, message }, 400)
        : json({ ok: false, code: 'card_unavailable', message: '卡密无效、已使用、已停用或已过期' }, 400);

    for (let attempt = 0; attempt < 2; attempt++) {
        const card = await env.DB.prepare('SELECT * FROM pro_cards WHERE code_hash=?').bind(codeHash).first();
        if (!card) return unavailable('card_invalid', '卡密无效，请核对后重试');
        const device = await env.DB.prepare('SELECT * FROM pro_devices WHERE install_id_hash=?').bind(installHash).first();
        const existing = device?.status === 'active';
        if (existing && device.public_key_spki !== publicKeySpki) {
            return json({ ok: false, code: 'device_key_mismatch', message: '设备凭证已变更，请使用恢复码恢复权益' }, 403);
        }
        const account = existing
            ? await inheritRearQuality(env, await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=? AND status=?').bind(device.account_id, 'active').first(), now)
            : null;
        if (existing && !account) {
            return json({ ok: false, code: 'account_suspended', message: '当前权益账户已停用' }, 403);
        }
        if (card.status === 'redeemed') {
            if (!responseV2 || !account || card.redeemed_account_id !== account.id) {
                return unavailable('card_already_used', '这张卡密已被兑换');
            }
            const candidate = await initialRedemptionSecrets(env, card, installHash, requestId);
            const sameActivation = await equal(candidate.tokenHash, device.token_hash);
            return redeemedCardResponse(card, account, now, {
                replayed: true,
                deviceToken: sameActivation ? candidate.deviceToken : undefined,
                recoveryCode: sameActivation && await equal(candidate.recoveryHash, account.recovery_code_hash)
                    ? candidate.recoveryCode : undefined,
            });
        }
        if (card.card_type === 'rear_quality_lifetime' && hasPermanentRearQuality(account)) {
            return unavailable('rear_quality_already_owned', '已永久解锁');
        }
        if (card.status !== 'active') return unavailable('card_disabled', '这张卡密已停用');
        if (card.expires_at && card.expires_at <= now) return unavailable('card_expired', '这张卡密已过期');
        if (!account && card.card_type === 'ai_topup' && !card.product_id) {
            return json({ ok: false, code: 'topup_requires_pro_account', message: '请先激活权益账户，再兑换 AI 次数卡' }, 400);
        }
        const accountId = account?.id || `pro_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
        const secrets = account ? null : await initialRedemptionSecrets(env, card, installHash, requestId);
        if (await applyCardRedemption(env, { card, accountId, device, installHash, publicKeySpki, body, now, secrets })) {
            const updated = await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(accountId).first();
            return redeemedCardResponse(card, updated, now, {
                deviceToken: secrets?.deviceToken, recoveryCode: secrets?.recoveryCode,
            }, now);
        }
    }
    return json({ ok: false, code: 'redeem_conflict', message: '权益状态正在更新，请重试' }, 409);
}

function redeemedCardResponse(card, account, now, extra, redeemedAt = card.redeemed_at) {
    return json({
        ok: true, entitlement: formatProEntitlementSnapshot(account, now), ...extra,
        cardType: card.card_type, entitlementScope: cardPerks(card).scope, receipt: cardReceipt(card, redeemedAt),
    });
}

/** Return this verified account's actual redemption records, including older app versions. */
export async function listProRedemptions(req, env) {
    const raw = await req.text();
    if (raw.length > 4096) return json({ ok: false, code: 'body_too_large' }, 413);
    const auth = await authenticateProDevice(req, env, '/api/pro/redemptions', raw);
    if (!auth.ok) return json({ ok: false, code: auth.error }, auth.status);
    const body = JSON.parse(raw);
    const cursorAt = Number(body.beforeAt) || Date.now() + 1;
    const cursorId = String(body.beforeId || '').slice(0, 80);
    const { results } = await env.DB.prepare(`SELECT * FROM pro_cards WHERE redeemed_account_id=?
        AND redeemed_at>0 AND (redeemed_at<? OR (redeemed_at=? AND id<?))
        ORDER BY redeemed_at DESC, id DESC LIMIT 26`).bind(auth.account.id, cursorAt, cursorAt, cursorId).all();
    const receipts = results.slice(0, 25).map(row => cardReceipt(row));
    return json({ ok: true, receipts, hasMore: results.length > receipts.length });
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
        entitlement: formatProEntitlementSnapshot(await inheritRearQuality(env, account, now), now),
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
        entitlement: formatProEntitlementSnapshot(await inheritRearQuality(env, auth.account, auth.now), auth.now),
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
