import { appDatabase } from './appDatabase';
import type { ListeningSessionRecord } from '../types/listeningStatistics';
import { getTingyuPlayback } from '../platform/tingyuPlayback';

// src/services/listeningStatistics.ts
export const LISTENING_STATISTICS_CHANGED = 'tingyu-listening-statistics-changed';
export const LISTENING_STATISTICS_CLEARED = 'tingyu-listening-statistics-cleared';
export const LISTENING_STATISTICS_SYNC = 'tingyu-listening-statistics-sync';
let writes: Promise<unknown> = Promise.resolve();
let revision = 0;
let clearGeneration = 0;
const notify = () => {
    revision++;
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(LISTENING_STATISTICS_CHANGED));
};
export const listeningStatisticsRevision = () => revision;

export function isEffectiveListeningSeconds(seconds: number, durationMs?: number, completed?: boolean): boolean {
    if (!Number.isFinite(seconds) || seconds <= 0) return false;
    if (completed) return seconds >= 1;
    if (typeof durationMs === 'number' && Number.isFinite(durationMs) && durationMs > 0 && durationMs < 30_000) {
        const threshold = Math.max(1, Math.floor((durationMs / 1000) * 0.8));
        return seconds >= threshold;
    }
    return seconds >= 30;
}

/** A primary-key upsert settles one session once even if a lifecycle callback is repeated. */
export function storeListeningSession(record: ListeningSessionRecord): Promise<void> {
    if (
        !isEffectiveListeningSeconds(record.seconds, record.song?.durationMs, record.completed)
        || record.endedAt < record.startedAt
    ) {
        return Promise.resolve();
    }
    const generation = clearGeneration;
    const write = writes.catch(() => {}).then(async () => {
        if (generation !== clearGeneration) return;
        await appDatabase.listening_sessions.put(record);
        notify();
    });
    writes = write.catch(() => {});
    return write.catch(() => {}); // Statistics storage failures must not interrupt playback.
}

export async function clearListeningStatistics(): Promise<void> {
    clearGeneration++;
    const write = writes.catch(() => {}).then(async () => {
        try {
            const native = getTingyuPlayback<{ clearListeningSessions?: () => Promise<void> }>();
            await native?.clearListeningSessions?.();
        } catch { /* Native plugin may be absent on desktop/web. */ }
        await appDatabase.listening_sessions.clear();
        if (typeof window !== 'undefined') window.dispatchEvent(new Event(LISTENING_STATISTICS_CLEARED));
        notify();
    });
    writes = write.catch(() => {});
    await write;
}

export async function readListeningSessions(from: number, to: number, limit = 50_001,
    accepts?: (record: ListeningSessionRecord) => boolean): Promise<ListeningSessionRecord[]> {
    await writes;
    const lookbackFrom = from > 0 ? Math.max(0, from - 86_400_000) : 0;
    const query = appDatabase.listening_sessions.where('startedAt').between(lookbackFrom, to, true, false).reverse();
    // Apply overlap and account scope before the cap so cross-midnight sessions are preserved.
    return query.filter(record => record.endedAt > from && record.startedAt < to && (!accepts || accepts(record))).limit(limit).toArray();
}

export interface ListeningSummary {
    plays: number; seconds: number; songs: number; artists: number; albums: number;
    firstRecordedAt: number | null;
    providers: Array<{ id: string; seconds: number; plays: number }>;
    daily: Array<{ day: string; seconds: number; plays: number }>;
    hourly: number[];
    topSongs: Array<{ song: ListeningSessionRecord['song']; seconds: number; plays: number }>;
    topArtists: ListeningEntitySummary[];
    topAlbums: ListeningEntitySummary[];
}

export interface ListeningEntitySummary {
    key: string; name: string; seconds: number; plays: number;
    song: ListeningSessionRecord['song'];
    entity: ListeningSessionRecord['song']['artists'][number];
}

