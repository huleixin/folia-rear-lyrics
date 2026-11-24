import {
    TINGYU_APP_ID,
    ALLOWED_ANNOUNCEMENT_KINDS,
    ALLOWED_ANNOUNCEMENT_SCOPES,
    ALLOWED_ANNOUNCEMENT_FREQ_CAPS,
    ALLOWED_BUTTON_ACTIONS,
    validateRichTextDoc,
    richTextToPlainText,
    signAnnouncementFeed,
} from '../../shared/updateProtocol.mjs';
import { scrubText } from '../../src/services/feedback/schema.mjs';
import { json, limitedJson, hash, ipKey, rate, signed, verified } from './security.mjs';
import { appendAuditLog, getSigningCredentials } from './releases.mjs';

// feedback-server/src/announcements.mjs
// 听屿独立运营公告系统：富文本校验、ECDSA-P256 公告 Feed 签名、R2 图片托管、匿名聚合统计与 CNB 双节点同步状态管理。

const CNB_RAW_BASE = 'https://cnb.cool/tingyu-2026/releases/-/git/raw/main';
const CF_PRIMARY = 'https://feedback.20262000.xyz';
const PRIVATE_IMAGE_PATH = 'beta-vault/announcement-images/';
const PRIVATE_SCOPES = new Set(['private_beta', 'specific_beta_devices']);
const DEVICE_ID = /^dev-[a-zA-Z0-9_-]{6,32}$/;
const FEED_TTL_MS = 30 * 86400_000;
const PUBLIC_CACHE_MS = 20_000;
const publicFeedCache = new WeakMap();
const MAX_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MiB max per image (compressed or lossless QR)
const ALLOWED_IMAGE_TYPES = new Map([
    ['image/png', 'png'],
    ['image/jpeg', 'jpg'],
    ['image/webp', 'webp'],
]);

