import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, admin, read } from './harness.mjs';

const GROUP2_EXACT_URL =
  'https://qun.qq.com/universal-share/share?ac=1&authKey=Nf17lO2cjTsWoq83J43ob3RCJNipHxntV8GKkFd3gOjWFoqdvDPQdcx9HKPwuxST&busi_data=eyJncm91cENvZGUiOiIxMDUzOTg0OTg3IiwidG9rZW4iOiJTTVBBS3FCSVVocEROamxwNkNqTGU1eGZnZUtURzJHMDhxTnR2cWhtVkJKYU5lZk4zUnRuenhQWnl2a3hsWGt3IiwidWluIjoiMjQ3MzI5NzA1MyJ9&data=7VYXLnC3VGmfWYwWrV0GNd0yMLOX4xluHOibFyZA-ava7KPffp8aruaQv1glPPeBBTK7PGygf3eN11bR3WXbNA&svctype=4&tempid=h5_group_info';
const GROUP1_EXACT_URL = 'https://qm.qq.com/q/F8DX8ixdD2';

test('community groups: initial seed, verbatim QQ URL preservation, isolate cache, ETag 304 & footer hint', async () => {
  const f = fixture();
  f.env.DB.queries.length = 0;

  const res1 = await f.call('/api/public/community-groups');
  assert.equal(res1.status, 200);
  assert.equal(res1.headers.get('X-Tingyu-Community-Cache'), 'miss');
  const etag = res1.headers.get('ETag');
  assert.ok(etag && etag.startsWith('"cg-'));
  assert.match(res1.headers.get('Cache-Control'), /max-age=300/);

  const body1 = await res1.json();
  assert.equal(body1.footerHint, '各交流群交流内容一致，无需重复加入。');
  assert.equal(body1.groups.length, 2);

  assert.equal(body1.groups[0].name, '听屿合伙人 2 群');
  assert.equal(body1.groups[0].groupNumber, '1053984987');
  assert.equal(body1.groups[0].status, 'recommended');
  assert.equal(body1.groups[0].sortOrder, 1);
  assert.equal(body1.groups[0].joinUrl, GROUP2_EXACT_URL);

  assert.equal(body1.groups[1].name, '听屿合伙人 1 群');
  assert.equal(body1.groups[1].groupNumber, '991539402');
  assert.equal(body1.groups[1].status, 'nearly_full');
  assert.equal(body1.groups[1].sortOrder, 2);
  assert.equal(body1.groups[1].joinUrl, GROUP1_EXACT_URL);

  const cgQueries = () => f.env.DB.queries.filter(q => q.includes('community_groups') || q.includes('settings'));
  const queriesAfterMiss = cgQueries().length;
  assert.ok(queriesAfterMiss > 0);

  // Second request hits isolate memory cache: zero additional community_groups/settings D1 queries
  const res2 = await f.call('/api/public/community-groups');
  assert.equal(res2.status, 200);
  assert.equal(res2.headers.get('X-Tingyu-Community-Cache'), 'hit');
  assert.equal(cgQueries().length, queriesAfterMiss);

  // Conditional request returns 304 without querying community_groups/settings D1 tables
  const res3 = await f.call('/api/public/community-groups', {
    headers: { 'If-None-Match': etag },
  });
  assert.equal(res3.status, 304);
  assert.equal(cgQueries().length, queriesAfterMiss);
});

test('community groups: admin CRUD, status switches, reorder, visibility filtering, auth & console UI safety', async () => {
  const f = fixture();

  // Read-only allowed on GET, blocked on writes
  const readGet = await f.call('/api/admin/community-groups', { headers: read });
  assert.equal(readGet.status, 200);
  const readWrite = await f.call('/api/admin/community-groups', {
    method: 'POST',
    headers: { ...read, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'x', groupNumber: '123456', status: 'normal', sortOrder: 3 }),
  });
  assert.equal(readWrite.status, 403);

  // Reject unsafe scheme or invalid group number
  const badUrl = await f.call('/api/admin/community-groups', {
    method: 'POST',
    headers: { ...admin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: '非法链接群', groupNumber: '55566677', joinUrl: 'javascript:alert(1)' }),
  });
  assert.equal(badUrl.status, 400);

  // Create group 3 with special query string (must not re-encode or alter)
  const rawSpecialUrl = 'https://qun.qq.com/universal-share/share?ac=1&data=a+b%2B%3D&svctype=4&tempid=h5_group_info';
  const createRes = await f.call('/api/admin/community-groups', {
    method: 'POST',
    headers: { ...admin, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: '听屿合伙人 3 群',
      groupNumber: '888111222',
      status: 'normal',
      sortOrder: 3,
      visible: true,
      joinUrl: rawSpecialUrl,
    }),
  });
  assert.equal(createRes.status, 201);
  const created = (await createRes.json()).item;
  assert.equal(created.joinUrl, rawSpecialUrl);

  // Warm public cache, then mutate Group 1 to 'full' & hide Group 2 -> cache invalidates immediately
  const before = await (await f.call('/api/public/community-groups')).json();
  assert.equal(before.groups.length, 3);

  const patchFull = await f.call('/api/admin/community-groups/tingyu-partner-1', {
    method: 'PATCH',
    headers: { ...admin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'full' }),
  });
  assert.equal(patchFull.status, 200);

  const hideG2 = await f.call('/api/admin/community-groups/tingyu-partner-2', {
    method: 'PATCH',
    headers: { ...admin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ visible: false }),
  });
  assert.equal(hideG2.status, 200);

  // Reorder Group 3 ahead of Group 1
  const reorderRes = await f.call('/api/admin/community-groups/reorder', {
    method: 'POST',
    headers: { ...admin, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      orders: [
        { id: created.id, sortOrder: 1 },
        { id: 'tingyu-partner-1', sortOrder: 2 },
        { id: 'tingyu-partner-2', sortOrder: 3 },
      ],
    }),
  });
  assert.equal(reorderRes.status, 200);

  const afterPub = await (await f.call('/api/public/community-groups')).json();
  assert.equal(afterPub.groups.length, 2);
  assert.equal(afterPub.groups[0].id, created.id);
  assert.equal(afterPub.groups[0].joinUrl, rawSpecialUrl);
  assert.equal(afterPub.groups[1].id, 'tingyu-partner-1');
  assert.equal(afterPub.groups[1].status, 'full');

  // Admin list still sees hidden Group 2
  const adminList = await (await f.call('/api/admin/community-groups', { headers: admin })).json();
  assert.equal(adminList.items.length, 3);

  // Delete Group 3
  const delRes = await f.call('/api/admin/community-groups/' + created.id, {
    method: 'DELETE',
    headers: admin,
  });
  assert.equal(delRes.status, 200);
  const afterDel = await (await f.call('/api/public/community-groups')).json();
  assert.equal(afterDel.groups.length, 1);

  // Admin Console HTML/JS/CSS safety & presence
  const adminHtml = await (await f.call('/admin')).text();
  const adminJs = await (await f.call('/admin/app.js')).text();
  const adminCss = await (await f.call('/admin/app.css')).text();
  assert.ok(adminHtml.includes('id="view-community"'));
  assert.ok(adminHtml.includes('data-view="community"'));
  assert.ok(adminCss.includes('.cg-preview-stage'));
  assert.ok(adminJs.includes('community-groups/reorder'));
  assert.ok(!adminJs.includes('innerHTML'));
  assert.ok(!adminJs.includes('localStorage'));
});
