// tingyu-android/shared/updateProtocol.mjs
// 听屿正式静态更新配置协议（Schema v1）：规范化 JSON、ECDSA-P256-SHA256 (ASN.1 DER) 签名/验签、多节点裁决与客户端策略计算。
// 同时兼容 Cloudflare Workers (WebCrypto) 与 Node.js >= 20 运行时，无任何第三方依赖。

export const UPDATE_SCHEMA_VERSION = 1;
export const TINGYU_APP_ID = 'io.github.huleixin.tingyu';
export const UPDATE_SIGNATURE_ALGORITHM = 'ECDSA-P256-SHA256';
export const ALLOWED_CHANNELS = ['stable', 'testing', 'private_beta', 'automotive'];
export const ALLOWED_POLICY_ACTIONS = ['normal', 'pause', 'emergency_unlock'];
export const DEFAULT_OFFLINE_GRACE_HOURS = 168; // 7 days

/**
 * 递归按字典序（UTF-16 码元升序）排序对象键，输出无空白规范化 JSON 字符串。
 * 签名计算前剥离顶层 `signature` 字段，保留 `keyId` 与 `signatureAlgorithm` 防止算法替换攻击。
 */
export function canonicalizeValue(value) {
    if (value === null || typeof value !== 'object') {
        return JSON.stringify(value);
    }
    if (Array.isArray(value)) {
        return '[' + value.map(item => canonicalizeValue(item)).join(',') + ']';
    }
    const keys = Object.keys(value)
        .filter(k => value[k] !== undefined)
        .sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalizeValue(value[k])).join(',') + '}';
}

export function canonicalizeManifestForSigning(manifest) {
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
        throw new Error('invalid_manifest_object');
    }
    const { signature: _sig, ...unsignedPayload } = manifest;
    return canonicalizeValue(unsignedPayload);
}

function encodeAsn1Length(len) {
    if (len < 128) return [len];
    const bytes = [];
    let n = len;
    while (n > 0) {
        bytes.unshift(n & 0xff);
        n >>= 8;
    }
    return [0x80 | bytes.length, ...bytes];
}

function encodeAsn1Integer(raw32) {
    let start = 0;
    while (start < raw32.length - 1 && raw32[start] === 0) {
        start++;
    }
    const trimmed = raw32.slice(start);
    const needsPad = (trimmed[0] & 0x80) !== 0;
    const body = needsPad ? new Uint8Array([0x00, ...trimmed]) : trimmed;
    return new Uint8Array([0x02, ...encodeAsn1Length(body.length), ...body]);
}

/** WebCrypto ECDSA P1363 (64-byte r||s) -> 标准 ASN.1 DER (兼容 Android Java SHA256withECDSA) */
export function p1363ToDer(p1363Bytes) {
    const bytes = p1363Bytes instanceof Uint8Array ? p1363Bytes : new Uint8Array(p1363Bytes);
    if (bytes.length !== 64) throw new Error('invalid_p1363_length');
    const rDer = encodeAsn1Integer(bytes.slice(0, 32));
    const sDer = encodeAsn1Integer(bytes.slice(32, 64));
    const seqLen = rDer.length + sDer.length;
    return new Uint8Array([0x30, ...encodeAsn1Length(seqLen), ...rDer, ...sDer]);
}

function readAsn1Length(bytes, offset) {
    if (offset >= bytes.length) throw new Error('invalid_der_length');
    const first = bytes[offset];
    if ((first & 0x80) === 0) return { length: first, nextOffset: offset + 1 };
    const count = first & 0x7f;
    if (count === 0 || count > 2 || offset + 1 + count > bytes.length) throw new Error('invalid_der_length');
    let len = 0;
    for (let i = 0; i < count; i++) {
        len = (len << 8) | bytes[offset + 1 + i];
    }
    return { length: len, nextOffset: offset + 1 + count };
}

