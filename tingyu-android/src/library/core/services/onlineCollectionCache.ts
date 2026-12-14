import type { SongResult } from '../../../types';
import type { MediaId } from '../../../types/onlineMusic';
import type { OnlineGridViewCollectionDescriptor } from '../contracts/collection';
import { isCloudDriveCollection } from '../model/collectionIdentity';
import { saveToCache } from '../../../services/db';
import { getProviderCacheKey, getProviderCacheWithLegacyMigration } from '../../../services/onlineMusic/providerStorage';
import {
    COLLECTION_TRACK_SNAPSHOT_SCHEMA_VERSION,
    createCollectionTrackSnapshot,
    readCollectionTrackSnapshot,
} from './collectionTrackSnapshot';
import type { CollectionSyncPage } from './onlineCollectionSync';

// src/library/core/services/onlineCollectionCache.ts
// 在线集合曲目的本地缓存：键怎么拼、读回来怎么解析、什么时候算有效。原先散在 GridView 里。
//
// 键的前缀 `playlist_tracks_` 不能动：歌词导出靠它找曲目名，缓存分类与清理按它归类，加入歌单
// 后也按这个键作废。歌单的键保持原样；其余类型（专辑、每日推荐……）在 id 前加上类型，
// 否则同一个 provider 下专辑与歌单同 id 时会互相覆盖。专辑没有曲目更新时间，原本就从不命中
// 缓存，换键不丢任何东西。

export const ONLINE_TRACKS_CACHE_SCHEMA_VERSION = COLLECTION_TRACK_SNAPSHOT_SCHEMA_VERSION;
const KUGOU_PLAYLIST_ORDER_REVISION = 1;
const NETEASE_PLAYLIST_PAGING_REVISION = 1;

type OnlineTracksCacheIdentity = Pick<OnlineGridViewCollectionDescriptor, 'providerId' | 'type' | 'id'>;

export type OnlineTracksCacheEntry = {
    tracks: SongResult[];
    snapshotTime: number;
    schemaVersion: number;
    nextOffset?: number;
    hasMore?: boolean;
    total?: number;
    fetchedAt?: number;
    kugouOrderRevision?: number;
    neteasePagingRevision?: number;
};

type StoredOnlineTracks = Partial<OnlineTracksCacheEntry> | SongResult[];
export type OnlineTracksCacheProgress = Pick<CollectionSyncPage<SongResult>, 'nextOffset' | 'hasMore' | 'total'> & { fetchedAt?: number };

export const ONLINE_TRACKS_FRESH_MS = 5 * 60 * 1000;
export const supportsTimedTracksCache = (collection: OnlineTracksCacheIdentity): boolean =>
    (collection.type === 'playlist' || collection.type === 'album') && !isCloudDriveCollection(collection);

/** No-version collections use a fetch timestamp, never the zero timestamp used for invalidation. */
export const isTimedTracksCacheReadable = (entry: OnlineTracksCacheEntry): boolean =>
    entry.snapshotTime === 0 && Number.isFinite(entry.fetchedAt) && entry.fetchedAt! > 0
    && readCollectionTrackSnapshot<SongResult>({ ...entry, snapshotTime: 1 }, 1) !== null;

export const areTimedTracksFresh = (fetchedAt: number): boolean => {
    const age = Date.now() - fetchedAt;
    return fetchedAt > 0 && age >= 0 && age < ONLINE_TRACKS_FRESH_MS;
};

/** 缓存键的 provider 内部分（不含 provider 命名空间）。 */
export const resolveOnlineTracksCacheSuffix = (
    collection: Pick<OnlineTracksCacheIdentity, 'type' | 'id'>,
    currentUserId?: MediaId | null,
): string => {
    if (isCloudDriveCollection(collection)) {
        return `playlist_tracks_cloud_${currentUserId ?? 'anonymous'}`;
    }
    return collection.type === 'playlist'
        ? `playlist_tracks_${collection.id}`
        : `playlist_tracks_${collection.type}_${collection.id}`;
};

