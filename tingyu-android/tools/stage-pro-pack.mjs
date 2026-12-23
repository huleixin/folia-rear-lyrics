import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { createHash, verify } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pushStaticManifestsToCnbGit, fullDownloadAndVerifyUrl, runCnbJson, cmdUploadExtraAsset } from './release-cli.mjs';

const CHANNELS = {
    private_beta: {
        pin: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEFE1WEl7zz3am5rpIvonZSYL1qmUVc8NWG/shrT0egtIYgV3oz/yhDgLMBLGIsr4pKD+jV643FWUB7iicafrjhg==',
        keyId: 'tingyu-stage-pro-private-beta-k1',
        prefix: 'stage-pro/private_beta/v1',
        tagPrefix: 'stage-pro-private-beta-v',
        releaseTitle: '舞台 Pro 内测数据 ',
        releaseNote: 'Stage Pro 私有内测资源索引（仅 JSON 数据，不含应用或可执行脚本）。\n',
        commitLabel: 'private beta',
        prerelease: true,
    },
    stable: {
        pin: 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEbHJgTpCM88efxWaxoGeHS5IrMyMtNxC8mua+SpNdc8im0MV4L8T517TO5xcrokdnMPNs0wTZFCnvj3FVxfzBIg==',
        keyId: 'tingyu-stage-pro-stable-k1',
        prefix: 'stage-pro/stable/v1',
        tagPrefix: 'stage-pro-stable-v',
        releaseTitle: '舞台 Pro 正式数据 ',
        releaseNote: 'Stage Pro 正式版资源索引（仅 JSON 数据，不含应用或可执行脚本）。\n',
        commitLabel: 'stable',
        prerelease: false,
    },
};
const tags = new Set(['calm', 'lyrical', 'dynamic', 'romantic', 'dreamy', 'rhythmic', 'minimal', 'atmospheric']);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const canonical = value => JSON.stringify(Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)));
const positive = value => Number.isSafeInteger(value) && value >= 1 && value <= 2_147_483_647;
const demand = (condition, label) => { if (!condition) throw new Error(label); };
function resolveChannelConfig(channel) {
    const cfg = CHANNELS[channel];
    demand(cfg, 'Unsupported Stage Pro channel: ' + channel);
    return { ...cfg, channel, key: { key: Buffer.from(cfg.pin, 'base64'), format: 'der', type: 'spki' },
        url: 'https://cnb.cool/tingyu-2026/releases/-/git/raw/main/' + cfg.prefix + '/' };
}

function validateRules(bytes) {
    demand(bytes.length > 0 && bytes.length <= 131072, 'Stage Pro data size out of bounds.');
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    demand(data && Object.keys(data).sort().join(',') === 'revision,styles' && positive(data.revision),
        'Stage Pro schema or revision is invalid.');
    demand(data.styles && typeof data.styles === 'object' && !Array.isArray(data.styles), 'Invalid styles.');
    const styles = Object.entries(data.styles);
    demand(styles.length >= 1 && styles.length <= 128, 'Style count is out of bounds.');
    for (const [id, values] of styles) {
        demand(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id) && Array.isArray(values) &&
            values.length >= 1 && values.length === new Set(values).size && values.every(tag => tags.has(tag)),
            'Unknown Stage Pro style ID or tag.');
    }
    return data.revision;
}

function unsigned(bytes, min, max, cfg) {
    const revision = validateRules(bytes);
    demand(positive(min) && positive(max) && max >= min, 'Invalid host compatibility bounds.');
    return {
        schemaVersion: 1, appId: 'io.github.huleixin.tingyu', kind: 'tingyu-stage-pro-data', channel: cfg.channel,
        revision, bytes: bytes.length, sha256: sha256(bytes), minVersionCode: min, maxVersionCode: max,
        signatureAlgorithm: 'ECDSA-P256-SHA256', keyId: cfg.keyId,
    };
}

function rulesFilename(doc) { return 'rules-' + doc.revision + '-' + doc.sha256 + '.json'; }

function prepare(source, destination, min, max, channel = 'private_beta') {
    const cfg = resolveChannelConfig(channel);
    const bytes = readFileSync(source);
    const payload = unsigned(bytes, min, max, cfg);
    const canonicalBytes = Buffer.from(canonical(payload));
    const temporary = mkdtempSync(join(tmpdir(), 'tingyu-stage-data-sign-'));
    let signature;
    try {
        const input = join(temporary, 'manifest.dat');
        const output = join(temporary, 'manifest.sig');
        writeFileSync(input, canonicalBytes);
        const signer = fileURLToPath(new URL('stage-pro-pack-signer.ps1', import.meta.url));
        const result = spawnSync('powershell', ['-NoProfile', '-File', signer, '-Action', 'Sign', '-Channel', channel, '-InputPath', input, '-SignaturePath', output], { stdio: 'inherit' });
        demand(result.status === 0, 'Stage Pro data signing failed.');
        signature = readFileSync(output);
    } finally { rmSync(temporary, { recursive: true, force: true }); }
    demand(verify('sha256', canonicalBytes, cfg.key, signature), 'Signer does not match the app’s resource-only pin.');
    mkdirSync(destination, { recursive: true });
    writeFileSync(join(destination, rulesFilename(payload)), bytes);
    writeFileSync(join(destination, 'manifest.json'), JSON.stringify({ ...payload, signature: signature.toString('base64') }, null, 2) + '\n');
}