function parseJsonSafe(raw, fallback) {
    try { return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
}

function normalizeButton(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const label = scrubText(String(raw.label || '')).trim().slice(0, 40);
    const action = String(raw.action || 'close').trim();
    if (!label && !raw.action) return null;
    if (!label || !ALLOWED_BUTTON_ACTIONS.includes(action)) throw Error('invalid_button');
    const target = scrubText(String(raw.target || '')).trim().slice(0, 512);
    if (action === 'open_url' && !target.startsWith('https://')) {
        throw new Error('invalid_button_https_url');
    }
    if (action === 'open_route' && !['settings', 'support_coffee', 'support_group', 'announcement_center', 'local_music', 'update_check', 'effects_promo', 'effects'].includes(target)) {
        throw new Error('invalid_button_route');
    }
    return {
        label,
        action,
        target,
        qrAssetId: scrubText(String(raw.qrAssetId || '')).trim().slice(0, 64),
        qrCnbUrl: scrubText(String(raw.qrCnbUrl || '')).trim().slice(0, 512),
        qrCfUrl: scrubText(String(raw.qrCfUrl || '')).trim().slice(0, 512),
    };
}

function computeEffectiveStatus(row, now = Date.now()) {
    if (!row) return 'draft';
    if (row.status === 'draft' || row.status === 'withdrawn') return row.status;
    if (row.ends_at > 0 && row.ends_at <= now) return 'ended';
    if (row.starts_at > 0 && row.starts_at > now) return 'scheduled';
    return 'active';
}

function formatAnnouncementRow(row, metrics = null, now = Date.now()) {
    const primaryButton = normalizeButtonSafe(parseJsonSafe(row.primary_button_json, null));
    const secondaryButton = normalizeButtonSafe(parseJsonSafe(row.secondary_button_json, null));
    const richContent = parseJsonSafe(row.rich_content_json, { schemaVersion: 1, blocks: [] });
    return {
        id: row.id,
        revision: row.revision,
        title: row.title,
        summary: row.summary || richTextToPlainText(richContent).slice(0, 140),
        kind: row.kind,
        status: computeEffectiveStatus(row, now),
        rawStatus: row.status,
        richContent,
        scope: row.scope,
        minVersionCode: row.min_version_code || 0,
        maxVersionCode: row.max_version_code || 0,
        targetDeviceIds: parseJsonSafe(row.target_device_ids_json, []),
        frequencyCap: row.frequency_cap,
        notifyAgain: Boolean(row.notify_again),
        priority: row.priority,
        startsAtEpochMs: row.starts_at || 0,
        endsAtEpochMs: row.ends_at || 0,
        primaryButton,
        secondaryButton,
        cnbSyncStatus: row.cnb_sync_status,
        cnbSyncedAt: row.cnb_synced_at || 0,
        cnbSyncError: row.cnb_sync_error || '',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        publishedAt: row.published_at || 0,
        withdrawnAt: row.withdrawn_at || 0,
        metrics: metrics || { impressions: 0, uniqueDevices: 0, dismissCount: 0, primaryClicks: 0, secondaryClicks: 0, centerViews: 0 },
    };
}

function normalizeButtonSafe(raw) {
    try { return normalizeButton(raw); } catch { return null; }
}

function toFeedItem(row) {
    const richContent = parseJsonSafe(row.rich_content_json, { schemaVersion: 1, blocks: [] });
    return {
        id: row.id,
        revision: row.revision,
        title: row.title,
        summary: row.summary || richTextToPlainText(richContent).slice(0, 140),
        kind: row.kind,
        richContent,
        scope: row.scope,
        minVersionCode: row.min_version_code || 0,
        maxVersionCode: row.max_version_code || 0,
        targetDeviceIds: parseJsonSafe(row.target_device_ids_json, []),
        frequencyCap: row.frequency_cap,
        notifyAgain: Boolean(row.notify_again),
        priority: row.priority,
        startsAtEpochMs: row.starts_at || 0,
        endsAtEpochMs: row.ends_at || 0,
        publishedAtEpochMs: row.published_at || row.updated_at,
        primaryButton: normalizeButtonSafe(parseJsonSafe(row.primary_button_json, null)),
        secondaryButton: normalizeButtonSafe(parseJsonSafe(row.secondary_button_json, null)),
    };
}

/**
 * 重新签发 public 与 private_beta 两个通道的 ECDSA-P256 公告 Feed。
 * 严格隔离：public feed 绝不包含 private_beta / specific_beta_devices 公告！
 */
export async function rebuildAndSignAnnouncementFeeds(env, now = Date.now(), attempt = 0) {
    const signing = getSigningCredentials(env);
    if (!signing) return { ok: false, error: 'signing_key_not_configured' };

    const feedStates = (await env.DB.prepare('SELECT * FROM announcement_feed_state').all()).results;
    const previous = new Map(feedStates.map(row => [row.channel, row]));
    const allRows = (await env.DB.prepare(
        `SELECT * FROM announcements
         WHERE status IN ('active', 'scheduled')
         ORDER BY priority DESC, published_at DESC, updated_at DESC`,
    ).all()).results;

    const activeRows = allRows.filter(r => computeEffectiveStatus(r, now) !== 'ended');
    const publicItems = activeRows
        .filter(r => r.scope !== 'private_beta' && r.scope !== 'specific_beta_devices')
        .map(toFeedItem);
    const betaItems = activeRows
        .filter(r => r.scope !== 'stable')
        .map(toFeedItem);

    const results = {};
    const writes = [];
    for (const [channel, items] of [['public', publicItems], ['private_beta', betaItems]]) {
        const prev = previous.get(channel);
        const oldFeed = parseJsonSafe(prev?.signed_feed_json, null);
        if (oldFeed?.expiresAtEpochMs > now + 86400_000 && JSON.stringify(oldFeed.items) === JSON.stringify(items)) {
            results[channel] = { feed: oldFeed, cnb: prev.cnb_sync_status };
            continue;
        }
        const nextRev = Math.max((prev?.feed_revision || 0) + 1, now);
        const signedFeed = await signAnnouncementFeed({
            schemaVersion: 1, appId: TINGYU_APP_ID, channel, feedRevision: nextRev,
            publishedAtEpochMs: now, expiresAtEpochMs: now + FEED_TTL_MS, items,
        }, signing.privateKeyJwk, signing.keyId);
        const legacyRevision = prev?.feed_revision || 0;
        writes.push(env.DB.prepare(
            `INSERT INTO announcement_feed_state(channel, feed_revision, signed_feed_json, cnb_sync_status, updated_at)
             VALUES(?,?,?,'pending',?)
             ON CONFLICT(channel) DO UPDATE SET feed_revision=excluded.feed_revision,
               signed_feed_json=excluded.signed_feed_json, cnb_sync_status='pending', cnb_sync_error='', updated_at=excluded.updated_at
             WHERE announcement_feed_state.feed_revision=?`,
        ).bind(channel, nextRev, JSON.stringify(signedFeed), now, legacyRevision));
        results[channel] = { feed: signedFeed, cnb: 'pending' };
    }
    if (writes.length && (await env.DB.batch(writes)).some(result => !result.meta?.changes)) {
        if (attempt >= 3) throw Error('announcement_feed_conflict');
        return rebuildAndSignAnnouncementFeeds(env, Date.now(), attempt + 1);
    }
    if (writes.length) publicFeedCache.delete(env.DB);
    return { ok: true, feeds: results };
}

function visibleToDevice(item, deviceId) {
    return item.scope === 'all' || item.scope === 'version_range' || item.scope === 'private_beta'
        || (item.scope === 'specific_beta_devices' && item.targetDeviceIds?.includes(deviceId));
}

async function privateImageLink(assetId, reference, deviceId, expires, env) {
    const ticket = await signed({ kind: 'announcement_image', assetId, ...reference, did: deviceId, exp: expires },
        env.FEEDBACK_ADMIN_TOKEN);
    return '/api/beta/announcements/images/' + encodeURIComponent(ticket);
}

function privateCnbImage(asset) {
    if (!asset?.encryption_key || !asset?.encryption_iv) return '';
    return CNB_RAW_BASE + '/' + PRIVATE_IMAGE_PATH + asset.filename + '.enc#ty-ann-v1='
        + asset.encryption_key + '.' + asset.encryption_iv;
}

export async function scopedBetaAnnouncementFeed(env, deviceId, baseFeed) {
    if (baseFeed === undefined) {
        const row = await env.DB.prepare("SELECT signed_feed_json FROM announcement_feed_state WHERE channel='private_beta'").first();
        baseFeed = parseJsonSafe(row?.signed_feed_json, null);
        if (baseFeed && baseFeed.expiresAtEpochMs <= Date.now()) {
            const fresh = await rebuildAndSignAnnouncementFeeds(env);
            if (!fresh.ok) throw Error(fresh.error);
            baseFeed = fresh.feeds.private_beta.feed;
        }
    }
    if (!baseFeed) return null;
    const signing = getSigningCredentials(env);
    if (!signing) throw Error('signing_key_not_configured');
    const items = [];
    for (const item of baseFeed.items.filter(item => visibleToDevice(item, deviceId))) {
        const blocks = [];
        for (const block of item.richContent.blocks) {
            if (block.type !== 'image' || !String(block.assetId).startsWith('img-private-')) {
                // Legacy private announcements used public images. Do not distribute those URLs.
                if (block.type !== 'image' || !PRIVATE_SCOPES.has(item.scope)) blocks.push(block);
                continue;
            }
            const path = await privateImageLink(block.assetId, { aid: item.id }, deviceId, baseFeed.expiresAtEpochMs, env);
            const asset = await env.DB.prepare('SELECT * FROM announcement_images WHERE id=?').bind(block.assetId).first();
            blocks.push({ ...block, cnbUrl: privateCnbImage(asset), cfUrl: CF_PRIMARY + path });
        }
        const copy = { ...item, richContent: { ...item.richContent, blocks },
            targetDeviceIds: item.scope === 'specific_beta_devices' ? [deviceId] : [] };
        for (const key of ['primaryButton', 'secondaryButton']) {
            const button = item[key];
            if (!PRIVATE_SCOPES.has(item.scope) || button?.action !== 'open_qr') continue;
            const assetId = button.qrAssetId;
            const path = String(assetId).startsWith('img-private-')
                ? await privateImageLink(assetId, { aid: item.id }, deviceId, baseFeed.expiresAtEpochMs, env) : '';
            const asset = path ? await env.DB.prepare('SELECT * FROM announcement_images WHERE id=?').bind(assetId).first() : null;
            copy[key] = { ...button, target: '', qrCnbUrl: privateCnbImage(asset), qrCfUrl: path ? CF_PRIMARY + path : '' };
        }
        items.push(copy);
    }
    return signAnnouncementFeed({ ...baseFeed, items }, signing.privateKeyJwk, signing.keyId);
}

export async function scopePrivateReleaseNotes(env, manifest, deviceId) {
    if (manifest?.channel !== 'private_beta' || !manifest.releaseId || !manifest.richNotes?.blocks?.some(
        block => block.type === 'image' && String(block.assetId).startsWith('img-private-'),
    )) return manifest;
    const blocks = [];
    for (const block of manifest.richNotes.blocks) {
        if (block.type !== 'image' || !String(block.assetId).startsWith('img-private-')) {
            blocks.push(block);
            continue;
        }
        const asset = await env.DB.prepare(
            "SELECT * FROM announcement_images WHERE id=? AND visibility='private_beta'",
        ).bind(block.assetId).first();
        if (!asset) continue;
        const path = await privateImageLink(block.assetId, { rid: manifest.releaseId }, deviceId, manifest.expiresAtEpochMs, env);
        blocks.push({ ...block, cnbUrl: privateCnbImage(asset), cfUrl: CF_PRIMARY + path });
    }
    return { ...manifest, richNotes: { ...manifest.richNotes, blocks } };
}

export async function listAnnouncementTargetDevices(env, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    try {
        const devices = (await env.DB.prepare(
            `SELECT id, role, note, device_model FROM beta_devices WHERE status='active'
               AND (expires_at=0 OR expires_at>?) ORDER BY role, activated_at DESC`,
        ).bind(Date.now()).all()).results;
        return json({ devices: devices.map(d => ({ id: d.id, role: d.role, note: d.note, deviceModel: d.device_model })) });
    } catch {
        return json({ error: 'beta_devices_unavailable' }, 503);
    }
}

export async function publicAnnouncementsFeed(req, env) {
    const rlKey = 'pubann:' + (await ipKey(req, env)) + ':' + Math.floor(Date.now() / 60_000);
    if (!(await rate(env, rlKey, 120, 120_000))) {
        return json({ error: 'rate_limit' }, 429);
    }
    const now = Date.now();
    let cached = publicFeedCache.get(env.DB);
    const hit = cached && cached.until > now;
    if (!hit) {
        const row = await env.DB.prepare('SELECT signed_feed_json FROM announcement_feed_state WHERE channel=?').bind('public').first();
        let feed = parseJsonSafe(row?.signed_feed_json, null);
        let raw = row?.signed_feed_json;
        if (!feed || feed.expiresAtEpochMs <= now) {
            const rebuilt = await rebuildAndSignAnnouncementFeeds(env);
            if (!rebuilt.ok) return json({ error: rebuilt.error }, 503);
            feed = rebuilt.feeds.public.feed;
            raw = JSON.stringify(feed);
        }
        cached = { raw, until: Math.min(now + PUBLIC_CACHE_MS, feed.expiresAtEpochMs) };
        publicFeedCache.set(env.DB, cached);
    }
    return new Response(cached.raw, {
        status: 200,
        headers: {
            'X-Tingyu-Announcement-Cache': hit ? 'hit' : 'miss',
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
        },
    });
}

async function imageResponse(env, row, isPublic = false) {
    if (!row) return json({ error: 'image_not_found' }, 404);
    const object = await env.LOGS_BUCKET.get(row.r2_key);
    if (!object) return json({ error: 'image_not_found' }, 404);
    return new Response(object.body, { headers: {
        'Content-Type': row.mime_type,
        'Cache-Control': isPublic ? 'public, max-age=31536000, immutable' : 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
    } });
}

export async function publicAnnouncementImage(req, env, filename) {
    const row = await env.DB.prepare(
        "SELECT * FROM announcement_images WHERE filename=? AND visibility='public'",
    ).bind(filename).first();
    return imageResponse(env, row, true);
}

export async function adminAnnouncementImage(env, filename, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    return imageResponse(env, await env.DB.prepare('SELECT * FROM announcement_images WHERE filename=?').bind(filename).first());
}

export async function privateAnnouncementImage(env, ticket) {
    const grant = await verified(ticket, env.FEEDBACK_ADMIN_TOKEN);
    if (grant?.kind !== 'announcement_image' || !String(grant.assetId).startsWith('img-private-')) {
        return json({ error: 'image_not_found' }, 404);
    }
    const now = Date.now();
    if (grant.rid) {
        const row = await env.DB.prepare(
            "SELECT r.rich_notes_json FROM releases r JOIN beta_devices d ON d.id=? WHERE r.id=? AND r.channel='private_beta' AND r.status='published' AND d.status='active' AND (d.expires_at=0 OR d.expires_at>?)",
        ).bind(grant.did, grant.rid, now).first();
        if (!parseJsonSafe(row?.rich_notes_json, null)?.blocks?.some(b => b.type === 'image' && b.assetId === grant.assetId)) {
            return json({ error: 'image_not_found' }, 404);
        }
    } else {
        const row = await env.DB.prepare(
            "SELECT a.* FROM announcements a JOIN beta_devices d ON d.id=? WHERE a.id=? AND d.status='active' AND (d.expires_at=0 OR d.expires_at>?)",
        ).bind(grant.did, grant.aid, now).first();
        if (!row || computeEffectiveStatus(row, now) !== 'active' || !PRIVATE_SCOPES.has(row.scope)) {
            return json({ error: 'image_not_found' }, 404);
        }
        const item = toFeedItem(row);
        if (!imageIds(item).has(grant.assetId) || !visibleToDevice(item, grant.did)) return json({ error: 'image_not_found' }, 404);
    }
    const image = await env.DB.prepare(
        "SELECT * FROM announcement_images WHERE id=? AND visibility='private_beta'",
    ).bind(grant.assetId).first();
    return imageResponse(env, image);
}

export async function recordAnnouncementMetric(req, env) {
    const ip = await ipKey(req, env);
    if (!(await rate(env, `annmet:${ip}:${Math.floor(Date.now() / 60_000)}`, 120, 120_000))) {
        return json({ error: 'rate_limit' }, 429);
    }
    const body = await limitedJson(req, 2048);
    const announcementId = String(body.announcementId || '').trim();
    const event = String(body.event || '').trim();
    const anonClientKey = String(body.anonKey || '').trim().slice(0, 64);
    if (!/^[a-zA-Z0-9_-]{4,64}$/.test(announcementId)) {
        return json({ error: 'invalid_announcement_id' }, 400);
    }
    if (!['impression', 'dismiss', 'primary_click', 'secondary_click', 'center_view'].includes(event)) {
        return json({ error: 'invalid_metric_event' }, 400);
    }

    const now = Date.now();
    const dayUtc = new Date(now).toISOString().slice(0, 10);
    const tracksUnique = event === 'impression' && anonClientKey !== '';
    const col = event === 'impression' ? 'impressions'
        : event === 'dismiss' ? 'dismiss_count'
        : event === 'primary_click' ? 'primary_clicks'
        : event === 'secondary_click' ? 'secondary_clicks'
        : 'center_views';
    const rollup = env.DB.prepare(
        `INSERT INTO announcement_metrics_daily(day_utc, announcement_id, ${col}, unique_devices)
         VALUES(?,?,1,${tracksUnique ? 'changes()' : '0'})
         ON CONFLICT(day_utc, announcement_id) DO UPDATE SET
           ${col} = announcement_metrics_daily.${col} + 1,
           unique_devices = announcement_metrics_daily.unique_devices + excluded.unique_devices`,
    ).bind(dayUtc, announcementId);
    if (tracksUnique) {
        const dedupKey = await hash(`${dayUtc}:${announcementId}:${anonClientKey}`);
        await env.DB.batch([
            env.DB.prepare('INSERT OR IGNORE INTO announcement_metric_dedup(dedup_key, expires_at) VALUES(?,?)')
                .bind(dedupKey, now + 36 * 3600_000),
            rollup,
        ]);
    } else {
        await rollup.run();
    }
    return json({ ok: true });
}

export async function pruneAnnouncementMetricKeys(env, now = Date.now()) {
    await env.DB.prepare('DELETE FROM announcement_metric_dedup WHERE expires_at < ?').bind(now).run();
}

export async function listAdminAnnouncements(env, role = 'admin') {
    const now = Date.now();
    const rows = (await env.DB.prepare(
        `SELECT * FROM announcements WHERE (?='admin' OR scope NOT IN ('private_beta','specific_beta_devices'))
         ORDER BY updated_at DESC LIMIT 100`,
    ).bind(role).all()).results;
    const metricRows = (await env.DB.prepare(
        `SELECT announcement_id,
                SUM(impressions) AS impressions,
                SUM(unique_devices) AS unique_devices,
                SUM(dismiss_count) AS dismiss_count,
                SUM(primary_clicks) AS primary_clicks,
                SUM(secondary_clicks) AS secondary_clicks,
                SUM(center_views) AS center_views
         FROM announcement_metrics_daily
         GROUP BY announcement_id`,
    ).all()).results;
    const metricMap = new Map(metricRows.map(m => [m.announcement_id, {
        impressions: Number(m.impressions || 0),
        uniqueDevices: Number(m.unique_devices || 0),
        dismissCount: Number(m.dismiss_count || 0),
        primaryClicks: Number(m.primary_clicks || 0),
        secondaryClicks: Number(m.secondary_clicks || 0),
        centerViews: Number(m.center_views || 0),
    }]));

    const feedStates = (await env.DB.prepare(
        'SELECT channel, feed_revision, cnb_sync_status, cnb_synced_at, cnb_sync_error, updated_at FROM announcement_feed_state',
    ).all()).results;

    const images = (await env.DB.prepare(
        `SELECT * FROM announcement_images WHERE (?='admin' OR visibility='public') ORDER BY created_at DESC LIMIT 60`,
    ).bind(role).all()).results;

    const cnbCloudAuthBlocked = (await env.DB.prepare(
        "SELECT value FROM settings WHERE key='announcement_cnb_auth_blocked'",
    ).first())?.value === '1';
    return json({
        items: rows.map(r => formatAnnouncementRow(r, metricMap.get(r.id), now)),
        feedStates,
        cnbCloudAuthBlocked,
        images: images.map(img => ({
            id: img.id,
            filename: img.filename,
            sha256: img.sha256,
            mimeType: img.mime_type,
            sizeBytes: img.size_bytes,
            width: img.width,
            height: img.height,
            isQr: Boolean(img.is_qr),
            cnbSynced: Boolean(img.cnb_synced),
            cnbUrl: img.visibility === 'public' ? CNB_RAW_BASE + '/' + img.cnb_path : '',
            cfUrl: '/api/' + (img.visibility === 'public' ? 'public' : 'admin') + '/announcements/images/' + img.filename,
            createdAt: img.created_at,
        })),
    });
}

function validateAnnouncementPayload(body) {
    if (!body || typeof body !== 'object') return { error: 'invalid_json' };
    const title = scrubText(String(body.title || '')).trim().slice(0, 120);
    if (!title) return { error: 'title_required' };
    const kind = String(body.kind || 'notice');
    if (!ALLOWED_ANNOUNCEMENT_KINDS.includes(kind)) return { error: 'invalid_kind' };
    const scope = String(body.scope ?? 'all');
    if (!ALLOWED_ANNOUNCEMENT_SCOPES.includes(scope)) return { error: 'invalid_scope' };
    const frequencyCap = String(body.frequencyCap || 'once_per_device');
    if (!ALLOWED_ANNOUNCEMENT_FREQ_CAPS.includes(frequencyCap)) return { error: 'invalid_frequency_cap' };
    const richCheck = validateRichTextDoc(body.richContent);
    if (!richCheck.ok) return { error: richCheck.error };

    if (scope === 'specific_beta_devices' && body.targetDeviceIds != null && !Array.isArray(body.targetDeviceIds)) return { error: 'invalid_target_beta_devices' };
    const targetDeviceIds = scope === 'specific_beta_devices' ? [...new Set(body.targetDeviceIds || [])] : [];
    if (targetDeviceIds.length > 50 || targetDeviceIds.some(id => typeof id !== 'string' || !DEVICE_ID.test(id))) {
        return { error: 'invalid_target_beta_devices' };
    }
    const minVersionCode = scope === 'version_range' ? Math.max(0, Number.parseInt(body.minVersionCode, 10) || 0) : 0;
    const maxVersionCode = scope === 'version_range' ? Math.max(0, Number.parseInt(body.maxVersionCode, 10) || 0) : 0;
    if (maxVersionCode && maxVersionCode < minVersionCode) return { error: 'invalid_version_range' };
    const priority = Math.min(1000, Math.max(1, Number.parseInt(body.priority, 10) || 100));
    const date = n => Number.isSafeInteger(n) && n > 0 && n <= 8.64e15 ? n : 0;
    const startsAt = date(body.startsAtEpochMs);
    const endsAt = date(body.endsAtEpochMs);
    if (endsAt && startsAt && endsAt <= startsAt) return { error: 'ends_at_must_exceed_starts_at' };

    try {
        const plain = richTextToPlainText(body.richContent);
        return { data: { title, kind, scope, frequencyCap, targetDeviceIds, minVersionCode, maxVersionCode, priority,
            startsAt, endsAt, notifyAgain: Boolean(body.notifyAgain), richContent: body.richContent,
            summary: scrubText(String(body.summary || '')).trim().slice(0, 180) || plain.slice(0, 140),
            primaryButton: normalizeButton(body.primaryButton), secondaryButton: normalizeButton(body.secondaryButton) } };
    } catch (err) { return { error: err.message }; }
}

function imageIds(item) {
    return new Set([
        ...item.richContent.blocks.filter(b => b.type === 'image').map(b => b.assetId).filter(Boolean),
        ...[item.primaryButton, item.secondaryButton].map(b => b?.qrAssetId).filter(Boolean),
    ]);
}

async function checkAnnouncementDistribution(env, d, now) {
    if (d.endsAt && d.endsAt <= now) return 'announcement_ended';
    if (d.scope === 'specific_beta_devices' && !d.targetDeviceIds.length) return 'target_beta_devices_required';
    if (d.scope === 'specific_beta_devices') {
        const slots = d.targetDeviceIds.map(() => '?').join(',');
        const { count } = await env.DB.prepare(
            `SELECT COUNT(*) AS count FROM beta_devices WHERE id IN (${slots}) AND status='active'
             AND (expires_at=0 OR expires_at>?)`,
        ).bind(...d.targetDeviceIds, Math.max(now, d.startsAt)).first();
        if (count !== d.targetDeviceIds.length) return 'invalid_target_beta_devices';
    }
    if (!richTextToPlainText(d.richContent) && !d.richContent.blocks.some(b => b.type === 'image')) return 'content_required';
    return null;
}

async function checkAndResolveImages(env, d) {
    const privateScope = PRIVATE_SCOPES.has(d.scope);
    const ids = [...imageIds(d)];
    const images = ids.length ? (await env.DB.prepare(
        'SELECT * FROM announcement_images WHERE id IN (' + ids.map(() => '?').join(',') + ')',
    ).bind(...ids).all()).results : [];
    const byId = new Map(images.map(img => [img.id, img]));
    for (const block of d.richContent.blocks.filter(b => b.type === 'image')) {
        const image = byId.get(block.assetId);
        if (!image) {
            if (privateScope || /\/api\/admin\/announcements\/images\//.test(block.cfUrl)) return 'announcement_image_scope_mismatch';
            continue;
        }
        const isPrivate = image.visibility === 'private_beta';
        if (isPrivate !== privateScope) return 'announcement_image_scope_mismatch';
        block.cnbUrl = isPrivate ? '' : `${CNB_RAW_BASE}/${image.cnb_path}`;
        block.cfUrl = `${CF_PRIMARY}/api/${isPrivate ? 'admin' : 'public'}/announcements/images/${image.filename}`;
        block.sha256 = image.sha256;
    }
    for (const button of [d.primaryButton, d.secondaryButton].filter(b => b?.action === 'open_qr')) {
        if (!button.target && !button.qrAssetId && !button.qrCnbUrl && !button.qrCfUrl) continue;
        const image = byId.get(button.qrAssetId) || await env.DB.prepare(
            'SELECT * FROM announcement_images WHERE filename=? OR id=?',
        ).bind(button.target, button.target).first();
        if (!image || (image.visibility === 'private_beta') !== privateScope) return 'announcement_image_scope_mismatch';
        button.qrAssetId = image.id;
        button.qrCnbUrl = privateScope ? '' : `${CNB_RAW_BASE}/${image.cnb_path}`;
        button.qrCfUrl = `${CF_PRIMARY}/api/${privateScope ? 'admin' : 'public'}/announcements/images/${image.filename}`;
    }
    return null;
}

async function saveResult(env, row, distributed, status = 200) {
    let distribution;
    if (distributed) {
        try {
            const result = await rebuildAndSignAnnouncementFeeds(env);
            if (result.ok) {
                const channels = row.scope === 'all' || row.scope === 'version_range'
                    ? ['public', 'private_beta'] : [PRIVATE_SCOPES.has(row.scope) ? 'private_beta' : 'public'];
                const states = channels.map(channel => result.feeds[channel].cnb);
                const cnb = states.includes('failed') ? 'failed' : states.every(state => state === 'synced') ? 'synced' : 'pending';
                distribution = { cloudflare: 'signed', cnb };
            } else distribution = { cloudflare: 'failed', cnb: 'pending' };
        } catch {
            distribution = { cloudflare: 'failed', cnb: 'pending' };
        }
    }
    return json({ ok: true, item: formatAnnouncementRow(row), ...(distribution && { distribution }) }, status);
}

export async function createAdminAnnouncement(req, env, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    return saveAdminAnnouncement(req, env, null, role);
}

/** 仅生成未发布态草稿，绝不未经管理员确认自动发送给全部用户 */
export async function createAnnouncementDraftItem(env, draftBody, role) {
    if (role !== 'admin') return { ok: false, status: 403, error: 'admin_required' };
    const safeReq = new Request('https://internal.local/api/admin/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draftBody, publishNow: false }),
    });
    const res = await saveAdminAnnouncement(safeReq, env, null, role);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.item) return { ok: false, status: res.status, error: data?.error || 'draft_failed' };
    return { ok: true, status: res.status, item: data.item };
}

