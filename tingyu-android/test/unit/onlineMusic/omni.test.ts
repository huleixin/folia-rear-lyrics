import { afterEach, describe, expect, it, vi } from 'vitest';
import { saveProviderAccountSnapshot } from '@/services/onlineMusic/providerAccountCache';
import { omni } from '@/services/onlineMusic/omni';
import { registerOnlineMusicProvider, unregisterOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';
import { useOnlineProviderAccountStore } from '@/stores/useOnlineProviderAccountStore';
import { getOnlineMutationDiagnosticLines, resetOnlineMutationDiagnostics } from '@/utils/onlineMutationDiagnostics';
import { OnlineProviderError } from '@/types/onlineMusic';
import type { UnifiedSong } from '@/types';
import type { OnlineMusicProvider, ProviderCapabilities, ProviderCollection } from '@/types/onlineMusic';

// test/unit/onlineMusic/omni.test.ts

vi.mock('@/services/onlineMusic/providerAccountCache', async importOriginal => ({
    ...(await importOriginal<typeof import('@/services/onlineMusic/providerAccountCache')>()),
    saveProviderAccountSnapshot: vi.fn(async () => ({
        version: 1 as const,
        savedAt: 1,
        user: { id: 'user', nickname: 'Listener' },
        collections: [],
        likedSongIds: [],
    })),
}));

const providerId = 'omni-test';
const otherProviderId = 'omni-resource-test';
const missingProviderId = 'omni-missing-provider-test';
const capabilities: ProviderCapabilities = {
    search: true, playback: true, lyrics: false, auth: false, userLibrary: false,
    playlists: false, albums: false, artists: false, recommendations: false,
    mutations: false, wordByWordLyrics: false,
};
const song = (owner: string, mediaId = '1'): UnifiedSong => ({
    id: mediaId,
    name: `${owner}:${mediaId}`,
    artists: [],
    album: { id: '', name: '' },
    durationMs: 1,
    sourceRef: { kind: 'online', providerId: owner, mediaId },
});

const provider = (id: string, search: OnlineMusicProvider['search']): OnlineMusicProvider => ({
    id,
    displayName: id,
    capabilities,
    normalizeSong: raw => song(id, String((raw as { id?: string }).id || '1')),
    search,
    playback: {
        getSongDetail: async mediaId => song(id, String(mediaId)),
        getAudioSource: async target => ({ url: `https://${id}/${target.sourceRef?.mediaId}`, fetchedAt: 1, quality: 'standard' }),
    },
});

afterEach(() => {
    unregisterOnlineMusicProvider(providerId);
    unregisterOnlineMusicProvider(otherProviderId);
    useOnlineProviderAccountStore.getState().setActiveProviderId('netease');
    omni.invalidateActiveRequests();
});

describe('omni routing', () => {
    it('streams a first liked-song page and keeps reading past 10000 songs', async () => {
        const count = 10001;
        const liked: ProviderCollection = { providerId, type: 'playlist', id: 'liked', name: 'Liked', isLiked: true, trackCount: count };
        const getPlaylistTracks = vi.fn(async (_id, limit: number, offset: number) => {
            const nextOffset = Math.min(count, offset + limit);
            return {
                items: Array.from({ length: nextOffset - offset }, (_, index) => song(providerId, String(offset + index))),
                hasMore: nextOffset < count,
                nextOffset,
                total: count,
            };
        });
        registerOnlineMusicProvider({
            ...provider(providerId, undefined),
            library: { getUserPlaylists: async () => ({ items: [liked], hasMore: false, nextOffset: 1 }) },
            catalog: { getPlaylistTracks },
        });
        const firstBatches: number[] = [];
        const songs = await omni.getProviderLikedSongs(providerId, 'user', {
            onProgress: page => { if (page) firstBatches.push(page.length); },
        });
        expect(firstBatches[0]).toBe(100);
        expect(songs).toHaveLength(10001);
        expect(songs.at(-1)?.id).toBe('10000');
        expect(getPlaylistTracks).toHaveBeenLastCalledWith('liked', 100, 10000, liked);
    });

    it('rejects an incomplete liked playlist instead of replacing the saved favorites', async () => {
        const liked: ProviderCollection = { providerId, type: 'playlist', id: 'liked', name: 'Liked', isLiked: true, trackCount: 1001 };
        const partial = song(providerId, '1');
        registerOnlineMusicProvider({
            ...provider(providerId, undefined),
            library: { getUserPlaylists: async () => ({ items: [liked], hasMore: false, nextOffset: 1 }) },
            catalog: {
                getPlaylistTracks: async (_id, _limit, offset) => ({
                    items: offset === 0 ? [partial] : [],
                    hasMore: false,
                    nextOffset: 1,
                }),
            },
        });
        const onProgress = vi.fn();
        await expect(omni.getProviderLikedSongs(providerId, 'user', { onProgress })).rejects.toMatchObject({
            code: 'invalid-response',
            providerId,
        });
        expect(onProgress).toHaveBeenCalledWith([partial]);
    });

    it('discards a playlist page from a previous account without changing the new account', async () => {
        let resolve!: (value: any) => void;
        registerOnlineMusicProvider({ ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            library: { getUserPlaylists: () => new Promise(done => { resolve = done; }) } });
        const store = useOnlineProviderAccountStore.getState();
        store.updateAccount(providerId, { user: { id: 'old', nickname: 'Old' } });
        const pending = omni.refreshProviderPlaylists(providerId);
        const collections = [{ providerId, type: 'playlist' as const, id: 'new', name: 'New' }];
        store.updateAccount(providerId, { user: { id: 'new', nickname: 'New' }, collections, freshness: 'fresh' });
        resolve({ items: [{ ...collections[0], id: 'old' }], hasMore: false, nextOffset: 1 });
        await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
        expect(useOnlineProviderAccountStore.getState().accounts[providerId]).toMatchObject({ collections, freshness: 'fresh' });
    });
    it('does not apply a late like or failure to a replacement account', async () => {
        for (const fails of [false, true]) {
            let finish!: () => void;
            registerOnlineMusicProvider({ ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
                capabilities: { ...capabilities, mutations: true, likes: true },
                mutations: { likeSong: () => new Promise<void>((resolve, reject) => { finish = () => fails ? reject(new Error('offline')) : resolve(); }) } });
            const store = useOnlineProviderAccountStore.getState();
            store.updateAccount(providerId, { user: { id: 'old', nickname: 'Old' }, likedSongIds: [] });
            const pending = omni.likeSong(song(providerId, 'track'), true);
            store.clearAccount(providerId);
            store.updateAccount(providerId, { user: { id: 'new', nickname: 'New' }, likedSongIds: ['new-like'], likedSongFileIds: { track: 'new-file' } });
            finish();
            await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
            expect(useOnlineProviderAccountStore.getState().accounts[providerId]).toMatchObject({ likedSongIds: ['new-like'], likedSongFileIds: { track: 'new-file' } });
        }
    });
    it('falls back from a persisted provider missing in the current build', () => {
        useOnlineProviderAccountStore.getState().setActiveProviderId(missingProviderId);

        expect(omni.getActiveProviderSummary()?.providerId).toBe('netease');
        expect(omni.getActiveCapabilities()).toEqual(omni.getProviderCapabilities('netease'));
        expect(useOnlineProviderAccountStore.getState().activeProviderId).toBe(missingProviderId);
    });

    it('marks a provider without auth as one that needs no account', () => {
        registerOnlineMusicProvider(provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }));
        const summaries = omni.getProviderSummaries();

        expect(summaries.find(summary => summary.providerId === providerId)?.requiresAccount).toBe(false);
        expect(summaries.find(summary => summary.providerId === 'netease')?.requiresAccount).toBe(true);
    });

    it('reports songs from unavailable providers as unplayable without routing them elsewhere', () => {
        expect(omni.canPlaySong(song(missingProviderId))).toBe(false);
    });

    it('routes ordinary search through the active provider and resources through their owner', async () => {
        const activeSearch = vi.fn(async () => ({ items: [song(providerId)], hasMore: false, nextOffset: 1 }));
        registerOnlineMusicProvider(provider(providerId, { searchSongs: activeSearch }));
        registerOnlineMusicProvider(provider(otherProviderId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }));
        useOnlineProviderAccountStore.getState().setActiveProviderId(providerId);

        await expect(omni.searchSongs('query', { limit: 10, offset: 0 })).resolves.toMatchObject({ items: [{ name: `${providerId}:1` }] });
        await expect(omni.getAudioSource(song(otherProviderId, '9'), 'standard')).resolves.toMatchObject({ url: `https://${otherProviderId}/9` });
        expect(activeSearch).toHaveBeenCalledWith('query', 10, 0);
    });

    it('forwards normalized provider ReplayGain metadata through the audio facade', async () => {
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            playback: {
                getSongDetail: async mediaId => song(providerId, String(mediaId)),
                getAudioSource: async target => ({
                    url: `https://${providerId}/${target.sourceRef?.mediaId}`,
                    fetchedAt: 1,
                    quality: 'standard',
                    replayGain: { trackGain: -4.5 },
                }),
            },
        });

        await expect(omni.getAudioSource(song(providerId, 'gain-song'), 'standard')).resolves.toMatchObject({
            replayGain: { trackGain: -4.5 },
        });
    });

    it('routes chorus range lookup through the song owner', async () => {
        const getChorusRanges = vi.fn(async () => [{ startTime: 10, endTime: 20 }]);
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            lyrics: {
                getLyrics: async () => ({ lyrics: null, isPureMusic: false }),
                getChorusRanges,
            },
        });

        const target = song(providerId, 'chorus-song');
        await expect(omni.getChorusRanges(target)).resolves.toEqual([{ startTime: 10, endTime: 20 }]);
        expect(getChorusRanges).toHaveBeenCalledWith('chorus-song');
    });

    it('rejects a late active-provider result after invalidation', async () => {
        let resolveSearch!: (value: { items: UnifiedSong[]; hasMore: false; nextOffset: number }) => void;
        registerOnlineMusicProvider(provider(providerId, {
            searchSongs: () => new Promise(resolve => { resolveSearch = resolve; }),
        }));
        useOnlineProviderAccountStore.getState().setActiveProviderId(providerId);
        const pending = omni.searchSongs('late', { limit: 10, offset: 0 });
        omni.invalidateActiveRequests();
        resolveSearch({ items: [song(providerId)], hasMore: false, nextOffset: 1 });
        await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('reads provider song likes through the Omni facade', () => {
        const target = song(providerId, 'liked-song');
        useOnlineProviderAccountStore.getState().updateAccount(providerId, {
            likedSongIds: ['liked-song'],
        });

        expect(omni.isSongLiked(target)).toBe(true);
        expect(omni.isSongLiked(song(providerId, 'other-song'))).toBe(false);
        expect(omni.isSongLiked({ ...target, sourceRef: { kind: 'local', mediaId: 'liked-song' } })).toBe(false);
    });

    it('returns only the owning provider playlists for an online song', () => {
        const playlist: ProviderCollection = {
            providerId,
            id: 'kugou-playlist',
            name: 'KuGou playlist',
            type: 'playlist',
        };
        useOnlineProviderAccountStore.getState().updateAccount(providerId, {
            collections: [playlist, { ...playlist, id: 'kugou-album', type: 'album' }],
        });
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, mutations: true, playlistTrackMutations: true },
            mutations: { updatePlaylistTracks: async () => undefined },
        });

        expect(omni.getPlaylistsForSong(song(providerId))).toEqual([playlist]);
        expect(omni.getPlaylistsForSong({ ...song(providerId), sourceRef: { kind: 'local', mediaId: 'local-song' } })).toEqual([]);
    });

    it('does not expose read-only provider playlists as mutation targets', async () => {
        const playlist: ProviderCollection = {
            providerId,
            id: 'read-only-playlist',
            name: 'Read-only playlist',
            type: 'playlist',
        };
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, userLibrary: true, playlists: true },
            library: {
                getUserPlaylists: async () => ({ items: [playlist], hasMore: false, nextOffset: 1 }),
            },
        });
        useOnlineProviderAccountStore.getState().updateAccount(providerId, { collections: [playlist] });

        expect(omni.canAddSongToPlaylist(song(providerId))).toBe(false);
        expect(omni.canEditCollectionTracks(playlist)).toBe(false);
        expect(omni.canSubscribeCollection(playlist)).toBe(false);
        expect(omni.getPlaylistsForSong(song(providerId))).toEqual([]);
        expect(omni.canDislikeSong(song(providerId))).toBe(false);
        await expect(omni.subscribe(playlist, true)).rejects.toMatchObject({ code: 'unsupported' });
        await expect(omni.dislikeSong(song(providerId))).rejects.toMatchObject({ code: 'unsupported' });
    });

    it('lets a provider hide playlists that cannot accept track mutations', () => {
        const addable: ProviderCollection = {
            providerId,
            id: 'addable',
            name: 'Addable',
            type: 'playlist',
        };
        const hidden: ProviderCollection = {
            providerId,
            id: 'hidden',
            name: 'Hidden',
            type: 'playlist',
        };
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, mutations: true, playlistTrackMutations: true },
            mutations: {
                canAddToPlaylist: playlist => playlist.id === addable.id,
                updatePlaylistTracks: async () => undefined,
            },
        });
        useOnlineProviderAccountStore.getState().updateAccount(providerId, {
            collections: [addable, hidden],
        });

        expect(omni.getPlaylistsForSong(song(providerId))).toEqual([addable]);
    });

    it('refreshes the owning provider playlist cache through Omni', async () => {
        const playlist: ProviderCollection = {
            providerId,
            id: 'refreshed-playlist',
            name: 'Refreshed playlist',
            type: 'playlist',
        };
        const getUserPlaylists = vi.fn(async () => ({ items: [playlist], hasMore: false, nextOffset: 1 }));
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            library: { getUserPlaylists },
        });
        useOnlineProviderAccountStore.getState().updateAccount(providerId, {
            user: { id: 'user', nickname: 'User' },
            collections: [{ providerId, id: 'cloud', name: 'Cloud', type: 'cloud' }],
        });

        await expect(omni.refreshProviderPlaylists(providerId)).resolves.toEqual([playlist]);

        expect(getUserPlaylists).toHaveBeenCalledWith('user', 500, 0);
        expect(useOnlineProviderAccountStore.getState().accounts[providerId]?.collections).toEqual([
            playlist,
            { providerId, id: 'cloud', name: 'Cloud', type: 'cloud' },
        ]);
    });

    it('toggles a song through its owning provider and updates only that provider cache', async () => {
        const kugouLike = vi.fn(async () => undefined);
        const neteaseLike = vi.fn(async () => undefined);
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, mutations: true, likes: true },
            mutations: { likeSong: kugouLike },
        });
        registerOnlineMusicProvider({
            ...provider(otherProviderId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, mutations: true, likes: true },
            mutations: { likeSong: neteaseLike },
        });
        useOnlineProviderAccountStore.getState().updateAccount(providerId, { likedSongIds: ['existing'] });

        const target = song(providerId, 'kugou-song');
        await expect(omni.toggleSongLike(target)).resolves.toBe(true);

        expect(kugouLike).toHaveBeenCalledWith(target, true);
        expect(neteaseLike).not.toHaveBeenCalled();
        expect(useOnlineProviderAccountStore.getState().accounts[providerId]?.likedSongIds).toEqual(['existing', 'kugou-song']);
    });

    it('keeps readable likes visible without exposing an unsupported like mutation', async () => {
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, likes: true },
            library: {
                getUserPlaylists: async () => ({ items: [], hasMore: false, nextOffset: 0 }),
                getLikedSongIds: async () => ['liked-song'],
            },
        });
        const target = song(providerId, 'liked-song');
        useOnlineProviderAccountStore.getState().updateAccount(providerId, { likedSongIds: ['liked-song'] });

        expect(omni.isSongLiked(target)).toBe(true);
        expect(omni.canLikeSong(target)).toBe(false);
        await expect(omni.toggleSongLike(target)).rejects.toMatchObject({ code: 'unsupported' });
    });

    it('routes playlist track updates through the collection owner', async () => {
        const updateTracks = vi.fn(async () => undefined);
        const refreshedPlaylist: ProviderCollection = {
            providerId,
            id: 'kugou-playlist',
            name: 'Refreshed KuGou playlist',
            type: 'playlist',
        };
        const getUserPlaylists = vi.fn(async () => ({ items: [refreshedPlaylist], hasMore: false, nextOffset: 1 }));
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, mutations: true, playlistTrackMutations: true },
            mutations: { updatePlaylistTracks: updateTracks },
            library: { getUserPlaylists },
        });
        const collection: ProviderCollection = {
            providerId,
            id: 'kugou-playlist',
            name: 'KuGou playlist',
            type: 'playlist',
        };
        const target = song(providerId, 'kugou-song');
        useOnlineProviderAccountStore.getState().updateAccount(providerId, {
            user: { id: 'user', nickname: 'User' },
        });

        await omni.addSongToPlaylist(target, collection);

        expect(updateTracks).toHaveBeenCalledWith('add', collection, [target]);
        expect(getUserPlaylists).toHaveBeenCalledWith('user', 500, 0);
    });

    it('rejects a playlist that its provider marks as non-mutable', async () => {
        const updateTracks = vi.fn(async () => undefined);
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, mutations: true, playlistTrackMutations: true },
            mutations: {
                canAddToPlaylist: () => false,
                updatePlaylistTracks: updateTracks,
            },
        });

        await expect(omni.addSongToPlaylist(song(providerId), {
            providerId,
            id: 'hidden',
            name: 'Hidden',
            type: 'playlist',
        })).rejects.toMatchObject({ code: 'unsupported' });
        expect(updateTracks).not.toHaveBeenCalled();
    });

    it('routes a listening report to the provider that owns the song', async () => {
        const reportPlayback = vi.fn(async () => undefined);
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, playbackReports: true },
            playbackReports: { reportPlayback },
        });
        registerOnlineMusicProvider(provider(otherProviderId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }));
        useOnlineProviderAccountStore.getState().setActiveProviderId(otherProviderId);

        const target = song(providerId, '5');
        expect(omni.canReportPlayback(target)).toBe(true);
        await omni.reportPlayback(target, { playedSeconds: 45, totalSeconds: 240 });

        expect(reportPlayback).toHaveBeenCalledWith(target, { playedSeconds: 45, totalSeconds: 240 });
    });

    it('refuses a listening report for a provider that does not declare the capability', async () => {
        registerOnlineMusicProvider(provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }));

        const target = song(providerId, '5');
        expect(omni.canReportPlayback(target)).toBe(false);
        await expect(omni.reportPlayback(target, { playedSeconds: 45 })).rejects.toMatchObject({ code: 'unsupported' });
    });

    it('answers false rather than throwing for a song no online provider owns', () => {
        const localSong = { ...song(providerId), sourceRef: { kind: 'local', mediaId: 'local-1' } } as UnifiedSong;

        expect(omni.canReportPlayback(localSong)).toBe(false);
    });
});

