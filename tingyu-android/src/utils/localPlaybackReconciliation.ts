import type { LocalSong, SongResult } from '../types';
import { isLocalPlaybackSong } from './appPlaybackGuards';
import { buildLocalQueue, type LocalLibraryDisplayCatalog } from '../services/playbackAdapters';

// src/utils/localPlaybackReconciliation.ts
// Retain intentional queue repeats; collapse only repeats introduced by identity merging.
export function createLocalPlaybackReconciler(songs: LocalSong[], redirects: Array<{ id: string; songId: string }>, catalog: LocalLibraryDisplayCatalog) {
    const songsById = new Map(songs.map(song => [song.id, song]));
    const canonicalIds = new Map(redirects.map(row => [row.id, row.songId]));
    const record = (song: SongResult) => isLocalPlaybackSong(song) ? songsById.get(canonicalIds.get(song.localRef.songId) || song.localRef.songId) : undefined;
    const rebuild = (snapshot: SongResult): SongResult | null => {
        if (!isLocalPlaybackSong(snapshot)) return snapshot;
        const song = record(snapshot);
        return song && !song.removedAt && !song.excludedFolderPaths?.length ? buildLocalQueue([song], undefined, catalog)[0] || null : null;
    };
    const queue = (previous: SongResult[]): SongResult[] => {
        const occurrences = new Map<string, number>();
        const emitted = new Map<string, number>();
        return previous.flatMap(snapshot => {
            const next = rebuild(snapshot);
            if (!next) return [];
            if (isLocalPlaybackSong(snapshot) && isLocalPlaybackSong(next)) {
                const count = (occurrences.get(snapshot.localRef.songId) || 0) + 1;
                occurrences.set(snapshot.localRef.songId, count);
                if (count <= (emitted.get(next.localRef.songId) || 0)) return [];
                emitted.set(next.localRef.songId, count);
            }
            return [next];
        });
    };
    return { record, rebuild, queue };
}
