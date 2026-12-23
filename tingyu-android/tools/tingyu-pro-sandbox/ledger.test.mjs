import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { openLedger, PRO_CAPABILITIES } from './ledger.mjs';
const day=86_400_000, start=1_850_000_000_000;
const month='test-pro-month',year='test-pro-year',permanent='test-pro-lifetime';
function setup(t) {
 let time=start;
 const l=openLedger({now:()=>time});
 t.after(()=>l.close());
 const issue=(sku)=>l.issueCard({sku}).card;
 const redeem=(card,id,subject='fixture-listener',deviceId='fixture-device')=>
   l.redeem({card,subject,deviceId,requestId:'fixture-'+id});
 const checkout=(over={})=>l.simulateOrder({
   eventId:'fixture-event',orderId:'fixture-order',subject:'fixture-listener',amountCents:390,
   status:'paid',platform:'fixture-afdian',sku:month,createdAt:start,...over,
 });
 const enable=(sku=month)=>l.saveProduct({...l.listProducts().find(x=>x.sku===sku),state:'enabled'});
 return {l,issue,redeem,checkout,enable,advance:dt=>{time+=dt}};
}
test('isolated catalog versions and rollback preserve no-payment preview',t=>{
 const {l,enable}=setup(t);
 assert.deepEqual(l.listProducts().map(s=>[s.durationDays,s.priceCents,s.state]),[[30,390,'preview'],[365,1990,'preview'],[null,3990,'preview']]);
 enable();
 const updated=l.saveProduct({...l.listProducts()[0],mappingDraft:'fixture-afdian-test-one',priceCents:400});
 assert.equal(updated.revision,3);
 assert.throws(()=>l.saveProduct({...l.listProducts()[1],mappingDraft:'fixture-afdian-test-one'}),{code:'duplicate_mapping'});
 const restored=l.restoreProduct({sku:month,revision:1});
 assert.equal(restored.priceCents,390);
 assert.equal(restored.state,'preview');
 assert.equal(l.productHistory(month).length,4);
});
test('server time, active stacking, renewal after lapse, all three capability sets match',t=>{
 const {l,issue,redeem,advance}=setup(t);
 const initial=redeem(issue(month),'first');
 assert.equal(initial.expiresAt,start+30*day);
 assert.deepEqual(initial.capabilities.map(x=>x.id),PRO_CAPABILITIES);
 advance(12*day);
 const stacked=redeem(issue(year),'second');
 assert.equal(stacked.expiresAt,start+395*day);
 advance(400*day);
 assert.equal(l.entitlements('fixture-listener').status,'expired');
 assert.equal(redeem(issue(month),'third').expiresAt,start+442*day);
 assert.deepEqual(redeem(issue(permanent),'fourth').capabilities.map(x=>x.id),PRO_CAPABILITIES);
 assert.equal(l.entitlements('fixture-listener').permanent,true);
 const extra=issue(month);
 assert.throws(()=>redeem(extra,'fifth'),{code:'already_permanent'});
 assert.equal(l.listCards({status:'available'}).length,1);
});
test('idempotent card redemption, concurrent-like replay, stale lease and request conflicts',t=>{
 const {l,issue,redeem}=setup(t);
 const c=issue(month);
 const first=redeem(c,'first');
 const second=redeem(c,'first');
 assert.equal(second.idempotent,true);
 assert.equal(first.expiresAt,second.expiresAt);
 assert.equal(second.sources.length,1);
 assert.throws(()=>redeem(c,'second'),{code:'card_already_redeemed'});
 assert.throws(()=>redeem(issue(month),'first'),{code:'idempotency_conflict'});
 assert.throws(()=>redeem(issue(month),'different-device','fixture-listener','fixture-device-2'),{code:'detach_previous_device'});
 assert.equal(l.listCards({status:'redeemed'}).length,1);
});
test('unbind and new-device recovery cannot consume on wrong account or extend duration',t=>{
 const {l,issue,redeem,advance}=setup(t);
 redeem(issue(year),'first');
 advance(10*day);
 const input={subject:'fixture-listener',deviceId:'fixture-device',requestId:'fixture-unbind'};
 const a=l.unbind(input);
 assert.match(a.recoveryCode,/^TYR-SBX-/);
 assert.equal(l.unbind(input).recoveryCode,a.recoveryCode);
 const b={code:a.recoveryCode,deviceId:'fixture-device-2',requestId:'fixture-recovery'};
 assert.throws(()=>l.recover({...b,subject:'fixture-stranger'}),{code:'recovery_unavailable'});
 assert.equal(l.recover({...b,subject:'fixture-listener'}).expiresAt,start+365*day);
 assert.equal(l.recover(b).idempotent,true);
 assert.throws(()=>l.recover({...b,requestId:'fixture-duplicate'}),{code:'recovery_unavailable'});
 assert.throws(()=>l.unbind(input),{code:'recovery_not_available'});
 assert.throws(()=>redeem(issue(month),'wrong-device'),{code:'detach_previous_device'});
 assert.ok(!JSON.stringify(l.audit()).includes(a.recoveryCode));
});
test('reject unknown cross-environment credentials before lookup and do not accept real IDs',t=>{
 const {l,redeem,checkout}=setup(t);
 assert.throws(()=>redeem('Tingyu-Production-Card','bad'),{code:'sandbox_card_required'});
 assert.throws(()=>l.recover({code:'not-fixture',deviceId:'fixture-device',requestId:'fixture-recovery'}),{code:'sandbox_recovery_required'});
 assert.throws(()=>l.entitlements('actual-user-132'),{code:'synthetic_identifier_required'});
 assert.throws(()=>checkout({platform:'afdian'}),{code:'fixture_platform_required'});
});
test('unpaid, wrong amount, duplicated and reordered callbacks never multiply fulfillment',t=>{
 const {l,checkout,enable}=setup(t);
 assert.equal(checkout({status:'pending'}).issued,false);
 assert.throws(()=>checkout({eventId:'fixture-pay'}),{code:'sandbox_checkout_disabled'});
 enable();
 assert.throws(()=>checkout({eventId:'fixture-wrong',orderId:'fixture-wrong-order',amountCents:391}),{code:'amount_mismatch'});
 assert.throws(()=>checkout({eventId:'fixture-pay',sku:'test-unknown'}),{code:'unknown_sku'});
 const first=checkout({eventId:'fixture-pay'});
 assert.match(first.card,/^TYP-SBX-/);
 assert.equal(checkout({eventId:'fixture-pay'}).card,undefined);
 assert.equal(checkout({eventId:'fixture-new-repeat'}).card,undefined);
 assert.throws(()=>checkout({eventId:'fixture-pay',amountCents:100}),{code:'event_conflict'});
 assert.equal(checkout({eventId:'fixture-late-pending',status:'pending'}).status,'paid');
 assert.equal(l.listCards().length,1);
 const dump=JSON.stringify([l.listCards(),l.listOrders(),l.audit()]);
 assert.ok(!dump.includes(first.card));
});
test('refund only its recorded source and reorder refunded before paid without resurrection',t=>{
 const {l,issue,redeem,checkout,enable,advance}=setup(t);
 enable();
 const order=checkout();
 redeem(order.card,'origin');
 advance(day);
 redeem(issue(month),'other');
 assert.equal(l.entitlements('fixture-listener').expiresAt,start+60*day);
 checkout({eventId:'fixture-refund',status:'refunded'});
 const e=l.entitlements('fixture-listener');
 assert.equal(e.sources.filter(x=>x.active).length,1);
 assert.equal(e.expiresAt,start+31*day);
 assert.equal(checkout({eventId:'fixture-pay-after-refund'}).card,undefined);
 const early={orderId:'fixture-refunded-before-paid',eventId:'fixture-early-refund',status:'refunded'};
 checkout(early);
 assert.equal(checkout({...early,eventId:'fixture-stale-pay',status:'paid'}).card,undefined);
 assert.equal(l.listCards().length,2);
});
test('scoped old feature union, combo lifetime, test/gift exclusions and audited quote examples',t=>{
 const {l,issue,redeem,advance}=setup(t);
 function legacy(id,kind,paidCents,meta={}) {
  return l.addHistoricalFixture({id:'fixture-'+id,subject:'fixture-listener',kind,paidCents,
    paidOrderId:'fixture-order-'+id,paid:true,verifiedSameBuyer:true,...meta});
 }
 legacy('audio','audio_pro',1290);
 assert.equal(l.differenceQuote('fixture-listener').differenceCents,2700);
 legacy('gift','rear_quality_pro',null,{gift:true,paid:false,paidOrderId:null});
 assert.equal(l.differenceQuote('fixture-listener').differenceCents,2700);
 legacy('hifi','hifi_pro',1690);
 assert.equal(l.differenceQuote('fixture-listener').differenceCents,1010);
 const current=l.listProducts().find(row=>row.sku===permanent);
 l.saveProduct({...current,priceCents:2900});
 assert.equal(l.differenceQuote('fixture-listener').status,'eligible');
 assert.equal(l.differenceQuote('fixture-listener').differenceCents,0);
 l.restoreProduct({sku:permanent,revision:1});
 assert.equal(l.differenceQuote('fixture-listener').differenceCents,1010);
 assert.throws(()=>legacy('copy','audio_pro',1290,{paidOrderId:'fixture-order-audio'}),{code:'duplicate_historical_source'});
 redeem(issue(month),'using-old');
 advance(31*day);
 assert.equal(l.entitlements('fixture-listener').status,'partial');
 assert.deepEqual(l.entitlements('fixture-listener').capabilities.map(x=>x.id),['audio_pro','rear_quality_pro','hifi_pro']);
 legacy('old-combo','full_pro',2490);
 assert.equal(l.differenceQuote('fixture-listener').status,'already_permanent');
 assert.equal(l.entitlements('fixture-listener').permanent,true);
});
test('history no payment inference, timed combo not lifetime, supplemental quote non-authorizing',t=>{
 const {l,advance}=setup(t);
 const add=(id,kind,meta)=>l.addHistoricalFixture({id:'fixture-'+id,subject:'fixture-listener',kind,...meta});
 add('old-time','full_pro',{expiresAt:start+3*day});
 assert.equal(l.entitlements('fixture-listener').permanent,false);
 add('old-unknown','hifi_pro',{paidCents:1690,paidOrderId:'fixture-unverified-order',paid:true});
 assert.equal(l.differenceQuote('fixture-listener').status,'manual_review');
 assert.equal(l.differenceQuote('fixture-listener').differenceCents,null);
 l.addHistoricalFixture({id:'fixture-no-payment-record',subject:'fixture-other',kind:'rear_quality_pro'});
 assert.equal(l.differenceQuote('fixture-other').status,'manual_review');
 advance(4*day);
 assert.equal(l.entitlements('fixture-listener').status,'partial');
 assert.throws(()=>add('drive','hifi_pro',{product:'drive'}),{code:'historical_mobile_fixture_required'});
 const cases=[['rear_quality_pro',390,3600],['hifi_pro',1690,2300]];
 for(const [kind,paidCents,want] of cases) {
   const subject='fixture-'+kind;
   l.addHistoricalFixture({id:'fixture-'+kind,subject,kind,paid:true,paidCents,
      verifiedSameBuyer:true,paidOrderId:'fixture-paid-'+kind});
   assert.equal(l.differenceQuote(subject).differenceCents,want);
 }
});
test('prior untouched disk prices upgrade but an operator edit is retained',t=>{
 const dir=mkdtempSync(join(tmpdir(),'tingyu-pro-fixture-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'tingyu-pro-sandbox.sqlite');
 const first=openLedger({dbPath:path,now:()=>start});
 first.saveProduct({...first.listProducts().find(row=>row.sku===permanent),priceCents:2490});
 first.close();
 const fixture=new DatabaseSync(path);
 fixture.exec("UPDATE products SET price_cents=1490 WHERE sku='test-pro-year'");
 fixture.close();
 const migrated=openLedger({dbPath:path,now:()=>start});
 assert.equal(migrated.listProducts().find(row=>row.sku===year).priceCents,1990);
 assert.equal(migrated.productHistory(year)[0].revision,2);
 assert.equal(migrated.listProducts().find(row=>row.sku===permanent).priceCents,2490);
 migrated.close();
 const restarted=openLedger({dbPath:path,now:()=>start});
 assert.equal(restarted.productHistory(year).length,2);
 restarted.close();
});
test('disk sandbox validates exact path marker, persists without exposing card credentials', t=>{
 const dir=mkdtempSync(join(tmpdir(),'tingyu-pro-fixture-')); t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const path=join(dir,'tingyu-pro-sandbox.sqlite');
 const first=openLedger({dbPath:path}); const c=first.issueCard({sku:month}); first.close();
 const second=openLedger({dbPath:path}); assert.equal(second.listCards()[0].cardId,c.cardId); second.close();
 assert.throws(()=>openLedger({dbPath:join(dir,'anything-else.sqlite')}),{code:'sandbox_database_required'});
 const otherDir=mkdtempSync(join(tmpdir(),'tingyu-pro-probe-')); t.after(()=>rmSync(otherDir,{recursive:true,force:true}));
 const other=join(otherDir,'tingyu-pro-sandbox.sqlite');
 const foreign=new DatabaseSync(other); foreign.exec('CREATE TABLE fixture(id TEXT)'); foreign.close();
 assert.throws(()=>openLedger({dbPath:other}),{code:'foreign_database'});
});
test('independent AI fixture and legacy source survive isolated grant, transfer and refund',t=>{
 const {l,issue,redeem,checkout,enable,advance}=setup(t);
 const subject='fixture-listener';
 l.seedAiQuotaFixture({subject,remaining:11});
 l.addHistoricalFixture({id:'fixture-legacy',subject,kind:'hifi_pro',paid:true,
   paidCents:1690,paidOrderId:'fixture-legacy-paid',verifiedSameBuyer:true});
 enable();
 const buy=checkout();
 redeem(buy.card,'grant');
 const {recoveryCode}=l.unbind({subject,deviceId:'fixture-device',requestId:'fixture-unbind'});
 l.recover({subject,deviceId:'fixture-device-2',requestId:'fixture-recover',code:recoveryCode});
 checkout({eventId:'fixture-refund',status:'refunded'});
 advance(90*day);
 const e=l.entitlements(subject);
 assert.equal(e.status,'partial');
 assert.deepEqual(e.capabilities.map(x=>x.id),['hifi_pro']);
 assert.equal(e.sources.find(s=>s.kind==='legacy_hifi_pro').active,true);
 assert.equal(e.sources.find(s=>s.kind==='unified_pro').active,false);
 assert.equal(l.readAiQuotaFixture(subject),11);
 assert.throws(()=>l.addHistoricalFixture({id:'fixture-old-test',subject,kind:'full_pro',fixtureTest:true}),{code:'test_fixture_needs_expiry'});
 assert.notEqual(l.listCards().find(c=>c.cardId===buy.cardId)?.status,'available');
 const card=issue(permanent);
 assert.throws(()=>l.issueCard({sku:month,note:card}),{code:'credential_in_note'});
});
test('historical Stage Pro only accepts test-only bounded fixtures and never contributes money or permanent Pro',t=>{
 const {l,advance,redeem,issue}=setup(t);
 const subject='fixture-listener';
 const stage={id:'fixture-old-stage',subject,kind:'stage_pro',expiresAt:start+7*day};
 assert.throws(()=>l.addHistoricalFixture(stage),{code:'stage_pro_test_fixture_only'});
 assert.throws(()=>l.addHistoricalFixture({...stage,fixtureTest:true,paid:true,paidCents:2490}),{code:'stage_pro_test_fixture_only'});
 assert.throws(()=>l.addHistoricalFixture({...stage,fixtureTest:true,expiresAt:start+8*day}),{code:'stage_pro_test_fixture_only'});
 const e=l.addHistoricalFixture({...stage,fixtureTest:true});
 assert.equal(e.status,'partial');
 assert.equal(e.permanent,false);
 assert.equal(e.capabilities.some(c=>c.id==='stage_director'),true);
 assert.equal(l.differenceQuote(subject).eligiblePaidCents,0);
 assert.equal(l.differenceQuote(subject).differenceCents,3990);
 assert.throws(()=>l.boundEntitlements(subject,'fixture-device'),{code:'not_bound'});
 redeem(issue(month),'bind-proof',subject);
 assert.equal(l.boundEntitlements(subject,'fixture-device').status,'active');
 assert.throws(()=>l.boundEntitlements(subject,'fixture-other-device'),{code:'not_bound'});
 advance(8*day);
 assert.equal(l.entitlements(subject).sources.find(x=>x.kind==='legacy_stage_pro').active,false);
});
test('parallel SQLite connections cannot redeem or fulfill one order twice',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'tingyu-pro-race-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const dbPath=join(dir,'tingyu-pro-sandbox.sqlite');
 const l=openLedger({dbPath,now:()=>start});
 const card=l.issueCard({sku:year}).card;
 l.saveProduct({...l.listProducts()[0],state:'enabled'});
 const moduleUrl=new URL('./ledger.mjs',import.meta.url).href;
 const code=`
   const {parentPort,workerData}=require('node:worker_threads');
   (async()=>{
     const {openLedger}=await import(workerData.moduleUrl);
     const ledger=openLedger({dbPath:workerData.dbPath,now:()=>workerData.now});
     const index=workerData.index;
     const input=workerData.op==='redeem'
       ? {card:workerData.card,subject:'fixture-listener',deviceId:'fixture-device',requestId:'fixture-redeem-'+index}
       : {eventId:'fixture-pay-'+index,orderId:'fixture-one-order',subject:'fixture-listener',platform:'fixture-afdian',
          sku:'test-pro-month',amountCents:390,status:'paid',createdAt:workerData.now};
     const gate=new Int32Array(workerData.gate);
     if(Atomics.add(gate,0,1)===0) Atomics.wait(gate,0,1,3000);
     else Atomics.notify(gate,0);
     try {const result=ledger[workerData.op](input); parentPort.postMessage({ok:true,card:!!result.card});}
     catch(error){parentPort.postMessage({ok:false,code:error.code});}
     finally{ledger.close();}
   })().catch(err=>{throw err});
 `;
 async function race(op) {
   const gate=new SharedArrayBuffer(4);
   return Promise.all([0,1].map(index=>new Promise((resolve,reject)=>{
      const worker=new Worker(code,{eval:true,workerData:{index,dbPath,moduleUrl,card,op,gate,now:start}});
      let result;
      worker.on('message',v=>{result=v;});
      worker.on('error',reject);
      worker.on('exit',code=>code===0&&result?resolve(result):reject(Error('Worker did not complete')));
   })));
 }
 try {
   const redeemed=await race('redeem');
   assert.equal(redeemed.filter(r=>r.ok).length,1);
   assert.equal(redeemed.find(r=>!r.ok).code,'card_already_redeemed');
   assert.equal(l.entitlements('fixture-listener').sources.length,1);
   const paid=await race('simulateOrder');
   assert.equal(paid.filter(r=>r.ok&&r.card).length,1);
   assert.equal(l.listCards().filter(r=>r.orderId==='fixture-one-order').length,1);
 } finally {l.close();}
});
