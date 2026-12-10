// Local two-service integration: actual Worker routes, real in-memory SQLite and fake R2.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import worker from '../src/index.mjs';
import {fixture} from './harness.mjs';
import {hash} from '../src/security.mjs';

const driveRoot=process.env.DRIVE_FEEDBACK_SERVER || 'D:/tingyu-drive/tingyu-android/feedback-server';
const driveModule=path=>import(pathToFileURL(resolve(driveRoot,path)).href);
const {fixture:driveFixture}=await driveModule('test/harness.mjs');
const {driveConsoleRequest}=await driveModule('src/drive-console-router.mjs');
const {driveLicenseRoute}=await driveModule('src/drive-license.mjs');
const {driveProductRoute}=await driveModule('src/drive-product.mjs');
const android=fixture(),drive=driveFixture();
if(!drive.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='drive_feedback_admin_history'").get()){
  drive.sql.exec(await readFile(resolve(driveRoot,'migrations/0021_drive_feedback_admin_history.sql'),'utf8'));
}
if(!drive.sql.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='drive_telemetry_devices'").get()){
  drive.sql.exec(await readFile(resolve(driveRoot,'migrations/0022_drive_telemetry.sql'),'utf8'));
}
const owner='isolated-test-console-owner';
android.env.CONSOLE_OWNER_VERIFIER=await hash(owner);
android.env.DRIVE_CONSOLE={fetch:req=>driveConsoleRequest(req,drive.env,driveLicenseRoute,driveProductRoute)};
let broken=false;
const binding=android.env.DRIVE_CONSOLE.fetch;
android.env.DRIVE_CONSOLE.fetch=req=>broken?Promise.resolve(Response.json({error:'fixture_unavailable'},{status:503})):binding(req);
const now=Date.now(), ty='TY-e8575ade-3b2b-401b-bcab-063c5c451003', ty2='TY-f8575ade-3b2b-401b-bcab-063c5c451004', dr='DR-af964bf2-adf9-4ca8-859c-45738ea2bb42';
const log=Buffer.from(JSON.stringify({events:[{type:'synthetic report'}]})),logHash=await hash(log);
const ins=android.sql.prepare(`INSERT INTO feedback(id,created_at,expires_at,idempotency_hash,status_hash,payload_hash,category,version,version_code,git_commit,model,os,severity,issue_id,description,steps,metadata,log_key,log_hash,log_bytes,phase,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
const put=(id,bytes)=>ins.run(id,now-1000,now+86400000,id+'-idem',id+'-status',id+'-payload','crash','1.5.TEST',901,'fixture','phone','14','low','abcdef0123456789','Android 合成反馈 '+id,'点击播放','{}',bytes?'logs/'+id+'.json':null,bytes?logHash:null,bytes,'ready',now);
put(ty,log.byteLength);put(ty2,0);await android.bucket.put('logs/'+ty+'.json',log);
drive.sql.prepare('INSERT INTO drive_product_feedback(id,channel,category,description,version_code,created_at,expires_at,status,ready,log_sha256,log_size) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(dr,'stable','bug','Drive 合成反馈',902,now,now+86400000,'open',1,logHash,log.byteLength);
await drive.bucket.put('drive-diagnostics/'+dr+'/'+logHash+'.json',log);
const originalFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw Error('No external fetch in local integration test');};
let origin;
const server=createServer(async(req,res)=>{
  try {
    const chunks=[];for await(const b of req)chunks.push(b);
    const method=req.method||'GET';
    const request=new Request(origin+req.url,{method,headers:req.headers,...(!['GET','HEAD'].includes(method)?{body:Buffer.concat(chunks)}:{})});
    const response=await worker.fetch(request,android.env);
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch(e){console.error('LOCAL HANDLER',e.message);res.writeHead(500);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:chromium.executablePath()});
 for(const [width,theme] of [[360,'dark'],[390,'light'],[1440,'dark'],[1920,'light']]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block',acceptDownloads:true});
  await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const page=await ctx.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/admin');await page.locator('#token').fill(owner);await page.getByRole('button',{name:'登录',exact:true}).click();await page.locator('#dashboard:not([hidden])').waitFor();
  await page.locator('#theme-mode').selectOption(theme);
  const root=page.locator('#view-unified'); const nav=async name=>{
   if(width<768){await page.locator('.mnav-btn[data-mgroup=feedback]').click();await page.getByRole('tab',{name,exact:true}).click();}
   else await page.locator('.nav-item').filter({hasText:name}).click();
  };
  await nav('用户反馈');await root.getByRole('button',{name:'查看并处理'}).first().waitFor();assert.equal(await root.locator('article').count(),3);
  await nav('诊断日志');await root.getByRole('button',{name:'查看报告详情'}).first().waitFor();assert.equal(await root.locator('article').count(),2);
  assert.equal(await root.locator('article').filter({hasText:'闪退关联报告'}).count(),1);assert.equal(await root.getByRole('link',{name:'下载原始报告'}).count(),2);
  await root.locator('article').filter({hasText:ty}).getByRole('button',{name:'查看报告详情'}).click();await page.getByRole('dialog').getByRole('button',{name:'查看原始报告'}).click();await page.getByRole('dialog').getByText(/synthetic report/).waitFor();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('dialog').getByRole('link',{name:'下载原始报告'}).click()]);assert.equal(download.suggestedFilename(),ty+'.json');await page.getByRole('dialog').getByRole('button',{name:'关闭'}).click();
  await nav('问题聚合');await root.getByRole('button',{name:'查看关联记录'}).waitFor();assert.equal(await root.locator('article').count(),1);assert.match(await root.innerText(),/Drive 暂无可靠/);
  await root.getByRole('button',{name:'查看关联记录'}).click();await page.getByRole('dialog').getByRole('button',{name:'查看原反馈'}).first().waitFor();assert.equal(await page.getByRole('dialog').locator('article').count(),2);
  await page.getByRole('dialog').getByRole('button',{name:'查看原反馈'}).first().click();await page.getByRole('dialog').getByRole('button',{name:'返回问题组'}).waitFor();await page.getByRole('dialog').getByRole('button',{name:'返回问题组'}).click();await page.getByRole('dialog').getByRole('button',{name:'查看原反馈'}).first().waitFor();await page.getByRole('dialog').getByRole('button',{name:'关闭'}).click();
  await root.getByRole('button',{name:'查看关联记录'}).click();await page.getByText('编辑 Android 问题状态和修复记录').click();
  await page.getByRole('dialog').getByLabel('问题状态').selectOption('confirmed');await page.getByRole('dialog').getByLabel('问题标题').fill('Synthetic group');await page.getByRole('dialog').getByRole('button',{name:'保存到听屿 Android'}).click();await page.getByRole('dialog').waitFor({state:'hidden'});await root.locator('article').getByText('Synthetic group',{exact:true}).waitFor();assert.equal(android.sql.prepare('SELECT workflow_stage FROM issue_notes WHERE issue_id=?').get('abcdef0123456789').workflow_stage,'confirmed');
  await page.locator('[data-console-product=drive]').click();await root.getByText('暂无符合条件的可靠问题组。').waitFor();assert.equal(await root.locator('article').count(),0);
  await page.goBack();await root.getByRole('button',{name:'查看关联记录'}).waitFor();assert.equal(await page.locator('[data-console-product=all]').getAttribute('aria-pressed'),'true');
  await page.goForward();await root.getByText('暂无符合条件的可靠问题组。').waitFor();assert.equal(await page.locator('[data-console-product=drive]').getAttribute('aria-pressed'),'true');
  await page.reload();await root.getByText('暂无符合条件的可靠问题组。').waitFor();assert.equal(await page.locator('#page-title').textContent(),'问题聚合');assert.equal(await page.locator('[data-console-product=drive]').getAttribute('aria-pressed'),'true');
  await page.locator('[data-console-product=all]').click();await root.getByRole('button',{name:'查看关联记录'}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  await ctx.close();console.log('PASS real two Worker support '+width+' '+theme+' : 3 feedback/2 logs/1 issue/linked raw/actual verified download/history/scope/reload');
 }
}finally{await browser?.close();await new Promise(r=>server.close(r));globalThis.fetch=originalFetch;android.sql.close();drive.sql.close();}
