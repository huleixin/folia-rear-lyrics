import {routeWorkshopV4,activeV4Release,isV4HostVersion,v4ResourceScope} from './preview-v4.mjs';
import {verifyUpdateManifest,p1363ToDer} from './updateProtocol.mjs';

import {hash,signed,verified,equal,json} from './security.mjs';

import {validateStage,MAX_ZIP} from './stage-workshop-format.mjs';

const PREFIX='/api/stage-workshop/private_beta', MAX_SOURCE=80*1024*1024, GRANT_MS=60000, RECEIPT_MS=3*365*86400_000-5*60_000;

const PUB={"tingyu-policy-2026-k1":"MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEbVJK6ih4OY2wmjWjgUgPl+8yKOKEbYKDz5xAAMj5+zXIuarUBqLUdPNU1Wmo06AuSssy4cD/ksB/Zhr9nro4dw==","tingyu-policy-2026-k2-backup":"MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAENCxOfBCUyskXdIV113Y4oCYOKn3fDE4M/+h2CsIygob0nL7oETur+iJpqopBZuz3qXwwmelHczXIDX5noXW0hw=="};

const EXPECTED_CERT='a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d';

const HOSTS=['feedback.20262000.xyz','tingyu-feedback-api.2473297053.workers.dev'];

const IDS=['ext:cloudy.huanjing','ext:zilux.pixel-journey','ext:folium.moonfall','ext:wjk.sweet-lyrics'];

const SHA=/^[0-9a-f]{64}$/, RID=/^[A-Za-z0-9._-]{1,96}$/;

const noStore={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};

const fail=(error,status=400)=>json({error},status,noStore), auth=req=>req.headers.get('Authorization')?.replace(/^Bearer /,'')||'';

const safe=(id)=>typeof id==='string'&&RID.test(id)&&id!=='.'&&id!=='..';

const checksum=o=>o?.checksums?.sha256?Array.from(new Uint8Array(o.checksums.sha256)).map(x=>x.toString(16).padStart(2,'0')).join(''):'';

const stageKey=(id,v,sha)=>`stages/${id}/${v}/${sha}.zip`;

const sourceKey=(id,apk,sha)=>`sources/${id}/${apk}/${sha}.zip`;

const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b)));

function boundEnv(env){return env.WORKSHOP_DB&&env.WORKSHOP_BUCKET&&env.WORKSHOP_ADMIN_SECRET?.length>=32&&env.WORKSHOP_GRANT_SECRET?.length>=32&&env.WORKSHOP_SIGNING_PKCS8&&env.WORKSHOP_ORIGIN?.startsWith('https://')&&!env.DB&&!env.LOGS_BUCKET&&!env.FEEDBACK_ADMIN_TOKEN&&!env.DRIVE_CONSOLE}

async function bounded(req,max){const reader=req.body?.getReader();if(!reader)throw Error('empty');let total=0;const chunks=[];try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw Error('too_large')}chunks.push(value)}const b=new Uint8Array(total);let off=0;for(const c of chunks){b.set(c,off);off+=c.length}return b}finally{reader.releaseLock()}}

function tickets(m,now){const found=[];

 for(const node of m.downloadUrls||[])try{const u=new URL(node.url);if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!HOSTS.includes(u.hostname)||u.pathname!=='/api/beta/download'||[...u.searchParams.keys()].length!==1)continue;

 const t=u.searchParams.get('token');if(!t||t.length>2048)continue;const parts=t.split('.');if(parts.length!==2||!SHA.test(parts[1]))continue;const c=JSON.parse(atob(parts[0]));

 if(c.kind!=='beta_dl'||typeof c.deviceId!=='string'||!c.deviceId||c.releaseId!==m.releaseId||c.sha256!==m.sha256||!Number.isSafeInteger(c.exp)||c.exp<=now||c.exp>now+16*60000)continue;if(!found.some(x=>x.u.hostname===u.hostname))found.push({u,c});}catch{}

 return found.slice(0,2);

}

export async function verifyBetaProof(manifest, now=Date.now(), deps={verifyUpdateManifest,fetch:(u,o)=>fetch(u,o),keys:PUB,expectedCert:EXPECTED_CERT}){

 const report=deps.report||(()=>{});

 try{if(!manifest||manifest.channel!=='private_beta'||!manifest.updateEnabled||manifest.policyAction==='pause'||manifest.policyExpiresAtEpochMs<=now||!safe(manifest.releaseId)||!SHA.test(manifest.sha256)||manifest.appId!=='io.github.huleixin.tingyu'||manifest.apkCertSha256!==(deps.expectedCert||EXPECTED_CERT)){report('manifest_scope');return null}

 const signature=await deps.verifyUpdateManifest(manifest,deps.keys);if(!signature.ok){report('manifest_signature');return null}

 const candidates=tickets(manifest,now);if(!candidates.length){report('ticket_unavailable');return null}

 for(const p of candidates){try{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);let r;try{r=await deps.fetch(p.u.toString(),{method:'HEAD',headers:{Range:'bytes=0-0','Cache-Control':'no-store'},redirect:'manual',signal:controller.signal})}finally{clearTimeout(timer)}

 if(r.status!==206){report('official_head_http_'+r.status);continue}

 if(r.headers.get('content-range')!==`bytes 0-0/${manifest.apkSizeBytes}`||r.headers.get('content-length')!=='1'||r.headers.get('content-type')!=='application/vnd.android.package-archive'){report('official_head_metadata');continue}

 return {releaseId:manifest.releaseId,apkSha256:manifest.sha256,versionCode:manifest.latestVersionCode,expiry:Math.min(p.c.exp,now+GRANT_MS),deviceHash:await hash('workshop-beta-device-v1:'+p.c.deviceId)};

 }catch(err){report('official_head_transport_'+(err?.name==='AbortError'?'timeout':/illegal invocation/i.test(String(err?.message||''))?'illegal_invocation':/1042|loop/i.test(String(err?.message||''))?'routing_loop':'error'))}}

 return null;}catch{report('proof_error');return null}

}

