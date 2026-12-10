import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {getUnifiedReadModel,aggregateMetrics} from '../src/unified-read-models.mjs';
import {signed} from '../src/security.mjs';
function mk(value){return {value,status:value==null?'unavailable':'available',note:'fixture'}}
test('only comparable metrics sum, unknown is not zero, one known source is labelled partial',()=>{
 const data={android:{status:'ok',metrics:{dauToday:mk(17),pendingFeedback:mk(0),revenue:mk(null)}},drive:{status:'ok',metrics:{dauToday:mk(4),pendingFeedback:mk(3),revenue:mk(null)}}};
 const r=Object.fromEntries(aggregateMetrics('all',data).map(x=>[x.id,x]));
 assert.equal(r.dauToday.value,null);assert.equal(r.dauToday.status,'incomparable');
 assert.equal(r.pendingFeedback.value,3);assert.equal(r.pendingFeedback.status,'available');
 assert.equal(r.revenue.value,null);
 data.drive={status:'error'};const partial=aggregateMetrics('all',data).find(x=>x.id==='dauToday');
 assert.equal(partial.value,17);assert.equal(partial.status,'partial');
});
test('owner read combines product-tagged sorted pages, accurate totals and independent partial errors, with role protection',async()=>{
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../migrations/0001_feedback.sql',import.meta.url),'utf8'));
 const now=Date.now(),insert=sql.prepare(`INSERT INTO feedback(id,created_at,expires_at,idempotency_hash,status_hash,payload_hash,category,version,version_code,git_commit,model,os,severity,issue_id,description,steps,metadata,log_key,log_hash,log_bytes,phase,updated_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
 const put=(id,at)=>insert.run(id,at,now+600000,id+'idempotency',id+'status',id+'payload','bug','1.0',1,'commit','model','Android','low','issue','fixture text','','{}','key','hash',3,'ready',at);
 put('TY-one',now-1000);put('TY-two',now-3000);
 const env={FEEDBACK_ADMIN_TOKEN:'temporary-local-fixture-secret',DB:{prepare(q){let a=[];return {bind(...v){a=v;return this},async all(){return {results:sql.prepare(q).all(...a)}},async first(){return sql.prepare(q).get(...a)}}}}};
 const auth=await signed({kind:'session',role:'admin',scope:'android+drive',exp:now+60000},env.FEEDBACK_ADMIN_TOKEN);
 const cookie='ty_session='+auth;
 let fail=false;env.DRIVE_CONSOLE={async fetch(req){assert.equal(new URL(req.url).pathname,'/api/admin/drive/unified-read/feedback');if(fail)return Response.json({error:'unavailable'},{status:503});return Response.json({status:'ok',total:2,items:[{product:'drive',id:'DR-one',createdAt:now-500},{product:'drive',id:'DR-two',createdAt:now-2000}]});}};
 const call=(qs,role='admin',headers={Cookie:cookie},module='feedback')=>getUnifiedReadModel(new Request('https://local.test/api/admin/unified/'+module+qs,{headers}),env,module,role);
 let r=await call('?product=all&pageSize=2');assert.equal(r.status,200);let body=await r.json();assert.equal(body.total,4);assert.deepEqual(body.items.map(x=>x.id),['DR-one','TY-one']);
 r=await call('?product=all&pageSize=2&page=2');body=await r.json();assert.deepEqual(body.items.map(x=>x.id),['DR-two','TY-two']);
 fail=true;r=await call('?product=all&pageSize=2');body=await r.json();assert.equal(body.partial,true);assert.equal(body.totalExact,false);assert.equal(body.total,2);
 assert.equal((await call('?product=all','read',{})).status,403);
 assert.equal((await call('?product=android','read',{},'entitlements')).status,403);
 assert.equal((await call('?product=android&pageSize=100&page=99')).status,400);
 sql.close();
});


test('Android empty real-schema overview preserves genuine feedback zero and unknown telemetry while read role cannot query rights',async()=>{
 const {fixture}=await import('./harness.mjs');
 const f=fixture();
 try {
   const r=await getUnifiedReadModel(new Request('https://local.test/api/admin/unified/overview?product=android'),f.env,'overview','read');
   assert.equal(r.status,200);const {metrics,products}=await r.json();const m=Object.fromEntries(metrics.map(x=>[x.id,x]));
   assert.equal(m.pendingFeedback.value,0);assert.equal(m.diagnosticReports.value,0);
   assert.equal(m.activatedCards.value,null);
   assert.equal(m.revenue.value,null);
   assert.equal(m.cumulativePlays.value,null);assert.equal(m.cumulativeListeningSeconds.value,null);
   assert.equal(products.android.status,'ok');
   assert.ok(!f.env.DB.queries.some(q=>/FROM pro_cards|FROM pro_accounts/.test(q)));
 } finally {f.sql.close();}
});


test('scoped dashboard reuses telemetry caches, never writes D1, and keeps filter/read role isolation',async()=>{
 const {fixture}=await import('./harness.mjs');const f=fixture();
 try {
  const now=Date.now(),today=new Date(now+8*3600000).toISOString().slice(0,10);
  f.sql.prepare("UPDATE settings SET value=? WHERE key IN ('telemetry_started_day','listening_started_day','listening_plays_started_day')").run(today);
  const d=f.sql.prepare('INSERT INTO telemetry_devices(device_hash,version_name,version_code,first_seen_at,first_seen_day,last_seen_at,last_seen_day) VALUES(?,?,?,?,?,?,?)');
  const dd=f.sql.prepare('INSERT INTO telemetry_device_days(device_hash,day,is_new,version_code) VALUES(?,?,?,?)');
  const l=f.sql.prepare('INSERT INTO telemetry_listening_devices(device_hash,day,effective_seconds,valid_plays,updated_at) VALUES(?,?,?,?,?)');
  for(let i=0;i<100;i++){d.run('fixture-'+i,'1.5.311',527,now,today,now,today);dd.run('fixture-'+i,today,1,527);l.run('fixture-'+i,today,120,3,now);}
  const auth=await signed({kind:'session',role:'admin',scope:'android+drive',exp:now+60000},f.env.FEEDBACK_ADMIN_TOKEN);
  let calls=0; f.env.DRIVE_CONSOLE={async fetch(){calls++;return Response.json({status:'ok',metrics:{},series:[]})}};
  let r2get=0,r2put=0;const get=f.bucket.get.bind(f.bucket),put=f.bucket.put.bind(f.bucket);f.bucket.get=async(...a)=>{r2get++;return get(...a)};f.bucket.put=async(...a)=>{r2put++;return put(...a)};
  const snapshots=[];const getRequest=async(module,scope,role='admin',extra='')=>{
    f.env.DB.queries.length=0;calls=0;r2get=0;r2put=0;const before=f.sql.prepare('SELECT total_changes() AS n').get().n;
    const req=new Request(`https://local.test/api/admin/unified/${module}?product=${scope}${extra}`,{headers:{Cookie:'ty_session='+auth}});
    const r=await getUnifiedReadModel(req,f.env,module,role);assert.equal(r.status,200);const body=await r.json();
    assert.equal(f.sql.prepare('SELECT total_changes() AS n').get().n,before);
    assert.ok(f.env.DB.queries.every(q=>/^\s*(SELECT|WITH)\b/i.test(q)),f.env.DB.queries.join('\n'));
    const row={module,scope,role,extra,sql:f.env.DB.queries.length,r2get,r2put,driveForwards:calls};snapshots.push(row);return {row,body};
  };
  const cold=await getRequest('overview','all');assert.equal(cold.row.driveForwards,1);
  const warm=await getRequest('overview','all');assert.equal(warm.row.driveForwards,1);assert.ok(warm.row.sql<cold.row.sql);assert.equal(warm.row.r2put,0);
  const android=await getRequest('overview','android');assert.equal(android.row.driveForwards,0);assert.equal(android.row.sql,warm.row.sql);
  const drive=await getRequest('overview','drive');assert.equal(drive.row.driveForwards,1);assert.equal(drive.row.sql,0);
  const read=await getRequest('overview','android','read');assert.equal(read.body.products.android.metrics.activatedCards.value,null);assert.equal(read.row.sql,1);
  const trend=await getRequest('trends','all');assert.equal(trend.row.sql,0);assert.equal(trend.row.driveForwards,1);
  await getRequest('trends','android','admin','&range=today');
  await getRequest('feedback','all','admin','&status=open');
  await getRequest('feedback','android','admin','&status=closed');
  await getRequest('feedback','drive','admin','&status=open');
  console.log('Unified local query fanout '+JSON.stringify(snapshots));
 }finally{f.sql.close()}
});
