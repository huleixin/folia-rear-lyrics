import { isCapacitorAndroid } from '../platform/runtime';
import { getTingyuPlayback } from '../platform/tingyuPlayback';
import type { LocalLibrarySnapshot, LocalSong } from '../types';
import type { MigrationResult } from '../utils/lyrics/renderHints';
import { appDatabase } from './appDatabase';
import { repairLocalSongIdentities } from './localLibraryIdentityRepository';
import type { CacheData, SessionData } from './dbTypes';
import {
  assignImportedSongs,
  deleteSongAssignment,
  deleteSongAssignments,
  ensureLocalLibraryInitialized,
} from './localLibraryCatalogService';
import {
  clearBrowserCacheByCategory,
  clearCacheTables,
  getBrowserCacheUsage,
  getBrowserCacheUsageByCategory,
  getCacheKeysByPrefix,
  putCacheEntry,
  readCacheEntriesByKey,
  readCacheEntriesByPrefix,
  readCacheEntry,
  removeCacheEntries,
  removeCacheEntriesByPrefix,
  removeCacheEntry,
  type CacheCategory,
  type CacheTableName,
} from './repositories/cacheRepository';
import {
  readLocalSong,
  readLocalSongs,
} from './repositories/localSongRepository';
import { clearSessionValues, putSessionValue, readSession } from './repositories/sessionRepository';
import { readThemeRegistryEntries, writeThemeRegistryEntries } from './repositories/themeRegistryRepository';
import { clearCoverAssets, getCoverAssetUsage } from './binaryAssetStore';
import { clearLocalCoverBinaries } from './localCoverBinaryStore';
import {
  cancelLocalCoverAssetMigration,
  resetLocalCoverAssetRuntime,
} from './localCoverAssetService';

// src/services/db.ts
// Keeps the historical storage API stable while delegating every IndexedDB operation to Dexie repositories.

export type { CacheData, SessionData } from './dbTypes';
export { getCacheKeysByPrefix, removeCacheEntries, removeCacheEntriesByPrefix };

const hasElectronAudioCacheBridge = () => (
  typeof window !== 'undefined' &&
  Boolean(window.electron?.getAudioCacheUsage && window.electron?.clearAudioCache)
);

const hasElectronAudioCacheStatsBridge = () => (
  typeof window !== 'undefined' && Boolean(window.electron?.getAudioCacheStats)
);

export const saveSessionData = async (key: keyof SessionData, value: unknown): Promise<void> => {
  try {
    await putSessionValue(key, value);
  } catch (error) {
    console.error('Failed to save to DB', error);
  }
};

export const getSessionData = async (): Promise<SessionData> => {
  try {
    return await readSession();
  } catch (error) {
    console.error('Failed to read DB', error);
    return {};
  }
};

export const clearSession = async (): Promise<void> => {
  try {
    await clearSessionValues();
  } catch (error) {
    console.error('Failed to clear DB', error);
  }
};

export const saveToCache = async (key: string, data: unknown): Promise<void> => {
  try {
    await putCacheEntry(key, data);
  } catch (error) {
    console.error('Cache save failed', error);
  }
};

export const getFromCache = async <T>(key: string): Promise<T | null> => {
  try {
    return await readCacheEntry<T>(key);
  } catch {
    return null;
  }
};

export const getCacheEntriesByPrefix = async <T>(prefix: string): Promise<Array<{ key: string; data: T; timestamp: number }>> => {
  try {
    return await readCacheEntriesByPrefix<T>(prefix);
  } catch (error) {
    console.error('Cache prefix scan failed', error);
    return [];
  }
};

export const getCacheEntriesByKey = async <T>(
  predicate: (key: string) => boolean,
  tableNames?: CacheTableName[],
): Promise<Array<{ key: string; data: T; timestamp: number }>> => {
  try {
    return await readCacheEntriesByKey<T>(predicate, tableNames);
  } catch (error) {
    console.error('Cache key scan failed', error);
    return [];
  }
};

