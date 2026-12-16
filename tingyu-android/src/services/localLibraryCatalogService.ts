import type { LocalSong } from '../types';
import type {
  LocalLibraryAssignment,
  LocalLibraryAssignmentOrigin,
  LocalLibraryEntity,
  LocalSongMetadataSource,
} from '../types/localLibrary';
import { buildLocalLibraryIndex, followEntityRedirect } from '../utils/localLibraryIndex';
import {
  cleanLocalLibraryName,
  getImportedAlbumName,
  getImportedArtistNames,
  splitLocalLibraryArtistNames,
} from '../utils/localLibraryNames';
import { appDatabase } from './appDatabase';
import { createLocalLibraryAssignment, resolveEntityNames } from './localLibraryCatalogInternals';
import { assignImportedSongs } from './localLibraryImportCatalog';
import { sanitizeLocalSongForStorage } from './repositories/localSongRepository';
import { deleteUnreferencedLocalCoverAssets } from './localCoverAssetService';

// src/services/localLibraryCatalogService.ts
// Applies every song/entity/assignment mutation in a single Dexie transaction.

export { assignImportedSongs, ensureLocalLibraryInitialized } from './localLibraryImportCatalog';
export {
  mergeEntities,
  moveEntityMembersToExistingEntity,
  setEntityDisplayName,
  splitArtistEntityToTargets,
  splitEntity,
} from './localLibraryEntityMutations';

export interface MatchedLocalMetadata {
  source?: LocalSongMetadataSource;
  title?: string;
  artists?: Array<{ id?: number | string; name: string }>;
  album?: { id?: number | string; name: string };
  songId?: number | string;
  coverUrl?: string;
}

export const applyMatchedMetadata = async (
  songId: string,
  metadata: MatchedLocalMetadata,
  options: {
    lyricsOnly?: boolean;
    songPatch?: Partial<LocalSong>;
    protectOrigins?: LocalLibraryAssignmentOrigin[];
    assignmentOrigin?: Extract<LocalLibraryAssignmentOrigin, 'auto-match' | 'manual-match'>;
    /** 自动匹配写回用：库里这首已被用户标记为纯音乐（匹配途中刚标上的也算）时整次不写，原样返回。 */
    skipIfMarkedPureMusic?: boolean;
    /** 自动匹配只写歌词时：库里已有手动/本地/内嵌歌词选择时整次不覆盖，原样返回。 */
    skipIfManualLyrics?: boolean;
    /** 自动匹配补写封面/元数据时：保留库里已有的手动/本地/内嵌歌词字段，不让旧快照回写覆盖。 */
    preserveManualLyrics?: boolean;
  } = {},
): Promise<LocalSong | undefined> => {
  return await appDatabase.transaction(
    'rw',
    [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments],
    async () => {
      const song = await appDatabase.local_music.get(songId);
      if (!song) return undefined;
      if (options.skipIfMarkedPureMusic && song.markedPureMusic) return song;
      const hasProtectedManualLyrics = Boolean(
        song.hasManualLyricSelection
        || song.lyricsSource === 'local'
        || song.lyricsSource === 'embedded'
      );
      if (options.skipIfManualLyrics && hasProtectedManualLyrics) return song;
      const updatedSong: LocalSong = { ...song, ...options.songPatch };
      if (options.preserveManualLyrics && hasProtectedManualLyrics) {
        updatedSong.hasManualLyricSelection = song.hasManualLyricSelection;
        updatedSong.lyricsSource = song.lyricsSource;
        updatedSong.localLyricsContent = song.localLyricsContent;
        updatedSong.localLyricsFormat = song.localLyricsFormat;
        updatedSong.hasLocalLyrics = song.hasLocalLyrics;
        updatedSong.embeddedLyricsContent = song.embeddedLyricsContent;
        updatedSong.hasEmbeddedLyrics = song.hasEmbeddedLyrics;
        if (song.hasManualLyricSelection) {
          updatedSong.matchedLyrics = song.matchedLyrics;
          updatedSong.matchedLyricsSongId = song.matchedLyricsSongId;
          updatedSong.matchedLyricsSource = song.matchedLyricsSource;
          updatedSong.matchedLyricsProviderPlatform = song.matchedLyricsProviderPlatform;
          updatedSong.matchedIsPureMusic = song.matchedIsPureMusic;
        }
      }
      const assignmentOrigin = options.assignmentOrigin || 'auto-match';
      if (metadata.source) {
        updatedSong.onlineMetadata = {
          source: metadata.source,
          songId: metadata.songId,
          albumId: metadata.album?.id,
          title: cleanLocalLibraryName(metadata.title),
          artists: metadata.artists?.filter(artist => cleanLocalLibraryName(artist.name)) || [],
          album: cleanLocalLibraryName(metadata.album?.name)
            ? { id: metadata.album?.id, name: cleanLocalLibraryName(metadata.album?.name)! }
            : undefined,
          coverUrl: metadata.coverUrl,
          matchMode: assignmentOrigin === 'manual-match' ? 'manual' : 'auto',
          matchedAt: Date.now(),
        };
      }
      if (!options.lyricsOnly) {
        const entities = await appDatabase.local_library_entities.toArray();
        const current = await appDatabase.local_library_assignments.get(songId);
        const protectedOrigins = new Set(options.protectOrigins || []);
        const hasArtistMetadata = metadata.artists !== undefined
          && !Boolean(current && protectedOrigins.has(current.artistOrigin));
        const artists = metadata.artists?.filter(artist => cleanLocalLibraryName(artist.name)) || [];
        const artistIds = hasArtistMetadata
          ? resolveEntityNames(entities, 'artist', artists.map(artist => artist.name), current?.artistEntityIds)
          : current?.artistEntityIds || [];
        const hasAlbumMetadata = Boolean(cleanLocalLibraryName(metadata.album?.name))
          && !Boolean(current && protectedOrigins.has(current.albumOrigin));
        const albumName = hasAlbumMetadata ? cleanLocalLibraryName(metadata.album?.name) : undefined;
        const albumId = albumName
          ? resolveEntityNames(entities, 'album', [albumName], current?.albumEntityId ? [current.albumEntityId] : [])[0]
          : current?.albumEntityId;
        if (metadata.title?.trim()) {
          updatedSong.title = metadata.title.trim();
          updatedSong.titleOrigin = assignmentOrigin;
        }
        await Promise.all([
          appDatabase.local_library_entities.bulkPut(entities),
          appDatabase.local_library_assignments.put({
            songId,
            artistEntityIds: artistIds,
            artistOrigin: hasArtistMetadata ? assignmentOrigin : current?.artistOrigin || 'import',
            albumEntityId: albumId,
            albumOrigin: hasAlbumMetadata ? assignmentOrigin : current?.albumOrigin || 'import',
            updatedAt: Date.now(),
          }),
        ]);
      }
      await appDatabase.local_music.put(sanitizeLocalSongForStorage(updatedSong));
      return updatedSong;
    },
  );
};

