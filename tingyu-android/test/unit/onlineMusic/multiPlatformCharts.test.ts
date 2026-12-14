// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OnlineProviderError } from '@/types/onlineMusic';
import type { SongResult } from '@/types';

const mocks = vi.hoisted(() => ({
    requestQq: vi.fn(),
    getToplists: vi.fn(),
    requestKugou: vi.fn(),
    kugouConfigured: vi.fn(() => ({ configured: true })),
    requestBodian: vi.fn(),
    bodianConfigured: vi.fn(() => ({ configured: true })),
    summaries: vi.fn(() => [
        { providerId: 'qq', status: 'anonymous' },
        { providerId: 'netease', status: 'anonymous' },
        { providerId: 'kugou', status: 'anonymous' },
        { providerId: 'qishui', status: 'anonymous' },
        { providerId: 'bodian', status: 'anonymous' },
    ]),
}));

vi.mock('@/services/onlineMusic/qqTransport', () => ({
    requestQq: (...args: unknown[]) => mocks.requestQq(...args),
}));

vi.mock('@/services/netease', () => ({
    neteaseApi: {
        getToplists: (...args: unknown[]) => mocks.getToplists(...args),
    },
}));

vi.mock('@/services/onlineMusic/kugouTransport', () => ({
    requestKugou: (...args: unknown[]) => mocks.requestKugou(...args),
    getKugouTransportAvailability: () => mocks.kugouConfigured(),
    KUGOU_OPERATIONS: [],
}));

vi.mock('@/services/onlineMusic/bodianTransport', () => ({
    requestBodian: (...args: unknown[]) => mocks.requestBodian(...args),
    getBodianTransportAvailability: () => mocks.bodianConfigured(),
}));

vi.mock('@/services/onlineMusic/omni', () => ({
    omni: {
        getProviderSummaries: () => mocks.summaries(),
        isSongLiked: () => false,
        canLikeSong: () => true,
        likeSong: vi.fn(),
    },
}));

import {
    CHART_PLATFORMS,
    invalidatePlatformChartsCache,
    loadPlatformCharts,
    resolveDefaultChartPlatform,
} from '@/services/onlineMusic/charts';
import { getQqChartCatalog, getQqChartTracks, parseQqChartId } from '@/services/onlineMusic/qqCharts';
import { buildChartsSheetPanel } from '@/library/suites/mobile/native/discovery/chartsSheetPanel';