export const getFromCacheWithMigration = async <T>(
  key: string,
  migrate: (data: T) => MigrationResult<T>,
): Promise<T | null> => {
  const cached = await getFromCache<T>(key);
  if (!cached) return null;
  const migration = migrate(cached);
  if (migration.changed) {
    void saveToCache(key, migration.value).catch(error => {
      console.warn(`[DB] Failed to write back migrated cache entry: ${key}`, error);
    });
  }
  return migration.value;
};

export const removeFromCache = async (key: string): Promise<void> => {
  try {
    await removeCacheEntry(key);
  } catch (error) {
    console.error('Cache remove failed', error);
  }
};

export const getThemeRegistryEntries = readThemeRegistryEntries;
export const upsertThemeRegistryEntries = writeThemeRegistryEntries;

export const clearCache = async (preserveKeys: string[] = []): Promise<void> => {
  try {
    await clearCacheTables(preserveKeys);
    if (hasElectronAudioCacheBridge() && !preserveKeys.some(key => key.startsWith('audio_'))) {
      await window.electron!.clearAudioCache();
    }
    if (!preserveKeys.some(key => key.startsWith('cover_'))) await clearCoverAssets();
  } catch (error) {
    console.error('Clear cache failed', error);
  }
};

export const getCacheUsage = async (): Promise<number> => {
  try {
    const browserSize = await getBrowserCacheUsage();
    const audioSize = hasElectronAudioCacheBridge() ? await window.electron!.getAudioCacheUsage() : 0;
    return browserSize + audioSize + await getCoverAssetUsage();
  } catch {
    return 0;
  }
};

export const getCacheUsageByCategory = async (signal?: AbortSignal): Promise<{
  playlist: number;
  lyrics: number;
  cover: number;
  media: number;
  analysis: number;
  mediaCount: number;
}> => {
  try {
    // The browser scan can have multiple callers. Native and asset totals belong to this result only.
    const usage = { ...await getBrowserCacheUsageByCategory(signal) };
    signal?.throwIfAborted();
    if (hasElectronAudioCacheStatsBridge()) {
      const stats = await window.electron!.getAudioCacheStats();
      usage.media += stats.size;
      usage.mediaCount += stats.count;
    } else if (hasElectronAudioCacheBridge()) {
      usage.media += await window.electron!.getAudioCacheUsage();
    }
    usage.cover += await getCoverAssetUsage();
    signal?.throwIfAborted();
    if(isCapacitorAndroid()){
      const native=getTingyuPlayback<{audioOffline(o:object):Promise<{bytes:number;cached:number}>;resourceCache(o:object):Promise<{lyricsBytes:number;artworkBytes:number}>}>();
      const [audio,resources]=await Promise.allSettled([native.audioOffline({}),native.resourceCache({})]);
      if(audio.status==='fulfilled'){usage.media+=audio.value.bytes;usage.mediaCount+=audio.value.cached;}
      if(resources.status==='fulfilled'){usage.lyrics+=resources.value.lyricsBytes;usage.cover+=resources.value.artworkBytes;}
    }
    signal?.throwIfAborted();
    return usage;
  } catch {
    signal?.throwIfAborted();
    return { playlist: 0, lyrics: 0, cover: 0, media: 0, analysis: 0, mediaCount: 0 };
  }
};

/** Clear downloadable caches without deleting the local library, session or settings database. */
export const clearDownloadableCaches = async (): Promise<void> => {
  for(const category of ['playlist','lyrics','cover','media','analysis'] as CacheCategory[]) await clearCacheByCategory(category);
};

export const clearCacheByCategory = async (category: CacheCategory): Promise<void> => {
  try {
    await clearBrowserCacheByCategory(category);
    if((category==='lyrics'||category==='cover')&&isCapacitorAndroid())await getTingyuPlayback<{resourceCache(o:object):Promise<unknown>}>().resourceCache({action:'clear-'+category});
    if(category==='media'&&isCapacitorAndroid())await getTingyuPlayback<{audioOffline(o:object):Promise<unknown>}>().audioOffline({action:'clear'});
    if (category === 'media' && hasElectronAudioCacheBridge()) {
      await window.electron!.clearAudioCache();
    }
    if (category === 'cover') await clearCoverAssets();
  } catch (error) {
    console.error('Failed to clear cache by category', error);
  }
};

