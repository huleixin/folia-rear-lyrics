import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto';
import { fixture, admin, read } from './harness.mjs';
import { EXPECTED_APK_CERT_SHA256 } from '../src/releases.mjs';
import { verifyUpdateManifest } from '../../shared/updateProtocol.mjs';

function makeFakeApk(sizeBytes = 1200 * 1024, tag = 'beta') {
    const buf = Buffer.alloc(sizeBytes, 0x50);
    buf.write(`TINGYU-APK-${tag}`, 0);
    const sha256 = createHash('sha256').update(buf).digest('hex');
    return { buf, sha256, sizeBytes };
}

function setupPromoteEnv(f) {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const spkiBase64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    const privateKeyJwk = privateKey.export({ format: 'jwk' });

    f.env.RELEASE_PREPARE_TOKEN = 'test-prepare-token-only';
    f.env.RELEASE_PUBLISH_SECRET = 'test-publish-secret-only';
    f.env.UPDATE_SIGNING_KEY_ID = 'tingyu-policy-2026-k1';
    f.env.UPDATE_SIGNING_PRIVATE_KEY_JWK = JSON.stringify({
        keyId: 'tingyu-policy-2026-k1',
        privateKeyJwk,
    });
    f.env.GITHUB_DISPATCH_TOKEN = 'test-gh-dispatch-token';
    f.env.PROMOTE_RUNNER_SECRET = 'test-promote-runner-secret';

    return {
        prepareHeaders: { Authorization: 'Bearer test-prepare-token-only' },
        trustedKeys: { 'tingyu-policy-2026-k1': spkiBase64 },
        publishSecret: 'test-publish-secret-only',
        runnerHeaders: { Authorization: 'Bearer test-promote-runner-secret' },
    };
}

async function createPublishedBeta(f, creds, { versionName, versionCode, apk }) {
    const id = `rel-private_beta-${versionName}-${versionCode}`;
    const reg = await f.call('/api/admin/releases/candidates', {
        method: 'POST',
        headers: { ...creds.prepareHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            id,
            channel: 'private_beta',
            versionName,
            versionCode,
            apkSizeBytes: apk.sizeBytes,
            sha256: apk.sha256,
            apkCertSha256: EXPECTED_APK_CERT_SHA256,
            gitCommit: 'abc12345',
            releaseNotes: `内测版 v${versionName} 更新说明`,
            forceUpdate: true,
            minSupportedVersionCode: versionCode,
            downloadUrls: [{ id: 'beta-r2-primary', label: 'R2', url: 'https://feedback.20262000.xyz/api/beta/download', priority: 1 }],
        }),
    });
    assert.equal(reg.status, 201);

    const up = await f.call(`/api/admin/beta/apks/${id}`, {
        method: 'PUT',
        headers: { ...creds.prepareHeaders, 'Content-Type': 'application/vnd.android.package-archive' },
        body: apk.buf,
    });
    assert.equal(up.status, 200);

    const app = await f.call(`/api/admin/releases/${id}`, {
        method: 'PATCH',
        headers: { ...admin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewAction: 'approve', forceUpdate: true, minSupportedVersionCode: versionCode }),
    });
    assert.equal(app.status, 200);
    const appData = await app.json();

    const pub = await f.call(`/api/admin/releases/${id}/publish`, {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json', 'X-Publish-Secret': creds.publishSecret },
        body: JSON.stringify({
            confirmNonce: randomBytes(16).toString('hex'),
            expectedDigest: appData.release.approved_digest,
            expectedSha256: apk.sha256,
        }),
    });
    assert.equal(pub.status, 200);
    return id;
}

