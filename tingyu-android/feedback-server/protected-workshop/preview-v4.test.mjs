import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,verify,randomUUID,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {routeWorkshopV4,verifiedStableV3} from './preview-v4.mjs';
import {hash,signed,verified} from './security.mjs';
import {staticPreview} from './worker.mjs';
import {FOURTH_BATCH_SCHEMAS} from '../../shared/workshopThirdBatch.mjs';
import {buildThirdBatchArtifact} from '../../dev/build/buildWorkshopThirdBatch.mjs';
import {fixture} from '../test/harness.mjs';
import {createAdminProCardsBatch} from '../src/proAdmin.mjs';
import {redeemProCard,normalizeCardCode,getProStatus} from '../src/proCards.mjs';
import {createAdminBetaInvite,redeemBetaInvite,verifyBetaDevice} from '../src/beta.mjs';

const main='https://feedback.20262000.xyz',origin='https://workshop-beta-test.invalid',P='/api/stage-workshop/private_beta/v4',A=P+'/admin';
const rid='rel-private_beta-2.0.59-618',apk='a'.repeat(64),secret='temporary fixture grant secret not production';
const key=()=>generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const stagePreview=readFileSync(new URL('../../third_party/workshop/previews/huanjing.webp',import.meta.url));
const checksum=o=>Buffer.from(o.checksums.sha256).toString('hex');
function harness(stable,f,proKey){
 const sql=new DatabaseSync(':memory:');
 sql.exec(['schema.sql','schema-preview.sql','schema-v4.sql'].map(x=>readFileSync(new URL(x,import.meta.url),'utf8')).join('\n'));
 const DB={prepare(q){let a=[];return{bind(...args){a=args;return this},async first(){return sql.prepare(q).get(...a)||null},async all(){return{results:sql.prepare(q).all(...a)}},async run(){const out=sql.prepare(q).run(...a);return{meta:{changes:Number(out.changes)}}}}}};
 const objects=new Map();
 const B={async put(k,data,opts){const d=Buffer.from(data),digest=await hash(d);assert.equal(digest,opts.sha256);objects.set(k,d);},
 async head(k){const b=objects.get(k);return b&&{size:b.length,checksums:{sha256:createHash('sha256').update(b).digest()}};},
 async get(k){const b=objects.get(k);const o=await this.head(k);return b&&{...o,body:new Uint8Array(b),arrayBuffer:async()=>new Uint8Array(b).buffer};}};
 const betaKey=key();
 const pack=payload=>{const b=Buffer.from(JSON.stringify(payload));return{payload:b.toString('base64'),signature:sign('sha256',b,betaKey.privateKey).toString('base64')}};
 const env={WORKSHOP_DB:DB,WORKSHOP_BUCKET:B,WORKSHOP_ORIGIN:origin,WORKSHOP_ADMIN_SECRET:'separate fixture admin key'};
 const calls=[],fault={auth:false};
 const deps={checksum,staticPreview,async bounded(req,limit){const b=new Uint8Array(await req.arrayBuffer());if(b.length>limit)throw Error('limit');return b;},envelope:pack,async grant(req){const c=await verified(req.headers.get('Authorization')?.replace(/^Bearer /,'')||'',secret);return c?.kind==='workshop_beta_grant_v1'?c:null},stableKey:proKey.publicKey.export({type:'spki',format:'der'}).toString('base64'),
 async fetcher(url,opts){calls.push(url);assert.ok([main+'/api/pro/status',main+'/api/beta/verify',main+'/api/stage-workshop/stable-v3/catalog','https://tingyu-feedback-api.2473297053.workers.dev/api/stage-workshop/stable-v3/catalog'].includes(url));
  assert.equal(opts.redirect,'manual');
  if(fault.auth&&!url.endsWith('/catalog'))return new Response('temporary failure',{status:503});
  if(url.endsWith('/catalog'))return new Response(JSON.stringify(stable),{status:200});
  const signedReq=new Request(url,{method:opts.method,headers:opts.headers,body:opts.body});
  return url.endsWith('/api/beta/verify')?verifyBetaDevice(signedReq,f.env):getProStatus(signedReq,f.env);
 }};
 sql.prepare('UPDATE catalogue_state SET enabled=1,release_id=?,apk_sha256=? WHERE id=1').run('rel-private_beta-2.0.57-616','f'.repeat(64));
 const source=Buffer.from('verified corresponding source fixture'),sourceSha=createHash('sha256').update(source).digest('hex'),sourceKey='sources/'+rid+'/'+apk+'/'+sourceSha+'.zip';
 objects.set(sourceKey,source);
 sql.prepare('INSERT INTO source_objects VALUES(?,?,?,?,?)').run(rid,apk,sourceSha,source.length,sourceKey);
 return {env,sql,objects,calls,betaKey,fault,async call(path,init){return routeWorkshopV4(new Request(origin+path,init),env,path,deps)}};
}
const grant=(deviceHash,over={})=>signed({kind:'workshop_beta_grant_v1',releaseId:rid,apkSha256:apk,versionCode:618,deviceHash,exp:Date.now()+120_000,...over},secret);
const signBody=(kp,raw,token,nonce=randomUUID().replaceAll('-',''),prefix='Pro',url='/api/pro/status')=>{
 const obj=JSON.parse(raw),ts=Date.now(),bodySha=createHash('sha256').update(raw).digest('hex');
 const canonical=['POST',url,obj.installId,ts,nonce,bodySha].join('|');
 return {'Content-Type':'application/json',['X-'+prefix+'-Token']:token,['X-'+prefix+'-Timestamp']:String(ts),['X-'+prefix+'-Nonce']:nonce,['X-'+prefix+'-Signature']:sign('sha256',Buffer.from(canonical),kp.privateKey).toString('base64')};
};

