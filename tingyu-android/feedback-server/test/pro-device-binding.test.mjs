import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './harness.mjs';
import { hash } from '../src/security.mjs';
import { redeemProCard,recoverProAccount,resetProRecoveryCode,unbindProDevice,getProStatus,normalizeCardCode,hashProSecret,generateRandomCode } from '../src/proCards.mjs';
import { createAdminProCardsBatch,adminResetProRecoveryCode,listAdminProAccounts } from '../src/proAdmin.mjs';

const request=(path,body,headers={})=>new Request('https://fixture.invalid'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
async function device(installId=randomUUID()){
 const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const spki=Buffer.from(await crypto.subtle.exportKey('spki',key.publicKey)).toString('base64');
 const sign=async(text)=>{const sig=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,new TextEncoder().encode(text)));const der=x=>{let i=0;while(i<x.length-1&&x[i]===0)i++;const b=x[i]&128?[0,...x.subarray(i)]:[...x.subarray(i)];return [2,b.length,...b];};const r=der(sig.subarray(0,32)),s=der(sig.subarray(32));return Buffer.from([48,r.length+s.length,...r,...s]).toString('base64');};
 const proof=async(path,body,token)=>{const raw=JSON.stringify({...body,installId});const timestamp=Date.now(),nonce=randomUUID(),signature=await sign(`POST|${path}|${installId}|${timestamp}|${nonce}|${await hash(raw)}`);return new Request('https://fixture.invalid'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Pro-Token':token,'X-Pro-Timestamp':String(timestamp),'X-Pro-Nonce':nonce,'X-Pro-Signature':signature},body:raw});};
 return {installId,spki,proof,sign,redeem:async code=>{const id=randomUUID();return request('/api/pro/redeem',{code,installId,publicKeySpki:spki,redeemRequestId:id,redeemProof:await sign(`redeem|${installId}|${normalizeCardCode(code)}|${id}`)});},recover:async(code,id=randomUUID())=>request('/api/pro/recover',{recoveryCode:code,installId,publicKeySpki:spki,recoverRequestId:id,recoverProof:await sign(`recover|${installId}|${normalizeCardCode(code)}|${id}`)})};
}
async function start(f){const owner=await device(),batch=await (await createAdminProCardsBatch(request('/api/admin/pro/cards/batch',{cardType:'full_lifetime',quantity:1,maxDevices:1}),f.env,'admin')).json();const initial=await (await redeemProCard(await owner.redeem(batch.codes[0]),f.env)).json();assert.equal(initial.ok,true);assert.ok(initial.recoveryRevision>0);const account=f.sql.prepare('SELECT * FROM pro_accounts').get();return {owner,initial,account};}
const read=async r=>({status:r.status,...await r.json()});

import { enrollDeviceBinding, restoreDeviceBinding, disableDeviceBinding } from '../src/proDeviceBinding.mjs';

const base='/api/pro/device-binding/';
const digest=await hash('synthetic-device-1');
const enroll=(f,owner,token,scope=digest,product='tingyu_android',legacySeedSupported=true)=>owner.proof(base+'enroll',{deviceScopeHash:scope,consent:true,product,legacySeedSupported},token).then(r=>enrollDeviceBinding(r,f.env)).then(read);
async function restoreRequest(dev,scope=digest,id=randomUUID(),product='tingyu_android'){
 const timestamp=Date.now(), proof=await dev.sign(`mobile-device-restore|${scope}|${dev.installId}|${id}|${timestamp}`);
 return request(base+'restore',{product,deviceScopeHash:scope,installId:dev.installId,requestId:id,publicKeySpki:dev.spki,timestamp,proof});
}
const restore=(f,dev,scope=digest,id=randomUUID(),product='tingyu_android')=>restoreRequest(dev,scope,id,product).then(r=>restoreDeviceBinding(r,f.env)).then(read);

test('existing paid user enrolls with prior PoP, fresh install replaces exact seat and keeps original recovery proof',async()=>{
 const f=fixture();try{
 const {owner,initial,account}=await start(f); const old=f.sql.prepare('SELECT * FROM pro_devices').get();
 assert.equal((await enroll(f,owner,initial.deviceToken)).ok,true);
 assert.equal((await enroll(f,owner,initial.deviceToken)).ok,true);
 const row=f.sql.prepare('SELECT * FROM pro_device_bindings').get();assert.notEqual(row.scope_hash,digest);assert.equal(row.device_id,old.id);
 const fresh=await device(), requestId=randomUUID();const restored=await restore(f,fresh,digest,requestId);
 assert.equal(restored.ok,true);assert.equal(restored.entitlement.unifiedProGrant.active,true);assert.equal(restored.recoveryRevision,initial.recoveryRevision);assert.equal(restored.recoveryCode,undefined);
 assert.equal(restored.entitlement.aiCallsRemaining,initial.entitlement.aiCallsRemaining);
 const after=f.sql.prepare('SELECT * FROM pro_devices').get();assert.equal(after.id,old.id);assert.notEqual(after.token_hash,old.token_hash);assert.notEqual(after.public_key_spki,old.public_key_spki);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_devices').get().n,1);
 assert.equal(f.sql.prepare('SELECT recovery_code_hash FROM pro_accounts WHERE id=?').get(account.id).recovery_code_hash,account.recovery_code_hash);
 const replay=await restore(f,fresh,digest,requestId);assert.equal(replay.deviceToken,restored.deviceToken);
 assert.equal((await read(await getProStatus(await owner.proof('/api/pro/status',{},initial.deviceToken),f.env))).ok,false);
 const status=await read(await getProStatus(await fresh.proof('/api/pro/status',{},restored.deviceToken),f.env));assert.equal(status.bindingEnabled,true);assert.equal(status.autoRestored,true);
 assert.equal((await read(await resetProRecoveryCode(await fresh.proof('/api/pro/reset-recovery',{},restored.deviceToken),f.env))).code,'recovery_proof_required');
 const nextCard=await (await createAdminProCardsBatch(request('/api/admin/pro/cards/batch',{cardType:'full_lifetime',quantity:1,maxDevices:1}),f.env,'admin')).json();
 assert.equal((await read(await redeemProCard(await fresh.redeem(nextCard.codes[0]),f.env))).code,'recovery_proof_required');
 assert.equal((await enroll(f,fresh,restored.deviceToken,await hash('another-id'))).ok,false);
 const recovered=await read(await recoverProAccount(await fresh.recover(initial.recoveryCode),f.env));assert.equal(recovered.ok,true);assert.ok(recovered.recoveryCode);assert.notEqual(recovered.recoveryCode,initial.recoveryCode);
 assert.equal((await read(await resetProRecoveryCode(await fresh.proof('/api/pro/reset-recovery',{},recovered.deviceToken),f.env))).ok,true);
 }finally{f.sql.close();}
});

test('unbound, disabled, revoked, unknown, mismatched, invalid proof or product never restores',async()=>{
 const f=fixture();try{
 const {owner,initial}=await start(f), fresh=await device();
 assert.equal((await restore(f,fresh)).ok,false);
 assert.equal((await enroll(f,owner,initial.deviceToken,digest,'drive')).ok,false);
 assert.equal((await enroll(f,owner,initial.deviceToken)).ok,true);
 assert.equal((await restore(f,fresh,await hash('other-device'))).ok,false);
 assert.equal((await restore(f,fresh,digest,randomUUID(),'drive')).ok,false);
 assert.equal((await read(await disableDeviceBinding(await owner.proof(base+'disable',{},initial.deviceToken),f.env))).ok,true);
 assert.equal((await restore(f,fresh)).ok,false);
 assert.equal((await enroll(f,owner,initial.deviceToken)).ok,true);
 assert.equal((await read(await unbindProDevice(await owner.proof('/api/pro/unbind',{},initial.deviceToken),f.env))).ok,true);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_device_bindings').get().n,0);
 assert.equal((await restore(f,fresh)).ok,false);
 assert.equal((await enroll(f,owner,initial.deviceToken)).ok,false);
 }finally{f.sql.close();}
});

test('cross-account collision does not merge, restoration races only one new install wins, no extra seat',async()=>{
 const f=fixture();try{
 const a=await start(f);assert.equal((await enroll(f,a.owner,a.initial.deviceToken)).ok,true);
 const b=await start(f);assert.equal((await enroll(f,b.owner,b.initial.deviceToken)).ok,false);
 const d1=await device(),d2=await device();const [x,y]=await Promise.all([restore(f,d1),restore(f,d2)]);
 assert.equal([x,y].filter(t=>t.ok).length,1);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_devices').get().n,2);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_accounts').get().n,2);
 assert.equal((await read(await getProStatus(await b.owner.proof('/api/pro/status',{},b.initial.deviceToken),f.env))).ok,true);
 }finally{f.sql.close();}
});