async function authorize(req,env){if(!req.headers.get('content-type')?.startsWith('application/json'))return fail('json_required',415);let m;try{m=JSON.parse(new TextDecoder().decode(await bounded(req,96*1024))).manifest}catch{return fail('invalid_manifest')};let stage='proof_unavailable';const p=await verifyBetaProof(m,Date.now(),{verifyUpdateManifest,fetch:(u,o)=>fetch(u,o),keys:PUB,expectedCert:EXPECTED_CERT,report:s=>{stage=s}});if(!p)return json({error:'beta_proof_unavailable',stage},403,noStore);const token=await signed({kind:'workshop_beta_grant_v1',releaseId:p.releaseId,apkSha256:p.apkSha256,versionCode:p.versionCode,deviceHash:p.deviceHash,exp:p.expiry},env.WORKSHOP_GRANT_SECRET);return json({token,expiresAt:p.expiry},200,noStore)}

async function grant(req,env){const c=await verified(auth(req),env.WORKSHOP_GRANT_SECRET);return c?.kind==='workshop_beta_grant_v1'&&safe(c.releaseId)&&SHA.test(c.apkSha256)&&SHA.test(c.deviceHash)?c:null}

async function envelope(payload,env){const bytes=new TextEncoder().encode(JSON.stringify(payload)),key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(env.WORKSHOP_SIGNING_PKCS8),x=>x.charCodeAt(0)),{name:'ECDSA',namedCurve:'P-256'},false,['sign']);const sig=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,bytes));let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));return {payload:btoa(raw),signature:b64(p1363ToDer(sig))}}

export function staticPreview(b){

 if(!(b instanceof Uint8Array)||b.length<20||b.length>24*1024)throw Error('preview_size');const d=new DataView(b.buffer,b.byteOffset,b.byteLength),u=i=>d.getUint32(i,true),tag=i=>String.fromCharCode(...b.subarray(i,i+4)),u24=i=>b[i]|b[i+1]<<8|b[i+2]<<16;

 if(tag(0)!=='RIFF'||tag(8)!=='WEBP'||u(4)!==b.length-8)throw Error('preview_riff');let pos=12,extended=false,alpha=false,image=false;

 while(pos<b.length){if(pos+8>b.length)throw Error('preview_chunk');const k=tag(pos),n=u(pos+4),x=pos+8,end=x+n;if(n<1||end>b.length||end+(n&1)>b.length||(n&1&&b[end]!==0))throw Error('preview_chunk');

 if(k==='VP8X'){if(pos!==12||extended||image||n!==10||(b[x]&~0x10)||b[x+1]||b[x+2]||b[x+3]||u24(x+4)!==319||u24(x+7)!==199)throw Error('preview_extended');extended=true}

 else if(k==='ALPH'){if(!extended||!(b[20]&0x10)||alpha||image)throw Error('preview_alpha');alpha=true}

 else if(k==='VP8 '){if(image||n<10||(b[x]&1)||b[x+3]!==0x9d||b[x+4]!==1||b[x+5]!==0x2a||(d.getUint16(x+6,true)&0x3fff)!==320||(d.getUint16(x+8,true)&0x3fff)!==200)throw Error('preview_dimensions');image=true}

 else if(k==='VP8L'){if(image||alpha||n<5||b[x]!==0x2f)throw Error('preview_lossless');const bits=u(x+1);if((bits&0x3fff)!==319||((bits>>>14)&0x3fff)!==199||(bits>>>29)!==0)throw Error('preview_dimensions');image=true}

 else throw Error('preview_type');pos=end+(n&1)}if(!image||pos!==b.length)throw Error('preview_image');return true;

}

async function uploadPreview(req,env){if(!await equal(auth(req),env.WORKSHOP_ADMIN_SECRET))return fail('forbidden',403);try{const id=req.headers.get('X-Stage-ID'),v=Number(req.headers.get('X-Stage-Version'));if(!IDS.includes(id)||!Number.isSafeInteger(v)||v<1||req.headers.get('Content-Type')!=='image/webp')return fail('invalid_preview');const st=await env.WORKSHOP_DB.prepare('SELECT id FROM stage_packages WHERE id=? AND version_code=?').bind(id,v).first();if(!st)return fail('package_missing',404);const bytes=await bounded(req,24*1024);staticPreview(bytes);const sha=await hash(bytes),encoded=b64(bytes),old=await env.WORKSHOP_DB.prepare('SELECT sha256 FROM stage_previews WHERE id=? AND version_code=?').bind(id,v).first();if(old&&old.sha256!==sha)return fail('preview_immutable',409);await env.WORKSHOP_DB.prepare('INSERT OR IGNORE INTO stage_previews VALUES(?,?,?,?)').bind(id,v,sha,encoded).run();return json({ok:true,id,sha256:sha,size:bytes.length},200,noStore)}catch{return fail('invalid_preview')}}

