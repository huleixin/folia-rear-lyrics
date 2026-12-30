import { LEGACY_RECOVERY_SEED_REVISION,  authenticateProDevice, authenticatedProEntitlementSnapshot, paidDeviceBindingEligible, verifyDevicePopSignature, hashProSecret } from './proCards.mjs';
import { json, hash, rate, ipKey } from './security.mjs';

const PREFIX = '/api/pro/device-binding/';
const RESTORE_COOLDOWN_MS=90000;
const DENIED = () => json({ok:false,code:'device_restore_unavailable'},403);
const LIMIT = (seconds=900) => json({ok:false,code:'rate_limit',retryAfterSeconds:seconds},429);
const hex = /^[0-9a-f]{64}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const encoder = new TextEncoder();
async function hmac(env, purpose, text) {
    const secret=String(env.PRO_CARD_PEPPER || env.FEEDBACK_ADMIN_TOKEN || '');
    if (secret.length<24) return null;
    const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const sig=new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(`tingyu-mobile-device-${purpose}-v1:${text}`)));
    return Array.from(sig,b=>b.toString(16).padStart(2,'0')).join('');
}
const validDigest = value => typeof value==='string' && hex.test(value) && !/^([0-9a-f])\1{63}$/.test(value);
async function input(req) {
    try { const raw=await req.text();if(raw.length>4096)return null; const data=JSON.parse(raw); return {raw,data}; } catch{return null;}
}
async function verified(req,env,action) {
    const v=await input(req);if(!v)return null;
    const auth=await authenticateProDevice(req,env,PREFIX+action,v.raw);
    if(!auth.ok)return null;
    return {auth,data:v.data};
}
export async function enrollDeviceBinding(req,env) {
    const v=await verified(req,env,'enroll');if(!v)return DENIED();
    const {auth,data}=v;
    if(!validDigest(data.deviceScopeHash)||data.consent!==true||data.product!=='tingyu_android')return DENIED();
    if(!await paidDeviceBindingEligible(env,auth.account,auth.now))return DENIED();
    const scope=await hmac(env,'scope',data.deviceScopeHash);if(!scope)return DENIED();
    // 0019 deliberately introduced the revision table without backfilling legacy accounts.
    // Seed only after existing paid entitlement + PoP, and only while that exact account's
    // original recovery verifier and active device token still match. Never rotate the verifier.
    let rev=(await env.DB.prepare('SELECT revision FROM pro_recovery_state WHERE account_id=?').bind(auth.account.id).first())?.revision;
    if (!rev && data.legacySeedSupported===true) {
        await env.DB.prepare(`INSERT OR IGNORE INTO pro_recovery_state(account_id,revision)
          SELECT a.id,? FROM pro_accounts a JOIN pro_devices d ON d.account_id=a.id
          WHERE a.id=? AND a.status='active' AND a.recovery_code_hash=? AND length(a.recovery_code_hash)>0
          AND d.id=? AND d.status='active' AND d.token_hash=?
          AND NOT EXISTS(SELECT 1 FROM pro_device_auto_restored t WHERE t.device_id=d.id AND t.token_hash=d.token_hash)`)
          .bind(LEGACY_RECOVERY_SEED_REVISION,auth.account.id,auth.account.recovery_code_hash,auth.device.id,auth.device.token_hash).run();
        rev=(await env.DB.prepare('SELECT revision FROM pro_recovery_state WHERE account_id=?').bind(auth.account.id).first())?.revision;
    }
    if(!rev)return DENIED();
    const reply=()=>json({ok:true,bindingEnabled:true,recoveryRevision:rev===LEGACY_RECOVERY_SEED_REVISION && data.legacySeedSupported!==true ? null : rev,recoveryRevisionLegacySeed:rev===LEGACY_RECOVERY_SEED_REVISION && data.legacySeedSupported===true});
    // Cannot create a second association from an automatically restored credential. A matching existing
    // enrollment is allowed to remain active without writing anything (including its restore quota).
    const old=await env.DB.prepare('SELECT * FROM pro_device_bindings WHERE device_id=?').bind(auth.device.id).first();
    if(old?.scope_hash===scope && old.account_id===auth.account.id && old.token_hash===auth.device.token_hash && old.recovery_revision===rev)return reply();
    try {
        const res=await env.DB.prepare(`INSERT INTO pro_device_bindings(device_id,account_id,scope_hash,recovery_revision,token_hash)
            SELECT d.id,d.account_id,?,?,d.token_hash FROM pro_devices d JOIN pro_recovery_state r ON r.account_id=d.account_id
            WHERE d.id=? AND d.account_id=? AND d.status='active' AND d.token_hash=? AND r.revision=?
            AND NOT EXISTS(SELECT 1 FROM pro_device_auto_restored t WHERE t.device_id=d.id AND t.token_hash=d.token_hash)
            ON CONFLICT(device_id) DO UPDATE SET scope_hash=excluded.scope_hash,account_id=excluded.account_id,
            recovery_revision=excluded.recovery_revision,token_hash=excluded.token_hash,last_restore_at=0
            WHERE pro_device_bindings.token_hash<>excluded.token_hash OR pro_device_bindings.recovery_revision<>excluded.recovery_revision`)
            .bind(scope,rev,auth.device.id,auth.account.id,auth.device.token_hash,rev).run();
        return res.meta.changes===1?reply():DENIED();
    }catch{return DENIED();}
}
export async function disableDeviceBinding(req,env) {
    const v=await verified(req,env,'disable');if(!v)return DENIED();
    const {auth}=v;
    await env.DB.prepare('DELETE FROM pro_device_bindings WHERE device_id=? AND account_id=? AND token_hash=?').bind(auth.device.id,auth.account.id,auth.device.token_hash).run();
    return json({ok:true,bindingEnabled:false});
}
export async function restoreDeviceBinding(req,env) {
    const ip=await ipKey(req,env), now=Date.now(), bucket=Math.floor(now/900000);
    if(!await rate(env,`pro-device-restore-ip:${ip}:${bucket}`,60,1800000))return LIMIT();
    const v=await input(req);if(!v)return DENIED();
    const d=v.data||{};
    if(d.product!=='tingyu_android'||!validDigest(d.deviceScopeHash)||!uuid.test(d.installId||'')||!uuid.test(d.requestId||'')||typeof d.publicKeySpki!=='string'||d.publicKeySpki.length>256||!Number.isSafeInteger(d.timestamp)||Math.abs(now-d.timestamp)>300000)return DENIED();
    if(!await verifyDevicePopSignature(d.publicKeySpki,String(d.proof||''),`mobile-device-restore|${d.deviceScopeHash}|${d.installId}|${d.requestId}|${d.timestamp}`))return DENIED();
    const scope=await hmac(env,'scope',d.deviceScopeHash);if(!scope)return DENIED();
    if(!await rate(env,`pro-device-restore-scope:${scope}:${bucket}`,4,1800000))return LIMIT();
    const token=await hmac(env,'restore-token',JSON.stringify([scope,d.installId,d.publicKeySpki,d.requestId]));if(!token)return DENIED();
    const tokenHash=await hash(token), installHash=await hashProSecret(env,'install',d.installId);
    const binding=await env.DB.prepare('SELECT * FROM pro_device_bindings WHERE scope_hash=?').bind(scope).first();if(!binding)return DENIED();
    const account=await env.DB.prepare("SELECT * FROM pro_accounts WHERE id=? AND status='active'").bind(binding.account_id).first();
    const device=await env.DB.prepare("SELECT * FROM pro_devices WHERE id=? AND account_id=? AND status='active'").bind(binding.device_id,binding.account_id).first();
    const rev=(await env.DB.prepare('SELECT revision FROM pro_recovery_state WHERE account_id=?').bind(binding.account_id).first())?.revision;
    if(!device||device.token_hash!==binding.token_hash||rev!==binding.recovery_revision||!account||!await paidDeviceBindingEligible(env,account,now))return DENIED();
    const reply=async()=>json({ok:true,deviceToken:token,recoveryRevision:rev,bindingEnabled:true,autoRestored:true,entitlement:await authenticatedProEntitlementSnapshot(env,account,now)});
    // Identical authenticated retry after a lost response; never returns a recovery code.
    if(device.token_hash===tokenHash && device.install_id_hash===installHash && device.public_key_spki===d.publicKeySpki && now-binding.last_restore_at<600000)return reply();
    if(device.install_id_hash===installHash)return DENIED();
    if(binding.last_restore_at>now-RESTORE_COOLDOWN_MS)return LIMIT(Math.ceil((binding.last_restore_at+RESTORE_COOLDOWN_MS-now)/1000));
    // Strictly replace only the previous active slot; do not add seats or rotate account recovery code.
    const update=env.DB.prepare(`UPDATE pro_devices SET install_id_hash=?,token_hash=?,public_key_spki=?,last_verified_at=?
        WHERE id=? AND account_id=? AND status='active' AND token_hash=? AND install_id_hash<>?
        AND NOT EXISTS(SELECT 1 FROM pro_devices WHERE install_id_hash=?)
        AND EXISTS(SELECT 1 FROM pro_device_bindings b JOIN pro_recovery_state r ON r.account_id=b.account_id
          WHERE b.device_id=pro_devices.id AND b.account_id=pro_devices.account_id AND b.token_hash=pro_devices.token_hash
          AND b.scope_hash=? AND r.revision=b.recovery_revision AND b.last_restore_at<?)
        AND EXISTS(SELECT 1 FROM pro_accounts a WHERE a.id=pro_devices.account_id AND a.status='active' AND a.updated_at=?)`)
        .bind(installHash,tokenHash,d.publicKeySpki,now,device.id,account.id,device.token_hash,installHash,installHash,scope,now-RESTORE_COOLDOWN_MS,account.updated_at);
    try {
      const result=await env.DB.batch([update,
        env.DB.prepare('INSERT INTO pro_device_auto_restored(device_id,token_hash) SELECT ?,? WHERE changes()=1 ON CONFLICT(device_id) DO UPDATE SET token_hash=excluded.token_hash').bind(device.id,tokenHash),
        env.DB.prepare('UPDATE pro_device_bindings SET token_hash=?,last_restore_at=? WHERE device_id=? AND token_hash=? AND changes()=1').bind(tokenHash,now,device.id,device.token_hash),
        env.DB.prepare("INSERT INTO pro_recovery_audit(id,account_id,action,result,reason,created_at) SELECT ?,?,'recover','success','same_device_convenience',? WHERE changes()=1").bind(crypto.randomUUID(),account.id,now)]);
      if(result[0]?.meta?.changes!==1)return DENIED();
      return reply();
    } catch{return DENIED();}
}
