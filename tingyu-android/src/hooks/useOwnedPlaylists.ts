import { useEffect, useSyncExternalStore } from 'react';
import type { OwnedPlaylist } from '../types/ownedPlaylists';
import { watchOwnedPlaylistSourceCounts, watchOwnedPlaylists } from '../services/ownedPlaylistService';
import { LibrarySnapshotResource } from '../library/core/services/librarySnapshot';
import type { Observable } from 'dexie';

// Keep one observer per durable table, regardless of Android page mounts.
const emptyPlaylists: OwnedPlaylist[] = [];
const emptyCounts: Record<string, number> = {};
// The playlist service advances updatedAt on every edit, including cover changes.
const playlists = watchDirectory<OwnedPlaylist[]>(watchOwnedPlaylists, (a, b) => a.length === b.length && a.every((item, i) =>
    item.id === b[i].id && item.updatedAt === b[i].updatedAt));
const counts = watchDirectory<Record<string, number>>(watchOwnedPlaylistSourceCounts, (a, b) => Object.keys(a).length === Object.keys(b).length
    && Object.keys(a).every(id => a[id] === b[id]));

function watchDirectory<T>(watch: () => Observable<T>,
    equal: (a: T, b: T) => boolean) {
    const resource = new LibrarySnapshotResource<T>(equal);
    let watching = false;
    const start = () => {
        if (watching) return;
        watching = true;
        resource.begin();
        const fail = () => { watching = false; resource.fail('加载失败'); };
        try { watch().subscribe({ next: value => resource.publish(value), error: fail }); }
        catch { fail(); }
    };
    return { subscribe: resource.subscribe, get: resource.get, start };
}

export function useOwnedPlaylistDirectory(active: boolean) {
    useEffect(() => { if (active) playlists.start(); }, [active]);
    const snapshot = useSyncExternalStore(playlists.subscribe, playlists.get);
    return { ...snapshot, retry: playlists.start };
}

export function useOwnedPlaylists(active: boolean) {
    return useOwnedPlaylistDirectory(active).data ?? emptyPlaylists;
}

export function useOwnedPlaylistSourceCounts(active: boolean) {
    useEffect(() => { if (active) counts.start(); }, [active]);
    return useSyncExternalStore(counts.subscribe, counts.get).data ?? emptyCounts;
}