async function activation(req,env){if(!await equal(auth(req),env.WORKSHOP_ADMIN_SECRET))return fail('forbidden',403);try{if(await env.WORKSHOP_DB.prepare('SELECT id FROM preview_permit WHERE id=1').first())return fail('preview_permit_present',409);const body=JSON.parse(new TextDecoder().decode(await bounded(req,2048)));if(body.confirm!==true||!safe(body.releaseId)||!SHA.test(body.apkSha256))return fail('confirmation_required');const s=await env.WORKSHOP_DB.prepare('SELECT * FROM source_objects WHERE release_id=? AND apk_sha256=?').bind(body.releaseId,body.apkSha256).first();if(!s)return fail('source_missing',409);const o=await env.WORKSHOP_BUCKET.head(s.object_key);if(!o||checksum(o)!==s.source_sha256||o.size!==s.size_bytes)return fail('source_integrity',409);const rows=(await env.WORKSHOP_DB.prepare('SELECT p.id,p.version_code,p.sha256,p.object_key,p.size_bytes,q.sha256 AS preview_sha,q.base64 FROM stage_packages p JOIN stage_previews q ON p.id=q.id AND p.version_code=q.version_code WHERE p.version_code=(SELECT MAX(x.version_code) FROM stage_packages x WHERE x.id=p.id)').all()).results;

 if(rows.length!==4||new Set(rows.map(r=>r.id)).size!==4||rows.some(r=>!IDS.includes(r.id)))return fail('stage_set_incomplete',409);for(const r of rows){const data=Uint8Array.from(atob(r.base64),x=>x.charCodeAt(0));staticPreview(data);if(await hash(data)!==r.preview_sha||b64(data)!==r.base64)return fail('preview_integrity',409);const o=await env.WORKSHOP_BUCKET.head(r.object_key);if(!o||checksum(o)!==r.sha256||o.size!==r.size_bytes)return fail('package_integrity',409)}await env.WORKSHOP_DB.prepare('UPDATE catalogue_state SET enabled=1,release_id=?,apk_sha256=?,sequence=sequence+1,issued_at=? WHERE id=1').bind(body.releaseId,body.apkSha256,Date.now()).run();return json({ok:true,stageCount:4},200,noStore)}catch{return fail('activation_failed',409)}}

async function previewFor(env,c,state){

 if(state.enabled!==0||!SHA.test(env.WORKSHOP_PREVIEW_TEST_DEVICE_HASH||'')||c.deviceHash!==env.WORKSHOP_PREVIEW_TEST_DEVICE_HASH||c.versionCode!==584)return false;

 const p=await env.WORKSHOP_DB.prepare('SELECT * FROM preview_permit WHERE id=1').first();if(!p||p.expires_at<=Date.now()||p.device_hash!==c.deviceHash||p.prior_release_id!==c.releaseId||p.prior_apk_sha256!==c.apkSha256)return false;

 const s=await env.WORKSHOP_DB.prepare('SELECT * FROM source_objects WHERE release_id=? AND apk_sha256=?').bind(p.target_release_id,p.target_apk_sha256).first();return !!s&&s.object_key===sourceKey(p.target_release_id,p.target_apk_sha256,s.source_sha256);

}

async function previewPermit(req,env){

 if(!await equal(auth(req),env.WORKSHOP_ADMIN_SECRET)||!SHA.test(env.WORKSHOP_PREVIEW_TEST_DEVICE_HASH||''))return fail('forbidden',403);

 try{const b=JSON.parse(new TextDecoder().decode(await bounded(req,2048)));if(b.confirm!==true||!safe(b.priorReleaseId)||!SHA.test(b.priorApkSha256)||!safe(b.targetReleaseId)||!SHA.test(b.targetApkSha256)||b.targetReleaseId===b.priorReleaseId||b.targetApkSha256===b.priorApkSha256||!Number.isInteger(b.minutes)||b.minutes<1||b.minutes>15)return fail('invalid_preview_permit');

 const state=await env.WORKSHOP_DB.prepare('SELECT * FROM catalogue_state WHERE id=1').first();if(!state||state.enabled!==0)return fail('catalogue_not_disabled',409);

 const src=await env.WORKSHOP_DB.prepare('SELECT * FROM source_objects WHERE release_id=? AND apk_sha256=?').bind(b.targetReleaseId,b.targetApkSha256).first();if(!src||src.object_key!==sourceKey(b.targetReleaseId,b.targetApkSha256,src.source_sha256))return fail('target_source_missing',409);const obj=await env.WORKSHOP_BUCKET.head(src.object_key);if(!obj||checksum(obj)!==src.source_sha256||obj.size!==src.size_bytes)return fail('target_source_integrity',409);

 const rows=(await env.WORKSHOP_DB.prepare('SELECT p.id,p.sha256,p.object_key,p.size_bytes,q.sha256 AS preview_sha,q.base64 FROM stage_packages p JOIN stage_previews q ON p.id=q.id AND p.version_code=q.version_code WHERE p.version_code=(SELECT MAX(x.version_code) FROM stage_packages x WHERE x.id=p.id)').all()).results;if(rows.length!==4||new Set(rows.map(x=>x.id)).size!==4||rows.some(r=>!IDS.includes(r.id)))return fail('stage_set_incomplete',409);

 for(const r of rows){const bytes=Uint8Array.from(atob(r.base64),x=>x.charCodeAt(0));staticPreview(bytes);if(await hash(bytes)!==r.preview_sha||b64(bytes)!==r.base64)return fail('preview_integrity',409);const o=await env.WORKSHOP_BUCKET.head(r.object_key);if(!o||checksum(o)!==r.sha256||o.size!==r.size_bytes)return fail('package_integrity',409)}

 const now=Date.now(),expiresAt=now+b.minutes*60000;const old=await env.WORKSHOP_DB.prepare('SELECT expires_at FROM preview_permit WHERE id=1').first();if(old)return fail('preview_permit_already_exists',409);

 await env.WORKSHOP_DB.batch([env.WORKSHOP_DB.prepare('INSERT INTO preview_permit VALUES(1,?,?,?,?,?,?)').bind(env.WORKSHOP_PREVIEW_TEST_DEVICE_HASH,b.priorReleaseId,b.priorApkSha256,b.targetReleaseId,b.targetApkSha256,expiresAt),env.WORKSHOP_DB.prepare('UPDATE catalogue_state SET sequence=sequence+1,issued_at=? WHERE id=1 AND enabled=0').bind(now)]);return json({ok:true,expiresAt,stageCount:4},200,noStore)

 }catch{return fail('preview_permit_failed',409)}

}