function readAsn1IntegerTo32(bytes, offset) {
    if (bytes[offset] !== 0x02) throw new Error('invalid_der_integer_tag');
    const { length, nextOffset } = readAsn1Length(bytes, offset + 1);
    if (length < 1 || nextOffset + length > bytes.length) throw new Error('invalid_der_integer_bounds');
    let slice = bytes.slice(nextOffset, nextOffset + length);
    while (slice.length > 32 && slice[0] === 0x00) {
        slice = slice.slice(1);
    }
    if (slice.length > 32) throw new Error('der_integer_overflow');
    const out = new Uint8Array(32);
    out.set(slice, 32 - slice.length);
    return { value: out, nextOffset: nextOffset + length };
}

/** 标准 ASN.1 DER -> WebCrypto ECDSA P1363 (64-byte r||s) */
export function derToP1363(derBytes) {
    const bytes = derBytes instanceof Uint8Array ? derBytes : new Uint8Array(derBytes);
    if (bytes.length < 8 || bytes[0] !== 0x30) throw new Error('invalid_der_sequence');
    const seq = readAsn1Length(bytes, 1);
    if (seq.nextOffset + seq.length !== bytes.length) throw new Error('invalid_der_total_length');
    const r = readAsn1IntegerTo32(bytes, seq.nextOffset);
    const s = readAsn1IntegerTo32(bytes, r.nextOffset);
    if (s.nextOffset !== bytes.length) throw new Error('invalid_der_trailing_bytes');
    const out = new Uint8Array(64);
    out.set(r.value, 0);
    out.set(s.value, 32);
    return out;
}

export function bytesToBase64(bytes) {
    if (typeof Buffer !== 'undefined') {
        return Buffer.from(bytes).toString('base64');
    }
    let binary = '';
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
    return btoa(binary);
}

export function base64ToBytes(b64) {
    if (typeof b64 !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64.trim())) {
        throw new Error('invalid_base64');
    }
    if (typeof Buffer !== 'undefined') {
        return new Uint8Array(Buffer.from(b64.trim(), 'base64'));
    }
    const binary = atob(b64.trim());
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
}

/**
 * 严格校验正式更新配置结构（不校验密码学签名本身）。
 */
