import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify, createHash, randomUUID, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SECOND_BATCH_SCHEMAS, secondBatchSchema } from '../../shared/workshopSecondBatch.mjs';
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
        async betaHeaders(path,raw,token) {
            const ts=Date.now(),nonce=randomUUID(),bodySha=await hash(raw);
            return {'X-Beta-Token':token,'X-Beta-Timestamp':String(ts),'X-Beta-Nonce':nonce,'X-Beta-Signature':await signDer(`POST|${path}|${installId}|${ts}|${nonce}|${bodySha}`)};
        },
        async signReq(path, bodyObj, deviceToken) {
            const raw = JSON.stringify({ ...bodyObj, installId });
            const ts = Date.now();
            const nonce = randomUUID().replace(/-/g, "");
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

function crc32(buf) {
    let c = 0xffffffff;
    for (const b of buf) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
    return (c ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
    const chunks = [], centrals = [];
    let offset = 0;
    for (const [name, data] of entries) {
        const nb = Buffer.from(name, 'utf8'), c32 = crc32(data);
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
}

function makeStagePackage({ id = 'ext:test.prostage', versionCode = 1, access = 'pro', scene = null, manifestPatch = {} } = {}) {
    const stageJson = scene ? Buffer.from(JSON.stringify(scene)) : Buffer.from('{"renderer":"lyrics-geometry-v1","color":"#FFFFFF","accentColor":"#3366FF","backgroundColor":"#000000","shape":"circle"}');
    const stageHash = createHash('sha256').update(stageJson).digest('hex');
    const manifest = {
        schemaVersion: 1,
        id,
        versionCode,
        versionName: `1.0.${versionCode}`,
        hostApi: 1,
        minAppVersionCode: 595,
        entryType: 'declarative-v1',
        entryPath: 'stage.json',
        targets: ['front'],
        backends: ['web'],
        access,
        name: `Stage ${id}`,
        description: 'Workshop test fixture',
        author: 'QA',
        sourceUrl: 'https://github.com/huleixin/folia-rear-lyrics',
        license: 'AGPL-3.0',
        sourceCommit: '1234567',
        reviewed: true,
        files: [{ path: 'stage.json', size: stageJson.length, sha256: stageHash }],
        settings: [{ id: 'scale', type: 'number', min: 0.5, max: 2, step: 0.1, default: 1 }],
        visual: { styles: ['minimal'], audioReactive: true },
        quality: ['normal'],
        changelog: 'Option B Pro release',
        ...manifestPatch,
    };
    const zipBytes = makeZip([['manifest.json', Buffer.from(JSON.stringify(manifest))], ['stage.json', stageJson]]);
    return { manifest, zipBytes, sha256: createHash('sha256').update(zipBytes).digest('hex') };
}

function setupWorkshopEnv(f) {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    f.env.WORKSHOP_STABLE_SIGNING_PKCS8 = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
    f.env.WORKSHOP_STABLE_TICKET_SECRET = 'workshop-stable-test-ticket-secret-32-chars';
    f.env.WORKSHOP_STABLE_ALLOW_TEST_ORIGIN = 'true';
    const updKeys = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    f.env.UPDATE_SIGNING_PRIVATE_KEY_JWK = JSON.stringify({
        ...updKeys.privateKey.export({ format: 'jwk' }),
        kid: 'upd-test-1',
    });
    f.env.RELEASE_PUBLISH_SECRET = 'test-publish-secret-not-for-prod-12345';
    return publicKey;
}

const PREVIEW_WEBP = readFileSync(new URL('../../third_party/workshop/previews/huanjing.webp', import.meta.url));

test('Option B server rejects free or mirrored uploads, omits mirrors in catalog, and blocks anonymous downloads', async () => {
    const f = fixture();
    const pub = setupWorkshopEnv(f);

    const disabled = await f.call('/api/stage-workshop/stable/catalog');
    assert.equal(disabled.status, 503);
    assert.equal((await disabled.json()).error, 'stage_workshop_disabled');

    const freePkg = makeStagePackage({ id: 'ext:test.freepkg', versionCode: 1, access: 'free' });
    const proPkg = makeStagePackage({ id: 'ext:test.prostage', versionCode: 2, access: 'pro' });

    const denyFree = await f.call('/api/admin/stage-workshop/stable/package', {
        method: 'PUT',
        headers: { ...admin, 'X-Tingyu-Product': 'android' },
        body: freePkg.zipBytes,
    });
    assert.equal(denyFree.status, 400);
    assert.equal((await denyFree.json()).error, 'pro_access_required');

    const denyMirror = await f.call('/api/admin/stage-workshop/stable/package', {
        method: 'PUT',
        headers: {
            ...admin,
            'X-Tingyu-Product': 'android',
            'X-Mirror-Url': 'https://cnb.cool/tingyu-2026/releases/-/releases/download/stage-workshop-stable-v1/test.zip',
        },
        body: proPkg.zipBytes,
    });
    assert.equal(denyMirror.status, 400);
    assert.equal((await denyMirror.json()).error, 'invalid_mirror_url');

    const denyWrongProduct = await f.call('/api/admin/stage-workshop/stable/package', {
        method: 'PUT',
        headers: { ...admin, 'X-Tingyu-Product': 'drive' },
        body: proPkg.zipBytes,
    });
    assert.equal(denyWrongProduct.status, 403);

    const up = await f.call('/api/admin/stage-workshop/stable/package', {
        method: 'PUT',
        headers: { ...admin, 'X-Tingyu-Product': 'android' },
        body: proPkg.zipBytes,
    });
    assert.equal(up.status, 201);
    const upJson = await up.json();
    assert.equal(upJson.id, 'ext:test.prostage');
    assert.equal(upJson.sha256, proPkg.sha256);

    const upPrev = await f.call('/api/admin/stage-workshop/stable/preview', {
        method: 'PUT',
        headers: {
            ...admin,
            'X-Tingyu-Product': 'android',
            'X-Stage-ID': 'ext:test.prostage',
            'X-Stage-Version': '2',
            'Content-Type': 'image/webp',
        },
        body: PREVIEW_WEBP,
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
    assert.equal(catalog.entries[0].manifest.access, 'pro');
    assert.equal(catalog.entries[0].downloadUrl, 'https://test.invalid/api/stage-workshop/stable/packages/ext%3Atest.prostage/2');
    assert.equal(catalog.entries[0].preview.mime, 'image/webp');

    const notModified = await f.call('/api/stage-workshop/stable/catalog', { headers: { 'If-None-Match': etag } });
    assert.equal(notModified.status, 304);

    // Anonymous download on live package MUST fail 403
    const anonPkg = await f.call('/api/stage-workshop/stable/packages/' + encodeURIComponent('ext:test.prostage') + '/2');
    assert.equal(anonPkg.status, 403);
    assert.equal((await anonPkg.json()).error, 'pro_grant_required');

    // Foreign host rejected
    const badHost = await worker.fetch(new Request('https://evil.invalid/api/stage-workshop/stable/catalog'), f.env);
    assert.equal(badHost.status, 403);
    assert.equal((await badHost.json()).error, 'workshop_origin');

    // Seed update_policies so GET /api/public/update/stable returns 200 and verify announcements + update stay up while workshop is deactivated
    f.sql.prepare(`INSERT INTO update_policies (channel, policy_revision, policy_action, update_enabled, latest_version_name, latest_version_code, min_supported_version_code, release_id, signed_manifest_json, updated_at)
        VALUES ('stable', 1, 'normal', 1, '2.0.35', 594, 1, 'rel-stable-2.0.35-594', ?, ?)`)
        .run(JSON.stringify({ schemaVersion: 1, channel: 'stable', policyRevision: 1, updateEnabled: true }), Date.now());

    // Deactivate stops downloads immediately while keeping announcements, updates & Pro status healthy, and activate restores
    const deact = await f.call('/api/admin/stage-workshop/stable/deactivate', {
        method: 'POST',
        headers: { ...admin, 'X-Tingyu-Product': 'android', 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, reason: 'option_b_drill' }),
    });
    assert.equal(deact.status, 200);
    assert.equal((await deact.json()).enabled, false);
    assert.equal((await f.call('/api/stage-workshop/stable/catalog')).status, 503);
    assert.equal((await f.call('/api/stage-workshop/stable/packages/' + encodeURIComponent('ext:test.prostage') + '/2')).status, 503);
    assert.equal((await f.call('/api/public/update/stable')).status, 200);
    assert.equal((await f.call('/api/public/announcements')).status, 200);
    assert.equal((await f.call('/api/pro/products')).status, 200);

    const reactivate = await f.call('/api/admin/stage-workshop/stable/activate', {
        method: 'POST',
        headers: { ...admin, 'X-Tingyu-Product': 'android', 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
    });
    assert.equal(reactivate.status, 200);
    assert.equal((await f.call('/api/stage-workshop/stable/catalog')).status, 200);
});

test('Workshop enforces unified Pro entitlement matrix across single items, expired Pro, legacy full_pro, free retire, and release withdraw', async () => {
    const f = fixture();
    setupWorkshopEnv(f);

    const proPkg = makeStagePackage({ id: 'ext:test.prostage', versionCode: 3, access: 'pro' });
    await f.call('/api/admin/stage-workshop/stable/package', {
        method: 'PUT', headers: { ...admin, 'X-Tingyu-Product': 'android' }, body: proPkg.zipBytes,
    });
    assert.equal((await f.call('/api/admin/stage-workshop/stable/activate', {
        method: 'POST', headers: { ...admin, 'X-Tingyu-Product': 'android', 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true }),
    })).status, 200);

    // Seed a legacy 'free' v1 row (simulating upgrade from pre-Option-B D1) and verify anonymous GET is still 403 and /retire clears it
    const legacyFree = makeStagePackage({ id: 'ext:test.prostage', versionCode: 1, access: 'free' });
    f.sql.prepare(`INSERT INTO workshop_stable_packages (id, version_code, manifest_json, sha256, size_bytes, object_key, mirror_url, status, created_at) VALUES (?, ?, ?, ?, ?, ?, '', 'live', ?)`)
        .run('ext:test.prostage', 1, JSON.stringify(legacyFree.manifest), legacyFree.sha256, legacyFree.zipBytes.length,
            `stage-workshop/stable/v1/ext:test.prostage/1/${legacyFree.sha256}.zip`, Date.now());

    const legacyAnon = await f.call('/api/stage-workshop/stable/packages/' + encodeURIComponent('ext:test.prostage') + '/1');
    assert.equal(legacyAnon.status, 403);
    assert.equal((await legacyAnon.json()).error, 'pro_grant_required');

    const retireFree = await f.call('/api/admin/stage-workshop/stable/retire', {
        method: 'POST', headers: { ...admin, 'X-Tingyu-Product': 'android', 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: true, access: 'free' }),
    });
    assert.equal(retireFree.status, 200);
    const retireBody = await retireFree.json();
    assert.equal(retireBody.retiredCount, 1);
    assert.equal(retireBody.remainingLiveCount, 1);

    // Denied cards: sound_only, hifi_only, rear_only, internal_test (and standalone stage_lifetime issuance disabled)
    const deniedStageRes = await createAdminProCardsBatch(new Request('https://test.invalid', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'stage_lifetime' }),
    }), f.env, 'admin');
    assert.equal(deniedStageRes.status, 409);

    const deniedCardPayloads = [
        { cardType: 'lifetime' },
        { cardType: 'hifi_lifetime' },
        { cardType: 'rear_quality_lifetime' },
        { cardType: 'internal_test' }, { cardType: 'full_trial' },
    ];
    for (let i = 0; i < deniedCardPayloads.length; i++) {
        const res = await createAdminProCardsBatch(new Request('https://test.invalid', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(deniedCardPayloads[i]),
        }), f.env, 'admin');
        const card = await res.json();
        const dev = await createSignedDevice(`00000000-0000-4000-8000-00000000010${i}`);
        const auth = await (await redeemProCard(await dev.redemption(card.codes[0]), f.env)).json();
        const ticketReq = await dev.signReq('/api/stage-workshop/stable/pro-ticket', { id: 'ext:test.prostage', versionCode: 3 }, auth.deviceToken);
        const denied = await f.call('/api/stage-workshop/stable/pro-ticket', {
            method: 'POST', headers: ticketReq.headers, body: await ticketReq.text(),
        });
        assert.equal(auth.entitlement.unifiedProGrant.active, false);
        assert.equal(denied.status, 403, `Expected 403 for ${JSON.stringify(deniedCardPayloads[i])}`);
        assert.equal((await denied.json()).error, 'pro_grant_required');
    }

    // Sound Pro + Hi-Fi Pro bought separately (not unified Pro) must also stay denied
    const sCard = await (await createAdminProCardsBatch(new Request('https://test.invalid', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'lifetime' }),
    }), f.env, 'admin')).json();
    const hCard = await (await createAdminProCardsBatch(new Request('https://test.invalid', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'hifi_lifetime' }),
    }), f.env, 'admin')).json();
    const devSplit = await createSignedDevice('00000000-0000-4000-8000-000000000199');
    const splitAuth1 = await (await redeemProCard(await devSplit.redemption(sCard.codes[0]), f.env)).json();
    const splitAuth2 = await (await redeemProCard(await devSplit.redemption(hCard.codes[0]), f.env)).json();
    assert.equal(splitAuth2.entitlement.stageProEntitled, false);
    const splitReq = await devSplit.signReq('/api/stage-workshop/stable/pro-ticket', { id: 'ext:test.prostage', versionCode: 3 }, splitAuth1.deviceToken);
    assert.equal((await f.call('/api/stage-workshop/stable/pro-ticket', {
        method: 'POST', headers: splitReq.headers, body: await splitReq.text(),
    })).status, 403);

    // Unified Pro full-year -> allowed until expired -> then denied
    const yearCard = await (await createAdminProCardsBatch(new Request('https://test.invalid', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: 'full-year' }),
    }), f.env, 'admin')).json();
    const devYear = await createSignedDevice('00000000-0000-4000-8000-000000000201');
    const yearAuth = await (await redeemProCard(await devYear.redemption(yearCard.codes[0]), f.env)).json();
    const yrTicketReq = await devYear.signReq('/api/stage-workshop/stable/pro-ticket', { id: 'ext:test.prostage', versionCode: 3 }, yearAuth.deviceToken);
    const yrTicketRes = await f.call('/api/stage-workshop/stable/pro-ticket', {
        method: 'POST', headers: yrTicketReq.headers, body: await yrTicketReq.text(),
    });
    assert.equal(yrTicketRes.status, 200);
    const { token: yrToken } = await yrTicketRes.json();
    const dlYear = await f.call('/api/stage-workshop/stable/packages/' + encodeURIComponent('ext:test.prostage') + '/3', {
        headers: { Authorization: 'Bearer ' + yrToken },
    });
    assert.equal(dlYear.status, 200);
    assert.equal(dlYear.headers.get('cache-control'), 'private, no-store');
    assert.equal(createHash('sha256').update(Buffer.from(await dlYear.arrayBuffer())).digest('hex'), proPkg.sha256);

    // Expire unified Pro -> ticket denied
    const past = Date.now() - 60_000;
    f.sql.prepare('UPDATE pro_accounts SET pro_expires_at=?, hifi_expires_at=?, stage_pro_expires_at=? WHERE id=?')
        .run(past, past, past, yearAuth.entitlement.accountId);
    const expiredReq = await devYear.signReq('/api/stage-workshop/stable/pro-ticket', { id: 'ext:test.prostage', versionCode: 3 }, yearAuth.deviceToken);
    const expiredRes = await f.call('/api/stage-workshop/stable/pro-ticket', {
        method: 'POST', headers: expiredReq.headers, body: await expiredReq.text(),
    });
    assert.equal(expiredRes.status, 403);
    assert.equal((await expiredRes.json()).error, 'pro_grant_required');

    // Legacy full_pro combo -> allowed
    const fullCard = await (await createAdminProCardsBatch(new Request('https://test.invalid', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cardType: 'full_lifetime' }),
    }), f.env, 'admin')).json();
    const devLegacyFull = await createSignedDevice('00000000-0000-4000-8000-000000000202');
    const legacyAuth = await (await redeemProCard(await devLegacyFull.redemption(fullCard.codes[0]), f.env)).json();
    assert.equal(legacyAuth.entitlement.hifiSource, 'full_pro');
    const legacyReq = await devLegacyFull.signReq('/api/stage-workshop/stable/pro-ticket', { id: 'ext:test.prostage', versionCode: 3 }, legacyAuth.deviceToken);
    const legacyRes = await f.call('/api/stage-workshop/stable/pro-ticket', {
        method: 'POST', headers: legacyReq.headers, body: await legacyReq.text(),
    });
    assert.equal(legacyRes.status, 200);

    assert.deepEqual(legacyAuth.entitlement.unifiedProGrant, {
        active: true, lifetime: true, expiresAtMs: null, source: 'paid_full_pro',
    });
    // Isolated in-memory QA route: same actual authenticated account, same
    // PoP verifier, separate package record and ticket scope.
    Object.assign(f.env, {
        STAGE_WORKSHOP_MODE:'isolated-test', STAGE_WORKSHOP_SCOPE:'qa-only',
        STAGE_WORKSHOP_QA_SIGNING_PKCS8:f.env.WORKSHOP_STABLE_SIGNING_PKCS8,
        STAGE_WORKSHOP_QA_TICKET_SECRET:'workshop-qa-test-ticket-secret-1234567890',
        STAGE_WORKSHOP_QA_URL:'https://test.invalid/',
    });
    f.sql.exec("CREATE TABLE swqa_versions(id TEXT,version_code INTEGER,manifest TEXT,preview TEXT,review TEXT,state TEXT,sha256 TEXT)");
    f.sql.prepare("INSERT INTO swqa_versions VALUES(?,?,?,?,?,'test_live',?)")
        .run('ext:test.prostage',3,JSON.stringify(proPkg.manifest),'{}',null,proPkg.sha256);
    const ticketAndStatus = async (dev, token) => {
        const statusReq = await dev.signReq('/api/pro/status', {}, token);
        const status = await f.call('/api/pro/status', { method:'POST', headers:statusReq.headers, body:await statusReq.text() });
        const ticketReq = await dev.signReq('/api/stage-workshop/stable/pro-ticket', {id:'ext:test.prostage', versionCode:3}, token);
        const ticket = await f.call('/api/stage-workshop/stable/pro-ticket', {method:'POST', headers:ticketReq.headers, body:await ticketReq.text()});
        const qaReq = await dev.signReq('/api/stage-workshop/test/pro-ticket', {id:'ext:test.prostage', versionCode:3}, token);
        const qaTicket = await f.call('/api/stage-workshop/test/pro-ticket', {method:'POST', headers:qaReq.headers, body:await qaReq.text()});
        assert.equal(qaTicket.status, ticket.status, 'QA and stable must use identical authenticated grants: '+await qaTicket.text());
        return { status: status.status, body: await status.json(), ticket: ticket.status };
    };
    // Same account can be a tester and a genuine paying bundle owner. Tester
    // identity or even a later test-card redemption must not hide that purchase.
    const paidId = legacyAuth.entitlement.accountId;
    f.sql.prepare("UPDATE pro_accounts SET is_internal_tester=1 WHERE id=?").run(paidId);
    let state = await ticketAndStatus(devLegacyFull, legacyAuth.deviceToken);
    assert.equal(state.body.entitlement.isInternalTester, true);
    assert.equal(state.body.entitlement.unifiedProGrant.active, true);
    assert.equal(state.ticket, 200);
    const testCard = await (await createAdminProCardsBatch(new Request('https://test.invalid', {
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cardType:'internal_test'}),
    }),f.env,'admin')).json();
    const combined = await (await redeemProCard(await devLegacyFull.redemption(testCard.codes[0]),f.env)).json();
    assert.equal(combined.entitlement.hifiSource, 'internal_test');
    assert.equal(combined.entitlement.unifiedProGrant.lifetime, true);
    // Explicit revocation always wins over receipt and tester flags.
    f.sql.prepare("UPDATE pro_accounts SET hifi_pro_active=0 WHERE id=?").run(paidId);
    state = await ticketAndStatus(devLegacyFull, legacyAuth.deviceToken);
    assert.equal(state.body.entitlement.unifiedProGrant.active, false);
    assert.equal(state.ticket, 403);
    f.sql.prepare("UPDATE pro_accounts SET hifi_pro_active=1 WHERE id=?").run(paidId);
    f.sql.prepare("UPDATE pro_cards SET status='revoked' WHERE redeemed_account_id=? AND card_type='full_lifetime'").run(paidId);
    state = await ticketAndStatus(devLegacyFull, legacyAuth.deviceToken);
    assert.equal(state.body.entitlement.unifiedProGrant.active, false);
    assert.equal(state.ticket, 403);
    // Real paid term cannot be made permanent by a later tester identity,
    // separately acquired permanent sound/Hi-Fi or an independent stage grant.
    const termId = yearAuth.entitlement.accountId;
    f.sql.prepare("UPDATE pro_accounts SET pro_expires_at=0,hifi_expires_at=0,stage_pro_expires_at=-1,is_internal_tester=1 WHERE id=?").run(termId);
    state = await ticketAndStatus(devYear, yearAuth.deviceToken);
    assert.equal(state.body.entitlement.unifiedProGrant.active, true);
    assert.equal(state.body.entitlement.unifiedProGrant.lifetime, false);
    assert.equal(state.body.entitlement.unifiedProGrant.expiresAtMs, yearAuth.entitlement.unifiedProGrant.expiresAtMs);
    f.sql.prepare("UPDATE pro_cards SET redeemed_at=? WHERE redeemed_account_id=? AND card_type='full_yearly'").run(Date.now()-400*86400_000,termId);
    state = await ticketAndStatus(devYear, yearAuth.deviceToken);
    assert.equal(state.body.entitlement.unifiedProGrant.active, false);
    assert.equal(state.ticket, 403);
    // Malformed annual receipt with zero duration cannot become a lifetime grant.
    f.sql.prepare("UPDATE pro_cards SET duration_days=0,redeemed_at=? WHERE redeemed_account_id=? AND card_type='full_yearly'").run(Date.now()-60000,termId);
    state = await ticketAndStatus(devYear, yearAuth.deviceToken);
    assert.equal(state.body.entitlement.unifiedProGrant.active, false);
    assert.equal(state.ticket, 403);
    // Additional grant query failure must not invalidate committed redemptions.
    const originalPrepare = f.env.DB.prepare;
    f.env.DB.prepare = function(query) {
        if (query.includes('SELECT card_type, duration_days, redeemed_at')) throw Error('injected_grant_query');
        return originalPrepare.call(this,query);
    };
    try {
        const statusReq = await devLegacyFull.signReq('/api/pro/status',{},legacyAuth.deviceToken);
        const failure = await f.call('/api/pro/status',{method:'POST',headers:statusReq.headers,body:await statusReq.text()});
        assert.equal(failure.status,200);
        const payload = await failure.json();
        assert.equal(payload.ok,true);
        assert.equal('unifiedProGrant' in payload.entitlement,false);
        const another = await (await createAdminProCardsBatch(new Request('https://test.invalid',{
            method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cardType:'full_lifetime'}),
        }),f.env,'admin')).json();
        const redeemed = await (await redeemProCard(await devLegacyFull.redemption(another.codes[0]),f.env)).json();
        assert.equal(redeemed.ok,true);
        assert.equal('unifiedProGrant' in redeemed.entitlement,false);
    } finally { f.env.DB.prepare=originalPrepare; }
    state = await ticketAndStatus(devLegacyFull,legacyAuth.deviceToken);
    assert.equal(state.body.entitlement.unifiedProGrant.active,true);
    assert.equal(state.ticket,200);
    // Unbound device is rejected at existing PoP gate regardless of paid receipts.
    f.sql.prepare("UPDATE pro_devices SET status='unbound' WHERE account_id=?").run(termId);
    state = await ticketAndStatus(devYear, yearAuth.deviceToken);
    assert.equal(state.status,403);
    assert.equal(state.ticket,403);
    // Withdraw published non-active release excludes it from public history while blocking withdrawal of active policy target
    const now = Date.now();
    f.sql.prepare(`INSERT INTO releases (id, channel, version_name, version_code, sha256, apk_size_bytes, git_commit, release_notes, status, created_at, updated_at, published_at)
        VALUES ('rel-stable-2.0.36-595', 'stable', '2.0.36', 595, ?, 1024, 'cba178d', 'Withdrawn notes', 'published', ?, ?, ?)`)
        .run('a'.repeat(64), now, now, now);
    // Block withdrawing while still active in update_policies
    f.sql.prepare(`INSERT INTO update_policies (channel, policy_revision, policy_action, update_enabled, latest_version_name, latest_version_code, min_supported_version_code, release_id, signed_manifest_json, updated_at)
        VALUES ('stable', 34, 'normal', 1, '2.0.36', 595, 1, 'rel-stable-2.0.36-595', '{}', ?)`)
        .run(now);
    const activeDeny = await f.call('/api/admin/releases/rel-stable-2.0.36-595/withdraw', {
        method: 'POST',
        headers: {
            ...admin,
            'Content-Type': 'application/json',
            'X-Publish-Secret': f.env.RELEASE_PUBLISH_SECRET,
        },
        body: JSON.stringify({ confirm: true, confirmNonce: 'nonce_withdraw_test_0000', reason: 'must_pause_first' }),
    });
    assert.equal(activeDeny.status, 409);

    // After pausing stable, withdrawing succeeds and removes 2.0.36 from public release history
    f.sql.prepare("UPDATE update_policies SET policy_action='pause', update_enabled=0, release_id='' WHERE channel='stable'").run();
    const histBefore = await (await f.call('/api/public/releases/history?channel=stable')).json();
    assert.equal(histBefore.items.some(i => i.id === 'rel-stable-2.0.36-595'), true);

    const wd = await f.call('/api/admin/releases/rel-stable-2.0.36-595/withdraw', {
        method: 'POST',
        headers: {
            ...admin,
            'Content-Type': 'application/json',
            'X-Publish-Secret': f.env.RELEASE_PUBLISH_SECRET,
        },
        body: JSON.stringify({ confirm: true, confirmNonce: 'nonce_withdraw_test_0001', reason: 'option_b_cutover' }),
    });
    assert.equal(wd.status, 200);
    assert.equal((await wd.json()).withdrawn, 'rel-stable-2.0.36-595');

    const histAfter = await (await f.call('/api/public/releases/history?channel=stable')).json();
    assert.equal(histAfter.items.some(i => i.id === 'rel-stable-2.0.36-595'), false);
});