test('isolated v4 atomic six-pack activation, old signed catalogue preserved, real Pro PoP, beta + paid grant + release scope, revocation and integrity rejection',async()=>{
 const f=fixture(),stableKey=key(),now=Date.now();
 const old=Array.from({length:14},(_,i)=>{const id='ext:test.old-'+i;return{manifest:{id,versionCode:1,access:'pro'},downloadUrl:main+'/api/stage-workshop/stable-v3/packages/'+encodeURIComponent(id)+'/1',size:20,sha256:'e'.repeat(64)}});
 const stablePayload={schemaVersion:1,channel:'stable',sequence:3000000008,issuedAt:now-500,expiresAt:now+70_000,entries:old,revoked:[]},stableBytes=Buffer.from(JSON.stringify(stablePayload));
 const stable={payload:stableBytes.toString('base64'),signature:sign('sha256',stableBytes,stableKey.privateKey).toString('base64')},h=harness(stable,f,stableKey);
 try{
  const issueBeta=async()=>{
   const response=await createAdminBetaInvite(new Request('https://test.invalid/api/admin/beta/invites',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'tester',note:'local isolated dual proof',inviteTtlMinutes:5,authDurationDays:7})}),f.env,'admin');
   assert.equal(response.status,201);
   const {invite}=await response.json(),kp=key(),installId=randomUUID();
   const redeem=await redeemBetaInvite(new Request(main+'/api/beta/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:invite.code,installId,publicKeySpki:kp.publicKey.export({type:'spki',format:'der'}).toString('base64'),deviceModel:'QA'})}),f.env);
   const record=await redeem.json();assert.equal(redeem.status,200,JSON.stringify(record));assert.ok(record.deviceToken);
   return {kp,installId,token:record.deviceToken,id:record.deviceId,hash:await hash('workshop-beta-device-v1:'+record.deviceId)};
  };
  const betaA=await issueBeta(),betaB=await issueBeta(),g=await grant(betaA.hash),headers={Authorization:'Bearer '+g},admin={Authorization:'Bearer '+h.env.WORKSHOP_ADMIN_SECRET,'X-Release-ID':rid,'X-Apk-SHA256':apk};
  const post=(path,b)=>h.call(path,{method:'POST',headers:{...admin,'Content-Type':'application/json'},body:JSON.stringify(b)});
  assert.equal((await h.call(P+'/catalog')).status,403);
  for(const c of [{versionCode:617},{apkSha256:'d'.repeat(64)},{releaseId:'rel-private_beta-other'},{exp:Date.now()-1},{kind:'workshop_source_receipt_v1'}])assert.equal((await h.call(P+'/catalog',{headers:{Authorization:'Bearer '+await grant(betaA.hash,c)}})).status,403);
  assert.equal((await h.call(P+'/catalog',{headers})).status,403);
  const artifacts=[];
  for(const id of Object.keys(FOURTH_BATCH_SCHEMAS)){
   const p=await buildThirdBatchArtifact(id,'a'.repeat(40));artifacts.push({...p,previewSha256:await hash(stagePreview)});
   const up=()=>h.call(A+'/package',{method:'PUT',headers:admin,body:p.zip});
   assert.equal((await h.call(A+'/package',{method:'PUT',headers,body:p.zip})).status,403);
   const result=await up();assert.equal(result.status,201,await result.text());
   assert.equal((await up()).status,200);
   assert.equal((await h.call(A+'/preview',{method:'PUT',headers:{...admin,'X-Stage-ID':id,'Content-Type':'image/webp'},body:stagePreview})).status,200);
  }
  const activation={confirm:true,licenseReviewed:true,compatibilityReviewed:true,securityReviewed:true,entries:artifacts.map(({id,sha256,previewSha256})=>({id,sha256,previewSha256}))};
  assert.equal((await post(A+'/activate',{...activation,entries:activation.entries.slice(0,5)})).status,400);
  assert.equal((await post(A+'/activate',{...activation,licenseReviewed:false})).status,400);
  const sourceRecord=h.sql.prepare('SELECT object_key FROM source_objects WHERE release_id=? AND apk_sha256=?').get(rid,apk);
  const originalSource=h.objects.get(sourceRecord.object_key);h.objects.delete(sourceRecord.object_key);
  assert.equal((await post(A+'/activate',activation)).status,409);
  h.objects.set(sourceRecord.object_key,originalSource);
  assert.equal((await post(A+'/activate',activation)).status,200);
  assert.equal((await post(A+'/activate',activation)).status,409);
  assert.equal(h.sql.prepare('SELECT release_id FROM catalogue_state WHERE id=1').get().release_id,'rel-private_beta-2.0.57-616');
  const response=await h.call(P+'/catalog',{headers});assert.equal(response.status,200,await response.clone().text());
  const envelop=await response.json(),data=Buffer.from(envelop.payload,'base64');
  assert.ok(verify('sha256',data,h.betaKey.publicKey,Buffer.from(envelop.signature,'base64')));
  const doc=JSON.parse(data);assert.equal(doc.entries.length,20);assert.equal(doc.channel,'private_beta');assert.ok(doc.sequence>=4_000_000_000);assert.deepEqual(doc.entries.slice(0,14),old);
  const issue=async type=>{
   const ep=await createAdminProCardsBatch(new Request('https://test.invalid/api/admin/pro/cards/batch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({cardType:type,count:1})}),f.env,'admin');
   const {codes}=await ep.json(),kp=key(),installId=randomUUID(),redeemRequestId=randomUUID(),code=codes[0];
   const redeemProof=sign('sha256',Buffer.from(['redeem',installId,normalizeCardCode(code),redeemRequestId].join('|')),kp.privateKey).toString('base64');
   const r=await redeemProCard(new Request(main+'/api/pro/redeem',{method:'POST',body:JSON.stringify({code,installId,publicKeySpki:kp.publicKey.export({type:'spki',format:'der'}).toString('base64'),redeemRequestId,redeemProof})}),f.env);
   const a=await r.json();assert.ok(a.deviceToken);return{kp,installId,token:a.deviceToken};
  };
  const paid=await issue('full_lifetime'),legacy=await issue('lifetime');
  const a=artifacts[0],path=P+'/packages/'+encodeURIComponent(a.id)+'/1';
  const request=async(p,record=paid,beta=g,extra={},nonce,betarecord=betaA,betaExtra={})=>{
   const betaGrantSha256=await hash(beta),betaRaw=JSON.stringify({installId:betarecord.installId,proInstallId:record.installId,id:p.id,versionCode:1,betaGrantSha256,...betaExtra});
   const body=JSON.stringify({installId:record.installId,id:p.id,versionCode:1,betaGrantSha256,betaProofBody:betaRaw,...extra});
   return {method:'POST',headers:{Authorization:'Bearer '+beta,...signBody(record.kp,body,record.token,nonce),...signBody(betarecord.kp,betaRaw,betarecord.token,undefined,'Beta','/api/beta/verify')},body};
  };
  assert.equal((await h.call(path,{headers})).status,404);
  const deniedLegacy=await h.call(path,await request(a,legacy));assert.equal(deniedLegacy.status,403);assert.equal((await deniedLegacy.json()).error,'pro_grant_required');
  assert.equal((await h.call(path,await request(a,paid,g,{id:artifacts[1].id}))).status,403);
  assert.equal((await h.call(path,await request(a,paid,g,{betaGrantSha256:'f'.repeat(64)}))).status,403);
  const stolen=await request(a);delete stolen.headers['X-Beta-Signature'];
  const deniedBearer=await h.call(path,stolen);assert.equal(deniedBearer.status,403);assert.equal((await deniedBearer.json()).error,'beta_grant_required');
  assert.equal((await h.call(path,await request(a,paid,g,{},undefined,betaB))).status,403);
  assert.equal((await h.call(path,await request(a,paid,g,{},undefined,betaA,{proInstallId:legacy.installId}))).status,403);
  h.fault.auth=true;const unavailable=await h.call(path,await request(a));assert.equal(unavailable.status,503);assert.equal((await unavailable.json()).error,'auth_service_unavailable');h.fault.auth=false;
  const wrongBeta=await request(a);wrongBeta.headers['X-Beta-Signature']='bad';assert.equal((await h.call(path,wrongBeta)).status,403);
  const tampered=await request(a);tampered.headers['X-Pro-Signature']='bad';
  assert.equal((await h.call(path,tampered)).status,403);
  for(const p of artifacts){
   const r=await h.call(P+'/packages/'+encodeURIComponent(p.id)+'/1',await request(p));
   assert.equal(r.status,200,await r.clone().text());assert.deepEqual(Buffer.from(await r.arrayBuffer()),p.zip);
  }
  const repeat=await request(a);assert.equal((await h.call(path,repeat)).status,200);assert.equal((await h.call(path,repeat)).status,403);
  f.sql.prepare("UPDATE beta_devices SET status='revoked' WHERE id=?").run(betaA.id);
  assert.equal((await h.call(path,await request(a))).status,403);
  f.sql.prepare("UPDATE beta_devices SET status='active' WHERE id=?").run(betaA.id);
  f.sql.exec("UPDATE pro_devices SET status='revoked' WHERE status='active'");
  assert.equal((await h.call(path,await request(a))).status,403);
  // Retirement affects only private-v4 entries.
  assert.equal((await post(A+'/retire',{confirm:true})).status,200);
  const retired=await(await h.call(P+'/catalog',{headers})).json(),retiredDoc=JSON.parse(Buffer.from(retired.payload,'base64').toString());
  assert.deepEqual(retiredDoc.entries,old);assert.equal(retiredDoc.revoked.length,6);assert.ok(retiredDoc.sequence>doc.sequence);
  assert.equal((await h.call(path,await request(a))).status,404);
  h.objects.delete(sourceRecord.object_key);assert.equal((await h.call(P+'/catalog',{headers})).status,403);
  assert.throws(()=>h.sql.prepare('SELECT * FROM pro_devices').get()); // no production data in isolated resource DB
 }finally{h.sql.close();f.sql.close();}
});
test('stable upstream signature and expiry are authoritative',async()=>{
 const kp=key(),pub=kp.publicKey.export({type:'spki',format:'der'}).toString('base64'),now=Date.now();
 const doc={schemaVersion:1,sequence:3_000_000_010,issuedAt:now-1000,expiresAt:now+1000,channel:'stable',entries:[],revoked:[]};
 const raw=Buffer.from(JSON.stringify(doc)),valid={payload:raw.toString('base64'),signature:sign('sha256',raw,kp.privateKey).toString('base64')};
 assert.deepEqual(await verifiedStableV3(async()=>new Response(JSON.stringify(valid)),pub,now),doc);
 const forged={...valid,payload:Buffer.from(JSON.stringify({...doc,sequence:3_000_000_011})).toString('base64')};
 await assert.rejects(()=>verifiedStableV3(async()=>new Response(JSON.stringify(forged)),pub,now));
 await assert.rejects(()=>verifiedStableV3(async()=>new Response(JSON.stringify(valid)),pub,now+2000));
});