export const saveLocalSong = async (song: LocalSong): Promise<void> => {
  await repairLocalSongIdentities();
  await ensureLocalLibraryInitialized();
  await assignImportedSongs([song]);
};

export const saveLocalSongs = async (songs: LocalSong[]): Promise<LocalSong[]> => {
  await repairLocalSongIdentities();
  await ensureLocalLibraryInitialized();
  return assignImportedSongs(songs);
};

export const getLocalSongs = async (): Promise<LocalSong[]> => {
  try {
    await repairLocalSongIdentities();
    await ensureLocalLibraryInitialized();
    return await readLocalSongs();
  } catch (error) {
    console.error('Failed to get local songs', error);
    return [];
  }
};

/**
 * 按 id 读一首本地歌曲的最新记录。
 * 不走 ensureLocalLibraryInitialized：那一步要把 local_music 和 assignments 的主键整表读一遍，
 * 而这里只服务切歌、匹配写回这类「只关心一首」的热路径。读失败或记录不存在时返回 undefined。
 */
export const getLocalSong = async (id: string): Promise<LocalSong | undefined> => {
  try {
    const redirect = await appDatabase.local_song_redirects.get(id);
    return await readLocalSong(redirect?.songId || id);
  } catch (error) {
    console.error('Failed to get local song', error);
    return undefined;
  }
};

export const deleteLocalSong = async (id: string): Promise<void> => {
  try {
    await deleteSongAssignment(id);
  } catch (error) {
    console.error('Failed to delete local song', error);
  }
};

export const deleteLocalSongs = async (ids: string[]): Promise<void> => {
  try {
    await deleteSongAssignments(ids);
  } catch (error) {
    console.error('Failed to delete local songs', error);
  }
};

export const clearAllData = async (): Promise<void> => {
  try {
    if(isCapacitorAndroid()){
      const native=getTingyuPlayback<{audioOffline(o:object):Promise<unknown>;resourceCache(o:object):Promise<unknown>}>();
      await Promise.all([native.audioOffline({action:'clear'}),native.resourceCache({action:'clear'})]);
    }
    if (hasElectronAudioCacheBridge()) await window.electron!.clearAudioCache();
    await clearCoverAssets();
    await cancelLocalCoverAssetMigration();
    await clearLocalCoverBinaries();
    resetLocalCoverAssetRuntime();
    await appDatabase.delete();
    await appDatabase.open();
  } catch (error) {
    console.error('Failed to clear all data', error);
  }
};

export const saveDirHandles = async (handles: Record<string, FileSystemDirectoryHandle>): Promise<void> => {
  await saveToCache('local_dir_handles', handles);
};

export const getDirHandles = async (): Promise<Record<string, FileSystemDirectoryHandle>> => (
  (await getFromCache<Record<string, FileSystemDirectoryHandle>>('local_dir_handles')) || {}
);

export const deleteDirHandle = async (rootFolderName: string): Promise<void> => {
  const handles = await getDirHandles();
  if (!(rootFolderName in handles)) return;
  delete handles[rootFolderName];
  await saveDirHandles(handles);
};

const getLocalSnapshotCacheKey = (rootFolderName: string) => `local_snapshot_${rootFolderName}`;

export const saveLocalLibrarySnapshot = async (snapshot: LocalLibrarySnapshot): Promise<void> => {
  await saveToCache(getLocalSnapshotCacheKey(snapshot.rootFolderName), snapshot);
};

export const getLocalLibrarySnapshot = async (rootFolderName: string): Promise<LocalLibrarySnapshot | null> => (
  await getFromCache<LocalLibrarySnapshot>(getLocalSnapshotCacheKey(rootFolderName))
);

export const deleteLocalLibrarySnapshot = async (rootFolderName: string): Promise<void> => {
  await removeFromCache(getLocalSnapshotCacheKey(rootFolderName));
};
