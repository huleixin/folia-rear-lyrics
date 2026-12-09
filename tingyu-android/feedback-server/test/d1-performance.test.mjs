
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, admin, payload, submission } from './harness.mjs';
import { cleanup } from '../src/feedback.mjs';
import { pruneAnnouncementMetricKeys } from '../src/announcements.mjs';
import { getAdminTelemetrySummary, invalidateTelemetrySummaryCache, rollupAndPruneTelemetry, shiftCnDay, syncOfficialDownloadCounts, toCnDay } from '../src/telemetry.mjs';

// Production quota regressions using real SQLite transactions and a conditional R2 test double.
const installId = '550e8400-e29b-41d4-a716-446655440004';
const headers = { 'Content-Type': 'application/json', 'CF-Connecting-IP': '192.0.2.10' };
function post(f, path, body) {
  return f.call(path, { method: 'POST', headers, body: JSON.stringify(body) });
}

test('parallel heartbeats and event retries count one device, one boot upgrade and one download', async () => {
  const f = fixture();
  const heartbeat = { installId, versionName: '1.5.98', versionCode: 314, channel: 'stable' };
  const beats = body => Promise.all([1, 2, 3].map(() => post(f, '/api/public/telemetry/heartbeat', body)));
  const first = await Promise.all((await beats(heartbeat)).map(response => response.json()));
  assert.ok(first.every(result => result.accepted));
  assert.equal(first.filter(result => !result.deduplicated).length, 1);
  const upgrade = await Promise.all((await beats({ ...heartbeat, versionName: '1.5.99', versionCode: 315 })).map(response => response.json()));
  assert.ok(upgrade.every(result => result.accepted));
  assert.equal(upgrade.filter(result => result.upgradeConfirmed).length, 1);

  const event = { installId, targetVersionCode: 315, event: 'download_succeeded', mirrorId: 'cnb-primary' };
  const download = await Promise.all([1, 2, 3].map(async () =>
    (await post(f, '/api/public/telemetry/update-event', event)).json()));
  assert.ok(download.every(result => result.accepted));
  assert.equal(download.filter(result => !result.deduplicated).length, 1);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM telemetry_device_days').get().n, 1);
  assert.equal(f.sql.prepare('SELECT sum(install_confirmed) AS n FROM telemetry_update_rollups').get().n, 1);
  assert.equal(f.sql.prepare('SELECT sum(download_succeeded) AS n FROM telemetry_update_rollups').get().n, 1);
});

test('routine presence and unchanged listening reports avoid D1 writes while live activity counts once', async () => {
  invalidateTelemetrySummaryCache();
  const f = fixture();
  const active = new Set();
  f.env.TELEMETRY_PRESENCE = { getByName: () => ({
    async touch(device) { active.add(device); return true; },
    async activeSince() { return [...active]; },
  }) };
  const heartbeat = {
    installId, versionName: '1.5.145', versionCode: 361, channel: 'stable',
    listening: { day: toCnDay(), effectiveSeconds: 300, validPlays: 2, schemaVersion: 1 },
  };
  const url = '/api/public/telemetry/heartbeat';
  assert.equal((await post(f, url, heartbeat)).status, 200);
  const used = () => f.sql.prepare("SELECT value FROM metrics WHERE key LIKE 'telemetry_writes:%'").get().value;
  const budgetBefore = used();
  f.sql.prepare('UPDATE telemetry_devices SET last_seen_at=?').run(Date.now() - 30 * 60_000);
  const before = f.sql.prepare('SELECT last_seen_at FROM telemetry_devices').get().last_seen_at;
  assert.equal((await post(f, url, heartbeat)).status, 200);
  assert.equal(used(), budgetBefore);
  assert.equal(f.sql.prepare('SELECT last_seen_at FROM telemetry_devices').get().last_seen_at, before);
  const result = await f.call('/api/admin/telemetry/summary?range=today', { headers: admin });
  const summary = await result.json();
  assert.equal(summary.kpis.activeRecentDevices, 1);
  assert.equal(summary.kpis.dauToday, 1);
  const listening = f.sql.prepare('SELECT effective_seconds, valid_plays FROM telemetry_listening_devices').get();
  assert.equal(listening.effective_seconds, 300);
  assert.equal(listening.valid_plays, 2);
});

test('official download sync preserves unknown counts and skips unchanged release and day snapshots', async t => {
  const f = fixture();
  let officialCount = 12;
  t.mock.method(globalThis, 'fetch', async () => Response.json([{
    tag_name: 'v1.5.98', published_at: '2026-11-20T00:00:00Z',
    assets: [{ id: 1, name: 'app.apk', download_count: officialCount }],
  }]));
  const sync = () => syncOfficialDownloadCounts(f.env, { force: true });
  await sync();
  f.env.DB.queries.length = 0;
  await sync();
  assert.ok(f.env.DB.queries.every(sql => !sql.startsWith('INSERT INTO release_download_')));
  const read = table => f.sql.prepare(`SELECT github_downloads, cnb_downloads FROM ${table}`).get();
  assert.equal(read('release_download_stats').cnb_downloads, null);
  officialCount = 13;
  await sync();
  assert.equal(read('release_download_stats').github_downloads, 13);
  assert.equal(read('release_download_snapshots').github_downloads, 13);
});

