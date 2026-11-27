import { describe, expect, it, vi } from 'vitest';
import type { SongResult } from '../../../src/types';
import { HomeRecommendationPool } from '../../../src/services/discovery/homeRecommendationPool';

const track = (id: number, providerId = 'netease', title = `Track ${id}`): SongResult => ({
    id, name: title, artists: [{ id, name: `Artist ${id}` }], album: { id: 1, name: 'Recorded album' },
    durationMs: 180_000, sourceRef: { kind: 'online', providerId, mediaId: String(id) },
} as SongResult);
const tracks = (start: number, count: number) => Array.from({ length: count }, (_, index) => track(start + index));
const keepOrder = (songs: SongResult[]) => songs;
const ids = (pool: HomeRecommendationPool) => pool.snapshot().map(song => song.id);

describe('HomeRecommendationPool', () => {
    it('shows the remaining six immediately when twelve candidates are available', async () => {
        const pool = new HomeRecommendationPool();
        pool.update(tracks(1, 12), keepOrder);
        expect(ids(pool)).toEqual([1, 2, 3, 4, 5, 6]);
        const load = vi.fn(async () => []);
        await expect(pool.next(load)).resolves.toBe(true);
        expect(ids(pool)).toEqual([7, 8, 9, 10, 11, 12]);
        await expect(pool.next(load)).resolves.toBe(false);
        expect(ids(pool)).toEqual([7, 8, 9, 10, 11, 12]);
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('walks all thirty with distinct batches and displays new songs from a single background refill', async () => {
        const pool = new HomeRecommendationPool();
        const load = vi.fn(async () => [...tracks(25, 6), ...tracks(31, 12)]);
        pool.update(tracks(1, 30), keepOrder);
        for (let batch = 0; batch < 6; batch++) {
            expect(ids(pool)).toEqual(tracks(batch * 6 + 1, 6).map(song => song.id));
            if (batch < 5) await expect(pool.next(load)).resolves.toBe(true);
        }
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('filters a cross-provider recording but preserves a different recording version', async () => {
        const pool = new HomeRecommendationPool();
        const original = track(1);
        const duplicate = { ...original, sourceRef: track(71, 'qq').sourceRef };
        const live = { ...original, id: 72, name: 'Track 1 (Live)', sourceRef: track(72, 'qq').sourceRef };
        pool.update([original], keepOrder);
        await expect(pool.next(async () => [duplicate, live])).resolves.toBe(true);
        expect(ids(pool)).toEqual([72]);
    });

    it('coalesces rapid taps while refilling and ignores obsolete results after leaving', async () => {
        const pool = new HomeRecommendationPool();
        pool.update(tracks(1, 6), keepOrder);
        let respond!: (songs: SongResult[]) => void;
        const load = vi.fn(() => new Promise<SongResult[]>(resolve => { respond = resolve; }));
        const pending = pool.next(load);
        await pool.next(load);
        pool.cancel();
        respond(tracks(7, 6));
        await expect(pending).resolves.toBe(false);
        expect(ids(pool)).toEqual([1, 2, 3, 4, 5, 6]);
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('re-ranks undisplayed songs after preferences change and accepts fresh supplies after cooldown', async () => {
        let now = 10_000;
        const pool = new HomeRecommendationPool(() => now);
        const supply = tracks(1, 8);
        pool.update(supply, keepOrder);
        const offline = vi.fn(async () => { throw Error('offline'); });
        await expect(pool.next(offline)).resolves.toBe(true);
        expect(ids(pool)).toEqual([7, 8]);
        await expect(pool.next(offline)).resolves.toBe(false);
        expect(offline).toHaveBeenCalledTimes(1);

        now += 30_000;
        pool.update(supply, items => [...items].reverse());
        await expect(pool.next(async () => tracks(9, 6))).resolves.toBe(true);
        expect(ids(pool)).toEqual([14, 13, 12, 11, 10, 9]);
    });
});