test('expired/revoked entitlement and recovery revision rotation invalidate enrollment',async()=>{
 const f=fixture();try{
 const a=await start(f);assert.equal((await enroll(f,a.owner,a.initial.deviceToken)).ok,true);
 const rotated=await read(await resetProRecoveryCode(await a.owner.proof('/api/pro/reset-recovery',{},a.initial.deviceToken),f.env));assert.equal(rotated.ok,true);
 assert.equal((await restore(f,await device())).ok,false);
 assert.equal((await enroll(f,a.owner,a.initial.deviceToken)).ok,true);
 f.sql.prepare("UPDATE pro_cards SET status='revoked' WHERE redeemed_account_id=?").run(a.initial.entitlement.accountId);
 assert.equal((await restore(f,await device())).ok,false);
 f.sql.prepare("UPDATE pro_devices SET status='revoked'").run();assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_device_bindings').get().n,0);
 }finally{f.sql.close();}
});

test('consecutive legitimate reinstall is possible after short contention cooldown; no 24h lockout',async()=>{
 const f=fixture();try{
 const a=await start(f);assert.equal((await enroll(f,a.owner,a.initial.deviceToken)).ok,true);
 const first=await restore(f,await device());assert.ok(first.ok);
 const secondDevice=await device();const guarded=await restore(f,secondDevice);assert.equal(guarded.code,'rate_limit');assert.ok(guarded.retryAfterSeconds<=90);
 f.sql.prepare('UPDATE pro_device_bindings SET last_restore_at=?').run(Date.now()-91000);
 const second=await restore(f,secondDevice);assert.ok(second.ok);assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_devices').get().n,1);
 }finally{f.sql.close();}
});

