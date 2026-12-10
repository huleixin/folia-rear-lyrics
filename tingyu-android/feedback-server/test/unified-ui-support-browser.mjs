import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { adminStyle } from '../src/ui.mjs';
import { renderUnifiedManagement } from '../src/unified-ui-management.mjs';
import { renderUnifiedSupport } from '../src/unified-ui-support.mjs';
// Isolated browser contract test. All request/response values below are synthetic.
const b=await chromium.launch({headless:true,executablePath:chromium.executablePath()});
try{
 for(const [width,theme] of [[360,'dark'],[390,'light'],[1440,'dark'],[1920,'light']]){
  const p=await b.newPage({viewport:{width,height:800}});p.setDefaultTimeout(3500);
  await p.route('**/*',r=>r.abort());
  await p.setContent('<meta name="viewport" content="width=device-width"><main class="content" id="root"></main>');
  await p.addStyleTag({content:adminStyle});await p.addScriptTag({content:'window.renderSupport='+renderUnifiedSupport.toString()});
  await p.evaluate(async theme=>{
    document.documentElement.dataset.theme=theme;window.calls=[];window.records=[
      {product:'android',id:'TY-test',description:'<img src=x onerror=alert(1)>',status:'pending',hasLog:true},
      {product:'drive',id:'DR-test',description:'Drive sample',status:'open',category:'bug',versionName:'0.5.fixture',versionCode:88,deviceModel:'fixture car',os:'10',vehicleEnvironment:'车机环境样本',contact:'fixture-contact-only',diagnosticsConsent:true,hasLog:true}];
    window.start=async(product='all',view='feedback',role='admin')=>{
      window.controller?.abort();window.controller=new AbortController();
      await renderSupport({root:document.querySelector('main'),product,view,role,signal:controller.signal,openScoped:()=>{},api:async(path,opts={})=>{
        calls.push({path,method:opts.method||'GET',headers:opts.headers,body:opts.body});
        if(opts.method==='PATCH')return {ok:true};
        if(path.includes('/unified/')){const qp=new URL('https://test.invalid'+path).searchParams;
          const q=qp.get('q');
          const data={product,items:records.filter(r=>product==='all'||r.product===product).map(r=>({...r,description:q||r.description})),total:42,partial:true,products:{android:{status:'ok'},drive:{status:'unavailable'}},trend:[{day:'2026-12-01',android:0,drive:null,total:null}]};
          if(q==='late')await new Promise(r=>{window.releaseLate=r;});return data;}
        if(path.endsWith('/log'))return {system:{webViewVersion:'fixture-74',resolution:'1920×1080'}};
        if(path.endsWith('/management'))return {id:'DR-test',status:'open',history:[{status:'open',note:'既有记录',createdAt:1}]};
        return {...records.find(r=>path.endsWith('/'+r.id))};
      }});
    };await start();
  },theme);
  assert.equal(await p.locator('article').count(),2);assert.match(await p.locator('article').last().innerText(),/0.5.fixture.*fixture car.*Android 10/);assert.doesNotMatch(await p.locator('main').innerText(),/fixture-contact-only/);assert.equal(await p.locator('main img').count(),0);
  assert.match(await p.getByRole('status').textContent(),/部分数据暂不可用.*Drive/);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const click=n=>p.getByRole('button',{name:n,exact:true}).click();
  await click('下一页');assert.ok((await p.evaluate(()=>calls.at(-1).path)).includes('page=2'));
  await p.getByLabel('关键词').fill('late');await click('查询');
  await p.getByLabel('关键词').fill('new query');await click('查询');await p.evaluate(()=>releaseLate());
  assert.equal(await p.locator('article p').first().textContent(),'new query');
  assert.ok((await p.evaluate(()=>calls.at(-1).path)).includes('page=1'));
  await p.locator('article').last().getByRole('button').click();
  const dialog=p.getByRole('dialog');await dialog.getByText('车机环境：车机环境样本',{exact:true}).waitFor();assert.ok(await dialog.getByText('用户自愿提供的联系信息：fixture-contact-only',{exact:true}).isVisible());await dialog.getByRole('button',{name:'查看原始报告'}).click();
  await dialog.getByText(/fixture-74/).waitFor();assert.equal(await dialog.getByRole('link').getAttribute('href'),'/api/admin/drive/feedback/DR-test/log');
  await dialog.getByRole('textbox',{name:'处理备注（不主动通知用户）'}).fill('车机测试内部记录');
  await click('保存到听屿 Drive');
  const write=await p.evaluate(()=>calls.filter(c=>c.method==='PATCH').at(-1));
  assert.equal(write.path,'/api/admin/drive/feedback/DR-test/management');assert.equal(write.headers['X-Tingyu-Product'],'drive');assert.deepEqual(JSON.parse(write.body),{note:'车机测试内部记录'});
  await p.locator('article').first().getByRole('button').click();await dialog.getByLabel('处理状态').selectOption('verification');
  await click('保存到听屿 Android');
  const aw=await p.evaluate(()=>calls.filter(c=>c.method==='PATCH').at(-1));assert.equal(aw.path,'/api/admin/feedback/TY-test');assert.equal(aw.headers['X-Tingyu-Product'],'android');assert.equal(JSON.parse(aw.body).status,'verification');
  await p.evaluate(()=>start('android','logs','reader'));await p.getByText('附报告工单趋势').click();assert.equal(await p.locator('main table tbody td').nth(1).textContent(),'0 条');assert.equal(await p.locator('article').count(),1);
  await click('查看报告详情');assert.equal(await p.getByRole('dialog').locator('form').count(),0);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await p.evaluate(()=>controller.abort());assert.equal(await p.getByRole('dialog').count(),0);
  await p.addScriptTag({content:'window.renderManagement='+renderUnifiedManagement.toString()});
  await p.evaluate(async()=>{
    const root=document.querySelector('main');window.controller=new AbortController();
    await renderManagement({root,product:'all',view:'releases',role:'admin',signal:controller.signal,openScoped:()=>{},api:async()=>({product:'all',items:[{product:'android',id:'apk-example',versionName:'1.5.311',versionCode:527,channel:'stable',status:'published',apkSizeBytes:62922029},{product:'drive',id:'apk-drive',versionName:'0.5.20',versionCode:44,channel:'private_beta',status:'draft',apkSizeBytes:0}],total:2,pageSize:20,products:{android:{status:'ok',channels:{stable:{versionName:'1.5.311',versionCode:527}}},drive:{status:'ok'}}})})
  });
  assert.match(await p.locator('main').innerText(),/60.01 MB/);assert.match(await p.locator('main').innerText(),/0 B/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.evaluate(async()=>{
    await renderManagement({root:document.querySelector('main'),product:'all',view:'pro',role:'admin',signal:controller.signal,openScoped:()=>{},api:async()=>({product:'all',items:[{product:'android',id:'fixture',kind:'rear_quality_lifetime',status:'active',normalizedStatus:'unused',activatedCount:0},{product:'drive',id:'fixture-drive',kind:'limited',status:'active',normalizedStatus:'used',activatedCount:1}],total:2,pageSize:20,products:{android:{status:'ok'},drive:{status:'ok'}}})});
  });
  assert.match(await p.locator('main').innerText(),/画质永久卡/);assert.match(await p.locator('main').innerText(),/限时授权/);assert.equal(await p.locator('main article .badge').getByText('未使用').count(),1);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.close();console.log('PASS support UI '+width+'px '+theme+' / merged read, filtering, stale response, two routed writes, diagnostic detail, read-only role');
 }
}finally{await b.close();}
