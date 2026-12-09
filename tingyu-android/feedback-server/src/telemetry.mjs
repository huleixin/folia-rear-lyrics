// feedback-server/src/telemetry.mjs
// 听屿轻量化匿名运营统计、官方 Release 下载计数同步与免费额度保护模块。
// 核心原则：
// 1. 绝不采集任何个人身份、账号、歌单、播放曲目或原始 IP；设备标识经服务端不可逆单向哈希脱敏存储。
// 2. 绝不无限追加心跳流水：每台匿名设备仅维护 1 行状态 + 每日至多 1 行有期限日活去重记录，历史自动归档为日/月聚合表。
// 3. 严格区分统计口径：GitHub 官方下载计数 vs CNB 官方计数（未开放时返回 null 标注暂无统计，绝不伪造为 0） vs 应用内更新节点计数。
// 4. 免费额度熔断保护：独立每日写入预算，接近上限自动降频或暂停非必要统计，优先保障软件内更新、版本发布、用户反馈与管理鉴权。

import { json, hash, limitedJson, rate, ipKey } from './security.mjs';
import { readTelemetrySnapshot, invalidateSnapshotMemory } from './telemetry-cache.mjs';

const GITHUB_RELEASES_API = 'https://api.github.com/repos/huleixin/folia-rear-lyrics/releases?per_page=100';
const CNB_RELEASES_API = 'https://api.cnb.cool/tingyu-2026/releases/-/releases?page=1&pageSize=50';
const LISTENING_SNAPSHOT_KEY = 'internal-cache/telemetry-listening-v1.json';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_HEARTBEAT_KEYS = new Set([
    'installId',
    'versionName',
    'versionCode',
    'channel',
    'androidVersion',
    'deviceModel',
    'isForeground',
    'isPlaying',
    'previousVersionCode',
    'listening',
]);
const ALLOWED_LISTENING_KEYS = new Set([
    'installId',
    'day',
    'effectiveSeconds',
    'validPlays',
    'schemaVersion',
    'items',
]);
const ALLOWED_LISTENING_ITEM_KEYS = new Set([
    'day',
    'effectiveSeconds',
    'validPlays',
    'schemaVersion',
]);
const ALLOWED_EVENT_KEYS = new Set([
    'installId',
    'event',
    'targetVersionCode',
    'targetVersionName',
    'channel',
    'mirrorId',
]);
const ALLOWED_UPDATE_EVENTS = new Set([
    'download_started',
    'download_succeeded',
    'download_failed',
    'verify_failed',
]);

const summaryCache = new WeakMap();
const listeningSummaryCache = new WeakMap();
const telemetryConfigCache = new WeakMap();
let lastDownloadSyncAt = 0;
const memRateBuckets = new Map();

export function isD1QuotaError(error) {
    const msg = String(error?.message || error || '').toLowerCase();
    return msg.includes('exceeded') || msg.includes('limit') || msg.includes('quota') || msg.includes('too many requests');
}

function memRateCount(key, ttlMs) {
    const now = Date.now();
    if (memRateBuckets.size > 4096) {
        for (const [k, v] of memRateBuckets) {
            if (v.expiresAt <= now) memRateBuckets.delete(k);
        }
        if (memRateBuckets.size > 4096) memRateBuckets.clear();
    }
    const cur = memRateBuckets.get(key);
    if (!cur || cur.expiresAt <= now) {
        memRateBuckets.set(key, { count: 1, expiresAt: now + ttlMs });
        return 1;
    }
    cur.count += 1;
    return cur.count;
}

export function invalidateTelemetrySummaryCache() {
    memRateBuckets.clear();
}

export function clearEnvTelemetryCaches(env) {
    summaryCache.delete(env.DB);
    listeningSummaryCache.delete(env.DB);
    telemetryConfigCache.delete(env.DB);
    invalidateSnapshotMemory(env);
    invalidateTelemetrySummaryCache();
}

/** 将毫秒时间戳转换为北京时间 (UTC+8) YYYY-MM-DD 日期字符串 */
export function toCnDay(ms = Date.now()) {
    const d = new Date(ms + 8 * 3600_000);
    return d.toISOString().slice(0, 10);
}

export function shiftCnDay(dayStr, deltaDays) {
    const base = Date.parse(`${dayStr}T00:00:00Z`);
    return new Date(base + deltaDays * 86400_000).toISOString().slice(0, 10);
}

function cleanShortText(val, maxLen = 48) {
    if (typeof val !== 'string') return '';
    return val.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, maxLen);
}

async function getTelemetrySettings(env) {
    const now = Date.now();
    let cached = telemetryConfigCache.get(env.DB);
    if (!cached || cached.expiresAt <= now) {
        const rows = (await env.DB.prepare(
            "SELECT key, value FROM settings WHERE key IN ('telemetry_enabled','telemetry_interval_sec','telemetry_daily_write_budget','telemetry_started_day','listening_started_day','listening_plays_started_day')",
        ).all()).results;
        cached = { map: Object.fromEntries(rows.map(r => [r.key, r.value])), expiresAt: now + 15_000 };
        telemetryConfigCache.set(env.DB, cached);
    }
    const { map } = cached;
    const enabled = map.telemetry_enabled !== 'false';
    const baseIntervalSec = Math.max(300, Math.min(7200, Number(map.telemetry_interval_sec) || 900));
    const dailyBudget = Math.max(1000, Math.min(90000, Number(map.telemetry_daily_write_budget) || 40000));
    const startedDay = map.telemetry_started_day || '';
    const listeningStartedDay = map.listening_started_day || '';
    const listeningPlaysStartedDay = map.listening_plays_started_day || '';

    const today = toCnDay(now);
    const writeKey = `telemetry_writes:${today}`;
    const usedRow = await env.DB.prepare('SELECT value FROM metrics WHERE key=?').bind(writeKey).first();
    const usedWrites = Number(usedRow?.value || 0);
    const ratio = usedWrites / dailyBudget;

    let throttleMode = 'normal';
    let effectiveIntervalSec = baseIntervalSec;
    if (!enabled) {
        throttleMode = 'disabled_by_admin';
        effectiveIntervalSec = 3600;
    } else if (ratio >= 0.88) {
        throttleMode = 'paused_quota_guard';
        effectiveIntervalSec = 3600;
    } else if (ratio >= 0.65) {
        throttleMode = 'throttled_quota_guard';
        effectiveIntervalSec = Math.max(baseIntervalSec, 2700);
    }
    const activeWindowMinutes = Math.max(20, Math.ceil((effectiveIntervalSec * 1.5) / 60));

    return {
        enabled,
        baseIntervalSec,
        effectiveIntervalSec,
        activeWindowMinutes,
        dailyBudget,
        usedWrites,
        throttleMode,
        startedDay,
        listeningStartedDay,
        listeningPlaysStartedDay,
        today,
        writeKey,
    };
}

async function recordTelemetryWrites(env, writeKey, count = 1) {
    if (count <= 0) return;
    await env.DB.prepare(
        'INSERT INTO metrics(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = value + excluded.value',
    ).bind(writeKey, count).run();
}

async function deriveDeviceHash(env, installId) {
    const salt = String(env.FEEDBACK_ADMIN_TOKEN || 'ty-default-salt').slice(0, 20);
    return hash(`ty-anon-device-v1:${salt}:${installId.toLowerCase()}`);
}

async function activePresence(env, cutoff) {
    if (!env.TELEMETRY_PRESENCE) return new Set();
    try {
        return new Set(await env.TELEMETRY_PRESENCE.getByName('active').activeSince(cutoff));
    } catch {
        console.warn('telemetry_presence_read_failed');
        return new Set();
    }
}

async function countActiveDevices(env, cutoff) {
    if (!env.TELEMETRY_PRESENCE) {
        return Number((await env.DB.prepare('SELECT count(*) AS c FROM telemetry_devices WHERE last_seen_at >= ?').bind(cutoff).first())?.c || 0);
    }
    const [live, recent] = await Promise.all([
        activePresence(env, cutoff),
        env.DB.prepare('SELECT device_hash FROM telemetry_devices WHERE last_seen_at >= ?').bind(cutoff).all(),
    ]);
    for (const { device_hash } of recent.results) live.add(device_hash);
    return live.size;
}

function parseListeningEntry(raw, cfg) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'invalid_listening_payload' };
    for (const k of Object.keys(raw)) {
        if (!ALLOWED_LISTENING_ITEM_KEYS.has(k)) return { error: 'invalid_fields' };
    }
    const day = typeof raw.day === 'string' ? raw.day.trim() : '';
    const effectiveSeconds = Number(raw.effectiveSeconds);
    const validPlays = raw.validPlays === undefined ? 0 : Number(raw.validPlays);
    const schemaVersion = Number(raw.schemaVersion ?? 1);
    if (!DAY_RE.test(day)) return { error: 'invalid_day' };
    if (!Number.isInteger(effectiveSeconds) || effectiveSeconds < 0 || effectiveSeconds > 86_400) {
        return { error: 'invalid_effective_seconds' };
    }
    if (!Number.isInteger(validPlays) || validPlays < 0 || validPlays > 2000) {
        return { error: 'invalid_valid_plays' };
    }
    if (effectiveSeconds === 0 && validPlays === 0) {
        return { error: 'invalid_effective_seconds' };
    }
    if (!Number.isInteger(schemaVersion) || schemaVersion < 1 || schemaVersion > 10) {
        return { error: 'invalid_schema_version' };
    }
    const maxFutureDay = shiftCnDay(cfg.today, 1);
    const minPastDay = shiftCnDay(cfg.today, -40);
    if (day > maxFutureDay || day < minPastDay) {
        return { error: 'day_out_of_range' };
    }
    return { day, effectiveSeconds, validPlays, schemaVersion };
}

function appendListeningUpsertStatements(env, statements, deviceHash, entry, now) {
    statements.push(
        env.DB.prepare(
            `INSERT INTO telemetry_listening_devices(device_hash, day, effective_seconds, valid_plays, schema_version, updated_at)
             VALUES(?, ?, ?, ?, ?, ?)
             ON CONFLICT(device_hash, day) DO UPDATE SET
                 effective_seconds = MAX(telemetry_listening_devices.effective_seconds, excluded.effective_seconds),
                 valid_plays = MAX(telemetry_listening_devices.valid_plays, excluded.valid_plays),
                 schema_version = MAX(telemetry_listening_devices.schema_version, excluded.schema_version),
                 updated_at = excluded.updated_at
             WHERE excluded.effective_seconds > telemetry_listening_devices.effective_seconds
                OR excluded.valid_plays > telemetry_listening_devices.valid_plays`,
        ).bind(deviceHash, entry.day, entry.effectiveSeconds, entry.validPlays, entry.schemaVersion, now),
    );
}

/**
 * POST /api/public/telemetry/heartbeat
 * 匿名在线活跃设备低频心跳接口（严格字段白名单、去重防刷、免费额度熔断保护；可选附带今日收听增量）。
 */
