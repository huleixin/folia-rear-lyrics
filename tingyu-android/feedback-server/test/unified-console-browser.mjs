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
const now=Date.now();
// Isolated actual beta policy/release and invite. No signing or real production action.
if(!drive.sql.prepare("SELECT name FROM pragma_table_info('drive_product_feedback') WHERE name='version_name'").get())drive.sql.exec(await readFile(resolve(driveRoot,'migrations/0027_drive_feedback_v2.sql'),'utf8'));
if(!drive.sql.prepare("SELECT name FROM pragma_table_info('drive_product_announcements') WHERE name='presentation'").get())drive.sql.exec(await readFile(resolve(driveRoot,'migrations/0028_drive_announcement_presentation.sql'),'utf8'));
drive.sql.prepare("INSERT INTO drive_product_releases(id,status,channel,version_name,version_code,git_commit,release_notes,apk_sha256,apk_cert_sha256,apk_size_bytes,download_url,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run('fixture-beta-release','published','private_beta','0.5.77-fixture',77,'fixture-sha','fixture notes','a'.repeat(64),'b'.repeat(64),4096,null,now-2000);
drive.sql.prepare("INSERT INTO drive_product_policies(channel,revision,release_id,reason,confirm_nonce,manifest_json,created_at) VALUES(?,?,?,?,?,?,?)").run('private_beta',5,'fixture-beta-release','fixture','fixture-nonce',JSON.stringify({latestVersionName:'0.5.77-fixture',latestVersionCode:77,updateEnabled:true,forceUpdate:false,minSupportedVersionCode:1,policyAction:'activate'}),now-1000);
drive.sql.prepare("INSERT INTO drive_product_beta_grants(id,token_hash,label,created_at,expires_at) VALUES(?,?,?,?,?)").run('fixture-grant','fixture-only-hash','fixture invite',now,now+86400000);
// Isolated opted-in telemetry fixtures, not recovered or fabricated production history.
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
const observed='synthetic-drive-observed-install';
drive.sql.prepare('INSERT INTO drive_telemetry_devices(install_hash,first_seen_at,first_day,last_seen_at,version_name,version_code,channel) VALUES(?,?,?,?,?,?,?)').run(observed,now,day,now,'0.0.TEST',902,'private_beta');
drive.sql.prepare('INSERT INTO drive_telemetry_daily(install_hash,day,first_seen_at,last_seen_at,version_name,version_code,channel,foreground,playing) VALUES(?,?,?,?,?,?,?,?,?)').run(observed,day,now,now,'0.0.TEST',902,'private_beta',1,1);
drive.sql.prepare('INSERT INTO drive_telemetry_listening_daily(install_hash,day,seconds,plays,updated_at) VALUES(?,?,?,?,?)').run(observed,day,3600,2,now);

const ty='TY-e8575ade-3b2b-401b-bcab-063c5c451003',dr='DR-af964bf2-adf9-4ca8-859c-45738ea2bb42';
android.sql.prepare(`INSERT INTO feedback(id,created_at,expires_at,idempotency_hash,status_hash,payload_hash,category,version,version_code,git_commit,model,os,severity,issue_id,description,steps,metadata,log_key,log_hash,log_bytes,phase,updated_at)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(ty,now-1000,now+86400000,'fixture-id','fixture-status','fixture-payload','playback','1.5.TEST',901,'fixture-commit','fixture-phone','14','low','fixture-issue','Android 本地合成反馈','点击播放','{}','',null,0,'ready',now);
drive.sql.prepare('INSERT INTO drive_product_feedback(id,channel,category,description,version_code,created_at,expires_at,status,ready,log_sha256,log_size) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
 .run(dr,'stable','bug','Drive 本地合成反馈',902,now,now+86400000,'open',1,null,0);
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
try {
 browser=await chromium.launch({headless:true,executablePath:chromium.executablePath()});
 const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
 await ctx.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
 const page=await ctx.newPage();page.setDefaultTimeout(10000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/admin');
 await page.locator('#token').fill(owner);
 await page.getByRole('button',{name:'登录',exact:true}).click();
 await page.locator('#view-unified .workbench-core-grid').waitFor();
 assert.equal(await page.locator('[data-console-product=all]').getAttribute('aria-pressed'),'true');
 const metric=page.locator('#view-unified .workbench-action-card').filter({has:page.getByText('待处理用户反馈',{exact:true})});
 assert.match(await metric.innerText(),/2 条/);
 // Product-specific link must apply the actual global scope rather than quietly
 // opening all data again. Drive's genuine new metrics come only from its own DB.
 await page.locator('#view-unified .workbench-product[data-product=drive]').first().getByRole('button',{name:'详细运营统计',exact:true}).click();
 assert.equal(await page.locator('[data-console-product=drive]').getAttribute('aria-pressed'),'true');
 await page.locator('#view-unified .unified-chart').first().waitFor();
 await page.locator('.nav-item[data-view=overview]').click();
 await page.locator('#view-unified .workbench-core-grid').waitFor();
 assert.match(await page.locator('#view-unified [data-metric=dauToday]').innerText(),/1\s*台/);
 assert.match(await page.locator('#view-unified [data-metric=cumulativePlays]').innerText(),/2\s*次/);
 await page.locator('[data-console-product=all]').click();
 await page.locator('#view-unified .workbench-core-grid').waitFor();

 // Filter real server-side rows and save actual Drive handling note on its own SQLite.
 await page.locator('.nav-item[data-view=feedback]').click();
 await page.getByText('Drive 本地合成反馈',{exact:true}).waitFor();
 await page.getByText('Android 本地合成反馈',{exact:true}).waitFor();
 await page.locator('#view-unified').getByLabel('关键词').fill('Drive 本地');
 await page.locator('#view-unified').getByRole('button',{name:'查询',exact:true}).click();
 await page.getByText('Drive 本地合成反馈',{exact:true}).waitFor();
 assert.equal(await page.getByText('Android 本地合成反馈',{exact:true}).count(),0);
 await page.locator('#view-unified article').getByRole('button').click();
 const dialog=page.getByRole('dialog');
 await dialog.getByRole('textbox',{name:'处理备注（不主动通知用户）'}).fill('隔离测试备注');
 await dialog.getByLabel('处理状态').selectOption('triaged');
 await dialog.getByRole('button',{name:'保存到听屿 Drive'}).click();
 await dialog.waitFor({state:'hidden'});
 assert.equal(drive.sql.prepare('SELECT status FROM drive_product_feedback WHERE id=?').get(dr).status,'triaged');
 assert.equal(drive.sql.prepare('SELECT note FROM drive_feedback_admin_history WHERE feedback_id=?').get(dr).note,'隔离测试备注');
 assert.equal(android.sql.prepare('SELECT status FROM feedback WHERE id=?').get(ty).status,'pending');
 // Fault injection: no fake zero, keep surviving Android row.
 broken=true;await page.locator('#refresh').click();
 await page.getByText('Android 本地合成反馈',{exact:true}).waitFor();
 assert.match(await page.locator('#view-unified').innerText(),/部分数据暂不可用/);
 broken=false;
 // Actual product-scoped legacy Drive draft (stable candidate only, synthetic bytes;
 // no upload, distribution or policy signature). Browser final publish stays unavailable.
 await page.locator('.nav-item[data-view=releases]').click();
 const root=page.locator('#view-unified');
 await root.getByText('正式渠道尚未发布正式版本。内测发布不影响正式渠道。',{exact:true}).waitFor();
 assert.ok(await page.locator('#view-releases').isVisible());
 assert.equal(await root.getByText('创建版本草稿',{exact:true}).isVisible(),false);
 // Separate publish entry shows both real product modules; no handoff screen.
 await page.locator('.nav-item[data-view=publish]').click();
 await root.getByText('创建版本草稿',{exact:true}).waitFor();
 assert.ok(await page.locator('#view-publish').isVisible());
 await root.locator('form').getByLabel('发布渠道').selectOption('stable');
 await root.getByLabel('正式 APK 下载地址').fill('https://fixture.invalid/isolated.apk');
 await root.getByLabel('版本号',{exact:true}).fill('0.0.901-test');
 await root.getByLabel('versionCode',{exact:true}).fill('90123');
 await root.getByLabel('源码 commit SHA').fill('f'.repeat(40));
 // Public signing certificate fingerprint is part of the real draft schema, not a private key.
 await root.getByLabel('APK 签名证书 SHA-256').fill('e3016e88558b0111a9182c7dcfda7bde1de005c8b1952269478eb7c518e8b1a5');
 await root.getByLabel('APK 文件').setInputFiles({name:'isolated-draft.apk',mimeType:'application/vnd.android.package-archive',buffer:Buffer.alloc(4096,19)});
 await root.getByLabel('更新说明').fill('隔离测试草稿，不向用户发布。');
 await root.getByRole('button',{name:'Drive · 登记 APK 草稿'}).click();
 await root.getByText('0.0.901-test',{exact:false}).first().waitFor();
 const draft=drive.sql.prepare('SELECT status FROM drive_product_releases WHERE version_code=?').get(90123);
 assert.ok(draft);assert.notEqual(draft.status,'published');
 assert.equal(android.sql.prepare('SELECT COUNT(*) count FROM releases WHERE version_code=?').get(90123).count,0);
 assert.equal(await root.getByRole('button',{name:/发布到正式渠道/}).count(),0);
 assert.ok(page.url().endsWith('/admin'));
 await page.locator('.nav-item[data-view=releases]').click();
 await page.locator('#view-unified').getByText('听屿 Drive 0.0.901-test',{exact:true}).waitFor();
 for(const view of ['policy','nodes','audit','beta']){
   await page.locator('.nav-item[data-view='+view+']').click();
   await page.locator('#view-unified').getByText('听屿 Drive',{exact:true}).first().waitFor();
   assert.ok(await page.locator('#view-'+view).isVisible());
   if(view==='beta'){
     await root.getByText('版本：0.5.77-fixture (77)',{exact:true}).waitFor();
     await root.getByText('有效邀请授权：1',{exact:true}).waitFor();
     assert.ok(await root.getByText('当前渠道：已发布，渠道可用',{exact:true}).isVisible());
     assert.equal(await root.getByText(/当前私有内测渠道暂时无法读取/).count(),0);
     assert.match(await root.getByText(/最近发布时间：/).innerText(),/\d{4}/);
   }
 }
 await page.locator('.nav-item[data-view=announcements]').click();
 await root.getByLabel('产品发布范围').selectOption('both');
 await root.getByLabel('Android 接收范围').selectOption('private_beta');
 await root.getByLabel('公告标题',{exact:true}).fill('隔离双产品公告');
 await root.getByLabel('公告正文',{exact:true}).fill('仅自动化隔离测试数据');
 await root.getByRole('button',{name:'创建产品草稿'}).click();
 const createDlg=page.getByRole('dialog',{name:'创建产品草稿'});
 await createDlg.getByRole('button',{name:'创建草稿'}).click();
 await root.getByText('听屿 Android · 草稿已保存（尚未发布）',{exact:true}).waitFor();
 await root.getByText('听屿 Drive · 草稿已保存（尚未发布）',{exact:true}).waitFor();
 await root.getByRole('button',{name:'核对发布目标'}).waitFor();
 assert.equal(drive.sql.prepare("SELECT COUNT(*) n FROM drive_product_announcements WHERE title=? AND state='draft'").get('隔离双产品公告').n,1);
 await root.getByRole('button',{name:'核对发布目标'}).click();
 const batch=page.getByRole('dialog',{name:'确认公告发布'});
 await batch.getByRole('button',{name:'取消'}).click();
 assert.equal(drive.sql.prepare("SELECT COUNT(*) n FROM drive_product_announcements WHERE title=? AND state='published'").get('隔离双产品公告').n,0);
 // Real dual Worker on isolated temporary SQLite: publish each private test draft, never contact a live service.
 await root.getByRole('button',{name:'核对发布目标'}).click();
 await batch.getByRole('button',{name:'确认发布这些公告'}).click();
 await root.getByText(/听屿 Android.*公告记录已保存，分发失败；客户端送达未确认/).waitFor();
 await root.getByText(/听屿 Drive.*发布成功/).waitFor();
 assert.equal(drive.sql.prepare("SELECT COUNT(*) n FROM drive_product_announcements WHERE title=? AND state='published'").get('隔离双产品公告').n,1);
 assert.equal(android.sql.prepare("SELECT COUNT(*) n FROM announcements WHERE title=? AND status='active'").get('隔离双产品公告').n,1);
 await page.locator('#refresh').click();
 await root.getByText('隔离双产品公告',{exact:true}).first().waitFor();
 const driveAnn=root.locator('article').filter({has:page.locator('[data-product=drive]')}).filter({hasText:'隔离双产品公告'});
 await driveAnn.locator('summary').click();await driveAnn.getByRole('button',{name:'听屿 Drive · 独立编辑与详情'}).click();
 await root.getByRole('button',{name:'编辑 Drive 公告'}).click();const edit=page.getByRole('dialog',{name:'编辑 Drive 公告'});
 await edit.getByLabel('标题',{exact:true}).fill('隔离已编辑公告');page.once('dialog',d=>d.accept());await edit.getByRole('button',{name:'保存 Drive 公告'}).click();
 await root.getByText('隔离已编辑公告',{exact:true}).waitFor();
 assert.equal(drive.sql.prepare("SELECT COUNT(*) n FROM drive_product_announcements WHERE title=? AND state='published'").get('隔离已编辑公告').n,1);
 await root.getByRole('button',{name:'撤回公告'}).click();await page.getByRole('dialog',{name:'撤回已发布公告？'}).getByRole('button',{name:'确认操作'}).click();
 await root.getByText('已撤回',{exact:true}).waitFor();
 assert.equal(drive.sql.prepare("SELECT COUNT(*) n FROM drive_product_announcements WHERE title=? AND state='withdrawn'").get('隔离已编辑公告').n,1);
 assert.equal(android.sql.prepare("SELECT COUNT(*) n FROM announcements WHERE title=? AND status='active'").get('隔离双产品公告').n,1);
 await page.locator('.nav-item[data-view=pro]').click();
 await page.locator('#view-unified').getByRole('button',{name:'生成 Drive 卡密'}).waitFor();
 assert.ok(await page.locator('#view-pro [data-propane=cards]').isVisible());
 await page.locator('#view-pro #pro-cards-list').getByText('暂无符合条件的卡密记录',{exact:true}).waitFor();
 assert.equal(await page.locator('#view-unified').getByLabel('授权渠道',{exact:true}).inputValue(),'formal');
 assert.equal(await page.locator('#view-unified').getByLabel('有效期限',{exact:true}).inputValue(),'permanent');
 await page.locator('[data-console-product=drive]').click();
 await page.locator('.nav-item[data-view=releases]').click();
 await root.getByText('听屿 Drive 0.0.901-test',{exact:true}).waitFor();
 assert.equal(await page.locator('#view-releases').isVisible(),false);
 await page.locator('[data-console-product=android]').click();
 await page.locator('.nav-item[data-view=releases]').click();
 assert.ok(await page.locator('#view-releases').isVisible());
 assert.equal(await root.isVisible(),false);
 assert.deepEqual(errors,[]);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 console.log('PASS actual two Worker integration: owner login, real SQLite sum, independent Drive opt-in telemetry + product-scoped trend link, merged/filter feedback, Drive-only note/status audited, partial fault retains Android, Drive draft only and unified listing, browser publish blocked');
 await ctx.close();
}finally{
 await browser?.close();await new Promise(r=>server.close(r));globalThis.fetch=originalFetch;android.sql.close();drive.sql.close();
}
