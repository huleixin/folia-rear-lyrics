import { json, hash, signed, verified } from './security.mjs';

export const DELTA_ALGORITHM = 'hdiffpatch-sd-zlib-v1';
const HEX = /^[a-f0-9]{64}$/;
const ID = /^[A-Za-z0-9._-]{1,96}$/;
const MAX_PATCH = 32 * 1024 * 1024;
const MAX_TARGET = 512 * 1024 * 1024;
const PRIMARY = 'https://feedback.20262000.xyz';
const BACKUP = 'https://tingyu-feedback-api.2473297053.workers.dev';
const APK_CERT = 'a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d';
const PREPARED = new Set(['draft','candidate','testing_passed']);

const eligible = (base, target) => !!base && !!target && base.status === 'published' &&
    ['stable','private_beta'].includes(target.channel) && target.channel === base.channel &&
    base.apk_cert_sha256 === APK_CERT && target.apk_cert_sha256 === APK_CERT &&
    HEX.test(base.sha256) && HEX.test(target.sha256) && base.sha256 !== target.sha256 &&
    Number.isSafeInteger(base.apk_size_bytes) && base.apk_size_bytes > 0 && base.apk_size_bytes <= MAX_TARGET &&
    Number.isSafeInteger(target.apk_size_bytes) && target.apk_size_bytes > 0 && target.apk_size_bytes <= MAX_TARGET &&
    Number.isSafeInteger(base.version_code) && Number.isSafeInteger(target.version_code) &&
    base.version_code < target.version_code;

export function deltaAssetName(baseCode, targetCode, patchSha) {
    return `tingyu-${baseCode}-to-${targetCode}-${patchSha.slice(0,12)}.hdiff`;
}
const release = (env, id) => env.DB.prepare('SELECT * FROM releases WHERE id=?').bind(id).first();

async function limitedBytes(req, limit) {
    const declared = Number(req.headers.get('Content-Length'));
    if (!Number.isSafeInteger(declared) || declared < 1 || declared > limit || !req.body) return null;
    const reader = req.body.getReader();
    const result = new Uint8Array(declared);
    let count = 0;
    try {
        while (true) {
            const {done,value} = await reader.read();
            if (done) break;
            if (count + value.length > declared) { await reader.cancel(); return null; }
            result.set(value,count);
            count += value.length;
        }
        return count === declared ? result : null;
    } finally { reader.releaseLock(); }
}

export async function uploadReleaseDelta(req, env, targetId, baseId, role) {
    if (!['admin','prepare'].includes(role)) return json({error:'forbidden'},403);
    if (!ID.test(targetId) || !ID.test(baseId)) return json({error:'invalid_release_id'},400);
    const [target,base] = await Promise.all([release(env,targetId), release(env,baseId)]);
    if (!eligible(base,target) || !PREPARED.has(target.status)) return json({error:'delta_release_pair_invalid'},409);
    const sizeLimit = Math.min(MAX_PATCH,Math.floor(target.apk_size_bytes*0.7));
    const expectedSha = req.headers.get('X-Delta-Sha256') || '';
    if (!HEX.test(expectedSha) || req.headers.get('X-Delta-Target-Sha256') !== target.sha256 ||
        req.headers.get('X-Delta-Base-Sha256') !== base.sha256)
        return json({error:'delta_digest_mismatch'},400);
    const cnbUrl = req.headers.get('X-Delta-Cnb-Url') || '';
    if (cnbUrl) {
        const required = `https://cnb.cool/tingyu-2026/releases/-/releases/download/v${target.version_name}/${deltaAssetName(base.version_code,target.version_code,expectedSha)}`;
        if (target.channel !== 'stable' || cnbUrl !== required) return json({error:'delta_public_url_forbidden'},400);
    }
    const bytes = await limitedBytes(req,sizeLimit);
    if (!bytes || await hash(bytes) !== expectedSha ||
        new TextDecoder().decode(bytes.subarray(0,14)) !== 'HDIFFSF20&zlib')
        return json({error:'delta_invalid_payload'},400);
    const existing = await env.DB.prepare('SELECT patch_sha256,r2_key FROM release_delta_objects WHERE target_release_id=? AND base_release_id=?')
        .bind(targetId,baseId).first();
    if (!existing) {
        const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM release_delta_objects WHERE target_release_id=? AND target_sha256=?')
            .bind(targetId,target.sha256).first();
        if (Number(count?.n || 0) >= 5) return json({error:'delta_pair_limit'},409);
    }
    const key = `release-deltas/${target.channel}/${targetId}/${baseId}/${expectedSha}.hdiff`;
    await env.LOGS_BUCKET.put(key,bytes,{httpMetadata:{contentType:'application/octet-stream'}});
    // Race-safe against approval/publication or a candidate APK change during upload.
    const persisted = await env.DB.prepare(`INSERT OR REPLACE INTO release_delta_objects(
        target_release_id,base_release_id,channel,target_sha256,target_version_code,base_sha256,
        base_version_code,base_size_bytes,patch_sha256,patch_size_bytes,r2_key,cnb_url,uploaded_at)
        SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?
        WHERE EXISTS(SELECT 1 FROM releases WHERE id=? AND sha256=? AND channel=? AND status IN ('draft','candidate','testing_passed'))
          AND EXISTS(SELECT 1 FROM releases WHERE id=? AND sha256=? AND channel=? AND status='published')`)
        .bind(targetId,baseId,target.channel,target.sha256,target.version_code,base.sha256,base.version_code,
            base.apk_size_bytes,expectedSha,bytes.length,key,cnbUrl,Date.now(),targetId,target.sha256,target.channel,
            baseId,base.sha256,base.channel).run();
    if (!persisted.meta?.changes) return json({error:'delta_candidate_changed'},409);
    if (existing?.r2_key && existing.r2_key !== key) await env.LOGS_BUCKET.delete(existing.r2_key).catch(()=>{});
    return json({ok:true,patchSha256:expectedSha,patchSizeBytes:bytes.length});
}