export async function submitTelemetryHeartbeat(req, env) {
    const body = await limitedJson(req, 2048);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return json({ error: 'invalid_json' }, 400);
    }
    for (const k of Object.keys(body)) {
        if (!ALLOWED_HEARTBEAT_KEYS.has(k)) {
            return json({ error: 'unsafe_or_unknown_fields' }, 400);
        }
    }

    const installId = String(body.installId || '').trim();
    if (!UUID_V4_RE.test(installId)) {
        return json({ error: 'invalid_install_id' }, 400);
    }
    const versionCode = Number(body.versionCode);
    const versionName = cleanShortText(body.versionName, 32);
    if (!Number.isInteger(versionCode) || versionCode < 1 || versionCode > 2_000_000_000 || !/^[0-9]+\.[0-9]+\.[0-9]+/.test(versionName)) {
        return json({ error: 'invalid_version' }, 400);
    }

    const channel = body.channel === 'private_beta' ? 'private_beta' : body.channel === 'testing' ? 'testing' : 'stable';
    const androidVersion = cleanShortText(String(body.androidVersion || ''), 24);
    const deviceModel = cleanShortText(String(body.deviceModel || ''), 48);
    const isForeground = body.isForeground === true ? 1 : 0;
    const isPlaying = body.isPlaying === true ? 1 : 0;
    const previousVersionCode = Number.isInteger(body.previousVersionCode) && body.previousVersionCode > 0
        ? body.previousVersionCode
        : 0;

    // 1. 先检查单实例内存限流与免费额度熔断开关（暂停期间实现严格零 D1 写入，绝不挤占反馈与发布配额）
    const ip = await ipKey(req, env);
    const rlBucket = Math.floor(Date.now() / 600_000);
    const localIpHits = memRateCount(`telhb:${ip}:${rlBucket}`, 1200_000);
    if (localIpHits > 30) {
        return json({ error: 'rate_limit', nextIntervalSec: 1200 }, 429);
    }

    const cfg = await getTelemetrySettings(env);
    if (!cfg.enabled || cfg.throttleMode === 'paused_quota_guard') {
        return json({
            ok: true,
            accepted: false,
            throttleMode: cfg.throttleMode,
            nextIntervalSec: cfg.effectiveIntervalSec,
        });
    }

    let piggybackListening = null;
    if (body.listening !== undefined && body.listening !== null) {
        const parsed = parseListeningEntry(body.listening, cfg);
        if (parsed.error) return json({ error: parsed.error }, 400);
        piggybackListening = parsed;
    }

    // 2. 仅当同 IP 短时间并发偏高（>= 4 次 / 10 分钟）时升级为跨实例 D1 速率限制，节省常规单设备每次心跳的 counters 写入
    let extraRateWrites = 0;
    if (localIpHits >= 4) {
        extraRateWrites++;
        if (!(await rate(env, `telhb:${ip}:${rlBucket}`, 30, 1200_000))) {
            return json({ error: 'rate_limit', nextIntervalSec: 1200 }, 429);
        }
    }

    const now = Date.now();
    const today = cfg.today;
    const deviceHash = await deriveDeviceHash(env, installId);
    const minGapMs = Math.min(480_000, Math.floor(cfg.effectiveIntervalSec * 750));
    const response = (deduplicated, upgradeConfirmed = false) => json({
        ok: true, accepted: true, deduplicated, upgradeConfirmed, nextIntervalSec: cfg.effectiveIntervalSec,
    });
    let newDeviceAdmitted = false;
    for (let attempt = 0; attempt < 3; attempt++) {
        const existing = await env.DB.prepare(
            'SELECT version_code, version_name, channel, android_version, device_model, last_seen_at, last_seen_day, is_foreground, is_playing FROM telemetry_devices WHERE device_hash=?',
        ).bind(deviceHash).first();

        if (!existing && !newDeviceAdmitted) {
            const newBucket = Math.floor(now / 3600_000);
            if (!(await rate(env, `telnew:${ip}:${newBucket}`, 30, 7200_000))) {
                return json({ error: 'new_device_rate_limit', nextIntervalSec: 1800 }, 429);
            }
            extraRateWrites++;
            newDeviceAdmitted = true;
        }

        const versionChanged = !existing || existing.version_code !== versionCode || existing.channel !== channel;
        const sameDeviceDay = existing?.last_seen_day === today;
        const sameDetails = !versionChanged && existing.version_name === versionName
            && (existing.android_version || 'unknown') === (androidVersion || 'unknown')
            && (existing.device_model || 'unknown') === (deviceModel || 'unknown');
        const timestampIsNewer = !existing || now >= existing.last_seen_at;
        if (sameDeviceDay && sameDetails) {
            const repeated = now - existing.last_seen_at < minGapMs
                && existing.is_foreground === isForeground && existing.is_playing === isPlaying;
            let handled = repeated;
            let deduplicated = repeated;
            if (env.TELEMETRY_PRESENCE) {
                try {
                    deduplicated = !(await env.TELEMETRY_PRESENCE.getByName('active')
                        .touch(deviceHash, now, isForeground, isPlaying, minGapMs));
                    handled = true;
                } catch {
                    console.warn('telemetry_presence_write_failed');
                }
            }
            if (handled) {
                if (piggybackListening) await saveListeningEntries(env, cfg, deviceHash, [piggybackListening], now);
                if (extraRateWrites) await recordTelemetryWrites(env, cfg.writeKey, extraRateWrites);
                return response(deduplicated);
            }
        }
        if (!timestampIsNewer) {
            if (piggybackListening) await saveListeningEntries(env, cfg, deviceHash, [piggybackListening], now);
            if (extraRateWrites) await recordTelemetryWrites(env, cfg.writeKey, extraRateWrites);
            return response(true);
        }

        const fromVersion = existing?.version_code || previousVersionCode;
        const upgradeFrom = fromVersion > 0 && versionCode > fromVersion ? fromVersion : 0;
        const statements = [];
        if (!cfg.startedDay) {
            statements.push(env.DB.prepare(
                "UPDATE settings SET value=? WHERE key='telemetry_started_day' AND value=''",
            ).bind(today));
        }
        const deviceIndex = statements.length;
        if (!existing) {
            statements.push(env.DB.prepare(
                `INSERT OR IGNORE INTO telemetry_devices(
                    device_hash, version_name, version_code, channel, android_version, device_model,
                    first_seen_at, first_seen_day, last_seen_at, last_seen_day,
                    is_foreground, is_playing, upgraded_from_code, upgrade_confirmed_at
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            ).bind(deviceHash, versionName, versionCode, channel, androidVersion, deviceModel,
                now, today, now, today, isForeground, isPlaying, upgradeFrom, upgradeFrom ? now : 0));
        } else {
            statements.push(env.DB.prepare(
                `UPDATE telemetry_devices SET version_name=?, version_code=?, channel=?, android_version=?,
                    device_model=?, last_seen_at=?, last_seen_day=?, is_foreground=?, is_playing=?,
                    upgraded_from_code=CASE WHEN ? > 0 THEN ? ELSE upgraded_from_code END,
                    upgrade_confirmed_at=CASE WHEN ? > 0 THEN ? ELSE upgrade_confirmed_at END
                 WHERE device_hash=? AND version_code=? AND channel=? AND last_seen_at=?
                   AND is_foreground=? AND is_playing=?`,
            ).bind(versionName, versionCode, channel, androidVersion || 'unknown', deviceModel || 'unknown',
                now, today, isForeground, isPlaying, upgradeFrom, upgradeFrom, upgradeFrom, now,
                deviceHash, existing.version_code, existing.channel, existing.last_seen_at,
                existing.is_foreground, existing.is_playing));
        }
        if (upgradeFrom) {
            statements.push(env.DB.prepare(
                `INSERT INTO telemetry_update_rollups(
                    day, version_code, version_name, channel, mirror_id,
                    download_started, download_succeeded, download_failed, verify_failed, install_confirmed, updated_at
                ) SELECT ?,?,?,?,?,0,0,0,0,1,? WHERE changes() = 1
                ON CONFLICT(day, version_code, channel, mirror_id) DO UPDATE SET
                    version_name=excluded.version_name,
                    install_confirmed=telemetry_update_rollups.install_confirmed + 1,
                    updated_at=excluded.updated_at`,
            ).bind(today, versionCode, versionName, channel, 'boot_confirmed', now));
        }
        if (!sameDeviceDay || versionChanged) {
            statements.push(env.DB.prepare(
                `INSERT INTO telemetry_device_days(device_hash, day, is_new, version_code, channel)
                 SELECT ?,?,?,?,? WHERE changes() = 1
                 ON CONFLICT(device_hash, day) DO UPDATE SET version_code=excluded.version_code, channel=excluded.channel
                 WHERE telemetry_device_days.version_code IS NOT excluded.version_code
                    OR telemetry_device_days.channel IS NOT excluded.channel`,
            ).bind(deviceHash, today, existing ? 0 : 1, versionCode, channel));
        }
        const results = await env.DB.batch(statements);
        if (!cfg.startedDay) telemetryConfigCache.delete(env.DB);
        if (!results[deviceIndex].meta.changes) continue;
        const writes = results.reduce((sum, result) => sum + Number(result.meta.changes || 0), extraRateWrites);
        if (piggybackListening) {
            await saveListeningEntries(env, cfg, deviceHash, [piggybackListening], now, writes);
        } else {
            await recordTelemetryWrites(env, cfg.writeKey, writes);
        }
        return response(false, Boolean(upgradeFrom));
    }
    return json({ error: 'telemetry_write_retry', nextIntervalSec: cfg.effectiveIntervalSec }, 503);
}


/**
 * POST /api/public/telemetry/update-event
 * 软件内更新下载、完成、失败、校验失败事件上报（聚合计数 + 设备级防重放去重）。
 */
export async function submitTelemetryUpdateEvent(req, env) {
    const body = await limitedJson(req, 2048);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return json({ error: 'invalid_json' }, 400);
    }
    for (const k of Object.keys(body)) {
        if (!ALLOWED_EVENT_KEYS.has(k)) {
            return json({ error: 'unsafe_or_unknown_fields' }, 400);
        }
    }

    const installId = String(body.installId || '').trim();
    if (!UUID_V4_RE.test(installId)) {
        return json({ error: 'invalid_install_id' }, 400);
    }
    const event = String(body.event || '');
    if (!ALLOWED_UPDATE_EVENTS.has(event)) {
        return json({ error: 'invalid_event' }, 400);
    }
    const targetVersionCode = Number(body.targetVersionCode);
    const targetVersionName = cleanShortText(String(body.targetVersionName || ''), 32);
    if (!Number.isInteger(targetVersionCode) || targetVersionCode < 1 || targetVersionCode > 2_000_000_000) {
        return json({ error: 'invalid_target_version' }, 400);
    }
    const channel = body.channel === 'private_beta' ? 'private_beta' : body.channel === 'testing' ? 'testing' : 'stable';
    const rawMirror = cleanShortText(String(body.mirrorId || 'unknown'), 32).toLowerCase();
    const mirrorId = rawMirror.startsWith('cnb')
        ? 'cnb-primary'
        : rawMirror.startsWith('github')
            ? 'github-backup'
            : (rawMirror.replace(/[^a-z0-9_-]/g, '') || 'unknown');

    const ip = await ipKey(req, env);
    const updBucket = Math.floor(Date.now() / 600_000);
    const localUpdHits = memRateCount(`telupd:${ip}:${updBucket}`, 1200_000);
    if (localUpdHits > 30) {
        return json({ error: 'rate_limit' }, 429);
    }

    const cfg = await getTelemetrySettings(env);
    if (!cfg.enabled || cfg.throttleMode === 'paused_quota_guard') {
        return json({ ok: true, accepted: false });
    }

    let extraRateWrites = 0;
    if (localUpdHits >= 5) {
        extraRateWrites++;
        if (!(await rate(env, `telupd:${ip}:${updBucket}`, 30, 1200_000))) {
            return json({ error: 'rate_limit' }, 429);
        }
    }

    const now = Date.now();
    const deviceHash = await deriveDeviceHash(env, installId);
    // 同一设备对同一目标版本的同类事件每 2 小时最多计入 1 次，防止重试循环污染成功率
    const dedupKey = await hash(`tel-upd-dedup:${deviceHash}:${event}:${targetVersionCode}:${mirrorId}:${Math.floor(now / 7200_000)}`);
    const col = event; // verified in ALLOWED_UPDATE_EVENTS
    const [claim] = await env.DB.batch([
        env.DB.prepare('INSERT OR IGNORE INTO challenges(hash, expires_at) VALUES(?, ?)').bind(dedupKey, now + 7200_000),
        env.DB.prepare(
            `INSERT INTO telemetry_update_rollups(
                day, version_code, version_name, channel, mirror_id,
                download_started, download_succeeded, download_failed, verify_failed, install_confirmed, updated_at
            ) SELECT ?,?,?,?,?, ?,?,?,?, 0, ? WHERE changes() = 1
            ON CONFLICT(day, version_code, channel, mirror_id) DO UPDATE SET
                version_name = CASE WHEN excluded.version_name != '' THEN excluded.version_name ELSE telemetry_update_rollups.version_name END,
                download_started = telemetry_update_rollups.download_started + excluded.download_started,
                download_succeeded = telemetry_update_rollups.download_succeeded + excluded.download_succeeded,
                download_failed = telemetry_update_rollups.download_failed + excluded.download_failed,
                verify_failed = telemetry_update_rollups.verify_failed + excluded.verify_failed,
                updated_at = excluded.updated_at`,
        ).bind(
            cfg.today,
            targetVersionCode,
            targetVersionName,
            channel,
            mirrorId,
            col === 'download_started' ? 1 : 0,
            col === 'download_succeeded' ? 1 : 0,
            col === 'download_failed' ? 1 : 0,
            col === 'verify_failed' ? 1 : 0,
            now,
        ),
        env.DB.prepare(
            'INSERT INTO metrics(key, value) SELECT ?, ? WHERE changes() = 1 ON CONFLICT(key) DO UPDATE SET value = value + excluded.value',
        ).bind(cfg.writeKey, 2 + extraRateWrites),
    ]);
    if (!claim.meta.changes && extraRateWrites) await recordTelemetryWrites(env, cfg.writeKey, extraRateWrites);
    return json({ ok: true, accepted: true, ...(!claim.meta.changes && { deduplicated: true }) });
}

/**
 * 同步 GitHub 与 CNB 官方 Release APK 下载次数，并写入当日下载快照。
 * 严格排除源码压缩包及非 APK 附件；若 CNB 官方接口未开放下载次数字段，cnb_downloads 保持 NULL（绝不伪造为 0）。
 */
export async function syncOfficialDownloadCounts(env, { force = false } = {}) {
    const now = Date.now();
    if (!force && now - lastDownloadSyncAt < 10 * 60_000) {
        return { ok: true, throttled: true };
    }
    lastDownloadSyncAt = now;
    const today = toCnDay(now);

    const dbReleases = (await env.DB.prepare('SELECT * FROM releases ORDER BY version_code DESC').all()).results;
    const byTag = new Map();
    const byVersionName = new Map();
    for (const r of dbReleases) {
        const tag = r.cnb_tag || (r.channel === 'stable' ? `v${r.version_name}` : `v${r.version_name}-testing`);
        byTag.set(tag, r);
        if (!byVersionName.has(r.version_name) || r.channel === 'stable') {
            byVersionName.set(r.version_name, r);
        }
    }

    const merged = new Map();

    // 1. 先载入 D1 已知的所有正式/测试版本记录（确保即使仅发在 CNB 的测试版也在版本表内）
    for (const r of dbReleases) {
        if (r.status === 'withdrawn' || r.status === 'draft') continue;
        const tag = r.cnb_tag || (r.channel === 'stable' ? `v${r.version_name}` : `v${r.version_name}-${r.channel}`);
        let urls = [];
        try { urls = JSON.parse(r.download_urls_json || '[]'); } catch { urls = []; }
        const cnbMirror = urls.find(u => String(u.id || '').startsWith('cnb') || String(u.url || '').includes('cnb.cool'));
        const ghMirror = urls.find(u => String(u.id || '').startsWith('github') || String(u.url || '').includes('github.com'));
        merged.set(tag, {
            tagName: tag,
            releaseId: r.id,
            versionName: r.version_name,
            versionCode: r.version_code,
            channel: r.channel,
            publishedAt: r.published_at ? new Date(r.published_at).toISOString() : new Date(r.created_at).toISOString(),
            cnbAssetId: r.cnb_release_id || '',
            cnbAssetName: cnbMirror ? String(cnbMirror.url).split('/').pop() || '' : '',
            cnbDownloads: null, // 官方未返回前严格为 null
            githubAssetId: '',
            githubAssetName: ghMirror ? String(ghMirror.url).split('/').pop() || '' : '',
            githubDownloads: null,
        });
    }

    // 2. 拉取 GitHub 官方 Releases 接口（公开免鉴权或可选 Token）
    let githubApiOk = false;
    let githubApiError = '';
    try {
        const headers = {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Tingyu-DeveloperConsole/1.0',
        };
        if (env.GITHUB_PUBLIC_TOKEN) {
            headers.Authorization = `Bearer ${env.GITHUB_PUBLIC_TOKEN}`;
        }
        const ghRes = await fetch(GITHUB_RELEASES_API, { headers });
        if (ghRes.ok) {
            const list = await ghRes.json();
            if (Array.isArray(list)) {
                githubApiOk = true;
                for (const rel of list) {
                    if (rel.draft) continue;
                    const apkAssets = (rel.assets || []).filter(
                        a => a && typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk'),
                    );
                    if (!apkAssets.length) continue;
                    const tag = String(rel.tag_name || '').trim();
                    const verMatch = /(\d+\.\d+\.\d+(?:-[a-zA-Z0-9._-]+)?)/.exec(tag);
                    const verName = verMatch ? verMatch[1] : tag.replace(/^v/i, '');
                    const matchedDb = byTag.get(tag) || byVersionName.get(verName);
                    const ghSum = apkAssets.reduce((acc, a) => acc + (Number(a.download_count) || 0), 0);
                    const primaryApk = apkAssets[0];

                    const prev = merged.get(tag) || {
                        tagName: tag,
                        releaseId: matchedDb?.id || '',
                        versionName: matchedDb?.version_name || verName,
                        versionCode: matchedDb?.version_code || 0,
                        channel: matchedDb?.channel || (rel.prerelease || /test/i.test(tag) ? 'testing' : 'stable'),
                        publishedAt: rel.published_at || rel.created_at || '',
                        cnbAssetId: matchedDb?.cnb_release_id || '',
                        cnbAssetName: '',
                        cnbDownloads: null,
                    };
                    prev.githubAssetId = apkAssets.map(a => String(a.id)).join(',');
                    prev.githubAssetName = primaryApk.name;
                    prev.githubDownloads = ghSum;
                    merged.set(tag, prev);
                }
            }
        } else {
            githubApiError = `github_http_${ghRes.status}`;
        }
    } catch {
        githubApiError = 'github_network_error';
    }

    // 3. 尝试查询 CNB 官方 Releases 接口（若配置了只读凭据或公开可读，且官方返回可靠计数字段时采纳；否则诚实保留 null）
    let cnbCountSupported = false;
    if (env.CNB_READ_TOKEN) {
        try {
            const cnbRes = await fetch(CNB_RELEASES_API, {
                headers: {
                    Accept: 'application/json',
                    Authorization: `Bearer ${env.CNB_READ_TOKEN}`,
                    'User-Agent': 'Tingyu-DeveloperConsole/1.0',
                },
            });
            if (cnbRes.ok) {
                const raw = await cnbRes.json();
                const items = Array.isArray(raw) ? raw : (Array.isArray(raw?.data) ? raw.data : []);
                for (const rel of items) {
                    const tag = String(rel.tag_name || '');
                    const apkAssets = (rel.assets || []).filter(
                        a => a && typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk') && !a.name.includes('seed'),
                    );
                    if (!apkAssets.length) continue;
                    const primary = apkAssets[0];
                    const hasCountField = apkAssets.some(
                        a => typeof a.download_count === 'number' || typeof a.downloadCount === 'number',
                    );
                    const entry = merged.get(tag);
                    if (entry) {
                        entry.cnbAssetId = String(primary.id || rel.id || entry.cnbAssetId);
                        entry.cnbAssetName = primary.name || entry.cnbAssetName;
                        if (hasCountField) {
                            cnbCountSupported = true;
                            entry.cnbDownloads = apkAssets.reduce(
                                (s, a) => s + Number(a.download_count ?? a.downloadCount ?? 0),
                                0,
                            );
                        }
                    }
                }
            }
        } catch { /* ignore CNB network failure and preserve existing/null */ }
    }

    // 4. 保留库中已登记的 cnb_asset_id / 既有已知计数（避免 GitHub 临时限流把历史已知计数冲掉）
    const existingRows = (await env.DB.prepare('SELECT * FROM release_download_stats').all()).results;
    const existingByTag = new Map(existingRows.map(r => [r.tag_name, r]));
    const snapshots = (await env.DB.prepare(
        'SELECT tag_name, channel, cnb_downloads, github_downloads, total_known_downloads FROM release_download_snapshots WHERE day=?',
    ).bind(today).all()).results;
    const snapshotsByTag = new Map(snapshots.map(row => [row.tag_name, row]));

    const batch = [];
    for (const item of merged.values()) {
        const old = existingByTag.get(item.tagName);
        const cnbDl = item.cnbDownloads !== null ? item.cnbDownloads : (old?.cnb_downloads ?? null);
        const ghDl = item.githubDownloads !== null ? item.githubDownloads : (old?.github_downloads ?? null);
        const totalKnown = (cnbDl ?? 0) + (ghDl ?? 0);
        const cnbAssetId = item.cnbAssetId || old?.cnb_asset_id || '';
        const cnbAssetName = item.cnbAssetName || old?.cnb_asset_name || '';
        const ghAssetId = item.githubAssetId || old?.github_asset_id || '';
        const ghAssetName = item.githubAssetName || old?.github_asset_name || '';

        if (!old || old.release_id !== (item.releaseId || old.release_id)
            || old.version_name !== item.versionName || old.version_code !== (item.versionCode || old.version_code)
            || old.channel !== item.channel || old.published_at !== (item.publishedAt || old.published_at)
            || old.cnb_asset_id !== cnbAssetId || old.cnb_asset_name !== cnbAssetName
            || old.github_asset_id !== ghAssetId || old.github_asset_name !== ghAssetName
            || old.cnb_downloads !== cnbDl || old.github_downloads !== ghDl || old.total_known_downloads !== totalKnown) batch.push(
            env.DB.prepare(
                `INSERT INTO release_download_stats(
                    tag_name, release_id, version_name, version_code, channel, published_at,
                    cnb_asset_id, cnb_asset_name, cnb_downloads,
                    github_asset_id, github_asset_name, github_downloads,
                    total_known_downloads, last_synced_at
                ) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
                ON CONFLICT(tag_name) DO UPDATE SET
                    release_id = CASE WHEN excluded.release_id != '' THEN excluded.release_id ELSE release_download_stats.release_id END,
                    version_name = excluded.version_name,
                    version_code = CASE WHEN excluded.version_code > 0 THEN excluded.version_code ELSE release_download_stats.version_code END,
                    channel = excluded.channel,
                    published_at = CASE WHEN excluded.published_at != '' THEN excluded.published_at ELSE release_download_stats.published_at END,
                    cnb_asset_id = CASE WHEN excluded.cnb_asset_id != '' THEN excluded.cnb_asset_id ELSE release_download_stats.cnb_asset_id END,
                    cnb_asset_name = CASE WHEN excluded.cnb_asset_name != '' THEN excluded.cnb_asset_name ELSE release_download_stats.cnb_asset_name END,
                    cnb_downloads = excluded.cnb_downloads,
                    github_asset_id = CASE WHEN excluded.github_asset_id != '' THEN excluded.github_asset_id ELSE release_download_stats.github_asset_id END,
                    github_asset_name = CASE WHEN excluded.github_asset_name != '' THEN excluded.github_asset_name ELSE release_download_stats.github_asset_name END,
                    github_downloads = excluded.github_downloads,
                    total_known_downloads = excluded.total_known_downloads,
                    last_synced_at = excluded.last_synced_at
                WHERE release_download_stats.last_synced_at <= excluded.last_synced_at
                  AND (release_download_stats.release_id IS NOT COALESCE(NULLIF(excluded.release_id,''), release_download_stats.release_id)
                    OR release_download_stats.version_name IS NOT excluded.version_name
                    OR release_download_stats.version_code IS NOT COALESCE(NULLIF(excluded.version_code,0), release_download_stats.version_code)
                    OR release_download_stats.channel IS NOT excluded.channel
                    OR release_download_stats.published_at IS NOT COALESCE(NULLIF(excluded.published_at,''), release_download_stats.published_at)
                    OR release_download_stats.cnb_asset_id IS NOT COALESCE(NULLIF(excluded.cnb_asset_id,''), release_download_stats.cnb_asset_id)
                    OR release_download_stats.cnb_asset_name IS NOT COALESCE(NULLIF(excluded.cnb_asset_name,''), release_download_stats.cnb_asset_name)
                    OR release_download_stats.github_asset_id IS NOT COALESCE(NULLIF(excluded.github_asset_id,''), release_download_stats.github_asset_id)
                    OR release_download_stats.github_asset_name IS NOT COALESCE(NULLIF(excluded.github_asset_name,''), release_download_stats.github_asset_name)
                    OR release_download_stats.cnb_downloads IS NOT excluded.cnb_downloads
                    OR release_download_stats.github_downloads IS NOT excluded.github_downloads
                    OR release_download_stats.total_known_downloads IS NOT excluded.total_known_downloads)`,
            ).bind(
                item.tagName,
                item.releaseId,
                item.versionName,
                item.versionCode,
                item.channel,
                item.publishedAt,
                cnbAssetId,
                cnbAssetName,
                cnbDl,
                ghAssetId,
                ghAssetName,
                ghDl,
                totalKnown,
                now,
            ),
        );

        const previousSnapshot = snapshotsByTag.get(item.tagName);
        if (!previousSnapshot || previousSnapshot.channel !== item.channel
            || previousSnapshot.cnb_downloads !== cnbDl || previousSnapshot.github_downloads !== ghDl
            || previousSnapshot.total_known_downloads !== totalKnown) batch.push(
            env.DB.prepare(
                `INSERT INTO release_download_snapshots(
                    day, tag_name, channel, cnb_downloads, github_downloads, total_known_downloads, captured_at
                ) VALUES(?,?,?,?,?,?,?)
                ON CONFLICT(day, tag_name) DO UPDATE SET
                    channel = excluded.channel,
                    cnb_downloads = excluded.cnb_downloads,
                    github_downloads = excluded.github_downloads,
                    total_known_downloads = excluded.total_known_downloads,
                    captured_at = excluded.captured_at
                WHERE release_download_snapshots.captured_at <= excluded.captured_at
                  AND (release_download_snapshots.channel IS NOT excluded.channel
                    OR release_download_snapshots.cnb_downloads IS NOT excluded.cnb_downloads
                    OR release_download_snapshots.github_downloads IS NOT excluded.github_downloads
                    OR release_download_snapshots.total_known_downloads IS NOT excluded.total_known_downloads)`,
            ).bind(today, item.tagName, item.channel, cnbDl, ghDl, totalKnown, now),
        );
    }

    if (batch.length) {
        // Chunk batches to stay well within D1 batch statement limits
        for (let i = 0; i < batch.length; i += 40) {
            await env.DB.batch(batch.slice(i, i + 40));
        }
    }
    if (githubApiOk || cnbCountSupported) {
        await env.DB.prepare(
            "INSERT INTO settings(key, value) VALUES('download_stats_synced_at', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE CAST(settings.value AS INTEGER) < CAST(excluded.value AS INTEGER)",
        ).bind(String(now)).run();
    }
    if (batch.length) summaryCache.delete(env.DB);

    return {
        ok: true,
        syncedVersions: merged.size,
        githubApiOk,
        githubApiError,
        cnbCountSupported,
        syncedAt: now,
    };
}

function dailyDeviceStats(env, day) {
    return env.DB.prepare(
        'SELECT count(*) AS dau, sum(is_new = 1) AS new_devs FROM telemetry_device_days WHERE day=?',
    ).bind(day).first();
}

function dailyListeningStats(env, day) {
    return env.DB.prepare(
        'SELECT COALESCE(SUM(effective_seconds), 0) AS sec, COUNT(*) AS devs, COALESCE(SUM(valid_plays), 0) AS plays FROM telemetry_listening_devices WHERE day=?',
    ).bind(day).first();
}

async function refreshListeningRollupDay(env, day) {
    const row = await dailyListeningStats(env, day);
    const sec = Number(row?.sec || 0);
    const devs = Number(row?.devs || 0);
    const plays = Number(row?.plays || 0);
    if (devs === 0 && sec === 0 && plays === 0) return;
    await env.DB.prepare(
        `INSERT INTO telemetry_daily_rollups(
            day, dau, new_devices, ret_1d_cohort, ret_1d_retained, ret_7d_cohort, ret_7d_retained,
            listening_seconds, listening_devices, valid_plays, updated_at
         ) VALUES(?, 0, 0, 0, 0, 0, 0, ?, ?, ?, 0)
         ON CONFLICT(day) DO UPDATE SET
            listening_seconds = MAX(telemetry_daily_rollups.listening_seconds, excluded.listening_seconds),
            listening_devices = MAX(telemetry_daily_rollups.listening_devices, excluded.listening_devices),
            valid_plays = MAX(telemetry_daily_rollups.valid_plays, excluded.valid_plays)
         WHERE excluded.listening_seconds > telemetry_daily_rollups.listening_seconds
            OR excluded.listening_devices > telemetry_daily_rollups.listening_devices
            OR excluded.valid_plays > telemetry_daily_rollups.valid_plays`,
    ).bind(day, sec, devs, plays).run();
}

async function syncPastListeningDaysIntoRollups(env, minDay, today) {
    const missingOrStale = (await env.DB.prepare(
        `SELECT d.day,
                COALESCE(SUM(d.effective_seconds), 0) AS sec,
                COUNT(*) AS devs,
                COALESCE(SUM(d.valid_plays), 0) AS plays
         FROM telemetry_listening_devices d
         LEFT JOIN telemetry_daily_rollups r ON r.day = d.day
         WHERE d.day >= ? AND d.day < ?
         GROUP BY d.day
         HAVING devs > COALESCE(r.listening_devices, 0)
             OR sec > COALESCE(r.listening_seconds, 0)
             OR plays > COALESCE(r.valid_plays, 0)`,
    ).bind(minDay, today).all()).results;
    if (!missingOrStale.length) return 0;
    const stmts = missingOrStale.map(row => env.DB.prepare(
        `INSERT INTO telemetry_daily_rollups(
            day, dau, new_devices, ret_1d_cohort, ret_1d_retained, ret_7d_cohort, ret_7d_retained,
            listening_seconds, listening_devices, valid_plays, updated_at
         ) VALUES(?, 0, 0, 0, 0, 0, 0, ?, ?, ?, 0)
         ON CONFLICT(day) DO UPDATE SET
            listening_seconds = MAX(telemetry_daily_rollups.listening_seconds, excluded.listening_seconds),
            listening_devices = MAX(telemetry_daily_rollups.listening_devices, excluded.listening_devices),
            valid_plays = MAX(telemetry_daily_rollups.valid_plays, excluded.valid_plays)
         WHERE excluded.listening_seconds > telemetry_daily_rollups.listening_seconds
            OR excluded.listening_devices > telemetry_daily_rollups.listening_devices
            OR excluded.valid_plays > telemetry_daily_rollups.valid_plays`,
    ).bind(row.day, Number(row.sec || 0), Number(row.devs || 0), Number(row.plays || 0)));
    for (let i = 0; i < stmts.length; i += 40) {
        await env.DB.batch(stmts.slice(i, i + 40));
    }
    return stmts.length;
}

async function rollupMonth(env, month, untilDay, refreshBefore, now) {
    const saved = await env.DB.prepare('SELECT updated_at FROM telemetry_monthly_rollups WHERE month=?').bind(month).first();
    if (saved?.updated_at >= refreshBefore) return;
    const totals = await env.DB.prepare(
        'SELECT count(DISTINCT device_hash) AS mau, sum(is_new = 1) AS new_devs FROM telemetry_device_days WHERE day >= ? AND day < ?',
    ).bind(month + '-01', untilDay).first();
    if (!totals?.mau) return;
    await env.DB.prepare(
        `INSERT INTO telemetry_monthly_rollups(month, mau, new_devices, updated_at) VALUES(?,?,?,?)
         ON CONFLICT(month) DO UPDATE SET mau=excluded.mau, new_devices=excluded.new_devices, updated_at=excluded.updated_at
         WHERE telemetry_monthly_rollups.updated_at < excluded.updated_at`,
    ).bind(month, totals.mau, Number(totals.new_devs || 0), now).run();
}

/**
 * 定时归档昨日/历史日活、留存率、月活及听歌汇总，并清理超期细粒度明细记录。
 */
export async function rollupAndPruneTelemetry(env) {
    const now = Date.now();
    const today = toCnDay(now);

    const recent = await env.DB.prepare(
        'SELECT day, updated_at FROM telemetry_daily_rollups WHERE day >= ? AND day <= ?',
    ).bind(shiftCnDay(today, -9), today).all();
    const lastRollup = new Map(recent.results.map(row => [row.day, row.updated_at]));

    for (let offset = 0; offset <= 9; offset++) {
        const targetDay = shiftCnDay(today, -offset);
        const nextDay = shiftCnDay(targetDay, 1);
        const dayPlus7 = shiftCnDay(targetDay, 7);
        const lastObservation = dayPlus7 <= today ? dayPlus7 : nextDay <= today ? nextDay : targetDay;
        const updatedAt = Number(lastRollup.get(targetDay) || 0);
        const updatedDay = updatedAt ? toCnDay(updatedAt) : '';
        if (updatedDay > lastObservation || (updatedDay === today && now - updatedAt < 2 * 3600_000)) continue;
        const listeningStats = offset <= 1 ? await dailyListeningStats(env, targetDay) : null;
        const lSec = Number(listeningStats?.sec || 0);
        const lDevs = Number(listeningStats?.devs || 0);
        const lPlays = Number(listeningStats?.plays || 0);
        const dayStats = await dailyDeviceStats(env, targetDay);
        const dau = Number(dayStats?.dau || 0);
        const newDevs = Number(dayStats?.new_devs || 0);
        if (dau === 0 && lDevs === 0 && offset > 1) continue;

        let ret1Cohort = 0;
        let ret1Retained = 0;
        if (nextDay <= today) {
            ret1Cohort = newDevs;
            if (ret1Cohort > 0) {
                const r1 = await env.DB.prepare(
                    `SELECT count(*) AS c FROM telemetry_device_days a
                     INNER JOIN telemetry_device_days b ON a.device_hash = b.device_hash
                     WHERE a.day=? AND a.is_new=1 AND b.day=?`,
                ).bind(targetDay, nextDay).first();
                ret1Retained = Number(r1?.c || 0);
            }
        }

        let ret7Cohort = 0;
        let ret7Retained = 0;
        if (dayPlus7 <= today) {
            ret7Cohort = newDevs;
            if (ret7Cohort > 0) {
                const r7 = await env.DB.prepare(
                    `SELECT count(*) AS c FROM telemetry_device_days a
                     INNER JOIN telemetry_device_days b ON a.device_hash = b.device_hash
                     WHERE a.day=? AND a.is_new=1 AND b.day=?`,
                ).bind(targetDay, dayPlus7).first();
                ret7Retained = Number(r7?.c || 0);
            }
        }

        await env.DB.prepare(
            `INSERT INTO telemetry_daily_rollups(
                day, dau, new_devices, ret_1d_cohort, ret_1d_retained, ret_7d_cohort, ret_7d_retained,
                listening_seconds, listening_devices, valid_plays, updated_at
            ) VALUES(?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(day) DO UPDATE SET
                dau = excluded.dau,
                new_devices = excluded.new_devices,
                ret_1d_cohort = excluded.ret_1d_cohort,
                ret_1d_retained = excluded.ret_1d_retained,
                ret_7d_cohort = excluded.ret_7d_cohort,
                ret_7d_retained = excluded.ret_7d_retained,
                listening_seconds = MAX(telemetry_daily_rollups.listening_seconds, excluded.listening_seconds),
                listening_devices = MAX(telemetry_daily_rollups.listening_devices, excluded.listening_devices),
                valid_plays = MAX(telemetry_daily_rollups.valid_plays, excluded.valid_plays),
                updated_at = excluded.updated_at
            WHERE telemetry_daily_rollups.updated_at <= excluded.updated_at`,
        ).bind(
            targetDay, dau, newDevs, ret1Cohort, ret1Retained, ret7Cohort, ret7Retained,
            lSec, lDevs, lPlays, now,
        ).run();
    }

    const cutoff45d = shiftCnDay(today, -45);
    const cutoff90d = shiftCnDay(today, -90);
    // Repair interrupted late-arrival rollups before expiring their source rows.
    const repaired = await env.DB.prepare("SELECT value FROM settings WHERE key='listening_rollup_repaired_day'").first();
    if (repaired?.value !== today) {
        await syncPastListeningDaysIntoRollups(env, '2026-01-01', today);
        await env.DB.prepare(
            "INSERT INTO settings(key, value) VALUES('listening_rollup_repaired_day', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE settings.value < excluded.value",
        ).bind(today).run();
    }

    const monthStart = today.slice(0, 7) + '-01';
    const priorMonth = shiftCnDay(monthStart, -1).slice(0, 7);
    if (priorMonth + '-01' >= cutoff45d) {
        const end = Date.parse(monthStart + 'T00:00:00+08:00');
        await rollupMonth(env, priorMonth, monthStart, end, now);
    }
    await rollupMonth(env, today.slice(0, 7), shiftCnDay(today, 1), now - 2 * 3600_000, now);

    // 清理超期明细（永久 rollup 聚合表完整保留，控制 D1 存储零膨胀）
    const cutoff180d = shiftCnDay(today, -180);
    await env.DB.batch([
        env.DB.prepare('DELETE FROM telemetry_device_days WHERE rowid IN (SELECT rowid FROM telemetry_device_days WHERE day < ? ORDER BY day LIMIT 200)').bind(cutoff45d),
        env.DB.prepare('DELETE FROM release_download_snapshots WHERE rowid IN (SELECT rowid FROM release_download_snapshots WHERE day < ? ORDER BY day LIMIT 100)').bind(cutoff180d),
        env.DB.prepare('DELETE FROM telemetry_listening_devices WHERE rowid IN (SELECT rowid FROM telemetry_listening_devices WHERE day < ? ORDER BY day LIMIT 100)').bind(cutoff90d),
    ]);
}

/**
 * 构建下载统计汇总与每日趋势（严格诚实：无历史快照时不伪造昨日/7日增量；CNB 无官方计数时返回 null）。
 */
export async function queryDownloadAnalytics(env, { sinceDay, untilDay }) {
    const versionRows = (await env.DB.prepare(
        'SELECT * FROM release_download_stats ORDER BY version_code DESC, published_at DESC',
    ).all()).results;

    const inAppMirrorRows = (await env.DB.prepare(
        `SELECT version_code, mirror_id,
                sum(download_started) AS started,
                sum(download_succeeded) AS succeeded
         FROM telemetry_update_rollups
         GROUP BY version_code, mirror_id`,
    ).all()).results;

    const inAppByVersion = new Map();
    let inAppCnbDownloads = 0;
    let inAppGithubDownloads = 0;
    for (const r of inAppMirrorRows) {
        if (r.mirror_id === 'boot_confirmed') continue;
        const okCount = Number(r.succeeded || 0);
        const cur = inAppByVersion.get(r.version_code) || { cnb: 0, github: 0, other: 0 };
        if (r.mirror_id === 'cnb-primary') {
            cur.cnb += okCount;
            inAppCnbDownloads += okCount;
        } else if (r.mirror_id === 'github-backup') {
            cur.github += okCount;
            inAppGithubDownloads += okCount;
        } else {
            cur.other += okCount;
        }
        inAppByVersion.set(r.version_code, cur);
    }

    let totalCumulative = 0;
    let githubTotal = 0;
    let cnbTotal = 0;
    let anyCnbOfficialCount = false;
    let stableTotal = 0;
    let testingTotal = 0;
    const lastSync = await env.DB.prepare("SELECT value FROM settings WHERE key='download_stats_synced_at'").first();
    let lastSyncedAt = Number(lastSync?.value || 0);

    const versions = versionRows.map(v => {
        const cnbDl = v.cnb_downloads !== null && v.cnb_downloads !== undefined ? Number(v.cnb_downloads) : null;
        const ghDl = v.github_downloads !== null && v.github_downloads !== undefined ? Number(v.github_downloads) : null;
        if (cnbDl !== null) {
            anyCnbOfficialCount = true;
            cnbTotal += cnbDl;
        }
        if (ghDl !== null) {
            githubTotal += ghDl;
        }
        const inApp = inAppByVersion.get(v.version_code) || { cnb: 0, github: 0, other: 0 };
        // 若 CNB 暂无官方计数，合计值采用「GitHub 官方下载数 + 应用内 CNB 更新完成数」，并在字段中清晰拆分不混淆
        const effectiveTotal = (cnbDl !== null ? cnbDl : inApp.cnb) + (ghDl ?? 0);
        totalCumulative += effectiveTotal;
        if (v.channel === 'testing') testingTotal += effectiveTotal;
        else stableTotal += effectiveTotal;
        if (v.last_synced_at > lastSyncedAt) lastSyncedAt = v.last_synced_at;

        return {
            tagName: v.tag_name,
            releaseId: v.release_id,
            versionName: v.version_name,
            versionCode: v.version_code,
            publishedAt: v.published_at,
            channel: v.channel,
            assetName: v.cnb_asset_name || v.github_asset_name || '',
            cnbAssetId: v.cnb_asset_id,
            cnbDownloads: cnbDl, // null when CNB API does not expose count!
            inAppCnbDownloads: inApp.cnb,
            inAppGithubDownloads: inApp.github,
            githubAssetId: v.github_asset_id,
            githubDownloads: ghDl,
            totalDownloads: effectiveTotal,
            lastSyncedAt: v.last_synced_at,
        };
    });

    // 每日快照与真实增量计算
    const snapRows = (await env.DB.prepare(
        `SELECT day, sum(total_known_downloads) AS total_dl
         FROM release_download_snapshots
         GROUP BY day
         ORDER BY day ASC`,
    ).all()).results;

    const snapByDay = new Map(snapRows.map(r => [r.day, Number(r.total_dl || 0)]));
    const firstSnapshotDay = snapRows[0]?.day || '';
    const today = toCnDay();
    const yesterday = shiftCnDay(today, -1);
    const day7Ago = shiftCnDay(today, -7);
    const day30Ago = shiftCnDay(today, -30);

    const calcDelta = (endDay, startDay) => {
        if (!snapByDay.has(endDay) || !snapByDay.has(startDay)) return null;
        return Math.max(0, snapByDay.get(endDay) - snapByDay.get(startDay));
    };

    const todayNewDownloads = calcDelta(today, yesterday);
    const yesterdayDownloads = calcDelta(yesterday, shiftCnDay(today, -2));
    const last7dDownloads = calcDelta(today, day7Ago);
    const last30dDownloads = calcDelta(today, day30Ago);

    const dailyTrend = snapRows
        .filter(r => (!sinceDay || r.day >= sinceDay) && (!untilDay || r.day <= untilDay))
        .map(r => {
            const prevDay = shiftCnDay(r.day, -1);
            const hasPrev = snapByDay.has(prevDay);
            return {
                day: r.day,
                cumulativeDownloads: Number(r.total_dl || 0),
                dailyNewDownloads: hasPrev ? Math.max(0, Number(r.total_dl || 0) - snapByDay.get(prevDay)) : null,
            };
        });

    const ranking = [...versions].sort((a, b) => b.totalDownloads - a.totalDownloads).slice(0, 10);

    return {
        totalCumulativeDownloads: totalCumulative,
        cnbOfficialStatsAvailable: anyCnbOfficialCount,
        cnbOfficialTotalDownloads: anyCnbOfficialCount ? cnbTotal : null,
        cnbStatusNote: anyCnbOfficialCount
            ? '来自 CNB 官方 Release 附件接口'
            : 'CNB 官方 Release OpenAPI 暂未开放附件 download_count 字段（拒绝伪造为 0；已单独统计应用内更新经 CNB 节点完成数）',
        githubOfficialTotalDownloads: githubTotal,
        inAppNodeDownloads: {
            cnbPrimary: inAppCnbDownloads,
            githubBackup: inAppGithubDownloads,
        },
        stableDownloads: stableTotal,
        testingDownloads: testingTotal,
        todayNewDownloads,
        yesterdayDownloads,
        last7dDownloads,
        last30dDownloads,
        snapshotStartedDay: firstSnapshotDay,
        lastSyncedAt,
        versions,
        ranking,
        dailyTrend,
    };
}

// The device row holds the latest day written to the daily activity ledger.
async function loadTelemetryDistributions(env, day7Start, day30Start, activeCutoffMs) {
    const [devices, livePresence] = await Promise.all([
        env.DB.prepare(
            'SELECT version_name, version_code, channel, android_version, device_model, last_seen_day, last_seen_at, device_hash FROM telemetry_devices',
        ).all(),
        activePresence(env, activeCutoffMs),
    ]);
    const versions = new Map();
    const android = new Map();
    const models = new Map();
    let active7d = 0;
    let active30d = 0;
    for (const row of devices.results) {
        if (row.last_seen_day < day30Start) continue;
        active30d++;
        if (row.last_seen_day >= day7Start) active7d++;
        const recent = row.last_seen_at >= activeCutoffMs || livePresence.has(row.device_hash) ? 1 : 0;
        const key = JSON.stringify([row.version_name, row.version_code, row.channel]);
        const version = versions.get(key) || {
            version_name: row.version_name, version_code: row.version_code, channel: row.channel, devices: 0, active_recent: 0,
        };
        version.devices++;
        version.active_recent += recent;
        versions.set(key, version);
        const os = row.android_version || '未知';
        const model = row.device_model || '未知型号';
        android.set(os, (android.get(os) || 0) + 1);
        models.set(model, (models.get(model) || 0) + 1);
    }
    const ranked = (map, limit) => [...map]
        .map(([label, devs]) => ({ label, devices: devs }))
        .sort((a, b) => b.devices - a.devices || (a.label < b.label ? 1 : a.label > b.label ? -1 : 0))
        .slice(0, limit);
    return {
        totalDevices: devices.results.length,
        active7d,
        active30d,
        versions: [...versions.values()].sort((a, b) => b.version_code - a.version_code),
        android: ranked(android, 12),
        models: ranked(models, 15),
    };
}

/**
 * GET /api/admin/telemetry/summary
 * 管理员专用运营统计总览接口（支持时间范围筛选 + 10 分钟 R2 共享分布快照 + 60 秒内存缓存保护 D1 读取额度）。
 */
export async function getAdminTelemetrySummary(url, env) {
    const now = Date.now();
    const today = toCnDay(now);
    const range = url.searchParams.get('range') || '7d';
    const forceFresh = url.searchParams.get('fresh') === '1';

    let sinceDay = shiftCnDay(today, -6);
    let untilDay = today;
    if (range === 'today') {
        sinceDay = today;
    } else if (range === '30d') {
        sinceDay = shiftCnDay(today, -29);
    } else if (range === 'custom') {
        const s = cleanShortText(url.searchParams.get('since') || '', 10);
        const u = cleanShortText(url.searchParams.get('until') || '', 10);
        if (/^\d{4}-\d{2}-\d{2}$/.test(s)) sinceDay = s;
        if (/^\d{4}-\d{2}-\d{2}$/.test(u)) untilDay = u;
    }

    const cacheKey = JSON.stringify([today, range, sinceDay, untilDay]);
    const summaries = summaryCache.get(env.DB) || new Map();
    summaryCache.set(env.DB, summaries);
    const cached = summaries.get(cacheKey);
    if (!forceFresh && cached?.expiresAt > now) {
        return json(cached.payload, 200, { 'X-Tingyu-Telemetry-Cache': 'hit' });
    }

    const cfg = await getTelemetrySettings(env);
    const activeCutoffMs = now - cfg.activeWindowMinutes * 60_000;
    const yesterday = shiftCnDay(today, -1);
    const day7Start = shiftCnDay(today, -6);
    const day30Start = shiftCnDay(today, -29);
    const snapshot = await readTelemetrySnapshot(
        env,
        `${today}:${cfg.activeWindowMinutes}`,
        now,
        () => loadTelemetryDistributions(env, day7Start, day30Start, activeCutoffMs),
    );
    const distributions = snapshot.payload;

    const [
        activeNow,
        todayRow,
        yesterdayRow,
        dailyRollups,
        monthlyRollups,
        updateRollupRows,
        stablePolicyRow,
        feedbackByVerRows,
        issueByVerRows,
    ] = await Promise.all([
        countActiveDevices(env, activeCutoffMs),
        dailyDeviceStats(env, today),
        dailyDeviceStats(env, yesterday),
        env.DB.prepare('SELECT * FROM telemetry_daily_rollups WHERE day >= ? AND day <= ? ORDER BY day ASC').bind(sinceDay, untilDay).all(),
        env.DB.prepare('SELECT * FROM telemetry_monthly_rollups ORDER BY month ASC LIMIT 12').all(),
        env.DB.prepare(
            `SELECT mirror_id, version_code, version_name,
                    sum(download_started) AS started,
                    sum(download_succeeded) AS succeeded,
                    sum(download_failed) AS failed,
                    sum(verify_failed) AS verify_failed,
                    sum(install_confirmed) AS install_confirmed
             FROM telemetry_update_rollups
             WHERE day >= ? AND day <= ?
             GROUP BY mirror_id, version_code, version_name`,
        ).bind(sinceDay, untilDay).all(),
        env.DB.prepare("SELECT latest_version_name, latest_version_code FROM update_policies WHERE channel='stable'").first(),
        env.DB.prepare(
            `SELECT version,
                    count(*) AS total_fb,
                    sum(category = 'crash') AS crash_fb,
                    sum(category IN ('playback', 'stutter')) AS playback_fb,
                    sum(status = 'fixed') AS resolved_fb,
                    sum(status IN ('pending', 'investigating', 'verification')) AS open_fb
             FROM feedback
             WHERE phase='ready' AND expires_at > ?
             GROUP BY version`,
        ).bind(now).all(),
        env.DB.prepare(
            `SELECT fixed_version, workflow_stage, count(*) AS cnt
             FROM issue_notes
             GROUP BY fixed_version, workflow_stage`,
        ).all(),
    ]);

    const downloads = await queryDownloadAnalytics(env, { sinceDay, untilDay });

    // 计算留存率（仅在对应观察窗口已完整跨过次日 / 7 日且样本 cohort >= 1 时给出百分比，否则返回 null 显示“暂无足够数据”）
    const recentRollupsAll = (await env.DB.prepare(
        'SELECT * FROM telemetry_daily_rollups ORDER BY day DESC LIMIT 16',
    ).all()).results;
    const latest1dEligible = recentRollupsAll.find(r => shiftCnDay(r.day, 1) <= today && r.ret_1d_cohort > 0);
    const latest7dEligible = recentRollupsAll.find(r => shiftCnDay(r.day, 7) <= today && r.ret_7d_cohort > 0);

    const ret1d = latest1dEligible
        ? {
            cohortDay: latest1dEligible.day,
            cohortSize: latest1dEligible.ret_1d_cohort,
            retained: latest1dEligible.ret_1d_retained,
            ratePercent: Number(((latest1dEligible.ret_1d_retained / latest1dEligible.ret_1d_cohort) * 100).toFixed(1)),
        }
        : { cohortDay: null, cohortSize: 0, retained: 0, ratePercent: null };

    const ret7d = latest7dEligible
        ? {
            cohortDay: latest7dEligible.day,
            cohortSize: latest7dEligible.ret_7d_cohort,
            retained: latest7dEligible.ret_7d_retained,
            ratePercent: Number(((latest7dEligible.ret_7d_retained / latest7dEligible.ret_7d_cohort) * 100).toFixed(1)),
        }
        : { cohortDay: null, cohortSize: 0, retained: 0, ratePercent: null };

    // 版本分布占比与最新正式版使用率
    const active30Total = distributions.versions.reduce((s, r) => s + Number(r.devices || 0), 0);
    const latestStableCode = Number(stablePolicyRow?.latest_version_code || 0);
    const latestStableName = stablePolicyRow?.latest_version_name || '';
    let latestStableDevices = 0;
    let privateBetaDevices = 0;
    let legacyTestingDevices = 0;

    const byVersion = distributions.versions.map(r => {
        const count = Number(r.devices || 0);
        if (latestStableCode > 0 && r.version_code === latestStableCode && r.channel === 'stable') {
            latestStableDevices += count;
        }
        if (r.channel === 'private_beta') {
            privateBetaDevices += count;
        } else if (r.channel === 'testing') {
            legacyTestingDevices += count;
        }
        return {
            versionName: r.version_name,
            versionCode: r.version_code,
            channel: r.channel,
            channelLabel: r.channel === 'private_beta' ? '私有内测 (private_beta)' : r.channel === 'testing' ? '旧公开测试 (待迁移)' : '正式稳定 (stable)',
            devices: count,
            activeRecent: Number(r.active_recent || 0),
            sharePercent: active30Total > 0 ? Number(((count / active30Total) * 100).toFixed(1)) : null,
        };
    });

    const latestStableSharePercent = active30Total > 0 && latestStableCode > 0
        ? Number(((latestStableDevices / active30Total) * 100).toFixed(1))
        : null;
    const testingSharePercent = active30Total > 0
        ? Number((((privateBetaDevices + legacyTestingDevices) / active30Total) * 100).toFixed(1))
        : null;

    // 软件内更新漏斗聚合
    let dlStarted = 0;
    let dlSucceeded = 0;
    let dlFailed = 0;
    let verifyFailed = 0;
    let installConfirmed = 0;
    const mirrorUsageMap = new Map();

    for (const r of updateRollupRows.results) {
        if (r.mirror_id === 'boot_confirmed') {
            installConfirmed += Number(r.install_confirmed || 0);
            continue;
        }
        const st = Number(r.started || 0);
        const ok = Number(r.succeeded || 0);
        const fail = Number(r.failed || 0);
        const vf = Number(r.verify_failed || 0);
        dlStarted += st;
        dlSucceeded += ok;
        dlFailed += fail;
        verifyFailed += vf;
        const m = mirrorUsageMap.get(r.mirror_id) || { mirrorId: r.mirror_id, started: 0, succeeded: 0, failed: 0 };
        m.started += st;
        m.succeeded += ok;
        m.failed += fail;
        mirrorUsageMap.set(r.mirror_id, m);
    }
    const totalTerminalDl = dlSucceeded + dlFailed;

    // 版本健康交叉矩阵（按版本并列展示活跃设备与反馈数，绝不混算虚假故障率）
    const allKnownVersions = new Set([
        ...byVersion.map(v => v.versionName),
        ...feedbackByVerRows.results.map(f => f.version).filter(Boolean),
        ...downloads.versions.map(v => v.versionName),
    ]);
    const activeByVerName = new Map();
    for (const v of byVersion) {
        activeByVerName.set(v.versionName, (activeByVerName.get(v.versionName) || 0) + v.devices);
    }
    const fbByVerName = new Map(feedbackByVerRows.results.map(f => [f.version, f]));
    const issueResolvedByVer = new Map();
    for (const r of issueByVerRows.results) {
        if (!r.fixed_version) continue;
        const cur = issueResolvedByVer.get(r.fixed_version) || { resolved: 0, open: 0 };
        if (r.workflow_stage === 'published' || r.workflow_stage === 'verified_resolved') {
            cur.resolved += Number(r.cnt || 0);
        } else {
            cur.open += Number(r.cnt || 0);
        }
        issueResolvedByVer.set(r.fixed_version, cur);
    }

    const versionHealthMatrix = [...allKnownVersions]
        .filter(Boolean)
        .slice(0, 25)
        .map(ver => {
            const fb = fbByVerName.get(ver);
            const iss = issueResolvedByVer.get(ver);
            return {
                versionName: ver,
                observedActiveDevices: activeByVerName.has(ver) ? activeByVerName.get(ver) : null,
                totalFeedback: Number(fb?.total_fb || 0),
                crashFeedback: Number(fb?.crash_fb || 0),
                playbackFeedback: Number(fb?.playback_fb || 0),
                resolvedItems: Number(fb?.resolved_fb || 0) + Number(iss?.resolved || 0),
                openItems: Number(fb?.open_fb || 0),
            };
        });

    const dailyTrend = new Map(dailyRollups.results.map(r => [r.day, { day: r.day, dau: r.dau, newDevices: r.new_devices }]));
    for (const [day, row] of [[yesterday, yesterdayRow], [today, todayRow]]) {
        if (day >= sinceDay && day <= untilDay) {
            dailyTrend.set(day, { day, dau: Number(row?.dau || 0), newDevices: Number(row?.new_devs || 0) });
        }
    }

    const payload = {
        range: { mode: range, sinceDay, untilDay },
        coverageMeta: {
            telemetryEnabled: cfg.enabled,
            baseIntervalSec: cfg.baseIntervalSec,
            effectiveIntervalSec: cfg.effectiveIntervalSec,
            activeWindowMinutes: cfg.activeWindowMinutes,
            throttleMode: cfg.throttleMode,
            startedDay: cfg.startedDay || null,
            dailyWritesUsed: cfg.usedWrites,
            dailyWriteBudget: cfg.dailyBudget,
            scopeNote: '自 v1.5.83 起新安装及未手动关闭的用户默认开启匿名使用统计（设置页可随时一键关闭，已关闭用户升级绝不重新开启）；旧版本与主动关闭统计的设备不纳入活跃统计，累计观测设备不等于历史总安装人数。',
        },
        kpis: {
            activeRecentDevices: activeNow,
            dauToday: Number(todayRow?.dau || 0),
            dauYesterday: Number(yesterdayRow?.dau || 0),
            active7d: distributions.active7d,
            active30d: distributions.active30d,
            totalObservedDevices: distributions.totalDevices,
            newToday: Number(todayRow?.new_devs || 0),
            newYesterday: Number(yesterdayRow?.new_devs || 0),
            latestStableVersionName: latestStableName,
            latestStableSharePercent,
            testingSharePercent,
            privateBetaDevices,
            legacyTestingDevices,
            stableDevices: Math.max(0, active30Total - privateBetaDevices - legacyTestingDevices),
        },
        retention: {
            day1: ret1d,
            day7: ret7d,
        },
        trends: {
            dailyActiveAndNew: [...dailyTrend.values()].sort((a, b) => a.day.localeCompare(b.day)),
            monthlyActive: monthlyRollups.results.map(r => ({
                month: r.month,
                mau: r.mau,
                newDevices: r.new_devices,
            })),
        },
        distributions: {
            byVersion,
            byAndroidVersion: distributions.android,
            byDeviceModel: distributions.models,
        },
        updateFunnel: {
            downloadStarted: dlStarted,
            downloadSucceeded: dlSucceeded,
            downloadFailed: dlFailed,
            verifyFailed,
            installConfirmed,
            downloadSuccessRatePercent: totalTerminalDl > 0 ? Number(((dlSucceeded / totalTerminalDl) * 100).toFixed(1)) : null,
            downloadFailureRatePercent: totalTerminalDl > 0 ? Number(((dlFailed / totalTerminalDl) * 100).toFixed(1)) : null,
            newVersionCoveragePercent: latestStableSharePercent,
            byMirror: [...mirrorUsageMap.values()],
            installConfirmNote: '覆盖安装成功仅在新版 App 实际冷启动上报版本推进心跳后确认计入，不以拉起系统安装器为准。',
        },
        downloads,
        versionHealthMatrix,
        generatedAt: now,
        distributionsObservedAt: snapshot.observedAt,
    };

    if (summaries.size >= 16) summaries.delete(summaries.keys().next().value);
    if (snapshot.status !== 'stale') summaries.set(cacheKey, { expiresAt: now + 60_000, payload });
    return json(payload, 200, { 'X-Tingyu-Telemetry-Cache': snapshot.status });
}

/**
 * PATCH /api/admin/telemetry/config
 * 管理员更新统计总开关、心跳间隔与每日免费额度写入预算。
 */
export async function updateAdminTelemetryConfig(req, env, role) {
    if (role !== 'admin') return json({ error: 'admin_required' }, 403);
    const body = await limitedJson(req, 1024);
    const statements = [];
    if (typeof body.telemetryEnabled === 'boolean') {
        statements.push(
            env.DB.prepare("INSERT OR REPLACE INTO settings(key, value) VALUES('telemetry_enabled', ?)").bind(String(body.telemetryEnabled)),
        );
    }
    if (body.intervalSec !== undefined) {
        const sec = Math.max(300, Math.min(7200, Number(body.intervalSec) || 600));
        statements.push(
            env.DB.prepare("INSERT OR REPLACE INTO settings(key, value) VALUES('telemetry_interval_sec', ?)").bind(String(sec)),
        );
    }
    if (body.dailyWriteBudget !== undefined) {
        const b = Math.max(1000, Math.min(90000, Number(body.dailyWriteBudget) || 40000));
        statements.push(
            env.DB.prepare("INSERT OR REPLACE INTO settings(key, value) VALUES('telemetry_daily_write_budget', ?)").bind(String(b)),
        );
    }
    if (!statements.length) return json({ error: 'no_valid_fields' }, 400);
    await env.DB.batch(statements);
    clearEnvTelemetryCaches(env);
    return json({ ok: true, config: await getTelemetrySettings(env) });
}

async function saveListeningEntries(env, cfg, deviceHash, entries, now, precedingWrites = 0) {
    const statements = [];
    let earliestDay = '';
    let earliestPlaysDay = '';
    for (const entry of entries) {
        appendListeningUpsertStatements(env, statements, deviceHash, entry, now);
        if (!earliestDay || entry.day < earliestDay) earliestDay = entry.day;
        if (entry.validPlays > 0 && (!earliestPlaysDay || entry.day < earliestPlaysDay)) {
            earliestPlaysDay = entry.day;
        }
    }
    if (earliestDay && (!cfg.listeningStartedDay || earliestDay < cfg.listeningStartedDay)) {
        statements.push(
            env.DB.prepare("INSERT OR IGNORE INTO settings(key, value) VALUES('listening_started_day', ?)").bind(earliestDay),
            env.DB.prepare("UPDATE settings SET value=? WHERE key='listening_started_day' AND (value='' OR value > ?)").bind(earliestDay, earliestDay),
        );
    }
    if (earliestPlaysDay && (!cfg.listeningPlaysStartedDay || earliestPlaysDay < cfg.listeningPlaysStartedDay)) {
        statements.push(
            env.DB.prepare("INSERT OR IGNORE INTO settings(key, value) VALUES('listening_plays_started_day', ?)").bind(earliestPlaysDay),
            env.DB.prepare("UPDATE settings SET value=? WHERE key='listening_plays_started_day' AND (value='' OR value > ?)").bind(earliestPlaysDay, earliestPlaysDay),
        );
    }

    const results = await env.DB.batch(statements);
    const upsertChanges = results.slice(0, entries.length).reduce((s, r) => s + Number(r?.meta?.changes || 0), 0);
    const settingsChanges = results.slice(entries.length).reduce((sum, result) => sum + Number(result.meta.changes || 0), 0);
    if (settingsChanges) telemetryConfigCache.delete(env.DB);
    await recordTelemetryWrites(env, cfg.writeKey, upsertChanges + settingsChanges + precedingWrites);
    if (upsertChanges > 0) {
        listeningSummaryCache.delete(env.DB);
        let invalidatedSnapshot = false;
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            if (entry.day < cfg.today && Number(results[i]?.meta?.changes || 0) > 0) {
                await refreshListeningRollupDay(env, entry.day);
                invalidatedSnapshot = true;
            }
        }
        if (invalidatedSnapshot) invalidateSnapshotMemory(env, LISTENING_SNAPSHOT_KEY);
    }
}

/**
 * POST /api/public/telemetry/listening
 * 匿名设备每日累计有效听歌时长与有效播放次数（>=30秒算1次）上报。
 * 支持单日 `{ installId, day, effectiveSeconds, validPlays?, schemaVersion }` 及离线补传批量 `{ installId, schemaVersion, items: [...] }`，
 * 服务端严格采用按 (device_hash, day) 取 MAX 幂等合并，杜绝重复/重试/回放导致的膨胀。
 */
export async function submitTelemetryListening(req, env) {
    let body;
    try {
        body = await limitedJson(req, 4096);
    } catch (err) {
        const code = ['json_only_archives_rejected', 'empty_body', 'body_too_large'].includes(err?.message) ? err.message : 'invalid_json';
        return json({ error: code }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return json({ error: 'invalid_payload' }, 400);
    }
    for (const k of Object.keys(body)) {
        if (!ALLOWED_LISTENING_KEYS.has(k)) {
            return json({ error: 'invalid_fields' }, 400);
        }
    }
    const installId = typeof body.installId === 'string' ? body.installId.trim() : '';
    if (!UUID_V4_RE.test(installId)) return json({ error: 'invalid_install_id' }, 400);

    const cfg = await getTelemetrySettings(env);
    const defaultSchema = Number(body.schemaVersion ?? 2);
    if (!Number.isInteger(defaultSchema) || defaultSchema < 1 || defaultSchema > 10) {
        return json({ error: 'invalid_schema_version' }, 400);
    }

    const rawItems = Array.isArray(body.items) ? body.items : [{
        day: body.day,
        effectiveSeconds: body.effectiveSeconds,
        validPlays: body.validPlays,
        schemaVersion: body.schemaVersion ?? 1,
    }];
    if (!rawItems.length || rawItems.length > 14) {
        return json({ error: 'invalid_items_count' }, 400);
    }

    const entries = [];
    const seenDays = new Map();
    for (const raw of rawItems) {
        const parsed = parseListeningEntry({ schemaVersion: defaultSchema, ...raw }, cfg);
        if (parsed.error) return json({ error: parsed.error }, 400);
        const prev = seenDays.get(parsed.day);
        if (prev) {
            prev.effectiveSeconds = Math.max(prev.effectiveSeconds, parsed.effectiveSeconds);
            prev.validPlays = Math.max(prev.validPlays, parsed.validPlays);
            prev.schemaVersion = Math.max(prev.schemaVersion, parsed.schemaVersion);
        } else {
            seenDays.set(parsed.day, parsed);
            entries.push(parsed);
        }
    }

    if (!cfg.enabled || cfg.throttleMode === 'paused_quota_guard') {
        return json({ ok: true, accepted: false, throttleMode: cfg.throttleMode });
    }

    const now = Date.now();
    const ip = await ipKey(req, env);
    const rlBucket = Math.floor(now / 600_000);
    const hits = memRateCount(`tellis:${ip}:${rlBucket}`, 600_000);
    if (hits > 60) {
        return json({ error: 'rate_limit' }, 429);
    }
    if (hits >= 8 && !(await rate(env, `tellis:${ip}:${rlBucket}`, 60, 1200_000))) {
        return json({ error: 'rate_limit' }, 429);
    }

    const deviceHash = await deriveDeviceHash(env, installId);
    await saveListeningEntries(env, cfg, deviceHash, entries, now);

    const primary = entries[entries.length - 1];
    return json({
        ok: true,
        accepted: true,
        day: primary.day,
        effectiveSeconds: primary.effectiveSeconds,
        validPlays: primary.validPlays,
        count: entries.length,
    });
}

const DURATION_BUCKET_DEFS = [
    ['0_5m', '0 - 5 分钟', 0, 300],
    ['5_15m', '5 - 15 分钟', 300, 900],
    ['15_30m', '15 - 30 分钟', 900, 1800],
    ['30_60m', '30 - 60 分钟', 1800, 3600],
    ['60_120m', '60 - 120 分钟', 3600, 7200],
    ['120m_plus', '120 分钟以上', 7200, Number.MAX_SAFE_INTEGER],
];

async function loadListeningPeriodSnapshot(env, sinceDay, untilDay) {
    const [cumulativeDistinctRow, bucketRows, rangeRow] = await Promise.all([
        env.DB.prepare(
            'SELECT COUNT(DISTINCT device_hash) AS devs, MIN(day) AS min_day, MAX(day) AS max_day FROM telemetry_listening_devices',
        ).first(),
        env.DB.prepare(
            `SELECT SUM(CASE WHEN total_sec < 300 THEN 1 ELSE 0 END) AS b0_5,
                    SUM(CASE WHEN total_sec >= 300 AND total_sec < 900 THEN 1 ELSE 0 END) AS b5_15,
                    SUM(CASE WHEN total_sec >= 900 AND total_sec < 1800 THEN 1 ELSE 0 END) AS b15_30,
                    SUM(CASE WHEN total_sec >= 1800 AND total_sec < 3600 THEN 1 ELSE 0 END) AS b30_60,
                    SUM(CASE WHEN total_sec >= 3600 AND total_sec < 7200 THEN 1 ELSE 0 END) AS b60_120,
                    SUM(CASE WHEN total_sec >= 7200 THEN 1 ELSE 0 END) AS b120p
             FROM (
                SELECT device_hash, SUM(effective_seconds) AS total_sec
                FROM telemetry_listening_devices
                WHERE day >= ? AND day <= ?
                GROUP BY device_hash
             )`,
        ).bind(sinceDay, untilDay).first(),
        env.DB.prepare(
            'SELECT MIN(day) AS min_day, MAX(day) AS max_day FROM telemetry_daily_rollups WHERE listening_seconds > 0 OR listening_devices > 0 OR valid_plays > 0',
        ).first(),
    ]);

    const rawCounts = [
        Number(bucketRows?.b0_5 || 0),
        Number(bucketRows?.b5_15 || 0),
        Number(bucketRows?.b15_30 || 0),
        Number(bucketRows?.b30_60 || 0),
        Number(bucketRows?.b60_120 || 0),
        Number(bucketRows?.b120p || 0),
    ];
    const totalDevices = rawCounts.reduce((s, n) => s + n, 0);
    const buckets = DURATION_BUCKET_DEFS.map(([key, label], idx) => ({
        key,
        label,
        devices: rawCounts[idx],
        sharePercent: totalDevices > 0 ? Number(((rawCounts[idx] / totalDevices) * 100).toFixed(1)) : 0,
    }));

    const minCandidates = [rangeRow?.min_day, cumulativeDistinctRow?.min_day].filter(Boolean).sort();
    const maxCandidates = [rangeRow?.max_day, cumulativeDistinctRow?.max_day].filter(Boolean).sort();

    return {
        periodParticipatingDevices: totalDevices,
        cumulativeParticipatingDevices: Number(cumulativeDistinctRow?.devs || 0),
        actualDataSinceDay: minCandidates[0] || null,
        actualDataUntilDay: maxCandidates.length ? maxCandidates[maxCandidates.length - 1] : null,
        durationDistribution: buckets,
    };
}

/**
 * GET /api/admin/telemetry/listening?range=today|7d|30d|month|custom&since=YYYY-MM-DD&until=YYYY-MM-DD
 * 开发者管理后台匿名听歌时长与有效播放次数聚合统计接口（兼容无历史数据区间，绝不伪造 0）。
 */
export async function getAdminTelemetryListening(url, env) {
    const now = Date.now();
    const today = toCnDay(now);
    const monthStart = `${today.slice(0, 7)}-01`;
    const rawRange = url.searchParams.get('range') || '7d';
    const forceFresh = url.searchParams.get('fresh') === '1';

    let mode = ['today', '7d', '30d', 'month', 'custom'].includes(rawRange) ? rawRange : '7d';
    let sinceDay = shiftCnDay(today, -6);
    let untilDay = today;
    if (mode === 'today') {
        sinceDay = today;
    } else if (mode === '30d') {
        sinceDay = shiftCnDay(today, -29);
    } else if (mode === 'month') {
        sinceDay = monthStart;
    } else if (mode === 'custom') {
        const s = cleanShortText(url.searchParams.get('since') || '', 10);
        const u = cleanShortText(url.searchParams.get('until') || '', 10);
        if (DAY_RE.test(s)) sinceDay = s;
        if (DAY_RE.test(u)) untilDay = u <= today ? u : today;
        if (sinceDay > untilDay) sinceDay = untilDay;
        if (shiftCnDay(untilDay, -89) > sinceDay) sinceDay = shiftCnDay(untilDay, -89);
    }

    const cacheKey = JSON.stringify([today, mode, sinceDay, untilDay]);
    const cacheMap = listeningSummaryCache.get(env.DB) || new Map();
    listeningSummaryCache.set(env.DB, cacheMap);
    const memCached = cacheMap.get(cacheKey);
    if (!forceFresh && memCached?.expiresAt > now) {
        return json(memCached.payload, 200, { 'X-Tingyu-Telemetry-Cache': 'hit' });
    }

    const settingRows = (await env.DB.prepare(
        "SELECT key, value FROM settings WHERE key IN ('listening_started_day','listening_plays_started_day','listening_min_version_code','listening_min_version_name','telemetry_enabled')",
    ).all()).results;
    const sMap = Object.fromEntries(settingRows.map(r => [r.key, r.value]));
    const configuredStartedDay = sMap.listening_started_day || '';
    const configuredPlaysStartedDay = sMap.listening_plays_started_day || '';
    const minSupportedVersionCode = Number(sMap.listening_min_version_code || 361);
    const minSupportedVersionName = sMap.listening_min_version_name || '1.5.145';

    // 实时获取今日汇总，历史日期全部优先走日度聚合表 + R2 10 分钟共享快照
    const [todayRow, pastRollups, cumulativePastRow, monthPastRow, snapshot] = await Promise.all([
        env.DB.prepare(
            'SELECT COALESCE(SUM(effective_seconds), 0) AS total_seconds, COUNT(*) AS listening_devices, COALESCE(SUM(valid_plays), 0) AS valid_plays FROM telemetry_listening_devices WHERE day = ?',
        ).bind(today).first(),
        env.DB.prepare(
            'SELECT day, listening_seconds, listening_devices, valid_plays FROM telemetry_daily_rollups WHERE day >= ? AND day <= ? AND day < ? ORDER BY day ASC',
        ).bind(sinceDay, untilDay, today).all(),
        env.DB.prepare(
            'SELECT COALESCE(SUM(listening_seconds), 0) AS total_seconds, COALESCE(SUM(valid_plays), 0) AS valid_plays, MIN(CASE WHEN listening_seconds > 0 OR listening_devices > 0 THEN day ELSE NULL END) AS first_day, MIN(CASE WHEN valid_plays > 0 THEN day ELSE NULL END) AS first_plays_day FROM telemetry_daily_rollups WHERE day < ?',
        ).bind(today).first(),
        env.DB.prepare(
            'SELECT COALESCE(SUM(listening_seconds), 0) AS total_seconds, COALESCE(SUM(valid_plays), 0) AS valid_plays FROM telemetry_daily_rollups WHERE day >= ? AND day < ?',
        ).bind(monthStart, today).first(),
        readTelemetrySnapshot(
            env,
            cacheKey,
            forceFresh ? now + 600_000 : now,
            () => loadListeningPeriodSnapshot(env, sinceDay, untilDay),
            LISTENING_SNAPSHOT_KEY,
        ),
    ]);

    const todayTotalSeconds = Number(todayRow?.total_seconds || 0);
    const todayListeningDevices = Number(todayRow?.listening_devices || 0);
    const todayValidPlays = Number(todayRow?.valid_plays || 0);
    const todayAvgSeconds = todayListeningDevices > 0 ? Math.round(todayTotalSeconds / todayListeningDevices) : 0;

    // 同步合并当今天数据到快照派生字段（当有新上报时确保覆盖开始日期与最新范围准确）
    const snap = snapshot.payload || {};
    const startedCandidates = [configuredStartedDay, cumulativePastRow?.first_day, snap.actualDataSinceDay, todayListeningDevices > 0 ? today : ''].filter(Boolean).sort();
    const startedDay = startedCandidates[0] || null;
    const playsCandidates = [configuredPlaysStartedDay, cumulativePastRow?.first_plays_day, todayValidPlays > 0 ? today : ''].filter(Boolean).sort();
    const playsStartedDay = playsCandidates[0] || null;
    const actualDataSinceDay = startedDay || snap.actualDataSinceDay || null;
    const untilCandidates = [snap.actualDataUntilDay, todayListeningDevices > 0 ? today : ''].filter(Boolean).sort();
    const actualDataUntilDay = untilCandidates.length ? untilCandidates[untilCandidates.length - 1] : null;

    const byDay = new Map();
    for (const r of pastRollups.results || []) {
        const sec = Number(r.listening_seconds || 0);
        const devs = Number(r.listening_devices || 0);
        const plays = Number(r.valid_plays || 0);
        if (sec > 0 || devs > 0 || plays > 0) {
            byDay.set(r.day, {
                day: r.day,
                totalSeconds: sec,
                listeningDevices: devs,
                avgSeconds: devs > 0 ? Math.round(sec / devs) : 0,
                validPlays: plays,
            });
        }
    }
    if (today >= sinceDay && today <= untilDay && (todayTotalSeconds > 0 || todayListeningDevices > 0 || todayValidPlays > 0)) {
        byDay.set(today, {
            day: today,
            totalSeconds: todayTotalSeconds,
            listeningDevices: todayListeningDevices,
            avgSeconds: todayAvgSeconds,
            validPlays: todayValidPlays,
        });
    }

    const trend = [];
    let periodTotalSeconds = 0;
    let periodValidPlays = 0;
    let periodDeviceDays = 0;
    let cursorDay = sinceDay;
    let guard = 0;
    while (cursorDay <= untilDay && guard < 95) {
        const row = byDay.get(cursorDay);
        const hasDurationData = Boolean((startedDay && cursorDay >= startedDay) || row);
        const hasPlaysData = Boolean((playsStartedDay && cursorDay >= playsStartedDay) || (row && row.validPlays > 0));
        const sec = hasDurationData ? Number(row?.totalSeconds || 0) : null;
        const devs = hasDurationData ? Number(row?.listeningDevices || 0) : null;
        const avg = hasDurationData ? (devs > 0 ? Math.round(sec / devs) : 0) : null;
        const plays = hasPlaysData ? Number(row?.validPlays || 0) : null;
        if (hasDurationData) {
            periodTotalSeconds += Number(sec || 0);
            periodDeviceDays += Number(devs || 0);
        }
        if (hasPlaysData) {
            periodValidPlays += Number(plays || 0);
        }
        trend.push({
            day: cursorDay,
            hasData: hasDurationData,
            hasPlaysData,
            totalSeconds: sec,
            listeningDevices: devs,
            avgSeconds: avg,
            validPlays: plays,
        });
        cursorDay = shiftCnDay(cursorDay, 1);
        guard++;
    }

    const periodParticipatingDevices = mode === 'today'
        ? todayListeningDevices
        : Math.max(Number(snap.periodParticipatingDevices || 0), today >= sinceDay && today <= untilDay ? todayListeningDevices : 0);
    const periodAvgSeconds = periodParticipatingDevices > 0
        ? Math.round(periodTotalSeconds / periodParticipatingDevices)
        : 0;

    const monthTotalSeconds = Number(monthPastRow?.total_seconds || 0) + todayTotalSeconds;
    const monthValidPlays = Number(monthPastRow?.valid_plays || 0) + todayValidPlays;
    const cumulativeTotalSeconds = Number(cumulativePastRow?.total_seconds || 0) + todayTotalSeconds;
    const cumulativeValidPlays = Number(cumulativePastRow?.valid_plays || 0) + todayValidPlays;
    const cumulativeParticipatingDevices = Math.max(Number(snap.cumulativeParticipatingDevices || 0), todayListeningDevices);

    const payload = {
        range: { mode, sinceDay, untilDay },
        coverageMeta: {
            telemetryEnabled: sMap.telemetry_enabled !== 'false',
            startedDay,
            playsStartedDay,
            minSupportedVersionCode,
            minSupportedVersionName,
            activeParticipatingDevices: periodParticipatingDevices,
            cumulativeParticipatingDevices,
            actualDataSinceDay,
            actualDataUntilDay,
            perCapitaFormulaNote: '人均听歌时长 = 统计周期内累计有效听歌时长 ÷ 实际参与匿名听歌统计去重设备数（仅统计开启「匿名使用统计」且产生有效听歌行为的设备；历史未接入前日期显示「暂无数据」，绝不补造为 0）。',
        },
        kpis: {
            todayTotalSeconds,
            todayListeningDevices,
            todayAvgSeconds,
            todayValidPlays: (playsStartedDay && today >= playsStartedDay) || todayValidPlays > 0 ? todayValidPlays : null,
            monthTotalSeconds,
            monthValidPlays,
            monthListeningDevices: periodParticipatingDevices,
            periodTotalSeconds,
            periodParticipatingDevices,
            periodDeviceDays,
            periodAvgSeconds,
            periodValidPlays: playsStartedDay || periodValidPlays > 0 ? periodValidPlays : null,
            cumulativeTotalSeconds,
            cumulativeValidPlays: playsStartedDay || cumulativeValidPlays > 0 ? cumulativeValidPlays : null,
            cumulativeParticipatingDevices,
        },
        trend,
        durationDistribution: snap.durationDistribution || DURATION_BUCKET_DEFS.map(([key, label]) => ({ key, label, devices: 0, sharePercent: 0 })),
        generatedAt: now,
    };

    if (cacheMap.size >= 16) cacheMap.delete(cacheMap.keys().next().value);
    if (snapshot.status !== 'stale') cacheMap.set(cacheKey, { expiresAt: now + 60_000, payload });
    return json(payload, 200, { 'X-Tingyu-Telemetry-Cache': snapshot.status });
}