describe('omni like mutations', () => {
    const likeProvider = (likeSong: NonNullable<OnlineMusicProvider['mutations']>['likeSong']): OnlineMusicProvider => ({
        ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
        capabilities: { ...capabilities, mutations: true, likes: true },
        mutations: { likeSong },
    });

    afterEach(() => useOnlineProviderAccountStore.getState().clearAccount(providerId));

    const seedAccount = (state: { likedSongIds: string[]; likedSongFileIds: Record<string, string | number> }) => {
        useOnlineProviderAccountStore.getState().updateAccount(providerId, {
            status: 'authenticated',
            user: { id: 'user', nickname: 'Listener' },
            ...state,
        });
    };

    it('keeps likedSongIds in sync when likeSong is called directly', async () => {
        registerOnlineMusicProvider(likeProvider(async () => undefined));
        seedAccount({ likedSongIds: ['7'], likedSongFileIds: { '7': 987 } });

        await omni.likeSong(song(providerId, '7'), false);

        const account = useOnlineProviderAccountStore.getState().accounts[providerId];
        expect(account.likedSongIds).toEqual([]);
        expect(account.likedSongFileIds).toEqual({});
    });

    it('hands the cached playlist-local file id to the provider', async () => {
        const likeSong = vi.fn(async () => undefined);
        registerOnlineMusicProvider(likeProvider(likeSong));
        seedAccount({ likedSongIds: ['7'], likedSongFileIds: { '7': 987 } });

        const target = song(providerId, '7');
        await omni.likeSong(target, false);

        expect(likeSong).toHaveBeenCalledWith(target, false, { likedFileId: 987 });
    });

    it('leaves the liked state untouched and drops the stale file id when the mutation fails', async () => {
        registerOnlineMusicProvider(likeProvider(async () => { throw new Error('network'); }));
        seedAccount({ likedSongIds: ['7'], likedSongFileIds: { '7': 987 } });

        await expect(omni.likeSong(song(providerId, '7'), false)).rejects.toThrow('network');

        const account = useOnlineProviderAccountStore.getState().accounts[providerId];
        expect(account.likedSongIds).toEqual(['7']);
        expect(account.likedSongFileIds).toEqual({});
    });

    it('persists the new liked list so a restart does not restore the old heart', async () => {
        vi.mocked(saveProviderAccountSnapshot).mockClear();
        registerOnlineMusicProvider(likeProvider(async () => undefined));
        seedAccount({ likedSongIds: ['7'], likedSongFileIds: { '7': 987 } });

        await omni.likeSong(song(providerId, '7'), false);

        expect(saveProviderAccountSnapshot).toHaveBeenCalledWith(providerId, expect.objectContaining({
            likedSongIds: [],
        }), expect.any(Function));
    });

    it('keeps the mutation successful when persisting the snapshot fails', async () => {
        vi.mocked(saveProviderAccountSnapshot).mockRejectedValueOnce(new Error('disk full'));
        registerOnlineMusicProvider(likeProvider(async () => undefined));
        seedAccount({ likedSongIds: [], likedSongFileIds: {} });

        await expect(omni.likeSong(song(providerId, '7'), true)).resolves.toBeUndefined();
        expect(useOnlineProviderAccountStore.getState().accounts[providerId].likedSongIds.map(String)).toEqual(['7']);
    });

    it('adds the song to likedSongIds without inventing a file id', async () => {
        registerOnlineMusicProvider(likeProvider(async () => undefined));
        seedAccount({ likedSongIds: [], likedSongFileIds: {} });

        const nextLiked = await omni.toggleSongLike(song(providerId, '7'));

        const account = useOnlineProviderAccountStore.getState().accounts[providerId];
        expect(nextLiked).toBe(true);
        expect(account.likedSongIds.map(String)).toEqual(['7']);
        expect(account.likedSongFileIds).toEqual({});
    });
});