test('promote authorization & role isolation: blocks read, prepare, missing/bad publish secret & unauthenticated runner', async () => {
    const f = fixture();
    const creds = setupPromoteEnv(f);
    const apk = makeFakeApk(1200 * 1024, 'b1');
    const betaId = await createPublishedBeta(f, creds, { versionName: '1.5.90', versionCode: 306, apk });

    // read role blocked
    const rRead = await f.call('/api/admin/beta/promote', {
        method: 'POST',
        headers: { ...read, 'Content-Type': 'application/json', 'X-Publish-Secret': creds.publishSecret },
        body: JSON.stringify({ sourceReleaseId: betaId, confirmRealDeviceTested: true, confirmNonce: randomBytes(16).toString('hex') }),
    });
    assert.equal(rRead.status, 403);

    // prepare role blocked
    const rPrep = await f.call('/api/admin/beta/promote', {
        method: 'POST',
        headers: { ...creds.prepareHeaders, 'Content-Type': 'application/json', 'X-Publish-Secret': creds.publishSecret },
        body: JSON.stringify({ sourceReleaseId: betaId, confirmRealDeviceTested: true, confirmNonce: randomBytes(16).toString('hex') }),
    });
    assert.equal(rPrep.status, 403);

    // missing real device test confirmation blocked
    const rNoTest = await f.call('/api/admin/beta/promote', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json', 'X-Publish-Secret': creds.publishSecret },
        body: JSON.stringify({ sourceReleaseId: betaId, confirmRealDeviceTested: false, confirmNonce: randomBytes(16).toString('hex') }),
    });
    assert.equal(rNoTest.status, 400);

    // bad publish secret blocked
    const rBadSec = await f.call('/api/admin/beta/promote', {
        method: 'POST',
        headers: { ...admin, 'Content-Type': 'application/json', 'X-Publish-Secret': 'wrong-secret' },
        body: JSON.stringify({ sourceReleaseId: betaId, confirmRealDeviceTested: true, confirmNonce: randomBytes(16).toString('hex') }),
    });
    assert.equal(rBadSec.status, 403);

    // unauthenticated runner blocked
    const rRunner = await f.call('/api/promote/runner/jobs/prom-fake/claim', {
        method: 'POST',
        headers: { Authorization: 'Bearer wrong-runner', 'Content-Type': 'application/json' },
        body: '{}',
    });
    assert.equal(rRunner.status, 403);
});

