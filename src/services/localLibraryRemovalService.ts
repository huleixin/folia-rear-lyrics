import type { LocalSong } from '../types';
import { appDatabase } from './appDatabase';
import { repairLocalSongIdentities } from './localLibraryIdentityRepository';
import { normalizeIdentityPath, songMatchesFolder } from '../utils/localSongIdentity';

// src/services/localLibraryRemovalService.ts
// Reversible removals retain files, assignments, playlists, favorites and play history.
export function notifyLocalLibraryMutation(): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event('folia-local-music-updated'));
    window.dispatchEvent(new Event('folia-local-play-history-updated'));
}
export async function removeLibrarySongs(ids: string[]): Promise<void> {
    await repairLocalSongIdentities();
    await appDatabase.transaction('rw', appDatabase.local_music, appDatabase.local_song_redirects, async () => {
        const redirects = await appDatabase.local_song_redirects.bulkGet(ids);
        const canonical = [...new Set(ids.map((id, index) => redirects[index]?.songId || id))];
        await appDatabase.local_music.where('id').anyOf(canonical).modify({ removedAt: Date.now() });
    });
    notifyLocalLibraryMutation();
}
export async function removeLibraryFolders(paths: string[]): Promise<void> {
    const selected = [...new Set(paths.map(path => normalizeIdentityPath(path)).filter(Boolean))];
    if (!selected.length) return;
    await repairLocalSongIdentities();
    await appDatabase.transaction('rw', appDatabase.local_music, appDatabase.local_library_exclusions, async () => {
        await appDatabase.local_library_exclusions.bulkPut(selected.map(path => ({ path, removedAt: Date.now() })));
        const rules = (await appDatabase.local_library_exclusions.toArray()).map(rule => rule.path);
        await appDatabase.local_music.toCollection().modify(song => {
            song.excludedFolderPaths = rules.filter(path => songMatchesFolder(song, path));
        });
    });
    notifyLocalLibraryMutation();
}
export async function getRemovedLibraryItems(): Promise<{
    songs: LocalSong[]; folders: Array<{ path: string; removedAt: number; count: number }>;
}> {
    await repairLocalSongIdentities();
    const [songs, rules] = await Promise.all([appDatabase.local_music.toArray(), appDatabase.local_library_exclusions.toArray()]);
    return { songs: songs.filter(song => Boolean(song.removedAt)),
        folders: rules.map(rule => ({ ...rule, count: songs.filter(song => songMatchesFolder(song, rule.path)).length })) };
}
export async function restoreLibraryItems(ids: string[], paths: string[]): Promise<void> {
    await repairLocalSongIdentities();
    await appDatabase.transaction('rw', appDatabase.local_music, appDatabase.local_song_redirects, appDatabase.local_library_exclusions, async () => {
        await appDatabase.local_library_exclusions.bulkDelete(paths.map(normalizeIdentityPath));
        const rules = (await appDatabase.local_library_exclusions.toArray()).map(rule => rule.path);
        const redirects = await appDatabase.local_song_redirects.bulkGet(ids);
        const selected = new Set(ids.map((id, index) => redirects[index]?.songId || id));
        await appDatabase.local_music.toCollection().modify(song => {
            if (selected.has(song.id)) delete song.removedAt;
            if (selected.has(song.id) || paths.some(path => songMatchesFolder(song, path))) {
                song.scanHidden = false;
                delete song.scanHiddenReasons;
            }
            song.excludedFolderPaths = rules.filter(path => songMatchesFolder(song, path));
        });
    });
    notifyLocalLibraryMutation();
}
