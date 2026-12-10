import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { adminStyle } from '../src/ui.mjs';
import { renderUnifiedSupport } from '../src/unified-ui-support.mjs';
// Isolated browser contract test. All request/response values below are synthetic.
const b=await chromium.launch({headless:true,executablePath:chromium.executablePath()});
try{
 for(const [width,theme] of [[360,'dark'],[390,'light'],[1360,'dark']]){
  const p=await b.newPage({viewport:{width,height:800}});p.setDefaultTimeout(3500);
  await p.route('**/*',r=>r.abort());
  await p.setContent('<meta name="viewport" content="width=device-width"><main class="content" id="root"></main>');
  await p.addStyleTag({content:adminStyle});await p.addScriptTag({content:'window.renderSupport='+renderUnifiedSupport.toString()});
  await p.evaluate(async theme=>{
    document.documentElement.dataset.theme=theme;window.calls=[];window.records=[
      {product:'android',id:'TY-test',description:'<img src=x onerror=alert(1)>',status:'pending',hasLog:true},
      {product:'drive',id:'DR-test',description:'Drive sample',status:'open',hasLog:true}];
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
  assert.equal(await p.locator('article').count(),2);assert.equal(await p.locator('main img').count(),0);
  assert.match(await p.getByRole('status').textContent(),/部分数据暂不可用.*Drive/);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const click=n=>p.getByRole('button',{name:n,exact:true}).click();
  await click('下一页');assert.ok((await p.evaluate(()=>calls.at(-1).path)).includes('page=2'));
  await p.getByLabel('关键词').fill('late');await click('查询');
  await p.getByLabel('关键词').fill('new query');await click('查询');await p.evaluate(()=>releaseLate());
  assert.equal(await p.locator('article p').first().textContent(),'new query');
  assert.ok((await p.evaluate(()=>calls.at(-1).path)).includes('page=1'));
  await p.locator('article').last().getByRole('button').click();
  const dialog=p.getByRole('dialog');await dialog.getByRole('button',{name:'查看原始报告'}).click();
  await dialog.getByText(/fixture-74/).waitFor();assert.equal(await dialog.getByRole('link').getAttribute('href'),'/api/admin/drive/feedback/DR-test/log');
  await dialog.getByRole('textbox',{name:'处理备注（不主动通知用户）'}).fill('车机测试内部记录');
  await click('保存到听屿 Drive');
  const write=await p.evaluate(()=>calls.filter(c=>c.method==='PATCH').at(-1));
  assert.equal(write.path,'/api/admin/drive/feedback/DR-test/management');assert.equal(write.headers['X-Tingyu-Product'],'drive');assert.deepEqual(JSON.parse(write.body),{note:'车机测试内部记录'});
  await p.locator('article').first().getByRole('button').click();await dialog.getByLabel('处理状态').selectOption('verification');
  await click('保存到听屿 Android');
  const aw=await p.evaluate(()=>calls.filter(c=>c.method==='PATCH').at(-1));assert.equal(aw.path,'/api/admin/feedback/TY-test');assert.equal(aw.headers['X-Tingyu-Product'],'android');assert.equal(JSON.parse(aw.body).status,'verification');
  await p.evaluate(()=>start('android','logs','reader'));await p.getByText('附报告工单趋势').click();assert.match(await p.locator('main').innerText(),/Android：0/);assert.equal(await p.locator('article').count(),1);
  await click('查看报告详情');assert.equal(await p.getByRole('dialog').locator('form').count(),0);await p.evaluate(()=>controller.abort());assert.equal(await p.getByRole('dialog').count(),0);
  await p.close();console.log('PASS support UI '+width+'px '+theme+' / merged read, filtering, stale response, two routed writes, diagnostic detail, read-only role');
 }
}finally{await b.close();}