/** Each session is clipped to [bounds.from, bounds.to) when bounds are provided, allocating duration across hours & days. */
export function summarizeListening(
    records: readonly ListeningSessionRecord[],
    bounds?: { from: number; to: number } | null,
): ListeningSummary {
    const songs = new Map<string, { song: ListeningSessionRecord['song']; seconds: number; plays: number }>();
    const providers = new Map<string, { id: string; seconds: number; plays: number }>();
    const daily = new Map<string, { day: string; seconds: number; plays: number }>();
    const artists = new Map<string, ListeningEntitySummary>();
    const albums = new Map<string, ListeningEntitySummary>();
    const hourly = Array<number>(24).fill(0), seen = new Set<string>();
    let seconds = 0, firstRecordedAt: number | null = null;
    for (const record of records) {
        if (seen.has(record.id)) continue;
        if (bounds && (record.endedAt <= bounds.from || record.startedAt >= bounds.to)) continue;
        seen.add(record.id);

        const totalMs = Math.max(1000, record.endedAt - record.startedAt);
        const clipStart = bounds ? Math.max(record.startedAt, bounds.from) : record.startedAt;
        const clipEnd = bounds ? Math.min(record.endedAt, bounds.to) : record.endedAt;
        let clippedSeconds = 0;

        if (record.endedAt <= record.startedAt + 1000) {
            clippedSeconds = record.seconds;
            const startDate = new Date(record.startedAt);
            const startDay = startDate.toLocaleDateString('sv-SE');
            hourly[startDate.getHours()] += clippedSeconds;
            const dateEntry = daily.get(startDay) ?? { day: startDay, seconds: 0, plays: 0 };
            dateEntry.seconds += clippedSeconds;
            dateEntry.plays++;
            daily.set(startDay, dateEntry);
        } else {
            let cursor = clipStart;
            const touchedDays = new Set<string>();
            while (cursor < clipEnd) {
                const curDate = new Date(cursor);
                const nextHour = new Date(curDate);
                nextHour.setMinutes(0, 0, 0);
                nextHour.setHours(curDate.getHours() + 1);
                const sliceEnd = Math.min(clipEnd, nextHour.getTime());
                const sliceSec = record.seconds * ((sliceEnd - cursor) / totalMs);
                clippedSeconds += sliceSec;
                hourly[curDate.getHours()] += sliceSec;
                const day = curDate.toLocaleDateString('sv-SE');
                const dateEntry = daily.get(day) ?? { day, seconds: 0, plays: 0 };
                dateEntry.seconds += sliceSec;
                if (!touchedDays.has(day)) { dateEntry.plays++; touchedDays.add(day); }
                daily.set(day, dateEntry);
                cursor = sliceEnd;
            }
        }

        if (clippedSeconds <= 0) continue;
        seconds += clippedSeconds;
        firstRecordedAt = Math.min(firstRecordedAt ?? clipStart, clipStart);

        const song = songs.get(record.songKey) ?? { song: record.song, seconds: 0, plays: 0 };
        song.seconds += clippedSeconds; song.plays++; songs.set(record.songKey, song);
        const provider = providers.get(record.providerId) ?? { id: record.providerId, seconds: 0, plays: 0 };
        provider.seconds += clippedSeconds; provider.plays++; providers.set(record.providerId, provider);
        for (const artist of record.song.artists) {
            const key = JSON.stringify([record.providerId, artist.entityId || artist.catalogRef?.id || artist.id, artist.name]);
            const entry = artists.get(key) ?? { key, name: artist.name, song: record.song, entity: artist, seconds: 0, plays: 0 };
            entry.seconds += clippedSeconds; entry.plays++; artists.set(key, entry);
        }
        if (record.song.album?.name) {
            const album = record.song.album;
            const key = JSON.stringify([record.providerId, album.entityId || album.catalogRef?.id || album.id, album.name]);
            const entry = albums.get(key) ?? { key, name: album.name, song: record.song, entity: album, seconds: 0, plays: 0 };
            entry.seconds += clippedSeconds; entry.plays++; albums.set(key, entry);
        }
    }
    const byTime = <T extends { seconds: number }>(items: T[]) => items.sort((a,b) => b.seconds - a.seconds);
    return { plays: seen.size, seconds, songs: songs.size, artists: artists.size, albums: albums.size,
        firstRecordedAt, providers: byTime([...providers.values()]), daily: [...daily.values()].sort((a,b) => a.day.localeCompare(b.day)),
        hourly, topSongs: byTime([...songs.values()]), topArtists: byTime([...artists.values()]), topAlbums: byTime([...albums.values()]) };
}

/** Merge continuous listening intervals allowing small buffering/switch gaps (default 3 minutes). */
export function computeLongestContinuousListeningSeconds(
    records: readonly ListeningSessionRecord[],
    bounds?: { from: number; to: number } | null,
    maxGapMs = 180_000,
): number {
    const intervals: Array<{ start: number; end: number }> = [];
    for (const r of records) {
        if (r.seconds <= 0 || r.endedAt < r.startedAt) continue;
        const effectiveSpanMs = Math.max(1000, Math.round(r.seconds * 1000));
        // If a session had a long pause inside, anchor its active span to endedAt so pause time isn't counted as continuous.
        const rawStart = (r.endedAt - r.startedAt) > effectiveSpanMs + maxGapMs
            ? Math.max(r.startedAt, r.endedAt - effectiveSpanMs)
            : r.startedAt;
        const start = bounds ? Math.max(rawStart, bounds.from) : rawStart;
        const end = bounds ? Math.min(r.endedAt, bounds.to) : r.endedAt;
        if (end > start) intervals.push({ start, end });
    }
    if (!intervals.length) return 0;
    intervals.sort((a, b) => a.start - b.start);
    let bestMs = 0;
    let curStart = intervals[0].start;
    let curEnd = intervals[0].end;
    for (let i = 1; i < intervals.length; i++) {
        const next = intervals[i];
        if (next.start - curEnd <= maxGapMs) {
            curEnd = Math.max(curEnd, next.end);
        } else {
            bestMs = Math.max(bestMs, curEnd - curStart);
            curStart = next.start;
            curEnd = next.end;
        }
    }
    bestMs = Math.max(bestMs, curEnd - curStart);
    return Math.round(bestMs / 1000);
}