async function previewRevoke(req,env){if(!await equal(auth(req),env.WORKSHOP_ADMIN_SECRET))return fail('forbidden',403);try{const b=JSON.parse(new TextDecoder().decode(await bounded(req,1024)));if(b.confirm!==true)return fail('confirmation_required');await env.WORKSHOP_DB.batch([env.WORKSHOP_DB.prepare('DELETE FROM preview_permit WHERE id=1'),env.WORKSHOP_DB.prepare('UPDATE catalogue_state SET sequence=sequence+1,issued_at=? WHERE id=1').bind(Date.now())]);return json({ok:true},200,noStore)}catch{return fail('preview_revoke_failed',409)}}

async function activeFor(env,c){const st=await env.WORKSHOP_DB.prepare('SELECT * FROM catalogue_state WHERE id=1').first();return !!st&&((st.enabled===1&&st.release_id===c.releaseId&&st.apk_sha256===c.apkSha256)||await previewFor(env,c,st))}

async function catalogue(env,c){const now=Date.now();await env.WORKSHOP_DB.prepare('UPDATE catalogue_state SET sequence=sequence+1,issued_at=? WHERE id=1 AND issued_at<?').bind(now,now-12*3600000).run();const state=await env.WORKSHOP_DB.prepare('SELECT * FROM catalogue_state WHERE id=1').first();if(!state)return fail('catalogue_unavailable',503);if(state.enabled===1&&(state.release_id!==c.releaseId||state.apk_sha256!==c.apkSha256))return fail('release_scope_mismatch',403);const rows=(state.enabled===1||await previewFor(env,c,state))?(await env.WORKSHOP_DB.prepare('SELECT p.*,q.sha256 AS preview_sha,q.base64 FROM stage_packages p JOIN stage_previews q ON p.id=q.id AND p.version_code=q.version_code WHERE p.version_code=(SELECT MAX(x.version_code) FROM stage_packages x WHERE x.id=p.id) ORDER BY p.id').all()).results:[];const entries=[];

 for(const r of rows){if(!IDS.includes(r.id)||!SHA.test(r.sha256)||r.object_key!==stageKey(r.id,r.version_code,r.sha256))return fail('catalogue_integrity',503);const manifest=JSON.parse(r.manifest_json);if(manifest.access!=='free'||manifest.id!==r.id||manifest.versionCode!==r.version_code)return fail('catalogue_integrity',503);const pb=Uint8Array.from(atob(r.base64),x=>x.charCodeAt(0));staticPreview(pb);if(b64(pb)!==r.base64||await hash(pb)!==r.preview_sha)return fail('preview_integrity',503);entries.push({manifest,downloadUrl:env.WORKSHOP_ORIGIN+PREFIX+'/packages/'+encodeURIComponent(r.id)+'/'+r.version_code,size:r.size_bytes,sha256:r.sha256,preview:{mime:'image/webp',width:320,height:200,sha256:r.preview_sha,base64:r.base64}})}

 const result=await envelope({schemaVersion:1,sequence:state.sequence,issuedAt:state.issued_at,expiresAt:state.issued_at+24*3600000,channel:'private_beta',entries,revoked:[]},env);if(JSON.stringify(result).length>384*1024)return fail('catalogue_size',503);return json(result,200,noStore)}

async function packageDownload(env,id,v){if(!IDS.includes(id)||!Number.isSafeInteger(v)||v<1)return fail('not_found',404);const r=await env.WORKSHOP_DB.prepare('SELECT * FROM stage_packages WHERE id=? AND version_code=?').bind(id,v).first();if(!r||r.object_key!==stageKey(id,v,r.sha256))return fail('not_found',404);const o=await env.WORKSHOP_BUCKET.get(r.object_key);if(!o||o.size!==r.size_bytes||checksum(o)!==r.sha256)return fail('artifact_integrity',503);return new Response(o.body,{headers:{...noStore,'Content-Type':'application/zip','Content-Length':String(r.size_bytes),'X-Artifact-SHA256':r.sha256}})}

async function uploadPackage(req,env){if(!await equal(auth(req),env.WORKSHOP_ADMIN_SECRET))return fail('forbidden',403);try{const raw=await bounded(req,MAX_ZIP),p=await validateStage(raw),m=p.manifest;if(!IDS.includes(m.id)||m.access!=='free'||m.schemaVersion!==2||m.minAppVersionCode<Number(env.WORKSHOP_MIN_HOST_CODE||585))return fail('not_approved_stage');const old=await env.WORKSHOP_DB.prepare('SELECT * FROM stage_packages WHERE id=? AND version_code=?').bind(m.id,m.versionCode).first();if(old)return old.sha256===p.sha256?json({ok:true,sha256:p.sha256},200,noStore):fail('immutable',409);const k=stageKey(m.id,m.versionCode,p.sha256);await env.WORKSHOP_BUCKET.put(k,raw,{sha256:p.sha256,httpMetadata:{contentType:'application/zip'}});await env.WORKSHOP_DB.batch([env.WORKSHOP_DB.prepare('INSERT INTO stage_packages VALUES(?,?,?,?,?,?)').bind(m.id,m.versionCode,JSON.stringify(m),p.sha256,p.size,k),env.WORKSHOP_DB.prepare('UPDATE catalogue_state SET sequence=sequence+1,issued_at=? WHERE id=1').bind(Date.now())]);return json({ok:true,id:m.id,sha256:p.sha256,size:p.size},201,noStore)}catch{return fail('invalid_artifact')}}

