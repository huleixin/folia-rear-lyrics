// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NativePanelModel } from '@/types/nativePanels';
import type { SongResult } from '@/types';

const captured = vi.hoisted(() => ({
    panel: null as NativePanelModel | null,
    onAction: null as ((id: string, payload?: { text?: string }) => void) | null,
    requestKugou: vi.fn(),
    requestBodian: vi.fn(),
    cacheAudioTrack: vi.fn(),
    cacheAudioPlaylist: vi.fn(),
    toggleFavoriteSong: vi.fn().mockResolvedValue(true),
    setStatusMessage: vi.fn(),
    isSongLiked: vi.fn(() => false),
}));

vi.mock('@/services/onlineMusic/kugouTransport', () => ({
    requestKugou: (...args: unknown[]) => captured.requestKugou(...args),
    getKugouTransportAvailability: () => ({ configured: true }),
    resetKugouSessionCache: vi.fn(),
    getKugouUserId: () => '',
    getKugouCookieHeader: () => '',
    setKugouCookieHeader: vi.fn(),
    clearKugouCookieHeader: vi.fn(),
    KUGOU_OPERATIONS: [],
}));

vi.mock('@/services/onlineMusic/bodianTransport', () => ({
    requestBodian: (...args: unknown[]) => captured.requestBodian(...args),
    getBodianTransportAvailability: () => ({ configured: true }),
}));

vi.mock('@/components/shared/OperationPanel', () => ({
    default: ({ panel, onAction }: { panel: NativePanelModel | null; onAction: (id: string, payload?: { text?: string }) => void }) => {
        captured.panel = panel;
        captured.onAction = onAction;
        return null;
    },
}));

vi.mock('@/services/audioPlaylistCache', () => ({
    cacheAudioTrack: (...args: unknown[]) => captured.cacheAudioTrack(...args),
    cacheAudioPlaylist: (...args: unknown[]) => captured.cacheAudioPlaylist(...args),
}));

vi.mock('@/services/library/songActions', () => ({
    canFavoriteSong: (song: SongResult) => song.sourceRef?.kind === 'online',
    toggleFavoriteSong: (...args: unknown[]) => captured.toggleFavoriteSong(...args),
}));

vi.mock('@/services/onlineMusic/omni', () => ({
    omni: {
        isSongLiked: () => captured.isSongLiked(),
        canLikeSong: () => true,
        getProviderLabel: (id: string) => id,
    },
}));

vi.mock('@/stores/useStatusMessageStore', () => ({
    setStatusMessage: (...args: unknown[]) => captured.setStatusMessage(...args),
}));

vi.mock('@/platform/runtime', () => ({
    isCapacitorAndroid: () => true,
}));

vi.mock('react-i18next', async original => ({
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t: (key: string) => key }),
}));

