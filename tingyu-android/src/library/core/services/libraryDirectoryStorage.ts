import { appDatabase, type StoredCacheEntry } from '../../../services/appDatabase';
import { subscribeCollectionChanges } from '../../../services/library/collectionChanges';
import { boundedLibraryResources } from './librarySnapshot';
import { LibraryDirectoryEntry } from './libraryDirectoryCache';
import type { LibraryPageState } from './unifiedLibrary';
import { invalidateUnifiedLibrary } from './unifiedLibrarySource';
import type { MediaId } from '../../../types/onlineMusic';
import type { SongResult } from '../../../types';

// Reuse the existing user cache; only retain a limited set of recently written account scopes.
const table = appDatabase.user_cache;
function storedLibraryData<T>(prefix: string, key: string, capacity: number) {
    const id = prefix + key;
    const index = prefix + 'index';
    return {
        async read() {
            return await table.get(id) as StoredCacheEntry<T> | undefined;
        },
        async write(data: T, timestamp: number, current: () => boolean = () => true) {
            await appDatabase.transaction('rw', table, async () => {
                const previous = await table.get(index) as StoredCacheEntry<string[]> | undefined;
                if (!current()) return;
                const keys = [id, ...(previous?.data ?? []).filter(key => key !== id)];
                await table.put({ key: id, data, timestamp });
                if (previous?.data?.[0] === id) return;
                await table.bulkDelete(keys.slice(capacity));
                await table.put({ key: index, data: keys.slice(0, capacity), timestamp });
            });
        },
    };
}

export const libraryDirectories = boundedLibraryResources<string, LibraryDirectoryEntry>(32, key => {
    const storage = storedLibraryData<LibraryPageState>('library-directory-v2:', key, 32);
    return new LibraryDirectoryEntry({
        async read() {
            const saved = await storage.read();
            return saved && { page: saved.data, timestamp: saved.timestamp };
        },
        write: ({ page, timestamp }, current) => storage.write(page, timestamp, current),
    });
});

export const storedFavoriteSongs = (provider: string, user: MediaId) =>
    storedLibraryData<SongResult[]>('library-favorites-v2:', JSON.stringify([provider, String(user)]), 12);

const listeners = new Set<(ids: readonly string[]) => void>();
export function subscribeLibraryDirectoryInvalidation(listener: (ids: readonly string[]) => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
export function requestLibraryDirectoryRefresh(ids: readonly string[]) {
    ids.forEach(invalidateUnifiedLibrary);
    listeners.forEach(listener => listener(ids));
}
subscribeCollectionChanges(({ providerId }) => requestLibraryDirectoryRefresh([providerId]));
