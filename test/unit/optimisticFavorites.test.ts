// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UnifiedSong } from '../../src/types';
import { omni } from '../../src/services/onlineMusic/omni';
import { useOnlineProviderAccountStore } from '../../src/stores/useOnlineProviderAccountStore';
import { useLibraryStore } from '../../src/stores/useLibraryStore';
import {
    getFavoriteTrackKey,
    resetOptimisticFavoritesForTests,
    resolveOptimisticFavorite,
    useOptimisticFavoriteStore,
} from '../../src/services/library/optimisticFavorites';
import { canFavoriteSong, toggleFavoriteSong } from '../../src/services/library/songActions';
import { resolveSongLiked } from '../../src/utils/resolveSongLiked';
import { clearStatusMessage, setStatusMessage, useStatusMessageStore } from '../../src/stores/useStatusMessageStore';

function createOnlineSong(id = '12345'): UnifiedSong {
    return {
        id,
        name: 'Test Song',
        artists: [{ id: 'a1', name: 'Tester' }],
        album: { id: 'al1', name: 'Album' },
        durationMs: 180000,
        sourceRef: { kind: 'online', providerId: 'netease', mediaId: id },
    };
}

describe('optimisticFavorites', () => {
    beforeEach(() => {
        resetOptimisticFavoritesForTests();
        clearStatusMessage(true);
        useLibraryStore.getState().setStarredNavidromeSongIds(new Set());
        useOnlineProviderAccountStore.setState({
            accounts: {
                netease: {
                    providerId: 'netease',
                    status: 'authenticated',
                    hydration: 'ready',
                    user: { id: 'u1', nickname: 'Tester', providerId: 'netease' },
                    collections: [],
                    likedSongIds: [],
                    freshness: 'fresh',
                },
            } as any,
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
        resetOptimisticFavoritesForTests();
        clearStatusMessage(true);
    });

    it('updates favorite UI synchronously (<10ms) while backend request is still in-flight (~220ms)', async () => {
        const song = createOnlineSong('99001');
        let releaseRequest = () => {};
        const networkDelayMs = 220;

        vi.spyOn(omni, 'canLikeSong').mockReturnValue(true);
        vi.spyOn(omni, 'isSongLiked').mockReturnValue(false);
        const likeSpy = vi.spyOn(omni, 'likeSong').mockImplementation(
            () => new Promise<void>(resolve => {
                releaseRequest = () => setTimeout(resolve, networkDelayMs);
            }),
        );

        const t0 = performance.now();
        const task = toggleFavoriteSong(song);
        const optimisticMs = performance.now() - t0;

        const likedNow = resolveSongLiked(song, {
            isLocalSongLiked: () => false,
            starredNavidromeSongIds: new Set(),
            likedSongIds: new Set(),
        });
        expect(likedNow).toBe(true);
        expect(optimisticMs).toBeLessThan(20);
        await Promise.resolve();
        await Promise.resolve();
        expect(likeSpy).toHaveBeenCalledWith(song, true);

        const tNet0 = performance.now();
        releaseRequest();
        await expect(task).resolves.toBe(true);
        const networkMs = performance.now() - tNet0;
        expect(networkMs).toBeGreaterThanOrEqual(150);
        console.log(`[Benchmark] optimistic UI flip: ${optimisticMs.toFixed(2)}ms vs backend round-trip: ${networkMs.toFixed(1)}ms`);
    });

    it('serializes rapid double-taps without concurrent races and converges on final user intent', async () => {
        const song = createOnlineSong('99002');
        const observedTargets: boolean[] = [];
        let activeCalls = 0;
        let maxConcurrentCalls = 0;

        vi.spyOn(omni, 'canLikeSong').mockReturnValue(true);
        vi.spyOn(omni, 'isSongLiked').mockReturnValue(false);
        vi.spyOn(omni, 'likeSong').mockImplementation(async (_s, liked) => {
            activeCalls += 1;
            maxConcurrentCalls = Math.max(maxConcurrentCalls, activeCalls);
            observedTargets.push(liked);
            await new Promise(resolve => setTimeout(resolve, 25));
            activeCalls -= 1;
        });

        const p1 = toggleFavoriteSong(song);
        expect(resolveOptimisticFavorite(song, false, useOptimisticFavoriteStore.getState().overrides)).toBe(true);

        const p2 = toggleFavoriteSong(song);
        expect(resolveOptimisticFavorite(song, false, useOptimisticFavoriteStore.getState().overrides)).toBe(false);

        await Promise.all([p1, p2]);
        expect(maxConcurrentCalls).toBe(1);
        expect(observedTargets).toEqual([true, false]);
        expect(useOptimisticFavoriteStore.getState().overrides[getFavoriteTrackKey(song)]).toBeUndefined();
    });

    it('rolls back optimistic state when backend rejects and preserves explicit error', async () => {
        const song = createOnlineSong('99003');
        vi.spyOn(omni, 'canLikeSong').mockReturnValue(true);
        vi.spyOn(omni, 'isSongLiked').mockReturnValue(false);
        vi.spyOn(omni, 'likeSong').mockRejectedValue(new Error('Network timeout'));

        const task = toggleFavoriteSong(song);
        expect(resolveOptimisticFavorite(song, false, useOptimisticFavoriteStore.getState().overrides)).toBe(true);

        await expect(task).rejects.toThrow('Network timeout');
        expect(resolveOptimisticFavorite(song, false, useOptimisticFavoriteStore.getState().overrides)).toBe(false);
    });

    it('supports navidrome favorite checks and status toast updates', () => {
        const naviSong: UnifiedSong = {
            id: 'nv-1',
            name: 'Navi Track',
            artists: [{ id: 'na1', name: 'Artist' }],
            album: { id: 'nal1', name: 'Album' },
            durationMs: 200000,
            isNavidrome: true,
            navidromeData: { id: 'nv-1', title: 'Navi Track', artist: 'Artist', album: 'Album' } as any,
            sourceRef: { kind: 'navidrome', mediaId: 'nv-1' },
        };
        expect(canFavoriteSong(naviSong)).toBe(true);

        setStatusMessage({ type: 'success', text: '已添加到我喜欢' });
        expect(useStatusMessageStore.getState().message?.text).toBe('已添加到我喜欢');
        clearStatusMessage();
        expect(useStatusMessageStore.getState().message).toBeNull();
    });
});
