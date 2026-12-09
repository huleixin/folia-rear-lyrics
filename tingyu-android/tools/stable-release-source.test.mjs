import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { checkPublicStableSource } from './stable-release-source.mjs';
import { stableSourceLocation } from '../shared/stableReleaseSource.mjs';

test('stable verifies a publicly listed source archive against the same APK, including its downloaded bytes', async () => {
    const contents = Buffer.from('source archive fixture');
    const apk = { versionName: '1.5.300', versionCode: 516, sha256: 'a'.repeat(64) };
    const location = stableSourceLocation(apk.versionName);
    const source = {
        schemaVersion: 1, commit: 'b'.repeat(40), versionName: apk.versionName, versionCode: apk.versionCode,
        apkSha256: apk.sha256, archiveSizeBytes: contents.length,
        archiveSha256: createHash('sha256').update(contents).digest('hex'),
    };
    const release = {
        tag_name: location.tag, draft: false, body: location.archiveUrl + '\n' + source.archiveSha256,
        assets: [{
            name: location.assetName, state: 'uploaded', size: source.archiveSizeBytes,
            digest: 'sha256:' + source.archiveSha256, browser_download_url: location.archiveUrl,
        }],
    };
    const fetchSource = (metadata, bytes) => async (url) => {
        if (url === location.releaseApi) return Response.json(metadata);
        assert.equal(url, location.archiveUrl);
        return new Response(bytes);
    };
    assert.equal(await checkPublicStableSource(source, apk, fetchSource(release, contents)), location.archiveUrl);
    await assert.rejects(checkPublicStableSource(source, { ...apk, sha256: 'c'.repeat(64) }, fetchSource(release, contents)), /源码回执/);
    await assert.rejects(checkPublicStableSource(source, apk, fetchSource({ ...release, body: 'no source link' }, contents)), /尚未公开/);
    await assert.rejects(checkPublicStableSource(source, apk, fetchSource(release, Buffer.alloc(contents.length))), /归档与构建回执不匹配/);
});
