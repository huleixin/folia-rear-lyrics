import { equal, json, limitedJson } from './security.mjs';
import { privateAnnouncementCnbImages, recordAnnouncementCnbSync, scopedBetaAnnouncementFeed } from './announcements.mjs';

const REF = 'deploy/announcement-sync';
const COOLDOWN_MS = 3 * 60_000;
const utf8 = new TextEncoder();

async function pendingFeeds(env) {
    return (await env.DB.prepare(
        "SELECT * FROM announcement_feed_state WHERE cnb_sync_status IN ('pending','failed') AND signed_feed_json<>''",
    ).all()).results;
}

async function markSyncAuthBlocked(env) {
    await env.DB.batch([
        env.DB.prepare("INSERT INTO settings(key,value) VALUES('announcement_cnb_auth_blocked','1') ON CONFLICT(key) DO UPDATE SET value='1'"),
        env.DB.prepare("UPDATE announcement_feed_state SET cnb_sync_status='failed',cnb_sync_error='cnb_repository_auth' WHERE cnb_sync_status<>'synced'"),
    ]);
}

export async function dispatchAnnouncementSync(env, retry = false) {
    const blocked = await env.DB.prepare("SELECT value FROM settings WHERE key='announcement_cnb_auth_blocked'").first();
    if (retry && blocked?.value === '1') {
        // Allow a deliberate verification after replacing the credential, using only the currently signed feed.
        await env.DB.prepare(
            "UPDATE announcement_feed_state SET cnb_sync_status='pending' WHERE channel='private_beta' AND cnb_sync_status='synced'",
        ).run();
    }
    const feeds = await pendingFeeds(env);
    if (!feeds.length) return 'synced';
    if (!env.GITHUB_DISPATCH_TOKEN || !env.PROMOTE_RUNNER_SECRET) return 'unconfigured';
    if (blocked?.value === '1' && !retry) {
        await env.DB.prepare(
            "UPDATE announcement_feed_state SET cnb_sync_status='failed',cnb_sync_error='cnb_repository_auth' WHERE cnb_sync_status='pending'",
        ).run();
        return 'auth_blocked';
    }

    const now = Date.now();
    const revisions = feeds.map(row => row.channel + ':' + row.feed_revision).sort().join(',');
    const lease = await env.DB.prepare(
        "INSERT INTO settings(key,value) VALUES('announcement_cnb_dispatch',?) " +
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE " +
        "COALESCE(json_extract(settings.value,'$.revisions'),'')<>? OR " +
        "COALESCE(json_extract(settings.value,'$.sentAt'),0)<? RETURNING value",
    ).bind(JSON.stringify({ revisions, sentAt: now }), revisions, now - (retry ? 25_000 : COOLDOWN_MS)).first();
    if (!lease) return 'queued';
    try {
        const repo = env.GITHUB_REPO || 'huleixin/folia-rear-lyrics';
        const response = await fetch('https://api.github.com/repos/' + repo + '/actions/workflows/promote-release.yml/dispatches', {
            method: 'POST',
            headers: {
                Authorization: 'Bearer ' + env.GITHUB_DISPATCH_TOKEN,
                Accept: 'application/vnd.github+json',
                'Content-Type': 'application/json',
                'User-Agent': 'Tingyu-Announcement-Sync',
            },
            body: JSON.stringify({ ref: REF, inputs: { job_id: 'announcement-' + now, mode: 'announcement_sync' } }),
            signal: AbortSignal.timeout(12000),
        });
        if (response.ok) return 'queued';
        throw Error('cnb_dispatch_failed');
    } catch {
        await env.DB.batch(feeds.map(row => env.DB.prepare(
            "UPDATE announcement_feed_state SET cnb_sync_status='failed',cnb_sync_error='cnb_dispatch_failed' WHERE channel=? AND feed_revision=? AND cnb_sync_status<>'synced'",
        ).bind(row.channel, row.feed_revision)));
        return 'failed';
    }
}

function base64(bytes) {
    return btoa(String.fromCharCode(...bytes));
}