import { kugouProvider } from '@/services/onlineMusic/kugouProvider';
import { bodianCatalog } from '@/services/onlineMusic/bodianCatalog';
import MobileCollectionMenu from '@/library/suites/mobile/MobileCollectionMenu';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe('Chart track loading & collection menu operations', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        captured.panel = null;
        captured.onAction = null;
        captured.isSongLiked.mockReturnValue(false);
    });

    it('loads KuGou chart tracks in authentic rank order without reversing pages', async () => {
        captured.requestKugou.mockResolvedValue({
            status: 1,
            error_code: 0,
            data: {
                total: 2,
                info: [
                    { hash: 'HASH1', songname: '榜单第一名', authors: [{ author_name: '歌手1', author_id: '1' }], album_id: '10', album_audio_id: '100', duration: 200 },
                    { hash: 'HASH2', songname: '榜单第二名', authors: [{ author_name: '歌手2', author_id: '2' }], album_id: '11', album_audio_id: '101', duration: 210 },
                ],
            },
        });

        const page = await kugouProvider.catalog!.getPlaylistTracks!('chart:8888', 50, 0);
        expect(captured.requestKugou).toHaveBeenCalledWith('rank_song', { rankid: '8888', page: 1, pagesize: 50 });
        expect(page.items.map(s => s.name)).toEqual(['榜单第一名', '榜单第二名']);
        expect(page.items[0].sourceRef).toMatchObject({ kind: 'online', providerId: 'kugou', mediaId: 'HASH1' });
        expect(page.items[0].durationMs).toBe(200_000);
    });

    it('loads Kuwo chart tracks via bodianCatalog bang_tracks preserving bodian playback mapping', async () => {
        captured.requestBodian.mockResolvedValue({
            total: 100,
            list: [
                { id: '668801544', songName: '酷我榜首', artist: '赵本山', artistId: '4065', album: '专辑A', albumId: '107468365', albumPic: 'https://img4.kuwo.cn/a.jpg', duration: 189, rank: 1 },
                { id: '624683929', songName: '酷我第二', artist: '万海东', artistId: '2', album: '专辑B', albumId: '97652689', albumPic: '', duration: 215, rank: 2 },
            ],
            bodianPagination: { nextOffset: 50, hasMore: true },
        });

        const page = await bodianCatalog.getPlaylistTracks!('chart:16', 50, 0);
        expect(captured.requestBodian).toHaveBeenCalledWith('bang_tracks', { id: '16', limit: 50, offset: 0 });
        expect(page.items.map(s => s.name)).toEqual(['酷我榜首', '酷我第二']);
        expect(page.items[0].sourceRef).toMatchObject({ kind: 'online', providerId: 'bodian', mediaId: '668801544' });
        expect(page.items[0].durationMs).toBe(189_000);
    });

    it('renders online track favorite + offline cache + collection refresh actions in MobileCollectionMenu', async () => {
        const song: SongResult = {
            id: '1973665667',
            name: '海屿你',
            artists: [{ id: 1, name: '马也_Crabbit' }],
            album: { id: 2, name: '单曲' },
            durationMs: 240_000,
            sourceRef: { kind: 'online', providerId: 'netease', mediaId: '1973665667' },
        };
        const reloadMock = vi.fn();
        const model: any = {
            snapshot: { tracks: [song] },
            view: { displayTracks: [song] },
            actions: {
                enqueueScope: vi.fn(),
                enqueueTrack: vi.fn(),
                reload: reloadMock,
                capabilities: {
                    reload: { supported: true, enabled: true },
                    scope: { supported: true, enabled: true },
                },
            },
            mutations: {
                availablePlaylists: [],
                pendingEntryKeys: [],
                capabilities: {
                    addToPlaylist: { supported: false, enabled: false },
                    createPlaylist: { supported: false, enabled: false },
                    matchSong: { supported: false, enabled: false },
                    removeEntry: { supported: false, enabled: false },
                    rename: { supported: false, enabled: false },
                    deleteCollection: { supported: false, enabled: false },
                    resyncFolder: { supported: false, enabled: false },
                    resyncAllFolders: { supported: false, enabled: false },
                    exportPlaylist: { supported: false, enabled: false },
                    editEntity: { supported: false, enabled: false },
                    organizeSongInfo: { supported: false, enabled: false },
                    dailyDate: { supported: false, enabled: false },
                    editCollection: { supported: false, enabled: false },
                    subscribe: { supported: true, enabled: true },
                },
            },
            playlistSort: { supported: false, field: 'default', direction: 'asc', actions: { setField: vi.fn(), setDirection: vi.fn() } },
        };
        const container = document.createElement('div');
        const root = createRoot(container);

        act(() => {
            root.render(React.createElement(MobileCollectionMenu, {
                props: {
                    collection: { source: 'online', providerId: 'netease', type: 'playlist', id: '3778678' },
                    collectionKey: 'online:netease:playlist:3778678',
                    onAddToQueue: vi.fn(),
                    onOpenAlbum: vi.fn(),
                    onOpenArtist: vi.fn(),
                } as any,
                model,
                target: { song, index: 0, entryKey: 'online:netease:1973665667' },
                onClose: vi.fn(),
            }));
        });

        const trackBlock = captured.panel?.blocks.find(b => b.kind === 'actions' && b.id === 'track-actions');
        const rowIds = trackBlock && trackBlock.kind === 'actions' ? trackBlock.items.map(i => i.id) : [];
        expect(rowIds).toContain('favoriteTrack');
        expect(rowIds).toContain('cacheTrack');
        expect(rowIds).toContain('enqueue');

        await act(async () => {
            captured.onAction?.('favoriteTrack');
        });
        expect(captured.toggleFavoriteSong).toHaveBeenCalledWith(song);

        act(() => {
            captured.onAction?.('cacheTrack');
        });
        expect(captured.cacheAudioTrack).toHaveBeenCalledWith(song);

        act(() => {
            root.render(React.createElement(MobileCollectionMenu, {
                props: {
                    collection: { source: 'online', providerId: 'netease', type: 'playlist', id: '3778678' },
                    collectionKey: 'online:netease:playlist:3778678',
                    onAddToQueue: vi.fn(),
                    onOpenAlbum: vi.fn(),
                    onOpenArtist: vi.fn(),
                } as any,
                model,
                target: 'collection',
                onClose: vi.fn(),
            }));
        });

        const colBlock = captured.panel?.blocks.find(b => b.kind === 'actions' && b.id === 'collection-primary');
        const colIds = colBlock && colBlock.kind === 'actions' ? colBlock.items.map(i => i.id) : [];
        expect(colIds).toContain('refresh');
        act(() => {
            captured.onAction?.('refresh');
        });
        expect(reloadMock).toHaveBeenCalledTimes(1);
        act(() => { root.unmount(); });
    });
});
