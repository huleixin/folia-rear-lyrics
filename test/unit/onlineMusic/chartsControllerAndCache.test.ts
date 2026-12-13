// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';

const controllerMocks = vi.hoisted(() => ({
    loadPlatformCharts: vi.fn(),
    getCachedPlatformCharts: vi.fn((_platformId?: unknown) => null),
    audioOffline: vi.fn(),
    getAudioCacheRoute: vi.fn(() => 'route-1'),
    syncLxScriptToNative: vi.fn().mockResolvedValue(undefined),
    setStatusMessage: vi.fn(),
}));

vi.mock('@/services/onlineMusic/charts', () => ({
    CHART_PLATFORMS: [
        { platformId: 'qq', providerId: 'qq', label: 'QQ 音乐', shortLabel: 'QQ 音乐' },
        { platformId: 'netease', providerId: 'netease', label: '网易云音乐', shortLabel: '网易云' },
        { platformId: 'kugou', providerId: 'kugou', label: '酷狗音乐', shortLabel: '酷狗' },
        { platformId: 'qishui', providerId: 'qishui', label: '汽水音乐', shortLabel: '汽水' },
        { platformId: 'kuwo', providerId: 'bodian', label: '酷我音乐', shortLabel: '酷我' },
    ],
    getCachedPlatformCharts: (platformId: unknown) => controllerMocks.getCachedPlatformCharts(platformId),
    loadPlatformCharts: (platformId: unknown, opts?: unknown) => controllerMocks.loadPlatformCharts(platformId, opts),
    resolveDefaultChartPlatform: (p?: string | null) => (p === 'netease' ? 'netease' : 'qq'),
}));

vi.mock('@/services/lxNativeScriptSync', () => ({
    syncLxScriptToNative: () => controllerMocks.syncLxScriptToNative(),
}));

vi.mock('@/services/onlineMusic/resourceKeys', () => ({
    getAudioCacheRoute: () => controllerMocks.getAudioCacheRoute(),
}));

vi.mock('@/platform/runtime', () => ({
    isCapacitorAndroid: () => true,
}));

vi.mock('@/platform/tingyuPlayback', () => ({
    getTingyuPlayback: () => ({
        audioOffline: (...args: unknown[]) => controllerMocks.audioOffline(...args),
    }),
}));

vi.mock('@/stores/useStatusMessageStore', () => ({
    setStatusMessage: (...args: unknown[]) => controllerMocks.setStatusMessage(...args),
}));

vi.mock('@/services/nativePlaylistSync', () => ({
    toNativeResourcePayload: (song: SongResult) => ({
        songKey: `online:${song.sourceRef?.kind === 'online' ? song.sourceRef.providerId : 'qq'}:${song.id}`,
        title: song.name,
        providerId: song.sourceRef?.kind === 'online' ? song.sourceRef.providerId : 'qq',
        mediaId: String(song.id),
        sourceId: 'original',
    }),
}));

import { useChartsSheetController } from '@/library/suites/mobile/native/discovery/useChartsSheetController';
import { cacheAudioTrack } from '@/services/audioPlaylistCache';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function mountController(preferred?: string) {
    let latest!: ReturnType<typeof useChartsSheetController>;
    function Probe() {
        latest = useChartsSheetController(preferred);
        return null;
    }
    const container = document.createElement('div');
    const root = createRoot(container);
    act(() => { root.render(React.createElement(Probe)); });
    return { get: () => latest, unmount: () => act(() => { root.unmount(); }) };
}