export function validateUpdateManifestStructure(manifest) {
    if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
        return { ok: false, error: 'manifest_not_object' };
    }
    if (manifest.schemaVersion !== UPDATE_SCHEMA_VERSION) {
        return { ok: false, error: 'unsupported_schema_version' };
    }
    if (manifest.appId !== TINGYU_APP_ID) {
        return { ok: false, error: 'app_id_mismatch' };
    }
    if (!ALLOWED_CHANNELS.includes(manifest.channel)) {
        return { ok: false, error: 'invalid_channel' };
    }
    if (!Number.isInteger(manifest.policyRevision) || manifest.policyRevision < 1) {
        return { ok: false, error: 'invalid_policy_revision' };
    }
    if (!ALLOWED_POLICY_ACTIONS.includes(manifest.policyAction)) {
        return { ok: false, error: 'invalid_policy_action' };
    }
    if (typeof manifest.updateEnabled !== 'boolean') {
        return { ok: false, error: 'invalid_update_enabled' };
    }
    if (typeof manifest.latestVersionName !== 'string' || !manifest.latestVersionName.trim()) {
        return { ok: false, error: 'invalid_latest_version_name' };
    }
    if (!Number.isInteger(manifest.latestVersionCode) || manifest.latestVersionCode < 1) {
        return { ok: false, error: 'invalid_latest_version_code' };
    }
    if (!Number.isInteger(manifest.minSupportedVersionCode) || manifest.minSupportedVersionCode < 1) {
        return { ok: false, error: 'invalid_min_supported_version_code' };
    }
    if (manifest.minSupportedVersionCode > manifest.latestVersionCode) {
        return { ok: false, error: 'min_supported_exceeds_latest' };
    }
    if (typeof manifest.releaseId !== 'string' || !manifest.releaseId.trim()) {
        return { ok: false, error: 'invalid_release_id' };
    }
    if (typeof manifest.releaseNotes !== 'string') {
        return { ok: false, error: 'invalid_release_notes' };
    }
    if (manifest.richNotes !== undefined && manifest.richNotes !== null) {
        const richCheck = validateRichTextDoc(manifest.richNotes);
        if (!richCheck.ok) {
            return { ok: false, error: `invalid_rich_notes:${richCheck.error}` };
        }
    }
    if (!Number.isInteger(manifest.publishedAtEpochMs) || manifest.publishedAtEpochMs <= 0) {
        return { ok: false, error: 'invalid_published_at' };
    }
    if (!Number.isInteger(manifest.policyExpiresAtEpochMs) || manifest.policyExpiresAtEpochMs <= manifest.publishedAtEpochMs) {
        return { ok: false, error: 'invalid_policy_expires_at' };
    }
    if (!Number.isInteger(manifest.offlineGraceHours) || manifest.offlineGraceHours < 1 || manifest.offlineGraceHours > 720) {
        return { ok: false, error: 'invalid_offline_grace_hours' };
    }
    if (!Number.isInteger(manifest.minSdk) || manifest.minSdk < 21) {
        return { ok: false, error: 'invalid_min_sdk' };
    }
    if (!Array.isArray(manifest.supportedAbis) || manifest.supportedAbis.length === 0 || !manifest.supportedAbis.every(a => typeof a === 'string' && a.length > 0)) {
        return { ok: false, error: 'invalid_supported_abis' };
    }
    if (manifest.updateEnabled) {
        if (!Number.isInteger(manifest.apkSizeBytes) || manifest.apkSizeBytes < 1024 * 1024) {
            return { ok: false, error: 'invalid_apk_size' };
        }
        if (typeof manifest.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.sha256)) {
            return { ok: false, error: 'invalid_apk_sha256' };
        }
        if (typeof manifest.apkCertSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(manifest.apkCertSha256)) {
            return { ok: false, error: 'invalid_apk_cert_sha256' };
        }
        if (!Array.isArray(manifest.downloadUrls) || manifest.downloadUrls.length === 0) {
            return { ok: false, error: 'missing_download_urls' };
        }
        for (const node of manifest.downloadUrls) {
            if (!node || typeof node.id !== 'string' || typeof node.label !== 'string' || typeof node.url !== 'string' || !node.url.startsWith('https://')) {
                return { ok: false, error: 'invalid_download_url_entry' };
            }
        }
    }
    if (manifest.signatureAlgorithm !== UPDATE_SIGNATURE_ALGORITHM) {
        return { ok: false, error: 'unsupported_signature_algorithm' };
    }
    if (typeof manifest.keyId !== 'string' || !manifest.keyId.trim()) {
        return { ok: false, error: 'missing_key_id' };
    }
    if (typeof manifest.signature !== 'string' || manifest.signature.length < 64) {
        return { ok: false, error: 'missing_signature' };
    }
    return { ok: true };
}

/**
 * 使用 ECDSA-P256 私钥 (JWK) 对更新配置进行规范化签名，输出 ASN.1 DER Base64。
 */
export async function signUpdateManifest(unsignedManifest, privateKeyJwk, keyId) {
    const draft = {
        ...unsignedManifest,
        signatureAlgorithm: UPDATE_SIGNATURE_ALGORITHM,
        keyId,
    };
    delete draft.signature;
    const canonical = canonicalizeManifestForSigning(draft);
    const key = await crypto.subtle.importKey(
        'jwk',
        privateKeyJwk,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign'],
    );
    const p1363Sig = await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        new TextEncoder().encode(canonical),
    );
    const derSig = p1363ToDer(new Uint8Array(p1363Sig));
    const signedManifest = {
        ...draft,
        signature: bytesToBase64(derSig),
    };
    const structCheck = validateUpdateManifestStructure(signedManifest);
    if (!structCheck.ok) {
        throw new Error(`manifest_validation_failed:${structCheck.error}`);
    }
    return signedManifest;
}

/**
 * 使用内置可信公钥表 `{ [keyId]: spkiBase64 }` 验证更新配置真实性与完整性。
 */
