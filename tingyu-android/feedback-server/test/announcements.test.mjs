import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createDecipheriv, createHash, createPublicKey, diffieHellman, hkdfSync, sign } from 'node:crypto';
import { fixture, admin, read } from './harness.mjs';
import { verifyAnnouncementFeed, verifyUpdateManifest } from '../../shared/updateProtocol.mjs';

function makeKeyPair() {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    return {
        keyId: 'tingyu-policy-2026-k1',
        privateKeyJwk: privateKey.export({ format: 'jwk' }),
        publicSpkiB64: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
    };
}

function makeBetaPopHeaders(pathName, bodyText, installId, deviceToken, privKey) {
    const ts = Date.now();
    const nonce = 'n-' + Math.random().toString(36).slice(2) + '-' + ts;
    const bodyHash = createHash('sha256').update(bodyText).digest('hex');
    const canonical = `POST|${pathName}|${installId}|${ts}|${nonce}|${bodyHash}`;
    const sig = sign('sha256', Buffer.from(canonical), privKey).toString('base64');
    return {
        'Content-Type': 'application/json',
        'X-Beta-Install-Id': installId,
        'X-Beta-Token': deviceToken,
        'X-Beta-Timestamp': String(ts),
        'X-Beta-Nonce': nonce,
        'X-Beta-Signature': sig,
    };
}

test('operational announcements: rich-text validation, strict public/private_beta isolation, metrics & CNB bundle', async () => {
    const f = fixture();
    const kp = makeKeyPair();
    f.env.UPDATE_SIGNING_PRIVATE_KEY_JWK = JSON.stringify({ keyId: kp.keyId, privateKeyJwk: kp.privateKeyJwk });
    f.env.RELEASE_PUBLISH_SECRET = 'pub-secret-test';
    const trusted = { [kp.keyId]: kp.publicSpkiB64 };

    // 1. Reject unsafe http:// link in richContent
    const badRes = await f.call('/api/admin/announcements', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            title: 'Bad Link',
            kind: 'notice',
            scope: 'all',
            richContent: { schemaVersion: 1, blocks: [{ type: 'paragraph', runs: [{ text: 'click', link: 'http://evil.invalid' }] }] },
        }),
    });
    assert.equal(badRes.status, 400);

    // 2. Create & publish a public announcement
    const pubCreate = await f.call('/api/admin/announcements', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            title: '公开春季说明',
            kind: 'donation',
            scope: 'all',
            frequencyCap: 'once_per_device',
            priority: 200,
            richContent: {
                schemaVersion: 1,
                blocks: [
                    { type: 'heading', level: 1, runs: [{ text: '感谢支持听屿', bold: true }] },
                    { type: 'paragraph', runs: [{ text: '完全自愿赞赏', color: 'accent' }] },
                ],
            },
            primaryButton: { label: '请作者喝杯咖啡', action: 'open_donate', target: '' },
            secondaryButton: { label: '稍后再说', action: 'close', target: '' },
            publishNow: true,
        }),
    });
    assert.equal(pubCreate.status, 201);
    const pubItem = (await pubCreate.json()).item;
    assert.equal(pubItem.status, 'active');

    f.sql.prepare("INSERT INTO beta_devices(id,install_id_hash,token_hash,public_key_spki,role,status,activated_at,last_verified_at) VALUES(?,?,?,?,?,'active',?,?)")
        .run('dev-only-me-1234', 'install-hash', 'token-hash', 'test-key', 'developer', Date.now(), Date.now());
    // 3. Create & publish a private_beta-only targeted announcement
    const betaCreate = await f.call('/api/admin/announcements', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            title: '私有内测定向测试公告',
            kind: 'notice',
            scope: 'specific_beta_devices',
            targetDeviceIds: ['dev-only-me-1234'],
            richContent: { schemaVersion: 1, blocks: [{ type: 'paragraph', runs: [{ text: '仅限指定内测设备可见' }] }] },
            publishNow: true,
        }),
    });
    assert.equal(betaCreate.status, 201);

    // 4. Verify /api/public/announcements has ONLY public item & passes ECDSA signature verification
    const feedRes = await f.call('/api/public/announcements');
    assert.equal(feedRes.status, 200);
    const feed = await feedRes.json();
    const v = await verifyAnnouncementFeed(feed, trusted);
    assert.equal(v.ok, true);
    assert.equal(feed.items.length, 1);
    assert.equal(feed.items[0].id, pubItem.id);

    // 5. Read-only role cannot mutate announcements
    const readBlock = await f.call('/api/admin/announcements', {
        method: 'POST',
        headers: { ...read, 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'x', richContent: { schemaVersion: 1, blocks: [] } }),
    });
    assert.equal(readBlock.status, 403);

    // 6. Anonymous metrics aggregation
    const mRes = await f.call('/api/public/announcements/metrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ announcementId: pubItem.id, event: 'impression', anonKey: 'anon-1' }),
    });
    assert.equal(mRes.status, 200);
    const listRes = await f.call('/api/admin/announcements', { headers: admin });
    const listJson = await listRes.json();
    const found = listJson.items.find(x => x.id === pubItem.id);
    assert.equal(found.metrics.impressions, 1);
    assert.equal(found.metrics.uniqueDevices, 1);

    // 7. Withdraw removes from public feed
    const wdRes = await f.call(`/api/admin/announcements/${pubItem.id}/withdraw`, {
        method: 'POST',
        headers: admin,
        body: '{}',
    });
    assert.equal(wdRes.status, 200);
    const feedAfter = await (await f.call('/api/public/announcements')).json();
    assert.equal(feedAfter.items.length, 0);
});