export async function updateAdminAnnouncement(req, env, id, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    return saveAdminAnnouncement(req, env, id, role);
}

async function saveAdminAnnouncement(req, env, id, role) {
    const body = await limitedJson(req, 65536);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'invalid_json' }, 400);
    const existing = id ? await env.DB.prepare('SELECT * FROM announcements WHERE id=?').bind(id).first() : null;
    if (id && !existing) return json({ error: 'announcement_not_found' }, 404);
    if (existing && body.expectedUpdatedAt != null && body.expectedUpdatedAt !== existing.updated_at) {
        return json({ error: 'announcement_changed' }, 409);
    }
    const check = validateAnnouncementPayload({
        ...body, scope: body.scope ?? existing?.scope,
        targetDeviceIds: body.targetDeviceIds ?? parseJsonSafe(existing?.target_device_ids_json, []),
    });
    if (check.error) return json({ error: check.error }, 400);
    const d = check.data;
    const now = Math.max(Date.now(), (existing?.updated_at || 0) + 1);
    const requestId = typeof body.requestId === 'string' && /^[a-f0-9-]{36}$/i.test(body.requestId)
        ? body.requestId : crypto.randomUUID();
    id ||= 'ann-' + requestId;
    if (!existing) {
        const prior = await env.DB.prepare('SELECT * FROM announcements WHERE id=?').bind(id).first();
        if (prior) return saveResult(env, prior, ['active', 'scheduled'].includes(prior.status));
    }
    const distributed = Boolean(body.publishNow) || ['active', 'scheduled'].includes(existing?.status);
    const status = distributed ? (d.startsAt > now ? 'scheduled' : 'active') : existing?.status || 'draft';
    const error = (distributed ? await checkAnnouncementDistribution(env, d, now) : null) || await checkAndResolveImages(env, d);
    if (error) return json({ error }, 400);
    const revision = existing ? existing.revision + (d.notifyAgain && existing.published_at ? 1 : 0) : 1;
    const snapshotId = 'rev-' + crypto.randomUUID();
    const args = [
        revision, d.title, d.summary, d.kind, status, JSON.stringify(d.richContent),
        d.scope, d.minVersionCode, d.maxVersionCode, JSON.stringify(d.targetDeviceIds),
        d.frequencyCap, d.notifyAgain ? 1 : 0, d.priority, d.startsAt, d.endsAt,
        JSON.stringify(d.primaryButton || {}), JSON.stringify(d.secondaryButton || {}), PRIVATE_SCOPES.has(d.scope) ? 'private_only' : 'pending',
        now, existing?.published_at || (distributed ? now : 0),
    ];
    const write = existing ? env.DB.prepare(
        `UPDATE announcements SET revision=?, title=?, summary=?, kind=?, status=?, rich_content_json=?,
          scope=?, min_version_code=?, max_version_code=?, target_device_ids_json=?, frequency_cap=?, notify_again=?,
          priority=?, starts_at=?, ends_at=?, primary_button_json=?, secondary_button_json=?, cnb_sync_status=?,
          updated_at=?, published_at=?, withdrawn_at=0 WHERE id=? AND updated_at=?`,
    ).bind(...args, id, existing.updated_at) : env.DB.prepare(
        `INSERT OR IGNORE INTO announcements(revision,title,summary,kind,status,rich_content_json,scope,min_version_code,
          max_version_code,target_device_ids_json,frequency_cap,notify_again,priority,starts_at,ends_at,primary_button_json,
          secondary_button_json,cnb_sync_status,updated_at,published_at,id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).bind(...args, id, now);
    const [result] = await env.DB.batch([write, env.DB.prepare(
        `INSERT INTO announcement_revisions(id,announcement_id,revision,snapshot_json,actor_role,created_at)
         SELECT ?,id,revision,?,?,? FROM announcements WHERE id=? AND updated_at=? AND changes()=1`,
    ).bind(snapshotId, JSON.stringify({ ...d, status }), role, now, id, now)]);
    if (existing && !result.meta?.changes) return json({ error: 'announcement_changed' }, 409);
    const row = await env.DB.prepare('SELECT * FROM announcements WHERE id=?').bind(id).first();
    await appendAuditLog(env, { actorRole: role, action: existing ? 'announcement_update' : 'announcement_create',
        channel: row.scope, result: 'ok', detail: { id, status: row.status } }).catch(() => {});
    return saveResult(env, row, ['active', 'scheduled'].includes(row.status), existing || !result.meta?.changes ? 200 : 201);
}

export async function publishOrWithdrawAnnouncement(req, env, id, action, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const existing = await env.DB.prepare('SELECT * FROM announcements WHERE id=?').bind(id).first();
    if (!existing) return json({ error: 'announcement_not_found' }, 404);
    if (action === 'publish') {
        const item = formatAnnouncementRow(existing);
        return saveAdminAnnouncement(new Request(req.url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...item, notifyAgain: false, expectedUpdatedAt: existing.updated_at, publishNow: true }) }),
        env, id, role);
    }
    if (existing.status === 'withdrawn') return saveResult(env, existing, true);
    if (!['active','scheduled'].includes(existing.status)) return json({ error: 'invalid_action' }, 409);
    const now = Math.max(Date.now(), existing.updated_at + 1);
    const [result] = await env.DB.batch([
        env.DB.prepare("UPDATE announcements SET status='withdrawn', withdrawn_at=?, updated_at=? WHERE id=? AND updated_at=?")
            .bind(now, now, id, existing.updated_at),
        env.DB.prepare(`INSERT INTO announcement_revisions(id,announcement_id,revision,snapshot_json,actor_role,created_at)
            SELECT ?,id,revision,?,?,? FROM announcements WHERE id=? AND updated_at=? AND changes()=1`)
            .bind('rev-' + crypto.randomUUID(), JSON.stringify({ ...toFeedItem(existing), status: 'withdrawn' }), role, now, id, now),
    ]);
    if (!result.meta?.changes) return json({ error: 'announcement_changed' }, 409);
    await appendAuditLog(env, { actorRole: role, action: 'announcement_withdraw', channel: existing.scope,
        result: 'ok', detail: { id } }).catch(() => {});
    const updated = await env.DB.prepare('SELECT * FROM announcements WHERE id=?').bind(id).first();
    return saveResult(env, updated, true);
}

export async function deleteAdminAnnouncement(env, id, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const result = await env.DB.prepare("DELETE FROM announcements WHERE id=? AND status IN ('draft','withdrawn')").bind(id).run();
    if (result.meta?.changes) return json({ ok: true, deleted: id });
    const existing = await env.DB.prepare('SELECT status FROM announcements WHERE id=?').bind(id).first();
    return existing ? json({ error: 'withdraw_before_delete' }, 409) : json({ error: 'announcement_not_found' }, 404);
}

export async function uploadAnnouncementImage(req, env, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const mime = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    const ext = ALLOWED_IMAGE_TYPES.get(mime);
    if (!ext) return json({ error: 'unsupported_image_mime' }, 400);

    const reader = req.body?.getReader();
    const chunks = [];
    let length = 0;
    if (reader) {
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                length += value.byteLength;
                if (length > MAX_IMAGE_BYTES) {
                    await reader.cancel();
                    return json({ error: 'invalid_image_size' }, 400);
                }
                chunks.push(value);
            }
        } finally { reader.releaseLock(); }
    }
    const buf = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { buf.set(chunk, offset); offset += chunk.byteLength; }
    if (!buf.byteLength) {
        return json({ error: 'invalid_image_size' }, 400);
    }

    const png = buf[0] === 0x89 && String.fromCharCode(...buf.slice(1, 4)) === 'PNG';
    const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const webp = String.fromCharCode(...buf.slice(0, 4)) === 'RIFF' && String.fromCharCode(...buf.slice(8, 12)) === 'WEBP';
    if (!(mime === 'image/png' && png || mime === 'image/jpeg' && jpeg || mime === 'image/webp' && webp)) {
        return json({ error: 'invalid_image_data' }, 400);
    }
    const sha256 = await bytesSha256(buf);
    const isPrivate = req.headers.get('X-Image-Visibility') === 'private_beta';
    const visibility = isPrivate ? 'private_beta' : 'public';
    const filename = (isPrivate ? 'private-' + crypto.randomUUID() : sha256.slice(0, 24)) + '.' + ext;
    const r2Key = `ann-images/${filename}`;
    const cnbPath = isPrivate ? PRIVATE_IMAGE_PATH + filename + '.enc' : 'announcements/images/' + filename;
    const isQr = req.headers.get('X-Image-Is-Qr') === '1' ? 1 : 0;
    const width = Math.max(0, Number.parseInt(req.headers.get('X-Image-Width') || '0', 10) || 0);
    const height = Math.max(0, Number.parseInt(req.headers.get('X-Image-Height') || '0', 10) || 0);
    const now = Date.now();

    let secretKey = '', ivBase64 = '', cipherSha256 = '';
    if (isPrivate) {
        const keyBytes = crypto.getRandomValues(new Uint8Array(32));
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const aesKey = await crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt']);
        const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, buf);
        const toBase64Url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
        secretKey = toBase64Url(keyBytes);
        ivBase64 = toBase64Url(iv);
        cipherSha256 = await bytesSha256(cipher);
        await env.LOGS_BUCKET.put(r2Key + '.enc', cipher);
    }
    await env.LOGS_BUCKET.put(r2Key, buf, { httpMetadata: { contentType: mime } });
    const id = isPrivate ? 'img-' + filename : 'img-' + sha256.slice(0, 16);
    await env.DB.prepare(
        `INSERT INTO announcement_images(id, filename, r2_key, cnb_path, sha256, mime_type, size_bytes, width, height, is_qr, cnb_synced, created_at, visibility, encryption_key, encryption_iv, cipher_sha256)
         VALUES(?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?)
         ON CONFLICT(filename) DO UPDATE SET is_qr=excluded.is_qr, width=excluded.width, height=excluded.height`,
    ).bind(id, filename, r2Key, cnbPath, sha256, mime, buf.byteLength, width, height, isQr, now, visibility, secretKey, ivBase64, cipherSha256).run();

    return json({
        ok: true,
        id,
        filename,
        sha256,
        mimeType: mime,
        sizeBytes: buf.byteLength,
        width,
        height,
        isQr: Boolean(isQr),
        cnbUrl: isPrivate ? '' : CNB_RAW_BASE + '/' + cnbPath,
        cfUrl: '/api/' + (isPrivate ? 'admin' : 'public') + '/announcements/images/' + filename,
    }, 201);
}

async function bytesSha256(bytes) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
}

export async function adminEncryptedAnnouncementImage(env, filename, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const row = await env.DB.prepare(
        "SELECT r2_key FROM announcement_images WHERE filename=? AND visibility='private_beta'",
    ).bind(filename).first();
    return imageResponse(env, row && { r2_key: row.r2_key + '.enc', mime_type: 'application/octet-stream' });
}

export async function privateAnnouncementCnbImages(env, baseFeed, manifest) {
    const items = [...(baseFeed?.items || [])];
    if (manifest?.richNotes) items.push({ richContent: manifest.richNotes });
    const ids = [...new Set(items.flatMap(item => [...imageIds(item)]))]
        .filter(id => String(id).startsWith('img-private-'));
    const images = [];
    for (const id of ids) {
        const img = await env.DB.prepare(
            "SELECT filename,cnb_path,cipher_sha256 FROM announcement_images WHERE id=? AND visibility='private_beta'",
        ).bind(id).first();
        if (img?.cipher_sha256) images.push({ filename: img.filename, cnbPath: img.cnb_path, sha256: img.cipher_sha256 });
    }
    return images;
}

export async function getCnbAnnouncementSyncBundle(env, origin) {
    const publicFeedRow = await env.DB.prepare('SELECT signed_feed_json, feed_revision FROM announcement_feed_state WHERE channel=?').bind('public').first();
    const images = (await env.DB.prepare(
        "SELECT id, filename, cnb_path, sha256, mime_type, size_bytes, cnb_synced FROM announcement_images WHERE visibility='public' AND cnb_synced=0 LIMIT 30",
    ).all()).results;
    const stableHistory = (await env.DB.prepare(
        `SELECT id, channel, version_name, version_code, git_commit, release_notes, rich_notes_json, force_update, published_at
         FROM releases WHERE channel='stable' AND status='published'
         ORDER BY version_code DESC, published_at DESC LIMIT 30`,
    ).all()).results;
    const testingHistory = (await env.DB.prepare(
        `SELECT id, channel, version_name, version_code, git_commit, release_notes, rich_notes_json, force_update, published_at
         FROM releases WHERE channel='testing' AND status='published'
         ORDER BY version_code DESC, published_at DESC LIMIT 30`,
    ).all()).results;

    return json({
        publicFeed: parseJsonSafe(publicFeedRow?.signed_feed_json, null),
        feedRevision: publicFeedRow?.feed_revision || 0,
        images: images.map(img => ({
            id: img.id,
            filename: img.filename,
            cnbPath: img.cnb_path,
            sha256: img.sha256,
            fetchUrl: `${origin}/api/public/announcements/images/${img.filename}`,
        })),
        history: {
            stable: { channel: 'stable', items: stableHistory.map(formatHistoryItem) },
            testing: { channel: 'testing', items: testingHistory.map(formatHistoryItem) },
        },
    });
}

function formatHistoryItem(r) {
    return {
        id: r.id,
        channel: r.channel,
        versionName: r.version_name,
        versionCode: r.version_code,
        gitCommit: r.git_commit || '',
        releaseNotes: r.release_notes || '',
        richNotes: parseJsonSafe(r.rich_notes_json, null),
        forceUpdate: Boolean(r.force_update),
        publishedAtEpochMs: r.published_at || 0,
        publishedAt: r.published_at ? new Date(r.published_at).toISOString() : '',
    };
}

export async function recordAnnouncementCnbSync(req, env, role) {
    if (!['admin', 'prepare'].includes(role)) return json({ error: 'forbidden' }, 403);
    const body = await limitedJson(req, 8192);
    const now = Date.now();
    const ok = Boolean(body.ok);
    const status = ok ? 'synced' : 'failed';
    const channel = body.channel === 'private_beta' ? 'private_beta' : 'public';
    const result = await env.DB.prepare(
        `UPDATE announcement_feed_state SET cnb_sync_status=?, cnb_synced_at=CASE WHEN ?=1 THEN ? ELSE cnb_synced_at END,
         cnb_sync_error=? WHERE channel=? AND feed_revision=? AND (?=1 OR cnb_sync_status<>'synced')`,
    ).bind(status, ok ? 1 : 0, now, ok ? '' : body.error === 'cnb_repository_auth' ? 'cnb_repository_auth' : 'cnb_sync_failed', channel, body.feedRevision ?? 0, ok ? 1 : 0).run();
    if (!result.meta?.changes) return json({ error: 'announcement_sync_revision_changed' }, 409);

    if (channel === 'public' && ok && Array.isArray(body.syncedImageFilenames)) {
        for (const fn of body.syncedImageFilenames.slice(0, 50)) {
            await env.DB.prepare("UPDATE announcement_images SET cnb_synced=1 WHERE filename=? AND visibility='public'").bind(String(fn)).run();
        }
    }
    return json({ ok: true, status });
}
