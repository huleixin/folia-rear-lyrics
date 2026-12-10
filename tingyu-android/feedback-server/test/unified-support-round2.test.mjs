import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './harness.mjs';
import {getUnifiedReadModel} from '../src/unified-read-models.mjs';
import {signed} from '../src/security.mjs';
import {pathToFileURL} from 'node:url';
const driveRoot=process.env.DRIVE_FEEDBACK_SERVER || 'D:/tingyu-drive/tingyu-android/feedback-server';
const {fixture:driveFixture}=await import(pathToFileURL(driveRoot+'/test/harness.mjs').href);
const {getDriveUnifiedRead}=await import(pathToFileURL(driveRoot+'/src/drive-unified-read.mjs').href);

test('real product-separated support models distinguish feedback, attached reports, reliable group and linked original records',async()=>{
 const a=fixture(),d=driveFixture(),now=Date.now();
 try{
  const row=a.sql.prepare(`INSERT INTO feedback(id,created_at,expires_at,idempotency_hash,status_hash,payload_hash,category,version,version_code,git_commit,model,os,severity,issue_id,description,steps,metadata,log_key,log_hash,log_bytes,phase,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const put=(id,group,kind,bytes,version,model)=>row.run(id,now-100,now+86400000,id+'-idem',id+'-status',id+'-payload',kind,version,1,'fixture',model,'14','low',group,'Synthetic '+id,'','{}',bytes?'fixture-log':null,bytes?'fixturehash':null,bytes,'ready',now);
  put('TY-one','group1','crash',500,'1.0','model-a');put('TY-two','group1','crash',0,'1.1','model-b');
  put('TY-single','group-single','stutter',1200,'1.2','model-a');put('TY-manual','group-manual','playback',0,'1.3','model-b');put('TY-noted','group-noted','playback',0,'1.4','model-c');
  a.sql.prepare('INSERT INTO issue_notes(issue_id,title,workflow_stage,updated_at) VALUES(?,?,?,?)').run('group-noted','Synthetic manual group','confirmed',now);
  a.sql.prepare('INSERT INTO feedback_links(feedback_id,merged_issue_id,updated_at) VALUES(?,?,?)').run('TY-manual','group1',now);
  d.sql.prepare('INSERT INTO drive_product_feedback(id,channel,category,description,version_code,created_at,expires_at,status,ready,log_sha256,log_size) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run('DR-one','stable','bug','Drive synthetic',1,now,now+86400000,'open',1,'fixturehash',800);
  a.env.DRIVE_CONSOLE={fetch:req=>getDriveUnifiedRead(req,d.env,new URL(req.url).pathname.split('/').at(-1))};
  const session=await signed({kind:'session',role:'admin',scope:'android+drive',exp:now+60000},a.env.FEEDBACK_ADMIN_TOKEN);
  const call=async(module,qs)=>{const r=await getUnifiedReadModel(new Request('https://local.test/api/admin/unified/'+module+'?'+qs,{headers:{Cookie:'ty_session='+session}}),a.env,module,'admin');assert.equal(r.status,200);return r.json()};
  let r=await call('feedback','product=all');assert.equal(r.total,6);
  r=await call('diagnostics','product=all');assert.equal(r.total,3);assert.deepEqual(r.items.map(x=>x.logBytes).sort((x,y)=>x-y),[500,800,1200]);assert.equal(r.items.find(x=>x.id==='TY-one').reportKind,'crash');assert.equal(r.items.find(x=>x.id==='TY-single').reportKind,'performance');assert.equal(r.items.find(x=>x.id==='DR-one').reportKind,'diagnostic');
  r=await call('issues','product=all');assert.equal(r.partial,true);assert.equal(r.products.drive.status,'unsupported');assert.equal(r.products.drive.total,null);assert.equal(r.items.length,2);const group=r.items.find(x=>x.id==='group1');assert.equal(group.reportCount,3);assert.equal(group.affectedDevices,null);assert.equal(group.environmentCount,2);assert.deepEqual(group.versions.sort(),['1.0','1.1','1.3']);assert.equal(r.items.find(x=>x.id==='group-noted').status,'confirmed');
  r=await call('feedback','product=android&issue=group1');assert.deepEqual(r.items.map(x=>x.id).sort(),['TY-manual','TY-one','TY-two']);
  r=await call('issues','product=android&model=model-a');assert.equal(r.items.length,1);assert.equal(r.items[0].reportCount,1);
  r=await call('issues','product=android&issueStatus=confirmed&q=manual');assert.equal(r.items.length,1);assert.equal(r.items[0].id,'group-noted');
  r=await call('issues','product=drive');assert.equal(r.total,null);assert.equal(r.items.length,0);assert.equal(r.products.drive.status,'unsupported');
 }finally{a.sql.close();d.sql.close()}
});