test('promote end-to-end cloud workflow: non-latest beta selection, R2 stream, dual-node verify, ECDSA policy & testing migration', async () => {
    const f = fixture();
    const creds = setupPromoteEnv(f);
    const apk1 = makeFakeApk(1200 * 1024, 'v306');
    const apk2 = makeFakeApk(1210 * 1024, 'v307');
    const beta1Id = await createPublishedBeta(f, creds, { versionName: '1.5.90', versionCode: 306, apk: apk1 });
    await createPublishedBeta(f, creds, { versionName: '1.5.91', versionCode: 307, apk: apk2 });

    const cnbUrl = 'https://cnb.cool/tingyu-2026/releases/-/releases/download/v1.5.90/tingyu-1.5.90-release.apk';
    const ghUrl = 'https://github.com/huleixin/folia-rear-lyrics/releases/download/v1.5.90/tingyu-1.5.90-release.apk';

    const origFetch = globalThis.fetch;
    globalThis.fetch = async (url, opts = {}) => {
        const u = String(url);
        if (u.includes('/actions/workflows/') && u.endsWith('/dispatches')) {
            return new Response(null, { status: 204 });
        }
        if (u === cnbUrl || u === ghUrl) {
            return new Response(apk1.buf.subarray(0, 1), {
                status: 206,
                headers: {
                    'Content-Type': 'application/vnd.android.package-archive',
                    'Content-Range': `bytes 0-0/${apk1.sizeBytes}`,
                    'Content-Length': '1',
                },
            });
        }
        return origFetch(url, opts);
    };

    try {
        // Select older beta1 (non-latest!) to promote
        const startRes = await f.call('/api/admin/beta/promote', {
            method: 'POST',
            headers: { ...admin, 'Content-Type': 'application/json', 'X-Publish-Secret': creds.publishSecret },
            body: JSON.stringify({
                sourceReleaseId: beta1Id,
                confirmRealDeviceTested: true,
                confirmNonce: randomBytes(16).toString('hex'),
                idempotencyKey: 'idem-promote-306',
                forceUpdate: false,
                minSupportedVersionCode: 300,
                releaseNotes: '正式版 v1.5.90 发布说明（已真机验证）',
                syncTesting: true,
            }),
        });
        assert.equal(startRes.status, 202);
        const startData = await startRes.json();
        const jobId = startData.job.id;

        // Idempotent replay returns same job
        const dupRes = await f.call('/api/admin/beta/promote', {
            method: 'POST',
            headers: { ...admin, 'Content-Type': 'application/json', 'X-Publish-Secret': creds.publishSecret },
            body: JSON.stringify({
                sourceReleaseId: beta1Id,
                confirmRealDeviceTested: true,
                confirmNonce: randomBytes(16).toString('hex'),
                idempotencyKey: 'idem-promote-306',
            }),
        });
        assert.equal(dupRes.status, 200);
        assert.equal((await dupRes.json()).job.id, jobId);

        // Concurrent different job rejected with 409
        const concRes = await f.call('/api/admin/beta/promote', {
            method: 'POST',
            headers: { ...admin, 'Content-Type': 'application/json', 'X-Publish-Secret': creds.publishSecret },
            body: JSON.stringify({
                sourceReleaseId: beta1Id,
                confirmRealDeviceTested: true,
                confirmNonce: randomBytes(16).toString('hex'),
                idempotencyKey: 'different-key',
            }),
        });
        assert.equal(concRes.status, 409);

        // Runner claims job & streams R2 APK
        const claimRes = await f.call(`/api/promote/runner/jobs/${jobId}/claim`, {
            method: 'POST',
            headers: { ...creds.runnerHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: 'promote' }),
        });
        assert.equal(claimRes.status, 200);
        const claimData = await claimRes.json();
        const apkPath = new URL(claimData.apkDownloadUrl).pathname + new URL(claimData.apkDownloadUrl).search;
        const dlRes = await f.call(apkPath, { method: 'GET' });
        assert.equal(dlRes.status, 200);
        const dlBuf = Buffer.from(await dlRes.arrayBuffer());
        assert.equal(createHash('sha256').update(dlBuf).digest('hex'), apk1.sha256);

        const richNotes = { schemaVersion: 1, blocks: [{ type: 'heading', level: 1, runs: [{ text: '正式版 v1.5.90 发布说明（已真机验证）', bold: true, color: 'accent' }] }] };
        const targetDraft = await f.call('/api/admin/releases/candidates', {
            method: 'POST',
            headers: { ...creds.prepareHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: 'rel-stable-1.5.90-306', channel: 'stable', versionName: '1.5.90', versionCode: 306,
                apkSizeBytes: apk1.sizeBytes, sha256: apk1.sha256, apkCertSha256: EXPECTED_APK_CERT_SHA256,
                releaseNotes: '正式版 v1.5.90 发布说明（已真机验证）', richNotes, downloadUrls: [],
            }),
        });
        assert.equal(targetDraft.status, 201);

        // Runner finalizes with verified nodes
        const finRes = await f.call(`/api/promote/runner/jobs/${jobId}/finalize`, {
            method: 'POST',
            headers: { ...creds.runnerHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                cnbTag: 'v1.5.90',
                cnbReleaseId: '999',
                downloadUrls: [
                    { id: 'cnb-primary', label: 'CNB', url: cnbUrl, priority: 1 },
                    { id: 'github-backup', label: 'GitHub', url: ghUrl, priority: 2 },
                ],
                nodeVerifications: {
                    'cnb-primary': { accessible: true, sizeBytes: apk1.sizeBytes, sha256: apk1.sha256, certSha256: EXPECTED_APK_CERT_SHA256, latencyMs: 50 },
                    'github-backup': { accessible: true, sizeBytes: apk1.sizeBytes, sha256: apk1.sha256, certSha256: EXPECTED_APK_CERT_SHA256, latencyMs: 80 },
                },
            }),
        });
        assert.equal(finRes.status, 200);
        const finData = await finRes.json();
        assert.equal((await verifyUpdateManifest(finData.stableManifest, creds.trustedKeys)).ok, true);
        assert.deepEqual(finData.stableManifest.richNotes, richNotes);
        assert.equal((await verifyUpdateManifest(finData.testingManifest, creds.trustedKeys)).ok, true);
        assert.equal(finData.stableManifest.downloadUrls.some(u => u.url.includes('/api/beta/download')), false);

        // Runner reports static sync success
        const syncRes = await f.call(`/api/promote/runner/jobs/${jobId}/sync-result`, {
            method: 'POST',
            headers: { ...creds.runnerHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({ cnbSynced: true }),
        });
        assert.equal(syncRes.status, 200);

        const jobDetail = await (await f.call(`/api/admin/beta/promote/jobs/${jobId}`, { headers: admin })).json();
        assert.equal(jobDetail.job.status, 'succeeded');

        // Public stable & testing policies live and verified
        const pubStable = await (await f.call('/api/public/update/stable')).json();
        assert.equal(pubStable.latestVersionCode, 306);
        assert.equal(pubStable.sha256, apk1.sha256);
    } finally {
        globalThis.fetch = origFetch;
    }
});

