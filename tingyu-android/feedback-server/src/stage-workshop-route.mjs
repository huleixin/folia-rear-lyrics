// Candidate: test-only, additive route, no production deployment. Standard Worker Web APIs only.
import {validateStage,sha,MAX_ZIP,ID} from './stage-workshop-format.mjs';
const P='/api/stage-workshop/test',A='/api/admin/stage-workshop/test';
const E=new TextEncoder();
const fail=(code,status=400)=>{throw Object.assign(new Error(code),{code,status})};
const b64=u=>{let s='';for(let i=0;i<u.length;i+=4096)s+=String.fromCharCode(...u.subarray(i,i+4096));return btoa(s)};
const decode=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const reply=(body,status=200,headers={})=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers}});
const read=async(req,limit)=>{if(!req.body)fail('empty_body');const reader=req.body.getReader();let n=0,parts=[];try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>limit){await reader.cancel();fail('body_too_large',413)}parts.push(value)}const out=new Uint8Array(n);let at=0;for(const b of parts){out.set(b,at);at+=b.length}return out}finally{reader.releaseLock()}};
function der(raw){if(raw.length!==64)fail('signature_shape',503);const enc=part=>{let i=0;while(i<31&&part[i]===0)i++;const body=part.subarray(i),lead=body[0]&128?1:0,buf=new Uint8Array(2+lead+body.length);buf[0]=2;buf[1]=lead+body.length;buf.set(body,2+lead);return buf};const a=enc(raw.subarray(0,32)),b=enc(raw.subarray(32)),out=new Uint8Array(2+a.length+b.length);out.set([0x30,a.length+b.length]);out.set(a,2);out.set(b,2+a.length);return out}
async function envelope(payload,pkcs8){const data=E.encode(JSON.stringify(payload)),key=await crypto.subtle.importKey('pkcs8',decode(pkcs8),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);return {payload:b64(data),signature:b64(der(new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,data))))}}
const idv=(p)=>{const m=/^([^/]+)\/([1-9][0-9]{0,9})$/.exec(p);if(!m)return null;try{const id=decodeURIComponent(m[1]),v=Number(m[2]);return id.length<=96&&ID.test(id)&&v<=2147483647?{id,v}:null}catch{return null}};
const record=(row)=>({...row,manifest:JSON.parse(row.manifest),preview:JSON.parse(row.preview),review:row.review?JSON.parse(row.review):null});
const r2=env=>env.LOGS_BUCKET;
async function storedBytes(env,row){if(!row.object_key.startsWith('stage-workshop/isolated-test/'))fail('object_scope',500);const obj=await r2(env).get(row.object_key);if(!obj||obj.size!==row.bytes||obj.size>MAX_ZIP)fail('stored_size',503);const b=new Uint8Array(await obj.arrayBuffer());if(await sha(b)!==row.sha256)fail('stored_hash',503);return b}
const get=(env,x)=>env.DB.prepare('SELECT * FROM swqa_versions WHERE id=? AND version_code=?').bind(x.id,x.v).first();
async function readJson(req){if(!req.headers.get('Content-Type')?.startsWith('application/json'))fail('json_only',415);const raw=new TextDecoder('utf-8',{fatal:true}).decode(await read(req,4096));let value;try{value=JSON.parse(raw)}catch{fail('json_invalid')};return {value,raw}}
// deps: direct imports of existing security and proCards functions. Test harness injects ONLY synthetic auth.
// Never route any prod request; production setup gate intentionally can't be turned on by a client header.
export function stageWorkshopQaConfigured(env){return env.STAGE_WORKSHOP_MODE==='isolated-test'&&env.STAGE_WORKSHOP_SCOPE==='qa-only'&&!!(env.STAGE_WORKSHOP_QA_SIGNING_PKCS8&&env.STAGE_WORKSHOP_QA_TICKET_SECRET&&env.STAGE_WORKSHOP_QA_URL&&env.DB&&env.LOGS_BUCKET)}
export async function routeStageWorkshopQa(req,env,deps){
 const u=new URL(req.url),p=u.pathname; if(!(p.startsWith(P+'/')||p===P||p.startsWith(A+'/')||p===A))return null;
 if(!stageWorkshopQaConfigured(env))return reply({error:'stage_workshop_disabled'},503);
 try{
  const publicBase=new URL(env.STAGE_WORKSHOP_QA_URL);if(publicBase.origin!==u.origin||publicBase.pathname!=='/'||publicBase.username||publicBase.password||publicBase.search||publicBase.hash)fail('workshop_origin',403);
  if(!await deps.rate(env,'workshop-qa:'+await deps.ipKey(req,env)+':'+Math.floor(Date.now()/60000),120,120000))fail('rate_limit',429);
  if(p===P+'/catalog'&&req.method==='GET'){
   const now=Date.now(),q=await env.DB.batch([
    env.DB.prepare('UPDATE swqa_catalog SET sequence=sequence+1,issued_at=? WHERE singleton=1 AND issued_at<?').bind(now,now-12*3600000),
    env.DB.prepare('SELECT sequence,issued_at FROM swqa_catalog WHERE singleton=1'),
    env.DB.prepare("SELECT v.* FROM swqa_versions v WHERE v.state='test_live' AND v.version_code=(SELECT MAX(x.version_code) FROM swqa_versions x WHERE x.id=v.id AND x.state IN('test_live','withdrawn','revoked')) ORDER BY v.id LIMIT 100"),
    env.DB.prepare("SELECT id,version_code FROM swqa_versions WHERE state='revoked' ORDER BY id,version_code LIMIT 100")
   ]),state=q[1].results[0];
   const entries=q[2].results.map(row=>({manifest:record(row).manifest,downloadUrl:publicBase.origin+P+'/packages/'+encodeURIComponent(row.id)+'/'+row.version_code,size:row.bytes,sha256:row.sha256}));
   const payload={schemaVersion:1,sequence:state.sequence,issuedAt:state.issued_at,expiresAt:state.issued_at+24*3600000,channel:'test',entries,revoked:q[3].results.map(r=>({id:r.id,versionCode:r.version_code}))};
   const etag='"'+await sha(E.encode(JSON.stringify(payload)))+'"';if(req.headers.get('If-None-Match')===etag)return new Response(null,{status:304,headers:{ETag:etag,'Cache-Control':'private, max-age=0'}});return reply(await envelope(payload,env.STAGE_WORKSHOP_QA_SIGNING_PKCS8),200,{ETag:etag,'Cache-Control':'private,max-age=0,must-revalidate'})
  }
  if(p.startsWith(P+'/packages/')&&req.method==='GET'){
   const x=idv(p.slice((P+'/packages/').length));if(!x)fail('not_found',404);const row=await get(env,x);if(!row||row.state!=='test_live')fail('not_available',404);
   if(record(row).manifest.access==='pro'){
    const ticket=await deps.verified(req.headers.get('Authorization')?.replace(/^Bearer /,'')||'',env.STAGE_WORKSHOP_QA_TICKET_SECRET);
    if(ticket?.kind!=='workshop-qa-stage-download'||ticket.id!==x.id||ticket.v!==x.v||ticket.sha256!==row.sha256)fail('pro_grant_required',403)
   }const b=await storedBytes(env,row);return new Response(b,{headers:{'Content-Type':'application/zip','Content-Length':String(b.length),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Artifact-SHA256':row.sha256}})
  }
  if(p===P+'/pro-ticket'&&req.method==='POST'){
   const {value,raw}=await readJson(req);const x={id:value.id,v:value.versionCode};if(!ID.test(x.id)||!Number.isInteger(x.v)||x.v<1)fail('bad_version');
   // Existing PoP signature protects full parsed body. No user-provided access status accepted.
   const auth=await deps.authenticateProDevice(req,env,p,raw);if(!auth.ok)fail(auth.error,auth.status);
   // Workshop grants require the paid unified Pro bundle, not an independent historical
   // stage grant, trial, or internal tester. The authenticated account owns this snapshot.
   const entitlement=deps.formatProEntitlementSnapshot(auth.account,auth.now);
   const now=auth.now;
   if(!entitlement.accountId||entitlement.accountId!==auth.account.id||
      entitlement.isInternalTester!==false||entitlement.entitlementSource!=='paid_pro'||
      entitlement.hifiSource!=='full_pro'||entitlement.isPro!==true||
      entitlement.hifiProActive!==true||
      !(entitlement.isLifetime===true||entitlement.proExpiresAt>now)||
      !(entitlement.hifiIsLifetime===true||entitlement.hifiExpiresAt>now))fail('pro_grant_required',403);
   const row=await get(env,x);if(!row||row.state!=='test_live'||record(row).manifest.access!=='pro')fail('not_available',404);
   const token=await deps.signed({kind:'workshop-qa-stage-download',id:x.id,v:x.v,sha256:row.sha256,exp:Date.now()+120000},env.STAGE_WORKSHOP_QA_TICKET_SECRET);return reply({token,expiresIn:120})
  }
  if(!p.startsWith(A+'/'))fail('not_found',404);if(req.headers.get('X-Tingyu-Product')!=='android')fail('product_mismatch',403);const role=await deps.identity(req,env);if(role!=='admin')fail('admin_required',401);
  if(!['GET','HEAD'].includes(req.method)&&!req.headers.has('Authorization')&&req.headers.get('Origin')!==u.origin)fail('origin_required',403);
  if(p===A+'/state'&&req.method==='GET'){
   const q=await env.DB.batch([env.DB.prepare('SELECT * FROM swqa_versions ORDER BY created_at DESC LIMIT 100'),env.DB.prepare('SELECT * FROM swqa_audit ORDER BY seq DESC LIMIT 100')]);return reply({environment:'test',records:q[0].results.map(record),audit:q[1].results,officialCount:0})
  }
  if(p===A+'/upload'&&req.method==='POST'){
   if(req.headers.get('Content-Type')!=='application/zip')fail('zip_content_type',415);
   const b=await read(req,MAX_ZIP),v=await validateStage(b),m=v.manifest,objectKey='stage-workshop/isolated-test/'+v.sha256+'.zip',x={id:m.id,v:m.versionCode};
   if(await get(env,x))fail('version_exists',409);if((await env.DB.prepare('SELECT COUNT(*) n FROM swqa_versions').first()).n>=100)fail('version_limit',409);
   await r2(env).put(objectKey,b,{httpMetadata:{contentType:'application/zip'}});
   const stored=await storedBytes(env,{object_key:objectKey,sha256:v.sha256,bytes:v.size});if(await sha(stored)!==v.sha256)fail('storage_hash',503);
   const now=Date.now(),out=await env.DB.prepare("INSERT INTO swqa_versions(id,version_code,manifest,preview,sha256,bytes,object_key,state,created_at,updated_at) SELECT ?,?,?,?,?,?,?,'draft',?,? WHERE (SELECT COUNT(*) FROM swqa_versions)<100 ON CONFLICT(id,version_code) DO NOTHING RETURNING *").bind(m.id,m.versionCode,JSON.stringify(m),JSON.stringify(v.stage),v.sha256,v.size,objectKey,now,now).first();
   if(!out)fail('version_exists_or_limit',409);return reply(record(out),201)
  }
  if(p.startsWith(A+'/action/')&&req.method==='POST'){
   const s=p.slice((A+'/action/').length),last=s.lastIndexOf('/'),x=idv(s.slice(0,last)),action=s.slice(last+1);if(!x)fail('not_found',404);const row=await get(env,x);if(!row)fail('not_found',404);
   const {value}=await readJson(req),now=Date.now();let statement;
   switch(action){
    case 'submit':statement=env.DB.prepare("UPDATE swqa_versions SET state='pending',updated_at=? WHERE id=? AND version_code=? AND state='draft' RETURNING *").bind(now,x.id,x.v);break;
    case 'review':
     if(value.licenseReviewed!==true||value.compatReviewed!==true||value.securityReviewed!==true||typeof value.note!=='string'||!value.note.trim()||value.note.length>300)fail('review_required');await validateStage(await storedBytes(env,row));
     statement=env.DB.prepare("UPDATE swqa_versions SET state='reviewed',review=?,updated_at=? WHERE id=? AND version_code=? AND state='pending' RETURNING *").bind(JSON.stringify({licenseReviewed:true,compatReviewed:true,securityReviewed:true,note:value.note.trim(),at:now}),now,x.id,x.v);break;
    case 'publish':
     if(value.confirm!==true||value.channel!=='test')fail('publish_gate',409);await validateStage(await storedBytes(env,row));
     statement=env.DB.prepare("UPDATE swqa_versions SET state='test_live',updated_at=? WHERE id=? AND version_code=? AND state='reviewed' AND review IS NOT NULL AND NOT EXISTS(SELECT 1 FROM swqa_versions newer WHERE newer.id=? AND newer.version_code>? AND newer.state IN('test_live','withdrawn','revoked')) RETURNING *").bind(now,x.id,x.v,x.id,x.v);break;
    case 'withdraw':if(value.confirm!==true)fail('withdraw_gate',409);statement=env.DB.prepare("UPDATE swqa_versions SET state='withdrawn',updated_at=? WHERE id=? AND version_code=? AND state='test_live' RETURNING *").bind(now,x.id,x.v);break;
    case 'revoke':if(value.confirm!==true||typeof value.reason!=='string'||!value.reason.trim()||value.reason.length>300)fail('revoke_gate',409);statement=env.DB.prepare("UPDATE swqa_versions SET state='revoked',revoke_reason=?,updated_at=? WHERE id=? AND version_code=? AND state IN('test_live','withdrawn') RETURNING *").bind(value.reason.trim(),now,x.id,x.v);break;
    default:fail('action_not_supported')
   }const out=await statement.first();if(!out)fail('state_conflict',409);return reply(record(out))
  }fail('not_found',404)
 }catch(e){return reply({error:e.code||'workshop_request_failed'},e.status||400)}
}



