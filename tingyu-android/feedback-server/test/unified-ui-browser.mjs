// Local-only browser smoke over the actual generated HTML/CSS/JS, no production data.
import {createServer} from 'node:http';
import {mkdir} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {adminPage,adminStyle,adminScript} from '../src/ui.mjs';
import {pwaIconSvg} from '../src/pwa.mjs';
const out=process.env.UNIFIED_UI_ARTIFACTS || (process.platform==='win32'?'D:/tingyu/tmp/unified-console-ux/browser':'/tmp/unified-console-ux');
await mkdir(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let calls=[], delayAll=0, failTrends=false, healthyDrive=false;
const products={
 android:{status:'ok',generatedAt:Date.now(),versions:{latestStableVersionName:'1.TEST',latestStableSharePercent:42,versionDistribution:[{versionName:'1.TEST',channel:'stable',versionCode:527,devices:5735,activeRecent:123,sharePercent:42}]},channels:{stable:{versionName:'1.TEST'},private_beta:{versionName:'1.BETA'}},recentRelease:{versionName:'1.BETA',channel:'private_beta',publishedAt:Date.now()},releaseStatus:'ok'},
 drive:{status:'unavailable',generatedAt:null,releaseStatus:'error'}};
function overview(product) {
 const vals=[
   ['activeRecentDevices','近20分钟活跃设备','ID',5735],
   ['dauToday','今日活跃设备','ID',312],
   ['dauYesterday','昨日活跃设备','ID',621],
   ['newToday','今日新增设备','ID',0],
   ['totalObservedDevices','累计观测设备','ID',88888],
   ['cumulativeDownloads','累计下载次数','次',12755],
   ['cumulativePlays','累计有效播放次数','次',9876543],
   ['cumulativeListeningSeconds','累计有效播放时长','秒',3200000],
   ['pendingFeedback','待处理反馈','条',11],
   ['diagnosticReports','附日志诊断报告','条',19],
   ['activatedCards','曾兑换卡密','张',49],
   ['androidActiveProAccounts','Android Pro','账号',32],
   ['activeEntitlements','权益开通','',null],['revenue','实际收入','元',null]
 ];
 const current={...products,android:{...products.android,serviceStatus:{status:'available',checks:[{id:'source',label:'运营统计读取',status:'available',checkedAt:Date.now()}]}},drive:healthyDrive?{status:'ok',releaseStatus:'ok',channels:{stable:null,private_beta:{versionName:'0.FIXTURE'}},serviceStatus:{status:'available',checks:[{id:'stable-publication',label:'正式版发布状态',status:'not_published',checkedAt:null},{id:'private_beta-cnb',label:'私有内测 CNB 发布校验',status:'verified',checkedAt:Date.now()}]}}:products.drive};
 const summary={total:1,normal:1,errors:0,attention:0,unknown:0};
 current.android.serviceStatus={...current.android.serviceStatus,readMs:17,summary};
 if(healthyDrive){
   current.drive.serviceStatus={...current.drive.serviceStatus,readMs:28,summary};
   const values={driveActiveBindings:23,driveTrialBindings:14,drivePermanentBindings:5,driveBetaBindings:2,driveLimitedBindings:2};
   current.drive.metrics=Object.fromEntries(Object.entries(values).map(([id,value])=>[id,{value,status:'available'}]));
   for(const id of Object.keys(values))vals.push([id,id,'条',null]);
 }
 const sources=product==='all'?current:{[product]:current[product]};
 return {product,range:{since:'2026-12-04',until:'2026-12-10'},partial:product!=='android'&&!healthyDrive,products:sources,metrics:vals.map(([id,label,unit,v])=>({id,label,unit,
  ...(healthyDrive&&product==='all'&&['pendingFeedback','diagnosticReports','activatedCards'].includes(id)?
    {value:v+3,aggregation:'sum',status:'available',contributions:{android:{value:v,status:'available'},drive:{value:3,status:'available'}}}:
  {value:product!=='android'?null:v,aggregation:product==='all'?'separate':'single',
  status:id==='totalObservedDevices'&&product==='all'?'incomparable':product==='drive'||v==null?'unavailable':product==='all'?'partial':'available',
  note:'INTERNAL ENGLISH TECHNICAL DETAIL',
  contributions:{...(product!=='drive'?{android:{value:v,status:v==null?'unavailable':'available',reason:v==null?'not_collected':null}}:{}),...(product!=='android'?{drive:current.drive.metrics?.[id]||(healthyDrive&&id==='cumulativeDownloads'?{value:8,status:'available',startedAt:Date.UTC(2026,11,14),mirrors:{cnb:6,r2:2}}:{value:healthyDrive&&id==='dauToday'?4:null,status:healthyDrive&&id==='dauToday'?'available':'unavailable',reason:healthyDrive?'no_records':'source_error'})}:{})}
  })
 }))};
}
function trends(product) {
 const dates=['2026-12-08','2026-12-09','2026-12-10'];
 return {product,partial:product!=='android',products:product==='all'?products:{[product]:products[product]},series:product==='drive'?[]:
  ['dau','newDevices','listeningSeconds','dailyDownloads'].map((id,i)=>({id,label:['每日活跃设备','每日新增设备','有效播放时长','下载次数'][i],unit:id==='listeningSeconds'?'秒':id==='dailyDownloads'?'次':'ID',timezone:'Asia/Shanghai',product:'android',comparableGroup:null,points:dates.map((day,j)=>({day,value:j===1?null:j===0?0:30+i*300,todayPartial:j===2}))}))};
}
const server=createServer(async(req,res)=>{
  const u=new URL(req.url,'http://127.0.0.1');
  const path=u.pathname;
  let data, code=200, mime='application/json';
  if(path==='/admin'){data=adminPage;mime='text/html'}
  else if(path==='/admin/app.js'){data=adminScript;mime='application/javascript'}
  else if(path==='/admin/app.css'){data=adminStyle;mime='text/css'}
  else if(path==='/admin/icon.svg'){data=pwaIconSvg;mime='image/svg+xml'}
  else if(path==='/admin/sw.js'){data='';mime='application/javascript'}
  else if(path==='/api/admin/session')data={role:'admin',driveAccess:req.headers.cookie!=='mode=android',remotePublishReady:false};
  else if(path.startsWith('/api/admin/unified/')){
    const product=u.searchParams.get('product'),module=path.split('/').at(-1);
    const call={module,product,range:u.searchParams.get('range'),since:u.searchParams.get('since'),until:u.searchParams.get('until'),fresh:u.searchParams.get('fresh'),freshDrive:u.searchParams.get('freshDrive'),method:req.method,startedAt:Date.now()};calls.push(call);
    if(product==='all'&&delayAll&&module==='overview')await sleep(delayAll);
    if(module==='overview')data=overview(product);
    else if(module==='trends'){if(failTrends){code=503;data={error:'fixture_trend_failure'}}else data=trends(product);}
    else data={product,partial:false,products:{android:{status:'ok'},drive:{status:'ok'}},items:[],page:1,pageSize:20,total:0};
    call.finishedAt=Date.now();
  }else if(path==='/api/admin/drive/releases')data={items:[]};
  else if(path.startsWith('/api/admin/'))data={items:[],overview:{},summary:{}};
  else {code=404;data={error:'not_found'}}
  if(mime==='application/json')data=JSON.stringify(data);
  res.writeHead(code,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store'});res.end(data);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try {
  browser=await chromium.launch({headless:true});
  for (const [name,width,height,colorScheme] of [['mobile360-dark',360,800,'dark'],['mobile390-light',390,844,'light'],['desktop1440-dark',1440,900,'dark'],['desktop1920-light',1920,1080,'light']]) {
    const context=await browser.newContext({viewport:{width,height},colorScheme,serviceWorkers:'block'});
    await context.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const page=await context.newPage();let errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error('PAGEERR',e.message)});page.setDefaultTimeout(8000);
    await page.goto(origin+'/admin');
    console.log('loaded',name,await page.title());
    await page.locator('#view-unified .workbench-core-grid').waitFor();
    assert.match(await page.title(),/听屿开发者管理中心/);
    assert.equal(await page.locator('[data-console-product=all]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#view-unified .workbench-notice').count(),1);
    assert.match(await page.locator('[data-metric=androidActiveProAccounts] strong').innerText(),/32/);
    assert.doesNotMatch(await page.locator('[data-metric=driveTrialBindings]').innerText(),/\d/);
    assert.equal(await page.locator('#view-unified .workbench-core-grid .workbench-kpi').count(),7);
    assert.equal(await page.locator('#view-unified .workbench-core-grid').getByText('分别统计',{exact:true}).count(),0);
    assert.equal(await page.locator('#view-unified .workbench-core-grid').getByText('5,735',{exact:true}).count(),1);
    assert.equal(await page.locator('#view-unified .workbench-core-grid').getByText('0',{exact:true}).count(),1);
    assert.equal(await page.locator('#view-unified .workbench-core-grid').getByText('12,755',{exact:true}).count(),1);
    assert.equal(await page.locator('#dashboard-title-actions #refresh').count(),1);
    assert.doesNotMatch(await page.locator('#view-unified').innerText(),/INTERNAL ENGLISH TECHNICAL DETAIL/);
    const columns=await page.locator('.workbench-core-grid').evaluate(g=>getComputedStyle(g).gridTemplateColumns.split(' ').length);
    assert.equal(columns,width>=1920?4:width>=1440?3:2);
    assert.equal(await page.locator('.workbench-value:not(.unavailable)').evaluateAll(nodes=>nodes.every(n=>getComputedStyle(n).whiteSpace==='nowrap'&&n.scrollWidth<=n.clientWidth+1)),true);
    await page.getByRole('button',{name:'统计口径',exact:true}).click();
    await page.getByRole('dialog',{name:'统计口径与数据接入情况'}).waitFor();
    assert.match(await page.getByRole('dialog').innerText(),/不等于真实用户/);
    await page.getByRole('dialog').getByRole('button',{name:'关闭'}).click();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:out+'/'+name+'-overview.png'});
    await page.locator('#view-unified .unified-chart').first().waitFor();
    assert.equal(await page.locator('#view-unified .unified-chart').count(),2);
    if(width===360){
      const boot=calls.slice(0,2);
      assert.deepEqual(boot.map(x=>x.module),['overview','trends']);
      assert.equal(boot[0].fresh,null);assert.equal(boot[1].fresh,null);
      assert.ok(boot[0].finishedAt<=boot[1].startedAt);
      assert.equal(boot[1].since,'2026-12-04');assert.equal(boot[1].until,'2026-12-10');
      const before=calls.length;
      await page.locator('#refresh').click();
      await page.locator('#view-unified .workbench-core-grid').waitFor();
      await page.locator('#view-unified .unified-chart').first().waitFor();
      const refresh=calls.slice(before).filter(c=>c.module==='overview'||c.module==='trends');
      assert.deepEqual(refresh.map(x=>x.module),['overview','trends']);
      assert.equal(refresh[0].fresh,'1');assert.equal(refresh[1].fresh,null);assert.equal(refresh[1].freshDrive,'1');
      assert.ok(refresh[0].finishedAt<=refresh[1].startedAt);
      const next=calls.length;failTrends=true;
      await page.locator('#refresh').click();
      await page.locator('#view-unified .workbench-core-grid').waitFor();
      await page.locator('.workbench-trend-preview').getByText('运营趋势暂时无法读取').waitFor();
      assert.equal(await page.locator('#view-unified .workbench-kpi').count(),7);
      assert.deepEqual(calls.slice(next).map(x=>x.module),['overview','trends']);
      const retry=calls.length;failTrends=false;
      await page.locator('.workbench-trend-preview').getByRole('button',{name:'重试'}).click();
      await page.locator('#view-unified .unified-chart').first().waitFor();
      assert.deepEqual(calls.slice(retry).map(x=>x.module),['trends']);
      assert.equal(calls.at(-1).fresh,'1');
      console.log('PASS overview-first request chronology, normalized range, selective manual freshness and chart-only retry');
    }
    await page.getByRole('button',{name:'查看完整趋势',exact:true}).click();
    await page.locator('#view-unified .unified-chart').first().waitFor();
    assert.equal(await page.locator('#view-unified .unified-chart').count(),4);
    assert.equal(await page.locator('#view-unified .unified-chart svg').count(),4);
    assert.equal(await page.locator('#view-unified .unified-chart svg').evaluateAll(svgs=>svgs.every(svg=>{
      const unit=svg.querySelector('[data-axis-unit]').getBoundingClientRect(),ticks=[...svg.querySelectorAll('[data-axis-tick]')].map(x=>x.getBoundingClientRect());
      return ticks.every(t=>unit.bottom<=t.top||unit.top>=t.bottom||unit.right<=t.left||unit.left>=t.right);
    })),true);
    assert.match(await page.locator('#view-unified').innerText(),/今日截至当前/);
    await page.locator('#dashboard-title-actions select').selectOption('90d');
    await page.locator('#view-unified .unified-chart').first().waitFor();
    assert.ok(calls.some(c=>c.module==='trends'&&c.product==='all'&&c.range==='90d'));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:out+'/'+name+'-trends.png'});
    if(width<768)await page.locator('[data-mgroup=workbench]').click();
    else await page.locator('.nav-item[data-view=overview]').click();
    await page.locator('#view-unified .workbench-core-grid').waitFor();
    // The comparison/deep links inherit the current global scope.
    await page.locator('#view-unified .workbench-action-card').filter({hasText:'待处理用户反馈'}).click();
    assert.equal(await page.locator('[data-console-product=all]').getAttribute('aria-pressed'),'true');
    await page.locator('#view-unified').getByLabel('关键词').waitFor();
    if(width<768)await page.locator('[data-mgroup=workbench]').click();
    else await page.locator('.nav-item[data-view=overview]').click();
    await page.locator('#view-unified .workbench-core-grid').waitFor();
    await page.locator('[data-console-product=drive]').click();
    await page.locator('#view-unified .workbench-core-grid').waitFor();
    assert.equal(await page.locator('#view-unified .workbench-core-grid').getByText('5,735',{exact:true}).count(),0);
    await page.reload();
    await page.locator('#view-unified .workbench-core-grid').waitFor();
    assert.equal(await page.locator('[data-console-product=drive]').getAttribute('aria-pressed'),'true');
    assert.ok(page.url().endsWith('/admin'));
    // Enter actual scoped Drive release UI in same document.
    if(width<768)await page.locator('[data-mgroup=releases]').click();
    else await page.locator('.nav-item[data-view=releases]').click();
    await page.locator('#view-unified').getByText('查看实际版本、安装包和发布状态。',{exact:true}).waitFor();
    assert.match(await page.locator('#view-unified').innerText(),/听屿 Drive/);
    await page.locator('#view-unified').getByText('正式渠道尚未发布正式版本',{exact:false}).first().waitFor();
    assert.match(await page.locator('#view-unified').innerText(),/正式渠道尚未发布正式版本/);
    assert.ok(page.url().endsWith('/admin'));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:out+'/'+name+'-drive-scope.png'});
    assert.equal(await page.locator('[data-console-product=drive]').getAttribute('aria-pressed'),'true');
    if(width===1920){
      await page.locator('.nav-item[data-view=publish]').click();
      await page.locator('#view-unified').getByText('创建版本草稿',{exact:false}).first().waitFor();
      assert.match(await page.locator('#view-unified').innerText(),/发布渠道/);
      assert.match(await page.locator('#view-unified').innerText(),/APK 文件/);
      assert.equal(await page.locator('[data-console-product=drive]').getAttribute('aria-pressed'),'true');
    }
    // Slow old all response must not overwrite the current Android scope.
    if(width<768)await page.locator('[data-mgroup=workbench]').click();
    else await page.locator('.nav-item[data-view=overview]').click();
    await page.locator('[data-console-product=all]').click();
    delayAll=450;
    await page.locator('#refresh').click();
    await sleep(25);
    await page.locator('[data-console-product=android]').click();
    await page.locator('#view-unified .workbench-core-grid').waitFor();
    await sleep(550);delayAll=0;
    assert.equal(await page.locator('[data-console-product=android]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#view-unified .workbench-notice').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS '+name+' actual shell: all default, partial/noncomparable, scope saved across reload, same-document Drive forms, stale request rejected, no overflow/JS errors');
    await context.close();
  }
  healthyDrive=true;
  const statusContext=await browser.newContext({viewport:{width:360,height:900},serviceWorkers:'block'});
  await statusContext.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const statusPage=await statusContext.newPage();await statusPage.goto(origin+'/admin');
  await statusPage.locator('.workbench-core-grid').waitFor();
  assert.equal(await statusPage.locator('.workbench-notice').count(),0);
  assert.match(await statusPage.locator('.workbench-neutral-note').innerText(),/Drive 尚未发布正式版/);
  const dau=statusPage.locator('.workbench-kpi[data-metric=dauToday]');
  assert.match(await dau.locator('[data-product=android]').innerText(),/312/);assert.match(await dau.locator('[data-product=drive]').innerText(),/4/);
  assert.doesNotMatch(await dau.innerText(),/316/);
  assert.match(await statusPage.locator('.workbench-kpi[data-metric=newToday] [data-product=android]').innerText(),/0\s*台/);
  assert.match(await statusPage.locator('.workbench-kpi[data-metric=newToday] [data-product=drive]').innerText(),/暂无有效记录/);
  for(const [id,v] of Object.entries({activatedCards:52,androidActiveProAccounts:32,driveActiveBindings:23,driveTrialBindings:14,drivePermanentBindings:5,driveBetaBindings:2,driveLimitedBindings:2})){
    assert.match(await statusPage.locator('[data-metric='+id+']').innerText(),new RegExp('\\b'+v+'\\b'));
  }
  assert.match(await statusPage.locator('[data-metric=serviceSummary]').innerText(),/2 \/ 2 项正常[\s\S]*17 ms[\s\S]*28 ms/);
  assert.match(await statusPage.locator('.workbench-kpi[data-metric=cumulativeDownloads]').innerText(),/CNB 6 次 · R2 2 次/);
  for(const width of [1440,390,360]){
    await statusPage.setViewportSize({width,height:970});
    const block=statusPage.locator('[data-metric=driveActiveBindings]').locator('..').locator('..');
    await block.scrollIntoViewIfNeeded();
    assert.ok(await statusPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await statusPage.screenshot({path:out+'/metrics-'+width+'.png'});
  }
  await statusPage.locator('.workbench-action-card').filter({hasText:'数据服务关注'}).click();
  await statusPage.locator('.workbench-service-row').first().waitFor();
  assert.match(await statusPage.locator('#view-unified').innerText(),/正式版发布状态[\s\S]*尚未发布/);
  assert.match(await statusPage.locator('#view-unified').innerText(),/发布校验通过/);
  assert.match(await statusPage.locator('#view-unified').innerText(),/管理数据读取耗时 28 ms/);
  assert.ok(await statusPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await statusPage.screenshot({path:out+'/service-mobile.png'});
  await statusContext.close();healthyDrive=false;console.log('PASS healthy unlaunched Drive: real values on seven KPIs, omission vs zero, explicit stored service observations through actual health route');
  const beforeAndroidOnly=calls.length;
  const c=await browser.newContext({serviceWorkers:'block'});
  await c.addCookies([{name:'mode',value:'android',url:origin}]);
  const page=await c.newPage();await page.goto(origin+'/admin');
  await page.locator('#dashboard').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-console-product=android]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-console-product=drive]').isVisible(),false);
  assert.equal(await page.locator('[data-console-product=all]').isVisible(),false);
  await page.locator('.workbench-core-grid').waitFor();
  assert.equal(await page.locator('.workbench-product[data-product=drive]').count(),0);
  assert.ok(calls.slice(beforeAndroidOnly).every(c=>c.product==='android'));
  console.log('PASS Android-only actual overview and unavailable product switches preserve product authorization');
  assert.equal(calls.filter(x=>x.method!=='GET').length,0);
  await c.close();
} finally {await browser?.close();await new Promise(r=>server.close(r));}
