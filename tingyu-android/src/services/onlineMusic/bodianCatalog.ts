import type { MediaId, OnlineCatalogProvider, ProviderCollection } from '../../types/onlineMusic';
import { bodianPage, normalizeBodianCollection, normalizeBodianSong } from './bodianNormalize';
import { requestBodian } from './bodianTransport';
import type { BodianOperation } from './bodianTransport';

// src/services/onlineMusic/bodianCatalog.ts

export async function bodianSongPage(operation: BodianOperation, id: MediaId, limit: number, offset: number, source?: number) {
    // The phone bridge translates offsets into numbered pages and accepts at most 100 rows.
    const requestLimit = Math.min(100, Math.max(1, limit));
    const data = await requestBodian<any>(operation, { id, limit: requestLimit, offset, source });
    const raw = data.resultList ?? data.list;
    if (!Array.isArray(raw)) throw new Error('Bodian song page is missing its list');
    return bodianPage(raw.map(normalizeBodianSong), data.total, offset, requestLimit, data.bodianPagination);
}

const parseBodianChartId = (id: MediaId): string | null => {
    const match = String(id ?? '').match(/^chart:(\d{1,10})$/);
    return match ? match[1] : null;
};

export const bodianCatalog: OnlineCatalogProvider = {
    canResolveSongCatalogRefs: song => song.sourceRef?.kind === 'online' && song.sourceRef.providerId === 'bodian',
    resolveSongCatalogRefs: async song => song,
    async getPlaylistTracks(id, limit, offset, collection) {
        const chartId = parseBodianChartId(id);
        if (chartId) {
            const data = await requestBodian<any>('bang_tracks', { id: chartId, limit, offset });
            const raw = Array.isArray(data?.list) ? data.list : [];
            return bodianPage(raw.map(normalizeBodianSong), data.total, offset, limit, data.bodianPagination);
        }
        const discoverIndex = collection?.providerData?.discoverIndex;
        if (typeof discoverIndex === 'number') {
            const data = await requestBodian<any>('ai_playlist_detail', { index: discoverIndex });
            const raw = Array.isArray(data.musicList) ? data.musicList : [];
            const items = raw.slice(offset, offset + limit).map(normalizeBodianSong);
            return bodianPage(items, raw.length, offset, limit);
        }
        return bodianSongPage('playlist_tracks', id, limit, offset, Number(collection?.providerData?.source ?? 4));
    },
    async getPlaylistDetail(id, collection) {
        const chartId = parseBodianChartId(id);
        if (chartId) {
            if (collection && collection.providerId === 'bodian' && collection.id === id) return collection;
            const listData = await requestBodian<{ charts?: any[] }>('bang_list', {});
            const found = listData.charts?.find(c => String(c.id) === chartId);
            if (found) {
                return {
                    providerId: 'bodian',
                    id: String(id),
                    type: 'playlist',
                    name: String(found.name || `酷我排行榜 #${chartId}`),
                    ...(found.pic ? { coverUrl: String(found.pic) } : {}),
                    description: found.pub ? `更新日期：${found.pub}` : '',
                    isOwned: false,
                    providerData: { source: 4, chartId, ...(found.pub ? { pub: found.pub } : {}) },
                };
            }
            const detail = await requestBodian<any>('bang_tracks', { id: chartId, limit: 1, offset: 0 });
            return {
                providerId: 'bodian',
                id: String(id),
                type: 'playlist',
                name: String(detail?.name || `酷我排行榜 #${chartId}`),
                ...(detail?.pic ? { coverUrl: String(detail.pic) } : {}),
                description: String(detail?.info || ''),
                ...(typeof detail?.total === 'number' ? { trackCount: detail.total } : {}),
                isOwned: false,
                providerData: { source: 4, chartId, ...(detail?.pub ? { pub: detail.pub } : {}) },
            };
        }
        if (typeof collection?.providerData?.discoverIndex === 'number') return collection;
        return normalizeBodianCollection(await requestBodian('playlist_detail', { id, source: Number(collection?.providerData?.source ?? 4) }));
    },
    getAlbumTracks: (id, limit = 50, offset = 0) => bodianSongPage('album_tracks', id, limit, offset),
    async getAlbumDetail(id) {
        const data = await requestBodian<any>('album_detail', { id });
        return normalizeBodianCollection(data.albumInfo, 'album');
    },
    async getArtistDetail(id) {
        const data = await requestBodian<any>('artist_detail', { id });
        return normalizeBodianCollection(data.artistInfo, 'artist');
    },
    getArtistSongs: (id, limit, offset) => bodianSongPage('artist_songs', id, limit, offset),
    async getArtistAlbums(id, limit, offset) {
        const data = await requestBodian<any>('artist_albums', { id, limit, offset });
        return bodianPage<ProviderCollection>(data.resultList.map((item: unknown) => normalizeBodianCollection(item, 'album')), data.total, offset, limit, data.bodianPagination);
    },
};
