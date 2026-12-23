import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify, createHash, randomUUID, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import worker from '../src/index.mjs';
import { hash } from '../src/security.mjs';
import { fixture, admin } from './harness.mjs';
import { redeemProCard, normalizeCardCode } from '../src/proCards.mjs';
import { createAdminProCardsBatch } from '../src/proAdmin.mjs';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

async function createSignedDevice(installId) {
    const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const spki = Buffer.from(await crypto.subtle.exportKey('spki', kp.publicKey)).toString('base64');
    async function signDer(payload) {
        const sigBytes = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(payload)));
        const derInt = b => {
            let i = 0; while (i < b.length - 1 && b[i] === 0) i++;
            const slice = b[i] & 0x80 ? Uint8Array.from([0, ...b.slice(i)]) : b.slice(i);
            return Uint8Array.from([0x02, slice.length, ...slice]);
        };
        const r = derInt(sigBytes.slice(0, 32)), s = derInt(sigBytes.slice(32));
        return Buffer.from([0x30, r.length + s.length, ...r, ...s]).toString('base64');
    }
    return {
        installId,
        spki,
        async redemption(code, redeemRequestId = randomUUID()) {
            const redeemProof = await signDer(`redeem|${installId}|${normalizeCardCode(code)}|${redeemRequestId}`);
            return new Request('https://feedback.20262000.xyz/api/pro/redeem', {
                method: 'POST', body: JSON.stringify({ code, installId, publicKeySpki: spki, redeemRequestId, redeemProof }),
            });
        },
        async signReq(path, bodyObj, deviceToken) {
            const raw = JSON.stringify({ ...bodyObj, installId });
            const ts = Date.now();
            const nonce = `n_${Math.random().toString(36).slice(2, 14)}`;
            const bodySha = await hash(raw);
            const canonical = `POST|${path}|${installId}|${ts}|${nonce}|${bodySha}`;
            return new Request(`https://feedback.20262000.xyz${path}`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Pro-Token': deviceToken,
                    'X-Pro-Timestamp': String(ts),
                    'X-Pro-Nonce': nonce,
                    'X-Pro-Signature': await signDer(canonical),
                },
                body: raw,
            });
        },
    };
}

const STABLE_ZIPS = [
    ['cloudy.huanjing', 2, 'C:/Users/DELL/tingyu-workshop-phase2/isolated-live-beta/packages-v2/cloudy.huanjing.zip', 'https://cnb.cool/tingyu-2026/releases/-/releases/download/stage-workshop-stable-v1/cloudy.huanjing-v2.zip', 'D:/tingyu/source/tingyu-repo/tingyu-android/third_party/workshop/previews/huanjing.webp'],
    ['zilux.pixel-journey', 2, 'C:/Users/DELL/tingyu-workshop-phase2/isolated-live-beta/packages-v2/zilux.pixel-journey.zip', 'https://cnb.cool/tingyu-2026/releases/-/releases/download/stage-workshop-stable-v1/zilux.pixel-journey-v2.zip', 'D:/tingyu/source/tingyu-repo/tingyu-android/third_party/workshop/previews/pixel-journey.webp'],
];

function setupWorkshopEnv(f) {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    f.env.WORKSHOP_STABLE_SIGNING_PKCS8 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
    f.env.WORKSHOP_STABLE_TICKET_SECRET = 'workshop-stable-test-ticket-secret-32-chars';
    f.env.WORKSHOP_STABLE_ALLOW_TEST_ORIGIN = 'true';
    return publicKey;
}