/** Metadata covered by existing signed manifest and candidate approval; no bearer token persisted. */
export async function preparedDeltaDescriptors(env,target) {
    if (!target || !['stable','private_beta'].includes(target.channel)) return [];
    try {
        const rows = (await env.DB.prepare(`SELECT d.* FROM release_delta_objects d JOIN releases b ON b.id=d.base_release_id
            WHERE d.target_release_id=? AND d.target_sha256=? AND d.channel=? AND d.verified_at>0
              AND b.status='published' AND b.channel=d.channel AND b.sha256=d.base_sha256
              AND b.version_code=d.base_version_code AND b.apk_size_bytes=d.base_size_bytes
            ORDER BY d.base_version_code DESC,d.base_release_id LIMIT 5`)
            .bind(target.id,target.sha256,target.channel).all()).results || [];
        return rows.filter(d => d.target_version_code === target.version_code && d.base_version_code < target.version_code &&
            HEX.test(d.patch_sha256) && d.patch_size_bytes > 0 && d.patch_size_bytes <= MAX_PATCH &&
            d.patch_size_bytes * 10 <= target.apk_size_bytes * 7).map(d => ({
            algorithm:DELTA_ALGORITHM,channel:target.channel,targetReleaseId:target.id,targetVersionCode:target.version_code,
            targetSha256:target.sha256,baseReleaseId:d.base_release_id,baseVersionCode:d.base_version_code,
            baseSha256:d.base_sha256,baseSizeBytes:d.base_size_bytes,patchSha256:d.patch_sha256,patchSizeBytes:d.patch_size_bytes,
            downloadUrls:target.channel === 'stable' ? [
                ...(d.cnb_url ? [{id:'cnb-delta-primary',label:'CNB 国内增量节点',url:d.cnb_url,priority:1}] : []),
                {id:'stable-delta-r2',label:'听屿增量备用节点',url:`${PRIMARY}/api/public/update/stable/delta/${target.id}/${d.base_release_id}/${d.patch_sha256}`,priority:2},
                {id:'stable-delta-r2-backup',label:'听屿增量备用域名',url:`${BACKUP}/api/public/update/stable/delta/${target.id}/${d.base_release_id}/${d.patch_sha256}`,priority:3},
            ] : [],
        }));
    } catch {
        // Migration/auxiliary storage unavailable: only disable differences, never existing APK release.
        return [];
    }
}

