import { DurableObject } from 'cloudflare:workers';

const RETENTION_MS = 3 * 3600_000;

export class TelemetryPresence extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        this.sql = ctx.storage.sql;
        this.sql.exec('CREATE TABLE IF NOT EXISTS presence (device_hash TEXT PRIMARY KEY, seen_at INTEGER NOT NULL, foreground INTEGER NOT NULL, playing INTEGER NOT NULL) WITHOUT ROWID');
    }

    touch(deviceHash, seenAt, foreground, playing, minGapMs) {
        const result = this.sql.exec(
            `INSERT INTO presence(device_hash, seen_at, foreground, playing) VALUES(?,?,?,?)
             ON CONFLICT(device_hash) DO UPDATE SET seen_at=excluded.seen_at, foreground=excluded.foreground, playing=excluded.playing
             WHERE excluded.seen_at > presence.seen_at
               AND (excluded.seen_at - presence.seen_at >= ? OR excluded.foreground <> presence.foreground OR excluded.playing <> presence.playing)
             RETURNING device_hash`,
            deviceHash, seenAt, foreground, playing, minGapMs,
        );
        return result.toArray().length > 0;
    }

    activeSince(cutoff) {
        return this.sql.exec('SELECT device_hash FROM presence WHERE seen_at >= ?', cutoff).toArray().map(row => row.device_hash);
    }

    prune() {
        this.sql.exec('DELETE FROM presence WHERE seen_at < ?', Date.now() - RETENTION_MS);
    }
}