describe('Charts sheet controller race safety, KuGou bridge, and single-track offline cache', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('prevents stale late responses from overwriting rapidly switched platform tabs', async () => {
        let resolveQq!: (val: unknown) => void;
        let resolveNetease!: (val: unknown) => void;

        controllerMocks.loadPlatformCharts.mockImplementation((platformId: string) => {
            if (platformId === 'qq') {
                return new Promise(resolve => { resolveQq = resolve; });
            }
            return new Promise(resolve => { resolveNetease = resolve; });
        });

        const mounted = mountController('qq');
        act(() => { mounted.get().openSheet('qq'); });
        expect(mounted.get().activePlatform).toBe('qq');
        expect(mounted.get().isLoading).toBe(true);

        // User immediately switches to NetEase before QQ resolves
        act(() => { mounted.get().selectPlatform('netease'); });
        expect(mounted.get().activePlatform).toBe('netease');

        // Late QQ resolves first, should NOT flip activePlatform or stomp netease snapshot
        await act(async () => {
            resolveQq({
                platformId: 'qq',
                platformLabel: 'QQ 音乐',
                providerId: 'qq',
                status: 'ready',
                charts: [{ chartId: '26', collectionId: 'chart:26:1', name: '热歌榜' }],
            });
        });
        expect(mounted.get().activePlatform).toBe('netease');
        expect(mounted.get().currentSnapshot.charts).toEqual([]);

        await act(async () => {
            resolveNetease({
                platformId: 'netease',
                platformLabel: '网易云音乐',
                providerId: 'netease',
                status: 'ready',
                charts: [{ chartId: '3778678', collectionId: '3778678', name: '网易热歌榜' }],
            });
        });

        expect(mounted.get().currentSnapshot.status).toBe('ready');
        expect(mounted.get().currentSnapshot.charts[0].name).toBe('网易热歌榜');
        mounted.unmount();
    });

    it('cancels pending loads when sheet is closed', async () => {
        let resolvePending!: (val: unknown) => void;
        controllerMocks.loadPlatformCharts.mockImplementation(() => new Promise(resolve => {
            resolvePending = resolve;
        }));
        const mounted = mountController('qq');
        act(() => { mounted.get().openSheet('qq'); });
        expect(mounted.get().open).toBe(true);
        expect(mounted.get().isLoading).toBe(true);

        act(() => { mounted.get().closeSheet(); });
        expect(mounted.get().open).toBe(false);
        expect(mounted.get().isLoading).toBe(false);

        await act(async () => {
            resolvePending({
                platformId: 'qq',
                platformLabel: 'QQ 音乐',
                providerId: 'qq',
                status: 'ready',
                charts: [{ chartId: '26', collectionId: 'chart:26:1', name: '热歌榜' }],
            });
        });
        expect(mounted.get().snapshots.qq).toBeUndefined();
        mounted.unmount();
    });

    it('verifies kugou.js fetchKGRankList and fetchKGRankSongs preserve HTTPS covers and rank order', async () => {
        const fetchMock = vi.fn().mockImplementation(async (url: string) => {
            if (url.includes('/api/v3/rank/list')) {
                return {
                    ok: true,
                    status: 200,
                    text: async () => JSON.stringify({
                        errcode: 0,
                        data: {
                            total: 1,
                            info: [{ rankid: 8888, rankname: 'TOP500', imgurl: 'http://imge.kugou.com/mcommon/{size}/a.png', update_frequency: '每天' }],
                        },
                    }),
                };
            }
            return {
                ok: true,
                status: 200,
                text: async () => JSON.stringify({
                    errcode: 0,
                    data: {
                        total: 500,
                        info: [
                            { hash: 'ABCDEF', songname: '酷狗第一名', authors: [{ author_name: '歌手A', author_id: '1' }], album_id: '11', album_audio_id: '22', duration: 200, trans_param: { union_cover: 'http://imge.kugou.com/stdmusic/{size}/b.jpg' } },
                        ],
                    },
                }),
            };
        });
        vi.stubGlobal('fetch', fetchMock);
        const { fetchKGRankList, fetchKGRankSongs } = await import('@/nativeBridge/api/kugou.js');
        const list = await fetchKGRankList();
        expect(list.info[0].imgurl).toBe('https://imge.kugou.com/mcommon/400/a.png');

        const songs = await fetchKGRankSongs('8888', 2, 30);
        expect(fetchMock).toHaveBeenLastCalledWith(
            expect.stringContaining('page=2&pagesize=30&rankid=8888'),
            expect.objectContaining({ headers: expect.objectContaining({ 'x-router': 'mobilecdn.kugou.com' }) }),
        );
        expect(songs.info[0].rank).toBe(31);
        expect(songs.info[0].cover).toBe('https://imge.kugou.com/stdmusic/240/b.jpg');
    });

    it('enqueues a single chart song to native offline cache via audioOffline', async () => {
        controllerMocks.audioOffline.mockResolvedValue({ enabled: true });
        const song = {
            id: '002lzYCa14usQ5',
            name: '测试热歌',
            artists: [{ id: 'a1', name: '歌手' }],
            album: { id: 'al1', name: '专辑' },
            durationMs: 180000,
            sourceRef: { kind: 'online', providerId: 'qq', mediaId: '002lzYCa14usQ5' },
        } as SongResult;

        await cacheAudioTrack(song);
        expect(controllerMocks.audioOffline).toHaveBeenNthCalledWith(1, expect.objectContaining({
            action: 'enqueue',
            collection: 'track:route-1',
            cacheRoute: 'route-1',
            tracks: [expect.objectContaining({ mediaId: '002lzYCa14usQ5', providerId: 'qq' })],
        }));
        expect(controllerMocks.audioOffline).toHaveBeenNthCalledWith(2, { action: 'resume' });
        expect(controllerMocks.setStatusMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
    });
});