test('Stage Workshop stable fails closed before activation and serves signed catalog & R2 fallback after activation', async () => {
    const f = fixture();
    const pub = setupWorkshopEnv(f);

    const disabled = await f.call('/api/stage-workshop/stable/catalog');
    assert.equal(disabled.status, 503);
    assert.equal((await disabled.json()).error, 'stage_workshop_disabled');

    const [id, v, zipPath, mirrorUrl, webpPath] = STABLE_ZIPS[0];
    const zipBytes = readFileSync(zipPath);
    const webpBytes = readFileSync(webpPath);

    // Non-admin or wrong product header rejected
    const denyPkg = await f.call('/api/admin/stage-workshop/stable/package', {
        method: 'PUT',
        headers: { ...admin, 'X-Tingyu-Product': 'drive' },
        body: zipBytes,
    });
    assert.equal(denyPkg.status, 403);

    const up = await f.call('/api/admin/stage-workshop/stable/package', {
        method: 'PUT',
        headers: { ...admin, 'X-Tingyu-Product': 'android', 'X-Mirror-Url': mirrorUrl },
        body: zipBytes,
    });
    assert.equal(up.status, 201);
    const upJson = await up.json();
    assert.equal(upJson.id, 'ext:' + id);
    assert.equal(upJson.mirrorUrl, mirrorUrl);

    const upPrev = await f.call('/api/admin/stage-workshop/stable/preview', {
        method: 'PUT',
        headers: { ...admin, 'X-Tingyu-Product': 'android', 'X-Stage-ID': 'ext:' + id, 'X-Stage-Version': String(v), 'Content-Type': 'image/webp' },
        body: webpBytes,
    });
    assert.equal(upPrev.status, 200);

    const act = await f.call('/api/admin/stage-workshop/stable/activate', {
        method: 'POST',
        headers: { ...admin, 'X-Tingyu-Product': 'android', 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
    });
    assert.equal(act.status, 200);

    const res = await f.call('/api/stage-workshop/stable/catalog');
    assert.equal(res.status, 200);
    const etag = res.headers.get('etag');
    assert.ok(etag);
    const envBody = await res.json();
    const payloadBytes = Buffer.from(envBody.payload, 'base64');
    const sigBytes = Buffer.from(envBody.signature, 'base64');
    assert.equal(verify('sha256', payloadBytes, pub, sigBytes), true);
    const catalog = JSON.parse(payloadBytes.toString('utf8'));
    assert.equal(catalog.channel, 'stable');
    assert.equal(catalog.entries.length, 1);
    assert.equal(catalog.entries[0].downloadUrl, mirrorUrl);
    assert.equal(catalog.entries[0].manifest.id, 'ext:' + id);
    assert.equal(catalog.entries[0].preview.mime, 'image/webp');

    const notModified = await f.call('/api/stage-workshop/stable/catalog', { headers: { 'If-None-Match': etag } });
    assert.equal(notModified.status, 304);

    // Worker package endpoint also verifies SHA256 & serves bytes as backup/R2 source
    const pkgRes = await f.call('/api/stage-workshop/stable/packages/' + encodeURIComponent('ext:' + id) + '/' + v);
    assert.equal(pkgRes.status, 200);
    const downloaded = Buffer.from(await pkgRes.arrayBuffer());
    assert.equal(createHash('sha256').update(downloaded).digest('hex'), upJson.sha256);
    assert.equal(pkgRes.headers.get('x-artifact-sha256'), upJson.sha256);

    // Drive routes and existing Pro routes remain untouched
    const catalogPro = await (await f.call('/api/pro/products')).json();
    assert.deepEqual(Object.keys(catalogPro.groups), ['full', 'ai']);
});

test('Stage Workshop stable rejects foreign origin, non-unified Pro for pro-ticket, and grants pro-ticket to unified Pro', async () => {
    const f = fixture();
    setupWorkshopEnv(f);

    // Re-pack sweet-lyrics as pro fixture for access gating check or test denial
    const zipBytes = readFileSync(STABLE_ZIPS[1][2]);
    // Put a synthetic pro package directly? No, validateStage validates real structure; test pro-ticket gating via device auth
    const devFree = await createSignedDevice('00000000-0000-4000-8000-000000000001');
    // Redeem sound-only card -> must NOT qualify for full unified Pro workshop ticket
    const soundRes = await createAdminProCardsBatch(new Request('https://test.invalid', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'lifetime' }),
    }), f.env, 'admin');
    const soundCard = await soundRes.json();
    const soundAuth = await (await redeemProCard(await devFree.redemption(soundCard.codes[0]), f.env)).json();

    const deniedReq = await devFree.signReq('/api/stage-workshop/stable/pro-ticket', { id: 'ext:test.pro', versionCode: 1 }, soundAuth.deviceToken);
    const denied = await f.call('/api/stage-workshop/stable/pro-ticket', {
        method: 'POST',
        headers: deniedReq.headers,
        body: await deniedReq.text(),
    });
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).error, 'pro_grant_required');

    // Foreign host rejected
    const badHost = await worker.fetch(new Request('https://evil.invalid/api/stage-workshop/stable/catalog'), f.env);
    assert.equal(badHost.status, 403);
    assert.equal((await badHost.json()).error, 'workshop_origin');
    const fullRes = await createAdminProCardsBatch(new Request('https://test.invalid', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: 'full-life' }),
    }), f.env, 'admin');
    const fullCard = await fullRes.json();
    const devFull = await createSignedDevice('00000000-0000-4000-8000-000000000002');
    const fullAuth = await (await redeemProCard(await devFull.redemption(fullCard.codes[0]), f.env)).json();
    const signedReq = await devFull.signReq('/api/stage-workshop/stable/pro-ticket', { id: 'ext:' + STABLE_ZIPS[1][0], versionCode: 2 }, fullAuth.deviceToken);
    // Since package is not 'pro' (not yet uploaded/not pro), expect 404 not_available AFTER entitlement passed!
    const afterEntitled = await f.call('/api/stage-workshop/stable/pro-ticket', {
        method: 'POST', headers: signedReq.headers, body: await signedReq.text(),
    });
    assert.equal(afterEntitled.status, 404);
    assert.equal((await afterEntitled.json()).error, 'not_available');

    // Verify full Pro package upload + PoP pro-ticket issuance + authenticated binary download + invalid ticket 403
    const proStageJson = Buffer.from('{"renderer":"lyrics-geometry-v1","color":"#FFFFFF","accentColor":"#3366FF","backgroundColor":"#000000","shape":"circle"}');
    const proStageHash = createHash('sha256').update(proStageJson).digest('hex');
    const proManifestObj = {
        schemaVersion: 1, id: 'ext:test.prostage', versionCode: 1, versionName: '1.0.0', hostApi: 1, minAppVersionCode: 585,
        entryType: 'declarative-v1', entryPath: 'stage.json', targets: ['front'], backends: ['web'], access: 'pro',
        name: 'Pro Stage', description: 'Pro fixture', author: 'QA', sourceUrl: 'https://github.com/example/pro', license: 'MIT',
        sourceCommit: '1234567', reviewed: true,
        files: [{ path: 'stage.json', size: proStageJson.length, sha256: proStageHash }],
        settings: [{ id: 'scale', type: 'number', min: 0.5, max: 2, step: 0.1, default: 1 }],
        visual: { styles: ['minimal'], audioReactive: true },
        quality: ['normal'],
        changelog: 'pro test',
    };
    const proManifest = JSON.stringify(proManifestObj);
    const crc = (buf) => {
        let c = 0xffffffff;
        for (const b of buf) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
        return (c ^ 0xffffffff) >>> 0;
    };
    const makeZip = (entries) => {
        const chunks = [], centrals = [];
        let offset = 0;
        for (const [name, data] of entries) {
            const nb = Buffer.from(name, 'utf8'), c32 = crc(data);
            const lh = Buffer.alloc(30);
            lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt32LE(c32, 14);
            lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26);
            chunks.push(lh, nb, data);
            const ch = Buffer.alloc(46);
            ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6);
            ch.writeUInt32LE(c32, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24);
            ch.writeUInt16LE(nb.length, 28); ch.writeUInt32LE(offset, 42);
            centrals.push(ch, nb);
            offset += 30 + nb.length + data.length;
        }
        const cdSize = centrals.reduce((s, b) => s + b.length, 0);
        const eocd = Buffer.alloc(22);
        eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
        eocd.writeUInt32LE(cdSize, 12); eocd.writeUInt32LE(offset, 16);
        return Buffer.concat([...chunks, ...centrals, eocd]);
    };
    const proZip = makeZip([['manifest.json', Buffer.from(proManifest)], ['stage.json', proStageJson]]);
    const upPro = await f.call('/api/admin/stage-workshop/stable/package', {
        method: 'PUT', headers: { ...admin, 'X-Tingyu-Product': 'android' }, body: proZip,
    });
    const upProBody = await upPro.json();
    assert.equal(upPro.status, 201, JSON.stringify(upProBody));
    assert.equal((await f.call('/api/admin/stage-workshop/stable/activate', {
        method: 'POST', headers: { ...admin, 'X-Tingyu-Product': 'android', 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
    })).status, 200);

    const noTicket = await f.call('/api/stage-workshop/stable/packages/' + encodeURIComponent('ext:test.prostage') + '/1');
    assert.equal(noTicket.status, 403);
    assert.equal((await noTicket.json()).error, 'pro_grant_required');

    const proTicketReq = await devFull.signReq('/api/stage-workshop/stable/pro-ticket', { id: 'ext:test.prostage', versionCode: 1 }, fullAuth.deviceToken);
    const ticketRes = await f.call('/api/stage-workshop/stable/pro-ticket', {
        method: 'POST', headers: proTicketReq.headers, body: await proTicketReq.text(),
    });
    assert.equal(ticketRes.status, 200);
    const { token } = await ticketRes.json();
    assert.ok(token);

    const withTicket = await f.call('/api/stage-workshop/stable/packages/' + encodeURIComponent('ext:test.prostage') + '/1', {
        headers: { Authorization: 'Bearer ' + token },
    });
    assert.equal(withTicket.status, 200);
    assert.equal(createHash('sha256').update(Buffer.from(await withTicket.arrayBuffer())).digest('hex'), createHash('sha256').update(proZip).digest('hex'));
});
