import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdir, mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { startSandbox } from './service.mjs';
import { verifyFixtureLease } from './fixture-lease.mjs';

const makeKey=()=>randomBytes(32).toString('base64url');
const auth=()=>({confirmLocal:true,dbPath:':memory:',port:0,adminKey:makeKey(),testerKey:makeKey()});
function browser(origin) {
    let cookie, csrf;
    async function call(path,{method='GET',body,headers={},setOrigin=method==='POST'}={}){
        const res=await fetch(origin+path,{method,redirect:'manual',headers:{
            ...(setOrigin?{Origin:origin}:{}),...(cookie?{Cookie:cookie}:{}),
            ...(csrf?{'X-CSRF-Token':csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),
            ...headers,
        },body:body===undefined?undefined:JSON.stringify(body)});
        return {res,json:res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text()};
    }
    async function login(role,key) {
        const r=await call('/api/session/login',{method:'POST',body:{role,key}});
        if(r.res.ok){cookie=r.res.headers.get('set-cookie').split(';')[0];csrf=r.json.csrf;}
        return r;
    }
    return {call,login,get:path=>call(path),post:(path,body)=>call(path,{method:'POST',body})};
}
function bad(r,error,status){
    if(status)assert.equal(r.res.status,status);
    else assert.equal(r.res.ok,false);
    assert.equal(r.json.error,error);
}
const ok=r=>{assert.equal(r.res.ok,true,JSON.stringify(r.json));return r.json;};
const product=(sku='test-pro-month',state='enabled')=>({sku,state,priceCents:{'test-pro-month':390,'test-pro-year':1990,'test-pro-lifetime':3990}[sku],sortOrder:2,mappingDraft:'fixture-afdian-pro'});
const id='fixture-person';
const device='fixture-device';

test('fails closed before serving unless explicitly local, legal port, distinct keys and isolated database',async()=>{
    const cfg=auth();
    for(const patch of [{confirmLocal:false},{dbPath:undefined},{port:-1},{adminKey:'bad-key'},{testerKey:cfg.adminKey},{dbPath:'https://prod.example/sqlite'}])
        await assert.rejects(startSandbox({...cfg,...patch}),/invalid_sandbox_binding/);
});

test('loopback and browser boundaries: exact Host, no proxy, strict local Origin and CSP',async t=>{
    const s=await startSandbox(auth()); t.after(()=>s.close());
    const page=browser(s.origin);const {res,json:html}=await page.get('/admin');
    assert.match(html,/Android → 听屿 Pro/);
    assert.match(res.headers.get('content-security-policy'),/script-src 'self'/);
    assert.equal(res.headers.get('cache-control'),'no-store, max-age=0');
    const fakeHost=await new Promise((ok,fail)=>request(s.origin+'/api/health',{headers:{host:'other.test'}},res=>{
        res.resume();res.on('end',()=>ok(res.statusCode));}).on('error',fail).end());
    assert.equal(fakeHost,421);
    bad(await page.call('/api/health',{headers:{'x-forwarded-for':'127.0.0.1'}}),'host_forbidden',421);
    bad(await page.call('/api/health',{headers:{Origin:'http://localhost:8786'}}),'forbidden',403);
    bad(await page.call('/api/session/login',{method:'POST',body:{},setOrigin:false}),'forbidden',403);
    assert.deepEqual(ok(await page.get('/api/health')),{environment:'local-fixture-only',productionConnected:false});
    bad(await page.get('/ledger.mjs'),'not_found',404);
});

test('separate operator and tester permissions, CSRF and login throttling, ephemeral sessions',async t=>{
    const cfg=auth();let time=Date.now();
    const s=await startSandbox({...cfg,now:()=>time});t.after(()=>s.close());
    const a=browser(s.origin),b=browser(s.origin),c=browser(s.origin);
    bad(await a.get('/api/admin/catalog'),'unauthorized',401);
    bad(await a.login('tester',cfg.adminKey),'unauthorized',401);
    const login=await a.login('admin',cfg.adminKey);
    assert.match(login.res.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);
    assert.equal(ok(login).role,'admin');
    assert.equal(ok(await b.login('tester',cfg.testerKey)).role,'tester');
    bad(await b.get('/api/admin/flags'),'forbidden',403);
    bad(await a.get('/api/test/catalog'),'forbidden',403);
    bad(await a.call('/api/admin/flags',{method:'POST',body:{testRedeem:true},headers:{'X-CSRF-Token':makeKey()}}),'forbidden',403);
    bad(await a.post('/api/admin/flags',{production:true}),'bad_request',400);
    bad(await b.post('/api/test/redeem',{subject:id,deviceId:device,requestId:'fixture-closed',card:'x'}),'test_redemption_disabled',409);
    for(let i=0;i<11;i++)bad(await c.login('admin',makeKey()),'unauthorized',401);
    bad(await c.login('admin',cfg.adminKey),'rate_limited',429);
    time+=31*60_000;
    bad(await a.get('/api/session'),'unauthorized',401);
    ok(await a.login('admin',cfg.adminKey));
    ok(await a.post('/api/session/logout',{}));
    bad(await a.get('/api/session'),'unauthorized',401);
});

test('real catalog writes reload, rollback to preview and do not expose mapping draft to testers',async t=>{
    const cfg=auth(); const s=await startSandbox(cfg);t.after(()=>s.close());
    const a=browser(s.origin),b=browser(s.origin);
    ok(await a.login('admin',cfg.adminKey));ok(await b.login('tester',cfg.testerKey));
    const initial=ok(await a.get('/api/admin/catalog'));
    assert.deepEqual(initial.map(r=>r.priceCents),[390,1990,3990]);
    const sku='test-pro-month';
    ok(await a.post('/api/admin/catalog',{...product(),priceCents:399}));
    assert.equal(ok(await a.get('/api/admin/catalog')).find(row=>row.sku===sku).priceCents,399);
    assert.equal(ok(await b.get('/api/test/catalog')).find(row=>row.sku===sku).mappingDraft,undefined);
    const history=ok(await a.get('/api/admin/catalog/history?sku='+sku));
    assert.equal(history.length,2);
    ok(await a.post('/api/admin/catalog/restore',{sku,revision:1}));
    const readback=ok(await a.get('/api/admin/catalog')).find(p=>p.sku===sku);
    assert.equal(readback.priceCents,390); assert.equal(readback.state,'preview'); assert.ok(readback.revision>=3);
    ok(await a.post('/api/admin/flags',{showNew:true,legacyView:true}));
    assert.deepEqual(ok(await b.get('/api/test/catalog')),[]);
});

test('integrated tester redeem, unbind, recover, scoped fixture, and redacted listing',async t=>{
    const cfg=auth();const s=await startSandbox(cfg);t.after(()=>s.close());
    const a=browser(s.origin), b=browser(s.origin);
    ok(await a.login('admin',cfg.adminKey));ok(await b.login('tester',cfg.testerKey));
    ok(await a.post('/api/admin/flags',{testRedeem:true}));
    const card=ok(await a.post('/api/admin/cards',{sku:'test-pro-month',note:'month-card-fixture'}));
    assert.match(card.card,/^TYP-SBX-/);
    const post={subject:id,deviceId:device,requestId:'fixture-redeem',card:card.card};
    bad(await b.post('/api/test/redeem',{...post,amountCents:1}),'bad_request',400);
    bad(await b.post('/api/test/redeem',{...post,card:'real-card-not-supported'}),'sandbox_card_required');
    const activation=ok(await b.post('/api/test/redeem',post));
    assert.equal(activation.status,'active');assert.equal(activation.capabilities.length,9);
    assert.equal(ok(await b.post('/api/test/redeem',post)).idempotent,true);
    bad(await b.post('/api/test/lease',{subject:id,deviceId:'fixture-stranger'}),'not_bound',404);
    const lease=ok(await b.post('/api/test/lease',{subject:id,deviceId:device}));
    const expected={subject:id,deviceId:device,audience:'sandbox-preview-only',now:Date.now()};
    const valid=verifyFixtureLease(lease.receipt,lease.publicKey,expected);
    assert.equal(valid.environment,'tingyu-pro-local-fixture');
    assert.ok(!verifyFixtureLease(lease.receipt,lease.publicKey,{...expected,audience:'production'}));
    assert.ok(!verifyFixtureLease(lease.receipt,lease.publicKey,{...expected,deviceId:'fixture-stranger'}));
    assert.ok(!verifyFixtureLease(lease.receipt,lease.publicKey,{...expected,now:valid.issuedAt-1}));
    assert.ok(!verifyFixtureLease(lease.receipt,lease.publicKey,{...expected,now:valid.expiresAt}));
    const parts=lease.receipt.split('.');
    parts[3]=(parts[3].startsWith('a')?'b':'a')+parts[3].slice(1);
    assert.ok(!verifyFixtureLease(parts.join('.'),lease.publicKey,expected));
    const u=ok(await b.post('/api/test/unbind',{subject:id,deviceId:device,requestId:'fixture-unbind'}));
    assert.match(u.recoveryCode,/^TYR-SBX-/);
    ok(await b.post('/api/test/recover',{deviceId:'fixture-new-device',requestId:'fixture-recover',code:u.recoveryCode}));
    const records=jsonString([ok(await a.get('/api/admin/cards')),ok(await a.get('/api/admin/audit'))]);
    assert.ok(records.includes(card.cardId));
    assert.ok(!records.includes(card.card)&&!records.includes(u.recoveryCode));
});
const jsonString=JSON.stringify;

test('simulated callbacks enforce signature, product, amount, environment and idempotent/refund behavior',async t=>{
    const cfg=auth();const s=await startSandbox(cfg);t.after(()=>s.close());
    const a=browser(s.origin);ok(await a.login('admin',cfg.adminKey));
    ok(await a.post('/api/admin/catalog',product()));
    const body={sku:'test-pro-month',amountCents:390,subject:id,platform:'fixture-afdian',orderId:'fixture-order',eventId:'fixture-event',status:'paid',createdAt:Date.now()};
    bad(await a.post('/api/admin/orders/fixture-callback',{payload:body,signature:'f'.repeat(64)}),'fixture_signature_invalid',403);
    bad(await a.post('/api/admin/orders/simulate',{...body,invalidSignature:true}),'fixture_signature_invalid',403);
    bad(await a.post('/api/admin/orders/simulate',{...body,amountCents:391}),'amount_mismatch');
    bad(await a.post('/api/admin/orders/simulate',{...body,platform:'production'}),'fixture_platform_required');
    assert.deepEqual(ok(await a.get('/api/admin/orders')),[]);
    const [x,y]=await Promise.all([a.post('/api/admin/orders/simulate',body),a.post('/api/admin/orders/simulate',body)]);
    const outcomes=[ok(x),ok(y)];
    assert.equal(outcomes.filter(v=>v.card).length,1);
    assert.equal(outcomes.filter(v=>v.idempotent===true).length,1);
    ok(await a.post('/api/admin/orders/simulate',{...body,status:'refunded',eventId:'fixture-refund'}));
    assert.equal(ok(await a.post('/api/admin/orders/simulate',{...body,eventId:'fixture-late'})).status,'refunded');
    const cards=ok(await a.get('/api/admin/cards?status=voided'));
    assert.equal(cards.length,1);assert.equal(cards[0].card,undefined);
});

test('fixture history accepts actual fields with verified amounts only and never upgrades silently',async t=>{
    const cfg=auth();const s=await startSandbox(cfg);t.after(()=>s.close());
    const a=browser(s.origin);ok(await a.login('admin',cfg.adminKey));
    const use={subject:id,kind:'audio_pro',startsAt:Date.now()-500,expiresAt:null,paid:true,verifiedSameBuyer:true,product:'android'};
    ok(await a.post('/api/admin/history',{...use,id:'fixture-history1',paidOrderId:'fixture-old1',paidCents:1290}));
    assert.equal(ok(await a.get('/api/admin/quote?subject='+id)).differenceCents,2700);
    ok(await a.post('/api/admin/history',{...use,id:'fixture-history2',kind:'hifi_pro',paidOrderId:'fixture-old2',paidCents:1690}));
    const quote=ok(await a.get('/api/admin/quote?subject='+id));
    assert.equal(quote.differenceCents,1010);assert.equal(quote.status,'partial');
    assert.equal(ok(await a.get('/api/admin/entitlement?subject='+id)).status,'partial');
});

test('persistent sandbox keeps write state and same recovery idempotency through restart',async t=>{
    const base=await mkdtemp(join(tmpdir(),'ty-qa-service-'));
    const dir=join(base,'tingyu-pro-sandbox-state');await mkdir(dir);
    const cfg={...auth(),dbPath:join(dir,'tingyu-pro-sandbox.sqlite')};
    let s=await startSandbox(cfg);
    t.after(async()=>{if(s)await s.close(); await rm(base,{recursive:true,force:true,maxRetries:4});});
    let a=browser(s.origin),b=browser(s.origin);
    ok(await a.login('admin',cfg.adminKey));ok(await b.login('tester',cfg.testerKey));
    ok(await a.post('/api/admin/flags',{testRedeem:true}));
    ok(await a.post('/api/admin/catalog',{...product(),priceCents:392}));
    const card=ok(await a.post('/api/admin/cards',{sku:'test-pro-month'}));
    ok(await b.post('/api/test/redeem',{subject:id,deviceId:device,requestId:'fixture-save-redeem',card:card.card}));
    const payload={subject:id,deviceId:device,requestId:'fixture-save-unbind'};
    const u=ok(await b.post('/api/test/unbind',payload));
    await s.close();s=null;
    assert.equal((await readFile(join(dir,'fixture-recovery-key.bin'))).length,32);
    s=await startSandbox(cfg);a=browser(s.origin);b=browser(s.origin);
    ok(await a.login('admin',cfg.adminKey));ok(await b.login('tester',cfg.testerKey));
    assert.equal(ok(await a.get('/api/admin/catalog')).find(x=>x.sku==='test-pro-month').priceCents,392);
    assert.equal(ok(await a.get('/api/admin/flags')).testRedeem,false);
    ok(await a.post('/api/admin/flags',{testRedeem:true}));
    const replay=ok(await b.post('/api/test/unbind',payload));
    assert.equal(replay.recoveryCode,u.recoveryCode);
    assert.equal(replay.idempotent,true);
});

test('persistent startup refuses foreign database without writing it',async t=>{
    const base=await mkdtemp(join(tmpdir(),'ty-qa-foreign-'));t.after(()=>rm(base,{recursive:true,force:true}));
    const dir=join(base,'tingyu-pro-sandbox-state');await mkdir(dir);
    const dbPath=join(dir,'tingyu-pro-sandbox.sqlite');
    await writeFile(dbPath,'Not a fixture database');
    await assert.rejects(startSandbox({...auth(),dbPath}),/sandbox_recovery_key_missing/);
    assert.equal((await readFile(dbPath)).toString(),'Not a fixture database');
});
