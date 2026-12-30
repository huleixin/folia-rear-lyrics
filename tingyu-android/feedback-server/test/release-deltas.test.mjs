import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fixture, admin, read } from './harness.mjs';
import { privateDeltaDescriptors, preparedDeltaDescriptors } from '../src/release-deltas.mjs';
import { signed } from '../src/security.mjs';
import { EXPECTED_APK_CERT_SHA256, computeApprovalDigest } from '../src/releases.mjs';
import { signUpdateManifest, verifyUpdateManifest, bytesToBase64 } from '../../shared/updateProtocol.mjs';

const digest = bytes=>createHash('sha256').update(bytes).digest('hex');
const patch=Buffer.from('HDIFFSF20&zlib\0synthetic transport for server tests only');
const sha=digest(patch);
const ids={base:'rel-private_beta-2.0.64-623',target:'rel-private_beta-2.0.65-624',
    stableBase:'rel-stable-2.0.64-623',stableTarget:'rel-stable-2.0.65-624'};
function addRelease(f,id,channel,status,code,sha256) {
    f.sql.prepare(`INSERT INTO releases(id,channel,status,version_name,version_code,apk_size_bytes,sha256,
        apk_cert_sha256,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id,channel,status,code===623?'2.0.64':'2.0.65',code,60000000,sha256,
            EXPECTED_APK_CERT_SHA256,Date.now(),Date.now(),status==='published'?Date.now():0);
}
function setup() {
    const f=fixture();f.env.RELEASE_PREPARE_TOKEN='fixture-prepare-not-live';
    addRelease(f,ids.base,'private_beta','published',623,'a'.repeat(64));
    addRelease(f,ids.target,'private_beta','candidate',624,'b'.repeat(64));
    addRelease(f,ids.stableBase,'stable','published',623,'c'.repeat(64));
    addRelease(f,ids.stableTarget,'stable','candidate',624,'d'.repeat(64));
    f.sql.prepare(`INSERT INTO beta_devices(id,install_id_hash,token_hash,public_key_spki,status,activated_at,last_verified_at)
        VALUES('fixture-device','hash-install','hash-token','fake-spki','active',?,?)`).run(Date.now(),Date.now());
    return f;
}
const route=(target,base)=>`/api/admin/releases/deltas/${target}/${base}`;
const headersFor=(targetSha='b'.repeat(64),baseSha='a'.repeat(64))=>({
    ...admin,'Content-Length':String(patch.length),'Content-Type':'application/octet-stream',
    'X-Delta-Sha256':sha,'X-Delta-Target-Sha256':targetSha,'X-Delta-Base-Sha256':baseSha,
});
async function upload(f,target=ids.target,base=ids.base,headers=headersFor()) {
    return f.call(route(target,base),{method:'PUT',headers,body:patch});
}
const targetRow=(f,id=ids.target)=>f.sql.prepare('SELECT * FROM releases WHERE id=?').get(id);
async function emulatePublish(f,id) {
    const target=targetRow(f,id);
    const deltaPackages=await preparedDeltaDescriptors(f.env,target);
    const now=Date.now();
    const unsigned={schemaVersion:1,appId:'io.github.huleixin.tingyu',channel:target.channel,
        policyRevision:1,policyAction:'normal',updateEnabled:true,latestVersionName:target.version_name,
        latestVersionCode:target.version_code,minSupportedVersionCode:1,releaseId:id,gitCommit:'abcdef12',
        releaseNotes:'fixture',publishedAtEpochMs:now,policyExpiresAtEpochMs:now+600000,offlineGraceHours:168,
        apkSizeBytes:target.apk_size_bytes,sha256:target.sha256,apkCertSha256:target.apk_cert_sha256,minSdk:24,
        supportedAbis:['arm64-v8a'],downloadUrls:[{id:'full',label:'full',url:'https://example.invalid/app.apk',priority:1}],
        deltaPackages};
    const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const priv=await crypto.subtle.exportKey('jwk',keys.privateKey);
    const pub=bytesToBase64(new Uint8Array(await crypto.subtle.exportKey('spki',keys.publicKey)));
    const manifest=await signUpdateManifest(unsigned,priv,'fixture-key');
    assert.equal((await verifyUpdateManifest(manifest,{'fixture-key':pub})).ok,true);
    f.sql.prepare(`UPDATE releases SET status='published' WHERE id=?`).run(id);
    f.sql.prepare(`INSERT INTO update_policies(channel,policy_revision,policy_action,update_enabled,latest_version_name,
        latest_version_code,min_supported_version_code,release_id,signed_manifest_json,updated_at)
        VALUES(?,1,'normal',1,?,?,1,?,?,?)`).run(target.channel,target.version_name,target.version_code,id,JSON.stringify(manifest),now);
    return {manifest,pub,priv};
}
async function confirm(f,target=ids.target,base=ids.base) {
    return f.call(route(target,base),{method:'POST',headers:{...admin,'X-Delta-Sha256':sha}});
}

test('candidate upload is auth-, published base-, channel-, hash- and size-bound; unverified never signs',async()=>{
    const f=setup();
    assert.equal((await upload(f,ids.target,ids.base,{...headersFor(),...read})).status,403);
    assert.equal((await upload(f,ids.target,ids.stableBase,headersFor('b'.repeat(64),'c'.repeat(64)))).status,409);
    assert.equal((await upload(f,ids.target,ids.base,{...headersFor(),'X-Delta-Cnb-Url':'https://cnb.cool/public.hdiff'})).status,400);
    assert.equal((await upload(f,ids.target,ids.base,{...headersFor(),'X-Delta-Sha256':'e'.repeat(64)})).status,400);
    assert.equal((await upload(f,ids.target,ids.base,{...headersFor(),'Content-Length':String(32*1024*1024+1)})).status,400);
    assert.equal((await upload(f)).status,200);
    assert.deepEqual(await preparedDeltaDescriptors(f.env,targetRow(f)),[]);
    const review=await f.call(route(ids.target,ids.base),{headers:{...admin,Range:'bytes=1-4'}});
    assert.equal(review.status,206);
    assert.equal(review.headers.get('content-range'),`bytes 1-4/${patch.length}`);
    assert.deepEqual(Buffer.from(await review.arrayBuffer()),patch.subarray(1,5));
    assert.equal((await f.call(route(ids.target,ids.base),{headers:read})).status,403);
    assert.equal((await confirm(f)).status,200);
    const d=await preparedDeltaDescriptors(f.env,targetRow(f));
    assert.equal(d.length,1);
    assert.equal(d[0].patchSha256,sha);
    assert.deepEqual(d[0].downloadUrls,[]);
    const approval={id:ids.target,channel:'private_beta',versionCode:624,sha256:'b'.repeat(64),
        minSupportedVersionCode:1,forceUpdate:false,releaseNotes:'notes'};
    assert.notEqual(await computeApprovalDigest(approval),await computeApprovalDigest({...approval,deltaPackages:d}));
    f.sql.prepare("UPDATE releases SET status='approved' WHERE id=?").run(ids.target);
    assert.equal((await upload(f)).status,409);
    assert.equal((await confirm(f)).status,409);
});

test('private descriptors issue short purpose-specific ticket, protect exact pair, expiry/revocation and never expose publicly',async()=>{
    const f=setup();assert.equal((await upload(f)).status,200);assert.equal((await confirm(f)).status,200);
    const {manifest,pub,priv}=await emulatePublish(f,ids.target);
    const deltas=await privateDeltaDescriptors(manifest,{device:{id:'fixture-device'},now:Date.now()},f.env,
        'https://feedback.20262000.xyz');
    assert.equal(deltas.length,1);
    assert.equal(deltas[0].downloadUrls.length,2);
    const refreshed=await signUpdateManifest({...manifest,deltaPackages:deltas},priv,'fixture-key');
    assert.equal((await verifyUpdateManifest(refreshed,{'fixture-key':pub})).ok,true);
    const changed=structuredClone(refreshed);changed.deltaPackages[0].patchSha256='e'.repeat(64);
    assert.equal((await verifyUpdateManifest(changed,{'fixture-key':pub})).ok,false);
    const u=new URL(deltas[0].downloadUrls[0].url);const local=u.pathname+u.search;
    assert.equal((await f.call('/api/beta/delta')).status,401);
    assert.equal((await f.call('/api/public/update/stable/delta/'+ids.target+'/'+ids.base+'/'+sha)).status,404);
    const full=await f.call(local);assert.equal(full.status,200);assert.deepEqual(Buffer.from(await full.arrayBuffer()),patch);
    const partial=await f.call(local,{headers:{Range:'bytes=0-0'}});assert.equal(partial.status,206);
    assert.deepEqual(Buffer.from(await partial.arrayBuffer()),patch.subarray(0,1));
    assert.equal((await f.call(local,{method:'HEAD'})).headers.get('content-length'),String(patch.length));
    const wrong=await signed({kind:'beta_dl',deviceId:'fixture-device',releaseId:ids.target,exp:Date.now()+10000},f.env.FEEDBACK_ADMIN_TOKEN);
    assert.equal((await f.call('/api/beta/delta?token='+encodeURIComponent(wrong))).status,401);
    const expired=await signed({kind:'beta_delta',deviceId:'fixture-device',targetReleaseId:ids.target,
        baseReleaseId:ids.base,targetSha256:'b'.repeat(64),patchSha256:sha,exp:Date.now()-100},f.env.FEEDBACK_ADMIN_TOKEN);
    assert.equal((await f.call('/api/beta/delta?token='+encodeURIComponent(expired))).status,401);
    f.sql.prepare("UPDATE beta_devices SET status='revoked' WHERE id='fixture-device'").run();
    assert.equal((await f.call(local)).status,403);
});

test('stable pair only public after signed policy, pause/retirement blocks R2 patch, no beta ticket grants stable',async()=>{
    const f=setup();
    const publicPath='/api/public/update/stable/delta/'+ids.stableTarget+'/'+ids.stableBase+'/'+sha;
    assert.equal((await upload(f,ids.stableTarget,ids.stableBase,headersFor('d'.repeat(64),'c'.repeat(64)))).status,200);
    assert.equal((await confirm(f,ids.stableTarget,ids.stableBase)).status,200);
    assert.equal((await f.call(publicPath)).status,404);
    const {manifest}=await emulatePublish(f,ids.stableTarget);
    assert.equal(manifest.deltaPackages[0].channel,'stable');
    assert.equal((await f.call(publicPath)).status,200);
    assert.equal((await f.call(publicPath,{headers:{Range:'bytes=999999-'}})).status,416);
    f.sql.prepare("UPDATE update_policies SET update_enabled=0 WHERE channel='stable'").run();
    assert.equal((await f.call(publicPath)).status,404);
});

test('real private publish/PoP/vault routes bind confirmed delta while preserving old complete package policy',async()=>{
    const f=setup();
    const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const spki=bytesToBase64(new Uint8Array(await crypto.subtle.exportKey('spki',keys.publicKey)));
    f.env.UPDATE_SIGNING_PRIVATE_KEY_JWK=JSON.stringify(await crypto.subtle.exportKey('jwk',keys.privateKey));
    f.env.UPDATE_SIGNING_KEY_ID='fixture-key';
    f.env.RELEASE_PUBLISH_SECRET='fixture-publish-not-live-xyz';
    const fullBytes=Buffer.alloc(1200000,0x5a);
    const targetSha=digest(fullBytes);
    f.sql.prepare('UPDATE releases SET sha256=?,apk_size_bytes=?,download_urls_json=? WHERE id=?').run(targetSha,fullBytes.length,
        JSON.stringify([{id:'beta-r2-primary',label:'full',url:'https://test.invalid/api/beta/download',priority:1}]),ids.target);
    assert.equal((await f.call('/api/admin/beta/apks/'+ids.target,{method:'PUT',headers:{...admin,
        'Content-Type':'application/vnd.android.package-archive'},body:fullBytes})).status,200);
    assert.equal((await upload(f,ids.target,ids.base,headersFor(targetSha))).status,200);
    assert.equal((await confirm(f)).status,200);
    const approve=await f.call('/api/admin/releases/'+ids.target,{method:'PATCH',headers:{...admin,'Content-Type':'application/json'},
        body:JSON.stringify({reviewAction:'approve',forceUpdate:false})});
    assert.equal(approve.status,200);
    const approved=(await approve.json()).release;
    const publish=await f.call('/api/admin/releases/'+ids.target+'/publish',{method:'POST',
        headers:{...admin,'Content-Type':'application/json','X-Publish-Secret':f.env.RELEASE_PUBLISH_SECRET},
        body:JSON.stringify({confirmNonce:'delta-fixture-confirm-1234567890',expectedDigest:approved.approved_digest,expectedSha256:targetSha})});
    assert.equal(publish.status,200);
    const published=(await publish.json()).manifest;
    assert.equal((await verifyUpdateManifest(published,{'fixture-key':spki})).ok,true);
    assert.equal(published.deltaPackages.length,1);
    assert.deepEqual(published.deltaPackages[0].downloadUrls,[]);
    assert.equal(published.downloadUrls[0].url,'https://test.invalid/api/beta/download');
    // Obtain a real local-fixture developer authorization, not a production invite.
    const invite=(await (await f.call('/api/admin/beta/invites',{method:'POST',
        headers:{...admin,'Content-Type':'application/json'},body:JSON.stringify({role:'developer'})})).json()).invite;
    const devKeys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    const devSpki=bytesToBase64(new Uint8Array(await crypto.subtle.exportKey('spki',devKeys.publicKey)));
    const installId=crypto.randomUUID();
    const auth=await (await f.call('/api/beta/redeem',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({code:invite.code,installId,publicKeySpki:devSpki,encPublicKeySpki:devSpki})})).json();
    assert.ok(auth.deviceToken);
    const body=JSON.stringify({installId,appVersionName:'2.0.64',appVersionCode:623});
    const timestamp=Date.now(),nonce=crypto.randomUUID();
    const pop=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},devKeys.privateKey,new TextEncoder().encode(
        `POST|/api/beta/policy|${installId}|${timestamp}|${nonce}|${digest(body)}`));
    // DER conversion shared with the Java verifier.
    const {p1363ToDer}=await import('../../shared/updateProtocol.mjs');
    const policy=await f.call('/api/beta/policy',{method:'POST',headers:{'Content-Type':'application/json',
        'X-Beta-Token':auth.deviceToken,'X-Beta-Timestamp':String(timestamp),'X-Beta-Nonce':nonce,
        'X-Beta-Signature':bytesToBase64(p1363ToDer(new Uint8Array(pop)))},body});
    assert.equal(policy.status,200);
    const scoped=await policy.json();
    assert.equal((await verifyUpdateManifest(scoped,{'fixture-key':spki})).ok,true);
    const deltaUrl=new URL(scoped.deltaPackages[0].downloadUrls[0].url);
    assert.equal(deltaUrl.pathname,'/api/beta/delta');
    assert.deepEqual(Buffer.from(await (await f.call(deltaUrl.pathname+deltaUrl.search)).arrayBuffer()),patch);
    const fullUrl=new URL(scoped.downloadUrls[0].url);
    assert.equal(fullUrl.pathname,'/api/beta/download');
    assert.deepEqual(Buffer.from(await (await f.call(fullUrl.pathname+fullUrl.search)).arrayBuffer()),fullBytes);
    const vault=await f.call('/api/admin/beta/vault-source',{headers:admin});
    assert.equal(vault.status,200);
    const envelopeSource=await vault.json();
    assert.equal((await verifyUpdateManifest(envelopeSource.manifest,{'fixture-key':spki})).ok,true);
    assert.deepEqual(envelopeSource.manifest.deltaPackages[0].downloadUrls,[]);
    assert.equal(envelopeSource.manifest.downloadUrls[0].url,published.downloadUrls[0].url);
    assert.equal(envelopeSource.apkObject.sha256,targetSha);
    assert.equal(envelopeSource.apkObject.size_bytes,fullBytes.length);
});
