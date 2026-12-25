import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { deterministicStageZip, canonicalOpaqueWebp, isFullSha } from './buildWorkshopSecondBatch.mjs';
import { validateStage } from '../../feedback-server/src/stage-workshop-format.mjs';

// Local-only data artifact packer. No credentials, code loading, network or publishing.
// A future approved scene need not be registered by ID or bundled into a new APK.
const hash = b => createHash('sha256').update(b).digest('hex');
const json = v => Buffer.from(JSON.stringify(v), 'utf8');
const object = v => v && typeof v === 'object' && !Array.isArray(v);

export async function packWorkshopScene({ manifest, scene, preview, fixture = false }) {
    if (!object(manifest) || !object(scene)) throw Error('manifest and stage must be JSON objects');
    if (manifest.schemaVersion !== 1 || manifest.hostApi !== 1 || manifest.entryType !== 'declarative-v1'
        || manifest.entryPath !== 'stage.json' || manifest.access !== 'pro'
        || !Number.isSafeInteger(manifest.minAppVersionCode) || manifest.minAppVersionCode < 608
        || !Array.isArray(manifest.targets) || manifest.targets.length !== 2
        || !manifest.targets.includes('front') || !manifest.targets.includes('rear')
        || manifest.reviewed !== true || !isFullSha(manifest.sourceCommit)
        || scene.renderer !== 'lyrics-scene-v1') throw Error('reviewed declaration, exact source commit, front/rear Pro and host 608+ required');
    if (!fixture && (/^0{40}$/.test(manifest.sourceCommit) || /(?:^|\.)invalid$|(?:^|\.)test$|(?:^|\.)example(?:\.(?:com|org|net))?$/i.test(new URL(manifest.sourceUrl).hostname))) {
        throw Error('fixture source provenance is never publishable');
    }
    const stageBytes = json(scene);
    const files = [{ path: 'stage.json', sha256: hash(stageBytes), size: stageBytes.length }];
    if (Object.hasOwn(manifest, 'files') && JSON.stringify(manifest.files) !== JSON.stringify(files)) {
        throw Error('manifest.files must be omitted or exactly match stage.json');
    }
    const finalManifest = { ...manifest, files };
    const zip = deterministicStageZip([['manifest.json', json(finalManifest)], ['stage.json', stageBytes]]);
    const validated = await validateStage(zip); // Same bounded validator as the service.
    if (validated.sha256 !== hash(zip) || validated.manifest.id !== finalManifest.id) throw Error('validated package identity differs');
    const thumb = canonicalOpaqueWebp(Buffer.from(preview));
    const stem = finalManifest.id.slice(4).replaceAll('.', '-') + '-' + finalManifest.versionName;
    const receipt = { schemaVersion: 1, publishable: !fixture, sourceCommit: finalManifest.sourceCommit,
        id: finalManifest.id, versionName: finalManifest.versionName, versionCode: finalManifest.versionCode,
        minAppVersionCode: finalManifest.minAppVersionCode, renderer: scene.renderer,
        file: stem + '.zip', preview: stem + '-preview.webp', size: zip.length, sha256: hash(zip),
        previewSize: thumb.length, previewSha256: hash(thumb), manifestSha256: hash(json(finalManifest)), stageSha256: hash(stageBytes) };
    return { receipt, zip, preview: thumb, manifest: finalManifest };
}

function readBounded(file, max) {
    const info = statSync(file);
    if (!info.isFile() || info.size < 1 || info.size > max) throw Error('invalid input size');
    return readFileSync(file);
}
function readJson(file, limit) { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readBounded(file, limit))); }
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const { values } = parseArgs({ options: { manifest: { type: 'string' }, stage: { type: 'string' }, preview: { type: 'string' }, out: { type: 'string' }, fixture: { type: 'boolean' } } });
    if (!values.manifest || !values.stage || !values.preview || !values.out || existsSync(resolve(values.out))) {
        throw Error('Usage: node dev/build/buildWorkshopScene.mjs --manifest <reviewed.json> --stage <scene.json> --preview <320x200.webp> --out <new-directory> [--fixture]');
    }
    const result = await packWorkshopScene({ manifest: readJson(values.manifest, 32768), scene: readJson(values.stage, 32768),
        preview: readBounded(values.preview, 512 * 1024), fixture: !!values.fixture });
    const out = resolve(values.out); mkdirSync(out, { recursive: true });
    writeFileSync(join(out, result.receipt.file), result.zip, { flag: 'wx' });
    writeFileSync(join(out, result.receipt.preview), result.preview, { flag: 'wx' });
    writeFileSync(join(out, 'receipt.json'), JSON.stringify(result.receipt, null, 2), { flag: 'wx' });
    console.log(JSON.stringify(result.receipt, null, 2));
}
