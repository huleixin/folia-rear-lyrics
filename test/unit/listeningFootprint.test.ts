import { describe, expect, it } from 'vitest';
import {
    buildMonthlyRecapCopy,
    computeLongestContinuousListeningSeconds,
    computeNewDiscoveries,
    isEffectiveListeningSeconds,
    summarizeListening,
} from '../../src/services/listeningStatistics';
import { dayRange, monthRange } from '../../src/library/core/model/listeningRange';
import type { ListeningSessionRecord } from '../../src/types/listeningStatistics';
import type { SongResult } from '../../src/types';

function makeSong(id: string, name: string, artistName: string, durationMs = 200_000): SongResult {
    return {
        id,
        name,
        artists: [{ id: `art-${artistName}`, name: artistName }],
        album: { id: `alb-${id}`, name: `Album ${id}` },
        durationMs,
    };
}

function makeRecord(
    id: string,
    song: SongResult,
    startedAt: number,
    endedAt: number,
    seconds: number,
    completed = true,
): ListeningSessionRecord {
    return {
        id,
        songKey: `netease:${song.id}`,
        providerId: 'netease',
        accountKey: '1001',
        startedAt,
        endedAt,
        seconds,
        completed,
        song,
    };
}

describe('listeningFootprint aggregation', () => {
    it('supports short tracks (<30s) when played >=80% or completed', () => {
        expect(isEffectiveListeningSeconds(12, 15_000, false)).toBe(true);
        expect(isEffectiveListeningSeconds(10, 15_000, false)).toBe(false);
        expect(isEffectiveListeningSeconds(8, 10_000, true)).toBe(true);
        expect(isEffectiveListeningSeconds(20, 180_000, false)).toBe(false);
    });

    it('clips cross-midnight sessions accurately to day bounds without double counting', () => {
        const song = makeSong('s1', 'Midnight Song', 'Artist A');
        // 2026-11-19 23:55:00 to 2026-11-20 00:05:00 (600s total: 300s on Nov 19, 300s on Nov 20)
        const start = new Date('2026-11-19T23:55:00').getTime();
        const end = new Date('2026-11-20T00:05:00').getTime();
        const rec = makeRecord('r-cross', song, start, end, 600);

        const nov19 = dayRange('2026-11-19', end + 60_000)!;
        const nov20 = dayRange('2026-11-20', end + 60_000)!;

        const sum19 = summarizeListening([rec], nov19);
        const sum20 = summarizeListening([rec], nov20);

        expect(Math.round(sum19.seconds)).toBe(300);
        expect(Math.round(sum20.seconds)).toBe(300);
        expect(Math.round(sum19.hourly[23])).toBe(300);
        expect(Math.round(sum20.hourly[0])).toBe(300);
    });

    it('computes longest continuous listening with bounded gap tolerance', () => {
        const s1 = makeSong('s1', 'Song 1', 'A');
        const s2 = makeSong('s2', 'Song 2', 'A');
        const s3 = makeSong('s3', 'Song 3', 'A');
        const t0 = new Date('2026-11-10T10:00:00').getTime();
        // s1: 0..300s, gap 60s, s2: 360..660s -> merged 660s; then 2h gap, s3: 200s
        const records = [
            makeRecord('1', s1, t0, t0 + 300_000, 300),
            makeRecord('2', s2, t0 + 360_000, t0 + 660_000, 300),
            makeRecord('3', s3, t0 + 7_200_000, t0 + 7_400_000, 200),
        ];
        const bounds = monthRange(2026, 11, t0 + 10_000_000);
        expect(computeLongestContinuousListeningSeconds(records, bounds, 180_000)).toBe(660);
    });

    it('identifies new discoveries against prior history and builds deterministic Chinese recap', () => {
        const oldSong = makeSong('old', 'Old', 'Artist Old');
        const newSong = makeSong('new', 'New', 'Artist New');
        const octTime = new Date('2026-10-15T12:00:00').getTime();
        const novTime = new Date('2026-11-05T20:00:00').getTime();

        const prior = [makeRecord('p1', oldSong, octTime, octTime + 180_000, 180)];
        const period = [
            makeRecord('c1', oldSong, novTime, novTime + 180_000, 180),
            makeRecord('c2', newSong, novTime + 200_000, novTime + 440_000, 240),
        ];

        const discoveries = computeNewDiscoveries(period, prior, 10);
        expect(discoveries.map(d => d.song.id)).toEqual(['new']);

        const bounds = monthRange(2026, 11, novTime + 1_000_000);
        const summary = summarizeListening(period, bounds);
        const recap = buildMonthlyRecapCopy({
            year: 2026,
            month: 11,
            summary,
            activeDays: 1,
            longestStreakSeconds: 440,
            newDiscoveriesCount: discoveries.length,
        });
        expect(recap.length).toBeGreaterThanOrEqual(3);
        expect(recap.join('\n')).toContain('2026年11月');
        expect(recap.join('\n')).toContain('Artist New');
    });
});
