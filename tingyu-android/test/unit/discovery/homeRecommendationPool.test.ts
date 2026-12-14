import { describe, expect, it, vi } from 'vitest';
import type { SongResult } from '../../../src/types';
import { createStaticCollectionResource } from '../../../src/library/core/services/staticCollectionResource';
import { defaultDiscoverySettings } from '../../../src/stores/useDiscoverySettingsStore';
import { HOME_RECOMMENDATION_PREVIEW_SIZE, HomeRecommendationPool } from '../../../src/services/discovery/homeRecommendationPool';
import { createHomeRecommendationSelection } from '../../../src/services/discovery/homeRecommendationSelection';
import { getPlaybackSongKey } from '../../../src/utils/appPlaybackGuards';

// Cover whole-list replacement and the downstream static collection used by playback actions.
const track = (id: number, providerId = 'netease', title = 'Track ' + id, artist = 'Artist ' + id): SongResult => ({
    id, name: title, artists: [{ id, name: artist }], album: { id: 1, name: 'Recorded album' },
    durationMs: 180_000, sourceRef: { kind: 'online', providerId, mediaId: String(id) },
} as SongResult);
const tracks = (start: number, count: number) => Array.from({ length: count }, (_, index) => track(start + index));
const keepOrder = (songs: SongResult[], limit: number) => songs.slice(0, limit);
const eligible = () => true;
const ids = (songs: SongResult[]) => songs.map(song => song.id);

describe('HomeRecommendationPool', () => {
    it('publishes a new complete version and preserves the previous collection and playback queue', async () => {
        const pool = new HomeRecommendationPool();
        pool.update(tracks(1, 60), keepOrder, eligible, true);
        const before = pool.snapshot();
        const playing = before.songs;
        const detail = createStaticCollectionResource(String(before.version), playing);
        const load = vi.fn(async () => []);
        await expect(pool.next(load)).resolves.toBe(true);
        const after = pool.snapshot();
        expect(after.version).toBeGreaterThan(before.version);
        expect(ids(after.songs)).toEqual(ids(tracks(31, 30)));
        const latestDetail = createStaticCollectionResource(String(after.version), after.songs);
        expect(latestDetail.getSnapshot().tracks.slice(0, HOME_RECOMMENDATION_PREVIEW_SIZE)).toEqual(tracks(31, 6));
        expect(detail.getSnapshot().tracks).toBe(playing);
        expect(ids(playing)).toEqual(ids(tracks(1, 30)));
        expect(load).not.toHaveBeenCalled();
    });

    it('recalls fresh candidates when a thirty-song list consumes the local supply', async () => {
        let now = 0;
        const pool = new HomeRecommendationPool(() => now);
        pool.update(tracks(1, 30), keepOrder, eligible, true);
        await expect(pool.next(async () => [...tracks(1, 30), ...tracks(31, 16)])).resolves.toBe(true);
        const current = pool.snapshot();
        expect(ids(current.songs.slice(0, 16))).toEqual(ids(tracks(31, 16)));
        expect(current.songs.length).toBeLessThanOrEqual(20);
        now += 30_000;
        await expect(pool.next(async () => tracks(1, 46))).resolves.toBe(false);
        expect(pool.snapshot()).toBe(current);
    });

    it('deduplicates source aliases while preserving different recordings', async () => {
        const pool = new HomeRecommendationPool();
        const original = track(1);
        const duplicate = { ...original, id: 71, sourceRef: track(71, 'qq').sourceRef };
        const live = { ...original, id: 72, name: 'Track 1 (Live)', sourceRef: track(72, 'qq').sourceRef };
        pool.update([original], keepOrder, eligible, true);
        await expect(pool.next(async () => [duplicate, live, ...tracks(2, 5)])).resolves.toBe(true);
        expect(ids(pool.snapshot().songs)).toEqual([72, 2, 3, 4, 5, 6]);
    });

    it('limits rapid taps and suppresses results from a request cancelled during navigation', async () => {
        const pool = new HomeRecommendationPool();
        pool.update(tracks(1, 30), keepOrder, eligible, true);
        const before = pool.snapshot();
        let respond!: (songs: SongResult[]) => void;
        const load = vi.fn(() => new Promise<SongResult[]>(resolve => { respond = resolve; }));
        const pending = pool.next(load);
        await expect(pool.next(load)).resolves.toBeUndefined();
        pool.cancel();
        respond(tracks(31, 30));
        await expect(pending).resolves.toBeUndefined();
        pool.update(tracks(31, 30), keepOrder, eligible, true);
        expect(pool.snapshot()).toBe(before);
        await expect(pool.next(load)).resolves.toBe(true);
        await expect(pool.next(load)).resolves.toBeUndefined();
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('retains the current version on timeout and when fewer than six new recordings exist', async () => {
        vi.useFakeTimers();
        try {
            const pool = new HomeRecommendationPool();
            pool.update(tracks(1, 6), keepOrder, eligible, true);
            const before = pool.snapshot();
            pool.update(tracks(1, 11), keepOrder, eligible, true);
            const pending = pool.next(() => new Promise(() => {}));
            await vi.advanceTimersByTimeAsync(9_000);
            await expect(pending).resolves.toBe(false);
            expect(pool.snapshot()).toBe(before);
            const offline = vi.fn(async () => { throw Error('offline'); });
            await vi.advanceTimersByTimeAsync(25_000);
            await expect(pool.next(offline)).resolves.toBe(false);
            await expect(pool.next(offline)).resolves.toBe(false);
            expect(offline).toHaveBeenCalledTimes(1);
            expect(pool.snapshot()).toBe(before);
        } finally { vi.useRealTimers(); }
    });

    it('uses real listening and favorite signals while sampling multiple interests', () => {
        const familiar = tracks(1, 12);
        const adjacent = familiar.map((song, index) => track(30 + index, 'netease', 'Adjacent ' + index, song.artists[0].name));
        const explore = tracks(80, 20);
        const likedKeys = new Set(familiar.slice(0, 6).map(getPlaybackSongKey));
        const sessionStats = new Map(familiar.slice(6).map(song => [getPlaybackSongKey(song), { lastPlayed: Date.now(), plays: 5 }]));
        const settings = defaultDiscoverySettings;
        const select = createHomeRecommendationSelection({}, settings, { likedKeys, sessionStats }, familiar);
        const supply = [...familiar, ...adjacent, ...explore];
        const first = select(supply, 10, 'first');
        expect(first.filter(song => familiar.includes(song))).toHaveLength(5);
        expect(first.filter(song => adjacent.includes(song))).toHaveLength(3);
        expect(first.filter(song => explore.includes(song))).toHaveLength(2);
        expect(new Set(first.map(song => song.artists[0].name)).size).toBeGreaterThanOrEqual(7);
        expect(new Set(ids(select(supply, 10, 'second')))).not.toEqual(new Set(ids(first)));
        expect(createHomeRecommendationSelection({}, settings, {}, [])(explore, 10, 'cold')).toHaveLength(10);
    });
});