describe('Multi-platform music charts service & adapters', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        invalidatePlatformChartsCache();
        mocks.kugouConfigured.mockReturnValue({ configured: true });
        mocks.bodianConfigured.mockReturnValue({ configured: true });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('exposes the five target platform tabs in canonical order and maps default selection', () => {
        expect(CHART_PLATFORMS.map(p => [p.platformId, p.shortLabel])).toEqual([
            ['qq', 'QQ 音乐'],
            ['netease', '网易云'],
            ['kugou', '酷狗'],
            ['qishui', '汽水'],
            ['kuwo', '酷我'],
        ]);
        expect(resolveDefaultChartPlatform('all')).toBe('qq');
        expect(resolveDefaultChartPlatform('netease')).toBe('netease');
        expect(resolveDefaultChartPlatform('kugou')).toBe('kugou');
        expect(resolveDefaultChartPlatform('qishui')).toBe('qishui');
        expect(resolveDefaultChartPlatform('bodian')).toBe('kuwo');
        expect(resolveDefaultChartPlatform('lx-kw')).toBe('kuwo');
    });

    it('loads QQ Music verified charts (热歌榜/新歌榜/飙升榜/流行指数榜) and preserves ranking order', async () => {
        mocks.requestQq.mockImplementation(async (op: string) => {
            if (op === 'toplist_list') {
                return {
                    code: 0,
                    data: {
                        group: [{
                            groupName: '巅峰榜',
                            toplist: [
                                { topId: 62, title: '飙升榜', period: '2026-11-23', totalNum: 100, frontPicUrl: 'http://y.gtimg.cn/62.jpg', updateTips: '今日更新' },
                                { topId: 26, title: '热歌榜', period: '2026-11-23', totalNum: 300, frontPicUrl: 'http://y.gtimg.cn/26.jpg', updateTips: '每天更新' },
                                { topId: 27, title: '新歌榜', period: '2026-11-23', totalNum: 100, frontPicUrl: 'http://y.gtimg.cn/27.jpg', updateTips: '每天更新' },
                                { topId: 4, title: '流行指数榜', period: '2026-11-23', totalNum: 100, frontPicUrl: 'http://y.gtimg.cn/4.jpg', updateTips: '每天更新' },
                            ],
                        }],
                    },
                };
            }
            return {
                code: 0,
                data: {
                    data: {
                        topId: 26,
                        title: '热歌榜',
                        totalNum: 300,
                        song: [{ songId: 2, rank: 1 }, { songId: 1, rank: 2 }],
                    },
                    songInfoList: [
                        { id: 1, mid: 'm1', name: '第二名', singer: [{ name: 'B' }], album: { name: 'A1', mid: 'a1' }, interval: 180 },
                        { id: 2, mid: 'm2', name: '第一名', singer: [{ name: 'A' }], album: { name: 'A2', mid: 'a2' }, interval: 210 },
                    ],
                },
            };
        });

        const snapshot = await loadPlatformCharts('qq');
        expect(snapshot.status).toBe('ready');
        expect(snapshot.charts.map(c => c.name)).toEqual(['热歌榜', '新歌榜', '飙升榜', '流行指数榜']);
        expect(snapshot.charts[0].coverUrl).toBe('https://y.gtimg.cn/26.jpg');
        expect(parseQqChartId(snapshot.charts[0].collectionId)).toEqual({ kind: 'chart', topId: 26, period: '2026-11-23' });

        const catalog = await getQqChartCatalog();
        expect(catalog.length).toBe(4);
        const tracksPage = await getQqChartTracks(snapshot.charts[0].collectionId, 50, 0);
        expect(tracksPage.items.map((s: SongResult) => s.name)).toEqual(['第一名', '第二名']);
    });

    it('loads NetEase verified charts (热歌榜/新歌榜/飙升榜/原创榜)', async () => {
        mocks.getToplists.mockResolvedValue({
            code: 200,
            list: [
                { id: 19723756, name: '飙升榜', coverImgUrl: 'http://p4.music.126.net/soar.jpg', updateFrequency: '刚刚更新', trackCount: 100 },
                { id: 3779629, name: '新歌榜', coverImgUrl: 'https://p3.music.126.net/new.jpg', updateFrequency: '刚刚更新', trackCount: 100 },
                { id: 3778678, name: '热歌榜', coverImgUrl: 'https://p3.music.126.net/hot.jpg', updateFrequency: '更新17首', trackCount: 200 },
                { id: 2884035, name: '原创榜', coverImgUrl: 'https://p3.music.126.net/orig.jpg', updateFrequency: '每周四更新', trackCount: 99 },
            ],
        });

        const snapshot = await loadPlatformCharts('netease');
        expect(snapshot.status).toBe('ready');
        expect(snapshot.charts.map(c => [c.chartId, c.name])).toEqual([
            ['3778678', '热歌榜'],
            ['3779629', '新歌榜'],
            ['19723756', '飙升榜'],
            ['2884035', '原创榜'],
        ]);
        expect(snapshot.charts[2].coverUrl).toBe('https://p4.music.126.net/soar.jpg');
    });

    it('loads KuGou verified charts (TOP500/飙升榜/短视频热歌榜) via gateway rank_list', async () => {
        mocks.requestKugou.mockResolvedValue({
            status: 1,
            error_code: 0,
            data: {
                info: [
                    { rankid: 6666, rankname: '飙升榜', update_frequency: '每天', imgurl: 'https://imge.kugou.com/6666.png', intro: '飙升简介' },
                    { rankid: 8888, rankname: 'TOP500', update_frequency: '每天', imgurl: 'http://imge.kugou.com/{size}/8888.png', intro: 'TOP500简介' },
                    { rankid: 52144, rankname: '短视频热歌榜', update_frequency: '周一', imgurl: 'https://imge.kugou.com/52144.png', intro: '短视频简介' },
                ],
            },
        });

        const snapshot = await loadPlatformCharts('kugou');
        expect(snapshot.status).toBe('ready');
        expect(snapshot.charts.map(c => [c.collectionId, c.name])).toEqual([
            ['chart:8888', 'TOP500'],
            ['chart:6666', '飙升榜'],
            ['chart:52144', '短视频热歌榜'],
        ]);
        expect(snapshot.charts[0].coverUrl).toBe('https://imge.kugou.com/400/8888.png');
        expect(snapshot.charts[0].collection.providerId).toBe('kugou');
    });

    it('loads Kuwo verified charts (热歌榜/新歌榜/飙升榜) via bodian bang_list bridge', async () => {
        mocks.requestBodian.mockResolvedValue({
            charts: [
                { id: '93', name: '飙升榜', pic: 'https://bodianimgcdn.kuwo.cn/93.jpg', pub: '2026-11-23' },
                { id: '16', name: '热歌榜', pic: 'https://bodianimgcdn.kuwo.cn/16.jpg', pub: '2026-11-23' },
                { id: '17', name: '新歌榜', pic: 'https://bodianimgcdn.kuwo.cn/17.jpg', pub: '2026-11-23' },
            ],
        });

        const snapshot = await loadPlatformCharts('kuwo');
        expect(snapshot.status).toBe('ready');
        expect(snapshot.charts.map(c => [c.collectionId, c.name])).toEqual([
            ['chart:16', '酷我热歌榜'],
            ['chart:17', '酷我新歌榜'],
            ['chart:93', '酷我飙升榜'],
        ]);
        expect(snapshot.charts[0].collection.providerId).toBe('bodian');
    });

    it('reports Qishui as honestly unsupported without faking charts or impacting other platforms', async () => {
        const qishuiSnap = await loadPlatformCharts('qishui');
        expect(qishuiSnap.status).toBe('unsupported');
        expect(qishuiSnap.charts).toEqual([]);
        expect(qishuiSnap.unsupportedReason).toContain('汽水音乐');

        const panel = buildChartsSheetPanel({
            open: true,
            activePlatform: 'qishui',
            currentSnapshot: qishuiSnap,
            isLoading: false,
            refreshing: false,
        });
        expect(panel?.title).toBe('排行榜');
        expect(panel?.subtitle).toBe('发现此刻正在流行的音乐');
        const cardsBlock = panel?.blocks.find(b => b.kind === 'cards');
        expect(cardsBlock && cardsBlock.kind === 'cards' ? cardsBlock.emptyText : '').toContain('未提供官方排行榜接口');
    });

    it('caches ready platform charts, deduplicates concurrent fetches, and falls back to stale cache on refresh error', async () => {
        mocks.getToplists.mockResolvedValue({
            code: 200,
            list: [{ id: 3778678, name: '热歌榜', coverImgUrl: 'https://p3.music.126.net/hot.jpg' }],
        });

        const [a, b] = await Promise.all([loadPlatformCharts('netease'), loadPlatformCharts('netease')]);
        expect(a.charts).toHaveLength(1);
        expect(b.charts).toHaveLength(1);
        expect(mocks.getToplists).toHaveBeenCalledTimes(1);

        const cached = await loadPlatformCharts('netease');
        expect(cached.fromCache).toBe(true);
        expect(mocks.getToplists).toHaveBeenCalledTimes(1);

        mocks.getToplists.mockRejectedValueOnce(new OnlineProviderError('timeout', 'NetEase timeout', 'netease'));
        const refreshed = await loadPlatformCharts('netease', { refresh: true });
        expect(refreshed.status).toBe('stale');
        expect(refreshed.charts).toHaveLength(1);
        expect(refreshed.errorMessage).toContain('缓存');
    });

    it('aborts cleanly via AbortSignal during rapid platform switch', async () => {
        mocks.requestKugou.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve({ data: { info: [] } }), 50)));
        const ac = new AbortController();
        const pending = loadPlatformCharts('kugou', { signal: ac.signal });
        ac.abort();
        await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('verifies bodian bridge bang_tracks pagination (0-based pn), song_duration parsing, and invalid envelope handling', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: true,
            status: 200,
            text: async () => JSON.stringify({
                name: '酷我热歌榜',
                pic: 'http://img1.kuwo.cn/hot.jpg',
                pub: '2026-11-23',
                num: '100',
                musiclist: [
                    { id: '668801544', name: '第一首歌', artist: '歌手甲', artistid: '10', album: '专辑', albumid: '20', duration: '10', song_duration: '189', online: '1' },
                ],
            }),
        });
        vi.stubGlobal('fetch', fetchMock);
        const { handleBodianRequest } = await import('@/nativeBridge/api/bodian.js');
        const okRes = await handleBodianRequest('bang_tracks', { id: '16', limit: 20, offset: 20 });
        expect(okRes.ok).toBe(true);
        expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('pn=1&rn=20'), expect.anything());
        if (okRes.ok && 'data' in okRes) {
            const list = (okRes.data as any).list;
            expect(list[0].duration).toBe(189);
            expect(list[0].rank).toBe(21);
        }

        fetchMock.mockResolvedValueOnce({
            ok: true,
            status: 200,
            text: async () => "ks_data={'result':'error','message':'no bangid'}",
        });
        const errRes = await handleBodianRequest('bang_tracks', { id: '16', limit: 20, offset: 0 });
        expect(errRes.ok).toBe(false);
    });
});
