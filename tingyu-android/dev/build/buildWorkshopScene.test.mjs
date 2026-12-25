import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { packWorkshopScene } from './buildWorkshopScene.mjs';

const fixture = name => ({
    manifest: JSON.parse(readFileSync(new URL(`../../test/fixtures/workshop-scenes/${name}.manifest.json`, import.meta.url))),
    scene: JSON.parse(readFileSync(new URL(`../../test/fixtures/workshop-scenes/${name}.stage.json`, import.meta.url))),
    preview: readFileSync(new URL(`../../test/fixtures/workshop-scenes/${name}.preview.webp`, import.meta.url)),
    fixture: true,
});

test('pack two arbitrary independent scene IDs with deterministic hashes and non-publishable receipts', async () => {
    const a = await packWorkshopScene(fixture('aurora'));
    const b = await packWorkshopScene(fixture('sunset'));
    const again = await packWorkshopScene(fixture('aurora'));
    assert.equal(a.receipt.publishable, false);
    assert.equal(b.receipt.publishable, false);
    assert.notEqual(a.receipt.id, b.receipt.id);
    assert.notEqual(a.receipt.sha256, b.receipt.sha256);
    assert.deepEqual(a.zip, again.zip);
    assert.deepEqual(a.receipt, again.receipt);
});

test('reject fake provenance, wrong resource class, hash mismatch and malformed preview', async () => {
    const a = fixture('aurora');
    await assert.rejects(packWorkshopScene({ ...a, fixture: false }), /fixture source provenance/);
    await assert.rejects(packWorkshopScene({ ...a, manifest: { ...a.manifest, access: 'free' } }), /reviewed declaration/);
    await assert.rejects(packWorkshopScene({ ...a, scene: { ...a.scene, renderer: 'remote-js' } }), /reviewed declaration/);
    await assert.rejects(packWorkshopScene({ ...a, manifest: { ...a.manifest, files: [] } }), /manifest.files/);
    await assert.rejects(packWorkshopScene({ ...a, preview: Buffer.from('not an image') }), /preview encoder/);
});