test('summary misses share one distribution scan across ranges and leave archive writes to cron', async () => {
  const f = fixture();
  const today = toCnDay();
  const utcNow = Date.now();
  const insert = f.sql.prepare(`INSERT INTO telemetry_devices(device_hash,version_name,version_code,channel,first_seen_at,
    first_seen_day,last_seen_at,last_seen_day,android_version,device_model) VALUES(?,?,?,?,?,?,?,?,?,?)`);
  const addDay = f.sql.prepare('INSERT INTO telemetry_device_days(device_hash,day,is_new) VALUES(?,?,?)');
  insert.run('a', '1.5.98', 314, 'stable', utcNow, today, utcNow, today, '15', 'Model X');
  insert.run('b', '1.5.99', 315, 'private_beta', utcNow, today, utcNow, today, '', '');
  for (const [id, day, isNew] of [['a', today, 0], ['a', shiftCnDay(today, -1), 1], ['b', today, 1]]) {
    addDay.run(id, day, isNew);
  }
  const scan = query => query.includes('device_model, last_seen_day, last_seen_at');
  const [first, second] = await Promise.all([
    f.call('/api/admin/telemetry/summary?range=7d&fresh=1', { headers: admin }),
    getAdminTelemetrySummary(new URL('https://test.invalid/api/admin/telemetry/summary?range=30d&fresh=1'),
      { ...f.env, DB: { ...f.env.DB } }),
  ]);
  assert.deepEqual([first, second].map(r => r.headers.get('X-Tingyu-Telemetry-Cache')).sort(), ['hit', 'miss']);
  for (const response of [first, second]) {
    assert.equal(response.status, 200);
    const summary = await response.json();
    assert.equal(summary.kpis.active7d, 2);
    assert.equal(summary.kpis.active30d, 2);
    assert.equal(summary.kpis.totalObservedDevices, 2);
    assert.equal(summary.kpis.newYesterday, 1);
    assert.equal(summary.kpis.privateBetaDevices, 1);
    assert.equal(summary.distributions.byDeviceModel.length, 2);
  }
  assert.equal(f.env.DB.queries.filter(scan).length, 1);
  assert.ok(f.env.DB.queries.every(query => !query.includes('SELECT max(day) AS last_day')));
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM telemetry_daily_rollups').get().n, 0);
  await rollupAndPruneTelemetry(f.env);
  const yesterday = f.sql.prepare('SELECT * FROM telemetry_daily_rollups WHERE day=?').get(shiftCnDay(today, -1));
  assert.equal(yesterday.ret_1d_retained, 1);
  const month = f.sql.prepare('SELECT mau FROM telemetry_monthly_rollups WHERE month=?').get(today.slice(0, 7));
  assert.equal(month.mau, 2);
  f.env.DB.queries.length = 0;
  await rollupAndPruneTelemetry(f.env);
  assert.equal(f.env.DB.queries.filter(query => query.includes('AS mau')).length, 0);
});

test('announcement impressions retain exact unique count, with independent expiry maintenance', async () => {
  const f = fixture();
  f.sql.prepare('INSERT INTO announcement_metric_dedup VALUES(?,?)').run('expired', 1);
  const body = { announcementId: 'ann-test', event: 'impression', anonKey: 'device-a' };
  const responses = await Promise.all([1, 2, 3].map(() => post(f, '/api/public/announcements/metrics', body)));
  assert.ok(responses.every(r => r.status === 200));
  const row = f.sql.prepare('SELECT impressions, unique_devices FROM announcement_metrics_daily').get();
  assert.equal(row.impressions, 3);
  assert.equal(row.unique_devices, 1);
  assert.equal(f.env.DB.queries.filter(query => query.startsWith('DELETE FROM announcement_metric_dedup')).length, 0);
  await pruneAnnouncementMetricKeys(f.env);
  const keys = f.sql.prepare('SELECT dedup_key FROM announcement_metric_dedup').all();
  assert.equal(keys.length, 1);
  assert.notEqual(keys[0].dedup_key, 'expired');
});

test('orphan cleanup scans the ledger once per page and preserves legacy references and recent objects', async () => {
  const f = fixture();
  const { request } = await submission(f, payload());
  const created = await f.call('/api/feedback', request);
  assert.equal(created.status, 201);
  const { id } = await created.json();
  f.sql.prepare('UPDATE feedback SET log_key=? WHERE id=?').run('logs/legacy.json', id);
  f.objects.set('logs/legacy.json', { body: Buffer.from('{}'), uploaded: new Date(0) });
  f.objects.set('logs/recent.json', { body: Buffer.from('{}'), uploaded: new Date() });
  for (let i = 0; i < 105; i++) {
    f.objects.set('logs/orphan-' + String(i).padStart(3, '0'), { body: Buffer.from('{}'), uploaded: new Date(0) });
  }
  await cleanup(f.env);
  assert.ok(f.objects.has('logs/legacy.json'));
  assert.ok(f.objects.has('logs/recent.json'));
  assert.equal([...f.objects.keys()].filter(key => key.includes('orphan')).length, 0);
  assert.equal(f.env.DB.queries.filter(query => query.startsWith('SELECT log_key FROM feedback WHERE log_key IN')).length, 2);
});

test('D1 daily quota signals backoff for non-core APIs while Worker health stays up', async () => {
  const f = fixture();
  f.env.DB.prepare = () => { throw Error("D1_ERROR: Your account has exceeded D1's free tier daily row read limit."); };
  assert.equal((await f.call('/health')).status, 200);
  const response = await post(f, '/api/public/telemetry/heartbeat', { installId, versionName: '1.5.98', versionCode: 314 });
  assert.deepEqual(await response.json(), {
    ok: true, accepted: false, throttleMode: 'paused_quota_guard', nextIntervalSec: 3600,
  });
  const policy = await f.call('/api/public/update/stable');
  assert.equal(policy.status, 503);
  assert.equal(policy.headers.get('Retry-After'), '900');
  assert.equal((await f.call('/api/public/update/private_beta')).status, 403);
});
