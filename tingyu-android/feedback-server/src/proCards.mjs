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
    'stage_lifetime',
    'stage_trial',
]);
export const PRO_ENTITLEMENT_SCOPES = new Set(['sound_pro', 'hifi_pro', 'full_pro']);

export function resolveCardEntitlementScope(cardType, explicitScope = '') {
    if (cardType === 'rear_quality_lifetime') return 'rear_quality';
    if (cardType === 'stage_lifetime' || cardType === 'stage_trial') return 'stage_pro';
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

export async function verifyDevicePopSignature(spkiBase64, signatureBase64, payloadString) {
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

// The authenticated account's paid bundle ledger is authoritative. Independent
// sound/Hi-Fi cards, promotional grants and internal/test cards cannot manufacture
// a paid membership or extend its paid term, even if all feature flags are active.
export async function readUnifiedProGrant(env, account, now = Date.now()) {
    const none = { active: false, lifetime: false, expiresAtMs: null, source: 'none' };
    if (!account?.id || account.status !== 'active' || account.tier !== 'pro'
        || Number(account.hifi_pro_active) !== 1) return none;
    const soundExpiry = Number(account.pro_expires_at);
    const hifiExpiry = Number(account.hifi_expires_at);
    if (![soundExpiry, hifiExpiry].every(v => Number.isSafeInteger(v) && (v === 0 || v > now))) return none;
    const { results } = await env.DB.prepare(`SELECT card_type, duration_days, redeemed_at
        FROM pro_cards WHERE redeemed_account_id=? AND status='redeemed'
        AND redeemed_at>0 AND redeemed_at<=? AND entitlement_scope='full_pro'
        AND card_type IN ('full_monthly','full_yearly','full_lifetime')
        ORDER BY redeemed_at,id`).bind(account.id, now).all();
    let paidExpiry = 0;
    for (const receipt of results) {
        const days = Number(receipt.duration_days);
        const redeemed = Number(receipt.redeemed_at);
        if (!Number.isSafeInteger(redeemed) || !Number.isSafeInteger(days) || days < 0) continue;
        if (receipt.card_type === 'full_lifetime' && days === 0) { paidExpiry = Infinity; break; }
        if (receipt.card_type === 'full_lifetime' || days === 0) continue;
        paidExpiry = Math.max(paidExpiry, redeemed) + days * 86_400_000;
    }
    // Effective dates can shorten or revoke a paid grant but independent/test
    // feature entitlements may never extend the paid bundle receipts.
    const end = Math.min(paidExpiry, soundExpiry || Infinity, hifiExpiry || Infinity);
    if (end <= now || (end !== Infinity && !Number.isSafeInteger(end))) return none;
    return { active: true, lifetime: end === Infinity,
        expiresAtMs: end === Infinity ? null : end, source: 'paid_full_pro' };
}

export async function paidDeviceBindingEligible(env,account,now) {
    if (account.status!=='active') return false;
    if ((await readUnifiedProGrant(env,account,now)).active) return true;
    // Historical paid individual rights remain supported; require a current real card receipt,
    // not merely a promo/internal/test/account flag. Lifetime cards need no synthetic migration.
    const receipts=(await env.DB.prepare(`SELECT card_type,duration_days,redeemed_at,entitlement_scope FROM pro_cards
      WHERE redeemed_account_id=? AND status='redeemed' AND redeemed_at>0 AND redeemed_at<=?
      AND card_type IN ('monthly','yearly','lifetime','full_monthly','full_yearly','full_lifetime','hifi_monthly','hifi_yearly','hifi_lifetime','rear_quality_lifetime')
      ORDER BY redeemed_at,id`).bind(account.id,now).all()).results;
    let soundEnd=0,hifiEnd=0,rear=false;
    for(const row of receipts){
      const days=Number(row.duration_days), redeemed=Number(row.redeemed_at);
      if(!Number.isSafeInteger(days)||days<0)continue;
      if(row.card_type==='rear_quality_lifetime'){rear=true;continue;}
      const life=row.card_type.endsWith('lifetime')&&days===0;
      if(!life&&days===0)continue;
      if(!row.card_type.startsWith('hifi_')&&row.entitlement_scope!=='hifi_pro')soundEnd=life?Infinity:Math.max(soundEnd,redeemed)+days*86400000;
      if(row.card_type.startsWith('hifi_')||row.card_type.startsWith('full_')||row.entitlement_scope==='full_pro'||row.entitlement_scope==='hifi_pro')hifiEnd=life?Infinity:Math.max(hifiEnd,redeemed)+days*86400000;
    }
    return soundEnd>now&&account.tier==='pro'&&(account.pro_expires_at===0||account.pro_expires_at>now) ||
      hifiEnd>now&&account.hifi_pro_active===1&&(account.hifi_expires_at===0||account.hifi_expires_at>now) ||
      rear&&!!account.rear_quality_source&&(account.rear_quality_expires_at===0||account.rear_quality_expires_at>now);
}

export async function authenticatedProEntitlementSnapshot(env, account, now = Date.now()) {
    const snapshot = formatProEntitlementSnapshot(account, now);
    try {
        const unifiedProGrant = await readUnifiedProGrant(env, account, now);
        return { ...snapshot, workshopAccess: unifiedProGrant.active, unifiedProGrant };
    } catch {
        // Redemption/recovery may already have committed. An additional read must
        // never turn a successful operation into a false failure, or an unknown
        // authoritative grant into a negative result. Existing fields stay intact.
        console.warn('[pro] unified grant unavailable');
        return snapshot;
    }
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
    const stageExpiresAt = account.status === 'active' ? Number(account.stage_pro_expires_at || 0) : 0;
    return {
        accountId: account.id,
        stageProEntitled: stageExpiresAt === -1 || stageExpiresAt > now,
        stageProExpiresAt: stageExpiresAt,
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
        statements.push(db.prepare(`INSERT INTO pro_recovery_state(account_id,revision) SELECT ?,? WHERE ${proofOfClaim}`).bind(accountId,now,card.id,claim));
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
    if (perks.stage) {
        statements.push(db.prepare(`UPDATE pro_accounts SET
            stage_pro_expires_at=CASE WHEN ? OR stage_pro_expires_at=-1 THEN -1
                ELSE MAX(?,stage_pro_expires_at)+? END, updated_at=?
            WHERE id=? AND ${proofOfClaim}`)
            .bind(Number(perks.duration === 0), now, perks.duration, now, accountId, card.id, claim));
    }
    if ((isFormalCombo && perks.aiCalls > 0) || card.card_type === 'ai_topup' && card.product_id) {
        statements.push(db.prepare(`UPDATE pro_accounts SET purchased_ai_access=1 WHERE id=? AND ${proofOfClaim}`)
            .bind(accountId, card.id, claim));
    }
    // SQLite evaluates the assignments from the current row, including renewals by another device.
    if (!rearOnly && perks.scope !== 'stage_pro') statements.push(db.prepare(`UPDATE pro_accounts SET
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
    if (scope === 'stage_pro') return {
        scope, stage: true, rear: false, aiCalls: 0, aiTokens: 0,
        duration: type === 'stage_lifetime' ? 0 : Math.max(1, Number(card.duration_days || 7)) * 86400_000,
    };
    const isLifetimeDuration = ['lifetime', 'hifi_lifetime', 'full_lifetime', 'internal_test'].includes(type)
        || (!isTopup && Number(card.duration_days || 0) === 0);
    const sound = (scope === 'sound_pro' || scope === 'full_pro') && !isTopup ? 1 : 0;
    const hifi = (scope === 'hifi_pro' || scope === 'full_pro') && !isTopup ? 1 : 0;
    return {
        scope,
        sound,
        hifi,
        stage: scope === "full_pro" && !isTopup && type.startsWith("full_"),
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
        if (card && (card.card_type === 'stage_lifetime' || card.card_type === 'stage_trial')) {
            if (!responseV2) return json({ ok: false, code: 'device_proof_invalid', message: '设备签名验证失败' }, 403);
            // Compatibility guard only (not a client-authentication factor).
            const firstStageBuild = Math.max(569, Number(env.STAGE_PRO_MIN_VERSION_CODE) || 569);
            if (!Number.isInteger(body.appVersionCode) || body.appVersionCode < firstStageBuild) {
                return json({ ok: false, code: 'stage_client_update_required',
                    message: '请升级到支持舞台 Pro 的听屿版本后再兑换。' }, 409);
            }
        }
        if (!card) return unavailable('card_invalid', '卡密无效，请核对后重试');
        const device = await env.DB.prepare('SELECT * FROM pro_devices WHERE install_id_hash=?').bind(installHash).first();
        const existing = device?.status === 'active';
        if (existing && device.public_key_spki !== publicKeySpki) {
            return json({ ok: false, code: 'device_key_mismatch', message: '设备凭证已变更，请使用恢复码恢复权益' }, 403);
        }
        if (existing && await isConvenienceRestored(env, device)) return json({ok:false,code:'recovery_proof_required'},403);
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
            return redeemedCardResponse(env, card, account, now, {
                replayed: true,
                recoveryRevision: await currentProRecoveryRevision(env,account.id),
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
            return redeemedCardResponse(env, card, updated, now, {
                deviceToken: secrets?.deviceToken, recoveryCode: secrets?.recoveryCode,
                recoveryRevision: await currentProRecoveryRevision(env,accountId),
            }, now);
        }
    }
    return json({ ok: false, code: 'redeem_conflict', message: '权益状态正在更新，请重试' }, 409);
}

async function redeemedCardResponse(env, card, account, now, extra, redeemedAt = card.redeemed_at) {
    return json({
        ok: true, entitlement: await authenticatedProEntitlementSnapshot(env, account, now), ...extra,
        ...(await optionalDeviceBindingEligibility(env,account,now)),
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
// Only previously emitted canonical TYR formats are accepted as historical evidence.
// The second verifier is the exact server-generated formatted representation, never a guess.
async function recoveryVerifiers(env, normalized) {
    const result = [await hashProSecret(env, 'recovery', normalized)];
    if (/^TYR[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{16}$/.test(normalized)) {
        const formatted = 'TYR-' + normalized.slice(3).match(/.{4}/g).join('-');
        result.push(await hashProSecret(env, 'recovery', formatted));
    }
    return result;
}

// Reserved initial metadata revision for a pre-0019 account. Modern issuance/rotation
// always advances to a positive wall-clock revision; this marker never rotates the verifier.
export const LEGACY_RECOVERY_SEED_REVISION = 1;
export async function currentProRecoveryRevision(env, accountId) {
    return (await env.DB.prepare('SELECT revision FROM pro_recovery_state WHERE account_id=?').bind(accountId).first())?.revision ?? null;
}
export function proRecoveryAuditStatement(env, accountId, action, result, reason, now) {
    return env.DB.prepare('INSERT INTO pro_recovery_audit(id,account_id,action,result,reason,created_at) VALUES(?,?,?,?,?,?)')
        .bind(crypto.randomUUID(), accountId, action, result, reason, now);
}
async function recordRecoveryDenial(env, accountId, reason, now) {
    await proRecoveryAuditStatement(env, accountId, 'recover', 'denied', reason, now).run();
}
async function recoveryOperationSecrets(env, operationId) {
    // Same confidential server domain and exact authenticated operation re-derives the once-issued response.
    const token = await hashProSecret(env, 'recover-token-v2', operationId);
    const hex = await hashProSecret(env, 'recover-code-v2', operationId);
    const chars = hex.match(/.{2}/g).slice(0,16).map(byte=>CARD_ALPHABET[parseInt(byte,16)%CARD_ALPHABET.length]).join('');
    const recoveryCode = 'TYR-' + chars.match(/.{4}/g).join('-');
    return { token, recoveryCode, tokenHash:await hash(token), recoveryHash:await hashProSecret(env,'recovery',normalizeCardCode(recoveryCode)) };
}
async function completedRecovery(env, opId, installHash, publicKeySpki, secrets, now) {
    const row = await env.DB.prepare(`SELECT a.*,o.revision AS receipt_revision FROM pro_recovery_operations o
        JOIN pro_accounts a ON a.id=o.account_id JOIN pro_devices d ON d.id=o.device_id AND d.account_id=a.id
        JOIN pro_recovery_state s ON s.account_id=a.id AND s.revision=o.revision
        WHERE o.operation_id=? AND o.expires_at>? AND a.status='active' AND d.status='active'
          AND d.install_id_hash=? AND d.public_key_spki=? AND d.token_hash=? AND a.recovery_code_hash=?`)
        .bind(opId,now,installHash,publicKeySpki,secrets.tokenHash,secrets.recoveryHash).first();
    if(!row)return null;
    return json({ok:true,replayed:true,deviceToken:secrets.token,recoveryCode:secrets.recoveryCode,
        recoveryRevision:row.receipt_revision,entitlement:await authenticatedProEntitlementSnapshot(env,await inheritRearQuality(env,row,now),now)});
}
const recoveryMessages={rate_limit:'恢复尝试过多，请稍后重试',invalid_recovery_input:'请输入有效的恢复码和设备凭证',device_proof_invalid:'设备凭证校验失败',recovery_not_found:'恢复码无效或已失效，请检查输入后重试',account_suspended:'权益账户当前不可用，请联系管理员',device_key_mismatch:'设备凭证或当前权益绑定不一致，请先解绑或联系管理员',device_limit_reached:'设备数量已达上限，请先在旧设备解绑',recovery_conflict:'恢复状态正在更新，请重试',invalid_json:'请求格式错误',body_too_large:'请求内容过大'};
const recoveryError=(code,status)=>json({ok:false,code,message:recoveryMessages[code]||'暂时无法恢复，请稍后重试'},status);
export async function recoverProAccount(req, env) {
    const ip = await ipKey(req, env);
    if (!(await rate(env, `prorec:${ip}:${Math.floor(Date.now() / 900_000)}`, 10, 1800_000))) return recoveryError('rate_limit',429);
    let body;
    try {
        const raw=await req.text();if(raw.length>8192)return recoveryError('body_too_large',413);
        body=JSON.parse(raw);if(!body||typeof body!=='object')throw Error('invalid_json');
    }catch{return recoveryError('invalid_json',400);}
    const normalized=normalizeCardCode(body.recoveryCode),installId=String(body.installId||'').trim().toLowerCase();
    const publicKeySpki=String(body.publicKeySpki||'').trim(),requestId=String(body.recoverRequestId||'');
    if(!/^TYR[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{12}([23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4})?$/.test(normalized)||
       !/^[0-9a-f-]{36}$/.test(installId)||publicKeySpki.length<64||publicKeySpki.length>256)return recoveryError('invalid_recovery_input',400);
    try{await crypto.subtle.importKey('spki',base64ToBytes(publicKeySpki),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);}catch{return recoveryError('device_proof_invalid',403);}
    const modern=Boolean(requestId||body.recoverProof);
    if(modern&&(!/^[a-zA-Z0-9_-]{32,96}$/.test(requestId)||!await verifyDevicePopSignature(publicKeySpki,String(body.recoverProof||''),`recover|${installId}|${normalized}|${requestId}`)))return recoveryError('device_proof_invalid',403);
    const now=Date.now(),installHash=await hashProSecret(env,'install',installId),verifiers=await recoveryVerifiers(env,normalized);
    const operationInput=modern?JSON.stringify([normalized,installHash,publicKeySpki,requestId]):null;
    const opId=modern?await hashProSecret(env,'recover-operation-v2',operationInput):null;
    // Persist only the domain-separated operation identifier; re-derive credentials from the authorized
    // request's full input, not from the database identifier alone.
    const secrets=modern?await recoveryOperationSecrets(env,operationInput):{token:random()};
    if(!modern)secrets.tokenHash=await hash(secrets.token);
    if(modern){const replay=await completedRecovery(env,opId,installHash,publicKeySpki,secrets,now);if(replay)return replay;}
    const matches=(await env.DB.prepare('SELECT * FROM pro_accounts WHERE recovery_code_hash IN (?,?) LIMIT 2').bind(verifiers[0],verifiers[1]||verifiers[0]).all())?.results||[];
    if(matches.length>1)return recoveryError('recovery_conflict',409);
    const account=matches[0];
    if(!account){
        if(modern){const replay=await completedRecovery(env,opId,installHash,publicKeySpki,secrets,now);if(replay)return replay;}
        return recoveryError('recovery_not_found',404);
    }
    if(account.status!=='active'){await recordRecoveryDenial(env,account.id,'account_suspended',now);return recoveryError('account_suspended',403);}
    const existing=await env.DB.prepare('SELECT * FROM pro_devices WHERE install_id_hash=?').bind(installHash).first();
    // A valid modern recovery proves the replacement key and the current account code, including a restored install whose old keystore key was lost. It cannot replace another account or a revoked device.
    if(existing&&existing.status!=='unbound'&&(existing.status!=='active'||existing.account_id!==account.id||(!modern&&existing.public_key_spki!==publicKeySpki))){
        await recordRecoveryDenial(env,account.id,'device_key_mismatch',now);return recoveryError('device_key_mismatch',403);
    }
    const deviceId=existing?.id||`pdev_${crypto.randomUUID().replace(/-/g,'').slice(0,14)}`;
    const currentRev=await currentProRecoveryRevision(env,account.id),revision=Math.max(now,Number(currentRev||0)+1);
    // Recheck the current verifier, active entitlement, device identity and seat limit inside one D1 transaction.
    // No code is rotated when a seat is unavailable or any transaction statement fails.
    const eligibility=`id=? AND status='active' AND recovery_code_hash=?
        AND NOT EXISTS(SELECT 1 FROM pro_devices d WHERE d.install_id_hash=? AND d.status<>'unbound'
          AND (d.status<>'active' OR d.account_id<>pro_accounts.id OR (?=0 AND d.public_key_spki<>?)))
        AND (EXISTS(SELECT 1 FROM pro_devices d WHERE d.install_id_hash=? AND d.account_id=pro_accounts.id AND d.status='active')
          OR (SELECT COUNT(*) FROM pro_devices d WHERE d.account_id=pro_accounts.id AND d.status='active')<COALESCE(NULLIF(max_devices,0),2))`;
    const nextHash=modern?secrets.recoveryHash:verifiers[0]; // legacy client cannot safely store a replacement; canonicalize only.
    const update=env.DB.prepare(`UPDATE pro_accounts SET recovery_code_hash=?,updated_at=? WHERE ${eligibility}`)
        .bind(nextHash,now,account.id,account.recovery_code_hash,installHash,modern?1:0,publicKeySpki,installHash);
    const device=env.DB.prepare(`INSERT INTO pro_devices(id,account_id,install_id_hash,token_hash,public_key_spki,device_label,app_version_name,app_version_code,status,bound_at,last_verified_at)
      SELECT ?,?,?,?,?,?,?,?,'active',?,? WHERE changes()=1
      ON CONFLICT(install_id_hash) DO UPDATE SET account_id=excluded.account_id,token_hash=excluded.token_hash,
      public_key_spki=excluded.public_key_spki,device_label=excluded.device_label,app_version_name=excluded.app_version_name,
      app_version_code=excluded.app_version_code,status='active',bound_at=excluded.bound_at,last_verified_at=excluded.last_verified_at`)
      .bind(deviceId,account.id,installHash,secrets.tokenHash,publicKeySpki,cleanText(body.deviceModel||'Android',48),cleanText(body.appVersionName||'',32),Number.isInteger(body.appVersionCode)?body.appVersionCode:0,now,now);
    const actions=[update,device];
    if(modern){
        actions.push(env.DB.prepare(`INSERT INTO pro_recovery_state(account_id,revision) SELECT ?,? WHERE changes()=1
            ON CONFLICT(account_id) DO UPDATE SET revision=excluded.revision`).bind(account.id,revision));
        actions.push(env.DB.prepare(`INSERT INTO pro_recovery_operations(operation_id,account_id,device_id,revision,expires_at)
            SELECT ?,?,?,?,? WHERE changes()=1`).bind(opId,account.id,deviceId,revision,now+24*60*60_000));
    }
    actions.push(env.DB.prepare(`INSERT INTO pro_recovery_audit(id,account_id,action,result,reason,created_at)
        SELECT ?,?,'recover','success','recovered',? WHERE changes()=1`).bind(crypto.randomUUID(),account.id,now));
    let result;
    try{result=await env.DB.batch(actions);}catch{return recoveryError('recovery_conflict',409);}
    if(Number(result[0]?.meta?.changes||0)!==1){
        if(modern){const replay=await completedRecovery(env,opId,installHash,publicKeySpki,secrets,now);if(replay)return replay;}
        const active=await env.DB.prepare("SELECT COUNT(*) AS n FROM pro_devices WHERE account_id=? AND status='active'").bind(account.id).first();
        const reason=Number(active?.n||0)>=Number(account.max_devices||2)?'device_limit_reached':'recovery_conflict';
        await recordRecoveryDenial(env,account.id,reason,now);return recoveryError(reason,409);
    }
    const updated=await env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(account.id).first();
    return json({ok:true,deviceToken:secrets.token,...(modern?{recoveryCode:secrets.recoveryCode,recoveryRevision:revision}:{recoveryRevision:currentRev}),entitlement:await authenticatedProEntitlementSnapshot(env,await inheritRearQuality(env,updated,now),now)});
}

/** POST /api/pro/status — 走 PoP 鉴权实时刷新 Pro 权益与剩余 AI 额度 */
export async function getProStatus(req, env) {
    const rawText = await req.text();
    const auth = await authenticateProDevice(req, env, '/api/pro/status', rawText);
    if (!auth.ok) {
        return json({ ok: false, code: auth.error, message: '设备尚未激活或授权已失效' }, auth.status);
    }
    const revision=await currentProRecoveryRevision(env,auth.account.id);
    const binding=await env.DB.prepare('SELECT 1 FROM pro_device_bindings WHERE device_id=? AND token_hash=? AND recovery_revision=?').bind(auth.device.id,auth.device.token_hash,revision).first();
    return json({
        ok: true,
        entitlement: await authenticatedProEntitlementSnapshot(env, await inheritRearQuality(env, auth.account, auth.now), auth.now),
        recoveryRevision: revision===LEGACY_RECOVERY_SEED_REVISION && auth.body?.legacySeedSupported!==true ? null : revision,
        recoveryRevisionLegacySeed: revision===LEGACY_RECOVERY_SEED_REVISION && auth.body?.legacySeedSupported===true, bindingEnabled: !!binding, autoRestored: await isConvenienceRestored(env,auth.device),
        ...(await optionalDeviceBindingEligibility(env,auth.account,auth.now)),
    });
}

/** POST /api/pro/unbind — 当前设备主动解绑，释放设备配额以便换机 */
export async function unbindProDevice(req, env) {
    const rawText = await req.text();
    const auth = await authenticateProDevice(req, env, '/api/pro/unbind', rawText);
    if (!auth.ok) {
        return json({ ok: false, code: auth.error, message: '当前设备未授权或已解绑' }, auth.status);
    }
    const expected=auth.body?.expectedRecoveryRevision;
    if(expected!=null&&(!Number.isSafeInteger(expected)||expected<=0))return recoveryError('invalid_recovery_input',400);
    const result=await env.DB.batch([env.DB.prepare("UPDATE pro_devices SET status='unbound', last_verified_at=? WHERE id=? AND account_id=? AND status='active' AND token_hash=? AND (? IS NULL OR EXISTS(SELECT 1 FROM pro_recovery_state WHERE account_id=? AND revision=?))").bind(auth.now,auth.device.id,auth.account.id,auth.device.token_hash,expected??null,auth.account.id,expected??null),
        env.DB.prepare("INSERT INTO pro_recovery_audit(id,account_id,action,result,reason,created_at) SELECT ?,?,'unbind','success','device_unbound',? WHERE changes()=1").bind(crypto.randomUUID(),auth.account.id,auth.now)]);
    if(Number(result[0]?.meta?.changes||0)!==1)return recoveryError('recovery_conflict',409);
    return json({ ok: true, unbound: true });
}

/** POST /api/pro/reset-recovery — 已授权设备重置换机恢复码（旧恢复码立即失效，仅返回一次新明文） */
export async function resetProRecoveryCode(req, env) {
    const rawText = await req.text();
    const auth = await authenticateProDevice(req, env, '/api/pro/reset-recovery', rawText);
    if (!auth.ok) {
        return json({ ok: false, code: auth.error, message: '当前设备未授权或授权已失效' }, auth.status);
    }
    if (await isConvenienceRestored(env, auth.device)) return json({ok:false,code:'recovery_proof_required'},403);
    const newRecoveryCode = generateRandomCode('TYR', 4, 4);
    const recoveryCodeHash = await hashProSecret(env, 'recovery', normalizeCardCode(newRecoveryCode));
    const revision=Math.max(auth.now, Number(await currentProRecoveryRevision(env,auth.account.id)||0)+1);
    const results=await env.DB.batch([env.DB.prepare("UPDATE pro_accounts SET recovery_code_hash=?,updated_at=? WHERE id=? AND status='active' AND recovery_code_hash=? AND EXISTS(SELECT 1 FROM pro_devices WHERE id=? AND account_id=? AND status='active' AND token_hash=?)").bind(recoveryCodeHash,auth.now,auth.account.id,auth.account.recovery_code_hash,auth.device.id,auth.account.id,auth.device.token_hash),
        env.DB.prepare('INSERT INTO pro_recovery_state(account_id,revision) SELECT ?,? WHERE changes()=1 ON CONFLICT(account_id) DO UPDATE SET revision=excluded.revision').bind(auth.account.id,revision),
        env.DB.prepare("INSERT INTO pro_recovery_audit(id,account_id,action,result,reason,created_at) SELECT ?,?,'reset','success','device_reset',? WHERE changes()=1").bind(crypto.randomUUID(),auth.account.id,auth.now)]);
    if(Number(results[0]?.meta?.changes||0)!==1)return recoveryError('recovery_conflict',409);
    return json({ok:true,recoveryCode:newRecoveryCode,recoveryRevision:revision});
}

// Convenience restoration is weaker than an existing recovery-code proof. Never let it
// mint or rotate account-wide credentials or merge new card grants.
async function isConvenienceRestored(env, device) {
    if (!device?.id || !device?.token_hash) return false;
    return !!await env.DB.prepare('SELECT 1 FROM pro_device_auto_restored WHERE device_id=? AND token_hash=?').bind(device.id,device.token_hash).first();
}

async function optionalDeviceBindingEligibility(env,account,now) {
    try { return {deviceBindingEligible:await paidDeviceBindingEligible(env,account,now)}; } catch { return {}; }
}
