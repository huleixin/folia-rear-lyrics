import { p1363ToDer } from '../../shared/updateProtocol.mjs';
import { json, hash, equal, signed, verified, identity, limitedJson } from './security.mjs';
import { authenticateProDevice, formatProEntitlementSnapshot } from './proCards.mjs';
import { validateStage, sha, MAX_ZIP, ID } from './stage-workshop-format.mjs';
import { appendAuditLog } from './releases.mjs';

// Production Stage Workshop routes for stable Android clients (Option B: Unified Pro only).
// Reuses tingyu-feedback-api, tingyu-feedback-db (DB), and tingyu-feedback (LOGS_BUCKET).
const P = '/api/stage-workshop/stable';
const A = '/api/admin/stage-workshop/stable';
const ALLOWED_HOSTS = new Set(['feedback.20262000.xyz', 'tingyu-feedback-api.2473297053.workers.dev']);
const SHA_HEX = /^[a-f0-9]{64}$/;
const CATALOG_REFRESH_MS = 6 * 3600_000;
const CATALOG_TTL_MS = 24 * 3600_000;
const NO_STORE = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

const fail = (error, status = 400) => json({ error }, status, NO_STORE);
const toB64 = bytes => {
    let raw = '';
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i += 8192) raw += String.fromCharCode(...arr.subarray(i, i + 8192));
    return btoa(raw);
};

export function stageWorkshopStableConfigured(env) {
    return Boolean(env.WORKSHOP_STABLE_SIGNING_PKCS8 && env.WORKSHOP_STABLE_TICKET_SECRET && env.DB && env.LOGS_BUCKET);
}

function allowedPublicOrigin(url, env) {
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash) return false;
    if (ALLOWED_HOSTS.has(url.hostname)) return true;
    return env.WORKSHOP_STABLE_ALLOW_TEST_ORIGIN === 'true' && url.hostname === 'test.invalid';
}

function validateStaticWebp(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.length < 20 || bytes.length > 24 * 1024) throw Error('preview_size');
    const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u32 = i => d.getUint32(i, true);
    const tag = i => String.fromCharCode(...bytes.subarray(i, i + 4));
    const u24 = i => bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16);
    if (tag(0) !== 'RIFF' || tag(8) !== 'WEBP' || u32(4) !== bytes.length - 8) throw Error('preview_riff');
    let pos = 12, extended = false, alpha = false, image = false;
    while (pos < bytes.length) {
        if (pos + 8 > bytes.length) throw Error('preview_chunk');
        const k = tag(pos), n = u32(pos + 4), x = pos + 8, end = x + n;
        if (n < 1 || end > bytes.length || end + (n & 1) > bytes.length || ((n & 1) && bytes[end] !== 0)) throw Error('preview_chunk');
        if (k === 'VP8X') {
            if (pos !== 12 || extended || image || n !== 10 || (bytes[x] & ~0x10) || bytes[x + 1] || bytes[x + 2] || bytes[x + 3] || u24(x + 4) !== 319 || u24(x + 7) !== 199) {
                throw Error('preview_extended');
            }
            extended = true;
        } else if (k === 'ALPH') {
            if (!extended || !(bytes[20] & 0x10) || alpha || image) throw Error('preview_alpha');
            alpha = true;
        } else if (k === 'VP8 ') {
            if (image || n < 10 || (bytes[x] & 1) || bytes[x + 3] !== 0x9d || bytes[x + 4] !== 1 || bytes[x + 5] !== 0x2a ||
                (d.getUint16(x + 6, true) & 0x3fff) !== 320 || (d.getUint16(x + 8, true) & 0x3fff) !== 200) {
                throw Error('preview_dimensions');
            }
            image = true;
        } else if (k === 'VP8L') {
            if (image || alpha || n < 5 || bytes[x] !== 0x2f) throw Error('preview_lossless');
            const bits = u32(x + 1);
            if ((bits & 0x3fff) !== 319 || ((bits >>> 14) & 0x3fff) !== 199 || (bits >>> 29) !== 0) throw Error('preview_dimensions');
            image = true;
        } else throw Error('preview_type');
        pos = end + (n & 1);
    }
    if (!image || pos !== bytes.length) throw Error('preview_image');
    return true;
}

async function signCatalogEnvelope(payload, pkcs8Base64) {
    const derBytes = Uint8Array.from(atob(pkcs8Base64), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('pkcs8', derBytes, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
    const p1363Sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, payloadBytes));
    return { payload: toB64(payloadBytes), signature: toB64(p1363ToDer(p1363Sig)) };
}