async function encryptedEnvelope(device, feed) {
    const keys = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const spki = Uint8Array.from(atob(device.enc_public_key_spki), c => c.charCodeAt(0));
    const recipient = await crypto.subtle.importKey('spki', spki, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: recipient }, keys.privateKey, 256);
    const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({
        name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info: utf8.encode('tingyu-beta-vault-v1'),
    }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = utf8.encode(JSON.stringify({
        status: 'active', deviceId: device.id, role: device.role, note: device.note,
        expiresAtMs: device.expires_at || 0, generatedAtMs: Date.now(), announcementsFeed: feed,
    }));
    const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data));
    let binary = '';
    for (let offset = 0; offset < encrypted.length; offset += 8192) {
        binary += String.fromCharCode(...encrypted.subarray(offset, offset + 8192));
    }
    return {
        schemaVersion: 1, alg: 'ECDH-P256-HKDF-SHA256-AES-256-GCM',
        ephemeralPublicKeySpki: base64(new Uint8Array(await crypto.subtle.exportKey('spki', keys.publicKey))),
        ivB64: base64(iv), ciphertextWithTagB64: btoa(binary),
    };
}

async function buildBundle(env) {
    const feeds = await pendingFeeds(env);
    const files = {};
    const images = [];
    const revisions = {};
    let missingEncryptionKey = false;
    for (const row of feeds) {
        const feed = JSON.parse(row.signed_feed_json);
        revisions[row.channel] = row.feed_revision;
        if (row.channel === 'public') {
            files['announcements/public.json'] = feed;
            const entries = (await env.DB.prepare(
                "SELECT filename, cnb_path, sha256 FROM announcement_images WHERE visibility='public' AND cnb_synced=0",
            ).all()).results;
            images.push(...entries.map(x => ({ filename: x.filename, path: x.cnb_path, hash: x.sha256, channel: 'public' })));
            continue;
        }
        const devices = (await env.DB.prepare(
            'SELECT id, role, note, status, expires_at, enc_public_key_spki FROM beta_devices',
        ).all()).results;
        const now = Date.now();
        for (const device of devices) {
            const active = device.status === 'active' && (!device.expires_at || device.expires_at > now);
            if (active && !device.enc_public_key_spki) {
                missingEncryptionKey = true;
                continue;
            }
            const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(device.id)));
            const id = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
            files['beta-vault/announcement-envelopes/' + id + '.json'] = active
                ? await encryptedEnvelope(device, await scopedBetaAnnouncementFeed(env, device.id, feed))
                : { status: 'revoked', revokedAtMs: now };
        }
        const entries = await privateAnnouncementCnbImages(env, feed);
        images.push(...entries.map(x => ({ filename: x.filename, path: x.cnbPath, hash: x.sha256, channel: 'private_beta' })));
    }
    return json({ files, images, revisions, missingEncryptionKey });
}

export async function announcementRunner(req, env, action, filename) {
    if (!env.PROMOTE_RUNNER_SECRET || !(await equal(req.headers.get('Authorization'), 'Bearer ' + env.PROMOTE_RUNNER_SECRET))) {
        return json({ error: 'unauthorized' }, 401);
    }
    if (action === 'bundle' && req.method === 'GET') return buildBundle(env);
    if (action === 'report' && req.method === 'POST') {
        const body = await limitedJson(req.clone(), 8192);
        if (!body.ok && body.error === 'cnb_repository_auth') await markSyncAuthBlocked(env);
        const result = await recordAnnouncementCnbSync(req, env, 'admin');
        if (body.ok && result.ok) await env.DB.prepare("DELETE FROM settings WHERE key='announcement_cnb_auth_blocked'").run();
        return result;
    }
    if (action === 'image' && req.method === 'GET') {
        const row = await env.DB.prepare('SELECT r2_key,visibility FROM announcement_images WHERE filename=?').bind(filename).first();
        if (!row) return json({ error: 'image_not_found' }, 404);
        const object = await env.LOGS_BUCKET.get(row.r2_key + (row.visibility === 'private_beta' ? '.enc' : ''));
        return object ? new Response(object.body, { headers: { 'Cache-Control': 'no-store' } }) : json({ error: 'image_not_found' }, 404);
    }
    return json({ error: 'not_found' }, 404);
}