test('real paid account with incidental tester flag and historical Hi-Fi qualify; pure tester cannot enroll',async()=>{
 const f=fixture();try{
 const a=await start(f);f.sql.prepare('UPDATE pro_accounts SET is_internal_tester=1 WHERE id=?').run(a.initial.entitlement.accountId);
 assert.equal((await enroll(f,a.owner,a.initial.deviceToken)).ok,true);
 async function grant(type){const owner=await device();const batch=await (await createAdminProCardsBatch(request('/api/admin/pro/cards/batch',{cardType:type,quantity:1,maxDevices:1}),f.env,'admin')).json();return {owner,result:await read(await redeemProCard(await owner.redeem(batch.codes[0]),f.env))};}
 const hi=await grant('hifi_lifetime');assert.equal(hi.result.ok,true);assert.equal(hi.result.deviceBindingEligible,true);assert.equal((await enroll(f,hi.owner,hi.result.deviceToken,await hash('hifi'))).ok,true);
 const testOnly=await grant('internal_test');assert.equal(testOnly.result.ok,true);assert.equal(testOnly.result.deviceBindingEligible,false);assert.equal((await enroll(f,testOnly.owner,testOnly.result.deviceToken,await hash('test-only'))).ok,false);
 }finally{f.sql.close();}
});