export async function verifyUpdateManifest(manifest, trustedSpkiByKeyId) {
    const structCheck = validateUpdateManifestStructure(manifest);
    if (!structCheck.ok) return structCheck;
    const spkiBase64 = trustedSpkiByKeyId?.[manifest.keyId];
    if (!spkiBase64) return { ok: false, error: 'untrusted_key_id' };
    try {
        const spkiBytes = base64ToBytes(spkiBase64);
        const key = await crypto.subtle.importKey(
            'spki',
            spkiBytes,
            { name: 'ECDSA', namedCurve: 'P-256' },
            false,
            ['verify'],
        );
        const derBytes = base64ToBytes(manifest.signature);
        const p1363Bytes = derToP1363(derBytes);
        const canonical = canonicalizeManifestForSigning(manifest);
        const valid = await crypto.subtle.verify(
            { name: 'ECDSA', hash: 'SHA-256' },
            key,
            p1363Bytes,
            new TextEncoder().encode(canonical),
        );
        return valid ? { ok: true } : { ok: false, error: 'invalid_signature' };
    } catch {
        return { ok: false, error: 'signature_verification_error' };
    }
}

/**
 * 多节点裁决：在通过签名校验、渠道匹配且未过期的配置中，按 `policyRevision` 严格选择最新策略。
 */
export async function selectAuthoritativeManifest(candidates, { expectedChannel, trustedSpkiByKeyId, nowMs = Date.now(), minAcceptedRevision = 0 }) {
    let best = null;
    const rejections = [];
    for (const entry of candidates) {
        const manifest = entry?.manifest ?? entry;
        const nodeId = entry?.nodeId ?? 'unknown';
        const verified = await verifyUpdateManifest(manifest, trustedSpkiByKeyId);
        if (!verified.ok) {
            rejections.push({ nodeId, error: verified.error });
            continue;
        }
        if (manifest.channel !== expectedChannel) {
            rejections.push({ nodeId, error: 'channel_mismatch' });
            continue;
        }
        if (manifest.policyExpiresAtEpochMs <= nowMs) {
            rejections.push({ nodeId, error: 'policy_expired' });
            continue;
        }
        if (manifest.policyRevision < minAcceptedRevision) {
            rejections.push({ nodeId, error: 'stale_policy_revision_replay' });
            continue;
        }
        if (!best || manifest.policyRevision > best.manifest.policyRevision) {
            best = { nodeId, manifest };
        }
    }
    return { best, rejections };
}

/**
 * 计算客户端当前应执行的更新动作：none / optional_update / force_update。
 */
export function evaluateClientUpdateDecision({
    currentVersionCode,
    manifest,
    nowMs = Date.now(),
    lastVerifiedAtMs = nowMs,
}) {
    if (!manifest) return { mode: 'none', reason: 'no_manifest' };
    if (manifest.policyExpiresAtEpochMs <= nowMs) {
        return { mode: 'none', reason: 'policy_expired' };
    }
    const graceMs = (manifest.offlineGraceHours || DEFAULT_OFFLINE_GRACE_HOURS) * 3600 * 1000;
    const withinOfflineGrace = (nowMs - lastVerifiedAtMs) <= graceMs;

    if (manifest.policyAction === 'emergency_unlock') {
        if (manifest.updateEnabled && currentVersionCode < manifest.latestVersionCode) {
            return { mode: 'optional_update', reason: 'emergency_unlocked_optional' };
        }
        return { mode: 'none', reason: 'emergency_unlocked' };
    }

    const requiresForce = currentVersionCode < manifest.minSupportedVersionCode;
    if (requiresForce && manifest.updateEnabled && withinOfflineGrace) {
        return { mode: 'force_update', reason: 'below_min_supported_version_code' };
    }
    if (requiresForce && !withinOfflineGrace) {
        return { mode: 'optional_update', reason: 'offline_grace_exceeded_degraded_to_optional' };
    }
    if (manifest.policyAction === 'pause' || !manifest.updateEnabled) {
        return { mode: 'none', reason: 'updates_paused_or_disabled' };
    }
    if (currentVersionCode < manifest.latestVersionCode) {
        return { mode: 'optional_update', reason: 'newer_version_available' };
    }
    return { mode: 'none', reason: 'up_to_date' };
}

export const ALLOWED_RICH_TEXT_COLORS = new Set(['default', 'accent', 'muted', 'danger', 'success', 'warn']);
export const ALLOWED_ANNOUNCEMENT_KINDS = ['notice', 'donation', 'feature', 'maintenance'];
export const ALLOWED_ANNOUNCEMENT_SCOPES = ['all', 'stable', 'private_beta', 'version_range', 'specific_beta_devices'];
export const ALLOWED_ANNOUNCEMENT_FREQ_CAPS = ['once_per_device', 'once_per_day', 'center_only'];
export const ALLOWED_BUTTON_ACTIONS = ['close', 'open_donate', 'open_qr', 'open_url', 'open_center', 'open_route'];

