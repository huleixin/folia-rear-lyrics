// Exercise actual login, admin proxy, Drive worker, SQLite CAS, UI and reload. No production traffic.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import worker from '../src/index.mjs';
import {fixture} from './harness.mjs';
import {hash} from '../src/security.mjs';
const driveRoot=process.env.DRIVE_FEEDBACK_SERVER||'D:/tingyu-drive/tingyu-android/feedback-server';
const imp=p=>import(pathToFileURL(resolve(driveRoot,p)).href);
const {fixture:driveFixture}=await imp('test/harness.mjs'),{driveConsoleRequest}=await imp('src/drive-console-router.mjs'),{driveLicenseRoute}=await imp('src/drive-license.mjs'),{driveProductRoute}=await imp('src/drive-product.mjs');
const android=fixture(),drive=driveFixture();
for(const [table,migration] of [['drive_activation_config','0023_drive_activation_config.sql'],['drive_activation_contact_qr','0025_drive_activation_contact_qr.sql']])if(!drive.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(table))drive.sql.exec(await readFile(resolve(driveRoot,'migrations',migration),'utf8'));
const owner='synthetic-owner-only-in-isolated-fixture';android.env.CONSOLE_OWNER_VERIFIER=await hash(owner);
android.env.DRIVE_CONSOLE={fetch:req=>driveConsoleRequest(req,drive.env,driveLicenseRoute,driveProductRoute)};
const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('No external calls in fixture')};
let origin,browser;
const server=createServer(async(req,res)=>{
 try{const chunks=[];for await(const c of req)chunks.push(c);const method=req.method||'GET';const request=new Request(origin+req.url,{method,headers:req.headers,...(!['GET','HEAD'].includes(method)?{body:Buffer.concat(chunks)}:{})});
 const out=await worker.fetch(request,android.env);res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()))}catch(e){console.error('fixture handler',e.message);res.writeHead(500);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));origin='http://127.0.0.1:'+server.address().port;
try{
 browser=await chromium.launch({headless:true});const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
 await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());const page=await ctx.newPage();page.setDefaultTimeout(10000);
 let browserErrors=[];page.on('pageerror',e=>browserErrors.push(e.message));
 await page.goto(origin+'/admin');await page.locator('#token').fill(owner);await page.getByRole('button',{name:'登录',exact:true}).click();
 await page.locator('.nav-item[data-view=activationOps]').click();const root=page.locator('.activation-ops'),btn=n=>root.getByRole('button',{name:n,exact:true});
 await root.getByLabel('商品名称').waitFor();assert.ok(await btn('发布已保存草稿').isDisabled());
 await root.locator('[name=productName]').fill('');await btn('保存草稿').click();await root.locator('[name=productName][aria-invalid=true]').waitFor();
 await root.locator('[name=productName]').fill('听屿 Drive');
 await root.locator('[name=title]').fill('本地合成运营草稿');
 for(const key of ['purchaseButtonText','redeemHelp','successText','helpText','supportContact','contactNote','subtitle','activityLabel','notice'])await root.locator('[name='+key+']').fill('');
 await root.locator('[name=purchaseUrl]').fill('not-a-valid-url');
 await root.getByLabel('QQ 号码').fill('invalid-qq');
 await btn('保存草稿').click();await root.getByText('草稿已保存，线上版本未改变。',{exact:true}).waitFor();
 const row=()=>drive.sql.prepare('SELECT draft_revision,published_revision,draft_json,published_json FROM drive_activation_config WHERE id=1').get();
 assert.equal(row().draft_revision,1);assert.equal(row().published_revision,0);const cfg=JSON.parse(row().draft_json);assert.equal(cfg.purchaseEnabled,false);assert.equal(cfg.purchaseUrl,null);assert.equal(cfg.contactQQ,'');
 await page.reload();await root.locator('[name=title]').waitFor();assert.equal(await root.locator('[name=title]').inputValue(),'本地合成运营草稿');assert.ok(await btn('发布已保存草稿').isEnabled());assert.match(await root.locator('.ao-phase').innerText(),/等待发布/);
 await btn('发布已保存草稿').click();await root.getByRole('dialog').getByRole('button',{name:'确认',exact:true}).click();await root.getByText('新配置已发布。',{exact:true}).waitFor();
 assert.equal(row().published_revision,1);assert.equal(JSON.parse(row().published_json).title,'本地合成运营草稿');assert.ok(await btn('发布已保存草稿').isDisabled());assert.match(await root.locator('.ao-phase').innerText(),/已发布/);
 await page.reload();await root.locator('[name=title]').waitFor();assert.equal(await root.locator('[name=title]').inputValue(),'本地合成运营草稿');assert.ok(await btn('发布已保存草稿').isDisabled());
 assert.deepEqual(browserErrors,[]);assert.deepEqual(drive.sql.prepare("SELECT action FROM drive_activation_config_audit ORDER BY created_at").all().map(x=>x.action),['draft','publish']);
 await ctx.close();console.log('PASS actual owner session -> unified management proxy -> Drive SQLite save/publish/reload; safe optional blanks and disabled fields, no external calls');
}finally{await browser?.close();await new Promise(r=>server.close(r));globalThis.fetch=oldFetch;android.sql.close();drive.sql.close()}
