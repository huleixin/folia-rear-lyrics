// Exercise product-specific management on actual browser bundle without real writes.
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {drivePage,driveScript,productStyle} from '../src/unified-drive.mjs';
import {adminStyle} from '../src/ui.mjs';
const browser=await chromium.launch({headless:true});
try{
for(const [width,height,colorScheme] of [[360,800,'dark'],[390,844,'light'],[1440,900,'dark']]){
const ctx=await browser.newContext({viewport:{width,height},colorScheme,serviceWorkers:'block'});
let gets=[],submitted=[];
const product='drive',channel='private_beta',versionName='0.5.fixture',versionCode=59;
await ctx.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url()),p=u.pathname;
 assert.equal(u.origin,'http://127.0.0.1:48728');
 if(req.method()!=='GET'){assert.equal(p,'/api/admin/drive/licenses');assert.equal(req.method(),'POST');submitted.push(req.postDataJSON());await route.fulfill({contentType:'application/json',body:'{"codes":[]}'});return}gets.push(u.pathname+u.search);
 let body={},contentType='application/json',status=200;
 if(p==='/admin/drive'){body=drivePage;contentType='text/html'}
 else if(p==='/admin/drive.js'){body=driveScript;contentType='application/javascript'}
 else if(p==='/admin/app.css'){body=adminStyle;contentType='text/css'}
 else if(p==='/api/admin/session')body={role:'admin',driveAccess:true};
 else if(p==='/api/admin/drive/licenses')body={items:[{id:'fixture',kind:'permanent',code_hint:'1234',device_cap:1,active_devices:1}],page:1,total:1,limit:25};
 else if(p==='/api/admin/drive/releases')body={items:[{id:'fixture',channel,version_name:versionName,version_code:versionCode,status:'published',apk_size_bytes:123456,created_at:1785657600000}]};
 else if(p==='/api/admin/drive/beta/grants')body={items:[{id:'fixture-grant',label:'合成内测用户',created_at:1785657600000,expires_at:Date.now()+86400000}]};
 else if(p==='/api/admin/unified/release-ops'){const view=u.searchParams.get('view'),row={product,channel,versionName,versionCode};
 body={view,product,total:1,sources:{drive:{status:'ok',total:1}},items:[view==='nodes'?{...row,label:'本地测试节点',nodeType:'fixture',address:'https://example.invalid/drive.apk',status:'verified',verified:true}:view==='history'?{...row,action:'published',result:'success',createdAt:1785657600000}:{...row,updateEnabled:true,forceUpdate:false,minSupportedVersionCode:1,policyRevision:5}]}}
 else if(!p.startsWith('/api/admin'))status=404;
 await route.fulfill({status,contentType,body:contentType==='application/json'?JSON.stringify(body):body});
});
const p=await ctx.newPage();p.setDefaultTimeout(7000);let errors=[];
p.on('pageerror',e=>errors.push(e.message));await p.goto('http://127.0.0.1:48728/admin/drive');
const nav=v=>p.locator('[data-drive-view='+v+']').filter({visible:true});
const main=p.locator('#drive-content');
await nav('licenses').click();const auth=main.getByLabel('授权渠道',{exact:true}),duration=main.getByLabel('有效期限',{exact:true});
try{assert.equal(await auth.inputValue(),'formal')}catch(e){console.log(await main.innerText(),errors);throw e};assert.equal(await duration.inputValue(),'permanent');
assert.equal(await main.getByLabel('设备上限').inputValue(),'1');assert.equal(await main.getByLabel('有效天数',{exact:true}).isVisible(),false);await auth.selectOption('beta');assert.equal(await duration.inputValue(),'limited');assert.ok(await duration.locator('option[value=permanent]').evaluate(o=>o.disabled));
assert.equal(await main.getByLabel('有效天数',{exact:true}).isVisible(),true);
await auth.selectOption('formal');await duration.selectOption('permanent');
assert.equal(await main.getByLabel('有效天数',{exact:true}).isVisible(),false);
p.once('dialog',d=>d.accept());await main.getByRole('button',{name:'生成 Drive 卡密'}).click();
await p.getByRole('dialog').getByRole('button',{name:'完成'}).click();assert.equal(submitted.length,1);assert.equal(Object.hasOwn(submitted[0],'durationDays'),false);assert.equal(submitted[0].authorizationChannel,'formal');assert.equal(submitted[0].validityType,'permanent');
await nav('releases').click();await main.getByText('听屿 Drive '+versionName).waitFor();assert.equal(await main.getByText('创建版本草稿').isVisible(),false);
await nav('publish').click();await main.getByText('创建版本草稿').waitFor();
await nav('policy').click();await main.getByText('强制更新：否').waitFor();assert.equal(await main.getByText('创建版本草稿').count(),0);
await nav('nodes').click();await main.getByText('下载地址：https://example.invalid/drive.apk').waitFor();
await nav('audit').click();await main.getByText('操作：已发布').waitFor();
await nav('grants').click();await main.getByText('合成内测用户').waitFor();assert.ok(await main.getByText('强制更新：否').isVisible());
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
assert.deepEqual(errors,[]);assert.ok(gets.some(x=>x.includes('view=beta')));
console.log('PASS product-specific release/entitlements '+width+'x'+height);await ctx.close();
}
}finally{await browser.close()}