// Four application-bundled mobile v2 renderers. Fixtures contain only finite,
// non-executable manifest + stage JSON; no production credentials or R2.
function makeSecondBatchPackage(id, options = {}) {
    const versionCode = options.versionCode ?? 1;
    const schema = secondBatchSchema(id,versionCode)??SECOND_BATCH_SCHEMAS[id];
    const stageJson = Buffer.from(JSON.stringify({ renderer: schema.renderer, ...(options.stagePatch || {}) }));
    const manifest = {
        schemaVersion: 2, hostApi: 2, entryType: 'declarative-v2', entryPath: 'stage.json',
        id, versionCode, versionName: '1.0.' + versionCode,
        minAppVersionCode: versionCode===2?602:601, targets: ['front','rear'], backends: ['web'], access: 'pro',
        name: 'QA ' + id, description: 'Isolated preview test', author: 'QA',
        sourceUrl: 'https://github.com/huleixin/folia-rear-lyrics',
        license: schema.license, sourceCommit: '1234567', reviewed: true,
        files: [{ path: 'stage.json', size: stageJson.length, sha256: createHash('sha256').update(stageJson).digest('hex') }],
        settings: schema.settings,
        visual: { styles:['rhythmic'], audioReactive:true }, quality:['normal','low'],
        changelog:'Preview test',
        ...(options.manifestPatch || {}),
    };
    const entries = [['manifest.json',Buffer.from(JSON.stringify(manifest))],['stage.json',stageJson],...(options.extraFiles||[])];
    const zipBytes=makeZip(entries);
    return {id,versionCode,manifest,zipBytes,sha256:createHash('sha256').update(zipBytes).digest('hex')};
}