test('R2 protection prevents cleanup deletion of protected promote APK & monotonic version enforced', async () => {
    const f = fixture();
    const creds = setupPromoteEnv(f);
    const apk1 = makeFakeApk(1200 * 1024, 'old-protected');
    const apk2 = makeFakeApk(1200 * 1024, 'new-2');
    const apk3 = makeFakeApk(1200 * 1024, 'new-3');
    const apk4 = makeFakeApk(1200 * 1024, 'new-4');

    const beta1 = await createPublishedBeta(f, creds, { versionName: '1.5.90', versionCode: 306, apk: apk1 });
    f.sql.prepare('UPDATE beta_apk_objects SET protected_for_promote=1 WHERE release_id=?').run(beta1);

    await createPublishedBeta(f, creds, { versionName: '1.5.91', versionCode: 307, apk: apk2 });
    await createPublishedBeta(f, creds, { versionName: '1.5.92', versionCode: 308, apk: apk3 });
    await createPublishedBeta(f, creds, { versionName: '1.5.93', versionCode: 309, apk: apk4 });

    const stillThere = f.sql.prepare('SELECT release_id FROM beta_apk_objects WHERE release_id=?').get(beta1);
    assert.equal(stillThere?.release_id, beta1);

    // Insert a published stable 308 and verify monotonic check blocks promoting 306
    f.sql.prepare(
        `INSERT INTO releases(id, channel, status, version_name, version_code, sha256, apk_cert_sha256, apk_size_bytes, created_at, updated_at, published_at)
         VALUES('rel-stable-1.5.92-308','stable','published','1.5.92',308,?,?,?,1,1,1)`,
    ).run(apk3.sha256, EXPECTED_APK_CERT_SHA256, apk3.sizeBytes);

    const candRes = await (await f.call('/api/admin/beta/promote/candidates', { headers: admin })).json();
    const b1Cand = candRes.candidates.find(c => c.id === beta1);
    assert.equal(b1Cand.feasibility.feasible, false);
    assert.equal(b1Cand.feasibility.monotonicOk, false);
});

