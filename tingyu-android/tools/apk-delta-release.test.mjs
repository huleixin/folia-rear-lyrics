import test from 'node:test';
import assert from 'node:assert/strict';
import { eligibleReleaseBases,findBaseApk,patchAssetName,shaFile,encryptVaultTransportBytes } from './apk-delta-release.mjs';
import { mkdtempSync,mkdirSync,writeFileSync,rmSync,statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {createHash,createDecipheriv,createECDH,createPublicKey,hkdfSync} from 'node:crypto';
import {encryptEnvelopeForDevice} from './release-cli.mjs';

const cert='a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d';
const draft={channel:'private_beta',versionCode:628,apkCertSha256:cert,sha256:'f'.repeat(64)};
const row=(code,channel='private_beta',status='published')=>({id:`rel-${channel}-${code}`,version_name:`2.0.${code-559}`,
    version_code:code,channel,status,sha256:code.toString(16).padStart(64,'a'),apk_cert_sha256:cert});

test('automatic three-base window uses published exact channel and excludes decoders not yet present',()=>{
    const rows=[row(621),row(623),row(624),row(625),row(626),row(627,'stable'),row(627,'private_beta','candidate'),row(629)];
    assert.deepEqual(eligibleReleaseBases(rows,draft).map(r=>r.version_code),[626,625,624]);
    assert.deepEqual(eligibleReleaseBases(rows,{...draft,channel:'stable'}).map(r=>r.version_code),[627]);
    assert.deepEqual(eligibleReleaseBases(rows,{...draft,versionCode:623}),[]);
    assert.deepEqual(eligibleReleaseBases(rows,{...draft,channel:'testing'}),[]);
});

test('missing or modified archives skip optional patch and never download unverified historical data',()=>{
    const root=mkdtempSync(path.join(tmpdir(),'ty-delta-test-'));
    try {
        const r=row(623);
        const dir=path.join(root,r.version_name);
        mkdirSync(dir);
        const candidate=path.join(root,'current','target.apk');
        const apk=path.join(dir,`tingyu-${r.version_name}-release.apk`);
        writeFileSync(apk,Buffer.from('fixture'));
        r.apk_size_bytes=statSync(apk).size;r.sha256=shaFile(apk);
        assert.equal(findBaseApk(r,candidate),apk);
        writeFileSync(apk,Buffer.from('variant'));
        assert.equal(findBaseApk(r,candidate),null);
        assert.equal(patchAssetName(623,624,'a'.repeat(64)),'tingyu-623-to-624-aaaaaaaaaaaa.hdiff');
    } finally { if(path.dirname(root)===path.resolve(tmpdir()) && path.basename(root).startsWith('ty-delta-test-')) rmSync(root,{recursive:true,force:true}); }
});

test('CNB private vault delta is encrypted and signed transport can be decrypted only by the bound device',()=>{
    const plain=Buffer.from('HDIFFSF20&zlib synthetic secret-bearing fixture');
    const sha=createHash('sha256').update(plain).digest('hex');
    const first=encryptVaultTransportBytes(plain,sha,plain.length);
    const second=encryptVaultTransportBytes(plain,sha,plain.length);
    assert.notDeepEqual(first.encrypted,plain);
    assert.notDeepEqual(first.encrypted,second.encrypted);
    assert.equal(first.encrypted.length,plain.length);
    assert.throws(()=>encryptVaultTransportBytes(plain,'a'.repeat(64),plain.length),/source_mismatch/);
    const device=createECDH('prime256v1');device.generateKeys();
    const pubDer=Buffer.concat([Buffer.from('3059301306072a8648ce3d020106082a8648ce3d030107034200','hex'),device.getPublicKey()]);
    const envelope=encryptEnvelopeForDevice(pubDer.toString('base64'),{deviceId:'fixture',patchSha256:sha,
        assetKeyB64:first.assetKeyB64,ivB64:first.ivB64,ciphertextSha256:first.ciphertextSha256});
    const decryptEnvelope=(recipient)=>{
        const eph=createPublicKey({key:Buffer.from(envelope.ephemeralPublicKeySpki,'base64'),format:'der',type:'spki'}).export({format:'jwk'});
        const raw=Buffer.concat([Buffer.from([4]),Buffer.from(eph.x,'base64url'),Buffer.from(eph.y,'base64url')]);
        const secret=recipient.computeSecret(raw);
        const key=Buffer.from(hkdfSync('sha256',secret,Buffer.alloc(0),Buffer.from('tingyu-beta-vault-v1'),32));
        const blob=Buffer.from(envelope.ciphertextWithTagB64,'base64');
        const decipher=createDecipheriv('aes-256-gcm',key,Buffer.from(envelope.ivB64,'base64'));
        decipher.setAuthTag(blob.subarray(-16));
        return JSON.parse(Buffer.concat([decipher.update(blob.subarray(0,-16)),decipher.final()]).toString('utf8'));
    };
    assert.equal(JSON.stringify(envelope).includes(first.assetKeyB64),false);
    const recovered=decryptEnvelope(device);
    const decoder=createDecipheriv('aes-256-ctr',Buffer.from(recovered.assetKeyB64,'base64'),Buffer.from(recovered.ivB64,'base64'));
    assert.deepEqual(Buffer.concat([decoder.update(first.encrypted),decoder.final()]),plain);
    const wrong=createECDH('prime256v1');wrong.generateKeys();assert.throws(()=>decryptEnvelope(wrong));
});