// 现场「收藏失败」在诊断里无迹可寻：provider 缺少 songmid / tid / mid 时是提前拒绝的，
// 一个请求都不发，桥的请求轨迹里自然什么都没有。这里锁住「写入失败一定留一条留痕」。
describe('omni online mutation trace', () => {
    it('records a refused like with its provider, operation, media id and reason', async () => {
        resetOnlineMutationDiagnostics();
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, mutations: true, likes: true },
            mutations: {
                likeSong: async () => {
                    throw new OnlineProviderError('invalid-response', 'QQ song has no songmid for a like write', providerId);
                },
            },
        });

        await expect(omni.likeSong(song(providerId, 'qq:002SiJyq1mesDt'), true))
            .rejects.toBeInstanceOf(OnlineProviderError);

        const trace = getOnlineMutationDiagnosticLines().join('\n');
        expect(trace).toContain(`provider=${providerId}`);
        expect(trace).toContain('operation=song-like');
        expect(trace).toContain('mediaId=qq:002SiJyq1mesDt');
        expect(trace).toContain('no songmid');
    });

    it('keeps a successful write out of the trace', async () => {
        resetOnlineMutationDiagnostics();
        registerOnlineMusicProvider({
            ...provider(providerId, { searchSongs: async () => ({ items: [], hasMore: false, nextOffset: 0 }) }),
            capabilities: { ...capabilities, mutations: true, likes: true },
            mutations: { likeSong: async () => undefined },
        });

        await omni.likeSong(song(providerId, '7'), true);

        expect(getOnlineMutationDiagnosticLines()).toEqual([]);
    });
});
