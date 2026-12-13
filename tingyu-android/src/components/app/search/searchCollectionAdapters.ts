import type { SongResult, UnifiedSong } from '../../../types';
import type { MediaId } from '../../../types/onlineMusic';
import type { GridViewCollectionDescriptor } from '../home/gridViewCollectionAdapters';
import { getPlaybackSourceRef, resolveNavidromePlaybackCarrier } from '../../../utils/appPlaybackGuards';
import { resolveTrackAlbumLink, resolveTrackArtistLinks } from '../../../library/core/model/trackLinks';
import { canResolveSongCatalogRef, resolveSongCatalogRef } from '../../../services/onlineMusic/catalogRefs';
import { getSongCoverUrl } from '../../../services/onlineMusic/songMetadata';

// src/components/app/search/searchCollectionAdapters.ts

export function songDetailOptions(song: SongResult) {
    const track = song as UnifiedSong;
    const album = resolveTrackAlbumLink(song, canResolveSongCatalogRef);
    const artists = resolveTrackArtistLinks(song, canResolveSongCatalogRef);
    return [
        ...(album ? [{ row: { id: 'openAlbum', label: '查看专辑', icon: 'disc-2' },
            resolve: () => createSearchAlbumCollection(track, album.album.name, album.album.id, album.album.entityId) }] : []),
        ...artists.flatMap(({ artist, targetId }, index) => targetId === undefined ? [] : [{
            row: { id: 'openArtist:' + index, label: '查看歌手 · ' + artist.name, icon: 'user-round' },
            resolve: () => createSearchArtistCollection(track, artist.name, artist.id, artist.entityId),
        }]),
    ];
}

const getTrackCoverUrl = (track: UnifiedSong) => getSongCoverUrl(track);

export const createSearchArtistCollection = (
    track: UnifiedSong,
    artistName: string,
    artistId?: MediaId,
    entityId?: string,
): Promise<GridViewCollectionDescriptor | null> => {
    const coverUrl = getTrackCoverUrl(track);
    const sourceRef = getPlaybackSourceRef(track);

    if (sourceRef.kind === 'local') {
        const songId = track.localRef?.songId ?? sourceRef.mediaId;
        if (!songId || !entityId) return Promise.resolve(null);
        return Promise.resolve({
            source: 'local',
            id: entityId,
            entityId,
            name: artistName,
            type: 'artist',
            coverUrl,
            songIds: [songId],
        });
    }

    if (sourceRef.kind === 'navidrome') {
        const navidromeArtistId = resolveNavidromePlaybackCarrier(track)?.navidromeData?.artistId ?? track.navidromeData?.artistId;
        if (track.artists?.[0]?.name !== artistName) return Promise.resolve(null);
        if (!navidromeArtistId) return Promise.resolve(null);
        return Promise.resolve({
            source: 'navidrome',
            id: navidromeArtistId,
            name: artistName,
            type: 'artist',
            coverUrl,
        });
    }

    if (sourceRef.kind !== 'online') return Promise.resolve(null);
    const matches = track.artists?.filter(artist => artist.id === artistId && artist.name === artistName);
    if (matches && matches.length > 1) return Promise.resolve(null);
    const metadata = matches?.[0];
    return resolveSongCatalogRef(track, 'artist', metadata ?? {
        id: artistId ?? '',
        name: artistName,
        ...(entityId ? { entityId } : {}),
    }).then(ref => ref ? ({
        source: 'online' as const,
        providerId: ref.providerId,
        id: ref.id,
        name: artistName,
        type: 'artist',
        coverUrl,
    }) : null);
};

export const createSearchAlbumCollection = (
    track: UnifiedSong,
    albumName: string,
    albumId?: MediaId,
    entityId?: string,
): Promise<GridViewCollectionDescriptor | null> => {
    const coverUrl = getTrackCoverUrl(track);
    const sourceRef = getPlaybackSourceRef(track);

    if (sourceRef.kind === 'local') {
        const songId = track.localRef?.songId ?? sourceRef.mediaId;
        if (!songId || !entityId) return Promise.resolve(null);
        return Promise.resolve({
            source: 'local',
            id: entityId,
            entityId,
            name: albumName,
            type: 'album',
            coverUrl,
            songIds: [songId],
        });
    }

    if (sourceRef.kind === 'navidrome') {
        const navidromeAlbumId = resolveNavidromePlaybackCarrier(track)?.navidromeData?.albumId ?? track.navidromeData?.albumId;
        if (!navidromeAlbumId) return Promise.resolve(null);
        return Promise.resolve({
            source: 'navidrome',
            id: navidromeAlbumId,
            name: albumName,
            type: 'album',
            coverUrl,
        });
    }

    if (sourceRef.kind !== 'online') return Promise.resolve(null);
    const metadata = track.album?.id === albumId && track.album?.name === albumName ? track.album : undefined;
    return resolveSongCatalogRef(track, 'album', metadata ?? {
        id: albumId ?? '',
        name: albumName,
        coverUrl,
        ...(entityId ? { entityId } : {}),
    }).then(ref => ref ? ({
        source: 'online' as const,
        providerId: ref.providerId,
        id: ref.id,
        name: albumName,
        type: 'album',
        coverUrl,
    }) : null);
};
