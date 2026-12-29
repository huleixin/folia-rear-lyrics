import {FOURTH_BATCH_SCHEMAS,FOURTH_BATCH_MIN_HOST,fourthBatchId} from '../../shared/workshopThirdBatch.mjs';
import {validateStage,MAX_ZIP,ID} from '../src/stage-workshop-format.mjs';
import {derToP1363} from './updateProtocol.mjs';
import {hash,equal,json} from './security.mjs';

// Isolated private resource namespace. No production D1/R2 binding or service deployment.
// Only validated private-beta releases with corresponding source may see these data packs; the prior stable-v3
// inventory is verified with its unchanged public key and old package URLs remain intact.
const P='/api/stage-workshop/private_beta/v4',A=P+'/admin';
const SHA=/^[a-f0-9]{64}$/,RID=/^rel-private_beta-[A-Za-z0-9._-]{1,75}$/;
const STABLE_KEY='MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEsikkNvM5qUK8Ef0Ynvme0PE12rd7LKj8FECXkZCa7GFimFb4VDa/C9PtLZIQHkZBzse6Az1mp/LsXA+1Q4JYCQ==';
const MAIN='https://feedback.20262000.xyz',BACKUP='https://tingyu-feedback-api.2473297053.workers.dev';
const STABLE_ORIGINS=[MAIN,BACKUP],AUTH_PATH='/api/pro/status';
const NO_STORE={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const fail=(code,status=400)=>json({error:code},status,NO_STORE);
const E=new TextEncoder(),D=new TextDecoder('utf-8',{fatal:true});
const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const encode=b=>{let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s);};
const rowsFor=(env,r,a)=>env.WORKSHOP_DB.prepare('SELECT * FROM workshop_v4_packages WHERE release_id=? AND apk_sha256=? ORDER BY id').bind(r,a).all().then(x=>x.results||[]);
const stateFor=(env,r,a)=>env.WORKSHOP_DB.prepare('SELECT * FROM workshop_v4_sets WHERE release_id=? AND apk_sha256=?').bind(r,a).first();
const rowFor=(env,r,a,id,v)=>env.WORKSHOP_DB.prepare('SELECT * FROM workshop_v4_packages WHERE release_id=? AND apk_sha256=? AND id=? AND version_code=?').bind(r,a,id,v).first();
const scope=req=>({releaseId:req.headers.get('X-Release-ID'),apkSha256:req.headers.get('X-Apk-SHA256')});
const validScope=c=>c&&RID.test(c.releaseId||'')&&SHA.test(c.apkSha256||'');
const key=(r,a,id,d)=>['v4',r,a,id,'1',d+'.zip'].join('/');
const isFourth=id=>typeof id==='string'&&ID.test(id)&&fourthBatchId(id);
const isV4Manifest=m=>isFourth(m?.id)&&m.versionCode===1&&m.minAppVersionCode===FOURTH_BATCH_MIN_HOST&&m.access==='pro'&&m.schemaVersion===2&&m.hostApi===2&&m.entryType==='declarative-v2';
const timeoutFetch=async(fetcher,url,opts={})=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);try{return await fetcher(url,{...opts,redirect:'manual',signal:controller.signal})}finally{clearTimeout(timer)}};
async function readResponse(response,limit){const reader=response.body?.getReader();if(!reader)throw Error('empty');const parts=[];let n=0;try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>limit){await reader.cancel();throw Error('oversize')}parts.push(value)}const b=new Uint8Array(n);let pos=0;for(const part of parts){b.set(part,pos);pos+=part.length;}return b;}finally{reader.releaseLock()}}
export async function verifiedStableV3(fetcher=fetch,publicKey=STABLE_KEY,now=Date.now()){
 for(const origin of STABLE_ORIGINS){try{
  const response=await timeoutFetch(fetcher,origin+'/api/stage-workshop/stable-v3/catalog',{method:'GET',headers:{'Accept-Encoding':'identity'}});
  if(response.status!==200)continue;
  const wrapper=JSON.parse(D.decode(await readResponse(response,384*1024)));
  if(Object.keys(wrapper).sort().join()!=='payload,signature')continue;
  const raw=decode(wrapper.payload),signature=derToP1363(decode(wrapper.signature));
  const pk=await crypto.subtle.importKey('spki',decode(publicKey),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(raw.length>256*1024||!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pk,signature,raw))continue;
  const c=JSON.parse(D.decode(raw));
  if(c.schemaVersion!==1||c.channel!=='stable'||!Number.isSafeInteger(c.sequence)||c.sequence<3_000_000_000||c.sequence>=4_000_000_000||!Number.isSafeInteger(c.issuedAt)||!Number.isSafeInteger(c.expiresAt)||c.issuedAt>now+300000||c.expiresAt<=now||c.expiresAt-c.issuedAt>86400000||!Array.isArray(c.entries)||c.entries.length>58||!Array.isArray(c.revoked)||c.revoked.length>506)continue;
  const seen=new Set;
  if(c.entries.some(e=>{
   const id=e?.manifest?.id;if(typeof id!=='string'||!ID.test(id)||isFourth(id)||seen.has(id)||!Number.isSafeInteger(e.manifest.versionCode)||!SHA.test(e.sha256)||e.manifest.access!=='pro')return true;
   seen.add(id);const u=new URL(e.downloadUrl);
   return !STABLE_ORIGINS.includes(u.origin)||u.search||u.hash||u.username||u.password||!['/api/stage-workshop/stable/packages/','/api/stage-workshop/stable-v3/packages/'].some(p=>u.pathname===p+encodeURIComponent(id)+'/'+e.manifest.versionCode||u.pathname===p+id+'/'+e.manifest.versionCode);
  }))continue;
  if(c.revoked.some(r=>typeof r?.id!=='string'||!ID.test(r.id)||isFourth(r.id)||!Number.isSafeInteger(r.versionCode)||r.versionCode<1))continue;
  return c;
 }catch{}}
 throw Error('stable_catalog_unavailable');
}
function parseRow(row,scope,origin){
 if(!row||row.release_id!==scope.releaseId||row.apk_sha256!==scope.apkSha256||!isFourth(row.id)||!SHA.test(row.sha256)||row.version_code!==1||row.object_key!==key(scope.releaseId,scope.apkSha256,row.id,row.sha256)||row.size_bytes<1||row.size_bytes>MAX_ZIP)throw Error('package_metadata');
 const manifest=JSON.parse(row.manifest_json);
 if(!isV4Manifest(manifest)||manifest.id!==row.id||!row.base64||!SHA.test(row.preview_sha))throw Error('manifest_integrity');
 return {manifest,downloadUrl:origin+P+'/packages/'+encodeURIComponent(row.id)+'/1',size:row.size_bytes,sha256:row.sha256,preview:{mime:'image/webp',width:320,height:200,sha256:row.preview_sha,base64:row.base64}};
}
async function verifyRow(env,row,scope,deps,full=false){
 const entry=parseRow(row,scope,env.WORKSHOP_ORIGIN),preview=decode(row.base64);
 deps.staticPreview(preview);
 if(encode(preview)!==row.base64||await hash(preview)!==row.preview_sha)throw Error('preview_integrity');
 const o=await env.WORKSHOP_BUCKET.head(row.object_key);
 if(!o||o.size!==row.size_bytes||deps.checksum(o)!==row.sha256)throw Error('package_integrity');
 if(full){const object=await env.WORKSHOP_BUCKET.get(row.object_key);if(!object||object.size!==row.size_bytes||deps.checksum(object)!==row.sha256)throw Error('package_integrity');
  const parsed=await validateStage(new Uint8Array(await object.arrayBuffer()));
  if(parsed.sha256!==row.sha256||JSON.stringify(parsed.manifest)!==row.manifest_json)throw Error('package_integrity');
 }
 return entry;
}
async function authoritativeAuth(fetcher,url,headers,body){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 try{
  const response=await fetcher(url,{method:'POST',headers,body,redirect:'manual',signal:controller.signal});
  if(response.status!==200){await response.body?.cancel().catch(()=>{});return {status:response.status};}
  return {status:200,data:JSON.parse(D.decode(await readResponse(response,16*1024)))};
 }finally{clearTimeout(timer);}
}
// Existing beta and paid-Pro keys are distinct and their install IDs are not
// interchangeable. Demand BOTH proofs over the same logical grant/package/ID
// binding. Official /api/beta/verify returns the authenticated beta device ID;
// its hash must match the signed grant. This rejects a stolen short-lived
// bearer plus another device's proof. It cannot attest physical co-location
// if two legitimate keyholders intentionally cooperate. Neither credential nor
// proof, raw response or bearer is stored/logged; relay only to fixed official HTTPS.
export async function authorizeV4Read(req,raw,scope,id,v,deps){
 let body,beta;try{body=JSON.parse(D.decode(raw));if(typeof body.betaProofBody!=='string'||body.betaProofBody.length>2048)return "scope_proof_required";beta=JSON.parse(body.betaProofBody);}catch{return "scope_proof_required";}
 if(Object.keys(body).sort().join()!=='betaGrantSha256,betaProofBody,id,installId,versionCode'||body.id!==id||body.versionCode!==v||!(/^[a-f0-9-]{36}$/i.test(body.installId||''))||body.betaGrantSha256!==await hash(req.headers.get('Authorization')?.replace(/^Bearer /,'')||''))return "scope_proof_required";
 if(!beta||typeof beta!=='object'||Array.isArray(beta)||Object.keys(beta).sort().join()!=='betaGrantSha256,id,installId,proInstallId,versionCode'||!(/^[a-f0-9-]{36}$/i.test(beta.installId||''))||beta.proInstallId!==body.installId||beta.id!==id||beta.versionCode!==v||beta.betaGrantSha256!==body.betaGrantSha256)return "scope_proof_required";
 const credentials=prefix=>{
  const headers={'Content-Type':'application/json','Accept-Encoding':'identity'};
  for(const suffix of ['Token','Timestamp','Nonce','Signature']){
   const name='X-'+prefix+'-'+suffix,value=req.headers.get(name)||'';
   if(!value||value.length>1024)return null;
   headers[name]=value;
  }
  return headers;
 };
 const bh=credentials('Beta'),ph=credentials('Pro');if(!bh)return "beta_grant_required";if(!ph)return "pro_grant_required";
 const fetcher=deps.fetcher||fetch;
 try{
  const proof=await authoritativeAuth(fetcher,MAIN+'/api/beta/verify',bh,body.betaProofBody);
  if(proof.status!==200)return proof.status>=429?"auth_service_unavailable":"beta_grant_required";
  const verified=proof.data;
  if(verified.ok!==true||verified.authorized!==true||typeof verified.deviceId!=='string'||await hash('workshop-beta-device-v1:'+verified.deviceId)!==scope.deviceHash)return "beta_grant_required";
  if(scope.exp<=Date.now())return "beta_grant_required";
  const auth=await authoritativeAuth(fetcher,MAIN+AUTH_PATH,ph,raw);
  if(auth.status!==200)return auth.status>=429?"auth_service_unavailable":"pro_grant_required";
  const result=auth.data,grant=result.entitlement?.unifiedProGrant;
  return result.ok===true&&grant?.source==='paid_full_pro'&&grant.active===true&&
   ((grant.lifetime===true&&grant.expiresAtMs===null)||(grant.lifetime===false&&Number.isSafeInteger(grant.expiresAtMs)&&grant.expiresAtMs>Date.now()))?null:"pro_grant_required";
 }catch{return "auth_service_unavailable";}
}
// The old catalogue_state is a legacy release singleton and must never be
// switched for v4. Both scopes can continue to work independently. The signed
// beta policy selects the exact published release/APK and requires corresponding
// source. Resource bytes may be shared from an independently approved immutable set.
async function hasExactSource(env,c){
 const row=await env.WORKSHOP_DB.prepare('SELECT * FROM source_objects WHERE release_id=? AND apk_sha256=?').bind(c.releaseId,c.apkSha256).first();
 if(!row||!SHA.test(row.source_sha256)||row.size_bytes<22||row.size_bytes>80*1024*1024||row.object_key!==['sources',c.releaseId,c.apkSha256,row.source_sha256+'.zip'].join('/'))return false;
 const o=await env.WORKSHOP_BUCKET.head(row.object_key),checksum=o?.checksums?.sha256;
 return !!checksum&&o.size===row.size_bytes&&Array.from(new Uint8Array(checksum),x=>x.toString(16).padStart(2,'0')).join('')===row.source_sha256;
}
// Host 618/619 keep their existing exact release-scoped sets. From 620 on,
// every genuine signed/published beta release of this compatible host protocol
// can use the one approved immutable resource set, but only after its *own*
// exact APK corresponding source is persisted. This descriptor is changed only
// for an independently reviewed resource release, not for every app build.
export const SHARED_V4_RESOURCES=Object.freeze({minHost:620,releaseId:"rel-private_beta-2.0.60-619",apkSha256:"65c9feb7ceb59db715472b98da1986ef2cb20d871cf68d71e00381024e81ba84",sequenceOffset:1});
export const isV4HostVersion=v=>Number.isSafeInteger(v)&&v>=618;
const V4_RELEASES=Object.freeze({618:"rel-private_beta-2.0.59-618",619:"rel-private_beta-2.0.60-619"});
export function v4ResourceScope(c){
 if(!validScope(c)||!isV4HostVersion(c.versionCode))return null;
 if(c.versionCode<SHARED_V4_RESOURCES.minHost)return c.releaseId===V4_RELEASES[c.versionCode]?c:null;
 // Requests carry grants from authorize(), which validates the genuine update
 // signature, release-bound official ticket HEAD, cert and expiry. Do not infer
 // proof from a host code. This shape check is only an additional scope guard.
 if(!/^rel-private_beta-\d+(?:\.\d+){1,3}-\d+$/.test(c.releaseId)||!c.releaseId.endsWith('-'+c.versionCode))return null;
 return SHARED_V4_RESOURCES;
}
export async function activeV4Release(env,c){
 const resource=v4ResourceScope(c);if(!resource||!await hasExactSource(env,c))return false;
 const state=await stateFor(env,resource.releaseId,resource.apkSha256);
 return !!state&&(state.status==='live'||state.status==='retired')&&(resource===c||await hasExactSource(env,resource));
}
async function admin(req,env,path,deps){
 if(!await equal(req.headers.get('Authorization')?.replace(/^Bearer /,'')||'',env.WORKSHOP_ADMIN_SECRET))return fail('forbidden',403);
 if(path===A+'/state'&&req.method==='GET'){const c=scope(req);if(!validScope(c))return fail('release_scope');return json({state:await stateFor(env,c.releaseId,c.apkSha256),rows:(await rowsFor(env,c.releaseId,c.apkSha256)).map(({base64,manifest_json,...r})=>r)},200,NO_STORE);}
 const c=scope(req);if(!validScope(c))return fail('release_scope');
 const {releaseId:r,apkSha256:a}=c;
 if(path===A+'/package'&&req.method==='PUT'){
  const raw=await deps.bounded(req,MAX_ZIP),parsed=await validateStage(raw),m=parsed.manifest;
  if(!isV4Manifest(m))return fail('not_approved_stage');
  if(await stateFor(env,r,a))return fail('bundle_immutable',409);
  const old=await rowFor(env,r,a,m.id,1);if(old)return old.sha256===parsed.sha256?json({ok:true,sha256:old.sha256},200,NO_STORE):fail('immutable',409);
  const k=key(r,a,m.id,parsed.sha256);
  await env.WORKSHOP_BUCKET.put(k,raw,{sha256:parsed.sha256,httpMetadata:{contentType:'application/zip'}});
  const o=await env.WORKSHOP_BUCKET.head(k);
  if(!o||o.size!==parsed.size||deps.checksum(o)!==parsed.sha256)return fail('package_integrity',409);
  // The release lock is part of the mutation, not just the preflight.
  const result=await env.WORKSHOP_DB.prepare('INSERT OR IGNORE INTO workshop_v4_packages(release_id,apk_sha256,id,version_code,manifest_json,sha256,size_bytes,object_key) SELECT ?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM workshop_v4_sets WHERE release_id=? AND apk_sha256=?)').bind(r,a,m.id,1,JSON.stringify(m),parsed.sha256,parsed.size,k,r,a).run();
  if(result.meta?.changes!==1)return fail('bundle_conflict',409);
  return json({ok:true,id:m.id,sha256:parsed.sha256,size:parsed.size},201,NO_STORE);
 }
 if(path===A+'/preview'&&req.method==='PUT'){
  const id=req.headers.get('X-Stage-ID');if(!isFourth(id)||req.headers.get('Content-Type')!=='image/webp')return fail('invalid_preview');
  const raw=await deps.bounded(req,24*1024);deps.staticPreview(raw);const digest=await hash(raw),old=await rowFor(env,r,a,id,1);
  if(!old)return fail('package_missing',404);if(old.preview_sha)return old.preview_sha===digest?json({ok:true,sha256:digest},200,NO_STORE):fail('immutable',409);
  const result=await env.WORKSHOP_DB.prepare('UPDATE workshop_v4_packages SET preview_sha=?,base64=? WHERE release_id=? AND apk_sha256=? AND id=? AND version_code=1 AND preview_sha IS NULL AND NOT EXISTS(SELECT 1 FROM workshop_v4_sets WHERE release_id=? AND apk_sha256=?)').bind(digest,encode(raw),r,a,id,r,a).run();
  if(result.meta?.changes!==1)return fail('bundle_conflict',409);
  return json({ok:true,sha256:digest},200,NO_STORE);
 }
 if(path===A+'/activate'&&req.method==='POST'){
  const body=JSON.parse(D.decode(await deps.bounded(req,4096))),ids=Object.keys(FOURTH_BATCH_SCHEMAS);
  if(body.confirm!==true||body.licenseReviewed!==true||body.compatibilityReviewed!==true||body.securityReviewed!==true||!Array.isArray(body.entries)||body.entries.length!==6||ids.length!==6)return fail('review_required');
  if(await stateFor(env,r,a))return fail('bundle_immutable',409);
  if(!await hasExactSource(env,c))return fail('source_missing',409);
  const rows=await rowsFor(env,r,a),seen=new Set;
  if(rows.length!==6||body.entries.some(e=>!ids.includes(e?.id)||seen.has(e.id)||(seen.add(e.id),false)||!SHA.test(e.sha256)||!SHA.test(e.previewSha256)||!rows.some(row=>row.id===e.id&&row.sha256===e.sha256&&row.preview_sha===e.previewSha256)))return fail('bundle_integrity',409);
  for(const row of rows)await verifyRow(env,row,c,deps,true);
  const guard=rows.map(()=> 'EXISTS(SELECT 1 FROM workshop_v4_packages WHERE release_id=? AND apk_sha256=? AND id=? AND version_code=1 AND sha256=? AND preview_sha=?)').join(' AND ');
  const args=rows.flatMap(row=>[r,a,row.id,row.sha256,row.preview_sha]),now=Date.now();
  // Historical sets retain their original sequence; future hosts share the
  // same independently approved immutable 619 resource set, no per-APK sets.
  const initialSequence=r===V4_RELEASES[619]?2:1;
  const result=await env.WORKSHOP_DB.prepare('INSERT OR IGNORE INTO workshop_v4_sets(release_id,apk_sha256,sequence,issued_at,status) SELECT ?,?,?,?,\'live\' WHERE '+guard).bind(r,a,initialSequence,now,...args).run();
  if(result.meta?.changes!==1)return fail('bundle_conflict',409);
  return json({ok:true,count:rows.length},200,NO_STORE);
 }
 if(path===A+'/retire'&&req.method==='POST'){
  const body=JSON.parse(D.decode(await deps.bounded(req,1024)));if(body.confirm!==true)return fail('confirmation_required');
  const result=await env.WORKSHOP_DB.prepare("UPDATE workshop_v4_sets SET sequence=sequence+1,issued_at=?,status='retired' WHERE release_id=? AND apk_sha256=? AND status='live'").bind(Date.now(),r,a).run();
  return result.meta?.changes===1?json({ok:true,status:'retired'},200,NO_STORE):fail('bundle_conflict',409);
 }
 return fail('not_found',404);
}
export async function routeWorkshopV4(req,env,path,deps){
 if(!path.startsWith(P+'/'))return null;
 try{
  if(path.startsWith(A+'/'))return await admin(req,env,path,deps);
  const c=await deps.grant(req,env);if(!await activeV4Release(env,c))return fail('beta_access_required',403);
  const resource=v4ResourceScope(c),{releaseId:r,apkSha256:a}=resource;
  if(path===P+'/catalog'&&req.method==='GET'){
   const now=Date.now();
   const stable=await verifiedStableV3(deps.fetcher||fetch,deps.stableKey||STABLE_KEY,now);
   for(let i=0;i<3;i++){
    const state=await stateFor(env,r,a);if(!state)return fail('v4_not_active',403);
    const rows=await rowsFor(env,r,a),retired=state.status==='retired',entries=[...stable.entries],revoked=[...stable.revoked];
    if(rows.length!==6)return fail('bundle_integrity',503);
    if(retired)for(const row of rows)revoked.push({id:row.id,versionCode:row.version_code});
    else for(const row of rows)entries.push(await verifyRow(env,row,resource,deps));
    if((await stateFor(env,r,a))?.sequence!==state.sequence||!await activeV4Release(env,c))continue;
    // Preserve stable revision ordering and do not extend its signed validity.
    const sequence=1_000_000_000+stable.sequence+state.sequence+(resource===SHARED_V4_RESOURCES?resource.sequenceOffset:0),issuedAt=Math.max(stable.issuedAt,state.issued_at),expiresAt=Math.min(stable.expiresAt,issuedAt+86400000);
    if(!Number.isSafeInteger(sequence)||issuedAt>=expiresAt||entries.length>64||revoked.length>512)return fail('catalogue_integrity',503);
    const payload={schemaVersion:1,channel:'private_beta',sequence,issuedAt,expiresAt,entries,revoked};
    if(E.encode(JSON.stringify(payload)).length>512*1024)return fail('catalogue_size',503);
    const envelope=await deps.envelope(payload,env);
    if(E.encode(JSON.stringify(envelope)).length>768*1024)return fail('catalogue_size',503);
    return json(envelope,200,NO_STORE);
   }
   return fail('catalogue_changed',503);
  }
  const match=/^\/packages\/([^/]+)\/1$/.exec(path.slice(P.length));
  if(match&&req.method==='POST'){
   const id=decodeURIComponent(match[1]);if(!isFourth(id))return fail('not_found',404);
   const state=await stateFor(env,r,a);if(state?.status!=='live')return fail('not_available',404);
   const row=await rowFor(env,r,a,id,1);if(!row)return fail('not_available',404);
   if(req.headers.get('Content-Type')?.split(';')[0]!=='application/json')return fail('json_required',415);
   const raw=await deps.bounded(req,4096);
   const accessError=await authorizeV4Read(req,raw,c,id,1,deps);if(accessError)return fail(accessError,accessError==='auth_service_unavailable'?503:403);
   await verifyRow(env,row,resource,deps,false);
   const object=await env.WORKSHOP_BUCKET.get(row.object_key);
   if(!object||object.size!==row.size_bytes||deps.checksum(object)!==row.sha256)return fail('package_integrity',503);
   if(c.exp<=Date.now()||!await activeV4Release(env,c)||(await stateFor(env,r,a))?.status!=='live')return fail('not_available',404);
   return new Response(object.body,{headers:{...NO_STORE,'Content-Type':'application/zip','Content-Length':String(row.size_bytes),'X-Artifact-SHA256':row.sha256}});
  }
  return fail('not_found',404);
 }catch{return fail('v4_unavailable',503);}
}