/**
 * 阶段三：手动文本编辑歌曲信息（标题/歌手/专辑）。
 *
 * 复用 applyMatchedMetadata 的单事务写回：不传 source，onlineMetadata（在线匹配结果）
 * 完全不动，只改本地记录与实体归属（origin 走 'manual-match'，即手动匹配/手动编辑）。
 * 不写音频文件标签 —— 文件保持原样，编辑只作用于听屿曲库。
 */
export const updateLocalSongInfoManually = async (
  songId: string,
  info: { title: string; artistNames: string[]; albumName?: string },
): Promise<LocalSong | undefined> => {
  const title = info.title.trim();
  const artists = info.artistNames.map(name => name.trim()).filter(Boolean);
  if (!title && artists.length === 0 && !info.albumName?.trim()) return undefined;
  return applyMatchedMetadata(songId, {
    title: title || undefined,
    artists: artists.length ? artists.map(name => ({ name })) : undefined,
    album: info.albumName?.trim() ? { name: info.albumName.trim() } : undefined,
  }, { assignmentOrigin: 'manual-match' });
};

export const applyManualMetadata = async (
  songId: string,
  artistNames: string[],
  albumName?: string,
): Promise<LocalSong | undefined> => {
  return await appDatabase.transaction(
    'rw',
    [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments],
    async () => {
      const song = await appDatabase.local_music.get(songId);
      if (!song) return undefined;
      const entities = await appDatabase.local_library_entities.toArray();
      const current = await appDatabase.local_library_assignments.get(songId);
      const cleanedArtists = artistNames.flatMap(splitLocalLibraryArtistNames);
      const cleanedAlbum = cleanLocalLibraryName(albumName);
      const artistIds = resolveEntityNames(entities, 'artist', cleanedArtists, current?.artistEntityIds);
      const albumId = cleanedAlbum
        ? resolveEntityNames(entities, 'album', [cleanedAlbum], current?.albumEntityId ? [current.albumEntityId] : [])[0]
        : undefined;
      await Promise.all([
        appDatabase.local_library_entities.bulkPut(entities),
        appDatabase.local_library_assignments.put(createLocalLibraryAssignment(songId, artistIds, albumId, 'manual')),
      ]);
      return song;
    },
  );
};

