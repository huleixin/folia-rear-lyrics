import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';
import { useOnlineProviderAccountStore, type OnlineProviderAccountState } from '@/stores/useOnlineProviderAccountStore';
import {
    ensurePlayableDiscoveryLead,
    isProviderAccountKnownUnauthenticated,
    isSongFromKnownUnauthenticatedProvider,
} from '@/services/discovery/accountFilter';

const makeSong = (providerId: 'netease' | 'qq' | 'qishui' | 'bodian', id: string, extra: Partial<SongResult> = {}): SongResult => ({
    id,
    name: `Song ${providerId} ${id}`,
    artists: [{ id: `${providerId}:a:${id}`, name: `Artist ${id}` }],
    album: { id: `${providerId}:al:${id}`, name: 'Album' },
    durationMs: 200_000,
    sourceRef: { kind: 'online', providerId, mediaId: id },
    ...extra,
});

const readyAnonymous = (): OnlineProviderAccountState => ({
    status: 'anonymous',
    user: null,
    collections: [],
    likedSongIds: [],
    likedSongFileIds: {},
    hydration: 'ready',
    freshness: 'fresh',
});

const readyAuthenticated = (id: string): OnlineProviderAccountState => ({
    status: 'authenticated',
    user: { id, nickname: id } as OnlineProviderAccountState['user'],
    collections: [],
    likedSongIds: [],
    likedSongFileIds: {},
    hydration: 'ready',
    freshness: 'fresh',
});

describe('discovery account filtering (logic 1)', () => {
    beforeEach(() => {
        useOnlineProviderAccountStore.setState({ accounts: {} });
    });

    it('excludes only providers whose login status is known anonymous and hydrated', () => {
        const accounts: Record<string, OnlineProviderAccountState | undefined> = {
            qishui: readyAnonymous(),
            qq: readyAuthenticated('2473297053'),
            netease: {
                status: 'unknown',
                user: null,
                collections: [],
                likedSongIds: [],
                likedSongFileIds: {},
                hydration: 'loading',
                freshness: 'stale',
            },
            kugou: {
                status: 'error',
                user: null,
                collections: [],
                likedSongIds: [],
                likedSongFileIds: {},
                hydration: 'ready',
                freshness: 'error',
                error: 'network',
            },
        };

        expect(isProviderAccountKnownUnauthenticated('qishui', accounts, true)).toBe(true);
        expect(isProviderAccountKnownUnauthenticated('qq', accounts, true)).toBe(false);
        expect(isProviderAccountKnownUnauthenticated('netease', accounts, true)).toBe(false);
        expect(isProviderAccountKnownUnauthenticated('kugou', accounts, true)).toBe(false);
        expect(isProviderAccountKnownUnauthenticated('bodian', accounts, true)).toBe(false);
        expect(isProviderAccountKnownUnauthenticated('qishui', accounts, false)).toBe(false);
    });

    it('filters songs from known-unauthenticated providers while retaining unknown/error ones', () => {
        const accounts = {
            qishui: readyAnonymous(),
            qq: readyAuthenticated('u1'),
            netease: {
                status: 'unknown' as const,
                user: null,
                collections: [],
                likedSongIds: [],
                likedSongFileIds: {},
                hydration: 'loading' as const,
                freshness: 'stale' as const,
            },
        };
        const songs = [
            makeSong('qishui', 'q1'),
            makeSong('qq', 'qq1'),
            makeSong('netease', 'ne1'),
        ];

        const filtered = songs.filter(song => !isSongFromKnownUnauthenticatedProvider(song, accounts, () => true));
        expect(filtered.map(s => s.id)).toEqual(['qq1', 'ne1']);
    });

    it('never leaves a statically unavailable or restricted song in the first slot', () => {
        const restrictedNetease = makeSong('netease', 'r1', { privilege: { st: -10, pl: 0 } } as Partial<SongResult>);
        const unavailableNetease = makeSong('netease', 'u1', { privilege: { st: -200, pl: 0 } } as Partial<SongResult>);
        const playableQq = makeSong('qq', 'p1');
        const playableNetease = makeSong('netease', 'p2');

        const arranged = ensurePlayableDiscoveryLead([unavailableNetease, restrictedNetease, playableQq, playableNetease]);
        expect(arranged.map(s => s.id)).toEqual(['p1', 'r1', 'p2']);
    });

    it('blocks anonymous FM fetch in readDiscovery / readLivePersonalFm when requireAuthenticated is true', async () => {
        vi.resetModules();
        const getPersonalFm = vi.fn(async () => [makeSong('qishui', 'q1')]);
        vi.doMock('@/services/onlineMusic/omni', () => ({
            omni: {
                getProviderSummaries: () => [
                    {
                        providerId: 'qishui',
                        displayName: '汽水音乐',
                        shortName: '汽水',
                        availability: { configured: true },
                        requiresAccount: true,
                        status: 'anonymous',
                        user: null,
                        collections: [],
                        hydration: 'ready',
                        freshness: 'fresh',
                    },
                ],
                getRecommendationCapabilities: () => ({ daily: false, fm: true, collections: true, history: false }),
                getProviderCapabilities: () => ({ auth: true }),
                getProviderPersonalFm: getPersonalFm,
                getProviderDailySongs: vi.fn(async () => []),
                getProviderRecommendedCollections: vi.fn(async () => []),
            },
        }));

        const { useOnlineProviderAccountStore: store } = await import('@/stores/useOnlineProviderAccountStore');
        store.setState({ accounts: { qishui: readyAnonymous() } });

        const { readDiscovery, readLivePersonalFm, isDiscoveryProviderExcluded } = await import('@/services/discovery/service');
        expect(isDiscoveryProviderExcluded('qishui')).toBe(true);

        const mixedFm = await readDiscovery('qishui', 'fm', undefined, false, { requireAuthenticated: true });
        expect(mixedFm.status).toBe('login');
        expect(mixedFm.songs).toEqual([]);
        expect(getPersonalFm).not.toHaveBeenCalled();

        const liveFm = await readLivePersonalFm('qishui', undefined, { requireAuthenticated: true });
        expect(liveFm.status).toBe('login');
        expect(liveFm.songs).toEqual([]);
        expect(getPersonalFm).not.toHaveBeenCalled();

        vi.doUnmock('@/services/onlineMusic/omni');
    });
});