test('wrong signature and stale proof deny without exposing grant or consuming binding',async()=>{
 const f=fixture();try{
 const a=await start(f);assert.equal((await enroll(f,a.owner,a.initial.deviceToken)).ok,true);
 const fresh=await device(), wrong=await device();
 const raw=await (await restoreRequest(fresh)).json();raw.publicKeySpki=wrong.spki;
 const rejected=await read(await restoreDeviceBinding(request(base+'restore',raw),f.env));assert.equal(rejected.ok,false);assert.equal(rejected.entitlement,undefined);
 raw.timestamp=Date.now()-600000;raw.publicKeySpki=fresh.spki;raw.proof=await fresh.sign(`mobile-device-restore|${raw.deviceScopeHash}|${raw.installId}|${raw.requestId}|${raw.timestamp}`);
 assert.equal((await read(await restoreDeviceBinding(request(base+'restore',raw),f.env))).ok,false);
 assert.ok((await restore(f,fresh)).ok);
 }finally{f.sql.close();}
});

test('legacy paid account lazily seeds revision without rotating original recovery code or grant',async()=>{
 const f=fixture();try{
 const {owner,initial,account}=await start(f);
 f.sql.prepare('DELETE FROM pro_recovery_state WHERE account_id=?').run(account.id);
 const before=await read(await getProStatus(await owner.proof('/api/pro/status',{},initial.deviceToken),f.env));
 assert.equal(before.deviceBindingEligible,true);assert.equal(before.bindingEnabled,false);assert.equal(before.recoveryRevision,null);
 assert.equal((await enroll(f,owner,initial.deviceToken,digest,'drive')).ok,false);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_recovery_state').get().n,0);
 assert.equal((await enroll(f,owner,initial.deviceToken,digest,'tingyu_android',false)).ok,false);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_recovery_state').get().n,0);
 const binding=await enroll(f,owner,initial.deviceToken);
 assert.equal(binding.ok,true);assert.equal(binding.bindingEnabled,true);assert.equal(binding.recoveryRevision,1);assert.equal(binding.recoveryRevisionLegacySeed,true);
 assert.equal((await enroll(f,owner,initial.deviceToken)).recoveryRevision,1);
 const oldStatus=await read(await getProStatus(await owner.proof('/api/pro/status',{},initial.deviceToken),f.env));
 assert.equal(oldStatus.recoveryRevision,null);assert.equal(oldStatus.bindingEnabled,true);
 assert.equal((await enroll(f,owner,initial.deviceToken,digest,'tingyu_android',false)).recoveryRevision,null);
 const status=await read(await getProStatus(await owner.proof('/api/pro/status',{legacySeedSupported:true},initial.deviceToken),f.env));
 assert.equal(status.recoveryRevision,1);assert.equal(status.recoveryRevisionLegacySeed,true);assert.equal(status.bindingEnabled,true);
 assert.deepEqual(f.sql.prepare('SELECT * FROM pro_accounts WHERE id=?').get(account.id),account);
 const fresh=await device(), restored=await restore(f,fresh);
 assert.equal(restored.ok,true);assert.equal(restored.recoveryRevision,1);assert.equal(restored.recoveryCode,undefined);
 assert.equal(restored.entitlement.aiCallsRemaining,initial.entitlement.aiCallsRemaining);
 assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_devices').get().n,1);
 const recovered=await read(await recoverProAccount(await fresh.recover(initial.recoveryCode),f.env));
 assert.equal(recovered.ok,true);assert.ok(recovered.recoveryRevision>1);
 assert.equal((await restore(f,await device())).ok,false);
 }finally{f.sql.close();}
});