export async function privateDeltaDescriptors(baseManifest, auth, env, origin) {
    if (baseManifest?.channel !== 'private_beta' || !baseManifest.updateEnabled) return [];
    const choices = Array.isArray(baseManifest.deltaPackages) ? baseManifest.deltaPackages.slice(0,5) : [];
    const out = [];
    for (const d of choices) {
        if (d.channel !== 'private_beta' || d.targetReleaseId !== baseManifest.releaseId ||
            d.targetSha256 !== baseManifest.sha256 || !ID.test(d.baseReleaseId) || !HEX.test(d.patchSha256)) continue;
        const ticket = await signed({kind:'beta_delta',deviceId:auth.device.id,targetReleaseId:d.targetReleaseId,
            targetSha256:d.targetSha256,baseReleaseId:d.baseReleaseId,patchSha256:d.patchSha256,exp:auth.now+15*60_000},
        env.FEEDBACK_ADMIN_TOKEN);
        const hosts = origin === BACKUP ? [BACKUP,PRIMARY] : [PRIMARY,BACKUP];
        out.push({...d,downloadUrls:hosts.map((host,i)=>({id:i?'beta-delta-backup':'beta-delta-primary',
            label:i?'听屿私有增量备用节点':'听屿私有增量主节点',url:`${host}/api/beta/delta?token=${encodeURIComponent(ticket)}`,priority:i+1}))});
    }
    return out;
}

export async function reviewReleaseDelta(req,env,targetId,baseId,role) {
    if (!['admin','prepare'].includes(role)) return json({error:'forbidden'},403);
    const [target,base,obj] = await Promise.all([release(env,targetId),release(env,baseId),
        env.DB.prepare('SELECT * FROM release_delta_objects WHERE target_release_id=? AND base_release_id=?')
            .bind(targetId,baseId).first()]);
    if (!eligible(base,target) || !PREPARED.has(target.status) || !obj ||
        obj.channel !== target.channel || obj.target_sha256 !== target.sha256 || obj.base_sha256 !== base.sha256)
        return json({error:'delta_candidate_changed'},409);
    if (req.method === 'GET' || req.method === 'HEAD') return streamDelta(req,env,obj);
    if (req.method !== 'POST' || req.headers.get('X-Delta-Sha256') !== obj.patch_sha256)
        return json({error:'delta_digest_mismatch'},400);
    const stored = await env.LOGS_BUCKET.head(obj.r2_key);
    if (!stored || stored.size !== obj.patch_size_bytes) return json({error:'delta_object_missing'},404);
    const result = await env.DB.prepare(`UPDATE release_delta_objects SET verified_at=?
        WHERE target_release_id=? AND base_release_id=? AND patch_sha256=?
          AND EXISTS(SELECT 1 FROM releases WHERE id=? AND sha256=? AND status IN ('draft','candidate','testing_passed'))`)
        .bind(Date.now(),targetId,baseId,obj.patch_sha256,targetId,target.sha256).run();
    return result.meta?.changes ? json({ok:true}) : json({error:'delta_candidate_changed'},409);
}

async function currentDescriptor(env, channel, targetId, baseId, patchSha, targetSha='') {
    const row = await env.DB.prepare('SELECT * FROM update_policies WHERE channel=?').bind(channel).first();
    if (!row?.update_enabled || row.release_id !== targetId) return null;
    let manifest;
    try { manifest=JSON.parse(row.signed_manifest_json); } catch { return null; }
    if (manifest.channel !== channel || !manifest.updateEnabled || manifest.policyExpiresAtEpochMs <= Date.now() ||
        manifest.releaseId !== targetId || (targetSha && manifest.sha256 !== targetSha)) return null;
    const d = (manifest.deltaPackages || []).find(d => d.channel === channel && d.targetReleaseId === targetId &&
        d.targetSha256 === manifest.sha256 && d.baseReleaseId === baseId && d.patchSha256 === patchSha);
    if (!d) return null;
    const [target,base] = await Promise.all([release(env,targetId),release(env,baseId)]);
    if (!eligible(base,target) || target.status !== 'published' || target.sha256 !== d.targetSha256 ||
        base.sha256 !== d.baseSha256) return null;
    const obj = await env.DB.prepare('SELECT * FROM release_delta_objects WHERE target_release_id=? AND base_release_id=?')
        .bind(targetId,baseId).first();
    return obj && obj.verified_at > 0 && obj.channel === channel && obj.target_sha256 === d.targetSha256 && obj.base_sha256 === d.baseSha256 &&
        obj.patch_sha256 === d.patchSha256 && obj.patch_size_bytes === d.patchSizeBytes ? obj : null;
}