export interface NewDiscoveryItem {
    song: ListeningSessionRecord['song'];
    songKey: string;
    firstPlayedAt: number;
    seconds: number;
    plays: number;
}

/** Identify songs effectively played for the first time in the target period relative to all prior recorded history. */
export function computeNewDiscoveries(
    periodRecords: readonly ListeningSessionRecord[],
    priorRecords: readonly ListeningSessionRecord[],
    limit = 10,
): NewDiscoveryItem[] {
    const knownBefore = new Set<string>();
    for (const r of priorRecords) knownBefore.add(r.songKey);
    const discovered = new Map<string, NewDiscoveryItem>();
    for (const r of periodRecords) {
        if (knownBefore.has(r.songKey)) continue;
        const prev = discovered.get(r.songKey);
        if (!prev) {
            discovered.set(r.songKey, {
                song: r.song,
                songKey: r.songKey,
                firstPlayedAt: r.startedAt,
                seconds: r.seconds,
                plays: 1,
            });
        } else {
            prev.firstPlayedAt = Math.min(prev.firstPlayedAt, r.startedAt);
            prev.seconds += r.seconds;
            prev.plays += 1;
        }
    }
    return [...discovered.values()]
        .sort((a, b) => b.seconds - a.seconds || a.firstPlayedAt - b.firstPlayedAt)
        .slice(0, limit);
}

export function formatListeningDurationCn(totalSeconds: number): string {
    const sec = Math.max(0, Math.round(totalSeconds));
    if (sec === 0) return '0分钟';
    if (sec < 60) return `${sec}秒`;
    const mins = Math.floor(sec / 60);
    if (mins < 60) return `${mins}分钟`;
    const hours = Math.floor(mins / 60);
    const remMins = mins % 60;
    if (hours >= 10) {
        return `${(sec / 3600).toFixed(1).replace(/\.0$/, '')}小时`;
    }
    return remMins > 0 ? `${hours}小时${remMins}分` : `${hours}小时`;
}

/** Deterministic rule-based Chinese monthly recap copy (no AI, no mood/personality speculation). */
export function buildMonthlyRecapCopy(input: {
    year: number;
    month: number;
    summary: ListeningSummary;
    activeDays: number;
    longestStreakSeconds: number;
    newDiscoveriesCount: number;
}): string[] {
    const { year, month, summary, activeDays, longestStreakSeconds, newDiscoveriesCount } = input;
    if (summary.plays <= 0 || summary.seconds <= 0) {
        return [`${year}年${month}月还没有记录到有效听歌数据，去发现一首喜欢的歌吧。`];
    }
    const lines: string[] = [];
    lines.push(
        `${year}年${month}月，你一共听了 ${formatListeningDurationCn(summary.seconds)}，在 ${activeDays} 天里留下了 ${summary.plays} 次有效聆听，听过 ${summary.songs} 首不同的歌。`,
    );
    const topArtist = summary.topArtists[0];
    if (topArtist) {
        lines.push(`本月听得最多的歌手是「${topArtist.name}」，累计聆听 ${formatListeningDurationCn(topArtist.seconds)}。`);
    }
    const topSong = summary.topSongs[0];
    if (topSong) {
        lines.push(`《${topSong.song.name}》是你这个月的循环焦点，共播放 ${topSong.plays} 次（${formatListeningDurationCn(topSong.seconds)}）。`);
    }
    const tailParts: string[] = [];
    if (longestStreakSeconds >= 60) {
        tailParts.push(`最长一次连续聆听持续了 ${formatListeningDurationCn(longestStreakSeconds)}`);
    }
    if (newDiscoveriesCount > 0) {
        tailParts.push(`新发现了 ${newDiscoveriesCount} 首未曾听过的曲目`);
    }
    if (tailParts.length > 0) {
        lines.push(`${tailParts.join('，')}。`);
    }
    return lines;
}