test('private beta encPublicKeySpki registration, /api/beta/announcements & vault-source', async () => {
    const f = fixture();
    const kp = makeKeyPair();
    f.env.UPDATE_SIGNING_PRIVATE_KEY_JWK = JSON.stringify({ keyId: kp.keyId, privateKeyJwk: kp.privateKeyJwk });
    f.env.RELEASE_PUBLISH_SECRET = 'pub-secret-test';

    const invRes = await f.call('/api/admin/beta/invites', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'developer', note: 'DevPhone', ttlHours: 24 }),
    });
    const inv = (await invRes.json()).invite;
    const { publicKey: popPub, privateKey: popPriv } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const { publicKey: encPub, privateKey: encPriv } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const installId = '11111111-2222-4333-8444-555555555555';
    const redeemRes = await f.call('/api/beta/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            code: inv.code,
            installId,
            publicKeySpki: popPub.export({ format: 'der', type: 'spki' }).toString('base64'),
            encPublicKeySpki: encPub.export({ format: 'der', type: 'spki' }).toString('base64'),
            deviceModel: 'Pixel',
        }),
    });
    assert.equal(redeemRes.status, 200);
    const { deviceId, deviceToken } = await redeemRes.json();
    const targetList = await (await f.call('/api/admin/announcements/target-devices', { headers: admin })).json();
    assert.deepEqual(targetList.devices.map(d => d.id), [deviceId]);
    assert.equal((await f.call('/api/admin/announcements/target-devices', { headers: read })).status, 403);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aKJIaAAAAAElFTkSuQmCC', 'base64');
    const upload = await f.call('/api/admin/announcements/images', {
        method: 'POST', headers: { ...admin, 'Content-Type': 'image/png', 'X-Image-Visibility': 'private_beta' }, body: png,
    });
    assert.equal(upload.status, 201);
    const img = await upload.json();
    assert.equal((await f.call('/api/public/announcements/images/' + img.filename)).status, 404);
    assert.equal((await f.call(img.cfUrl, { headers: admin })).status, 200);

    const created = await f.call('/api/admin/announcements', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            title: '内测专属公告',
            kind: 'notice',
            scope: 'specific_beta_devices',
            targetDeviceIds: [deviceId],
            richContent: { schemaVersion: 1, blocks: [
                { type: 'paragraph', runs: [{ text: 'Hello Beta' }] },
                { type: 'image', assetId: img.id, cnbUrl: img.cnbUrl, cfUrl: 'https://test.invalid' + img.cfUrl },
            ] },
            publishNow: true,
        }),
    });

    assert.equal(created.status, 201);
    const { item } = await created.json();
    const annBody = JSON.stringify({ installId, activeChannel: 'private_beta' });
    const annRes = await f.call('/api/beta/announcements', {
        method: 'POST',
        headers: makeBetaPopHeaders('/api/beta/announcements', annBody, installId, deviceToken, popPriv),
        body: annBody,
    });
    assert.equal(annRes.status, 200);
    const annJson = await annRes.json();
    assert.equal(annJson.feed.items.length, 1);
    assert.equal(annJson.feed.items[0].title, '内测专属公告');
    const verify = await verifyAnnouncementFeed(annJson.feed, { [kp.keyId]: kp.publicSpkiB64 });
    assert.ok(verify.ok);
    const block = annJson.feed.items[0].richContent.blocks[1];
    const publicView = await (await f.call('/api/public/announcements')).json();
    assert.ok(!publicView.items.some(x => x.id === item.id));
    const imageResponse = await f.call(new URL(block.cfUrl).pathname);
    assert.equal(imageResponse.status, 200);
    assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), png);

    const secondInvite = await (await f.call('/api/admin/beta/invites', {
        method: 'POST', headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'tester', note: 'non-target' }),
    })).json();
    const secondInstall = '22222222-2222-4333-8444-555555555555';
    const second = await (await f.call('/api/beta/redeem', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installId: secondInstall, code: secondInvite.invite.code,
            publicKeySpki: popPub.export({ format: 'der', type: 'spki' }).toString('base64'),
            encPublicKeySpki: encPub.export({ format: 'der', type: 'spki' }).toString('base64') }),
    })).json();
    const secondBody = JSON.stringify({ installId: secondInstall, activeChannel: 'private_beta' });
    const secondFeed = await (await f.call('/api/beta/announcements', {
        method: 'POST', headers: makeBetaPopHeaders('/api/beta/announcements', secondBody, secondInstall, second.deviceToken, popPriv),
        body: secondBody,
    })).json();
    assert.ok((await verifyAnnouncementFeed(secondFeed.feed, { [kp.keyId]: kp.publicSpkiB64 })).ok);
    assert.deepEqual(secondFeed.feed.items, []);

    const vsRes = await f.call('/api/admin/beta/vault-source', { headers: admin });
    assert.equal(vsRes.status, 200);
    const vs = await vsRes.json();
    assert.equal(vs.activeDevices.length, 2);
    assert.ok(vs.activeDevices.find(d => d.id === deviceId).encPublicKeySpki);
    assert.deepEqual(vs.activeDevices.find(d => d.id === second.deviceId).announcementsFeed.items, []);
    assert.equal((await f.call('/api/admin/beta/vault-source', { headers: read })).status, 403);
    const encrypted = await f.call('/api/admin/announcements/encrypted-images/' + img.filename, { headers: admin });
    const bytes = Buffer.from(await encrypted.arrayBuffer());
    const [key, iv] = new URL(block.cnbUrl).hash.slice('#ty-ann-v1='.length).split('.').map(x => Buffer.from(x, 'base64url'));
    const decoder = createDecipheriv('aes-256-gcm', key, iv);
    decoder.setAuthTag(bytes.subarray(-16));
    assert.deepEqual(Buffer.concat([decoder.update(bytes.subarray(0, -16)), decoder.final()]), png);
    f.env.PROMOTE_RUNNER_SECRET = 'fixture-announcement-runner';
    assert.equal((await f.call('/api/announcements/runner/bundle', { headers: admin })).status, 401);
    const runnerHeaders = { Authorization: 'Bearer ' + f.env.PROMOTE_RUNNER_SECRET };
    const bundle = await (await f.call('/api/announcements/runner/bundle', { headers: runnerHeaders })).json();
    assert.ok(!JSON.stringify(bundle).includes(item.title));
    const deviceHash = createHash('sha256').update(deviceId).digest('hex');
    const envelope = bundle.files['beta-vault/announcement-envelopes/' + deviceHash + '.json'];
    const ephemeral = createPublicKey({ key: Buffer.from(envelope.ephemeralPublicKeySpki, 'base64'), format: 'der', type: 'spki' });
    const shared = diffieHellman({ privateKey: encPriv, publicKey: ephemeral });
    const envelopeKey = Buffer.from(hkdfSync('sha256', shared, Buffer.alloc(0), 'tingyu-beta-vault-v1', 32));
    const cipher = Buffer.from(envelope.ciphertextWithTagB64, 'base64');
    const decrypt = createDecipheriv('aes-256-gcm', envelopeKey, Buffer.from(envelope.ivB64, 'base64'));
    decrypt.setAuthTag(cipher.subarray(-16));
    const deviceBundle = JSON.parse(Buffer.concat([decrypt.update(cipher.subarray(0, -16)), decrypt.final()]));
    assert.equal(deviceBundle.announcementsFeed.items[0].id, item.id);
    assert.equal((await f.call('/api/announcements/runner/report', {
        method: 'POST', headers: { ...runnerHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: 'private_beta', feedRevision: bundle.revisions.private_beta - 1, ok: true }),
    })).status, 409);
    await f.call('/api/admin/announcements/' + item.id + '/withdraw', { method: 'POST', headers: admin });
    assert.equal((await f.call(new URL(block.cfUrl).pathname)).status, 404);
});