function validateRichRuns(runs) {
    if (!Array.isArray(runs) || runs.length > 64) return { ok: false, error: 'invalid_runs' };
    for (const run of runs) {
        if (!run || typeof run !== 'object') return { ok: false, error: 'invalid_run_item' };
        if (typeof run.text !== 'string' || run.text.length > 4000) return { ok: false, error: 'invalid_run_text' };
        if (run.color !== undefined && run.color !== '' && !ALLOWED_RICH_TEXT_COLORS.has(run.color) && !/^#[0-9a-fA-F]{6}$/.test(run.color)) {
            return { ok: false, error: 'invalid_run_color' };
        }
        if (run.link !== undefined && run.link !== '') {
            if (typeof run.link !== 'string' || !run.link.startsWith('https://') || run.link.length > 512) {
                return { ok: false, error: 'invalid_run_link' };
            }
        }
    }
    return { ok: true };
}

/**
 * 校验结构化富文本文档（零 HTML/JS，仅允许受控排版块）。
 */
export function validateRichTextDoc(doc) {
    if (!doc || typeof doc !== 'object') return { ok: false, error: 'invalid_rich_doc' };
    if (doc.schemaVersion !== 1) return { ok: false, error: 'invalid_rich_schema_version' };
    if (!Array.isArray(doc.blocks) || doc.blocks.length > 80) return { ok: false, error: 'invalid_rich_blocks' };
    for (const block of doc.blocks) {
        if (!block || typeof block !== 'object') return { ok: false, error: 'invalid_rich_block' };
        switch (block.type) {
            case 'heading': {
                if (block.level !== 1 && block.level !== 2) return { ok: false, error: 'invalid_heading_level' };
                const rc = validateRichRuns(block.runs);
                if (!rc.ok) return rc;
                break;
            }
            case 'paragraph': {
                const rc = validateRichRuns(block.runs);
                if (!rc.ok) return rc;
                break;
            }
            case 'callout': {
                if (block.tone && !['info', 'accent', 'warn'].includes(block.tone)) {
                    return { ok: false, error: 'invalid_callout_tone' };
                }
                const rc = validateRichRuns(block.runs);
                if (!rc.ok) return rc;
                break;
            }
            case 'list': {
                if (!Array.isArray(block.items) || block.items.length > 40) return { ok: false, error: 'invalid_list_items' };
                for (const item of block.items) {
                    const rc = validateRichRuns(item);
                    if (!rc.ok) return rc;
                }
                break;
            }
            case 'divider':
                break;
            case 'image': {
                if (typeof block.cnbUrl !== 'string' || (!block.cnbUrl.startsWith('https://') && block.cnbUrl !== '')) {
                    return { ok: false, error: 'invalid_image_cnb_url' };
                }
                if (typeof block.cfUrl !== 'string' || (!block.cfUrl.startsWith('https://') && block.cfUrl !== '')) {
                    return { ok: false, error: 'invalid_image_cf_url' };
                }
                if (!block.cnbUrl && !block.cfUrl) return { ok: false, error: 'missing_image_urls' };
                if (block.sha256 && !/^[a-f0-9]{64}$/.test(block.sha256)) return { ok: false, error: 'invalid_image_sha256' };
                break;
            }
            default:
                return { ok: false, error: 'unsupported_rich_block_type' };
        }
    }
    return { ok: true };
}

/**
 * 将结构化富文本文档安全降级为纯文本（用于兼容旧版客户端 releaseNotes 字段）。
 */
