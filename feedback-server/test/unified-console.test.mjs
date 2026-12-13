import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './harness.mjs';
import {hash} from '../src/security.mjs';

test('product access is issued at login and checked on each Drive request', async()=>{
  const f=fixture();
  const ownerPassword='local-test-owner';
  f.env.CONSOLE_OWNER_VERIFIER=await hash(ownerPassword);
  const calls=[];
  f.env.DRIVE_CONSOLE={async fetch(req){calls.push(req);return Response.json({product:'drive'})}};
  const origin='https://test.invalid';
  const login=async token=>{
    const r=await f.call('/api/admin/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({token})});
    assert.equal(r.status,200);
    return r.headers.get('Set-Cookie').split(';')[0];
  };
  const endpoint='/api/admin/drive/overview';
  for(const token of [f.env.FEEDBACK_READ_TOKEN,f.env.FEEDBACK_ADMIN_TOKEN]){
    const Cookie=await login(token);
    assert.equal((await (await f.call('/api/admin/session',{headers:{Cookie}})).json()).driveAccess,false);
    assert.equal((await f.call(endpoint,{headers:{Cookie}})).status,403);
  }
  const Cookie=await login(ownerPassword);
  const granted=await (await f.call('/api/admin/session',{headers:{Cookie}})).json();
  assert.equal(granted.driveAccess,true);assert.equal(granted.role,'admin');
  assert.equal((await f.call(endpoint,{headers:{Cookie}})).status,200);
  assert.equal(calls[0].headers.has('Cookie'),false);
  assert.equal(calls[0].headers.has('Authorization'),false);
  assert.equal(new URL(calls[0].url).hostname,'tingyu-drive-api.2473297053.workers.dev');
  const write='/api/admin/drive/releases';
  assert.equal((await f.call(write,{method:'POST',headers:{Cookie,Origin:origin}})).status,403);
  assert.equal((await f.call('/api/admin/settings',{method:'PATCH',headers:{Cookie,Origin:origin,'X-Tingyu-Product':'drive'}})).status,403);
  assert.equal(calls.length,1);
  assert.equal((await f.call(write,{method:'POST',headers:{Cookie,Origin:origin,'X-Tingyu-Product':'drive','Content-Type':'application/json'},body:'{}'})).status,200);
  assert.equal(await calls[1].text(),'{}');
});