async function uploadSource(req,env){if(!await equal(auth(req),env.WORKSHOP_ADMIN_SECRET))return fail('forbidden',403);const id=req.headers.get('X-Release-ID'),apk=req.headers.get('X-Apk-SHA256'),sha=req.headers.get('X-Source-SHA256'),n=Number(req.headers.get('Content-Length'));if(!safe(id)||!SHA.test(apk)||!SHA.test(sha)||!Number.isSafeInteger(n)||n<22||n>MAX_SOURCE||req.headers.get('Content-Type')!=='application/zip')return fail('invalid_metadata');const old=await env.WORKSHOP_DB.prepare('SELECT * FROM source_objects WHERE release_id=? AND apk_sha256=?').bind(id,apk).first();if(old&&old.source_sha256!==sha)return fail('immutable',409);const k=sourceKey(id,apk,sha);const reader=req.body?.getReader();if(!reader)return fail('empty');const stream=new FixedLengthStream(n),writer=stream.writable.getWriter();let count=0;const magic=[];const pump=(async()=>{try{while(true){const {done,value}=await reader.read();if(done)break;if(count+value.length>n)throw Error('length');for(let i=0;i<value.length&&magic.length<4;i++)magic.push(value[i]);if(magic.length===4&&magic.some((v,i)=>v!==[80,75,3,4][i]))throw Error('zip');count+=value.length;await writer.write(value)}if(count!==n)throw Error('length');await writer.close()}catch(e){await writer.abort(e).catch(()=>{});throw e}finally{reader.releaseLock();writer.releaseLock()}})();try{await Promise.all([pump,env.WORKSHOP_BUCKET.put(k,stream.readable,{sha256:sha,httpMetadata:{contentType:'application/zip'}})])}catch{return fail('source_integrity')};const o=await env.WORKSHOP_BUCKET.head(k);if(!o||o.size!==n||checksum(o)!==sha)return fail('source_integrity');await env.WORKSHOP_DB.prepare('INSERT OR IGNORE INTO source_objects VALUES(?,?,?,?,?)').bind(id,apk,sha,n,k).run();return json({ok:true,size:n,sha256:sha},200,noStore)}

async function source(req,env,url){const c=await verified(auth(req),env.WORKSHOP_GRANT_SECRET),id=url.searchParams.get('releaseId'),apk=url.searchParams.get('apkSha256');if(!c||c.releaseId!==id||c.apkSha256!==apk||!safe(id)||!SHA.test(apk)||!['workshop_beta_grant_v1','workshop_source_receipt_v1'].includes(c.kind))return fail('forbidden',403);if(c.kind==='workshop_beta_grant_v1'&&c.versionCode===584&&c.deviceHash===env.WORKSHOP_PREVIEW_TEST_DEVICE_HASH)return fail('preview_resource_only',403);const s=await env.WORKSHOP_DB.prepare('SELECT * FROM source_objects WHERE release_id=? AND apk_sha256=?').bind(id,apk).first();if(!s||s.object_key!==sourceKey(id,apk,s.source_sha256))return fail('source_unavailable',404);if(c.kind==='workshop_source_receipt_v1'&&c.sourceSha256!==s.source_sha256)return fail('forbidden',403);const o=await (req.method==='HEAD'?env.WORKSHOP_BUCKET.head(s.object_key):env.WORKSHOP_BUCKET.get(s.object_key));if(!o||o.size!==s.size_bytes||checksum(o)!==s.source_sha256)return fail('source_integrity',503);const receipt=c.kind==='workshop_beta_grant_v1'?await signed({kind:'workshop_source_receipt_v1',releaseId:id,apkSha256:apk,sourceSha256:s.source_sha256,exp:Date.now()+RECEIPT_MS},env.WORKSHOP_GRANT_SECRET):null;return new Response(req.method==='HEAD'?null:o.body,{headers:{...noStore,'Content-Type':'application/zip','Content-Disposition':`attachment; filename="tingyu-corresponding-source-${s.source_sha256.slice(0,12)}.zip"`,'Content-Length':String(s.size_bytes),'X-Source-SHA256':s.source_sha256,'X-Apk-SHA256':apk,...(receipt?{'X-Beta-Source-Receipt':receipt}:{})}})}

const THEME_MAX=40*1024*1024;

const THEME_MIN=Object.freeze({'1.2.26':588,'1.2.27':590,'1.2.28':595,'1.2.29':601,'1.2.30':602,'1.2.31':603,'1.2.33':610,'1.2.34':612,'1.2.35':613,'1.2.36':614,'1.2.37':615,'1.2.38':616,'1.2.39':618});
const THEME_131_BUILD='tingyu-theme-1.2.31-f696ae8cb83f-maml';

