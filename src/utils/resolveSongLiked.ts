import { omni } from '../services/onlineMusic/omni';
import { resolveOptimisticFavorite } from '../services/library/optimisticFavorites';
import type { SongResult } from '../types';
import { isLocalPlaybackSong, isNavidromePlaybackSong, resolveNavidromePlaybackCarrier } from './appPlaybackGuards';

// src/utils/resolveSongLiked.ts
//
// One boolean over three unrelated backends. Local files answer from disk, Navidrome from its own
// starred set keyed by the carrier's id, and everything else from the active provider's set.
//
// Written down once because the player panel and the Electron remote bridge both need it and had
// grown identical copies inline - which is how the two surfaces would eventually disagree.

type SongLikedSources = {
    isLocalSongLiked: (song: SongResult) => boolean;
    starredNavidromeSongIds: Set<string>;
    likedSongIds: Set<string | number>;
};

export const resolveSongLiked = (
    song: SongResult | null,
    { isLocalSongLiked, starredNavidromeSongIds, likedSongIds }: SongLikedSources,
): boolean => {
    if (!song) {
        return false;
    }
    let baseLiked = false;
    if (isLocalPlaybackSong(song)) {
        baseLiked = isLocalSongLiked(song);
    } else if (isNavidromePlaybackSong(song)) {
        const navidromeSong = resolveNavidromePlaybackCarrier(song);
        baseLiked = navidromeSong ? starredNavidromeSongIds.has(navidromeSong.navidromeData.id) : false;
    } else {
        baseLiked = omni.isSongLiked(song, likedSongIds);
    }
    return resolveOptimisticFavorite(song, baseLiked);
};
