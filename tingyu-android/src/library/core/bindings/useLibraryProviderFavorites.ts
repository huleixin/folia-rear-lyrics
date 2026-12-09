import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { DiscoveryRequestCache } from '../../../services/discovery/requestCache';
import { diagnosticEvent } from '../../../services/diagnostics/diagnosticLog';
import { omni } from '../../../services/onlineMusic/omni';
import { useDiscoverySettingsHydrated, useDiscoverySettingsStore } from '../../../stores/useDiscoverySettingsStore';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { libraryAccountKey } from '../services/libraryAccountIdentity';
import { storedFavoriteSongs } from '../services/libraryDirectoryStorage';
import { LibraryFavoriteSync } from '../services/libraryFavoriteSync';
import { boundedLibraryResources } from '../services/librarySnapshot';
import { libraryScope } from '../services/unifiedLibrarySource';

const trackers = boundedLibraryResources(12, () => new LibraryFavoriteSync());
const requests = new DiscoveryRequestCache(2, 12);
const likedVersion = (id: string) => JSON.stringify(useOnlineProviderAccountStore.getState().accounts[id]?.likedSongIds) ?? '';

export function useLibraryProviderFavorites(ids: readonly string[], scope: string, active: boolean, versions: string) {
    const enabled = useDiscoverySettingsStore(state => state.enabled);
    const hydrated = useDiscoverySettingsHydrated();
    const selection = useMemo(() => {
        const targets = !hydrated ? [] : ids.flatMap(id => {
            const account = libraryScope(id);
            if (enabled[id] === false || !account.ready || !account.authenticated || account.userId == null
                || !omni.getLibraryCapabilities(id).likedSongs) return [];
            const identity = libraryAccountKey([id]);
            const userId = account.userId, version = likedVersion(id);
            const key = JSON.stringify([id, identity]);
            const tracker = trackers.get(key);
            const storage = storedFavoriteSongs(id, userId);
            const current = () => libraryAccountKey([id]) === identity && likedVersion(id) === version
                && useDiscoverySettingsStore.getState().enabled[id] !== false
                && omni.getProviderSummaries().some(provider => provider.providerId === id && provider.availability.configured);
            const refresh = (mode: 'visit' | 'online' | 'manual') => tracker.refresh({ version, mode, current,
                read: async () => (await storage.read())?.data,
                request: (signal, force, onProgress) => requests.read(JSON.stringify([key, version]), 60_000, async () => {
                    if (!current()) throw new Error('stale favorites request');
                    const songs = await omni.getProviderLikedSongs(id, userId, { signal, onProgress });
                    signal.throwIfAborted();
                    if (!current()) throw new Error('stale favorites response');
                    void storage.write(songs, Date.now(), current).catch(() => {});
                    return songs;
                }, signal, force),
                failed: issue => diagnosticEvent('storage', 'warn', 'library-favorites:' + id, {
                    provider: id, operation: 'getProviderLikedSongs', reason: issue.code, status: issue.status,
                    stage: issue.stage, upstreamCode: issue.upstream,
                }),
            });
            return [{ id, version, tracker, refresh }];
        });
        let previous = targets.map(target => target.tracker.get());
        let songs = previous.map(item => item.songs);
        return { targets, subscribe: (notify: () => void) => {
            const release = targets.map(({ tracker }) => tracker.subscribe(notify));
            return () => release.forEach(fn => fn());
        }, get: () => {
            const next = targets.map(target => target.tracker.get());
            if (next.some((item, i) => item !== previous[i])) previous = next;
            return previous;
        }, getSongs: () => {
            const next = previous.map(item => item.songs);
            if (next.some((item, i) => item !== songs[i])) songs = next;
            return songs;
        } };
    }, [ids, scope, versions, enabled, hydrated]);
    const snapshots = useSyncExternalStore(selection.subscribe, selection.get);
    const songs = selection.getSongs();
    useEffect(() => {
        if (!active) return;
        selection.targets.forEach(target => void target.refresh('visit'));
        const online = () => selection.targets.forEach(target => void target.refresh('online'));
        window.addEventListener('online', online);
        return () => window.removeEventListener('online', online);
    }, [active, selection]);
    const states = snapshots.map((state, i) => {
        const target = selection.targets[i];
        const current = state.version === target.version;
        return { ...state, id: target.id, issue: current ? state.issue : undefined, retrying: current && state.retrying };
    });
    return { states, songs, retry: (provider: string) => {
        if (!active) return;
        selection.targets.forEach((target, i) => {
            if (target.id === provider && states[i].issue) void target.refresh('manual');
        });
    } };
}

