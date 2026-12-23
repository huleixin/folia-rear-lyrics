import { DatabaseSync } from 'node:sqlite';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, realpathSync, readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join } from 'node:path';

export const SKUS = Object.freeze({
  'test-pro-month': [30, 390, 1],
  'test-pro-year': [365, 1990, 2],
  'test-pro-lifetime': [null, 3990, 3],
});
export const PRO_CAPABILITIES = Object.freeze(['audio_pro','hifi_pro','rear_quality_pro','smart_stage','stage_rhythm',
  'random_pool_plus','stage_tuning','stage_presets','stage_director']);
const HISTORICAL = Object.freeze({
  full_pro: PRO_CAPABILITIES, audio_pro: ['audio_pro'], hifi_pro: ['hifi_pro'], rear_quality_pro: ['rear_quality_pro'],
  stage_pro: ['smart_stage','stage_rhythm','random_pool_plus','stage_tuning','stage_presets','stage_director'],
});
const DAY = 86_400_000;
const marker = 'tingyu-pro-local-fixtures-v1';
const fixtureId = /^(fixture|test)-[a-z0-9][a-z0-9_-]{0,87}$/i;
const dbName = 'tingyu-pro-sandbox.sqlite';
const seller = 'fixture-afdian';
const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
export class LedgerError extends Error {
  constructor(code, message = code) { super(message); this.code = code; }
}
const fail = code => { throw new LedgerError(code); };
const digest = text => createHash('sha256').update(text).digest('hex');
const safeId = (x, code = 'synthetic_identifier_required') => {
  if (typeof x !== 'string' || !fixtureId.test(x)) fail(code);
  return x;
};
const boundedText = (x, limit, code) => {
  if (typeof x !== 'string' || x.length > limit || /[\u0000-\u001f\u007f]/.test(x)) fail(code);
  return x;
};
const integer = (x, min, max, code) => { if (!Number.isSafeInteger(x) || x < min || x > max) fail(code); return x; };
const cardPattern = /^TYP-SBX-[A-Za-z0-9_-]{22}$/;
const recoveryPattern = /^TYR-SBX-[A-Za-z0-9_-]{24}$/;
const productView = row => row && ({
  sku: row.sku, durationDays: row.duration_days, priceCents: row.price_cents, state: row.state,
  sortOrder: row.sort_order, mappingDraft: row.mapping_draft ?? '', revision: row.revision,
});

function openDatabase(dbPath) {
  if (dbPath === ':memory:') return new DatabaseSync(dbPath);
  // Never use a configurable production connection or even open candidate files with another basename.
  if (typeof dbPath !== 'string' || !isAbsolute(dbPath) || basename(dbPath) !== dbName) fail('sandbox_database_required');
  const realDir = realpathSync(dirname(dbPath));
  if (realDir.toLowerCase() !== dirname(dbPath).toLowerCase()) fail('sandbox_database_required');
  const path = join(realDir, dbName);
  const exists = existsSync(path);
  if (exists && (!lstatSync(path).isFile() || lstatSync(path).nlink !== 1)) fail('sandbox_database_required');
  if (exists) {
    const probe = new DatabaseSync(path, { readOnly: true });
    try {
      const own = probe.prepare("SELECT marker FROM sandbox_meta WHERE singleton=1").get();
      if (own?.marker !== marker) fail('foreign_database');
    } catch { fail('foreign_database'); }
    finally { probe.close(); }
  }
  return new DatabaseSync(path);
}