async function streamDelta(req,env,obj) {
    const size = obj.patch_size_bytes;
    let offset=0, length=size, status=200;
    const range = req.headers.get('Range');
    if (range) {
        const m=/^bytes=(\d+)-(\d*)$/.exec(range.trim());
        const start=m?Number(m[1]):-1;
        const end=m?(m[2]?Math.min(Number(m[2]),size-1):size-1):-1;
        if (!m || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start<0 || start>=size || end<start)
            return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
        offset=start; length=end-start+1; status=206;
    }
    const headers = {'Content-Type':'application/octet-stream','Content-Length':String(length),
        'Accept-Ranges':'bytes','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    if (status === 206) headers['Content-Range'] = `bytes ${offset}-${offset+length-1}/${size}`;
    if (req.method === 'HEAD') {
        const head = await env.LOGS_BUCKET.head(obj.r2_key);
        if (!head || head.size !== size) return json({error:'delta_object_missing'},404);
        return new Response(null,{status,headers});
    }
    const asset = await env.LOGS_BUCKET.get(obj.r2_key,status===206?{range:{offset,length}}:undefined);
    if (!asset) return json({error:'delta_object_missing'},404);
    return new Response(asset.body,{status,headers});
}

export async function downloadStableDelta(req,env,targetId,baseId,patchSha) {
    if (!ID.test(targetId) || !ID.test(baseId) || !HEX.test(patchSha)) return json({error:'delta_not_found'},404);
    const obj = await currentDescriptor(env,'stable',targetId,baseId,patchSha).catch(()=>null);
    return obj ? streamDelta(req,env,obj) : json({error:'delta_not_found'},404);
}

export async function downloadPrivateDelta(req,env,url) {
    const claims = await verified(url.searchParams.get('token') || '',env.FEEDBACK_ADMIN_TOKEN);
    if (!claims || claims.kind !== 'beta_delta' || !claims.deviceId || !ID.test(claims.targetReleaseId) ||
        !ID.test(claims.baseReleaseId) || !HEX.test(claims.targetSha256) || !HEX.test(claims.patchSha256))
        return json({error:'beta_download_ticket_invalid_or_expired'},401);
    const device = await env.DB.prepare('SELECT status, expires_at FROM beta_devices WHERE id=?').bind(claims.deviceId).first();
    if (!device || device.status !== 'active' || (device.expires_at > 0 && device.expires_at <= Date.now()))
        return json({error:'beta_device_not_authorized'},403);
    const obj = await currentDescriptor(env,'private_beta',claims.targetReleaseId,claims.baseReleaseId,
        claims.patchSha256,claims.targetSha256).catch(()=>null);
    return obj ? streamDelta(req,env,obj) : json({error:'delta_not_found'},404);
}



// Retain patch objects for the newest two published targets per channel; the active
// policy and all draft/review candidates are protected. Full APK retention is untouched.
export async function pruneRetiredDeltas(env,channel) {
    if (!['stable','private_beta'].includes(channel)) return;
    try {
        const rows=(await env.DB.prepare(`SELECT d.target_release_id,d.base_release_id,d.r2_key FROM release_delta_objects d
            JOIN releases t ON t.id=d.target_release_id
            WHERE d.channel=? AND t.status IN ('published','withdrawn')
              AND d.target_release_id NOT IN(SELECT release_id FROM update_policies WHERE channel=?)
              AND d.target_release_id NOT IN(SELECT id FROM releases WHERE channel=? AND status='published'
                   ORDER BY version_code DESC LIMIT 2)
            LIMIT 20`).bind(channel,channel,channel).all()).results || [];
        for (const row of rows) {
            if (!row.r2_key.startsWith(`release-deltas/${channel}/`)) continue;
            await env.LOGS_BUCKET.delete(row.r2_key);
            await env.DB.prepare('DELETE FROM release_delta_objects WHERE target_release_id=? AND base_release_id=? AND r2_key=?')
                .bind(row.target_release_id,row.base_release_id,row.r2_key).run();
        }
    } catch { /* Optional storage maintenance must not affect published APK. */ }
}
