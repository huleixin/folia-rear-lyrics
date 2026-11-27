import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appDatabase } from '../../../src/services/appDatabase';
import {
    assignImportedSongs,
    ensureLocalLibraryInitialized,
} from '../../../src/services/localLibraryCatalogService';
import { sanitizeLocalSongForStorage } from '../../../src/services/repositories/localSongRepository';
import type { LocalSong } from '../../../src/types';
import type { LocalLibraryAssignment, LocalLibraryEntity } from '../../../src/types/localLibrary';
import { getLocalSongAlbumContextKey } from '../../../src/utils/localLibraryNames';

// test/unit/localLibrary/localLibraryScaleBenchmark.test.ts
// Covers Item 11 scale & resilience targets: 1,000 / 5,000 / 10,000 simulated library indexed batches,
// incremental scan, cancellation/failure recovery, and persistence across DB reopen.

const makeMockSong = (index: number, prefix = 'scale'): LocalSong => {
    const artistIndex = index % 200;
    const albumIndex = index % 500;
    const folder = `Lib/Artist_${artistIndex}/Album_${albumIndex}`;
    return {
        id: `${prefix}-song-${String(index).padStart(5, '0')}`,
        fileName: `${index}.flac`,
        filePath: `${folder}/${index}.flac`,
        folderName: folder,
        title: `Track ${index}`,
        titleOrigin: 'import',
        importedMetadata: {
            title: `Track ${index}`,
            titleSource: 'embedded',
            artistNames: [`Artist ${artistIndex}`],
            albumName: `Album ${albumIndex}`,
        },
        duration: 210_000,
        fileSize: 32_000_000,
        mimeType: 'audio/flac',
        addedAt: 1_700_000_000 + index,
    };
};

const seedSimulatedLibrary = async (count: number) => {
    const artistEntities: LocalLibraryEntity[] = Array.from({ length: 200 }, (_, i) => ({
        id: `artist-${i}`,
        kind: 'artist',
        displayName: `Artist ${i}`,
        aliases: [`Artist ${i}`],
        normalizedAliases: [`artist ${i}`],
        createdAt: 1,
        updatedAt: 1,
    }));
    const albumEntities: LocalLibraryEntity[] = Array.from({ length: 500 }, (_, i) => ({
        id: `album-${i}`,
        kind: 'album',
        displayName: `Album ${i}`,
        aliases: [`Album ${i}`],
        normalizedAliases: [`album ${i}`],
        createdAt: 1,
        updatedAt: 1,
    }));
    await appDatabase.local_library_entities.bulkPut([...artistEntities, ...albumEntities]);

    // This scale benchmark starts from an already migrated v5 library.
    await appDatabase.user_cache.put({ key: 'local_identity_v5', data: true, timestamp: 1 });
    const CHUNK = 1000;
    for (let start = 0; start < count; start += CHUNK) {
        const end = Math.min(count, start + CHUNK);
        const songs: LocalSong[] = [];
        const assignments: LocalLibraryAssignment[] = [];
        for (let i = start; i < end; i++) {
            const raw = makeMockSong(i);
            const albumContextKey = getLocalSongAlbumContextKey(raw);
            songs.push(albumContextKey ? { ...raw, albumContextKey } : raw);
            assignments.push({
                songId: raw.id,
                artistEntityIds: [`artist-${i % 200}`],
                artistOrigin: 'import',
                albumEntityId: `album-${i % 500}`,
                albumOrigin: 'import',
                updatedAt: 1,
            });
        }
        await Promise.all([
            appDatabase.local_music.bulkPut(songs),
            appDatabase.local_library_assignments.bulkPut(assignments),
        ]);
    }
};

describe('local library large-scale indexed performance & resilience', () => {
    beforeEach(async () => {
        await appDatabase.delete();
        await appDatabase.open();
    });

    afterEach(async () => {
        vi.restoreAllMocks();
        await appDatabase.delete();
    });

    it.each([1000, 5000, 10000])(
        'assigns incremental 25-song batch & initializes cleanly on %i-song library without full table reads',
        async (librarySize) => {
            await seedSimulatedLibrary(librarySize);

            const songsToArray = vi.spyOn(appDatabase.local_music, 'toArray');
            const entitiesToArray = vi.spyOn(appDatabase.local_library_entities, 'toArray');
            const assignmentsToArray = vi.spyOn(appDatabase.local_library_assignments, 'toArray');

            const initStart = performance.now();
            await ensureLocalLibraryInitialized();
            const initElapsedMs = performance.now() - initStart;

            const incrementalBatch = Array.from({ length: 25 }, (_, i) => makeMockSong(librarySize + i, 'inc'));
            const batchStart = performance.now();
            await assignImportedSongs(incrementalBatch);
            const batchElapsedMs = performance.now() - batchStart;

            expect(songsToArray).not.toHaveBeenCalled();
            expect(entitiesToArray).not.toHaveBeenCalled();
            expect(assignmentsToArray).not.toHaveBeenCalled();
            expect(await appDatabase.local_music.count()).toBe(librarySize + 25);
            expect(await appDatabase.local_library_assignments.count()).toBe(librarySize + 25);
            expect(initElapsedMs).toBeLessThan(5000);
            expect(batchElapsedMs).toBeLessThan(5000);
        },
        30000,
    );

    it('handles incremental scan, cancellation, failure recovery, and DB reopen persistence without wiping existing songs', async () => {
        const existing = Array.from({ length: 50 }, (_, i) => sanitizeLocalSongForStorage(makeMockSong(i, 'base')));
        await assignImportedSongs(existing);

        // Simulate incremental scan aborted after first batch of 20 out of 40 new tracks
        const controller = new AbortController();
        const incoming = Array.from({ length: 40 }, (_, i) => makeMockSong(50 + i, 'base'));
        const committedIds: string[] = [];
        for (let offset = 0; offset < incoming.length; offset += 20) {
            if (controller.signal.aborted) break;
            const batch = incoming.slice(offset, offset + 20);
            await assignImportedSongs(batch);
            committedIds.push(...batch.map(song => song.id));
            controller.abort();
        }
        expect(committedIds).toHaveLength(20);
        expect(await appDatabase.local_music.count()).toBe(70);

        // Simulate transaction failure on next batch: existing library remains untouched
        vi.spyOn(appDatabase.local_library_assignments, 'bulkPut').mockRejectedValueOnce(new Error('Simulated disk error'));
        await expect(assignImportedSongs(incoming.slice(20))).rejects.toThrow('Simulated disk error');
        vi.restoreAllMocks();
        expect(await appDatabase.local_music.count()).toBe(70);

        // Resume remaining batch successfully after recovery
        await assignImportedSongs(incoming.slice(20));
        expect(await appDatabase.local_music.count()).toBe(90);

        // Reopen database and confirm persistence + albumContextKey index intact
        appDatabase.close();
        await appDatabase.open();
        expect(await appDatabase.local_music.count()).toBe(90);
        const recovered = await appDatabase.local_music.get('base-song-00089');
        expect(recovered?.albumContextKey).toBe(getLocalSongAlbumContextKey(incoming[39]));
    });
});