export function themeVersionFor(build,minimum){if(typeof build!=='string'||build.length>100)return null;const m=/^tingyu-theme-(1\.2\.26|1\.2\.27|1\.2\.28|1\.2\.29|1\.2\.30|1\.2\.31|1\.2\.33|1\.2\.34|1\.2\.35|1\.2\.36|1\.2\.37|1\.2\.38|1\.2\.39)-[0-9a-f]{12}-maml$/.exec(build);return m&&THEME_MIN[m[1]]===minimum&&(m[1]!=='1.2.29'||build==='tingyu-theme-1.2.29-8ca66410523f-maml')&&(m[1]!=='1.2.30'||build==='tingyu-theme-1.2.30-9dc57dfc6881-maml')&&(m[1]!=='1.2.31'||build===THEME_131_BUILD)&&(m[1]!=='1.2.33'||build==='tingyu-theme-1.2.33-31bd5ac620f6-maml')&&(m[1]!=='1.2.34'||build==='tingyu-theme-1.2.34-97b98439be46-maml')&&(m[1]!=='1.2.35'||build==='tingyu-theme-1.2.35-b7ce731fa811-maml')&&(m[1]!=='1.2.36'||build==='tingyu-theme-1.2.36-ff90de9468c3-maml')&&(m[1]!=='1.2.37'||build==='tingyu-theme-1.2.37-08ea821bdc20-maml')&&(m[1]!=='1.2.38'||build==='tingyu-theme-1.2.38-f809854ecdb3-maml')&&(m[1]!=='1.2.39'||build==='tingyu-theme-1.2.39-1421dc95d3ce-maml')?m[1]:null;}

// The signed native text contract rejects every ASCII C0/DEL control. Keep existing

// immutable source metadata intact; normalize presentation-only surrounding whitespace.

export function publicThemeNote(value,version='1.2.26'){if(typeof value!=='string')return null;const note=value.trim()||`\u4e3b\u9898 ${version} \u66f4\u65b0`;if(note.length>1000||/[\u0000-\u001f\u007f]/.test(note))return null;for(const ch of note){const cp=ch.codePointAt(0);if(cp>=0xd800&&cp<=0xdfff)return null;}return note;}

const themeKey=(id,apk,sha)=>`themes/${id}/${apk}/${sha}.zip`;

const themeSourceKey=(id,apk,theme,sha)=>`theme-sources/${id}/${apk}/${theme}/${sha}.zip`;

async function themePutZip(req,env,key,sha,n){const reader=req.body?.getReader();if(!reader)return false;const stream=new FixedLengthStream(n),writer=stream.writable.getWriter();let count=0,magic=[];const pump=(async()=>{try{while(true){const {done,value}=await reader.read();if(done)break;if(count+value.length>n)throw Error('length');for(let i=0;i<value.length&&magic.length<4;i++)magic.push(value[i]);if(magic.length===4&&magic.some((v,i)=>v!==[80,75,3,4][i]))throw Error('zip');count+=value.length;await writer.write(value)}if(count!==n)throw Error('length');await writer.close()}catch(e){await writer.abort(e).catch(()=>{});throw e}finally{reader.releaseLock();writer.releaseLock()}})();try{await Promise.all([pump,env.WORKSHOP_BUCKET.put(key,stream.readable,{sha256:sha,httpMetadata:{contentType:'application/zip'}})]);const o=await env.WORKSHOP_BUCKET.head(key);return !!o&&o.size===n&&checksum(o)===sha}catch{return false}}

async function uploadTheme(req,env,source){if(!await equal(auth(req),env.WORKSHOP_ADMIN_SECRET))return fail('forbidden',403);const id=req.headers.get('X-Release-ID'),apk=req.headers.get('X-Apk-SHA256'),theme=req.headers.get('X-Theme-SHA256'),sha=source?req.headers.get('X-Source-SHA256'):theme,n=Number(req.headers.get('Content-Length'));if(!safe(id)||!/^rel-private_beta-/.test(id)||!SHA.test(apk)||!SHA.test(theme)||!SHA.test(sha)||!Number.isSafeInteger(n)||n<(source?22:1024)||n>(source?MAX_SOURCE:THEME_MAX)||req.headers.get('Content-Type')!=='application/zip')return fail('invalid_metadata');const old=await env.WORKSHOP_DB.prepare('SELECT * FROM theme_packages WHERE release_id=? AND apk_sha256=?').bind(id,apk).first();if(source){if(!old||old.theme_sha256!==theme)return fail('theme_missing',409);const prev=await env.WORKSHOP_DB.prepare('SELECT * FROM theme_sources WHERE release_id=? AND apk_sha256=? AND theme_sha256=?').bind(id,apk,theme).first();if(prev&&(prev.source_sha256!==sha||prev.size_bytes!==n))return fail('immutable',409);const key=themeSourceKey(id,apk,theme,sha);if(!await themePutZip(req,env,key,sha,n))return fail('source_integrity');await env.WORKSHOP_DB.prepare('INSERT OR IGNORE INTO theme_sources VALUES(?,?,?,?,?,?)').bind(id,apk,theme,sha,n,key).run();const stored=await env.WORKSHOP_DB.prepare("SELECT * FROM theme_sources WHERE release_id=? AND apk_sha256=? AND theme_sha256=?").bind(id,apk,theme).first();if(!stored||stored.source_sha256!==sha||stored.size_bytes!==n||stored.object_key!==key)return fail("immutable",409);return json({ok:true,size:n,sha256:sha},200,noStore)}const build=req.headers.get('X-Theme-Build-ID'),minimum=Number(req.headers.get('X-Theme-Min-Version-Code'));let changelog;try{changelog=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(req.headers.get('X-Theme-Changelog-B64')||''),x=>x.charCodeAt(0)))}catch{return fail('invalid_metadata')}const version=themeVersionFor(build,minimum);if(!version||req.headers.get('X-Theme-Version')!==version)return fail('invalid_metadata');changelog=publicThemeNote(changelog,version);if(changelog===null)return fail('invalid_metadata');if(old&&(old.theme_sha256!==theme||old.size_bytes!==n||old.build_id!==build||old.min_version_code!==minimum||publicThemeNote(old.changelog,version)!==changelog))return fail('immutable',409);const key=themeKey(id,apk,theme);if(!await themePutZip(req,env,key,theme,n))return fail('theme_integrity');await env.WORKSHOP_DB.prepare('INSERT OR IGNORE INTO theme_packages VALUES(?,?,?,?,?,?,?,?)').bind(id,apk,theme,n,key,build,minimum,changelog).run();const stored=await env.WORKSHOP_DB.prepare("SELECT * FROM theme_packages WHERE release_id=? AND apk_sha256=?").bind(id,apk).first();if(!stored||stored.theme_sha256!==theme||stored.size_bytes!==n||stored.object_key!==key||stored.build_id!==build||stored.min_version_code!==minimum||publicThemeNote(stored.changelog,version)!==changelog)return fail("immutable",409);return json({ok:true,size:n,sha256:theme},200,noStore)}