async function readBoundedBytes(req, maxBytes) {
    const reader = req.body?.getReader();
    if (!reader) throw Error('empty');
    let total = 0;
    const chunks = [];
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            total += value.length;
            if (total > maxBytes) {
                await reader.cancel();
                throw Error('too_large');
            }
            chunks.push(value);
        }
        const out = new Uint8Array(total);
        let offset = 0;
        for (const c of chunks) { out.set(c, offset); offset += c.length; }
        return out;
    } finally {
        reader.releaseLock();
    }
}

function stableObjectKey(id, versionCode, digest) {
    return `stage-workshop/stable/v1/${id}/${versionCode}/${digest}.zip`;
}

function hasUnifiedProWorkshopEntitlement(entitlement, now) {
    if (!entitlement || entitlement.isInternalTester !== false) return false;
    if (entitlement.entitlementSource !== 'paid_pro' || entitlement.hifiSource !== 'full_pro') return false;
    if (entitlement.isPro !== true || entitlement.hifiProActive !== true) return false;
    const soundActive = entitlement.isLifetime === true || entitlement.proExpiresAt > now;
    const hifiActive = entitlement.hifiIsLifetime === true || entitlement.hifiExpiresAt > now;
    return soundActive && hifiActive && entitlement.stageProEntitled === true;
}

async function readR2PackageBytes(env, row) {
    if (!row || !row.object_key?.startsWith('stage-workshop/stable/v1/')) return null;
    const obj = await env.LOGS_BUCKET.get(row.object_key);
    if (!obj) return null;
    const bytes = new Uint8Array(await obj.arrayBuffer());
    if (bytes.byteLength !== row.size_bytes || bytes.byteLength > MAX_ZIP) return null;
    if (await sha(bytes) !== row.sha256) return null;
    return bytes;
}

