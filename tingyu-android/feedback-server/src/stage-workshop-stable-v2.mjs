import { json, signed, verified, identity, limitedJson } from './security.mjs';
import { authenticateProDevice, readUnifiedProGrant } from './proCards.mjs';
import { validateStage, sha, MAX_ZIP, ID } from './stage-workshop-format.mjs';
import { appendAuditLog } from './releases.mjs';
import { THIRD_BATCH_SCHEMAS,thirdBatchMinHost,thirdBatchSchema,fourthBatchId } from '../../shared/workshopThirdBatch.mjs';
import { allowedPublicOrigin, validateStaticWebp, signCatalogEnvelope, readBoundedBytes, stableObjectKey, stageWorkshopStableConfigured } from './stage-workshop-stable.mjs';

// Separate production inventory; neither legacy stable nor either private-preview catalogue is mutated.
const P='/api/stage-workshop/stable-v2', A='/api/admin/stage-workshop/stable-v2', LEGACY='/api/stage-workshop/stable';
const P3='/api/stage-workshop/stable-v3', P4='/api/stage-workshop/stable-v4';
const NO_STORE={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const fail=(error,status=400)=>json({error},status,NO_STORE);
const HASH=/^[a-f0-9]{64}$/;
const OFFSET=2_000_000_000;
// Byte-for-byte approval from the 602 fidelity receipt (commit 23ca3ceff1e9bb253904e0bfb65b8bf74a8f4ef5).
// [ZIP SHA-256, ZIP bytes, preview SHA-256, preview bytes], versionCode=2.
export const STABLE_V2_APPROVED=Object.freeze({
 'ext:tingyu.hz52':['30b4bf1f0fad79940d7aa7fbbc1745f9199c91387261723acffb6c9f47fd8643',1700,'85ba5fd231cab1e2e108203a5c2ede919b90f8a2a9974fca55688c0b9f19e0c7',8598],
 'ext:tingyu.iron-time':['950090f5017d2fd0e3b5bf28a47b709d03be328a6035a1e52f007b22d21fc45d',2914,'82d23daca2e69f784564d04600c98456d1aade4c705b06fc2fd2aae29eb3c29b',5442],
 'ext:tingyu.word-tide':['70dcc3f9e8024b62be6b41fdb05a23e0f845bd36aef237d235255da73e9a8eee',2848,'68714b37fb4c25fa0b726819f207180e274ff6d4718c85446d653f6572313cf4',5176],
 'ext:tingyu.vinyl':['8117d52ec59e84b83e8c034447f6863da1734f401825734ec4f53c233d91af4e',2059,'8a336c3a0ca16ae96d33afaedc2800566f221f2117989f123e0c713731d3f390',4520],
});
// Immutable reviewed 619 shared-resource bytes (preferred source commit 287b74647207a938ab072a28085c936e1557e61b).
// This is a distinct formal publication decision, not private-beta authorization or a general wildcard.
export const STABLE_V4_APPROVED=Object.freeze({
 "ext:tingyu.letterpress":["c21ade7ba57bf45ea09c1cce963db90d6cb10ea4ae46195e0d293d2fb737c230",1505,"581ca95516ed887cc85a72d35dd02a512bbf6873f937b6e155590f146d706326",4552],
 "ext:tingyu.stellar-stub":["19bef5b0ed646c9e2662e9384669d84f86ef90cc50e99acc2967e5d3d3ed1c0f",1821,"d8551200f6ce43404f3cf5eabd38e2a1866afc889b5da66bbe6514dc43787575",4916],
 "ext:tingyu.sandglint":["01d40df6100439dfdd462da4b2a5efdefe1ee1b45e54160a50003e54f9332866",5155,"f9b3a48e33a787cc1c81a7fc01f780bc2c4f1c089306be9cbb62d8c062bd07c8",9392],
 "ext:tingyu.lizi-665-color-gazette":["18df831403e193cf67e2c131c141325c12a0fc6169ab5c04eca973eb0accbd7a",1903,"43ce1125591db002607b0a708885edf26711c621f0dfb1249fc182e370c55b83",4334],
 "ext:tingyu.lizi-663-spring-verse":["64bdfa50fa721a8694c3ffc61bbb5ef2feae1dd7965d4005933bf810c56c3c58",1953,"88b064b0f0c50ceac0fcf7fe416180a8cbbfd88091e430d4003969cd25c5ce8f",5070],
 "ext:tingyu.lizi-664-deep-specimen":["c827eae59ea4cc00170a1e88e07192b513a6bfea0e54ae324b94a3dd3d2fc3bc",2014,"8a44319c1235f04a345a31e991863346fc40192898420ce32cebc6ea44d6d6a1",5454],
});
const fourthIds=Object.keys(STABLE_V4_APPROVED);
const fourthIdSql=fourthIds.map(id=>"'"+id+"'").join(',');
const fourthPin=id=>STABLE_V4_APPROVED[id];
const pinnedFourthManifest=m=>fourthBatchId(m.id)&&!!fourthPin(m.id)&&m.versionCode===1&&m.schemaVersion===2&&m.hostApi===2&&m.entryType==='declarative-v2'&&m.minAppVersionCode===618&&m.license==='AGPL-3.0'&&m.sourceCommit==='287b74647207a938ab072a28085c936e1557e61b'&&m.access==='pro';
const pinnedFourthArtifact=(id,digest,size)=>!!fourthPin(id)&&fourthPin(id)[0]===digest&&fourthPin(id)[1]===size;
const pinnedFourthPreview=(id,digest,size)=>!!fourthPin(id)&&fourthPin(id)[2]===digest&&fourthPin(id)[3]===size;

const ids=Object.keys(STABLE_V2_APPROVED);
const second=id=>Object.hasOwn(STABLE_V2_APPROVED,id);
const RESERVED=new Set([...ids,'ext:cloudy.huanjing','ext:folium.moonfall','ext:wjk.sweet-lyrics','ext:zilux.pixel-journey']);
const extensionId=id=>typeof id==='string'&&ID.test(id)&&!RESERVED.has(id);
const extensionKey=(id,v,digest)=>`stage-workshop/stable/v2/scenes/${id}/${v}/${digest}.zip`;
const admittedExtension=m=>fourthBatchId(m.id)?pinnedFourthManifest(m):(Object.hasOwn(THIRD_BATCH_SCHEMAS,m.id)
 ?m.schemaVersion===2&&m.hostApi===2&&m.entryType==='declarative-v2'&&m.minAppVersionCode>=thirdBatchMinHost(m.id)&&!!thirdBatchSchema(m.id,m.versionCode)
 :m.schemaVersion===1&&m.hostApi===1&&m.entryType==='declarative-v1'&&m.minAppVersionCode>=608);
const keyFor=(id,digest)=>`stage-workshop/stable/v2/${id}/2/${digest}.zip`;
const sourceKey=(id,digest)=>`stage-workshop/mobile-preview-v1/${id}/2/${digest}.zip`;
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const encode=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
function manifestOf(row,fresh){
 if(!row||!ID.test(row.id)||!HASH.test(row.sha256)||(!fresh&&second(row.id)))throw Error('catalogue_integrity');
 const m=JSON.parse(row.manifest_json);
 if(m.id!==row.id||m.versionCode!==row.version_code||m.access!=='pro')throw Error('catalogue_integrity');
 if(fresh&&second(row.id)){
  const [digest,size]=STABLE_V2_APPROVED[row.id];
  if(m.versionCode!==2||m.versionName!=='1.0.1'||m.schemaVersion!==2||m.hostApi!==2||m.minAppVersionCode!==602||row.sha256!==digest||row.size_bytes!==size||row.object_key!==keyFor(row.id,digest))throw Error('catalogue_integrity');
 }else if(fresh){
  if(!extensionId(row.id)||!admittedExtension(m)||fourthBatchId(row.id)&&!pinnedFourthArtifact(row.id,row.sha256,row.size_bytes)||row.object_key!==extensionKey(row.id,row.version_code,row.sha256))throw Error('catalogue_integrity');
 }else if(row.object_key!==stableObjectKey(row.id,row.version_code,row.sha256))throw Error('catalogue_integrity');
 return m;
}
async function entry(origin,row,fresh,publicPrefix=P){
 const m=manifestOf(row,fresh);
 let preview;
 if(fresh&&!row.base64)throw Error('preview_integrity');
 if(row.base64){
  const bytes=decode(row.base64);
  validateStaticWebp(bytes);
  if(encode(bytes)!==row.base64||await sha(bytes)!==row.preview_sha||fresh&&second(row.id)&&(row.preview_sha!==STABLE_V2_APPROVED[row.id][2]||bytes.length!==STABLE_V2_APPROVED[row.id][3])||fresh&&fourthBatchId(row.id)&&!pinnedFourthPreview(row.id,row.preview_sha,bytes.length))throw Error('preview_integrity');
  preview={mime:'image/webp',width:320,height:200,sha256:row.preview_sha,base64:row.base64};
 }
 return {manifest:m,downloadUrl:`${origin}${fresh?publicPrefix:LEGACY}/packages/${encodeURIComponent(row.id)}/${row.version_code}`,size:row.size_bytes,sha256:row.sha256,...(preview?{preview}:{})};
}
async function readBytes(env,key,digest,size){
 const o=await env.LOGS_BUCKET.get(key);
 if(!o)return null;
 const b=new Uint8Array(await o.arrayBuffer());
 return b.length===size&&b.length<=MAX_ZIP&&await sha(b)===digest?b:null;
}
const state=env=>env.DB.prepare('SELECT * FROM workshop_stable_v2_state WHERE id=1').first();
const fixedRow=(env,id)=>env.DB.prepare('SELECT * FROM workshop_stable_v2_packages WHERE id=? AND version_code=2').bind(id).first();
const extRow=(env,id,v)=>env.DB.prepare('SELECT * FROM workshop_stable_v2_scenes WHERE id=? AND version_code=?').bind(id,v).first();
async function rowFor(env,id,v){
 const s=await state(env);
 if(second(id))return v===2&&s?.enabled===1&&s.retired!==1?fixedRow(env,id):null;
 if(!extensionId(id))return null;
 const r=await extRow(env,id,v);
 return r?.status==='live'?r:null;
}
const bump=env=>env.DB.prepare('UPDATE workshop_stable_v2_state SET sequence=sequence+1,issued_at=? WHERE id=1').bind(Date.now());
async function validScene(env,raw){
 const p=await validateStage(raw),m=p.manifest;
 if(!extensionId(m.id)||m.access!=='pro'||!admittedExtension(m)||fourthBatchId(m.id)&&!pinnedFourthArtifact(m.id,p.sha256,p.size)||p.stage.renderer!==(thirdBatchSchema(m.id,m.versionCode)?.renderer??'lyrics-scene-v1')||await env.DB.prepare('SELECT id FROM workshop_stable_packages WHERE id=? LIMIT 1').bind(m.id).first())throw Error('scene_policy');
 return p;
}
async function adminScene(req,env,path){
 if(path===A+'/scene/state'&&req.method==='GET'){
  const rows=(await env.DB.prepare('SELECT id,version_code,manifest_json,sha256,size_bytes,status,preview_sha,created_at FROM workshop_stable_v2_scenes ORDER BY created_at DESC LIMIT 512').all()).results||[];
  return json({records:rows},200,NO_STORE);
 }
 if(path===A+'/scene/package'&&req.method==='PUT'){
  if(req.headers.get('X-Mirror-Url'))return fail('invalid_mirror_url');
  const raw=await readBoundedBytes(req,MAX_ZIP),p=await validScene(env,raw),m=p.manifest;
  const prior=await extRow(env,m.id,m.versionCode);
  if(prior)return prior.sha256===p.sha256&&prior.status!=='retired'?json({ok:true,id:m.id,versionCode:m.versionCode,sha256:p.sha256},200,NO_STORE):fail('immutable',409);
  const key=extensionKey(m.id,m.versionCode,p.sha256);
  await env.LOGS_BUCKET.put(key,raw,{sha256:p.sha256,httpMetadata:{contentType:'application/zip'}});
  if(!await readBytes(env,key,p.sha256,p.size))return fail('target_integrity',409);
  const r=await env.DB.prepare(`INSERT OR IGNORE INTO workshop_stable_v2_scenes(id,version_code,manifest_json,sha256,size_bytes,object_key,status,created_at)
   SELECT ?,?,?,?,?,?,'staged',? WHERE (SELECT COUNT(*) FROM workshop_stable_v2_scenes)<512`).bind(m.id,m.versionCode,JSON.stringify(m),p.sha256,p.size,key,Date.now()).run();
  if(r.meta?.changes!==1)return fail('package_conflict',409);
  await audit(env,'scene_package',{id:m.id,versionCode:m.versionCode,sha256:p.sha256});
  return json({ok:true,id:m.id,versionCode:m.versionCode,sha256:p.sha256},201,NO_STORE);
 }
 if(path===A+'/scene/preview'&&req.method==='PUT'){
  const id=req.headers.get('X-Stage-ID'),v=Number(req.headers.get('X-Stage-Version'));
  if(!extensionId(id)||!Number.isSafeInteger(v)||v<1||req.headers.get('Content-Type')!=='image/webp')return fail('invalid_preview');
  const raw=await readBoundedBytes(req,24*1024);validateStaticWebp(raw);
  const digest=await sha(raw),r=await extRow(env,id,v);
  if(fourthBatchId(id)&&(v!==1||!pinnedFourthPreview(id,digest,raw.length)))return fail('unreviewed_preview',409);
  if(!r||r.status==='retired')return fail('not_available',404);
  if(r.preview_sha)return r.preview_sha===digest?json({ok:true,sha256:digest},200,NO_STORE):fail('preview_immutable',409);
  const updated=await env.DB.prepare("UPDATE workshop_stable_v2_scenes SET preview_sha=?,base64=? WHERE id=? AND version_code=? AND status='staged' AND preview_sha IS NULL").bind(digest,encode(raw),id,v).run();
  if(updated.meta?.changes!==1)return fail('preview_conflict',409);
  return json({ok:true,sha256:digest},200,NO_STORE);
 }
 if((path===A+'/scene/activate'||path===A+'/scene/retire')&&req.method==='POST'){
  const b=await limitedJson(req,2048),id=b?.id,v=b?.versionCode;
  if(fourthBatchId(id))return fail('fourth_batch_atomic_required',409);
  if(b?.confirm!==true||!extensionId(id)||!Number.isSafeInteger(v)||v<1||!HASH.test(b.sha256))return fail('confirmation_required');
  const r=await extRow(env,id,v);
  if(!r||r.sha256!==b.sha256)return fail('not_available',404);
  if(path===A+'/scene/retire'){
   if(r.status!=='live')return fail('state_conflict',409);
   const out=await env.DB.batch([env.DB.prepare("UPDATE workshop_stable_v2_scenes SET status='retired' WHERE id=? AND version_code=? AND status='live' AND sha256=?").bind(id,v,b.sha256),bump(env)]);
   if(out[0].meta?.changes!==1)return fail('state_conflict',409);
   await audit(env,'scene_retire',{id,versionCode:v});
   return json({ok:true,status:'retired'},200,NO_STORE);
  }
  if(b.licenseReviewed!==true||b.compatibilityReviewed!==true||b.securityReviewed!==true)return fail('review_required',409);
  if(r.status==='live')return json({ok:true,status:'live'},200,NO_STORE);
  if(r.status!=='staged'||!r.base64)return fail('review_required',409);
  const bytes=await readBytes(env,r.object_key,r.sha256,r.size_bytes);
  if(!bytes)return fail('artifact_integrity',409);
  const parsed=await validScene(env,bytes);
  if(JSON.stringify(parsed.manifest)!==r.manifest_json)return fail('artifact_integrity',409);
  await entry('https://feedback.20262000.xyz',r,true);
  // Never publish a version lower than a previously published/retired version. Older live
  // immutable bytes remain usable by signed older catalogues until explicitly retired.
  // Count UTF-8 bytes, 1 KiB of entry overhead and 2 KiB of envelope metadata.
  // 280,000 payload bytes expand to <384 KiB, the unchanged Android envelope limit.
  // Count every previously live version, not just the latest, so old signatures
  // and concurrent activation cannot exhaust the response limit.
  const out=await env.DB.batch([env.DB.prepare(`UPDATE workshop_stable_v2_scenes SET status='live' WHERE id=? AND version_code=? AND status='staged' AND sha256=? AND preview_sha=?
   AND NOT EXISTS(SELECT 1 FROM workshop_stable_v2_scenes newer WHERE newer.id=? AND newer.version_code>? AND newer.status IN ('live','retired'))
   AND (SELECT COUNT(DISTINCT id) FROM workshop_stable_v2_scenes WHERE status IN ('live','retired'))<56
   AND (SELECT COUNT(*) FROM workshop_stable_v2_scenes WHERE status IN ('live','retired'))<508
   AND NOT EXISTS(SELECT 1 FROM workshop_stable_packages WHERE id=?)
   AND (COALESCE((SELECT SUM(length(CAST(manifest_json AS BLOB))+COALESCE(length(q.base64),0)+1024) FROM workshop_stable_packages p LEFT JOIN workshop_stable_previews q ON p.id=q.id AND p.version_code=q.version_code WHERE p.status='live'),0)
   + COALESCE((SELECT SUM(length(CAST(manifest_json AS BLOB))+length(base64)+1024) FROM workshop_stable_v2_packages),0)
   + COALESCE((SELECT SUM(length(CAST(manifest_json AS BLOB))+length(base64)+1024) FROM workshop_stable_v2_scenes WHERE status='live' AND id NOT IN (${fourthIdSql})),0)
   + length(CAST(manifest_json AS BLOB))+length(base64)+1024+2048)<280000`).bind(id,v,b.sha256,r.preview_sha,id,v,id),bump(env)]);
  if(out[0].meta?.changes!==1)return fail('activation_conflict',409);
  await audit(env,'scene_activate',{id,versionCode:v,sha256:r.sha256});
  return json({ok:true,status:'live'},200,NO_STORE);
 }
 return fail('not_found',404);
}
// Atomic six-stage activation or retirement. Validate every immutable object and preview before a
// single guarded SQL transition. Any partial/corrupt set remains invisible; no generic endpoint
// can transition an individual fourth-batch row. Old catalogues exclude these IDs explicitly.
async function adminFourth(req,env,path){
 const rows=await Promise.all(fourthIds.map(id=>extRow(env,id,1)));
 if(path===A+'/fourth/state'&&req.method==='GET')return json({approved:STABLE_V4_APPROVED,records:rows.filter(Boolean).map(({id,version_code,sha256,size_bytes,status,preview_sha})=>({id,versionCode:version_code,sha256,size:size_bytes,status,previewSha256:preview_sha}))},200,NO_STORE);
 if(req.method!=='POST'||![A+'/fourth/activate',A+'/fourth/retire'].includes(path))return fail('not_found',404);
 const b=await limitedJson(req,4096),activate=path.endsWith('/activate'),from=activate?'staged':'live',to=activate?'live':'retired';
 if(b?.confirm!==true||!Array.isArray(b.entries)||b.entries.length!==fourthIds.length||!fourthIds.every(id=>b.entries.filter(x=>x?.id===id&&x.versionCode===1&&x.sha256===fourthPin(id)[0]&&x.previewSha256===fourthPin(id)[2]).length===1))return fail('confirmation_required');
 if(activate&&(b.licenseReviewed!==true||b.compatibilityReviewed!==true||b.securityReviewed!==true))return fail('review_required',409);
 if(rows.some(r=>!r))return fail('incomplete_fourth_batch',409);
 for(const r of rows){
  if(!pinnedFourthArtifact(r.id,r.sha256,r.size_bytes)||r.preview_sha!==fourthPin(r.id)[2])return fail('artifact_integrity',409);
  // Withdrawal must still work when a published object/preview has become unreadable.
  if(activate){if(!r.base64)return fail('artifact_integrity',409);
   await entry('https://feedback.20262000.xyz',r,true,P4);
   const bytes=await readBytes(env,r.object_key,r.sha256,r.size_bytes);if(!bytes)return fail('artifact_integrity',409);
   const parsed=await validScene(env,bytes);if(JSON.stringify(parsed.manifest)!==r.manifest_json)return fail('artifact_integrity',409);}
 }
 if(rows.every(r=>r.status===to))return json({ok:true,status:to,count:fourthIds.length},200,NO_STORE);
 if(rows.some(r=>r.status!==from))return fail('state_conflict',409);
 const checks=fourthIds.map(()=>'(id=? AND version_code=1 AND sha256=? AND size_bytes=? AND preview_sha=?'+(activate?' AND base64 IS NOT NULL':'')+')').join(' OR ');
 const pins=fourthIds.flatMap(id=>[id,fourthPin(id)[0],fourthPin(id)[1],fourthPin(id)[2]]);
 // Stable v2/v3 visibility and old per-stage rows stay unchanged. Capacity predicates match
 // the preexisting bounded catalogue policy, counting all six staged candidates together.
 const capacity=activate?`AND (SELECT COUNT(DISTINCT id) FROM workshop_stable_v2_scenes WHERE status IN ('live','retired'))+6<=56
 AND (SELECT COUNT(*) FROM workshop_stable_v2_scenes WHERE status IN ('live','retired'))+6<=508
 AND (COALESCE((SELECT SUM(length(CAST(manifest_json AS BLOB))+COALESCE(length(q.base64),0)+1024) FROM workshop_stable_packages p LEFT JOIN workshop_stable_previews q ON p.id=q.id AND p.version_code=q.version_code WHERE p.status='live'),0)
 + COALESCE((SELECT SUM(length(CAST(manifest_json AS BLOB))+length(base64)+1024) FROM workshop_stable_v2_packages),0)
 + COALESCE((SELECT SUM(length(CAST(manifest_json AS BLOB))+length(base64)+1024) FROM workshop_stable_v2_scenes WHERE status='live'),0)
 + COALESCE((SELECT SUM(length(CAST(manifest_json AS BLOB))+length(base64)+1024) FROM workshop_stable_v2_scenes WHERE status='staged' AND (${checks})),0)+2048)<480000`:'';
 // New stable-v4 has its own bounded 512 KiB decoded / 768 KiB envelope; the old
 // stable-v2/v3 still use the original bounds and omit this set. 480000 is conservative.
 const mutation=env.DB.prepare(`UPDATE workshop_stable_v2_scenes SET status=? WHERE status=? AND (${checks})
 AND (SELECT COUNT(*) FROM workshop_stable_v2_scenes WHERE status=? AND (${checks}))=6
 ${capacity}`).bind(to,from,...pins,from,...pins,...(activate?pins:[]));
 const bumpExact=env.DB.prepare('UPDATE workshop_stable_v2_state SET sequence=sequence+1,issued_at=? WHERE id=1 AND changes()=6').bind(Date.now());
 const result=await env.DB.batch([mutation,bumpExact]);
 if(result[0].meta?.changes!==6)return fail('fourth_batch_conflict',409);
 await audit(env,activate?'fourth_activate':'fourth_retire',{count:6,versionCode:1});
 return json({ok:true,status:to,count:6},200,NO_STORE);
}
const stableGate=env=>env.DB.prepare('SELECT enabled FROM workshop_stable_state WHERE id=1').first();
async function liveGrant(env,ticket){
 // Enforce current paid grant + binding at download time; a ticket issued before revocation is insufficient.
 if(typeof ticket?.proDevice!=='string'||typeof ticket?.accountId!=='string'||!Number.isSafeInteger(ticket.exp)||ticket.exp<=Date.now())return false;
 try{
  const [d,a]=await Promise.all([env.DB.prepare('SELECT status,account_id FROM pro_devices WHERE id=?').bind(ticket.proDevice).first(),env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(ticket.accountId).first()]);
  return d?.status==='active'&&d.account_id===ticket.accountId&&(await readUnifiedProGrant(env,a,Date.now())).active;
 }catch{return false;}
}
async function audit(env,action,detail){
 await appendAuditLog(env,{actorRole:'admin',action:'stage_workshop_stable_v2_'+action,channel:'stable',releaseId:'stage-workshop-stable-v2',detail});
}
async function promote(env,body){
 if(body?.confirm!==true||body?.versionCode!==2)return fail('confirmation_required');
 const start=await state(env);
 if(!start||start.retired===1)return fail('retired',409);
 if((await stableGate(env))?.enabled!==1)return fail('stage_workshop_disabled',503);
 if(start.enabled===1)return json({ok:true,enabled:true,count:4},200,NO_STORE);
 // Preflight all four preview rows/objects before copying anything. Never activate a mixed/partial set.
 const previewStart=await env.DB.prepare('SELECT sequence,enabled FROM workshop_mobile_preview_state WHERE id=1').first();
 if(previewStart?.enabled!==1)return fail('approved_source_unavailable',409);
 const accepted=[];
 for(const id of ids){
  const [digest,size,previewSha,previewSize]=STABLE_V2_APPROVED[id];
  const source=await env.DB.prepare(`SELECT p.*,q.sha256 AS preview_sha,q.base64 FROM workshop_mobile_preview_packages p
   JOIN workshop_mobile_preview_previews q ON p.id=q.id AND p.version_code=q.version_code WHERE p.id=? AND p.version_code=2 AND p.status='live'`).bind(id).first();
  if(!source||source.object_key!==sourceKey(id,digest)||source.sha256!==digest||source.size_bytes!==size||source.preview_sha!==previewSha)return fail('approved_source_mismatch',409);
  const bytes=await readBytes(env,source.object_key,digest,size);
  if(!bytes)return fail('approved_source_integrity',409);
  const parsed=await validateStage(bytes);
  if(JSON.stringify(parsed.manifest)!==source.manifest_json||parsed.sha256!==digest)return fail('approved_source_integrity',409);
  const target={...source,object_key:keyFor(id,digest)};
  await entry('https://feedback.20262000.xyz',target,true);
  if(decode(target.base64).length!==previewSize)return fail('approved_preview_integrity',409);
  accepted.push({target,bytes});
 }
 for(const {target,bytes} of accepted){
  await env.LOGS_BUCKET.put(target.object_key,bytes,{sha256:target.sha256,httpMetadata:{contentType:'application/zip'}});
  if(!await readBytes(env,target.object_key,target.sha256,target.size_bytes))return fail('target_integrity',409);
 }
 const now=Date.now(),statements=accepted.map(({target:r})=>env.DB.prepare(`INSERT OR IGNORE INTO workshop_stable_v2_packages
  (id,version_code,manifest_json,sha256,size_bytes,object_key,preview_sha,base64,created_at)
  SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM workshop_stable_v2_state WHERE id=1 AND retired=0 AND enabled=0 AND sequence=?)`)
  .bind(r.id,2,r.manifest_json,r.sha256,r.size_bytes,r.object_key,r.preview_sha,r.base64,now,start.sequence));
 const guard=accepted.map(()=>`EXISTS(SELECT 1 FROM workshop_stable_v2_packages WHERE id=? AND version_code=2 AND sha256=? AND size_bytes=? AND preview_sha=? AND object_key=? AND manifest_json=? AND base64=?)`).join(' AND ');
 const args=accepted.flatMap(({target:r})=>[r.id,r.sha256,r.size_bytes,r.preview_sha,r.object_key,r.manifest_json,r.base64]);
 statements.push(env.DB.prepare(`UPDATE workshop_stable_v2_state SET enabled=1,sequence=sequence+1,issued_at=? WHERE id=1 AND retired=0 AND enabled=0 AND sequence=? AND EXISTS(SELECT 1 FROM workshop_mobile_preview_state WHERE id=1 AND enabled=1 AND sequence=?) AND EXISTS(SELECT 1 FROM workshop_stable_state WHERE id=1 AND enabled=1) AND ${guard}`).bind(now,start.sequence,previewStart.sequence,...args));
 const committed=await env.DB.batch(statements);
 if(committed.at(-1)?.meta?.changes!==1)return fail('activation_conflict',409);
 await audit(env,'activate',{count:4,versionCode:2});
 return json({ok:true,enabled:true,count:4},200,NO_STORE);
}
export async function routeStageWorkshopStableV2(req,env){
 const url=new URL(req.url),p=url.pathname;
 const currentPrefix=p.startsWith(P4+"/")?P4:p.startsWith(P3+"/")?P3:P,formalFourth=currentPrefix===P4,compiledCatalogue=currentPrefix!==P;
 const visible=id=>fourthBatchId(id)?formalFourth:compiledCatalogue||!Object.hasOwn(THIRD_BATCH_SCHEMAS,id);
 if(!stageWorkshopStableConfigured(env))return fail('stage_workshop_disabled',503);
 try{
  if(p.startsWith(A+'/')){
   if(req.headers.get('X-Tingyu-Product')!=='android')return fail('product_mismatch',403);
   const role=await identity(req,env);if(role!=='admin')return fail('admin_required',role?403:401);
   if(p.startsWith(A+'/scene/'))return await adminScene(req,env,p);
   if(p.startsWith(A+'/fourth/'))return await adminFourth(req,env,p);
   if(p===A+'/state'&&req.method==='GET')return json({state:await state(env),approved:STABLE_V2_APPROVED},200,NO_STORE);
   if(p===A+'/activate'&&req.method==='POST')return await promote(env,await limitedJson(req,2048));
   if(p===A+'/deactivate'&&req.method==='POST'){
    const b=await limitedJson(req,2048);if(b?.confirm!==true)return fail('confirmation_required');
    // Rollback permanently revokes these four exact versions; legacy/preview rows untouched.
    await env.DB.prepare('UPDATE workshop_stable_v2_state SET enabled=0,retired=1,sequence=sequence+1,issued_at=? WHERE id=1 AND retired=0').bind(Date.now()).run();
    await audit(env,'deactivate',{versionCode:2,reason:String(b.reason||'').slice(0,200)});
    return json({ok:true,enabled:false,retired:true},200,NO_STORE);
   }
   return fail('not_found',404);
  }
  if(!allowedPublicOrigin(url,env))return fail('workshop_origin',403);
  if((await stableGate(env))?.enabled!==1)return fail('stage_workshop_disabled',503);
  if(p===currentPrefix+'/catalog'&&req.method==='GET'){
   const now=Date.now(),origin=url.hostname==='tingyu-feedback-api.2473297053.workers.dev'?'https://feedback.20262000.xyz':url.origin;
   await env.DB.prepare('UPDATE workshop_stable_v2_state SET sequence=sequence+1,issued_at=? WHERE id=1 AND issued_at<?').bind(now,now-6*3600_000).run();
   for(let attempt=0;attempt<3;attempt++){
   const legacy=await env.DB.prepare('SELECT * FROM workshop_stable_state WHERE id=1').first(),fresh=await state(env);
   if(legacy?.enabled!==1||!fresh)return fail('stage_workshop_disabled',503);
   const old=(await env.DB.prepare(`SELECT p.*,q.sha256 AS preview_sha,q.base64 FROM workshop_stable_packages p LEFT JOIN workshop_stable_previews q ON p.id=q.id AND p.version_code=q.version_code
      WHERE p.status='live' AND p.version_code=(SELECT MAX(x.version_code) FROM workshop_stable_packages x WHERE x.id=p.id AND x.status='live') ORDER BY p.id`).all()).results||[];
   const fixed=(await env.DB.prepare('SELECT * FROM workshop_stable_v2_packages ORDER BY id').all()).results||[];
   const scenes=(await env.DB.prepare(`SELECT p.* FROM workshop_stable_v2_scenes p WHERE p.status='live' AND p.version_code=(SELECT MAX(x.version_code) FROM workshop_stable_v2_scenes x WHERE x.id=p.id AND x.status IN('live','retired')) ORDER BY p.id`).all()).results||[];
   const retired=(await env.DB.prepare("SELECT id,version_code FROM workshop_stable_v2_scenes WHERE status='retired' ORDER BY id,version_code").all()).results||[];
   const entries=[];
   for(const r of old)entries.push(await entry(origin,r,false));
   if(fresh.enabled===1&&fresh.retired!==1){
    if(fixed.length!==ids.length)return fail('catalogue_integrity',503);
    for(const r of fixed)entries.push(await entry(origin,r,true,currentPrefix));
   }
   for(const r of scenes)if(visible(r.id))entries.push(await entry(origin,r,true,currentPrefix));
   const revoked=[...(fresh.retired===1?ids.map(id=>({id,versionCode:2})):[]),...retired.filter(r=>visible(r.id)).map(r=>({id:r.id,versionCode:r.version_code}))];
   if((await env.DB.prepare('SELECT sequence FROM workshop_stable_state WHERE id=1').first())?.sequence!==legacy.sequence||(await state(env))?.sequence!==fresh.sequence)continue;
   const issuedAt=Math.max(Number(legacy.issued_at),Number(fresh.issued_at)),sequence=(formalFourth?5_000_000_000:compiledCatalogue?3_000_000_000:OFFSET)+Number(legacy.sequence)+Number(fresh.sequence);
   if(!Number.isSafeInteger(sequence)||!Number.isSafeInteger(issuedAt)||entries.length>64||revoked.length>512)return fail('catalogue_integrity',503);
   const payload={schemaVersion:1,sequence,issuedAt,expiresAt:issuedAt+24*3600_000,channel:'stable',entries,revoked};
   if(formalFourth&&new TextEncoder().encode(JSON.stringify(payload)).length>512*1024)return fail('catalogue_size',503);
   const envelope=await signCatalogEnvelope(payload,env.WORKSHOP_STABLE_SIGNING_PKCS8);
   return new TextEncoder().encode(JSON.stringify(envelope)).length<=(formalFourth?768*1024:384*1024)?json(envelope,200,NO_STORE):fail('catalogue_size',503);
   }
   return fail('catalogue_changed',503);
  }
  if(p===currentPrefix+'/pro-ticket'&&req.method==='POST'){
   let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(await readBoundedBytes(req,4096));}catch{return fail('invalid_request');}
   const auth=await authenticateProDevice(req,env,p,raw);
   if(!auth.ok)return fail(auth.error,auth.status);
   const g=await readUnifiedProGrant(env,auth.account,auth.now);
   if(!g.active)return fail('pro_grant_required',403);
   const id=String(auth.body?.id||''),v=Number(auth.body?.versionCode);
   if(!ID.test(id)||!Number.isSafeInteger(v)||v<1)return fail('invalid_stage_request');
   if(!visible(id))return fail("not_available",404);
   const row=await rowFor(env,id,v);
   if(!row)return fail('not_available',404);
   manifestOf(row,true);
   const exp=Math.min(Date.now()+120_000,g.expiresAtMs??Infinity);
   const token=await signed({kind:'workshop-stable-v2-stage-download',namespace:currentPrefix,id,v,sha256:row.sha256,proDevice:auth.device.id,accountId:auth.account.id,exp},env.WORKSHOP_STABLE_TICKET_SECRET);
   return json({token,expiresIn:Math.max(0,Math.floor((exp-Date.now())/1000))},200,NO_STORE);
  }
  if(req.method!=='GET')return fail('method_not_allowed',405);
  const match=/^\/packages\/([^/]+)\/(\d+)$/.exec(p.slice(currentPrefix.length));
  if(match){
   let id;try{id=decodeURIComponent(match[1]);}catch{return fail('not_found',404);}
   const v=Number(match[2]);
   if(!ID.test(id)||!Number.isSafeInteger(v)||v<1)return fail('not_found',404);
   if(!visible(id))return fail("not_available",404);
   const r=await rowFor(env,id,v);
   if(!r)return fail('not_available',404);
   manifestOf(r,true);
   const t=await verified(req.headers.get('Authorization')?.replace(/^Bearer /i,'').trim()||'',env.WORKSHOP_STABLE_TICKET_SECRET);
   if((t?.namespace??P)!==currentPrefix||t?.kind!=='workshop-stable-v2-stage-download'||t.id!==id||t.v!==v||t.sha256!==r.sha256||!await liveGrant(env,t))return fail('pro_grant_required',403);
   const b=await readBytes(env,r.object_key,r.sha256,r.size_bytes);
   if(!b)return fail('artifact_integrity',503);
   if((await stableGate(env))?.enabled!==1)return fail('not_available',404);
   if((await rowFor(env,id,v))?.sha256!==r.sha256)return fail('not_available',404);
   if(!await liveGrant(env,t))return fail('pro_grant_required',403);
   return new Response(b,{headers:{...NO_STORE,'Content-Type':'application/zip','Content-Length':String(r.size_bytes),'X-Artifact-SHA256':r.sha256}});
  }
  return fail('not_found',404);
 }catch(e){return p.startsWith(A+'/scene/')?fail(e?.message==='scene_policy'?'scene_policy':'invalid_scene'):fail('stage_workshop_unavailable',503);}
}