test('failure protection: node failure aborts before stable policy; sync_failed preserves live policy & allows safe retry', async () => {
    const f = fixture();
    const creds = setupPromoteEnv(f);
    const apk = makeFakeApk(1200 * 1024, 'fail-prot');
    const betaId = await createPublishedBeta(f, creds, { versionName: '1.5.95', versionCode: 310, apk });

    const origFetch = globalThis.fetch;
    const cnbUrl = 'https://cnb.cool/tingyu-2026/releases/-/releases/download/v1.5.95/tingyu-1.5.95-release.apk';
    const ghUrl = 'https://github.com/huleixin/folia-rear-lyrics/releases/download/v1.5.95/tingyu-1.5.95-release.apk';
    let dispatchCount = 0;

    globalThis.fetch = async (url, opts = {}) => {
        const u = String(url);
        if (u.includes('/actions/workflows/') && u.endsWith('/dispatches')) {
            dispatchCount++;
            return new Response(null, { status: 204 });
        }
        if (u === cnbUrl || u === ghUrl) {
            return new Response(apk.buf.subarray(0, 1), {
                status: 206,
                headers: {
                    'Content-Type': 'application/vnd.android.package-archive',
                    'Content-Range': `bytes 0-0/${apk.sizeBytes}`,
                    'Content-Length': '1',
                },
            });
        }
        return origFetch(url, opts);
    };

    try {
        const start1 = await (await f.call('/api/admin/beta/promote', {
            method: 'POST',
            headers: { ...admin, 'Content-Type': 'application/json', 'X-Publish-Secret': creds.publishSecret },
            body: JSON.stringify({
                sourceReleaseId: betaId,
                confirmRealDeviceTested: true,
                confirmNonce: randomBytes(16).toString('hex'),
            }),
        })).json();
        const job1 = start1.job.id;

        // Node digest mismatch in finalize aborts without publishing stable
        const badFin = await f.call(`/api/promote/runner/jobs/${job1}/finalize`, {
            method: 'POST',
            headers: { ...creds.runnerHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                downloadUrls: [
                    { id: 'cnb-primary', label: 'CNB', url: cnbUrl, priority: 1 },
                    { id: 'github-backup', label: 'GitHub', url: ghUrl, priority: 2 },
                ],
                nodeVerifications: {
                    'cnb-primary': { accessible: true, sizeBytes: apk.sizeBytes, sha256: '0'.repeat(64), certSha256: EXPECTED_APK_CERT_SHA256 },
                    'github-backup': { accessible: true, sizeBytes: apk.sizeBytes, sha256: apk.sha256, certSha256: EXPECTED_APK_CERT_SHA256 },
                },
            }),
        });
        assert.equal(badFin.status, 400);
        await f.call(`/api/promote/runner/jobs/${job1}/fail`, {
            method: 'POST',
            headers: { ...creds.runnerHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({ step: 'verifying_nodes', errorCode: 'sha_mismatch', errorMessage: 'CNB 摘要不一致' }),
        });
        assert.equal((await f.call('/api/public/update/stable')).status, 404);

        // Start second job, finalize succeeds, then static sync fails -> sync_failed
        const start2 = await (await f.call('/api/admin/beta/promote', {
            method: 'POST',
            headers: { ...admin, 'Content-Type': 'application/json', 'X-Publish-Secret': creds.publishSecret },
            body: JSON.stringify({
                sourceReleaseId: betaId,
                confirmRealDeviceTested: true,
                confirmNonce: randomBytes(16).toString('hex'),
            }),
        })).json();
        const job2 = start2.job.id;
        await f.call(`/api/promote/runner/jobs/${job2}/finalize`, {
            method: 'POST',
            headers: { ...creds.runnerHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({
                downloadUrls: [
                    { id: 'cnb-primary', label: 'CNB', url: cnbUrl, priority: 1 },
                    { id: 'github-backup', label: 'GitHub', url: ghUrl, priority: 2 },
                ],
                nodeVerifications: {
                    'cnb-primary': { accessible: true, sizeBytes: apk.sizeBytes, sha256: apk.sha256, certSha256: EXPECTED_APK_CERT_SHA256 },
                    'github-backup': { accessible: true, sizeBytes: apk.sizeBytes, sha256: apk.sha256, certSha256: EXPECTED_APK_CERT_SHA256 },
                },
            }),
        });
        await f.call(`/api/promote/runner/jobs/${job2}/sync-result`, {
            method: 'POST',
            headers: { ...creds.runnerHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({ cnbSynced: false, errorMessage: 'cnb git push timeout' }),
        });

        // Stable policy is live even though static sync failed
        const liveStable = await (await f.call('/api/public/update/stable')).json();
        assert.equal(liveStable.policyRevision, 1);

        // Safe retry sync does NOT increment policyRevision
        const retryRes = await f.call(`/api/admin/beta/promote/jobs/${job2}/retry-sync`, {
            method: 'POST',
            headers: { ...admin, 'Content-Type': 'application/json' },
            body: '{}',
        });
        assert.equal(retryRes.status, 202);
        assert.equal(dispatchCount, 3);
        await f.call(`/api/promote/runner/jobs/${job2}/sync-result`, {
            method: 'POST',
            headers: { ...creds.runnerHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({ cnbSynced: true }),
        });
        const liveAfterRetry = await (await f.call('/api/public/update/stable')).json();
        assert.equal(liveAfterRetry.policyRevision, 1);
    } finally {
        globalThis.fetch = origFetch;
    }
});
