import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {getUnifiedReadModel,aggregateMetrics,summarizeServiceChecks} from '../src/unified-read-models.mjs';
import {signed} from '../src/security.mjs';
function mk(value){return {value,status:value==null?'unavailable':'available',note:'fixture'}}
test('only comparable metrics sum, unknown is not zero, one known source is labelled partial',()=>{
 const data={android:{status:'ok',metrics:{dauToday:mk(17),pendingFeedback:mk(0),revenue:mk(null)}},drive:{status:'ok',metrics:{dauToday:mk(4),pendingFeedback:mk(3),revenue:mk(null)}}};
 const r=Object.fromEntries(aggregateMetrics('all',data).map(x=>[x.id,x]));
 assert.equal(r.dauToday.value,null);assert.equal(r.dauToday.status,'incomparable');
 assert.equal(r.pendingFeedback.value,3);assert.equal(r.pendingFeedback.status,'available');
 assert.equal(r.revenue.value,null);
 data.drive={status:'error'};const partial=aggregateMetrics('all',data).find(x=>x.id==='dauToday');
 assert.equal(partial.value,null);assert.equal(partial.status,'partial');assert.equal(partial.contributions.android.value,17);assert.equal(partial.aggregation,'separate');
 data.android.metrics.dauToday={...mk(17),comparableGroup:'same',productAttribution:'legacy-mixed'};data.drive={status:'ok',metrics:{dauToday:{...mk(4),comparableGroup:'same',productAttribution:'product-only'}}};
 assert.equal(aggregateMetrics('all',data).find(x=>x.id==='dauToday').value,null);
 data.android.metrics.dauToday.productAttribution='product-only';assert.equal(aggregateMetrics('all',data).find(x=>x.id==='dauToday').value,21);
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
  let calls=0,driveFresh=false; f.env.DRIVE_CONSOLE={async fetch(request){calls++;driveFresh=new URL(request.url).searchParams.get('fresh')==='1';return Response.json({status:'ok',metrics:{},series:[]})}};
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
  const selective=await getRequest('trends','all','admin','&freshDrive=1');assert.equal(selective.row.sql,0);assert.equal(driveFresh,true);
  await getRequest('trends','android','admin','&range=today');
  await getRequest('feedback','all','admin','&status=open');
  await getRequest('feedback','android','admin','&status=closed');
  await getRequest('feedback','drive','admin','&status=open');
  console.log('Unified local query fanout '+JSON.stringify(snapshots));
 }finally{f.sql.close()}
});

