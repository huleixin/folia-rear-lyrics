// Real generated admin UI, isolated fixture API requests only. No mutation.
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {adminPage,adminScript,adminStyle} from '../src/ui.mjs';
const browser=await chromium.launch({headless:true});
const mobile={id:'fixture-account',status:'active',tier:'pro',hifi_pro_active:1,rear_quality_source:'card',active_device_count:1,max_devices:1,last_unbound_at:1785657600000,recovery_state:'available',last_recovery_at:1785657601000,last_recovery_result:'denied',last_recovery_reason:'device_limit_reached',recoveryCode:'MUST_NOT_RENDER_THIS_CODE'};
const drive={id:'fixture-binding',license_id:'fixture-lic',code_hint:'1234',kind:'permanent',bound_at:1785657600000,updated_at:1785657600000,unbound_at:1785657601000,recovery_state:'historical_unverifiable',recent_recovery:{createdAt:1785657602000,result:'denied',reason:'historical_unverifiable'},recoveryCode:'MUST_NOT_RENDER_THIS_CODE'};
try{
for(const [width,height,colorScheme] of [[360,800,'dark'],[390,844,'light'],[1440,900,'dark']]){
 const ctx=await browser.newContext({viewport:{width,height},colorScheme,serviceWorkers:'block'});
 await ctx.route('**/*',async route=>{
  const request=route.request(),u=new URL(request.url()),p=u.pathname;assert.equal(u.origin,'http://127.0.0.1:48719');assert.equal(request.method(),'GET');
  let out={},t='application/json',status=200;if(p==='/admin'){out=adminPage;t='text/html'}else if(p==='/admin/app.js'){out=adminScript;t='application/javascript'}else if(p==='/admin/app.css'){out=adminStyle;t='text/css'}else if(p==='/api/admin/session')out={role:'admin',driveAccess:true};
  else if(p.startsWith('/api/admin/unified/'))out={product:'all',partial:true,products:{android:{status:'ok'},drive:{status:'ok'}},series:[],items:[],metrics:[],total:0,range:{}};
  else if(p==='/api/admin/pro/accounts')out={items:[mobile],devices:[],page:1,total:1,pageSize:15};
  else if(p==='/api/admin/drive/devices')out={items:[drive],page:1,total:1,limit:20};
  else if(p.includes('/api/admin/'))out={items:[],total:0,devices:[],accounts:[],page:1,pageSize:15};
  else status=404;
  await route.fulfill({status,contentType:t,body:t==='application/json'?JSON.stringify(out):out});
 });
 const page=await ctx.newPage();page.setDefaultTimeout(6000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:48719/admin');await page.locator('#dashboard').waitFor({state:'visible'});
 // Mount the existing pro account list through its real browser-entry loader, no data mutation.
 await page.locator('[data-console-product=android]').click();
 if(width<768){await page.locator('[data-mgroup=system]').click();await page.locator('#mobile-subtabs').getByRole('tab',{name:'卡密与权益'}).click()}else await page.locator('.nav-item[data-view=pro]').click();
 const androidEntry=page.getByRole('button',{name:/编辑|管理.*卡密|打开 听屿 Android/});
 // Scope to Android existing management via the same controller used by scoped product action.
 await page.evaluate(()=>switchView('pro',{scoped:'android'}));await page.evaluate(async()=>{await loadProAccounts();document.getElementById('pro-accounts-list').closest('[hidden]')?.removeAttribute('hidden')});
 const list=page.locator('#pro-accounts-list');await list.getByText('听屿 Android · 换机恢复诊断').waitFor({state:'attached'});
 assert.match(await list.innerText(),/已配置（不能验证用户本地保存的副本）/);assert.match(await list.innerText(),/已拒绝 · 原因：设备名额已满/);assert.doesNotMatch(await list.innerText(),/MUST_NOT_RENDER/);
 await page.locator('[data-console-product=drive]').click();
 await page.evaluate(()=>switchView('devices',{scoped:'drive'}));
 const driveRoot=page.locator('.drive-embedded');await driveRoot.getByText('恢复码状态：历史解绑，当前无法验证').waitFor();
 assert.match(await driveRoot.innerText(),/永久授权/);assert.match(await driveRoot.innerText(),/最近解绑：/);assert.doesNotMatch(await driveRoot.innerText(),/MUST_NOT_RENDER/);
 await driveRoot.getByRole('button',{name:'核验后人工恢复'}).click();
 const verify=page.getByRole('dialog');await verify.getByText(/已独立核验用户身份、真实购买、对应历史绑定/).waitFor();
 await verify.getByRole('button',{name:'取消'}).click();
 assert.equal(await page.getByRole('dialog').count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 console.log('PASS recovery summaries '+width+'x'+height+' '+colorScheme);await ctx.close();
}
}finally{await browser.close()}