export const restoreImportedMetadata = async (
  songId: string,
  songPatch: Partial<LocalSong> = {},
): Promise<LocalSong | undefined> => appDatabase.transaction(
  'rw',
  [appDatabase.local_music, appDatabase.local_library_entities, appDatabase.local_library_assignments],
  async () => {
    const song = await appDatabase.local_music.get(songId);
    if (!song) return undefined;
    const restored: LocalSong = {
      ...song,
      ...songPatch,
      title: song.importedMetadata.title,
      titleOrigin: 'import',
    };
    const entities = await appDatabase.local_library_entities.toArray();
    const current = await appDatabase.local_library_assignments.get(songId);
    const artistEntityIds = resolveEntityNames(
      entities,
      'artist',
      getImportedArtistNames(restored),
      current?.artistEntityIds,
    );
    const albumName = getImportedAlbumName(restored);
    const albumEntityId = albumName
      ? resolveEntityNames(entities, 'album', [albumName], current?.albumEntityId ? [current.albumEntityId] : [])[0]
      : undefined;
    await Promise.all([
      appDatabase.local_music.put(sanitizeLocalSongForStorage(restored)),
      appDatabase.local_library_entities.bulkPut(entities),
      appDatabase.local_library_assignments.put(createLocalLibraryAssignment(
        songId,
        artistEntityIds,
        albumEntityId,
        'import',
      )),
    ]);
    return restored;
  },
);

const getAssignmentEntityIds = (assignment: LocalLibraryAssignment): string[] => [
  ...assignment.artistEntityIds,
  ...(assignment.albumEntityId ? [assignment.albumEntityId] : []),
];

const collectOrphanedEntityIds = (
  deletedAssignments: LocalLibraryAssignment[],
  remainingAssignments: LocalLibraryAssignment[],
  entities: LocalLibraryEntity[],
): string[] => {
  const { entitiesById } = buildLocalLibraryIndex(entities);
  const resolveEntityId = (entityId: string) => followEntityRedirect(entityId, entitiesById) || entityId;
  const affectedEntityIds = new Set(
    deletedAssignments.flatMap(getAssignmentEntityIds).map(resolveEntityId),
  );
  const referencedEntityIds = new Set(
    remainingAssignments.flatMap(getAssignmentEntityIds).map(resolveEntityId),
  );

  return entities
    .filter(entity => {
      const resolvedId = resolveEntityId(entity.id);
      return affectedEntityIds.has(resolvedId) && !referencedEntityIds.has(resolvedId);
    })
    .map(entity => entity.id);
};

// Deletes songs and assignments atomically, then removes only entity families with no remaining members.
const deleteSongRecords = async (songIds: string[]): Promise<void> => {
  const uniqueSongIds = Array.from(new Set(songIds));
  if (uniqueSongIds.length === 0) return;
  let deletedCoverAssetIds: string[] = [];

  await appDatabase.transaction(
    'rw',
    [
      appDatabase.local_music,
      appDatabase.local_library_entities,
      appDatabase.local_library_assignments,
    ],
    async () => {
      const deletedSongIdSet = new Set(uniqueSongIds);
      const [deletedSongs, deletedAssignments, assignments, entities] = await Promise.all([
        appDatabase.local_music.bulkGet(uniqueSongIds),
        appDatabase.local_library_assignments.bulkGet(uniqueSongIds),
        appDatabase.local_library_assignments.toArray(),
        appDatabase.local_library_entities.toArray(),
      ]);
      const orphanedEntityIds = collectOrphanedEntityIds(
        deletedAssignments.filter((assignment): assignment is LocalLibraryAssignment => Boolean(assignment)),
        assignments.filter(assignment => !deletedSongIdSet.has(assignment.songId)),
        entities,
      );
      deletedCoverAssetIds = deletedSongs.flatMap(song => song?.localCoverAssetId ? [song.localCoverAssetId] : []);

      await Promise.all([
        appDatabase.local_music.bulkDelete(uniqueSongIds),
        appDatabase.local_library_assignments.bulkDelete(uniqueSongIds),
        appDatabase.local_library_entities.bulkDelete(orphanedEntityIds),
      ]);
    },
  );
  await deleteUnreferencedLocalCoverAssets(deletedCoverAssetIds);
};

export const deleteSongAssignment = async (songId: string): Promise<void> => deleteSongRecords([songId]);

export const deleteSongAssignments = async (songIds: string[]): Promise<void> => deleteSongRecords(songIds);
