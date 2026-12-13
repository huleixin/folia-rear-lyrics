/** Private global R2 single-key snapshot cache for expensive admin telemetry aggregates. */
const DEFAULT_KEY = 'internal-cache/telemetry-distributions-v1.json';
const TTL_MS = 10 * 60_000;
const LEASE_MS = 20_000;
const MAX_STALE_MS = 60 * 60_000;
const memory = new WeakMap();

function usable(entry, scope, now, ttl) {
    return entry?.scope === scope && entry.payload && entry.observedAt + ttl > now;
}

function getBucketMap(db) {
    let map = memory.get(db);
    if (!map) {
        map = new Map();
        memory.set(db, map);
    }
    return map;
}

async function readEntry(bucket, key) {
    const object = await bucket.get(key);
    return { etag: object?.etag, value: object ? await object.json() : null };
}

function onlyIf(etag) {
    return etag ? { etagMatches: etag } : { etagDoesNotMatch: '*' };
}

export async function readTelemetrySnapshot(env, scope, now, load, cacheKey = DEFAULT_KEY) {
    const dbMap = getBucketMap(env.DB);
    const cached = dbMap.get(cacheKey);
    if (usable(cached, scope, now, TTL_MS)) return { ...cached, status: 'hit' };

    const bucket = env.LOGS_BUCKET;
    // Keep the database path available during an R2 incident. Each request owns its D1 I/O.
    let entry;
    try {
        entry = await readEntry(bucket, cacheKey);
    } catch {
        entry = null;
    }
    const prior = entry?.value;
    if (usable(prior, scope, now, TTL_MS)) {
        dbMap.set(cacheKey, prior);
        return { ...prior, status: 'hit' };
    }
    const stale = usable(prior, scope, now, MAX_STALE_MS) ? prior
        : usable(cached, scope, now, MAX_STALE_MS) ? cached : null;
    let lease;
    if (entry && !(prior?.leaseUntil > now)) {
        try {
            lease = await bucket.put(cacheKey, JSON.stringify({ ...(stale || {}), leaseUntil: now + LEASE_MS }), {
                onlyIf: onlyIf(entry.etag),
            });
        } catch {
            entry = null;
        }
    }
    if (entry && !lease) {
        if (stale) return { ...stale, status: 'stale' };
        // Cold concurrent callers can pick up the winning result without starting another scan.
        for (const delay of [100, 250]) {
            await new Promise(resolve => setTimeout(resolve, delay));
            const settled = (await readEntry(bucket, cacheKey)).value;
            if (usable(settled, scope, now, TTL_MS)) {
                dbMap.set(cacheKey, settled);
                return { ...settled, status: 'hit' };
            }
        }
        throw Error('telemetry_snapshot_refreshing');
    }
    try {
        const snapshot = { scope, observedAt: now, payload: await load() };
        if (lease) {
            await bucket.put(cacheKey, JSON.stringify(snapshot), { onlyIf: onlyIf(lease.etag) }).catch(() => {});
        }
        dbMap.set(cacheKey, snapshot);
        return { ...snapshot, status: 'miss' };
    } catch (error) {
        if (stale) return { ...stale, status: 'stale' };
        throw error;
    }
}

export function invalidateSnapshotMemory(env, cacheKey) {
    const dbMap = memory.get(env.DB);
    if (!dbMap) return;
    if (cacheKey) dbMap.delete(cacheKey);
    else dbMap.clear();
}