async function themeActive(env,c){if(isV4HostVersion(c.versionCode))return activeV4Release(env,c);const st=await env.WORKSHOP_DB.prepare('SELECT * FROM catalogue_state WHERE id=1').first();return st?.enabled===1&&st.release_id===c.releaseId&&st.apk_sha256===c.apkSha256}

function themeResourceScope(c){return isV4HostVersion(c.versionCode)?v4ResourceScope(c):c}
async function themePair(env,c){const scope=themeResourceScope(c);if(!scope)return null;const {releaseId:id,apkSha256:apk}=scope;const p=await env.WORKSHOP_DB.prepare('SELECT * FROM theme_packages WHERE release_id=? AND apk_sha256=?').bind(id,apk).first();if(!p||p.object_key!==themeKey(id,apk,p.theme_sha256))return null;const version=themeVersionFor(p.build_id,p.min_version_code);if(!version||!Number.isSafeInteger(c.versionCode)||c.versionCode<p.min_version_code)return null;const s=await env.WORKSHOP_DB.prepare('SELECT * FROM theme_sources WHERE release_id=? AND apk_sha256=? AND theme_sha256=?').bind(id,apk,p.theme_sha256).first();if(!s||s.object_key!==themeSourceKey(id,apk,p.theme_sha256,s.source_sha256))return null;const [po,so]=await Promise.all([env.WORKSHOP_BUCKET.head(p.object_key),env.WORKSHOP_BUCKET.head(s.object_key)]);return po&&so&&po.size===p.size_bytes&&so.size===s.size_bytes&&checksum(po)===p.theme_sha256&&checksum(so)===s.source_sha256?{p,s,version}:null}

async function themeCatalog(env,c){if(!await themeActive(env,c))return fail('theme_not_active',403);const pair=await themePair(env,c);if(!pair)return fail('theme_unavailable',404);const {p,s,version}=pair,note=publicThemeNote(p.changelog,version);if(note===null)return fail("theme_metadata_invalid",503);return json(await envelope({schemaVersion:1,channel:'private_beta',releaseId:c.releaseId,apkSha256:c.apkSha256,themeVersion:version,themeBuildId:p.build_id,protocolVersion:2,minVersionCode:p.min_version_code,fileSize:p.size_bytes,sha256:p.theme_sha256,downloadUrl:env.WORKSHOP_ORIGIN+PREFIX+'/theme/package/'+version,changelog:note,sourceSize:s.size_bytes,sourceSha256:s.source_sha256},env),200,noStore)}

async function themePackage(req,env,c,version){if(!await themeActive(env,c))return fail('theme_not_active',403);const pair=await themePair(env,c);if(!pair)return fail('theme_unavailable',404);if(pair.version!==version)return fail("theme_unavailable",404);const {p}=pair;const o=await env.WORKSHOP_BUCKET.get(p.object_key);if(!o||o.size!==p.size_bytes||checksum(o)!==p.theme_sha256)return fail('theme_integrity',503);return new Response(o.body,{headers:{...noStore,'Content-Type':'application/zip','Content-Length':String(p.size_bytes),'X-Theme-SHA256':p.theme_sha256}})}

async function themeSource(req,env,url){const c=await verified(auth(req),env.WORKSHOP_GRANT_SECRET),id=url.searchParams.get('releaseId'),apk=url.searchParams.get('apkSha256'),theme=url.searchParams.get('themeSha256');if(!c||[...url.searchParams].length!==3||c.releaseId!==id||c.apkSha256!==apk||!safe(id)||!SHA.test(apk)||!SHA.test(theme)||!['workshop_beta_grant_v1','workshop_theme_source_receipt_v1'].includes(c.kind))return fail('forbidden',403);
 let scope={releaseId:id,apkSha256:apk};
 if(c.kind==='workshop_beta_grant_v1'){
  if(!await themeActive(env,c))return fail('theme_not_active',403);
  const pair=await themePair(env,c);if(!pair||pair.p.theme_sha256!==theme)return fail('theme_source_unavailable',404);
  scope=themeResourceScope(c);
 }else if(c.resourceReleaseId!==undefined||c.resourceApkSha256!==undefined){
  // Only an already-issued signed, actual release/APK-specific source receipt
  // may persist a shared resource pointer. This survives retirement as before.
  if(!safe(c.resourceReleaseId)||!SHA.test(c.resourceApkSha256)||!/^rel-private_beta-/.test(c.resourceReleaseId))return fail('forbidden',403);
  scope={releaseId:c.resourceReleaseId,apkSha256:c.resourceApkSha256};
 }
 const s=await env.WORKSHOP_DB.prepare("SELECT * FROM theme_sources WHERE release_id=? AND apk_sha256=? AND theme_sha256=?").bind(scope.releaseId,scope.apkSha256,theme).first();if(!s||s.object_key!==themeSourceKey(scope.releaseId,scope.apkSha256,theme,s.source_sha256))return fail("theme_source_unavailable",404);if(c.kind==='workshop_theme_source_receipt_v1'&&(c.themeSha256!==theme||c.sourceSha256!==s.source_sha256))return fail('forbidden',403);const o=await(req.method==='HEAD'?env.WORKSHOP_BUCKET.head(s.object_key):env.WORKSHOP_BUCKET.get(s.object_key));if(!o||o.size!==s.size_bytes||checksum(o)!==s.source_sha256)return fail('source_integrity',503);const receipt=c.kind==='workshop_beta_grant_v1'?await signed({kind:'workshop_theme_source_receipt_v1',releaseId:id,apkSha256:apk,themeSha256:theme,sourceSha256:s.source_sha256,...(scope.releaseId!==id||scope.apkSha256!==apk?{resourceReleaseId:scope.releaseId,resourceApkSha256:scope.apkSha256}:{}),exp:Date.now()+RECEIPT_MS},env.WORKSHOP_GRANT_SECRET):null;return new Response(req.method==='HEAD'?null:o.body,{headers:{...noStore,'Content-Type':'application/zip','Content-Disposition':`attachment; filename="tingyu-theme-${s.source_sha256.slice(0,12)}-corresponding-source.zip"`,'Content-Length':String(s.size_bytes),'X-Source-SHA256':s.source_sha256,'X-Theme-SHA256':theme,'X-Apk-SHA256':apk,...(receipt?{'X-Beta-Theme-Source-Receipt':receipt}:{})}})}



