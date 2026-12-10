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
 return {installId,spki,proof,redeem:async code=>{const id=randomUUID();return request('/api/pro/redeem',{code,installId,publicKeySpki:spki,redeemRequestId:id,redeemProof:await sign(`redeem|${installId}|${normalizeCardCode(code)}|${id}`)});},recover:async(code,id=randomUUID())=>request('/api/pro/recover',{recoveryCode:code,installId,publicKeySpki:spki,recoverRequestId:id,recoverProof:await sign(`recover|${installId}|${normalizeCardCode(code)}|${id}`)})};
}
async function start(f){const owner=await device(),batch=await (await createAdminProCardsBatch(request('/api/admin/pro/cards/batch',{cardType:'full_lifetime',quantity:1,maxDevices:1}),f.env,'admin')).json();const initial=await (await redeemProCard(await owner.redeem(batch.codes[0]),f.env)).json();assert.equal(initial.ok,true);assert.ok(initial.recoveryRevision>0);const account=f.sql.prepare('SELECT * FROM pro_accounts').get();return {owner,initial,account};}
const read=async r=>({status:r.status,...await r.json()});

test('issued code survives verified unbind; seat failure non-consuming, transfer rotates, exact retry is stable and new use is denied',async()=>{
 const f=fixture();try{
 const {owner,initial,account}=await start(f);const next=await device(),third=await device();
 const reset=await read(await resetProRecoveryCode(await owner.proof('/api/pro/reset-recovery',{},initial.deviceToken),f.env));assert.equal(reset.ok,true);assert.ok(reset.recoveryRevision>initial.recoveryRevision);
 assert.equal(f.sql.prepare('SELECT recovery_code_hash AS h FROM pro_accounts WHERE id=?').get(account.id).h,await hashProSecret(f.env,'recovery',normalizeCardCode(reset.recoveryCode)));
 const reqId=randomUUID();assert.equal((await read(await recoverProAccount(await next.recover(reset.recoveryCode,reqId),f.env))).code,'device_limit_reached');
 const staleUnbind=await read(await unbindProDevice(await owner.proof('/api/pro/unbind',{expectedRecoveryRevision:initial.recoveryRevision},initial.deviceToken),f.env));assert.equal(staleUnbind.code,'recovery_conflict');assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM pro_devices WHERE status='active'").get().n,1);
 const unbound=await read(await unbindProDevice(await owner.proof('/api/pro/unbind',{expectedRecoveryRevision:reset.recoveryRevision},initial.deviceToken),f.env));assert.equal(unbound.ok,true);
 const [a,b]=await Promise.all([next.recover(reset.recoveryCode,reqId).then(r=>recoverProAccount(r,f.env)).then(read),next.recover(reset.recoveryCode,reqId).then(r=>recoverProAccount(r,f.env)).then(read)]);
 assert.ok(a.ok&&b.ok);assert.equal(a.deviceToken,b.deviceToken);assert.equal(a.recoveryCode,b.recoveryCode);assert.equal(a.recoveryRevision,b.recoveryRevision);assert.notEqual(a.recoveryCode,reset.recoveryCode);assert.equal([a,b].filter(v=>v.replayed===true).length,1);
 assert.equal((await read(await recoverProAccount(await third.recover(reset.recoveryCode),f.env))).code,'recovery_not_found');
 const status=await read(await getProStatus(await next.proof('/api/pro/status',{},a.deviceToken),f.env));assert.ok(status.ok);assert.equal(status.recoveryRevision,a.recoveryRevision);assert.equal(status.entitlement.isLifetime,true);assert.equal(status.entitlement.hifiProActive,true);
 assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM pro_devices WHERE status='active'").get().n,1);assert.equal(f.sql.prepare('SELECT COUNT(*) AS n FROM pro_accounts').get().n,1);
 const admin=await (await listAdminProAccounts(f.env,new URL('https://fixture.invalid/api/admin/pro/accounts'))).json();const row=admin.items[0];assert.equal(row.recovery_state,'available');assert.ok(row.last_unbound_at>0);assert.equal(row.last_recovery_result,'success');assert.equal(row.last_recovery_reason,'recovered');assert.ok(!JSON.stringify(admin).includes(a.recoveryCode));assert.ok(!JSON.stringify(admin).includes('recovery_code_hash'));
 assert.equal((await read(await unbindProDevice(await next.proof('/api/pro/unbind',{expectedRecoveryRevision:a.recoveryRevision},a.deviceToken),f.env))).ok,true);
 const back=await read(await recoverProAccount(await next.recover(a.recoveryCode),f.env));assert.ok(back.ok);assert.notEqual(back.recoveryCode,a.recoveryCode);assert.ok(back.entitlement.isLifetime);
 const reinstalled=await device(next.installId),restored=await read(await recoverProAccount(await reinstalled.recover(back.recoveryCode),f.env));assert.ok(restored.ok);assert.ok(restored.entitlement.isLifetime);assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM pro_devices WHERE status='active'").get().n,1);assert.equal((await read(await getProStatus(await reinstalled.proof('/api/pro/status',{},restored.deviceToken),f.env))).ok,true);
 }finally{f.sql.close();}
});

test('exact historical reset verifier compatibility, transactional failure preserves proof, administrator reset requires explicit verified confirmation',async()=>{
 const f=fixture();try{
 const {owner,initial,account}=await start(f);const next=await device();
 // Fixture emulates only the previously legitimate server-issued formatted verifier, not a guessed code.
 const historical=generateRandomCode('TYR',4,4);const historicalHash=await hashProSecret(f.env,'recovery',historical);f.sql.prepare('UPDATE pro_accounts SET recovery_code_hash=? WHERE id=?').run(historicalHash,account.id);
 assert.equal((await read(await unbindProDevice(await owner.proof('/api/pro/unbind',{},initial.deviceToken),f.env))).ok,true);
 f.sql.exec("CREATE TRIGGER fixture_rollback BEFORE INSERT ON pro_devices BEGIN SELECT RAISE(ABORT,'synthetic failure'); END");
 const id=randomUUID();assert.equal((await read(await recoverProAccount(await next.recover(historical,id),f.env))).code,'recovery_conflict');assert.equal(f.sql.prepare('SELECT recovery_code_hash AS h FROM pro_accounts WHERE id=?').get(account.id).h,historicalHash);f.sql.exec('DROP TRIGGER fixture_rollback');
 const recovered=await read(await recoverProAccount(await next.recover(historical,id),f.env));assert.ok(recovered.ok);assert.ok(recovered.entitlement.isLifetime);
 const before=f.sql.prepare('SELECT recovery_code_hash AS h FROM pro_accounts').get().h;
 assert.equal((await adminResetProRecoveryCode(f.env,account.id,'read',request('/admin',{confirm:true,verifiedPurchase:true}))).status,403);
 assert.equal((await adminResetProRecoveryCode(f.env,account.id,'admin',request('/admin',{confirm:true}))).status,400);assert.equal(f.sql.prepare('SELECT recovery_code_hash AS h FROM pro_accounts').get().h,before);
 const reset=await read(await adminResetProRecoveryCode(f.env,account.id,'admin',request('/admin',{confirm:true,verifiedPurchase:true})));assert.ok(reset.ok);assert.equal(f.sql.prepare('SELECT recovery_code_hash AS h FROM pro_accounts').get().h,await hashProSecret(f.env,'recovery',normalizeCardCode(reset.recoveryCode)));assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM pro_recovery_audit WHERE reason='admin_verified_reset'").get().n,1);
 }finally{f.sql.close();}
});
