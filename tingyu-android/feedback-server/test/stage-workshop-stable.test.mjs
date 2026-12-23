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

function makeStagePackage({ id = 'ext:test.prostage', versionCode = 1, access = 'pro' } = {}) {
    const stageJson = Buffer.from('{"renderer":"lyrics-geometry-v1","color":"#FFFFFF","accentColor":"#3366FF","backgroundColor":"#000000","shape":"circle"}');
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
