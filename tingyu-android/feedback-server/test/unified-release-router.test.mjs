import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './harness.mjs';
import { hash } from '../src/security.mjs';

test('owner release list merges product rows by publication time, filters, paginates and degrades transparently',async()=>{
 const f=fixture();try{
  const owner='synthetic-owner-test';f.env.CONSOLE_OWNER_VERIFIER=await hash(owner);
  const origin='https://test.invalid';
  const login=async token=>(await f.call('/api/admin/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token})})).headers.get('Set-Cookie').split(';')[0];
  const Cookie=await login(owner),androidCookie=await login(f.env.FEEDBACK_READ_TOKEN);
  const row=f.env.DB.prepare("INSERT INTO releases(id,channel,status,version_name,version_code,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?,?)");
  await row.bind('android-release','stable','published','1.0.1',1001,100,100,220).run();
  await row.bind('android-draft','private_beta','candidate','1.0.2',1002,210,210,0).run();
  let calls=0;f.env.DRIVE_CONSOLE={async fetch(req){calls++;const u=new URL(req.url);assert.equal(u.pathname,'/api/admin/drive/unified-read/releases');assert.equal(req.headers.get('X-Tingyu-Product'),'drive');return Response.json({items:[{id:'drive-release',channel:'private_beta',status:'published',publishedAt:300,createdAt:200,versionName:'0.1.0',versionCode:1}],total:1,channels:{stable:null,private_beta:{versionCode:1}}});}};
  const get=async(q,headers={Cookie})=>f.call('/api/admin/unified/releases?'+q,{headers});
  assert.equal((await get('product=all',{Cookie:androidCookie})).status,403);
  const android=await(await get('product=android',{Cookie:androidCookie})).json();assert.equal(android.total,2);assert.equal(calls,0);
  const first=await(await get('product=all&pageSize=2')).json();assert.deepEqual(first.items.map(x=>x.id),['drive-release','android-release']);assert.equal(first.total,3);assert.equal(first.partial,false);
  const second=await(await get('product=all&pageSize=2&page=2')).json();assert.deepEqual(second.items.map(x=>x.id),['android-draft']);
  const filtered=await(await get('product=android&status=published&from=200&to=300')).json();assert.equal(filtered.total,1);
  f.env.DRIVE_CONSOLE={fetch:async()=>Response.json({error:'unavailable'},{status:503})};
  const partial=await(await get('product=all')).json();assert.equal(partial.partial,true);assert.equal(partial.total,2);assert.equal(partial.products.drive.status,'unavailable');assert.equal(partial.products.drive.total,null);
  assert.equal((await get('product=bogus')).status,400);
  assert.equal((await get('product=all&pageSize=100&page=51')).status,400);
  for(const path of ['/api/admin/releases/android-draft/publish','/api/admin/drive/releases/drive-private_beta-1/publish']){
   const r=await f.call(path,{method:'POST',headers:{Cookie,Origin:origin,'X-Tingyu-Product':path.includes('/drive/')?'drive':'android','Content-Type':'application/json'},body:'{}'});
   assert.equal(r.status,409);assert.equal((await r.json()).error,'local_apk_verification_required');
  }
 }finally{f.sql.close();}
});