export default {async fetch(req,env){try{if(!boundEnv(env))return fail('service_unconfigured',503);const url=new URL(req.url);if(url.origin!==env.WORKSHOP_ORIGIN)return fail('origin_disallowed',404);const p=url.pathname;
 const v4=await routeWorkshopV4(req,env,p,{bounded,checksum,envelope,grant,staticPreview});if(v4)return v4;


 if(p===PREFIX+'/authorize'&&req.method==='POST')return authorize(req,env);

 if(p===PREFIX+'/admin/theme/package'&&req.method==='PUT')return uploadTheme(req,env,false);

 if(p===PREFIX+'/admin/theme/source'&&req.method==='PUT')return uploadTheme(req,env,true);

 if(p===PREFIX+'/theme/source'&&['GET','HEAD'].includes(req.method))return themeSource(req,env,url);

 if(p===PREFIX+'/admin/package'&&req.method==='PUT')return uploadPackage(req,env);

 if(p===PREFIX+'/admin/source'&&req.method==='PUT')return uploadSource(req,env);

 if(p===PREFIX+'/admin/preview'&&req.method==='PUT')return uploadPreview(req,env);

 if(p===PREFIX+'/admin/activate'&&req.method==='POST')return activation(req,env);

 if(p===PREFIX+'/admin/preview-permit'&&req.method==='POST')return previewPermit(req,env);

 if(p===PREFIX+'/admin/preview-revoke'&&req.method==='POST')return previewRevoke(req,env);

 if(p===PREFIX+'/admin/deactivate'&&req.method==='POST'){if(!await equal(auth(req),env.WORKSHOP_ADMIN_SECRET))return fail('forbidden',403);const b=JSON.parse(new TextDecoder().decode(await bounded(req,1024)));if(b.confirm!==true)return fail('confirmation_required');await env.WORKSHOP_DB.prepare('UPDATE catalogue_state SET enabled=0,sequence=sequence+1,issued_at=? WHERE id=1').bind(Date.now()).run();return json({ok:true},200,noStore)}

 if(p===PREFIX+'/source'&&['GET','HEAD'].includes(req.method))return source(req,env,url);

 const c=await grant(req,env);if(req.method!=='GET'||!c)return fail('beta_access_required',403);

 if(p===PREFIX+'/catalog')return catalogue(env,c);

 if(p===PREFIX+'/theme/catalog')return themeCatalog(env,c);

 if(p===PREFIX+'/theme/package/1.2.26')return themePackage(req,env,c,'1.2.26');

 if(p===PREFIX+'/theme/package/1.2.27')return themePackage(req,env,c,'1.2.27');

 if(p===PREFIX+'/theme/package/1.2.28')return themePackage(req,env,c,'1.2.28');

 if(p===PREFIX+'/theme/package/1.2.29')return themePackage(req,env,c,'1.2.29');
 if(p===PREFIX+'/theme/package/1.2.30')return themePackage(req,env,c,'1.2.30');
 if(p===PREFIX+'/theme/package/1.2.31')return themePackage(req,env,c,'1.2.31');
 if(p===PREFIX+'/theme/package/1.2.33')return themePackage(req,env,c,'1.2.33');
 if(p===PREFIX+'/theme/package/1.2.34')return themePackage(req,env,c,'1.2.34');
 if(p===PREFIX+'/theme/package/1.2.35')return themePackage(req,env,c,'1.2.35');
 if(p===PREFIX+'/theme/package/1.2.36')return themePackage(req,env,c,'1.2.36');
 if(p===PREFIX+'/theme/package/1.2.37')return themePackage(req,env,c,'1.2.37');
 if(p===PREFIX+'/theme/package/1.2.38')return themePackage(req,env,c,'1.2.38');
 if(p===PREFIX+'/theme/package/1.2.39')return themePackage(req,env,c,'1.2.39');

 if(!await activeFor(env,c))return fail('catalogue_not_active',403);

 const m=/^\/packages\/([^/]+)\/(\d+)$/.exec(p.slice(PREFIX.length));if(m)return packageDownload(env,decodeURIComponent(m[1]),Number(m[2]));return fail('not_found',404);

 }catch{return fail('service_error',503)}}};



















