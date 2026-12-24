
import { SECOND_BATCH_SCHEMAS } from '../../shared/workshopSecondBatch.mjs';
import { json, hash, signed, verified, identity, limitedJson } from './security.mjs';
import { authenticateProDevice, readUnifiedProGrant } from './proCards.mjs';
import { authenticateBetaDevice } from './beta.mjs';
import { validateStage, sha, MAX_ZIP, ID } from './stage-workshop-format.mjs';
import { appendAuditLog } from './releases.mjs';
import { allowedPublicOrigin, validateStaticWebp, signCatalogEnvelope, readBoundedBytes, stableObjectKey, stageWorkshopStableConfigured } from './stage-workshop-stable.mjs';

// New-client-only beta catalogue; old stable path/table/sequence/package objects untouched.
// Only real private-beta device PoP plus an active paid unified Pro grant permits new pack bytes.
const P='/api/stage-workshop/mobile-preview-v1', P2='/api/stage-workshop/mobile-preview-v2', A='/api/admin/stage-workshop/mobile-preview-v1';
const STABLE='/api/stage-workshop/stable';
const HASH=/^[a-f0-9]{64}$/;
const NO_STORE={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const fail=(error,status=400)=>json({error},status,NO_STORE);
const isSecond=id=>Object.hasOwn(SECOND_BATCH_SCHEMAS,id);
const keyFor=(id,v,digest)=>`stage-workshop/mobile-preview-v1/${id}/${v}/${digest}.zip`;
const toB64=bytes=>{let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(raw);};
const fromB64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const preState=env=>env.DB.prepare('SELECT * FROM workshop_mobile_preview_state WHERE id=1').first();
const bump=(env,now)=>env.DB.prepare('UPDATE workshop_mobile_preview_state SET sequence=sequence+1, issued_at=? WHERE id=1').bind(now);
const previewRows=async (env,version)=>(await env.DB.prepare(`SELECT p.*,q.sha256 AS preview_sha,q.base64 FROM workshop_mobile_preview_packages p
 LEFT JOIN workshop_mobile_preview_previews q ON p.id=q.id AND p.version_code=q.version_code
 WHERE p.status='live' AND p.version_code=(SELECT MAX(x.version_code) FROM workshop_mobile_preview_packages x WHERE x.id=p.id AND x.status='live' AND x.version_code<=?) ORDER BY p.id`).bind(version).all()).results||[];
const stableRows=async env=>(await env.DB.prepare(`SELECT p.*,q.sha256 AS preview_sha,q.base64 FROM workshop_stable_packages p
 LEFT JOIN workshop_stable_previews q ON p.id=q.id AND p.version_code=q.version_code
 WHERE p.status='live' AND p.version_code=(SELECT MAX(x.version_code) FROM workshop_stable_packages x WHERE x.id=p.id AND x.status='live') ORDER BY p.id`).all()).results||[];
async function readPreviewBytes(env,row){
    if(!row||row.object_key!==keyFor(row.id,row.version_code,row.sha256))return null;
    const object=await env.LOGS_BUCKET.get(row.object_key);if(!object)return null;
    const bytes=new Uint8Array(await object.arrayBuffer());
    return bytes.byteLength===row.size_bytes&&bytes.byteLength<=MAX_ZIP&&await sha(bytes)===row.sha256?bytes:null;
}
function decodeManifest(row,second){
    if(!ID.test(row.id)||!HASH.test(row.sha256)||(second!==isSecond(row.id)))throw Error('catalogue_integrity');
    const manifest=JSON.parse(row.manifest_json);
    if(manifest.access!=='pro'||manifest.id!==row.id||manifest.versionCode!==row.version_code||
       (second&&(manifest.minAppVersionCode<601||manifest.schemaVersion!==2)))throw Error('catalogue_integrity');
    if(row.object_key!==(second?keyFor:stableObjectKey)(row.id,row.version_code,row.sha256))throw Error('catalogue_integrity');
    return manifest;
}
async function entry(url,row,second){
    const manifest=decodeManifest(row,second);let preview;
    if(row.base64){const bytes=fromB64(row.base64);validateStaticWebp(bytes);
        if(toB64(bytes)!==row.base64||await sha(bytes)!==row.preview_sha)throw Error('preview_integrity');
        preview={mime:'image/webp',width:320,height:200,sha256:row.preview_sha,base64:row.base64};
    }
    return {manifest,downloadUrl:`${url.origin}${second?P:STABLE}/packages/${encodeURIComponent(row.id)}/${row.version_code}`,size:row.size_bytes,sha256:row.sha256,...(preview?{preview}:{})};
}
async function audit(env,action,id,version,detail={}){
    await appendAuditLog(env,{actorRole:'admin',action:'stage_workshop_mobile_preview_'+action,channel:'private_beta',releaseId:id,versionCode:version||0,detail});
}

async function previewGrantLive(env,proof){
    if(!proof||typeof proof.proDevice!=='string'||typeof proof.accountId!=='string'||typeof proof.betaDevice!=='string')return false;
    const now=Date.now();
    try{
        const [device,account,beta]=await Promise.all([
            env.DB.prepare('SELECT status,account_id FROM pro_devices WHERE id=?').bind(proof.proDevice).first(),
            env.DB.prepare('SELECT * FROM pro_accounts WHERE id=?').bind(proof.accountId).first(),
            env.DB.prepare('SELECT status,expires_at FROM beta_devices WHERE id=?').bind(proof.betaDevice).first(),
        ]);
        return device?.status==='active'&&device.account_id===proof.accountId&&beta?.status==='active'&&
            (Number(beta.expires_at)===0||Number(beta.expires_at)>now)&&proof.exp>now&&
            (await readUnifiedProGrant(env,account,now)).active;
    }catch{return false;}
}

export async function routeStageWorkshopPreview(req,env){
    const url=new URL(req.url),p=url.pathname;
    if(!stageWorkshopStableConfigured(env))return fail('stage_workshop_disabled',503);
    if(p.startsWith(A+'/')){
        if(req.headers.get('X-Tingyu-Product')!=='android')return fail('product_mismatch',403);
        const role=await identity(req,env);if(role!=='admin')return fail('admin_required',role?403:401);
        try {
            if(p===A+'/package'&&req.method==='PUT'){
                const raw=await readBoundedBytes(req,MAX_ZIP),parsed=await validateStage(raw),m=parsed.manifest;
                if(!isSecond(m.id)||m.access!=='pro'||m.minAppVersionCode<601||m.schemaVersion!==2||m.hostApi!==2||m.targets.length!==2||req.headers.get('X-Mirror-Url'))return fail('preview_policy');
                const old=await env.DB.prepare('SELECT * FROM workshop_mobile_preview_packages WHERE id=? AND version_code=?').bind(m.id,m.versionCode).first();
                if(old&&(old.sha256!==parsed.sha256||old.status==='retired'))return fail('immutable',409);
                if(old)return json({ok:true,id:m.id,versionCode:m.versionCode,sha256:parsed.sha256,size:parsed.size},200,NO_STORE);
                const key=keyFor(m.id,m.versionCode,parsed.sha256),now=Date.now();
                await env.LOGS_BUCKET.put(key,raw,{sha256:parsed.sha256,httpMetadata:{contentType:'application/zip'}});
                await env.DB.prepare(`INSERT INTO workshop_mobile_preview_packages
                 (id,version_code,manifest_json,sha256,size_bytes,object_key,status,created_at) VALUES(?,?,?,?,?,?,'staged',?)`)
                 .bind(m.id,m.versionCode,JSON.stringify(m),parsed.sha256,parsed.size,key,now).run();
                await audit(env,'package_put',m.id,m.versionCode,{sha256:parsed.sha256,size:parsed.size});
                return json({ok:true,id:m.id,versionCode:m.versionCode,sha256:parsed.sha256,size:parsed.size},201,NO_STORE);
            }
            if(p===A+'/preview'&&req.method==='PUT'){
                const id=req.headers.get('X-Stage-ID')||'',v=Number(req.headers.get('X-Stage-Version'));
                if(!isSecond(id)||!Number.isSafeInteger(v)||v<1||req.headers.get('Content-Type')!=='image/webp')return fail('invalid_preview');
                const pkg=await env.DB.prepare('SELECT status FROM workshop_mobile_preview_packages WHERE id=? AND version_code=?').bind(id,v).first();
                if(!pkg||pkg.status==='retired')return fail('package_missing',404);
                const raw=await readBoundedBytes(req,24*1024);validateStaticWebp(raw);
                const digest=await sha(raw),old=await env.DB.prepare('SELECT sha256 FROM workshop_mobile_preview_previews WHERE id=? AND version_code=?').bind(id,v).first();
                if(old&&old.sha256!==digest)return fail('preview_immutable',409);
                const now=Date.now();
                await env.DB.batch([env.DB.prepare('INSERT OR IGNORE INTO workshop_mobile_preview_previews (id,version_code,sha256,base64,created_at) VALUES(?,?,?,?,?)').bind(id,v,digest,toB64(raw),now),bump(env,now)]);
                await audit(env,'preview_put',id,v,{sha256:digest});
                return json({ok:true,id,versionCode:v,sha256:digest},200,NO_STORE);
            }
            if(p===A+'/activate'&&req.method==='POST'){
                const body=await limitedJson(req,8192);
                if(body?.confirm!==true||!Array.isArray(body.entries)||body.entries.length!==Object.keys(SECOND_BATCH_SCHEMAS).length)return fail('confirmation_required');
                const versions=new Set(body.entries.map(x=>x?.versionCode));if(versions.size!==1||![1,2].includes(body.entries[0]?.versionCode))return fail('invalid_stage_set');
                const atStart=await preState(env);
                if(!atStart||!Number.isSafeInteger(atStart.sequence))return fail('preview_unavailable',503);
                const seen=new Set(),rows=[];
                for(const x of body.entries){
                    if(!isSecond(x?.id)||seen.has(x.id)||!Number.isSafeInteger(x.versionCode)||x.versionCode<1||!HASH.test(x.sha256))return fail('invalid_stage_set');
                    seen.add(x.id);
                    const row=await env.DB.prepare("SELECT p.*,q.sha256 AS preview_sha,q.base64 FROM workshop_mobile_preview_packages p LEFT JOIN workshop_mobile_preview_previews q ON p.id=q.id AND p.version_code=q.version_code WHERE p.id=? AND p.version_code=? AND p.status IN ('staged','live')").bind(x.id,x.versionCode).first();
                    const floor=await env.DB.prepare("SELECT MAX(version_code) AS v FROM workshop_mobile_preview_packages WHERE id=? AND status IN ('live','retired')").bind(x.id).first();
                    if(Number(floor?.v||0)>x.versionCode)return fail('package_downgrade',409);
                    if(!row||row.sha256!==x.sha256)return fail('package_integrity',409);
                    const bytes=await readPreviewBytes(env,row);
                    if(!bytes)return fail('package_integrity',409);
                    const approved=await validateStage(bytes);
                    if(approved.sha256!==row.sha256||JSON.stringify(approved.manifest)!==row.manifest_json)return fail('package_integrity',409);
                    await entry(url,row,true); // validates the exact stored manifest and optional static preview
                    rows.push(row);
                }
                // D1 batch is a transaction. Every mutation checks the same
                // sequence and all four exact, still-eligible package rows.
                // Retiring a *lower* old version preserves this predicate;
                // racing activation/deactivation/preview mutation invalidates it.
                const guard=rows.map(()=>(
                    "EXISTS(SELECT 1 FROM workshop_mobile_preview_packages q WHERE q.id=? AND q.version_code=? AND q.sha256=? AND q.status IN ('staged','live')) AND NOT EXISTS(SELECT 1 FROM workshop_mobile_preview_packages newer WHERE newer.id=? AND newer.version_code>? AND newer.status IN ('live','retired'))"
                )).join(' AND ');
                const guardArgs=rows.flatMap(r=>[r.id,r.version_code,r.sha256,r.id,r.version_code]);
                const sequenceGuard='EXISTS(SELECT 1 FROM workshop_mobile_preview_state s WHERE s.id=1 AND s.sequence=?)';
                const now=Date.now(),actions=[];
                for(const r of rows){
                    // Version 1 remains live for 601 clients. It is immutable, and not retired by a v2 activation.
                    if(r.version_code>1)actions.push(env.DB.prepare("UPDATE workshop_mobile_preview_packages SET status='retired' WHERE id=? AND status='live' AND version_code>1 AND version_code<>? AND "+sequenceGuard+' AND '+guard).bind(r.id,r.version_code,atStart.sequence,...guardArgs));
                    actions.push(env.DB.prepare("UPDATE workshop_mobile_preview_packages SET status='live' WHERE id=? AND version_code=? AND sha256=? AND status IN ('staged','live') AND "+sequenceGuard+' AND '+guard).bind(r.id,r.version_code,r.sha256,atStart.sequence,...guardArgs));
                }
                actions.push(env.DB.prepare('UPDATE workshop_mobile_preview_state SET enabled=1, sequence=sequence+1, issued_at=? WHERE id=1 AND sequence=? AND '+guard).bind(now,atStart.sequence,...guardArgs));
                const committed=await env.DB.batch(actions);
                if(committed.at(-1)?.meta?.changes!==1)return fail('activation_conflict',409);
                await audit(env,'activate','mobile-preview-v1',0,{count:rows.length});
                return json({ok:true,enabled:true,count:rows.length},200,NO_STORE);
            }
            if(p===A+'/deactivate-v2'&&req.method==='POST'){
                const body=await limitedJson(req,2048);if(body?.confirm!==true)return fail('confirmation_required');
                const now=Date.now();
                await env.DB.batch([env.DB.prepare("UPDATE workshop_mobile_preview_packages SET status='retired' WHERE status='live' AND version_code=2"),bump(env,now)]);
                await audit(env,'deactivate-v2','mobile-preview-v2',0,{});
                return json({ok:true,enabled:false,versionCode:2},200,NO_STORE);
            }
            if(p===A+'/deactivate'&&req.method==='POST'){
                const body=await limitedJson(req,2048);if(body?.confirm!==true)return fail('confirmation_required');
                const now=Date.now();
                // Explicit rollback revokes all exposed versions, and does not touch a stable row.
                await env.DB.batch([env.DB.prepare("UPDATE workshop_mobile_preview_packages SET status='retired' WHERE status='live'"),
                    env.DB.prepare('UPDATE workshop_mobile_preview_state SET enabled=0, sequence=sequence+1, issued_at=? WHERE id=1').bind(now)]);
                await audit(env,'deactivate','mobile-preview-v1',0,{});
                return json({ok:true,enabled:false},200,NO_STORE);
            }
            return fail('not_found',404);
        }catch(e){return fail(e?.code||e?.message||'invalid_artifact');}
    }
    if(!allowedPublicOrigin(url,env))return fail('workshop_origin',403);
    const state=await preState(env);
    const stableGate=await env.DB.prepare('SELECT enabled FROM workshop_stable_state WHERE id=1').first();
    if(stableGate?.enabled!==1)return fail('stage_workshop_disabled',503);
    if(!state)return fail('preview_unavailable',503);
    // Dedicated preview requires independent existing paid Pro and private-beta qualifications.
    if(p===P+'/pro-ticket'&&req.method==='POST'){
        const raw=await req.text(),auth=await authenticateProDevice(req,env,p,raw);
        if(!auth.ok)return fail(auth.error,auth.status);
        const grant=await readUnifiedProGrant(env,auth.account,auth.now);
        if(!grant.active)return fail('pro_grant_required',403);
        const beta=await authenticateBetaDevice(req,env,p,raw,'betaInstallId');
        if(!beta.ok)return fail(beta.error,beta.status);
        const id=String(auth.body?.id||''),v=Number(auth.body?.versionCode);
        if(!isSecond(id)||!Number.isSafeInteger(v)||v<1)return fail('invalid_stage_request');
        const row=state.enabled===1?await env.DB.prepare("SELECT * FROM workshop_mobile_preview_packages WHERE id=? AND version_code=? AND status='live'").bind(id,v).first():null;
        if(!row)return fail('not_available',404);
        decodeManifest(row,true);
        const exp=Math.min(Date.now()+120_000,grant.expiresAtMs??Infinity,Number(beta.device.expires_at)>0?Number(beta.device.expires_at):Infinity);
        const token=await signed({kind:'workshop-mobile-preview-download',id,v,sha256:row.sha256,proDevice:auth.device.id,accountId:auth.account.id,betaDevice:beta.device.id,exp},env.WORKSHOP_STABLE_TICKET_SECRET);
        return json({token,expiresIn:120},200,NO_STORE);
    }
    if(req.method!=='GET')return fail('method_not_allowed',405);
    if(p===P+'/catalog'||p===P2+'/catalog'){
        const fidelity=p===P2+'/catalog', catalogueOrigin=fidelity&&url.hostname==='tingyu-feedback-api.2473297053.workers.dev'?new URL('https://feedback.20262000.xyz'):url;
        // Read legacy state only. Refresh the new endpoint's own independent clock/sequence.
        const now=Date.now();
        await env.DB.prepare('UPDATE workshop_mobile_preview_state SET sequence=sequence+1, issued_at=? WHERE id=1 AND issued_at<?').bind(now,now-6*3600_000).run();
        // A retry after state mutation is safer than signing inconsistent rows/sequence.
        for(let attempt=0;attempt<3;attempt++){
            const stable=await env.DB.prepare('SELECT * FROM workshop_stable_state WHERE id=1').first(),pre=await preState(env);
            if(stable?.enabled!==1||!pre)return fail('stage_workshop_disabled',503);
            try{
                const entries=[];for(const r of await stableRows(env))entries.push(await entry(catalogueOrigin,r,false));
                if(pre.enabled===1)for(const r of await previewRows(env,fidelity?2:1))entries.push(await entry(catalogueOrigin,r,true));
                const retired=(await env.DB.prepare("SELECT id,version_code FROM workshop_mobile_preview_packages WHERE status='retired' AND version_code<=? ORDER BY id,version_code").bind(fidelity?2:1).all()).results||[];
                const rev=retired.map(r=>({id:r.id,versionCode:r.version_code}));
                const currentStable=await env.DB.prepare('SELECT * FROM workshop_stable_state WHERE id=1').first(),currentPre=await preState(env);
                if(currentStable?.sequence!==stable.sequence||currentPre?.sequence!==pre.sequence)continue;
                const issuedAt=Math.max(Number(stable.issued_at),Number(pre.issued_at));
                const payload={schemaVersion:1,sequence:Number(stable.sequence)+Number(pre.sequence)+1+(fidelity?1000000000:0),issuedAt,expiresAt:issuedAt+24*3600_000,channel:'stable',entries,revoked:rev};
                if(!Number.isSafeInteger(payload.sequence)||entries.length>64||rev.length>512)return fail('catalogue_size',503);
                const envelope=await signCatalogEnvelope(payload,env.WORKSHOP_STABLE_SIGNING_PKCS8);
                if(JSON.stringify(envelope).length>384*1024)return fail('catalogue_size',503);
                return json(envelope,200,NO_STORE);
            }catch{return fail('catalogue_integrity',503);}
        }
        return fail('catalogue_changed',503);
    }
    const match=/^\/packages\/([^/]+)\/(\d+)$/.exec(p.slice(P.length));
    if(match){
        let id;try{id=decodeURIComponent(match[1]);}catch{return fail('not_found',404);}
        const v=Number(match[2]);if(!isSecond(id)||!Number.isSafeInteger(v)||v<1)return fail('not_found',404);
        const row=state.enabled===1?await env.DB.prepare("SELECT * FROM workshop_mobile_preview_packages WHERE id=? AND version_code=? AND status='live'").bind(id,v).first():null;
        if(!row)return fail('not_found',404);
        decodeManifest(row,true);
        const proof=await verified(req.headers.get('Authorization')?.replace(/^Bearer /i,'').trim()||'',env.WORKSHOP_STABLE_TICKET_SECRET);
        if(proof?.kind!=='workshop-mobile-preview-download'||proof.id!==id||proof.v!==v||proof.sha256!==row.sha256)return fail('pro_grant_required',403);
        // Unlike the old stable ticket, beta resources must stop immediately when either qualification is revoked.
        if(!await previewGrantLive(env,proof))return fail('preview_grant_required',403);
        const bytes=await readPreviewBytes(env,row);if(!bytes)return fail('artifact_integrity',503);
        // Revalidate the preview state and exact row after async R2 read; rollback cannot leak a stale file.
        const finalState=await preState(env),finalRow=await env.DB.prepare("SELECT sha256 FROM workshop_mobile_preview_packages WHERE id=? AND version_code=? AND status='live'").bind(id,v).first();
        const finalStable=await env.DB.prepare('SELECT enabled FROM workshop_stable_state WHERE id=1').first();
        if(finalStable?.enabled!==1)return fail('stage_workshop_disabled',503);
        if(finalState?.enabled!==1||finalRow?.sha256!==row.sha256)return fail('not_available',404);
        if(!await previewGrantLive(env,proof))return fail('preview_grant_required',403);
        return new Response(bytes,{headers:{...NO_STORE,'Content-Type':'application/zip','Content-Length':String(row.size_bytes),'X-Artifact-SHA256':row.sha256}});
    }
    return fail('not_found',404);
}
