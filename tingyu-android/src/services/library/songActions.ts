import type { SongResult } from '../../types';
import { getPlaybackSourceRef, getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { omni } from '../onlineMusic/omni';
import { providerSearchScopeKey } from '../onlineMusic/providerResourceScope';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import { getNavidromeConfig, navidromeApi } from '../navidromeService';
import { getFavoriteLocalPlaylist, setLocalSongIdFavorite, addLocalSongIdsToPlaylist, createLocalPlaylistWithSongIds, resolveCanonicalLocalSongId } from '../localPlaylistService';
import { useLibraryStore, setStarredNavidromeSongIds } from '../../stores/useLibraryStore';
import {
    beginOptimisticFavorite,
    finishOptimisticFavorite,
    getFavoriteTrackKey,
    getOptimisticFavoriteOverride,
    isLatestOptimisticFavorite,
    runSerializedFavoriteMutation,
} from './optimisticFavorites';
import { resolveNavidromePlaybackCarrier } from '../../utils/appPlaybackGuards';
import { LOCAL_MUSIC_UPDATED_EVENT } from '../localMusicService';
import { getLocalSongs } from '../db';
import { accountActionEpoch, captureAccountAction } from '../onlineMusic/accountActionScope';
import { recordDiscoveryFeedback } from '../discovery/preferences';
import { notifyCollectionChanged } from './collectionChanges';

// src/services/library/songActions.ts
export type SongActionTarget = { song: SongResult; scope: string; assertAccount: () => void };
const sourceId = (song: SongResult) => {
    const source = getPlaybackSourceRef(song);
    return source.kind === 'online' ? source.providerId : source.kind;
};
export const captureSongAction = (song: SongResult): SongActionTarget => ({ song, scope: providerSearchScopeKey([sourceId(song)]), assertAccount: captureAccountAction(sourceId(song)) });
export function assertSongAction(target: SongActionTarget): void {
    target.assertAccount();
    if (target.scope !== providerSearchScopeKey([sourceId(target.song)])) throw new Error('Song account changed; reopen the action');
    const source = getPlaybackSourceRef(target.song);
    if (source.kind === 'online') {
        const account = useOnlineProviderAccountStore.getState().accounts[source.providerId];
        if (account?.status !== 'authenticated' || account.hydration !== 'ready') throw new Error('Song account is not ready');
    }
}
const notifyLocal = () => window.dispatchEvent(new Event(LOCAL_MUSIC_UPDATED_EVENT));
export const canFavoriteSong = (song: SongResult) => {
    const kind = getPlaybackSourceRef(song).kind;
    return kind === 'local' || kind === 'navidrome' || omni.canLikeSong(song);
};

export function toggleFavoriteSong(
    song: SongResult,
    options?: { currentLiked?: boolean },
): Promise<boolean> {
    const target = captureSongAction(song);
    assertSongAction(target);
    const source = getPlaybackSourceRef(song);
    if (!canFavoriteSong(song)) {
        return Promise.reject(new Error('This song does not support favorite actions'));
    }
    if (source.kind === 'navidrome' && !getNavidromeConfig()) {
        return Promise.reject(new Error('Music server is unavailable'));
    }
    const favKey = getFavoriteTrackKey(song);
    const override = getOptimisticFavoriteOverride(song);
    let knownCurrent: boolean | undefined = options?.currentLiked ?? override;
    if (knownCurrent === undefined) {
        if (source.kind === 'navidrome') {
            const songId = resolveNavidromePlaybackCarrier(song)?.navidromeData.id ?? String(source.mediaId);
            knownCurrent = useLibraryStore.getState().starredNavidromeSongIds.has(songId);
        } else if (source.kind === 'online') {
            knownCurrent = omni.isSongLiked(song);
        }
    }
    const optimisticLiked = knownCurrent !== undefined ? !knownCurrent : undefined;
    const token = optimisticLiked !== undefined ? beginOptimisticFavorite(favKey, optimisticLiked) : 0;

    return runSerializedFavoriteMutation(favKey, async () => {
        try {
            const liked = await performToggleFavorite(song, target, optimisticLiked);
            if (token) finishOptimisticFavorite(favKey, token);
            return liked;
        } catch (error) {
            if (token) finishOptimisticFavorite(favKey, token);
            if (token && !isLatestOptimisticFavorite(favKey, token)) {
                // Keep quiet only for state cleanup; caller still handles thrown error if needed.
            }
            throw error;
        }
    });
}
async function performToggleFavorite(
    song: SongResult,
    target: SongActionTarget = captureSongAction(song),
    forcedLiked?: boolean,
): Promise<boolean> {
    assertSongAction(target);
    const source = getPlaybackSourceRef(song);
    let liked: boolean;
    if (source.kind === 'local') {
        const favorites = await getFavoriteLocalPlaylist();
        const id = resolveCanonicalLocalSongId(String(source.mediaId), await getLocalSongs());
        liked = forcedLiked !== undefined ? forcedLiked : !favorites.songIds.includes(id);
        if (!await setLocalSongIdFavorite(id, liked)) throw new Error('Local favorite was not saved');
        notifyLocal();
    } else if (source.kind === 'navidrome') {
        const config = getNavidromeConfig();
        if (!config) throw new Error('Music server is unavailable');
        const songId = resolveNavidromePlaybackCarrier(song)?.navidromeData.id ?? String(source.mediaId);
        const currentStarred = useLibraryStore.getState().starredNavidromeSongIds.has(songId);
        liked = forcedLiked !== undefined ? forcedLiked : !currentStarred;
        const ok = liked ? await navidromeApi.star(config, songId) : await navidromeApi.unstar(config, songId);
        if (!ok) throw new Error('Server favorite update failed');
        assertSongAction(target);
        setStarredNavidromeSongIds(prev => {
            const next = new Set(prev);
            if (liked) next.add(songId);
            else next.delete(songId);
            return next;
        });
    } else {
        liked = forcedLiked !== undefined ? forcedLiked : !omni.isSongLiked(song);
        await omni.likeSong(song, liked);
        assertSongAction(target);
    }
    recordDiscoveryFeedback(song, liked ? 'like' : 'unlike');
    return liked;
}
export function targetPlaylists(target: SongActionTarget) {
    assertSongAction(target);
    const source = getPlaybackSourceRef(target.song);
    return source.kind === 'online' ? omni.getPlaylistsForSong(target.song).filter(item => item.providerId === source.providerId) : [];
}
/** Selection is resolved again against the current account and permissions immediately before writing. */
export async function addTargetToPlaylist(target: SongActionTarget, playlistId: string): Promise<void> {
    assertSongAction(target);
    const source = getPlaybackSourceRef(target.song);
    if (source.kind === 'local') {
        const id = resolveCanonicalLocalSongId(String(source.mediaId), await getLocalSongs());
        if (!await addLocalSongIdsToPlaylist(playlistId, [id])) throw new Error('Local playlist was not saved');
        notifyLocal();
    } else if (source.kind === 'online') {
        const playlist = targetPlaylists(target).find(item => String(item.id) === playlistId);
        if (!playlist) throw new Error('Selected playlist is unavailable');
        await omni.addSongToPlaylist(target.song, playlist);
        assertSongAction(target);
    } else if (source.kind === 'navidrome') {
        const config = getNavidromeConfig();
        if (!config) throw new Error('Music server is unavailable');
        const playlist = await navidromeApi.getPlaylist(config, playlistId);
        assertSongAction(target);
        if (!playlist || playlist.owner !== config.username) throw new Error('Selected playlist is not editable');
        if (!await navidromeApi.updatePlaylist(config, playlistId, { songIdsToAdd: [String(source.mediaId)] })) throw new Error('Playlist update failed');
        assertSongAction(target);
        notifyCollectionChanged({ providerId: 'navidrome', collectionId: playlistId });
    } else throw new Error('This song does not support playlist actions');
    recordDiscoveryFeedback(target.song, 'playlist');
}
export async function createTargetPlaylist(target: SongActionTarget, name: string): Promise<string> {
    assertSongAction(target);
    const source = getPlaybackSourceRef(target.song);
    if (source.kind === 'local') {
        const id = resolveCanonicalLocalSongId(String(source.mediaId), await getLocalSongs());
        const created = await createLocalPlaylistWithSongIds(name, [id]);
        notifyLocal(); recordDiscoveryFeedback(target.song, 'playlist');
        return created.name;
    }
    if (source.kind === 'navidrome') {
        const config = getNavidromeConfig();
        if (!config) throw new Error('Music server is unavailable');
        const created = await navidromeApi.createPlaylist(config, name, [String(source.mediaId)]);
        assertSongAction(target);
        if (!created) throw new Error('Playlist creation failed');
        notifyCollectionChanged({ providerId: 'navidrome' });
        recordDiscoveryFeedback(target.song, 'playlist');
        return created.name;
    }
    throw new Error('This source does not support creating playlists here');
}
