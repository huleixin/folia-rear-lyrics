import type { LocalSong } from '../types';
import { computeImportedAssignments } from '../utils/localLibraryImportAssignment';
import { appDatabase } from './appDatabase';
import { createLocalLibraryEntityId } from './localLibraryCatalogInternals';
import { prefetchImportAssignmentLookup } from './localLibraryImportLookup';
import { sanitizeLocalSongForStorage } from './repositories/localSongRepository';
import { isBlob } from '../utils/blobGuards';
import { localIdentityTables, reconcileImportedSongIdentities, repairLocalSongIdentities } from './localLibraryIdentityRepository';
import {
  deleteUnreferencedLocalCoverAssets,
  prepareLocalSongsCoverAssets,
} from './localCoverAssetService';

// src/services/localLibraryImportCatalog.ts
// Handles import/rescan assignment and the idempotent legacy bootstrap transaction.

// Reads only what this batch needs (by index, inside the caller's transaction), applies the shared rules
// in memory, and writes this batch's songs, its assignments and the entities it created.
const assignImportedSongsInTransaction = async (
  songs: LocalSong[],
  preserveNonImportAssignments: boolean,
): Promise<string[]> => {
  if (songs.length === 0) return [];
  const existingRows = await appDatabase.local_music.bulkGet(songs.map(song => song.id));
  const existingSongById = new Map(existingRows.flatMap(song => (song ? [[song.id, song] as const] : [])));
  const replacedCoverAssetIds = songs.flatMap(song => {
    const previousAssetId = existingSongById.get(song.id)?.localCoverAssetId;
    return previousAssetId && previousAssetId !== song.localCoverAssetId ? [previousAssetId] : [];
  });
  const lookup = await prefetchImportAssignmentLookup(songs, preserveNonImportAssignments);
  const { assignments, created } = computeImportedAssignments(
    songs,
    lookup,
    preserveNonImportAssignments,
    createLocalLibraryEntityId,
  );

  const songsForStorage = songs.map(song => {
    const persisted = sanitizeLocalSongForStorage(song);
    const existing = existingSongById.get(song.id) as (LocalSong & { embeddedCover?: unknown }) | undefined;
    return isBlob(existing?.embeddedCover) && (!song.localCoverAssetId || song.localCoverNeedsAssetMigration)
      ? { ...persisted, embeddedCover: existing.embeddedCover }
      : persisted;
  });

  await Promise.all([
    appDatabase.local_music.bulkPut(songsForStorage),
    created.length > 0 ? appDatabase.local_library_entities.bulkPut(created) : Promise.resolve(),
    appDatabase.local_library_assignments.bulkPut(assignments),
  ]);
  return replacedCoverAssetIds;
};

export const assignImportedSongs = async (
  songs: LocalSong[],
  options: { preserveNonImportAssignments?: boolean } = {},
): Promise<LocalSong[]> => {
  const songsWithValidatedCovers = await prepareLocalSongsCoverAssets(songs);
  let replacedCoverAssetIds: string[];
  let canonical: LocalSong[] = [];
  try {
    replacedCoverAssetIds = await appDatabase.transaction(
      'rw',
      [
        ...localIdentityTables(),
        appDatabase.local_cover_assets,
      ],
      async () => {
        const previous = await appDatabase.local_music.bulkGet(songsWithValidatedCovers.map(song => song.id));
        canonical = await reconcileImportedSongIdentities(songsWithValidatedCovers, false, true);
        const replaced = previous.flatMap(song => song?.localCoverAssetId && canonical.some(next => next.id === song.id && next.localCoverAssetId !== song.localCoverAssetId) ? [song.localCoverAssetId] : []);
        return [...replaced, ...await assignImportedSongsInTransaction(canonical, options.preserveNonImportAssignments ?? true)];
      },
    );
  } catch (error) {
    await deleteUnreferencedLocalCoverAssets(songsWithValidatedCovers.flatMap(song => (
      song.localCoverAssetId ? [song.localCoverAssetId] : []
    )));
    throw error;
  }
  await deleteUnreferencedLocalCoverAssets(replacedCoverAssetIds);
  return canonical.filter(song => !song.removedAt && !song.excludedFolderPaths?.length);
};

// Repairs only genuinely missing assignments; the v0.8 upgrade owns legacy conversion.
// Compares primary keys only, so a library with every song assigned costs no record reads.
export const ensureLocalLibraryInitialized = async (): Promise<void> => {
  await repairLocalSongIdentities();
  const [songIds, assignedSongIds] = await Promise.all([
    appDatabase.local_music.toCollection().primaryKeys(),
    appDatabase.local_library_assignments.toCollection().primaryKeys(),
  ]);
  const assigned = new Set(assignedSongIds);
  const missingIds = songIds.filter(songId => !assigned.has(songId));
  if (missingIds.length === 0) return;
  const missing = (await appDatabase.local_music.bulkGet(missingIds)).filter((song): song is LocalSong => Boolean(song));
  if (missing.length > 0) await assignImportedSongs(missing, { preserveNonImportAssignments: false });
};