async function publish(directory, channel = 'private_beta') {
    const cfg = resolveChannelConfig(channel);
    const manifestBytes = readFileSync(join(directory, 'manifest.json'));
    const { signature, ...actual } = JSON.parse(manifestBytes);
    demand(positive(actual.revision) && /^[a-f0-9]{64}$/.test(actual.sha256), 'Invalid immutable resource filename.');
    const name = rulesFilename(actual);
    const bytes = readFileSync(join(directory, name));
    const expected = unsigned(bytes, actual.minVersionCode, actual.maxVersionCode, cfg);
    demand(canonical(actual) === canonical(expected) && typeof signature === 'string' &&
        verify('sha256', Buffer.from(canonical(expected)), cfg.key, Buffer.from(signature, 'base64')), 'Invalid resource manifest signature.');
    const prior = await fetch(cfg.url + 'manifest.json', { redirect: 'error', signal: AbortSignal.timeout(20_000) });
    if (prior.ok) {
        const { signature: previousSignature, ...previous } = await prior.json();
        demand(verify('sha256', Buffer.from(canonical(previous)), cfg.key, Buffer.from(previousSignature, 'base64')),
            'Cannot authenticate the current resource pointer.');
        demand(previous.revision < actual.revision || canonical(previous) === canonical(actual),
            'Refusing non-increasing revision or mutating an already published revision.');
    } else demand(prior.status === 404, 'Existing resource pointer is not readable.');
    const repo = 'tingyu-2026/releases';
    const tag = cfg.tagPrefix + expected.revision;
    let release;
    try { release = runCnbJson(['releases', 'get-release-by-tag', '--repo', repo, '--tag', tag]); }
    catch (err) {
        if (!/404|not found|不存在/i.test(String(err?.message))) throw err;
    }
    if (!release?.id) {
        const note = join(directory, 'stage-pro-release-notes.txt');
        writeFileSync(note, cfg.releaseNote);
        release = runCnbJson(['releases', 'post-release', '--repo', repo, '--tag-name', tag,
            '--target-commitish', 'main', '--name', cfg.releaseTitle + expected.revision,
            '--body-file', note, ...(cfg.prerelease ? ['--prerelease'] : []), '--make-latest', 'false']);
    }
    demand(release?.id, 'Cannot locate the stage-only CNB release.');
    if (!(release.assets || []).some(asset => asset.name === name)) {
        await cmdUploadExtraAsset({ 'release-id': String(release.id), file: join(directory, name), name });
    }
    const asset = 'https://cnb.cool/' + repo + '/-/releases/download/' + tag + '/' + name;
    const dataCheck = await fullDownloadAndVerifyUrl(asset, expected.sha256, bytes.length);
    demand(dataCheck.accessible, 'CNB release asset payload failed readback.');
    const options = { headers: { Range: 'bytes=1-', 'Accept-Encoding': 'identity' },
        redirect: 'manual', signal: AbortSignal.timeout(25_000) };
    let tail = await fetch(asset, options);
    if (tail.status === 302) {
        const location = new URL(tail.headers.get('location'));
        demand(location.origin === 'https://asset.cnb.cool' && /^\/assets\/t\/[a-zA-Z0-9]{8,96}$/.test(location.pathname) &&
            !location.username && !location.password && !location.search && !location.hash, 'Unexpected CNB resource redirect.');
        await tail.body?.cancel();
        tail = await fetch(location, options);
    }
    demand(tail.status === 206 && tail.headers.get('content-range') === 'bytes 1-' + (bytes.length - 1) + '/' + bytes.length &&
        Buffer.from(await tail.arrayBuffer()).equals(bytes.subarray(1)), 'Release asset failed strict Range resume readback.');
    pushStaticManifestsToCnbGit({ [cfg.prefix + '/manifest.json']: manifestBytes },
        'chore(stage-pro): ' + cfg.commitLabel + ' data revision ' + actual.revision);
    const manifestCheck = await fullDownloadAndVerifyUrl(cfg.url + 'manifest.json', sha256(manifestBytes), manifestBytes.length);
    demand(manifestCheck.accessible, 'Published signed manifest did not verify.');
    console.log(JSON.stringify({ ok: true, channel: cfg.channel, revision: expected.revision, bytes: bytes.length, manifest: cfg.url + 'manifest.json' }));
}

const rawArgs = process.argv.slice(2);
let selectedChannel = 'private_beta';
const positional = [];
for (let i = 0; i < rawArgs.length; i++) {
    if (rawArgs[i] === '--channel') {
        selectedChannel = rawArgs[++i] || '';
    } else {
        positional.push(rawArgs[i]);
    }
}
const [mode, first, second, third, fourth] = positional;
if (mode === 'prepare' && first && second && third && fourth) prepare(resolve(first), resolve(second), Number(third), Number(fourth), selectedChannel);
else if (mode === 'publish' && ((selectedChannel === 'private_beta' && second === '--confirm-private-beta-data-only') || (selectedChannel === 'stable' && second === '--confirm-stable-data-only')) && first && !third) await publish(resolve(first), selectedChannel);
else throw new Error('Usage: stage-pro-pack.mjs [--channel stable|private_beta] prepare RULES_JSON OUT_DIR MIN_HOST_CODE MAX_HOST_CODE | publish OUT_DIR --confirm-private-beta-data-only|--confirm-stable-data-only');