export function openLedger({dbPath=':memory:',now=Date.now,recoverySecret=randomBytes(32)}={}) {
  if (!Buffer.isBuffer(recoverySecret) || recoverySecret.length < 32) fail('sandbox_recovery_key_required');
  const db = openDatabase(dbPath);
  const q = (sql, ...values) => db.prepare(sql).get(...values);
  const all = (sql, ...values) => db.prepare(sql).all(...values);
  const run = (sql, ...values) => db.prepare(sql).run(...values);
  db.exec('PRAGMA busy_timeout=2500;');
  db.exec(schema);
  function tx(body) {
    db.exec('BEGIN IMMEDIATE');
    try { const result=body(); db.exec('COMMIT'); return result; }
    catch(error) { db.exec('ROLLBACK'); throw error; }
  }
  const at = () => integer(now(),0,Date.UTC(9999,0,1),'invalid_server_time');
  const audit = (time, actor, operation, resource) =>
    run('INSERT INTO audit_log(happened_at,actor,operation,resource_id) VALUES(?,?,?,?)',
      time,safeId(actor),operation,resource);
  const product = sku => {
    if (!Object.hasOwn(SKUS,sku)) fail('unknown_sku');
    return q('SELECT * FROM products WHERE sku=?',sku);
  };
  const history = (sku,time) => {
    const p = productView(product(sku));
    run('INSERT INTO product_history VALUES(?,?,?,?)',sku,p.revision,JSON.stringify(p),time);
    return p;
  };
  tx(() => {
    for(const [sku,[days,cents,sort]] of Object.entries(SKUS)) {
      if(run("INSERT OR IGNORE INTO products VALUES(?,?,?,'preview',?,NULL,1)",sku,days,cents,sort).changes)
        history(sku,at());
    }
    // Refresh old untouched local defaults once; keep operator edits, their history and all existing grants.
    for (const [sku, oldPrice] of [['test-pro-year',1490],['test-pro-lifetime',2490]]) {
      if (run("UPDATE products SET price_cents=?,revision=revision+1 WHERE sku=? AND price_cents=? AND revision=1 AND state='preview' AND mapping_draft IS NULL",
        SKUS[sku][1],sku,oldPrice).changes) history(sku,at());
    }
  });

  function saveProduct({sku,priceCents,state,sortOrder,mappingDraft=''},actor='fixture-admin') {
    return tx(() => {
      product(sku);
      integer(priceCents,1,1_000_000,'invalid_price');
      integer(sortOrder,0,999,'invalid_sort');
      if(!['preview','enabled','disabled'].includes(state)) fail('invalid_product_state');
      if(mappingDraft && (typeof mappingDraft!=='string' || !/^fixture-afdian-[a-zA-Z0-9_-]{1,80}$/.test(mappingDraft)))
        fail('fixture_mapping_required');
      if(mappingDraft && q('SELECT sku FROM products WHERE mapping_draft=? AND sku<>?',mappingDraft,sku)) fail('duplicate_mapping');
      const time=at();
      run('UPDATE products SET price_cents=?,state=?,sort_order=?,mapping_draft=?,revision=revision+1 WHERE sku=?',
        priceCents,state,sortOrder,mappingDraft||null,sku);
      audit(time,actor,'catalog_save',sku);
      return history(sku,time);
    });
  }
  function productHistory(sku) {
    product(sku);
    return all('SELECT json,saved_at FROM product_history WHERE sku=? ORDER BY revision DESC',sku)
      .map(row=>({...JSON.parse(row.json),savedAt:row.saved_at}));
  }
  function restoreProduct({sku,revision},actor='fixture-admin') {
    product(sku);
    integer(revision,1,1_000_000,'invalid_revision');
    const row=q('SELECT json FROM product_history WHERE sku=? AND revision=?',sku,revision);
    if(!row) fail('unknown_revision');
    // A rollback restores draft metadata only; its state must be explicitly re-enabled for simulated checkout.
    const original=JSON.parse(row.json);
    return saveProduct({...original,state:'preview'},actor);
  }
  function issue(sku,time,note,actor,order=null,owner=null) {
    const p=product(sku);
    if(p.state==='disabled') fail('product_disabled');
    boundedText(note,160,'invalid_note');
    if(/TY[PR]-SBX-[a-z0-9_-]{10,}/i.test(note)) fail('credential_in_note');
    const cardId=randomUUID(), card='TYP-SBX-'+randomBytes(16).toString('base64url');
    run('INSERT INTO cards(id,token_hash,sku,order_id,owner,note,issued_at) VALUES(?,?,?,?,?,?,?)',
      cardId,digest(card),sku,order,owner,note,time);
    audit(time,actor,'card_issue',cardId);
    return {cardId,card,sku,status:'available'};
  }
  function issueCard({sku,note=''},actor='fixture-admin') { return tx(()=>issue(sku,at(),note,actor)); }
  function cardView(c) {
    return {cardId:c.id,sku:c.sku,status:c.voided_at!==null?'voided':c.used_at!==null?'redeemed':'available',
      issuedAt:c.issued_at,usedAt:c.used_at,note:c.note,orderId:c.order_id};
  }
  function voidCard({cardId},actor='fixture-admin') {
    if(typeof cardId!=='string'||!/^[a-f0-9-]{36}$/.test(cardId)) fail('unknown_card');
    return tx(()=>{
      const old=q('SELECT * FROM cards WHERE id=?',cardId);
      if(!old) fail('unknown_card');
      if(old.used_at!==null) fail('card_redeemed_refund_source_only');
      const time=at();
      if(old.voided_at===null) {
        run('UPDATE cards SET voided_at=? WHERE id=?',time,cardId);
        audit(time,actor,'card_void',cardId);
      }
      return cardView(q('SELECT * FROM cards WHERE id=?',cardId));
    });
  }

  function sourceViews(subject,time) {
    let expiry=0;
    return all('SELECT * FROM grant_sources WHERE subject=? AND starts_at<=? ORDER BY starts_at,rowid',subject,time).map(r=>{
      const permanent=r.duration_ms===null&&r.legacy_expires_at===null;
      let end=r.legacy_expires_at;
      if (r.duration_ms!==null) {
        end=Math.max(expiry,r.starts_at)+r.duration_ms;
        if(r.revoked_at===null) expiry=end; // Recompute only future availability; keep the source audit trail.
      }
      return {id:r.id,kind:r.kind,startsAt:r.starts_at,expiresAt:end,permanent,
        active:r.revoked_at===null && (permanent || end>time),revokedAt:r.revoked_at,
        capabilities:JSON.parse(r.capabilities),orderId:r.order_id??r.paid_order_id,
        paidCents:r.paid_cents,qualifies:r.qualifies===1,quoteReview:r.qualifies===-1};
    });
  }
  function entitlements(subject,time=at()) {
    safeId(subject);
    const sources=sourceViews(subject,time), map=new Map();
    for(const grant of sources.filter(s=>s.active)) for(const id of grant.capabilities) {
      const old=map.get(id);
      if(!old||(!old.permanent&&(grant.permanent||grant.expiresAt>old.expiresAt)))
        map.set(id,{id,expiresAt:grant.expiresAt,permanent:grant.permanent});
    }
    const whole=sources.filter(s=>s.kind==='unified_pro'||s.kind==='legacy_full_pro');
    const permanent=whole.some(s=>s.active&&s.permanent);
    const valid=whole.filter(s=>s.active&&!s.permanent);
    const expiresAt=permanent?null:valid.length?Math.max(...valid.map(s=>s.expiresAt)):null;
    return {subject,status:permanent?'permanent':expiresAt!==null?'active':map.size?'partial':whole.length?'expired':'none',
      expiresAt,permanent,capabilities:[...map.values()],sources};
  }
  function idempotence(op,id,who,fingerprint) {
    safeId(id,'fixture_request_required'); safeId(who);
    const previous=q('SELECT resource_id,fingerprint FROM requests WHERE op=? AND id=? AND who=?',op,id,who);
    if(previous && previous.fingerprint!==fingerprint) fail('idempotency_conflict');
    return previous;
  }
  function remember(op,id,who,fingerprint,resource) {
    run('INSERT INTO requests VALUES(?,?,?,?,?)',op,id,who,fingerprint,resource);
  }
  function bind(subject,deviceId,time) {
    const existing=q('SELECT device_id FROM bindings WHERE subject=?',subject);
    if(existing && existing.device_id!==deviceId) fail('detach_previous_device');
    if(!existing) run('INSERT INTO bindings VALUES(?,?,?)',subject,deviceId,time);
  }
  function redeem({card,subject,deviceId,requestId}) {
    safeId(subject); safeId(deviceId);
    if(typeof card!=='string' || !cardPattern.test(card.trim())) fail('sandbox_card_required');
    const hash=digest(card.trim());
    const fingerprint=digest(deviceId+':'+hash);
    return tx(()=>{
      const repeat=idempotence('redeem',requestId,subject,fingerprint);
      const time=at();
      if(repeat) return {...entitlements(subject,time),idempotent:true};
      const one=q('SELECT * FROM cards WHERE token_hash=?',hash);
      if(!one||one.voided_at!==null||(one.owner&&one.owner!==subject)) fail('card_unavailable');
      if(one.used_at!==null) fail('card_already_redeemed');
      const current=entitlements(subject,time);
      if(current.permanent) fail('already_permanent');
      if(current.capabilities.length===0)
        run('DELETE FROM bindings WHERE subject=? AND device_id<>?',subject,deviceId);
      bind(subject,deviceId,time);
      const p=product(one.sku), duration=p.duration_days===null?null:p.duration_days*DAY;
      run('UPDATE cards SET used_by=?,used_at=? WHERE id=?',subject,time,one.id);
      run(`INSERT INTO grant_sources(id,subject,kind,capabilities,starts_at,duration_ms,card_id,order_id)
           VALUES(?,?,'unified_pro',?,?,?,?,?)`,
        one.id,subject,JSON.stringify(PRO_CAPABILITIES),time,duration,one.id,one.order_id);
      remember('redeem',requestId,subject,fingerprint,one.id);
      audit(time,subject,'redeem',one.id);
      return {...entitlements(subject,time),idempotent:false};
    });
  }
  const recoveryCode = id => 'TYR-SBX-'+createHmac('sha256',recoverySecret).update(marker+':'+id).digest('base64url').slice(0,24);
  function unbind({subject,deviceId,requestId}) {
    safeId(subject); safeId(deviceId);
    const fingerprint=digest(deviceId);
    return tx(()=>{
      const time=at(), repeat=idempotence('unbind',requestId,subject,fingerprint);
      if(repeat) {
        const recovery=q('SELECT * FROM recoveries WHERE id=?',repeat.resource_id);
        const secret=recoveryCode(repeat.resource_id);
        if(!recovery||recovery.code_hash!==digest(secret)||recovery.consumed_at!==null||
          recovery.invalidated_at!==null||recovery.expires_at<=time) fail('recovery_not_available');
        return {released:true,recoveryCode:secret,expiresAt:recovery.expires_at,idempotent:true};
      }
      if(q('SELECT device_id FROM bindings WHERE subject=?',subject)?.device_id!==deviceId) fail('not_bound');
      if(!entitlements(subject,time).capabilities.length) fail('no_active_entitlement');
      const id=randomUUID(), secret=recoveryCode(id), expiresAt=time+DAY*30;
      run('UPDATE recoveries SET invalidated_at=? WHERE subject=? AND consumed_at IS NULL AND invalidated_at IS NULL',time,subject);
      run('DELETE FROM bindings WHERE subject=?',subject);
      run('INSERT INTO recoveries(id,subject,code_hash,issued_at,expires_at) VALUES(?,?,?,?,?)',id,subject,digest(secret),time,expiresAt);
      remember('unbind',requestId,subject,fingerprint,id);
      audit(time,subject,'unbind',id);
      return {released:true,recoveryCode:secret,expiresAt,idempotent:false};
    });
  }
  function recover({code,deviceId,requestId,subject}) {
    safeId(deviceId);
    if(typeof code!=='string' || !recoveryPattern.test(code.trim())) fail('sandbox_recovery_required');
    const hash=digest(code.trim());
    return tx(()=>{
      const time=at(), row=q('SELECT * FROM recoveries WHERE code_hash=?',hash);
      if(!row || (subject!==undefined&&safeId(subject)!==row.subject)) fail('recovery_unavailable');
      const fingerprint=digest(deviceId+':'+hash);
      const previous=idempotence('recover',requestId,row.subject,fingerprint);
      if(previous) return {...entitlements(row.subject,time),idempotent:true};
      if(row.consumed_at!==null||row.invalidated_at!==null||row.expires_at<=time) fail('recovery_unavailable');
      if(!entitlements(row.subject,time).capabilities.length) fail('no_active_entitlement');
      bind(row.subject,deviceId,time);
      run('UPDATE recoveries SET consumed_at=? WHERE id=?',time,row.id);
      remember('recover',requestId,row.subject,fingerprint,row.id);
      audit(time,row.subject,'recover',row.id);
      return {...entitlements(row.subject,time),idempotent:false};
    });
  }

  function simulateOrder({eventId,orderId,subject,platform,sku,amountCents,status,createdAt}) {
    safeId(eventId); safeId(orderId); safeId(subject);
    if(platform!==seller) fail('fixture_platform_required');
    if(!['pending','paid','refunded'].includes(status)) fail('invalid_order_status');
    integer(amountCents,1,1_000_000,'invalid_price');
    integer(createdAt,0,Date.UTC(9999,0,1),'invalid_order_time');
    const fingerprint=digest(JSON.stringify([orderId,subject,platform,sku,amountCents,status,createdAt]));
    return tx(()=>{
      const time=at(); if(createdAt>time+60_000) fail('future_order');
      const p=product(sku);
      const repeat=q('SELECT fingerprint FROM order_events WHERE id=?',eventId);
      if(repeat){
        if(repeat.fingerprint!==fingerprint) fail('event_conflict');
        const old=q('SELECT status FROM orders WHERE id=?',orderId);
        return {orderId,status:old?.status,idempotent:true};
      }
      const existing=q('SELECT * FROM orders WHERE id=?',orderId);
      if(existing&&(existing.sku!==sku||existing.cents!==amountCents||existing.subject!==subject)) fail('order_conflict');
      if(!existing&&p.price_cents!==amountCents) fail('amount_mismatch');
      if(status==='paid'&&(!existing||existing.status==='pending')&&p.state!=='enabled') fail('sandbox_checkout_disabled');
      run('INSERT INTO order_events VALUES(?,?,?)',eventId,orderId,fingerprint);
      if(!existing) run('INSERT INTO orders VALUES(?,?,?,?,?,?)',orderId,subject,sku,amountCents,status,createdAt);
      if(existing&&existing.status===status || existing?.status==='refunded' || (existing?.status==='paid'&&status==='pending'))
        return {orderId,status:existing.status,idempotent:true};
      if(existing) run('UPDATE orders SET status=? WHERE id=?',status,orderId);
      if(status==='paid'){
        // Only deterministic authenticated fixture callbacks invoke this. Plaintext goes to the first response only.
        const result=issue(sku,time,'fixture callback','fixture-callback',orderId,subject);
        return {...result,orderId,status:'paid',issued:true};
      }
      if(status==='refunded'){
        run('UPDATE cards SET voided_at=? WHERE order_id=? AND voided_at IS NULL',time,orderId);
        run('UPDATE grant_sources SET revoked_at=? WHERE order_id=? AND revoked_at IS NULL',time,orderId);
        audit(time,'fixture-callback','refund',orderId);
      }
      return {orderId,status,issued:false};
    });
  }
  function addHistoricalFixture({id,subject,kind,expiresAt=null,startsAt, paidOrderId=null, paidCents=null,
    paid=false, refunded=false, verifiedSameBuyer=false, product='android', gift=false, fixtureTest=false},
    actor='fixture-admin') {
    safeId(id); safeId(subject);
    if(product!=='android'||!Object.hasOwn(HISTORICAL,kind)) fail('historical_mobile_fixture_required');
    const time=at(), start=startsAt??time;
    integer(start,0,time,'invalid_historical_date');
    if(fixtureTest===true&&expiresAt===null) fail('test_fixture_needs_expiry');
    if(expiresAt!==null) integer(expiresAt,start+1,Date.UTC(9999,0,1),'invalid_historical_date');
    if(kind==='stage_pro' && (fixtureTest!==true || paid===true || paidOrderId!==null ||
        paidCents!==null || expiresAt===null || expiresAt>start+7*DAY)) fail('stage_pro_test_fixture_only');
    if(paidOrderId!==null) safeId(paidOrderId);
    if(paidCents!==null) integer(paidCents,1,1_000_000,'invalid_price');
    const candidate=expiresAt===null && ['audio_pro','hifi_pro','rear_quality_pro'].includes(kind) &&
      refunded!==true && gift!==true && fixtureTest!==true;
    const qualifies=candidate && paid===true && verifiedSameBuyer===true &&
      typeof paidOrderId==='string' && Number.isSafeInteger(paidCents);
    return tx(()=>{
      if(q('SELECT id FROM grant_sources WHERE id=? OR paid_order_id=?',id,paidOrderId)) fail('duplicate_historical_source');
      run(`INSERT INTO grant_sources(id,subject,kind,capabilities,starts_at,legacy_expires_at,revoked_at,paid_order_id,paid_cents,qualifies)
           VALUES(?,?,?,?,?,?,?,?,?,?)`,
        id,subject,'legacy_'+kind,JSON.stringify(HISTORICAL[kind]),start,expiresAt,refunded===true?time:null,paidOrderId,paidCents,
        qualifies?1:candidate?-1:0);
      audit(time,actor,'historical_fixture',id);
      return entitlements(subject,time);
    });
  }
  function differenceQuote(subject) {
    const e=entitlements(subject);
    const sources=e.sources.filter(s=>s.active&&s.qualifies);
    const eligiblePaidCents=sources.reduce((sum,s)=>sum+s.paidCents,0);
    if(e.permanent) return {status:'already_permanent',eligiblePaidCents:0,differenceCents:0,sources:[]};
    const review=e.sources.some(s=>s.active&&s.quoteReview);
    const differenceCents=Math.max(0,product('test-pro-lifetime').price_cents-eligiblePaidCents);
    return {status:review?'manual_review':differenceCents===0?'eligible':'partial',
      eligiblePaidCents,differenceCents:review?null:differenceCents,sources};
  }

  return Object.freeze({
    listProducts:()=>all('SELECT * FROM products ORDER BY sort_order,sku').map(productView),saveProduct,
    productHistory,restoreProduct,
    listCards:({sku,status}={})=>all('SELECT * FROM cards ORDER BY issued_at DESC').map(cardView)
      .filter(c=>(!sku||c.sku===sku)&&(!status||c.status===status)),
    issueCard,voidCard,redeem,entitlements:subject=>entitlements(subject),unbind,recover,
    boundEntitlements:(subject,deviceId)=>{
      safeId(subject); safeId(deviceId);
      if(q('SELECT device_id FROM bindings WHERE subject=?',subject)?.device_id!==deviceId) fail('not_bound');
      return entitlements(subject);
    },
    simulateOrder,listOrders:()=>all('SELECT id AS orderId,sku,cents AS amountCents,status,created_at AS createdAt FROM orders ORDER BY created_at DESC'),
    addHistoricalFixture,differenceQuote,
    // This is not an AI quota service: there is no purchase, grant, debit, or token.
    // A synthetic baseline makes it possible to assert that every Pro operation leaves AI untouched.
    seedAiQuotaFixture:({subject,remaining})=>tx(()=>{
      safeId(subject); integer(remaining,0,1_000_000,'invalid_ai_fixture_quota');
      if(!run('INSERT OR IGNORE INTO ai_quota_fixtures VALUES(?,?)',subject,remaining).changes) fail('duplicate_ai_fixture');
      return remaining;
    }),
    readAiQuotaFixture:subject=>q('SELECT remaining FROM ai_quota_fixtures WHERE subject=?',safeId(subject))?.remaining??null,
    audit:()=>all('SELECT happened_at AS happenedAt,actor,operation,resource_id AS resourceId FROM audit_log ORDER BY id DESC LIMIT 300'),
    close:()=>db.close(),
  });
}