export async function routeStageWorkshopStable(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;
    if (!stageWorkshopStableConfigured(env)) return fail('stage_workshop_disabled', 503);

    if (p.startsWith(A + '/')) {
        if (req.headers.get('X-Tingyu-Product') !== 'android') return fail('product_mismatch', 403);
        const role = await identity(req, env);
        if (role !== 'admin') return fail('admin_required', role ? 403 : 401);

        if (p === A + '/package' && req.method === 'PUT') {
            try {
                const raw = await readBoundedBytes(req, MAX_ZIP);
                const parsed = await validateStage(raw);
                const m = parsed.manifest;
                if (![1, 2].includes(m.schemaVersion) || m.hostApi < 1 || m.hostApi > 2) return fail('not_approved_stage');
                if (m.access !== 'pro') return fail('pro_access_required');
                const mirror = String(req.headers.get('X-Mirror-Url') || '').trim();
                if (mirror) return fail('invalid_mirror_url');
                const old = await env.DB.prepare('SELECT * FROM workshop_stable_packages WHERE id=? AND version_code=?')
                    .bind(m.id, m.versionCode).first();
                if (old && old.sha256 !== parsed.sha256) return fail('immutable', 409);
                const key = stableObjectKey(m.id, m.versionCode, parsed.sha256);
                await env.LOGS_BUCKET.put(key, raw, { sha256: parsed.sha256, httpMetadata: { contentType: 'application/zip' } });
                const now = Date.now();
                await env.DB.batch([
                    env.DB.prepare(`INSERT INTO workshop_stable_packages
                        (id, version_code, manifest_json, sha256, size_bytes, object_key, mirror_url, status, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, '', 'live', ?)
                        ON CONFLICT(id, version_code) DO UPDATE SET mirror_url='', status='live'`)
                        .bind(m.id, m.versionCode, JSON.stringify(m), parsed.sha256, parsed.size, key, now),
                    env.DB.prepare('UPDATE workshop_stable_state SET sequence=sequence+1, issued_at=? WHERE id=1').bind(now),
                ]);
                await appendAuditLog(env, {
                    actorRole: role,
                    action: 'stage_workshop_stable_package_put',
                    channel: 'stable',
                    releaseId: m.id,
                    versionName: m.versionName || '',
                    versionCode: m.versionCode,
                    apkSha256: parsed.sha256,
                    detail: { size: parsed.size, access: m.access },
                });
                return json({ ok: true, id: m.id, versionCode: m.versionCode, sha256: parsed.sha256, size: parsed.size }, 201, NO_STORE);
            } catch (e) {
                return fail(e?.message || 'invalid_artifact');
            }
        }

        if (p === A + '/preview' && req.method === 'PUT') {
            try {
                const id = String(req.headers.get('X-Stage-ID') || '').trim();
                const versionCode = Number(req.headers.get('X-Stage-Version'));
                if (!ID.test(id) || !Number.isSafeInteger(versionCode) || versionCode < 1 || req.headers.get('Content-Type') !== 'image/webp') {
                    return fail('invalid_preview');
                }
                const pkg = await env.DB.prepare('SELECT id FROM workshop_stable_packages WHERE id=? AND version_code=?')
                    .bind(id, versionCode).first();
                if (!pkg) return fail('package_missing', 404);
                const bytes = await readBoundedBytes(req, 24 * 1024);
                validateStaticWebp(bytes);
                const digest = await sha(bytes);
                const encoded = toB64(bytes);
                const old = await env.DB.prepare('SELECT sha256 FROM workshop_stable_previews WHERE id=? AND version_code=?')
                    .bind(id, versionCode).first();
                if (old && old.sha256 !== digest) return fail('preview_immutable', 409);
                const now = Date.now();
                await env.DB.batch([
                    env.DB.prepare('INSERT OR IGNORE INTO workshop_stable_previews (id, version_code, sha256, base64, created_at) VALUES (?, ?, ?, ?, ?)')
                        .bind(id, versionCode, digest, encoded, now),
                    env.DB.prepare('UPDATE workshop_stable_state SET sequence=sequence+1, issued_at=? WHERE id=1').bind(now),
                ]);
                return json({ ok: true, id, versionCode, sha256: digest, size: bytes.length }, 200, NO_STORE);
            } catch (e) {
                return fail(e?.message || 'invalid_preview');
            }
        }

        if (p === A + '/activate' && req.method === 'POST') {
            let body;
            try { body = await limitedJson(req, 2048); } catch { return fail('invalid_json'); }
            if (body?.confirm !== true) return fail('confirmation_required');
            const rows = (await env.DB.prepare(`SELECT p.*, q.sha256 AS preview_sha, q.base64 FROM workshop_stable_packages p
                LEFT JOIN workshop_stable_previews q ON p.id=q.id AND p.version_code=q.version_code
                WHERE p.status='live' AND p.version_code=(SELECT MAX(x.version_code) FROM workshop_stable_packages x WHERE x.id=p.id AND x.status='live')`)
                .all()).results || [];
            if (!rows.length) return fail('stage_set_empty', 409);
            for (const row of rows) {
                let manifest;
                try { manifest = JSON.parse(row.manifest_json); } catch { return fail('package_integrity:' + row.id, 409); }
                if (manifest.access !== 'pro') return fail('pro_access_required:' + row.id, 409);
                const bytes = await readR2PackageBytes(env, row);
                if (!bytes) return fail('package_integrity:' + row.id, 409);
                if (row.base64) {
                    const pb = Uint8Array.from(atob(row.base64), c => c.charCodeAt(0));
                    validateStaticWebp(pb);
                    if (await sha(pb) !== row.preview_sha || toB64(pb) !== row.base64) return fail('preview_integrity:' + row.id, 409);
                }
            }
            const now = Date.now();
            await env.DB.prepare('UPDATE workshop_stable_state SET enabled=1, sequence=sequence+1, issued_at=? WHERE id=1').bind(now).run();
            await appendAuditLog(env, {
                actorRole: role,
                action: 'stage_workshop_stable_activate',
                channel: 'stable',
                releaseId: 'stage-workshop-stable',
                detail: { stageCount: rows.length, issuedAt: now },
            });
            return json({ ok: true, enabled: true, stageCount: rows.length, sequenceUpdatedAt: now }, 200, NO_STORE);
        }

        if (p === A + '/deactivate' && req.method === 'POST') {
            let body;
            try { body = await limitedJson(req, 2048); } catch { return fail('invalid_json'); }
            if (body?.confirm !== true) return fail('confirmation_required');
            const reason = String(body.reason || '').trim().slice(0, 200);
            const prev = await env.DB.prepare('SELECT enabled, sequence FROM workshop_stable_state WHERE id=1').first();
            const now = Date.now();
            await env.DB.prepare('UPDATE workshop_stable_state SET enabled=0, sequence=sequence+1, issued_at=? WHERE id=1').bind(now).run();
            await appendAuditLog(env, {
                actorRole: role,
                action: 'stage_workshop_stable_deactivate',
                channel: 'stable',
                releaseId: 'stage-workshop-stable',
                detail: { previousEnabled: prev?.enabled === 1, reason, issuedAt: now },
            });
            return json({ ok: true, enabled: false, sequenceUpdatedAt: now }, 200, NO_STORE);
        }

        if (p === A + '/retire' && req.method === 'POST') {
            let body;
            try { body = await limitedJson(req, 2048); } catch { return fail('invalid_json'); }
            if (body?.confirm !== true) return fail('confirmation_required');
            const targetAccess = body.access === 'free' ? 'free' : '';
            const targetId = String(body.id || '').trim();
            const targetVersion = body.versionCode == null ? null : Number(body.versionCode);
            if (!targetAccess && (!ID.test(targetId) || !Number.isSafeInteger(targetVersion) || targetVersion < 1)) {
                return fail('invalid_retire_target');
            }
            const state = await env.DB.prepare('SELECT enabled FROM workshop_stable_state WHERE id=1').first();
            const liveRows = (await env.DB.prepare("SELECT id, version_code, manifest_json FROM workshop_stable_packages WHERE status='live'").all()).results || [];
            const matched = liveRows.filter(row => {
                if (targetAccess === 'free') {
                    try { return JSON.parse(row.manifest_json).access !== 'pro'; } catch { return true; }
                }
                return row.id === targetId && row.version_code === targetVersion;
            });
            if (!matched.length) {
                return json({ ok: true, retiredCount: 0, retired: [], sequenceUpdatedAt: Date.now() }, 200, NO_STORE);
            }
            const remainingLiveCount = liveRows.length - matched.length;
            if (state?.enabled === 1 && remainingLiveCount === 0 && body.forceDeactivate !== true) {
                return fail('empty_catalog_while_active', 409);
            }
            const now = Date.now();
            const stmts = matched.map(row =>
                env.DB.prepare("UPDATE workshop_stable_packages SET status='retired', mirror_url='' WHERE id=? AND version_code=?")
                    .bind(row.id, row.version_code),
            );
            if (remainingLiveCount === 0 && body.forceDeactivate === true) {
                stmts.push(env.DB.prepare('UPDATE workshop_stable_state SET enabled=0, sequence=sequence+1, issued_at=? WHERE id=1').bind(now));
            } else {
                stmts.push(env.DB.prepare('UPDATE workshop_stable_state SET sequence=sequence+1, issued_at=? WHERE id=1').bind(now));
            }
            await env.DB.batch(stmts);
            const retired = matched.map(r => ({ id: r.id, versionCode: r.version_code }));
            await appendAuditLog(env, {
                actorRole: role,
                action: 'stage_workshop_stable_retire',
                channel: 'stable',
                releaseId: targetId || 'free-legacy',
                versionCode: targetVersion || 0,
                detail: { retired, remainingLiveCount, forceDeactivate: body.forceDeactivate === true },
            });
            return json({ ok: true, retiredCount: retired.length, retired, remainingLiveCount, sequenceUpdatedAt: now }, 200, NO_STORE);
        }

        return fail('not_found', 404);
    }

    if (!allowedPublicOrigin(url, env)) return fail('workshop_origin', 403);

    if (p === P + '/pro-ticket' && req.method === 'POST') {
        const raw = await req.text();
        const auth = await authenticateProDevice(req, env, p, raw);
        if (!auth.ok) return fail(auth.error, auth.status);
        const entitlement = formatProEntitlementSnapshot(auth.account, auth.now);
        if (entitlement.accountId !== auth.account.id || !hasUnifiedProWorkshopEntitlement(entitlement, auth.now)) {
            return fail('pro_grant_required', 403);
        }
        const id = String(auth.body?.id || '').trim();
        const v = Number(auth.body?.versionCode);
        if (!ID.test(id) || !Number.isSafeInteger(v) || v < 1) return fail('invalid_stage_request');
        const state = await env.DB.prepare('SELECT enabled FROM workshop_stable_state WHERE id=1').first();
        const row = state?.enabled === 1
            ? await env.DB.prepare("SELECT * FROM workshop_stable_packages WHERE id=? AND version_code=? AND status='live'").bind(id, v).first()
            : null;
        if (!row) return fail('not_available', 404);
        let manifest;
        try { manifest = JSON.parse(row.manifest_json); } catch { return fail('not_available', 404); }
        if (manifest.access !== 'pro') return fail('not_available', 404);
        const token = await signed(
            { kind: 'workshop-stable-stage-download', id, v, sha256: row.sha256, exp: Date.now() + 120_000 },
            env.WORKSHOP_STABLE_TICKET_SECRET,
        );
        return json({ token, expiresIn: 120 }, 200, NO_STORE);
    }

    if (req.method !== 'GET') return fail('method_not_allowed', 405);

    if (p === P + '/catalog') {
        const now = Date.now();
        await env.DB.prepare('UPDATE workshop_stable_state SET sequence=sequence+1, issued_at=? WHERE id=1 AND enabled=1 AND issued_at<?')
            .bind(now, now - CATALOG_REFRESH_MS).run();
        const state = await env.DB.prepare('SELECT * FROM workshop_stable_state WHERE id=1').first();
        if (!state || state.enabled !== 1) return fail('stage_workshop_disabled', 503);

        const rows = (await env.DB.prepare(`SELECT p.*, q.sha256 AS preview_sha, q.base64 FROM workshop_stable_packages p
            LEFT JOIN workshop_stable_previews q ON p.id=q.id AND p.version_code=q.version_code
            WHERE p.status='live' AND p.version_code=(SELECT MAX(x.version_code) FROM workshop_stable_packages x WHERE x.id=p.id AND x.status='live')
            ORDER BY p.id`).all()).results || [];

        const entries = [];
        for (const r of rows) {
            if (!ID.test(r.id) || !SHA_HEX.test(r.sha256) || r.object_key !== stableObjectKey(r.id, r.version_code, r.sha256)) {
                return fail('catalogue_integrity', 503);
            }
            const manifest = JSON.parse(r.manifest_json);
            if (manifest.access !== 'pro' || manifest.id !== r.id || manifest.versionCode !== r.version_code) {
                return fail('catalogue_integrity', 503);
            }
            let preview;
            if (r.base64) {
                const pb = Uint8Array.from(atob(r.base64), c => c.charCodeAt(0));
                validateStaticWebp(pb);
                if (toB64(pb) !== r.base64 || await sha(pb) !== r.preview_sha) return fail('preview_integrity', 503);
                preview = { mime: 'image/webp', width: 320, height: 200, sha256: r.preview_sha, base64: r.base64 };
            }
            const downloadUrl = `${url.origin}${P}/packages/${encodeURIComponent(r.id)}/${r.version_code}`;
            entries.push({ manifest, downloadUrl, size: r.size_bytes, sha256: r.sha256, ...(preview ? { preview } : {}) });
        }

        const issuedAt = Number(state.issued_at || now);
        const payload = {
            schemaVersion: 1,
            sequence: Number(state.sequence),
            issuedAt,
            expiresAt: issuedAt + CATALOG_TTL_MS,
            channel: 'stable',
            entries,
            revoked: [],
        };
        const etag = '"' + await hash(JSON.stringify(payload)) + '"';
        if (req.headers.get('If-None-Match') === etag) {
            return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'private, max-age=60, must-revalidate' } });
        }
        const signedCatalog = await signCatalogEnvelope(payload, env.WORKSHOP_STABLE_SIGNING_PKCS8);
        if (JSON.stringify(signedCatalog).length > 384 * 1024) return fail('catalogue_size', 503);
        return json(signedCatalog, 200, { ETag: etag, 'Cache-Control': 'private, max-age=60, must-revalidate', 'X-Content-Type-Options': 'nosniff' });
    }

    const pkgMatch = /^\/packages\/([^/]+)\/(\d+)$/.exec(p.slice(P.length));
    if (pkgMatch) {
        let id;
        try { id = decodeURIComponent(pkgMatch[1]); } catch { return fail('not_found', 404); }
        const v = Number(pkgMatch[2]);
        if (!ID.test(id) || !Number.isSafeInteger(v) || v < 1) return fail('not_found', 404);
        const state = await env.DB.prepare('SELECT enabled FROM workshop_stable_state WHERE id=1').first();
        if (!state || state.enabled !== 1) return fail('stage_workshop_disabled', 503);
        const row = await env.DB.prepare("SELECT * FROM workshop_stable_packages WHERE id=? AND version_code=? AND status='live'")
            .bind(id, v).first();
        if (!row || row.object_key !== stableObjectKey(id, v, row.sha256)) return fail('not_found', 404);
        let manifest;
        try { manifest = JSON.parse(row.manifest_json); } catch { return fail('artifact_integrity', 503); }
        if (manifest.access !== 'pro') return fail('pro_grant_required', 403);
        const rawToken = req.headers.get('Authorization')?.replace(/^Bearer /i, '').trim() || '';
        const ticket = await verified(rawToken, env.WORKSHOP_STABLE_TICKET_SECRET);
        if (ticket?.kind !== 'workshop-stable-stage-download' || ticket.id !== id || ticket.v !== v || ticket.sha256 !== row.sha256) {
            return fail('pro_grant_required', 403);
        }
        const bytes = await readR2PackageBytes(env, row);
        if (!bytes) return fail('artifact_integrity', 503);
        return new Response(bytes, {
            headers: {
                ...NO_STORE,
                'Content-Type': 'application/zip',
                'Content-Length': String(row.size_bytes),
                'X-Artifact-SHA256': row.sha256,
            },
        });
    }

    return fail('not_found', 404);
}