export function richTextToPlainText(doc) {
    if (!doc || !Array.isArray(doc.blocks)) return '';
    const lines = [];
    for (const block of doc.blocks) {
        if (!block) continue;
        if (block.type === 'heading' || block.type === 'paragraph' || block.type === 'callout') {
            const text = (block.runs || []).map(r => r?.text || '').join('').trim();
            if (text) lines.push(text);
        } else if (block.type === 'list') {
            (block.items || []).forEach((item, idx) => {
                const text = (item || []).map(r => r?.text || '').join('').trim();
                if (text) lines.push(block.ordered ? `${idx + 1}. ${text}` : `• ${text}`);
            });
        } else if (block.type === 'divider') {
            lines.push('---');
        } else if (block.type === 'image' && block.caption) {
            lines.push(`[图片: ${String(block.caption).trim()}]`);
        }
    }
    return lines.join('\n\n').trim();
}

export function validateAnnouncementFeedStructure(feed) {
    if (!feed || typeof feed !== 'object') return { ok: false, error: 'invalid_feed_object' };
    if (feed.schemaVersion !== 1) return { ok: false, error: 'unsupported_feed_schema' };
    if (feed.appId !== TINGYU_APP_ID) return { ok: false, error: 'app_id_mismatch' };
    if (feed.channel !== 'public' && feed.channel !== 'private_beta') return { ok: false, error: 'invalid_feed_channel' };
    if (!Number.isInteger(feed.feedRevision) || feed.feedRevision < 1) return { ok: false, error: 'invalid_feed_revision' };
    if (!Number.isInteger(feed.publishedAtEpochMs) || feed.publishedAtEpochMs <= 0) return { ok: false, error: 'invalid_feed_published_at' };
    if (!Number.isInteger(feed.expiresAtEpochMs) || feed.expiresAtEpochMs <= feed.publishedAtEpochMs) return { ok: false, error: 'invalid_feed_expires_at' };
    if (!Array.isArray(feed.items)) return { ok: false, error: 'invalid_feed_items' };
    for (const item of feed.items) {
        if (!item || typeof item.id !== 'string' || !item.id.trim()) return { ok: false, error: 'invalid_announcement_id' };
        if (typeof item.title !== 'string' || !item.title.trim()) return { ok: false, error: 'invalid_announcement_title' };
        const rc = validateRichTextDoc(item.richContent);
        if (!rc.ok) return { ok: false, error: `invalid_announcement_rich_content:${rc.error}` };
    }
    if (feed.signatureAlgorithm !== UPDATE_SIGNATURE_ALGORITHM) return { ok: false, error: 'unsupported_signature_algorithm' };
    if (typeof feed.keyId !== 'string' || !feed.keyId.trim()) return { ok: false, error: 'missing_key_id' };
    if (typeof feed.signature !== 'string' || feed.signature.length < 64) return { ok: false, error: 'missing_signature' };
    return { ok: true };
}

export async function signAnnouncementFeed(unsignedFeed, privateKeyJwk, keyId) {
    const draft = { ...unsignedFeed, signatureAlgorithm: UPDATE_SIGNATURE_ALGORITHM, keyId };
    delete draft.signature;
    const canonical = canonicalizeManifestForSigning(draft);
    const key = await crypto.subtle.importKey('jwk', privateKeyJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const p1363Sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(canonical));
    const signedFeed = { ...draft, signature: bytesToBase64(p1363ToDer(new Uint8Array(p1363Sig))) };
    const check = validateAnnouncementFeedStructure(signedFeed);
    if (!check.ok) throw new Error(`announcement_feed_validation_failed:${check.error}`);
    return signedFeed;
}

export async function verifyAnnouncementFeed(feed, trustedSpkiByKeyId) {
    const structCheck = validateAnnouncementFeedStructure(feed);
    if (!structCheck.ok) return structCheck;
    const spkiBase64 = trustedSpkiByKeyId?.[feed.keyId];
    if (!spkiBase64) return { ok: false, error: 'untrusted_key_id' };
    try {
        const key = await crypto.subtle.importKey('spki', base64ToBytes(spkiBase64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
        const valid = await crypto.subtle.verify(
            { name: 'ECDSA', hash: 'SHA-256' },
            key,
            derToP1363(base64ToBytes(feed.signature)),
            new TextEncoder().encode(canonicalizeManifestForSigning(feed)),
        );
        return valid ? { ok: true } : { ok: false, error: 'invalid_signature' };
    } catch {
        return { ok: false, error: 'signature_verification_error' };
    }
}
