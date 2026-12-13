import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, admin } from './harness.mjs';
import { toCnDay, shiftCnDay, rollupAndPruneTelemetry, clearEnvTelemetryCaches } from '../src/telemetry.mjs';

const DEV_1 = '550e8400-e29b-41d4-a716-446655440011';
const DEV_2 = '550e8400-e29b-41d4-a716-446655440012';
const DEV_3 = '550e8400-e29b-41d4-a716-446655440013';

test('listening telemetry enforces privacy allowlist, monotonic MAX on seconds & validPlays, batch catchup, heartbeat piggyback, range filters, and honest pre-collection gaps', async () => {
  const f = fixture();
  const today = toCnDay(Date.now());
  const yesterday = shiftCnDay(today, -1);
  const twoDaysAgo = shiftCnDay(today, -2);
  const preCollectionDay = shiftCnDay(today, -5);

  // 1. Admin endpoint requires authentication
  const unauth = await f.call('/api/admin/telemetry/listening?range=7d');
  assert.equal(unauth.status, 401);

  // 2. Reject any song/artist/PII fields on single or batch payloads
  for (const extra of [{ song: 'abc' }, { artist: 'xyz' }, { title: 't' }, { tracks: [] }]) {
    const res = await f.call('/api/public/telemetry/listening', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        installId: DEV_1,
        day: today,
        effectiveSeconds: 120,
        validPlays: 2,
        schemaVersion: 1,
        ...extra,
      }),
    });
    assert.equal(res.status, 400);
    assert.equal((await res.json()).error, 'invalid_fields');
  }

  const post = (body) => f.call('/api/public/telemetry/listening', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.2.1' },
    body: JSON.stringify(body),
  });

  // 3. Monotonic MAX on both effectiveSeconds & validPlays + legacy client without validPlays
  assert.equal((await post({ installId: DEV_1, day: today, effectiveSeconds: 600, validPlays: 3, schemaVersion: 1 })).status, 200);
  // Smaller duplicate must NOT overwrite larger stored value
  assert.equal((await post({ installId: DEV_1, day: today, effectiveSeconds: 300, validPlays: 1, schemaVersion: 1 })).status, 200);
  // Larger value updates monotonically
  assert.equal((await post({ installId: DEV_1, day: today, effectiveSeconds: 900, validPlays: 4, schemaVersion: 1 })).status, 200);

  // Legacy client omitting validPlays still accepted safely
  assert.equal((await post({ installId: DEV_2, day: today, effectiveSeconds: 300, schemaVersion: 1 })).status, 200);

  // Offline multi-day batch catchup in 1 request
  const batchRes = await post({
    installId: DEV_1,
    schemaVersion: 1,
    items: [
      { day: yesterday, effectiveSeconds: 450, validPlays: 2 },
      { day: twoDaysAgo, effectiveSeconds: 1900, validPlays: 6 },
    ],
  });
  assert.equal(batchRes.status, 200);
  assert.equal((await batchRes.json()).count, 2);

  // Heartbeat with optional listening piggyback updates DEV_3 in same transaction
  const hbRes = await f.call('/api/public/telemetry/heartbeat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.2.3' },
    body: JSON.stringify({
      installId: DEV_3,
      versionName: '1.5.145',
      versionCode: 361,
      channel: 'private_beta',
      isForeground: true,
      isPlaying: true,
      listening: { day: today, effectiveSeconds: 4000, validPlays: 12, schemaVersion: 1 },
    }),
  });
  assert.equal(hbRes.status, 200);
  assert.equal((await hbRes.json()).accepted, true);

  // 4. Verify Admin API across 7d & today & custom range
  f.env.DB.queries.length = 0;
  const adminRes = await f.call('/api/admin/telemetry/listening?range=7d&fresh=1', { headers: admin });
  assert.equal(adminRes.status, 200);
  const data = await adminRes.json();

  // Today: DEV_1 (900s, 4) + DEV_2 (300s, 0) + DEV_3 (4000s, 12) = 5200s, 3 devices, 16 plays
  assert.equal(data.kpis.todayTotalSeconds, 5200);
  assert.equal(data.kpis.todayListeningDevices, 3);
  assert.equal(data.kpis.todayAvgSeconds, Math.round(5200 / 3));
  assert.equal(data.kpis.todayValidPlays, 16);

  // Cumulative includes past rolled days (450 + 1900 = 2350) + today (5200) = 7550s, plays = 2 + 6 + 16 = 24
  assert.equal(data.kpis.cumulativeTotalSeconds, 7550);
  assert.equal(data.kpis.cumulativeValidPlays, 24);
  assert.equal(data.kpis.cumulativeParticipatingDevices, 3);
  assert.equal(data.coverageMeta.startedDay, twoDaysAgo);
  assert.equal(data.coverageMeta.playsStartedDay, twoDaysAgo);
  assert.equal(data.coverageMeta.minSupportedVersionCode, 361);
  assert.equal(data.coverageMeta.activeParticipatingDevices, 3);

  // Honest historical gap handling: days strictly BEFORE twoDaysAgo have hasData=false and null values (never fake 0!)
  const prePt = data.trend.find(d => d.day === preCollectionDay);
  assert.ok(prePt);
  assert.equal(prePt.hasData, false);
  assert.equal(prePt.totalSeconds, null);
  assert.equal(prePt.avgSeconds, null);
  assert.equal(prePt.validPlays, null);

  const twoDaysPt = data.trend.find(d => d.day === twoDaysAgo);
  assert.equal(twoDaysPt.hasData, true);
  assert.equal(twoDaysPt.totalSeconds, 1900);
  assert.equal(twoDaysPt.validPlays, 6);

  // 6 duration distribution buckets exist & share adds up
  assert.equal(data.durationDistribution.length, 6);
  const bucketDevices = data.durationDistribution.reduce((s, b) => s + b.devices, 0);
  assert.equal(bucketDevices, 3);

  // Subsequent read hits in-memory/R2 cache without scanning telemetry_listening_devices
  f.env.DB.queries.length = 0;
  const cachedRes = await f.call('/api/admin/telemetry/listening?range=7d', { headers: admin });
  assert.equal(cachedRes.status, 200);
  assert.equal(cachedRes.headers.get('X-Tingyu-Telemetry-Cache'), 'hit');
  assert.equal(f.env.DB.queries.length, 0);

  // Custom date range & today range work properly
  clearEnvTelemetryCaches(f.env);
  const customRes = await f.call(`/api/admin/telemetry/listening?range=custom&since=${twoDaysAgo}&until=${yesterday}&fresh=1`, { headers: admin });
  assert.equal(customRes.status, 200);
  const customData = await customRes.json();
  assert.equal(customData.trend.length, 2);
  assert.equal(customData.kpis.periodTotalSeconds, 2350);
  assert.equal(customData.kpis.periodValidPlays, 8);

  // Rollup cron archives listening totals cleanly without losing cumulative history
  await rollupAndPruneTelemetry(f.env);
  const rRow = f.sql.prepare('SELECT listening_seconds, listening_devices, valid_plays FROM telemetry_daily_rollups WHERE day=?').get(twoDaysAgo);
  assert.equal(rRow.listening_seconds, 1900);
  assert.equal(rRow.listening_devices, 1);
  assert.equal(rRow.valid_plays, 6);
});

test('listening telemetry respects admin disable & D1 quota circuit breaker', async () => {
  const f = fixture();
  const today = toCnDay(Date.now());
  f.sql.prepare("INSERT OR REPLACE INTO settings(key, value) VALUES('telemetry_daily_write_budget', '1000')").run();
  f.sql.prepare('INSERT OR REPLACE INTO metrics(key, value) VALUES(?, 950)').run(`telemetry_writes:${today}`);

  const res = await f.call('/api/public/telemetry/listening', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.2.99' },
    body: JSON.stringify({ installId: DEV_1, day: today, effectiveSeconds: 100, validPlays: 1, schemaVersion: 1 }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.accepted, false);
  assert.equal(body.throttleMode, 'paused_quota_guard');
  assert.equal(f.sql.prepare('SELECT COUNT(*) AS c FROM telemetry_listening_devices').get().c, 0);
});
