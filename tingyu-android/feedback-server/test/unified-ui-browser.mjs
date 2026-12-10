// Local-only browser smoke over the actual generated HTML/CSS/JS, no production data.
import {createServer} from 'node:http';
import {mkdir} from 'node:fs/promises';
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {adminPage,adminStyle,adminScript} from '../src/ui.mjs';
import {pwaIconSvg} from '../src/pwa.mjs';
const out=process.env.UNIFIED_UI_ARTIFACTS || (process.platform==='win32'?'D:/tingyu/tmp/unified-console-ui/browser':'/tmp/unified-console-ui');
await mkdir(out,{recursive:true});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let calls=[], delayAll=0;
const products={android:{status:'ok',generatedAt:Date.now(),versions:{stable:{versionName:'1.TEST'},latestSharePercent:42}},drive:{status:'unavailable',generatedAt:null}};
function overview(product) {
  return {product,partial:product==='all',products,metrics:[
    {id:'feedback',label:'待处理反馈',unit:'count',value:product==='android'?11:product==='drive'?null:11,status:product==='all'?'partial':product==='drive'?'unavailable':'available',note:'按产品处理状态统计',contributions:{android:{status:'available',value:11},drive:{status:'unavailable',value:null}}},
    {id:'active',label:'活跃设备',unit:'count',value:null,status:'incomparable',note:'各产品独立统计，不合计',contributions:{android:{status:'available',value:23},drive:{status:'unavailable',value:null}}}
  ]};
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
    calls.push({module,product,method:req.method});
    if(product==='all'&&delayAll&&module==='overview')await sleep(delayAll);
    if(module==='overview')data=overview(product);
    else if(module==='trends')data={product,partial:false,products,series:[{id:'daily',label:'日活跃（Android）',unit:'count',timezone:'Asia/Shanghai',product:'android',points:[{day:'2026-12-01',value:0},{day:'2026-12-02',value:null},{day:'2026-12-03',value:30}]}]};
    else data={product,partial:false,products:{android:{status:'ok'},drive:{status:'ok'}},items:[],page:1,pageSize:20,total:0};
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
  for (const [name,width,height,colorScheme] of [['mobile360-dark',360,800,'dark'],['mobile390-light',390,844,'light'],['desktop1440-dark',1440,900,'dark']]) {
    const context=await browser.newContext({viewport:{width,height},colorScheme,serviceWorkers:'block'});
    await context.route('**/*',async route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    const page=await context.newPage();let errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error('PAGEERR',e.message)});page.setDefaultTimeout(8000);
    await page.goto(origin+'/admin');
    console.log('loaded',name,await page.title());
    await page.locator('#view-unified .unified-kpis').waitFor();
    assert.match(await page.title(),/听屿开发者管理中心/);
    assert.equal(await page.locator('[data-console-product=all]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#view-unified').getByText('当前仅显示部分产品数据').count(),1);
    assert.equal(await page.locator('#view-unified .unified-kpis').getByText('不合计',{exact:true}).count(),1);
    assert.equal(await page.locator('#view-unified .unified-kpis').getByText('11',{exact:true}).count(),2);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:out+'/'+name+'-overview.png'});
    await page.locator('[data-console-product=drive]').click();
    await page.locator('#view-unified .unified-kpis').waitFor();
    assert.equal(await page.locator('#view-unified .unified-kpis').getByText('11',{exact:true}).count(),0);
    await page.reload();
    await page.locator('#view-unified .unified-kpis').waitFor();
    assert.equal(await page.locator('[data-console-product=drive]').getAttribute('aria-pressed'),'true');
    assert.ok(page.url().endsWith('/admin'));
    // Enter actual scoped Drive release UI in same document.
    if(width<768)await page.locator('[data-mgroup=releases]').click();
    else await page.locator('.nav-item[data-view=releases]').click();
    await page.locator('#view-unified').getByRole('button',{name:'听屿 Drive · 管理版本',exact:true}).click();
    await page.locator('#view-unified .drive-embedded').getByText('版本与下载',{exact:true}).waitFor();
    assert.match(await page.locator('#scoped-operation-banner').innerText(),/操作目标：听屿 Drive/);
    assert.match(await page.locator('#scoped-operation-banner').innerText(),/本机验签 CLI/);
    assert.ok(page.url().endsWith('/admin'));
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:out+'/'+name+'-drive-scope.png'});
    await page.getByRole('button',{name:'返回统一列表'}).click();
    await page.locator('#view-unified').getByRole('button',{name:'听屿 Drive · 管理版本',exact:true}).waitFor();
    // Slow old all response must not overwrite the current Android scope.
    if(width<768)await page.locator('[data-mgroup=workbench]').click();
    else await page.locator('.nav-item[data-view=overview]').click();
    await page.locator('[data-console-product=all]').click();
    delayAll=450;
    await page.locator('#refresh').click();
    await sleep(25);
    await page.locator('[data-console-product=android]').click();
    await page.locator('#view-unified .unified-kpis').waitFor();
    await sleep(550);delayAll=0;
    assert.equal(await page.locator('[data-console-product=android]').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#view-unified').getByText('当前仅显示部分产品数据').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS '+name+' actual shell: all default, partial/noncomparable, scope saved across reload, same-document Drive forms, stale request rejected, no overflow/JS errors');
    await context.close();
  }
  const c=await browser.newContext({serviceWorkers:'block'});
  await c.addCookies([{name:'mode',value:'android',url:origin}]);
  const page=await c.newPage();await page.goto(origin+'/admin');
  await page.locator('#dashboard').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-console-product=android]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-console-product=drive]').isVisible(),false);
  assert.equal(await page.locator('[data-console-product=all]').isVisible(),false);
  assert.equal(await page.locator('#view-unified').isVisible(),false);
  console.log('PASS Android-only session retains original native management sections and no scope expansion');
  assert.equal(calls.filter(x=>x.method!=='GET').length,0);
  await c.close();
} finally {await browser?.close();await new Promise(r=>server.close(r));}