test('Mobile preview: exact isolated four-stage activation, signed catalogue, real Pro and scope-bound download, revoke, rollback', async () => {
    const f = fixture(), pub = setupWorkshopEnv(f);
    const legacyPath='/api/stage-workshop/stable', previewPath='/api/stage-workshop/mobile-preview-v1';
    const adminPreview='/api/admin/stage-workshop/mobile-preview-v1', adminStable='/api/admin/stage-workshop/stable';
    const adminHeaders={...admin,'X-Tingyu-Product':'android'};
    const post=(path,body)=>f.call(path,{method:'POST',headers:{...adminHeaders,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const upload=(path,p,headers=adminHeaders)=>f.call(path+'/package',{method:'PUT',headers,body:p.zipBytes});
    const packagePath=(prefix,p)=>prefix+'/packages/'+encodeURIComponent(p.id??p.manifest.id)+'/'+(p.versionCode??p.manifest.versionCode);
    const download=(prefix,p,token)=>f.call(packagePath(prefix,p),{headers:token?{Authorization:'Bearer '+token}:{}});
    const readCatalogue=async prefix=>{
        const response=await f.call(prefix+'/catalog');
        const raw=await response.text();
        assert.equal(response.status,200,raw);
        const envelope=JSON.parse(raw), bytes=Buffer.from(envelope.payload,'base64');
        assert.equal(verify('sha256',bytes,pub,Buffer.from(envelope.signature,'base64')),true);
        return {payload:JSON.parse(bytes.toString('utf8')),bytes,etag:response.headers.get('etag')};
    };
    const redeem=async(cardType,index)=>{
        const res=await createAdminProCardsBatch(new Request('https://test.invalid',{
            method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cardType}),
        }),f.env,'admin');
        assert.equal(res.status,201);
        const {codes}=await res.json();
        const dev=await createSignedDevice('00000000-0000-4000-8000-000000000'+index);
        const auth=await (await redeemProCard(await dev.redemption(codes[0]),f.env)).json();
        assert.ok(auth.deviceToken);
        return {dev,auth};
    };
    const qualify=async owner=>{
        const inviteRes=await f.call('/api/admin/beta/invites',{method:'POST',headers:{...admin,'Content-Type':'application/json'},body:JSON.stringify({role:'tester',note:'isolated preview',inviteTtlMinutes:5,authDurationDays:7})});
        assert.equal(inviteRes.status,201);
        const {invite}=await inviteRes.json(),dev=await createSignedDevice(randomUUID());
        const redeemRes=await f.call('/api/beta/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:invite.code,installId:dev.installId,publicKeySpki:dev.spki,deviceModel:'QA'})});
        assert.equal(redeemRes.status,200);const auth=await redeemRes.json();assert.ok(auth.deviceToken);owner.beta={dev,auth};
    };
    const ticket=async(prefix,owner,p,withBeta=true)=>{
        const path=prefix+'/pro-ticket',beta=prefix===previewPath&&withBeta?owner.beta:null;
        const body={id:p.id??p.manifest.id,versionCode:p.versionCode??p.manifest.versionCode,...(beta?{betaInstallId:beta.dev.installId}:{})};
        const request=await owner.dev.signReq(path,body,owner.auth.deviceToken),raw=await request.text(),headers=new Headers(request.headers);
        if(beta)for(const [k,v] of Object.entries(await beta.dev.betaHeaders(path,raw,beta.auth.deviceToken)))headers.set(k,v);
        return f.call(path,{method:'POST',headers,body:raw});
    };

    // Stable gate remains authoritative. Baseline legacy resources are live
    // and the stable state/manifest payload, ETag, R2 map must not change.
    assert.equal((await f.call(previewPath+'/catalog')).status,503);
    const legacy=makeStagePackage({id:'ext:test.legacy',versionCode:2});
    assert.equal((await upload(adminStable,legacy)).status,201);
    assert.equal((await post(adminStable+'/activate',{confirm:true})).status,200);
    const baseline=await readCatalogue(legacyPath);
    assert.equal(baseline.payload.entries.length,1);
    const beforeState=f.sql.prepare('SELECT * FROM workshop_stable_state WHERE id=1').get();
    const beforeRows=f.sql.prepare('SELECT * FROM workshop_stable_packages ORDER BY id,version_code').all();
    const beforeObjects=[...f.objects].map(([key,object])=>[key,Buffer.from(object.body)]);
    const checkLegacy=async()=>{
        const latest=await readCatalogue(legacyPath);
        assert.deepEqual(latest.bytes,baseline.bytes);
        assert.equal(latest.etag,baseline.etag);
        assert.deepEqual(f.sql.prepare('SELECT * FROM workshop_stable_state WHERE id=1').get(),beforeState);
        assert.deepEqual(f.sql.prepare('SELECT * FROM workshop_stable_packages ORDER BY id,version_code').all(),beforeRows);
        for(const [key,bytes] of beforeObjects)assert.deepEqual(f.objects.get(key).body,bytes);
        assert.equal((await f.call(legacyPath+'/catalog',{headers:{'If-None-Match':baseline.etag}})).status,304);
    };
    assert.deepEqual((await readCatalogue(previewPath)).payload.entries,baseline.payload.entries);

    // Build all four precise ABI2 fixtures. No reserved stage can enter the
    // stable route, and the preview route rejects old/free/out-of-scope inputs.
    const packages=Object.keys(SECOND_BATCH_SCHEMAS).sort().map(id=>makeSecondBatchPackage(id));
    assert.equal(packages.length,4);
    const [first,other]=packages;
    for(const p of packages){
        assert.equal((await upload(adminStable,p)).status,400);
        assert.equal((await upload(adminPreview,p,{...adminHeaders,'X-Tingyu-Product':'drive'})).status,403);
    }
    assert.equal((await upload(adminPreview,first,{'X-Tingyu-Product':'android'})).status,401);
    assert.equal((await upload(adminPreview,legacy)).status,400);
    assert.equal((await upload(adminPreview,makeSecondBatchPackage(first.id,{manifestPatch:{access:'free'}}))).status,400);
    assert.equal((await upload(adminPreview,makeSecondBatchPackage(first.id,{manifestPatch:{minAppVersionCode:600}}))).status,400);
    assert.equal((await upload(adminPreview,makeSecondBatchPackage(first.id,{manifestPatch:{targets:['front']}}))).status,400);
    assert.equal((await upload(adminPreview,makeSecondBatchPackage(first.id,{manifestPatch:{reviewed:false}}))).status,400);
    assert.equal((await upload(adminPreview,makeSecondBatchPackage(first.id,{manifestPatch:{settings:[...first.manifest.settings].map((x,i)=>i===0?{...x,default:true}:x)}}))).status,400);
    assert.equal((await upload(adminPreview,makeSecondBatchPackage(first.id,{stagePatch:{externalUrl:'https://evil.invalid/code.js'}}))).status,400);
    assert.equal((await upload(adminPreview,makeSecondBatchPackage(first.id,{extraFiles:[['client.js',Buffer.from('/* blocked */')]]}))).status,400);
    assert.equal((await upload(adminPreview,first,{...adminHeaders,'X-Mirror-Url':'https://evil.invalid/file.zip'})).status,400);
    for(const p of packages){
        const up=await upload(adminPreview,p);
        assert.equal(up.status,201,await up.text());
        assert.equal((await upload(adminPreview,p)).status,200);
        const preview=await f.call(adminPreview+'/preview',{
            method:'PUT',headers:{...adminHeaders,'X-Stage-ID':p.id,'X-Stage-Version':String(p.versionCode),'Content-Type':'image/webp'},
            body:PREVIEW_WEBP,
        });
        assert.equal(preview.status,200,await preview.text());
        assert.equal((await download(previewPath,p)).status,404);
    }
    const initial=await readCatalogue(previewPath);
    assert.deepEqual(initial.payload.entries,baseline.payload.entries);
    assert.equal(f.sql.prepare("SELECT count(*) AS n FROM workshop_mobile_preview_packages WHERE status='staged'").get().n,4);
    assert.equal(f.sql.prepare('SELECT enabled FROM workshop_mobile_preview_state WHERE id=1').get().enabled,0);
    // Duplicate version with different ZIP contents is immutable.
    const changed=makeSecondBatchPackage(first.id,{manifestPatch:{description:'Different bytes'}});
    assert.equal((await upload(adminPreview,changed)).status,409);
    const exactEntries=packages.map(({id,versionCode,sha256})=>({id,versionCode,sha256}));
    assert.equal((await post(adminPreview+'/activate',{confirm:false,entries:exactEntries})).status,400);
    assert.equal((await post(adminPreview+'/activate',{confirm:true,entries:exactEntries.slice(0,3)})).status,400);
    assert.equal((await post(adminPreview+'/activate',{confirm:true,entries:[exactEntries[0],...exactEntries.slice(0,3)]})).status,400);
    assert.equal((await post(adminPreview+'/activate',{confirm:true,entries:[{...exactEntries[0],sha256:'f'.repeat(64)},...exactEntries.slice(1)]})).status,409);
    const firstRow=f.sql.prepare('SELECT * FROM workshop_mobile_preview_packages WHERE id=?').get(first.id);
    assert.equal(firstRow.object_key,'stage-workshop/mobile-preview-v1/'+first.id+'/'+first.versionCode+'/'+first.sha256+'.zip');
    await f.bucket.put(firstRow.object_key,Buffer.from('corrupt'));
    assert.equal((await post(adminPreview+'/activate',{confirm:true,entries:exactEntries})).status,409);
    assert.equal(f.sql.prepare("SELECT count(*) AS n FROM workshop_mobile_preview_packages WHERE status='live'").get().n,0);
    await f.bucket.put(firstRow.object_key,first.zipBytes);
    const previewDigest=createHash('sha256').update(PREVIEW_WEBP).digest('hex');
    f.sql.prepare('UPDATE workshop_mobile_preview_previews SET sha256=? WHERE id=? AND version_code=?').run('0'.repeat(64),first.id,first.versionCode);
    const invalidPreview=await post(adminPreview+'/activate',{confirm:true,entries:exactEntries});
    assert.equal(invalidPreview.status,400);
    assert.equal((await invalidPreview.json()).error,'preview_integrity');
    assert.equal(f.sql.prepare("SELECT count(*) AS n FROM workshop_mobile_preview_packages WHERE status='live'").get().n,0);
    f.sql.prepare('UPDATE workshop_mobile_preview_previews SET sha256=? WHERE id=? AND version_code=?').run(previewDigest,first.id,first.versionCode);

    // A valid exact four-stage activation is the sole visibility transition.
    const activated=await post(adminPreview+'/activate',{confirm:true,entries:exactEntries});
    assert.equal(activated.status,200,await activated.text());
    assert.equal(f.sql.prepare("SELECT count(*) AS n FROM workshop_mobile_preview_packages WHERE status='live'").get().n,4);
    const live=await readCatalogue(previewPath);
    assert.ok(live.payload.sequence > initial.payload.sequence);
    assert.equal(live.payload.channel,'stable');
    assert.equal(live.payload.entries.length,5);
    assert.deepEqual(live.payload.entries[0],baseline.payload.entries[0]);
    for(const p of packages){
        const entry=live.payload.entries.find(e=>e.manifest.id===p.id);
        assert.deepEqual(entry.manifest,p.manifest);
        assert.equal(entry.downloadUrl,'https://test.invalid'+packagePath(previewPath,p));
        assert.equal(entry.sha256,p.sha256);
        assert.equal(entry.size,p.zipBytes.length);
        assert.equal(entry.preview.sha256,createHash('sha256').update(PREVIEW_WEBP).digest('hex'));
        assert.equal((await download(previewPath,p)).status,403);
        assert.equal((await download(legacyPath,p)).status,404);
    }
    const evil=await worker.fetch(new Request('https://evil.invalid'+previewPath+'/catalog'),f.env);
    assert.equal(evil.status,403);
    assert.equal((await evil.json()).error,'workshop_origin');
    await checkLegacy();

    // These are actual generated in-memory cards and genuine signed PoP
    // redemptions, not fabricated flags or production entitlements.
    const full=await redeem('full_lifetime',301);
    const partial=await redeem('hifi_lifetime',302);
    assert.equal(full.auth.entitlement.unifiedProGrant.active,true);
    assert.equal(partial.auth.entitlement.unifiedProGrant.active,false);
    const noBeta=await ticket(previewPath,full,first,false);assert.equal(noBeta.status,401);
    assert.equal((await noBeta.json()).error,'beta_credentials_missing');
    assert.equal((await ticket(legacyPath,full,legacy,false)).status,200);
    await qualify(full);await qualify(partial);
    for(const p of packages){
        const denied=await ticket(previewPath,partial,p);
        assert.equal(denied.status,403);
        assert.equal((await denied.json()).error,'pro_grant_required');
    }
    const anon=await f.call(previewPath+'/pro-ticket',{method:'POST',body:JSON.stringify({id:first.id,versionCode:first.versionCode})});
    assert.equal(anon.status,401);
    const firstTicket=await ticket(previewPath,full,first);
    assert.equal(firstTicket.status,200);
    const {token}=await firstTicket.json();
    const verifiedDownload=await download(previewPath,first,token);
    assert.equal(verifiedDownload.status,200);
    assert.equal(verifiedDownload.headers.get('cache-control'),'private, no-store');
    assert.equal(verifiedDownload.headers.get('content-length'),String(first.zipBytes.length));
    assert.equal(verifiedDownload.headers.get('x-artifact-sha256'),first.sha256);
    assert.deepEqual(Buffer.from(await verifiedDownload.arrayBuffer()),first.zipBytes);
    // The real issued token expires after 120 seconds; only fixture time is shifted.
    const realNow=Date.now;
    try{
        Date.now=()=>realNow()+121000;
        assert.equal((await download(previewPath,first,token)).status,403);
    }finally{Date.now=realNow;}
    assert.equal((await download(previewPath,other,token)).status,403);
    assert.equal((await download(legacyPath,legacy,token)).status,403);
    const oldTicket=await ticket(legacyPath,full,legacy);
    assert.equal(oldTicket.status,200);
    const {token:legacyToken}=await oldTicket.json();
    assert.equal((await download(previewPath,first,legacyToken)).status,403);
    const foreignToken=await worker.fetch(new Request('https://evil.invalid'+packagePath(previewPath,first),{headers:{Authorization:'Bearer '+token}}),f.env);
    assert.equal(foreignToken.status,403);
    const backup=await worker.fetch(new Request('https://tingyu-feedback-api.2473297053.workers.dev'+packagePath(previewPath,first),{headers:{Authorization:'Bearer '+token}}),f.env);
    assert.equal(backup.status,200);
    assert.deepEqual(Buffer.from(await backup.arrayBuffer()),first.zipBytes);
    // Artifact integrity is still checked at every real R2 read.
    await f.bucket.put(firstRow.object_key,Buffer.from('corrupt'));
    assert.equal((await download(previewPath,first,token)).status,503);
    await f.bucket.put(firstRow.object_key,first.zipBytes);
    // Stable's kill switch cannot become stale during an awaited R2 read.
    const rawGet=f.bucket.get;
    try{
        f.bucket.get=async function(key,...args){
            if(key===firstRow.object_key)f.sql.prepare('UPDATE workshop_stable_state SET enabled=0 WHERE id=1').run();
            return rawGet.call(this,key,...args);
        };
        assert.equal((await download(previewPath,first,token)).status,503);
    }finally{
        f.bucket.get=rawGet;
        f.sql.prepare('UPDATE workshop_stable_state SET enabled=? WHERE id=1').run(beforeState.enabled);
    }

    // Revoking either real qualification rejects even an already issued preview ticket.
    f.sql.prepare("UPDATE beta_devices SET status='revoked' WHERE id=?").run(full.beta.auth.deviceId);
    assert.equal((await ticket(previewPath,full,first)).status,403);
    assert.equal((await download(previewPath,first,token)).status,403);
    assert.equal((await ticket(legacyPath,full,legacy,false)).status,200);
    f.sql.prepare("UPDATE beta_devices SET status='active' WHERE id=?").run(full.beta.auth.deviceId);
    assert.equal((await download(previewPath,first,token)).status,200);
    // Revoke the actual full bundle purchase in isolated fixture. New ticket and preissued preview ticket denied.
    f.sql.prepare("UPDATE pro_cards SET status='revoked' WHERE redeemed_account_id=? AND card_type='full_lifetime'").run(full.auth.entitlement.accountId);
    assert.equal((await ticket(previewPath,full,first)).status,403);
    assert.equal((await download(previewPath,first,token)).status,403);
    // Race an activation that validates all four v2 bytes with an admin rollback
    // during the first R2 read. It may not revive retired v1 or half-activate v2.
    const next=packages.map(p=>makeSecondBatchPackage(p.id,{versionCode:2}));
    for(const p of next)assert.equal((await upload(adminPreview,p)).status,201);
    const nextEntries=next.map(({id,versionCode,sha256})=>({id,versionCode,sha256}));
    const nextKey='stage-workshop/mobile-preview-v1/'+next[0].id+'/2/'+next[0].sha256+'.zip';
    let rollbackRan=false;
    try{
        f.bucket.get=async function(key,...args){
            if(key===nextKey&&!rollbackRan){
                rollbackRan=true;
                const deactivated=await post(adminPreview+'/deactivate',{confirm:true});
                assert.equal(deactivated.status,200,await deactivated.text());
            }
            return rawGet.call(this,key,...args);
        };
        const lateActivate=await post(adminPreview+'/activate',{confirm:true,entries:nextEntries});
        assert.equal(lateActivate.status,409,await lateActivate.text());
    }finally{f.bucket.get=rawGet;}
    assert.equal(rollbackRan,true);
    assert.equal(f.sql.prepare("SELECT count(*) AS n FROM workshop_mobile_preview_packages WHERE status='live'").get().n,0);
    assert.equal(f.sql.prepare("SELECT count(*) AS n FROM workshop_mobile_preview_packages WHERE version_code=2 AND status='staged'").get().n,4);
    assert.equal((await download(previewPath,first,token)).status,404);
    const rolledBack=await readCatalogue(previewPath);
    assert.ok(rolledBack.payload.sequence > live.payload.sequence);
    assert.deepEqual(rolledBack.payload.entries,baseline.payload.entries);
    assert.deepEqual(rolledBack.payload.revoked,packages.map(({id,versionCode})=>({id,versionCode})));
    assert.equal((await upload(adminPreview,first)).status,409,'retired bytes cannot be reactivated');
    assert.equal((await post(adminPreview+'/activate',{confirm:true,entries:exactEntries})).status,409);
    // Unknown version 3 is not a reviewed renderer contract; no silent future schema acceptance.
    const unknown=packages.map(p=>makeSecondBatchPackage(p.id,{versionCode:3}));
    for(const p of unknown)assert.equal((await upload(adminPreview,p)).status,400);
    const higher=await post(adminPreview+'/activate',{confirm:true,entries:nextEntries});
    assert.equal(higher.status,200,await higher.text());
    assert.equal((await readCatalogue(previewPath)).payload.entries.filter(e=>e.manifest.id.startsWith('ext:tingyu.')).length,0);
    const nextCatalog=await readCatalogue('/api/stage-workshop/mobile-preview-v2');
    assert.equal(nextCatalog.payload.entries.filter(e=>e.manifest.versionCode===2&&e.manifest.id.startsWith('ext:tingyu.')).length,4);
    assert.equal((await post(adminPreview+'/deactivate-v2',{confirm:true})).status,200);
    assert.equal((await post(adminPreview+'/activate',{confirm:true,entries:nextEntries})).status,409,'retired version floor remains monotonic');
    await checkLegacy();
    f.sql.close();
});

test('Fidelity v2 catalogue coexists with immutable published 601 resources', async()=>{
    const f=fixture(),pub=setupWorkshopEnv(f),A='/api/admin/stage-workshop/mobile-preview-v1',P='/api/stage-workshop/mobile-preview-v1',P2='/api/stage-workshop/mobile-preview-v2',S='/api/stage-workshop/stable';
    const headers={...admin,'X-Tingyu-Product':'android'};
    const post=(path,body)=>f.call(path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const upload=(prefix,p)=>f.call(prefix+'/package',{method:'PUT',headers,body:p.zipBytes});
    const read=async prefix=>{const r=await f.call(prefix+'/catalog');const body=await r.json();assert.equal(r.status,200,JSON.stringify(body));const bytes=Buffer.from(body.payload,'base64');assert.equal(verify('sha256',bytes,pub,Buffer.from(body.signature,'base64')),true);return JSON.parse(bytes.toString())};
    const legacy=makeStagePackage({id:'ext:test.legacy',versionCode:2});
    assert.equal((await upload('/api/admin/stage-workshop/stable',legacy)).status,201);
    assert.equal((await post('/api/admin/stage-workshop/stable/activate',{confirm:true})).status,200);
    const oldStable=await read(S),ids=Object.keys(SECOND_BATCH_SCHEMAS).sort();
    const v1=ids.map(id=>makeSecondBatchPackage(id)),v2=ids.map(id=>makeSecondBatchPackage(id,{versionCode:2}));
    const activate=async packs=>{for(const pack of packs)assert.equal((await upload(A,pack)).status,201);const r=await post(A+'/activate',{confirm:true,entries:packs.map(({id,versionCode,sha256})=>({id,versionCode,sha256}))});assert.equal(r.status,200,await r.text())};
    await activate(v1);
    const old=await read(P),initialV2=await read(P2);
    assert.deepEqual(old.entries,initialV2.entries);
    assert.ok(initialV2.sequence>old.sequence);
    await activate(v2);
    const oldAfter=await read(P),newAfter=await read(P2);
    assert.deepEqual(oldAfter.entries,old.entries);
    assert.deepEqual(oldAfter.revoked,old.revoked);
    assert.ok(newAfter.sequence>initialV2.sequence);
    assert.deepEqual(newAfter.entries.filter(e=>e.manifest.id.startsWith('ext:tingyu.')).map(e=>e.sha256).sort(),v2.map(p=>p.sha256).sort());
    assert.equal(f.sql.prepare("SELECT count(*) AS n FROM workshop_mobile_preview_packages WHERE status='live'").get().n,8);
    for(const p of [...v1,...v2])assert.equal((await f.call(P+'/packages/'+encodeURIComponent(p.id)+'/'+p.versionCode)).status,403);
    assert.equal((await post(A+'/deactivate-v2',{confirm:true})).status,200);
    const oldRollback=await read(P),newRollback=await read(P2);
    assert.deepEqual(oldRollback.entries,old.entries);assert.deepEqual(oldRollback.revoked,old.revoked);
    assert.deepEqual(newRollback.entries,old.entries);assert.equal(newRollback.revoked.length,4);
    assert.deepEqual(await read(S),oldStable);
    f.sql.close();
});


test('Stable-v2 promotes exact reviewed four, keeps preview/legacy unchanged and rechecks paid Pro on downloads', {skip:!process.env.WORKSHOP_FIDELITY_PACK_DIR}, async()=>{
 const f=fixture(),pub=setupWorkshopEnv(f),A='/api/admin/stage-workshop/stable-v2',P='/api/stage-workshop/stable-v2',L='/api/stage-workshop/stable',M='/api/stage-workshop/mobile-preview-v1';
 const headers={...admin,'X-Tingyu-Product':'android'};
 const post=(p,b,override={})=>f.call(p,{method:'POST',headers:{...headers,'Content-Type':'application/json',...override},body:JSON.stringify(b)});
 const cat=async prefix=>{const r=await f.call(prefix+'/catalog'),b=await r.json();assert.equal(r.status,200,JSON.stringify(b));const raw=Buffer.from(b.payload,'base64');assert.equal(verify('sha256',raw,pub,Buffer.from(b.signature,'base64')),true);return JSON.parse(raw.toString());};
 const legacy=makeStagePackage();
 assert.equal((await f.call('/api/admin/stage-workshop/stable/package',{method:'PUT',headers,body:legacy.zipBytes})).status,201);
 assert.equal((await post('/api/admin/stage-workshop/stable/activate',{confirm:true})).status,200);
 const directory=process.env.WORKSHOP_FIDELITY_PACK_DIR;
 const receipt=JSON.parse(readFileSync(join(directory,'receipt.json'),'utf8')).receipts;
 for(const r of receipt){
  const raw=readFileSync(join(directory,r.file)),preview=readFileSync(join(directory,r.preview));
  assert.equal(createHash('sha256').update(raw).digest('hex'),r.sha256);
  const up=await f.call('/api/admin/stage-workshop/mobile-preview-v1/package',{method:'PUT',headers,body:raw});
  assert.equal(up.status,201,await up.text());
  const pre=await f.call('/api/admin/stage-workshop/mobile-preview-v1/preview',{method:'PUT',headers:{...headers,'X-Stage-ID':r.id,'X-Stage-Version':'2','Content-Type':'image/webp'},body:preview});
  assert.equal(pre.status,200,await pre.text());
 }
 assert.equal((await post('/api/admin/stage-workshop/mobile-preview-v1/activate',{confirm:true,entries:receipt.map(r=>({id:r.id,versionCode:2,sha256:r.sha256}))})).status,200);
 const old=await cat(L),oldPreview=await cat('/api/stage-workshop/mobile-preview-v2'),pre=await cat(P);
 assert.deepEqual(pre.entries,old.entries);
 const before=f.sql.prepare('SELECT * FROM workshop_mobile_preview_packages ORDER BY id').all();
 assert.equal((await post(A+'/activate',{confirm:false,versionCode:2})).status,400);
 assert.equal((await post(A+'/activate',{confirm:true,versionCode:2},{'X-Tingyu-Product':'drive'})).status,403);
 const first=receipt[0],key='stage-workshop/mobile-preview-v1/'+first.id+'/2/'+first.sha256+'.zip';
 await f.bucket.put(key,Buffer.from('corrupt'));
 assert.equal((await post(A+'/activate',{confirm:true,versionCode:2})).status,409);
 assert.deepEqual((await cat(P)).entries,old.entries);
 await f.bucket.put(key,readFileSync(join(directory,first.file)));
 const live=await post(A+'/activate',{confirm:true,versionCode:2});assert.equal(live.status,200,await live.text());
 const result=await cat(P);assert.equal(result.entries.length,5);assert.ok(result.sequence>oldPreview.sequence);
 assert.deepEqual(await cat(L),old);assert.deepEqual(await cat('/api/stage-workshop/mobile-preview-v2'),oldPreview);
 assert.deepEqual(f.sql.prepare('SELECT * FROM workshop_mobile_preview_packages ORDER BY id').all(),before);
 async function redeem(cardType){
  const r=await createAdminProCardsBatch(new Request('https://test.invalid/api/admin/pro/cards/batch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cardType,count:1})}),f.env,'admin');
  assert.equal(r.status,201,await r.clone().text());const {codes}=await r.json(),dev=await createSignedDevice(randomUUID()),auth=await (await redeemProCard(await dev.redemption(codes[0]),f.env)).json();
  assert.ok(auth.deviceToken);return {dev,auth};
 }
 const request=async(owner,entry=first,prefix=P)=>{const req=await owner.dev.signReq(prefix+'/pro-ticket',{id:entry.id,versionCode:2},owner.auth.deviceToken);return f.call(prefix+'/pro-ticket',{method:'POST',headers:req.headers,body:await req.text()});};
 const download=(r,token,prefix=P,base='https://test.invalid')=>worker.fetch(new Request(base+prefix+'/packages/'+encodeURIComponent(r.id)+'/2',{headers:token?{Authorization:'Bearer '+token}:{}}),f.env);
 const paid=await redeem('full_lifetime'),partial=await redeem('hifi_lifetime'),term=await redeem('full_yearly'),internal=await redeem('internal_test');
 assert.equal((await request(partial)).status,403);
 assert.equal((await request(internal)).status,403);
 f.sql.prepare('UPDATE pro_accounts SET pro_expires_at=?,hifi_expires_at=? WHERE id=?').run(Date.now()-1,Date.now()-1,term.auth.entitlement.accountId);
 assert.equal((await request(term)).status,403);
 assert.equal((await f.call(P+'/pro-ticket',{method:'POST',body:JSON.stringify({id:first.id,versionCode:2})})).status,401);
 let token;
 for(const r of receipt){
  const e=result.entries.find(x=>x.manifest.id===r.id);
  assert.equal(e.sha256,r.sha256);assert.equal(e.preview.sha256,r.previewSha256);assert.equal(e.downloadUrl,'https://test.invalid'+P+'/packages/'+encodeURIComponent(r.id)+'/2');
  assert.equal((await download(r)).status,403);
  const t=await request(paid,r);assert.equal(t.status,200,await t.clone().text());const auth=(await t.json()).token;
  const d=await download(r,auth);assert.equal(d.status,200);assert.deepEqual(Buffer.from(await d.arrayBuffer()),readFileSync(join(directory,r.file)));
  assert.equal((await download(r,auth,M)).status,403);
  assert.equal((await download(r,auth,P,'https://tingyu-feedback-api.2473297053.workers.dev')).status,200);
  if(r.id===first.id)token=auth;
 }
 assert.equal((await download(receipt[1],token)).status,403);
 f.sql.prepare("UPDATE pro_cards SET status='revoked' WHERE redeemed_account_id=?").run(paid.auth.entitlement.accountId);
 assert.equal((await download(first,token)).status,403);assert.equal((await request(paid)).status,403);
 const rollback=await post(A+'/deactivate',{confirm:true});assert.equal(rollback.status,200,await rollback.text());
 const rolled=await cat(P);assert.deepEqual(rolled.entries,old.entries);assert.equal(rolled.revoked.length,4);assert.ok(rolled.sequence>result.sequence);
 assert.equal((await post(A+'/activate',{confirm:true,versionCode:2})).status,409);
 assert.deepEqual(await cat(L),old);assert.deepEqual(await cat('/api/stage-workshop/mobile-preview-v2'),oldPreview);
 f.sql.close();
});


test('608+ reviewed declarative scenes publish independent signed packages without legacy exposure or executable payloads',async()=>{
 const f=fixture(),pub=setupWorkshopEnv(f),A='/api/admin/stage-workshop/stable-v2',P='/api/stage-workshop/stable-v2',L='/api/stage-workshop/stable';
 const headers={...admin,'X-Tingyu-Product':'android'};
 const post=(p,b)=>f.call(p,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(b)});
 const cat=async prefix=>{const r=await f.call(prefix+'/catalog'),b=await r.json();assert.equal(r.status,200,JSON.stringify(b));const raw=Buffer.from(b.payload,'base64');assert.equal(verify('sha256',raw,pub,Buffer.from(b.signature,'base64')),true);return JSON.parse(raw.toString());};
 const oldPackage=makeStagePackage({id:'ext:test.old-legacy'});
 assert.equal((await f.call('/api/admin/stage-workshop/stable/package',{method:'PUT',headers,body:oldPackage.zipBytes})).status,201);
 assert.equal((await post('/api/admin/stage-workshop/stable/activate',{confirm:true})).status,200);
 const before=await cat(L),initial=await cat(P);
 const scene={renderer:'lyrics-scene-v1',color:'#F5F5FF',accentColor:'#006699',backgroundColor:'#000011',shape:'circle',gradient:{color:'#112244',direction:'radial'},layers:[{kind:'rings',color:'#ffffff',opacity:0.6,count:8,x:0.5,y:0.5,size:0.4,spread:0.25,motion:'pulse',speed:0.5,reactivity:0.2}]};
 const make=(id,v=1,patch={},stage=scene)=>makeStagePackage({id,versionCode:v,scene:stage,manifestPatch:{minAppVersionCode:608,targets:['front','rear'],...patch}});
 const a=make('ext:test.scene-a'),b=make('ext:test.scene-b',1,{}, {...scene,layers:[{...scene.layers[0],kind:'particles',count:24,motion:'rise'}]});
 const upload=p=>f.call(A+'/scene/package',{method:'PUT',headers,body:p.zipBytes});
 const preview=p=>f.call(A+'/scene/preview',{method:'PUT',headers:{...headers,'X-Stage-ID':p.manifest.id,'X-Stage-Version':String(p.manifest.versionCode),'Content-Type':'image/webp'},body:PREVIEW_WEBP});
 const action=(verb,p,review=true)=>post(A+'/scene/'+verb,{confirm:true,id:p.manifest.id,versionCode:p.manifest.versionCode,sha256:p.sha256,licenseReviewed:review,compatibilityReviewed:review,securityReviewed:review});
 for(const invalid of [make(a.manifest.id,1,{minAppVersionCode:607}),make(a.manifest.id,1,{access:'free'}),make('ext:tingyu.hz52'),make('ext:test.old-legacy'),make(a.manifest.id,1,{}, {...scene,script:'alert(1)'}),make(a.manifest.id,1,{}, {...scene,layers:[{...scene.layers[0],count:500}]})])assert.equal((await upload(invalid)).status,400);
 const legacyDenied=await f.call('/api/admin/stage-workshop/stable/package',{method:'PUT',headers,body:a.zipBytes});assert.equal(legacyDenied.status,400);
 for(const p of [a,b]){
  const up=await upload(p);assert.equal(up.status,201,await up.text());
  assert.equal((await action('activate',p)).status,409);
  const pre=await preview(p);assert.equal(pre.status,200,await pre.text());
  assert.equal((await action('activate',p,false)).status,409);
 }
 assert.deepEqual((await cat(P)).entries,initial.entries);
 for(const p of [a,b]){
  const result=await action('activate',p);assert.equal(result.status,200,await result.text());
 }
 const newCat=await cat(P);assert.equal(newCat.entries.length,3);assert.ok(newCat.sequence>initial.sequence);
 assert.deepEqual(await cat(L),before);assert.deepEqual((await cat('/api/stage-workshop/mobile-preview-v2')).entries,before.entries);
 for(const p of [a,b]){
  const e=newCat.entries.find(x=>x.manifest.id===p.manifest.id);assert.equal(e.sha256,p.sha256);assert.equal(e.manifest.minAppVersionCode,608);
  const path=P+'/packages/'+encodeURIComponent(p.manifest.id)+'/1';assert.equal((await f.call(path)).status,403);
 }
 const upgrade=make(a.manifest.id,2),up=await upload(upgrade);assert.equal(up.status,201,await up.text());
 assert.equal((await preview(upgrade)).status,200);
 const activate=await action('activate',upgrade);assert.equal(activate.status,200,await activate.text());
 const next=await cat(P);assert.equal(next.entries.find(e=>e.manifest.id===a.manifest.id).manifest.versionCode,2);
 assert.equal((await action('retire',upgrade)).status,200);
 const ended=await cat(P);assert.ok(ended.sequence>next.sequence);assert.ok(!ended.entries.some(e=>e.manifest.id===a.manifest.id));assert.ok(ended.revoked.some(e=>e.id===a.manifest.id&&e.versionCode===2));
 assert.equal((await action('activate',upgrade)).status,409);
 assert.equal((await cat(L)).entries.length,1);f.sql.close();
});

test('610 compiled painters stage independently and retain paid-Pro download and retirement gates',async()=>{
 const {buildThirdBatchArtifact}=await import('../../dev/build/buildWorkshopThirdBatch.mjs');
 const {THIRD_BATCH_SCHEMAS,fourthBatchId}=await import('../../shared/workshopThirdBatch.mjs');
 const f=fixture();setupWorkshopEnv(f);
 const A='/api/admin/stage-workshop/stable-v2',P='/api/stage-workshop/stable-v3',headers={...admin,'X-Tingyu-Product':'android'};
 const post=(path,body)=>f.call(path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const baseline=makeStagePackage({id:'ext:test.compiled-baseline'});
 assert.equal((await f.call('/api/admin/stage-workshop/stable/package',{method:'PUT',headers,body:baseline.zipBytes})).status,201);
 assert.equal((await post('/api/admin/stage-workshop/stable/activate',{confirm:true})).status,200);
 const issued=await createAdminProCardsBatch(new Request('https://test.invalid/api/admin/pro/cards/batch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cardType:'full_lifetime',count:1})}),f.env,'admin');
 const {codes}=await issued.json(),device=await createSignedDevice(randomUUID()),auth=await(await redeemProCard(await device.redemption(codes[0]),f.env)).json();
 assert.ok(auth.deviceToken);
 for(const id of Object.keys(THIRD_BATCH_SCHEMAS)){
  const pack=await buildThirdBatchArtifact(id,'a'.repeat(40));
  assert.equal((await f.call('/api/admin/stage-workshop/stable/package',{method:'PUT',headers,body:pack.zip})).status,400);
  if(fourthBatchId(id)){assert.equal((await f.call(A+'/scene/package',{method:'PUT',headers,body:pack.zip})).status,400);continue;}
  const up=await f.call(A+'/scene/package',{method:'PUT',headers,body:pack.zip});assert.equal(up.status,201,await up.text());
  const path=P+'/packages/'+encodeURIComponent(id)+'/1';assert.equal((await f.call(path)).status,404);
  const pre=await f.call(A+'/scene/preview',{method:'PUT',headers:{...headers,'X-Stage-ID':id,'X-Stage-Version':'1','Content-Type':'image/webp'},body:PREVIEW_WEBP});assert.equal(pre.status,200,await pre.text());
  const activate=await post(A+'/scene/activate',{confirm:true,id,versionCode:1,sha256:pack.sha256,licenseReviewed:true,compatibilityReviewed:true,securityReviewed:true});assert.equal(activate.status,200,await activate.text());
  assert.equal((await f.call(path)).status,403);
  const oldV2=await(await f.call('/api/stage-workshop/stable-v2/catalog')).json();const oldPayload=JSON.parse(Buffer.from(oldV2.payload,'base64').toString());assert.ok(!oldPayload.entries.some(e=>Object.hasOwn(THIRD_BATCH_SCHEMAS,e.manifest.id)));
  assert.equal((await f.call('/api/stage-workshop/stable-v2/packages/'+encodeURIComponent(id)+'/1')).status,404);
  const request=await device.signReq(P+'/pro-ticket',{id,versionCode:1},auth.deviceToken);
  const ticket=await f.call(P+'/pro-ticket',{method:'POST',headers:request.headers,body:await request.text()});assert.equal(ticket.status,200,await ticket.clone().text());
  const token=(await ticket.json()).token,download=await f.call(path,{headers:{Authorization:'Bearer '+token}});assert.equal(download.status,200);assert.deepEqual(Buffer.from(await download.arrayBuffer()),pack.zip);
  // New stable-v4 clients still read old compiled resources through their own route;
  // older namespace tickets cannot be replayed against new namespace.
  const V4='/api/stage-workshop/stable-v4',v4path=V4+'/packages/'+encodeURIComponent(id)+'/1';
  assert.equal((await f.call(v4path,{headers:{Authorization:'Bearer '+token}})).status,403);
  const v4req=await device.signReq(V4+'/pro-ticket',{id,versionCode:1},auth.deviceToken);
  const v4ticket=await f.call(V4+'/pro-ticket',{method:'POST',headers:v4req.headers,body:await v4req.text()});assert.equal(v4ticket.status,200);
  const v4download=await f.call(v4path,{headers:{Authorization:'Bearer '+(await v4ticket.json()).token}});assert.equal(v4download.status,200);assert.deepEqual(Buffer.from(await v4download.arrayBuffer()),pack.zip);
  const retired=await post(A+'/scene/retire',{confirm:true,id,versionCode:1,sha256:pack.sha256});assert.equal(retired.status,200,await retired.text());
  assert.equal((await f.call(path,{headers:{Authorization:'Bearer '+token}})).status,404);
 }
 const legacy=await(await f.call('/api/stage-workshop/stable/catalog')).json();assert.equal(JSON.parse(Buffer.from(legacy.payload,'base64').toString()).entries.length,1);
 f.sql.close();
});


test('627 formal fourth batch exact six-byte pins, atomic activation, isolated old catalogues and paid-Pro downloads', {skip:!process.env.WORKSHOP_FOURTH_PACK_DIR}, async()=>{
 const {STABLE_V4_APPROVED}=await import('../src/stage-workshop-stable-v2.mjs');
 const d=process.env.WORKSHOP_FOURTH_PACK_DIR,f=fixture(),pub=setupWorkshopEnv(f);
 try{
 const A='/api/admin/stage-workshop/stable-v2',P='/api/stage-workshop/stable-v4',OLD='/api/stage-workshop/stable-v3',headers={...admin,'X-Tingyu-Product':'android'};
 const post=(path,body)=>f.call(path,{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)});
 const baseline=makeStagePackage({id:'ext:test.formal-fourth-baseline'});
 assert.equal((await f.call('/api/admin/stage-workshop/stable/package',{method:'PUT',headers,body:baseline.zipBytes})).status,201);
 assert.equal((await post('/api/admin/stage-workshop/stable/activate',{confirm:true})).status,200);
 const cat=async(path,host='https://feedback.20262000.xyz')=>{
  const r=await worker.fetch(new Request(host+path+'/catalog'),f.env);assert.equal(r.status,200,await r.clone().text());
  const env=await r.json(), raw=Buffer.from(env.payload,'base64');
  assert.equal(verify('sha256',raw,pub,Buffer.from(env.signature,'base64')),true);
  return JSON.parse(raw.toString());
 };
 const oldBefore=await cat(OLD),before=await cat(P);
 assert.equal(before.entries.length,1); assert.ok(before.sequence>=5_000_000_000);
 const entries=Object.entries(STABLE_V4_APPROVED).map(([id,pin])=>({id,versionCode:1,sha256:pin[0],previewSha256:pin[2]}));
 const action={confirm:true,entries,licenseReviewed:true,compatibilityReviewed:true,securityReviewed:true};
 assert.equal((await post(A+'/fourth/activate',action)).status,409);
 for(const [i,e] of entries.entries()){
  const slug=e.id.split('.')[1],bin=readFileSync(join(d,slug+'-v1.zip')),preview=readFileSync(join(d,slug+'.webp'));
  const bad=Buffer.from(bin);bad[bad.length-1]^=1;
  assert.equal((await f.call(A+'/scene/package',{method:'PUT',headers,body:bad})).status,400);
  const pack=await f.call(A+'/scene/package',{method:'PUT',headers,body:bin});assert.equal(pack.status,201,await pack.clone().text());
  const previewHeaders={...headers,'X-Stage-ID':e.id,'X-Stage-Version':'1','Content-Type':'image/webp'};
  if(i===0)assert.equal((await f.call(A+'/scene/preview',{method:'PUT',headers:previewHeaders,body:PREVIEW_WEBP})).status,409);
  const p=await f.call(A+'/scene/preview',{method:'PUT',headers:previewHeaders,body:preview});assert.equal(p.status,200,await p.clone().text());
  assert.equal((await post(A+'/scene/activate',{...action,id:e.id,versionCode:1,sha256:e.sha256})).status,409);
  if(i<5)assert.equal((await post(A+'/fourth/activate',action)).status,409);
  assert.equal((await cat(P)).entries.length,1);
 }
 assert.equal((await post(A+'/fourth/activate',{...action,licenseReviewed:false})).status,409);
 const activated=await post(A+'/fourth/activate',action); assert.equal(activated.status,200,await activated.clone().text());
 const after=await cat(P),oldAfter=await cat(OLD);
 assert.equal(after.entries.length,7);assert.ok(after.sequence>before.sequence);
 const backup=await cat(P,'https://tingyu-feedback-api.2473297053.workers.dev');
 assert.deepEqual(backup.entries,after.entries);assert.equal(backup.sequence,after.sequence);
 assert.ok(after.entries.filter(e=>entries.some(x=>x.id===e.manifest.id)).every(e=>e.downloadUrl.startsWith('https://feedback.20262000.xyz'+P+'/packages/')));
 assert.deepEqual(oldAfter.entries,oldBefore.entries);assert.deepEqual(oldAfter.revoked,oldBefore.revoked);
 assert.equal((await post(A+'/fourth/activate',action)).status,200);
 const anon=await f.call(A+'/fourth/state');assert.equal(anon.status,401);
 const grants=async cardType=>{
  const issued=await createAdminProCardsBatch(new Request('https://test.invalid/api/admin/pro/cards/batch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cardType,count:1})}),f.env,'admin');
  const {codes}=await issued.json(),device=await createSignedDevice(randomUUID()),auth=await(await redeemProCard(await device.redemption(codes[0]),f.env)).json();assert.ok(auth.deviceToken);
  return {device,token:auth.deviceToken};
 };
 const paid=await grants('full_lifetime'),partial=await grants('hifi_lifetime');
 const getTicket=async(prefix,grant,id)=>{const r=await grant.device.signReq(prefix+'/pro-ticket',{id,versionCode:1},grant.token);return f.call(prefix+'/pro-ticket',{method:'POST',headers:r.headers,body:await r.text()});};
 const tickets=[];
 for(const e of entries){
  const tail='/packages/'+encodeURIComponent(e.id)+'/1',path=P+tail;
  assert.equal((await f.call(OLD+tail)).status,404);
  assert.equal((await getTicket(OLD,paid,e.id)).status,404);
  assert.equal((await f.call(path)).status,403);
  assert.equal((await getTicket(P,partial,e.id)).status,403);
  const ok=await getTicket(P,paid,e.id);assert.equal(ok.status,200,await ok.clone().text());const token=(await ok.json()).token;tickets.push([path,token]);
  for(const host of ['https://feedback.20262000.xyz','https://tingyu-feedback-api.2473297053.workers.dev']){
   const download=await worker.fetch(new Request(host+path,{headers:{Authorization:'Bearer '+token}}),f.env);assert.equal(download.status,200);
   assert.equal(createHash('sha256').update(Buffer.from(await download.arrayBuffer())).digest('hex'),e.sha256);
  }
  assert.equal((await f.call(OLD+tail,{headers:{Authorization:'Bearer '+token}})).status,404);
 }
 assert.equal((await post(A+'/scene/retire',{...action,id:entries[0].id,versionCode:1,sha256:entries[0].sha256})).status,409);
 assert.equal((await post(A+'/fourth/retire',action)).status,200);
 const retired=await cat(P),unchanged=await cat(OLD);
 assert.ok(retired.sequence>after.sequence);assert.equal(retired.entries.length,1);assert.equal(retired.revoked.length,6);
 assert.deepEqual(unchanged.entries,oldBefore.entries);assert.deepEqual(unchanged.revoked,oldBefore.revoked);
 for(const [path,token] of tickets)assert.equal((await f.call(path,{headers:{Authorization:'Bearer '+token}})).status,404);
 assert.equal((await post(A+'/fourth/activate',action)).status,409);
 }finally{f.sql.close();}
});