export const resolveOnlineTracksCacheKey = (
    collection: OnlineTracksCacheIdentity,
    currentUserId?: MediaId | null,
): string => getProviderCacheKey(collection.providerId, resolveOnlineTracksCacheSuffix(collection, currentUserId));

/** 缓存快照对应的集合版本；没有版本的普通歌单/专辑由 fetchedAt 单独校验。 */
export const resolveOnlineTracksTargetTime = (
    collection: Pick<OnlineGridViewCollectionDescriptor, 'tracksUpdatedAt' | 'updatedAt'>,
): number => collection.tracksUpdatedAt || collection.updatedAt || 0;

/** 解析存储里的值；旧版本直接存的数组视为没有快照时间。 */
export const parseCachedOnlineTracks = (stored: StoredOnlineTracks | null | undefined): OnlineTracksCacheEntry => {
    if (Array.isArray(stored)) {
        return { tracks: stored, snapshotTime: 0, schemaVersion: 0 };
    }
    if (stored && Array.isArray(stored.tracks)) {
        return { ...stored, tracks: stored.tracks, snapshotTime: stored.snapshotTime ?? 0, schemaVersion: stored.schemaVersion ?? 0 };
    }
    return { tracks: [], snapshotTime: 0, schemaVersion: 0 };
};

/** 只有快照时间与集合版本对得上、且结构版本是当前版本时，缓存才能直接用。 */
export const isOnlineTracksCacheValid = (entry: OnlineTracksCacheEntry, targetTime: number): boolean => (
    readCollectionTrackSnapshot<SongResult>(entry, targetTime) !== null
);

export const readOnlineTracksCache = async (
    collection: OnlineTracksCacheIdentity,
    currentUserId?: MediaId | null,
): Promise<OnlineTracksCacheEntry> => {
    const suffix = resolveOnlineTracksCacheSuffix(collection, currentUserId);
    const stored = await getProviderCacheWithLegacyMigration<StoredOnlineTracks>(collection.providerId, suffix, [suffix]);
    const entry = parseCachedOnlineTracks(stored);
    // Old KuGou playlist snapshots contain independently reversed pages. Refetch only these
    // track lists, including resumable/timed snapshots, without touching offline media files.
    if (collection.providerId === 'kugou' && collection.type === 'playlist' && !isCloudDriveCollection(collection)
        && entry.kugouOrderRevision !== KUGOU_PLAYLIST_ORDER_REVISION) return parseCachedOnlineTracks(null);
    if (collection.providerId === 'netease' && collection.type === 'playlist'
        && entry.neteasePagingRevision !== NETEASE_PLAYLIST_PAGING_REVISION) return { ...entry, schemaVersion: 0 };
    return entry;
};

/** 写一份快照。`snapshotTime` 与集合版本不一致的写入（例如本地删歌后）会让下次打开重新拉取。 */
// 原始游标与 hasMore 必须随页保存；可见行数可能已去重或过滤，不能用来推断续传位置。
export const writeOnlineTracksCache = (
    cacheKey: string,
    tracks: SongResult[],
    snapshotTime: number,
    progress: OnlineTracksCacheProgress = { nextOffset: tracks.length, hasMore: false },
): Promise<void> => (
    saveToCache(cacheKey, { ...createCollectionTrackSnapshot({ ...progress, items: tracks }, snapshotTime),
        ...(cacheKey.startsWith('online_provider_kugou_playlist_tracks_') ? { kugouOrderRevision: KUGOU_PLAYLIST_ORDER_REVISION } : {}),
        ...(cacheKey.startsWith('online_provider_netease_playlist_tracks_') ? { neteasePagingRevision: NETEASE_PLAYLIST_PAGING_REVISION } : {}),
        ...(progress.fetchedAt ? { fetchedAt: progress.fetchedAt } : {}) })
);