test('real channel metadata, 90-day source trends, actual gaps and current incomplete day remain explicit',async()=>{
 const {fixture}=await import('./harness.mjs');const f=fixture();
 try{
  const now=Date.now(),day=(offset=0)=>new Date(now+8*3600000+offset*86400000).toISOString().slice(0,10),today=day(),yesterday=day(-1);
  f.sql.prepare("UPDATE settings SET value=? WHERE key IN ('telemetry_started_day','listening_started_day','listening_plays_started_day')").run(yesterday);
  f.sql.prepare("INSERT INTO telemetry_devices(device_hash,version_name,version_code,first_seen_at,first_seen_day,last_seen_at,last_seen_day) VALUES(?,?,?,?,?,?,?)").run('isolated-install','1.0',10,now,today,now,today);
  f.sql.prepare("INSERT INTO telemetry_device_days(device_hash,day,is_new,version_code) VALUES(?,?,?,?)").run('isolated-install',today,1,10);
  f.sql.prepare("INSERT INTO telemetry_listening_devices(device_hash,day,effective_seconds,valid_plays,updated_at) VALUES(?,?,?,?,?)").run('isolated-install',today,65,2,now);
  const snapshots=f.sql.prepare("INSERT INTO release_download_snapshots(day,tag_name,total_known_downloads,captured_at) VALUES(?,?,?,?)");
  snapshots.run(yesterday,'synthetic-fixture',100,now-86400000);snapshots.run(today,'synthetic-fixture',113,now);
  const release=f.sql.prepare("INSERT INTO releases(id,channel,status,version_name,version_code,published_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)");
  release.run('fixture-stable','stable','published','1.0',10,now-10000,now-20000,now-10000);release.run('fixture-beta','private_beta','published','1.1',11,now-1000,now-2000,now-1000);
  f.sql.prepare("INSERT INTO update_policies(channel,policy_revision,policy_action,update_enabled,latest_version_name,latest_version_code,min_supported_version_code,release_id,signed_manifest_json,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)").run('stable',1,'publish',1,'1.0',10,1,'fixture-stable','{}',now);
  f.sql.prepare("INSERT INTO issue_notes(issue_id,workflow_stage,updated_at) VALUES(?,?,?)").run('fixture-confirmed','confirmed',now);
  f.sql.prepare("INSERT INTO issue_notes(issue_id,workflow_stage,updated_at) VALUES(?,?,?)").run('fixture-unconfirmed','pending_confirm',now);
  const call=(module,query)=>getUnifiedReadModel(new Request('https://local.test/api/admin/unified/'+module+'?product=android&'+query),f.env,module,'admin');
  let o=await (await call('overview','range=90d')).json();
  assert.equal(o.range.since,day(-89));assert.equal(o.range.until,today);assert.equal(o.range.todayPartial,true);
  assert.equal(o.products.android.channels.stable.versionName,'1.0');assert.equal(o.products.android.channels.private_beta,null);assert.equal(o.products.android.recentRelease.id,'fixture-beta');assert.equal(o.products.android.serviceStatus.status,'available');
  assert.equal(o.metrics.find(x=>x.id==='pendingIssues').value,1);
  let t=await (await call('trends','range=90d')).json();
  assert.equal(t.series.length,5);
  for(const series of t.series){assert.equal(series.points.length,90);assert.equal(series.comparableGroup,null);assert.equal(series.points.at(-1).todayPartial,true);assert.equal(series.points.at(-2).todayPartial,false);}
  const dl=t.series.find(x=>x.id==='dailyDownloads');assert.equal(dl.points.at(-1).value,13);assert.equal(dl.points.at(-2).value,null);assert.equal(dl.points[0].value,null);
  const dau=t.series.find(x=>x.id==='dau');assert.equal(dau.points[0].value,null);assert.equal(dau.points.at(-1).value,1);
  const plays=t.series.find(x=>x.id==='validPlays');assert.equal(plays.points.at(-1).value,2);
  t=await (await call('trends','range=custom&since='+day(-2)+'&until='+yesterday)).json();assert.equal(t.range.todayPartial,false);assert.ok(t.series.every(s=>s.points.every(p=>!p.todayPartial)));
 }finally{f.sql.close()}
});
test('exclusive commercial metrics stay numeric even when another product is unavailable',()=>{
  const android={status:'ok',metrics:{androidActiveProAccounts:mk(35)}};
  const drive={status:'ok',metrics:{driveActiveBindings:mk(23),driveTrialBindings:mk(14),
    drivePermanentBindings:mk(5),driveBetaBindings:mk(2),driveLimitedBindings:mk(2)}};
  const get=(p,src,id)=>aggregateMetrics(p,src).find(m=>m.id===id);
  for(const [p,data] of Object.entries({android,drive})){
    for(const [id,expected] of Object.entries(data.metrics)){
      for(const src of [{android,drive},{[p]:data}]){
        const row=get('all',src,id);
        assert.equal(row.value,expected.value);assert.equal(row.status,'available');
        assert.equal(row.aggregation,'single');assert.deepEqual(Object.keys(row.contributions),[p]);
      }
      assert.equal(get(p==='drive'?'android':'drive',{android,drive},id),undefined);
    }
  }
  drive.metrics.driveTrialBindings=mk(0);
  assert.equal(get('all',{android,drive},'driveTrialBindings').value,0);
  assert.equal(get('all',{android,drive:{status:'error'}},'driveActiveBindings').value,null);
});

test('service summary distinguishes errors, unknown checks and inapplicable observations',()=>{
  const checks=['available','verified','error','failed','paused','throttled','stale','not_checked','not_published','not_requested'];
  assert.deepEqual(summarizeServiceChecks(checks.map(status=>({status}))),
    {total:8,normal:2,errors:2,attention:3,unknown:1});
});