test('direct targeted publish validates the target, retries safely and reports signing failure separately', async () => {
    const f = fixture();
    const payload = { requestId: crypto.randomUUID(), title: '仅定向', scope: 'specific_beta_devices', targetDeviceIds: [],
        richContent: { schemaVersion: 1, blocks: [{ type: 'paragraph', runs: [{ text: '正文' }] }] }, publishNow: true };
    const post = (path, body) => f.call(path, { method: 'POST', headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify(body) });
    const blocked = await post('/api/admin/announcements', payload);
    assert.equal(blocked.status, 400);
    assert.equal((await blocked.json()).error, 'target_beta_devices_required');
    f.sql.prepare("INSERT INTO beta_devices(id,install_id_hash,token_hash,public_key_spki,role,status,activated_at,last_verified_at) VALUES(?,?,?,?,?,'active',?,?)")
        .run('dev-test-target', 'hash-A', 'hash-B', 'test-key', 'developer', Date.now(), Date.now());
    payload.targetDeviceIds = ['dev-test-target'];
    const saved = await (await post('/api/admin/announcements', payload)).json();
    assert.equal(saved.distribution.cloudflare, 'failed');
    const kp = makeKeyPair();
    f.env.UPDATE_SIGNING_PRIVATE_KEY_JWK = JSON.stringify({ keyId: kp.keyId, privateKeyJwk: kp.privateKeyJwk });
    f.env.RELEASE_PUBLISH_SECRET = 'pub-secret-test';
    const repeated = await (await post('/api/admin/announcements', payload)).json();
    assert.equal(repeated.item.id, saved.item.id);
    assert.equal(repeated.distribution.cloudflare, 'signed');
    assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM announcements').get().n, 1);
});
