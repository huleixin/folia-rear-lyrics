import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildStageArtifact, deterministicStageZip, SECOND_BATCH_ARTIFACTS, isFullSha, canonicalOpaqueWebp } from './buildWorkshopSecondBatch.mjs';
import { validateStage, readZip } from '../../feedback-server/src/stage-workshop-format.mjs';
import { SECOND_BATCH_SCHEMAS } from '../../shared/workshopSecondBatch.mjs';

const immutableSource = 'd3de94f1740d76c3307a2a8e0265a8f24f77a74c';
const sha = data => createHash('sha256').update(data).digest('hex');

for (const id of Object.keys(SECOND_BATCH_ARTIFACTS)) {
  test(id + ': deterministic ZIP and exact signed-resource metadata boundary', async () => {
    const a = await buildStageArtifact(id, immutableSource);
    const b = await buildStageArtifact(id, immutableSource);
    assert.deepEqual(a.zip, b.zip);
    const raw = await readZip(a.zip);
    assert.deepEqual([...raw.keys()], ['manifest.json', 'stage.json']);
    const stage = JSON.parse(Buffer.from(raw.get('stage.json')).toString('utf8'));
    assert.deepEqual(stage, { renderer: SECOND_BATCH_SCHEMAS[id].renderer });
    const accepted = await validateStage(a.zip);
    assert.equal(accepted.manifest.id, id);
    assert.equal(accepted.manifest.access, 'pro');
    assert.equal(accepted.manifest.sourceCommit, immutableSource);
    assert.equal(accepted.manifest.minAppVersionCode, 601);
    assert.equal(accepted.manifest.versionCode, 1);
    assert.equal(accepted.manifest.versionName, '1.0.0');
    assert.deepEqual(accepted.manifest.targets, ['front', 'rear']);
    assert.equal(a.sha256, sha(a.zip));
    assert.equal(a.manifestSha256, sha(raw.get('manifest.json')));
    assert.equal(a.stageSha256, sha(raw.get('stage.json')));
    assert.equal(a.settingsSha256, sha(Buffer.from(JSON.stringify(a.manifest.settings))));
    assert.equal(accepted.sha256, a.sha256);
    const tampered = Buffer.from(a.zip);
    tampered[44] ^= 1;
    await assert.rejects(validateStage(tampered), /zip_crc/);
  });
}

test('generator rejects executable entries, unknown ids, malformed pins and invalid previews', async () => {
  assert.equal(isFullSha(immutableSource), true);
  for (const pin of ['HEAD', 'main', 'f'.repeat(39), 'G'.repeat(40), 'F'.repeat(40)]) {
    assert.equal(isFullSha(pin), false);
    await assert.rejects(buildStageArtifact('ext:tingyu.vinyl', pin), /sourceCommit/);
  }
  await assert.rejects(buildStageArtifact('ext:tingyu.unknown', immutableSource), /unknown/);
  assert.throws(() => deterministicStageZip([['manifest.json', Buffer.from('{}')], ['stage.js', Buffer.from('')]]), /canonical/);
  assert.throws(() => canonicalOpaqueWebp(Buffer.alloc(40)), /RIFF/);
});
