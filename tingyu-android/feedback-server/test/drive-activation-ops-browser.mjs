// Exercise the actual generated unified console. No production traffic, assets or credentials.
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {adminPage,adminScript,adminStyle} from '../src/ui.mjs';
const browser=await chromium.launch({headless:true});
const base='/api/admin/drive/activation-config';const qid='00000000-0000-4000-8000-000000000002';const qid2='00000000-0000-4000-8000-000000000003';const sid='00000000-0000-4000-8000-000000000001';
const sample={revision:0,updatedAt:0,launchPriceCents:690,originalPriceCents:null,showOriginalPrice:false,showActivityLabel:true,activityLabel:'首发体验价',productName:'听屿 Drive',title:'音乐，随行。',subtitle:'专为车载场景打造的音乐体验。',entitlementText:'一次购买，永久激活。',sessionTtlMinutes:30,purchaseUrl:null,purchaseEnabled:false,purchaseButtonText:'购买并激活',redeemButtonText:'已有卡密，立即兑换',redeemHelp:'输入卡密',successText:'激活成功',helpText:'帮助',supportContact:'',notice:'',steps:[],contactEnabled:false,contactQQ:'',contactQrImage:null,contactNote:'',features:[{id:'music',icon:'music',name:'车机音乐',visible:true,order:0}],images:[]};
try{
for(const [w,h,colorScheme] of [[360,800,'dark'],[390,844,'light'],[1440,900,'dark']]){
const ctx=await browser.newContext({viewport:{width:w,height:h},colorScheme,serviceWorkers:'block'});
let draft=structuredClone(sample),published=structuredClone(sample),calls=[],failure=[];
await ctx.route('**/*',async route=>{
 const r=route.request(),u=new URL(r.url()),p=u.pathname,m=r.method();assert.equal(u.origin,'http://127.0.0.1:48713');let out={},t='application/json',code=200;
 if(p==='/admin'){out=adminPage;t='text/html'}else if(p==='/admin/app.js'){out=adminScript;t='application/javascript'}else if(p==='/admin/app.css'){out=adminStyle;t='text/css'}else if(p==='/api/admin/session')out={role:'admin',driveAccess:true};
 else if(p.startsWith('/api/admin/unified/'))out={product:'all',partial:true,products:{},series:[],items:[],metrics:[],range:{}};
 else if(p.startsWith(base)||p==='/api/admin/drive/activation-sessions'){
 calls.push([p,m]);if(m!=='GET')assert.equal(r.headers()['x-tingyu-product'],'drive');
 if(p===base&&m==='PATCH'){const x=r.postDataJSON();assert.equal(x.expectedRevision,draft.revision);draft={...x.config,revision:draft.revision+1};out={draft,published}}
 else if(p===base+'/publish'){const x=r.postDataJSON();assert.equal(x.confirm,true);assert.equal(x.expectedRevision,draft.revision);if(draft.purchaseEnabled)assert.equal(x.purchaseVerified,true);published=structuredClone(draft);out={draft,published}}
 else if(p===base)out={draft,published};
 else if(p===base+'/audit')out={items:[{action:'draft',revision:1,createdAt:1785657600000}]};
 else if(p===base+'/contact-qr'&&m==='POST'){const id=calls.filter(([p,m])=>p===base+'/contact-qr'&&m==='POST').length===1?qid:qid2;out={id,url:'https://drive-api.20262000.xyz/api/drive/activation/assets/'+id,alt:'',visible:true,order:0}}
 else if(p===base+'/images'&&m==='GET')out={items:[{id:qid,url:'https://drive-api.20262000.xyz/api/drive/activation/assets/'+qid,purpose:'contact-qr'},{id:sid,url:'https://drive-api.20262000.xyz/api/drive/activation/assets/'+sid,purpose:'marketing'}]};
 else if(p===base+'/images'&&m==='POST')out={id:sid,url:'https://drive-api.20262000.xyz/api/drive/activation/assets/'+sid,alt:'',visible:true,order:0};
 else if([base+'/images/'+sid,base+'/images/'+qid,base+'/images/'+qid2].includes(p)){out=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/e8AAAAASUVORK5CYII=','base64');t='image/png'}
 else if(p==='/api/admin/drive/activation-sessions')out={items:[{id:'test',pairingCode:'A123',status:'activated',licenseHint:'…0123'}],total:1,page:1,limit:20};
 }else code=404;
 await route.fulfill({status:code,contentType:t,body:t==='application/json'?JSON.stringify(out):out});
});
const p=await ctx.newPage();p.setDefaultTimeout(6500);p.on('pageerror',e=>failure.push(e.message));
await p.goto('http://127.0.0.1:48713/admin');await p.locator('#dashboard').waitFor({state:'visible'});
if(w<768){await p.locator('[data-mgroup=system]').click();await p.locator('#mobile-subtabs').getByRole('tab',{name:'激活与首发运营'}).click()}
else await p.locator('.nav-item[data-view=activationOps]').click();
const root=p.locator('.activation-ops'),b=s=>root.getByRole('button',{name:s,exact:true});
await root.getByLabel('商品名称').waitFor();assert.ok(await root.getByLabel('开放购买入口').isEnabled());
assert.ok(await b('发布已保存草稿').isDisabled());assert.ok(await b('保存草稿').isEnabled());
await root.getByLabel('商品名称').fill('');await b('保存草稿').click();await root.locator('[name=productName][aria-invalid=true]').waitFor();assert.match(await root.locator('.ao-action-message').innerText(),/商品名称.*不能为空/);
assert.equal(calls.filter(([_,m])=>m==='PATCH').length,0);
await root.getByLabel('商品名称').fill('听屿 Drive');const link=root.locator('[name=purchaseUrl]'),toggle=root.getByLabel('开放购买入口');
await toggle.check();await link.fill('http://ifdian.net/item/example');
await b('保存草稿').click();await root.locator('[name=purchaseUrl][aria-invalid=true]').waitFor();
assert.equal(await link.inputValue(),'http://ifdian.net/item/example');assert.equal(await toggle.isChecked(),true);
await toggle.uncheck();await b('保存草稿').click();await root.locator('[name=purchaseUrl][aria-invalid=true]').waitFor();assert.equal(calls.filter(([_,m])=>m==='PATCH').length,0);
await link.clear();
await root.getByLabel('商品名称').fill('听屿 Drive');
for(const key of ['purchaseButtonText','redeemHelp','successText','helpText','supportContact','contactNote'])await root.locator('[name='+key+']').fill('');
await b('保存草稿').click();await root.getByText('草稿已保存，线上版本未改变。').waitFor();
assert.equal(published.revision,0);assert.ok(draft.revision>0);
await b('重新读取服务器配置').click();await root.getByText('已读取最新草稿及发布状态。').waitFor();assert.ok(await b('发布已保存草稿').isEnabled());
assert.equal(await root.locator('[name=helpText]').inputValue(),'');
const preview=root.locator('.ao-preview');
assert.equal(await preview.locator('.ao-contact-preview').count(),0);await root.getByLabel('显示联系开发者入口').check();
assert.equal(await preview.locator('.ao-contact-preview').count(),0);
await root.getByLabel('QQ 号码').fill('123456789');await root.getByLabel('联系说明（可选）').fill('本地测试');
assert.match(await preview.innerText(),/QQ：123456789/);assert.equal(await preview.locator('.ao-contact-preview img').count(),0);
await root.getByLabel('QQ 号码').clear();assert.equal(await preview.locator('.ao-contact-preview').count(),0);
const [qrChooser]=await Promise.all([p.waitForEvent('filechooser'),b('上传 QQ 联系二维码').click()]);
await qrChooser.setFiles({name:'fixture-qr.png',mimeType:'image/png',buffer:Buffer.from([1,2,3])});
await root.getByText('QQ 联系二维码已上传。请核对预览，保存草稿并发布后才会对用户生效。').waitFor();
assert.equal(await preview.locator('.ao-contact-preview img').count(),1);
assert.doesNotMatch(await preview.innerText(),/QQ：/);
await root.getByLabel('显示 QQ 联系二维码').uncheck();assert.equal(await preview.locator('.ao-contact-preview').count(),0);
await root.getByLabel('显示 QQ 联系二维码').check();
await root.getByLabel('显示联系开发者入口').uncheck();assert.equal(await preview.locator('.ao-contact-preview').count(),0);
await root.getByLabel('显示联系开发者入口').check();
const [replaceChooser]=await Promise.all([p.waitForEvent('filechooser'),b('替换 QQ 联系二维码').click()]);
await replaceChooser.setFiles({name:'fixture-qr-2.png',mimeType:'image/png',buffer:Buffer.from([1,2,3])});
await p.locator('.ao-contact-assets img[src$="000000000003"]').waitFor({state:'attached'});
await b('从草稿移除 QQ 二维码').click();assert.equal(await preview.locator('.ao-contact-preview').count(),0);
await b('管理已上传的 QQ 二维码').click();await b('设为联系二维码').waitFor();await b('设为联系二维码').click();
await root.getByLabel('QQ 号码').fill('123456789');
await b('管理已上传素材').click();await b('加入草稿').waitFor();assert.equal(await b('加入草稿').count(),1);
await b('管理已上传的 QQ 二维码').click();await b('永久删除二维码素材').waitFor();assert.equal(await root.getByRole('button',{name:'永久删除二维码素材'}).isDisabled(),true);
for(const name of ['车机竖屏','手机激活页','车机横屏']){await b(name).click();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal(await root.locator('.ao-preview button').count(),0)}
await root.getByLabel('活动标签（可选）',{exact:true}).fill('首发体验价（本地测试）');await b('添加权益').click();await root.locator('[name=featureName]').last().fill('本地测试权益');await b('保存草稿').click();await root.getByText('草稿已保存，线上版本未改变。').waitFor();
assert.equal(published.activityLabel,'首发体验价');assert.equal(draft.features.length,2);
await b('发布已保存草稿').click();await root.getByRole('dialog').getByRole('button',{name:'取消'}).click();assert.equal(calls.filter(([p])=>p.endsWith('/publish')).length,0);
const [fileChooser]=await Promise.all([p.waitForEvent('filechooser'),b('上传宣传图片').click()]);await fileChooser.setFiles({name:'sample.png',mimeType:'image/png',buffer:Buffer.from([1,2,3])});try{await root.getByText('图片已上传。请保存草稿，发布后才会对用户生效。').waitFor()}catch(e){console.error('upload-check',await root.locator('.ao-action-message').innerText(),calls.slice(-6),failure);throw e};await b('保存草稿').click();await root.getByText('草稿已保存，线上版本未改变。').waitFor();
await root.getByLabel('爱发电车机专属商品链接').fill('https://ifdian.net/item/local-fixture?plan_id=synthetic');await root.getByLabel('开放购买入口').check();await b('保存草稿').click();await b('发布已保存草稿').click();const d=root.getByRole('dialog');assert.ok(await d.getByRole('button',{name:'确认'}).isDisabled());await d.locator('input[type=checkbox]').check();await d.getByRole('button',{name:'确认'}).click();await root.getByText('新配置已发布。').waitFor();assert.equal(published.images.length,1);assert.equal(published.contactQQ,'123456789');assert.equal(published.contactQrImage.id,qid);assert.equal(published.contactEnabled,true);assert.ok(await b('发布已保存草稿').isDisabled());assert.match(await root.locator('.ao-phase').innerText(),/已发布/);
await b('扫码与兑换记录').click();await root.getByText('设备配对号 A123').waitFor();assert.ok(await b('设备授权与人工解绑 / 换绑').isVisible());await b('配置操作记录').click();await root.getByText('保存草稿',{exact:true}).waitFor();assert.deepEqual(failure,[]);
await ctx.close();console.log('PASS actual unified console activation UI '+w+'x'+h+' '+colorScheme+'; isolated draft/publish/asset/records, no external requests');
}
}finally{await browser.close()}
