import 'fake-indexeddb/auto';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { appDatabase } from '../../../src/services/appDatabase';
import { assignImportedSongs, applyManualMetadata } from '../../../src/services/localLibraryCatalogService';
import { localIdentityTables, reconcileImportedSongIdentities, repairLocalSongIdentities, enrichLegacyLocalIdentities } from '../../../src/services/localLibraryIdentityRepository';
import { getRemovedLibraryItems, removeLibraryFolders, removeLibrarySongs, restoreLibraryItems } from '../../../src/services/localLibraryRemovalService';
import { getLocalSongIdentityAliases, normalizeIdentityPath, songMatchesFolder } from '../../../src/utils/localSongIdentity';
import { filterVisibleLocalSongs } from '../../../src/services/localMusicScanFilter';
import { buildLocalQueue } from '../../../src/services/playbackAdapters';
import { createLocalPlaybackReconciler } from '../../../src/utils/localPlaybackReconciliation';
import { getLocalLibraryCatalogSnapshot } from '../../../src/services/localLibraryEntityRepository';
import type { LocalSong } from '../../../src/types';

// test/unit/localLibrary/localIdentityRemoval.test.ts
const song = (id: string, patch: Partial<LocalSong> = {}): LocalSong => ({
    id, fileName: 'song.flac', filePath: 'Android/' + id, nativeAudioRef: id,
    sourcePath: 'primary:Music/song.flac', folderName: 'external_primary/Music',
    title: 'Same title', titleOrigin: 'import', duration: 180000, fileSize: 100, fileLastModified: 1000,
    mimeType: 'audio/flac', addedAt: 1, importedMetadata: { title: 'Same title', titleSource: 'embedded', artistNames: ['Same artist'], albumName: 'Album' },
    ...patch,
});
beforeEach(async () => { await appDatabase.delete(); await appDatabase.open(); });
afterEach(async () => { vi.unstubAllGlobals(); vi.restoreAllMocks(); await appDatabase.delete(); });
describe('file identity and reversible library removal', () => {
    it.each([false, true])('scan/manual order %s and repeated imports keep one canonical record', async manualFirst => {
        const scan = song('17', { sourceUri: 'content://media/external/audio/media/17' });
        const manual = song('imported-17', { addedAt: 2, importOrigin: 'manual', sourceUri: 'content://com.android.externalstorage.documents/document/primary%3AMusic%2Fsong.flac' });
        const first = manualFirst ? manual : scan, second = manualFirst ? scan : manual;
        await assignImportedSongs([first]); await assignImportedSongs([second]); await assignImportedSongs([scan, manual]);
        const rows = await appDatabase.local_music.toArray();
        expect(rows).toHaveLength(1); expect(rows[0].importOrigin).toBe('manual');
        expect(rows[0].nativeAudioRef).toBe('imported-17');
        expect((await appDatabase.local_song_redirects.get('imported-17'))?.songId ?? rows[0].id).toBe(rows[0].id);
    });
    it('serializes concurrent import and preserves distinct versions, volumes and case', async () => {
        await Promise.all([assignImportedSongs([song('a')]), assignImportedSongs([song('b', { addedAt: 2 })])]);
        await assignImportedSongs([
            song('c', { sourcePath: 'primary:Music/Song.flac' }),
            song('d', { sourcePath: 'abcd-1234:Music/song.flac' }),
            song('e', { sourcePath: 'primary:Music/song.mp3', mimeType: 'audio/mpeg', fileSize: 50 }),
        ]);
        expect(await appDatabase.local_music.count()).toBe(4);
    });
    it('normalizes MediaStore, SAF, file locators and full folder boundaries', () => {
        const aliases = getLocalSongIdentityAliases(song('17', { sourceUri: 'content://com.android.providers.media.documents/document/audio%3A17' }));
        expect(aliases).toContain('ref:17');
        for (const path of ['/sdcard/Music', 'storage/emulated/0/Music', 'external_primary/Music', 'primary:/Music']) expect(normalizeIdentityPath(path)).toBe('primary:Music');
        expect(normalizeIdentityPath('ABCD-1234:/Music')).toBe('abcd-1234:Music');
        expect(songMatchesFolder(song('x'), '/storage/emulated/0/Music')).toBe(true);
        expect(songMatchesFolder(song('x'), 'primary')).toBe(true);
        expect(songMatchesFolder(song('x'), 'primary:Mus')).toBe(false);
    });
    it('merges existing duplicates with favorite, playlist, history and manual assignment intact', async () => {
        const a = song('a'), b = song('b', { addedAt: 2, hasManualLyricSelection: true, matchedLyrics: { lines: [], isWordByWord: false }, markedPureMusic: true });
        await assignImportedSongs([a]); await assignImportedSongs([song('b', { sourcePath: 'primary:Other/song.flac' })]);
        await applyManualMetadata('b', ['Edited artist'], 'Edited album');
        const manual = await appDatabase.local_music.get('b');
        await appDatabase.local_music.put({ ...manual!, ...b, title: 'Edited', identityAliases: getLocalSongIdentityAliases(b), titleOrigin: 'manual-match' });
        await appDatabase.local_play_history.bulkPut([{ songId: 'a', playCount: 3, firstPlayedAt: 10, lastPlayedAt: 20 }, { songId: 'b', playCount: 4, firstPlayedAt: 5, lastPlayedAt: 30 }]);
        await appDatabase.user_cache.put({ key: 'local_playlists', timestamp: 1, data: [{ id: 'fav', isFavorite: true, songIds: ['b', 'a'] }, { id: 'custom', songIds: ['b'] }] });
        await repairLocalSongIdentities();
        const kept = await appDatabase.local_music.get('a');
        expect(kept?.title).toBe('Edited'); expect(kept?.matchedLyrics).toEqual({ lines: [], isWordByWord: false });
        expect((await appDatabase.local_library_assignments.get('a'))?.artistOrigin).toBe('manual');
        expect(await appDatabase.local_play_history.get('a')).toMatchObject({ playCount: 7, firstPlayedAt: 5, lastPlayedAt: 30 });
        expect((await appDatabase.user_cache.get('local_playlists'))?.data).toMatchObject([{ songIds: ['a'] }, { songIds: ['a'] }]);
        expect(await appDatabase.local_song_redirects.get('b')).toMatchObject({ songId: 'a', original: { id: 'b' } });
        expect(await appDatabase.user_cache.get('local_identity_backup:a')).toBeTruthy();
    });
    it('retains tombstones and folder rules across reopen, rescan, new files and independent restore', async () => {
        await assignImportedSongs([song('a'), song('b', { sourcePath: 'primary:Music/sub/b.flac', folderName: 'primary/Music/sub' })]);
        await removeLibrarySongs(['a']); await removeLibraryFolders(['storage/emulated/0/Music', 'primary:Empty']);
        appDatabase.close(); await appDatabase.open();
        expect(await assignImportedSongs([song('a'), song('c', { sourcePath: 'primary:Music/c.flac' })])).toEqual([]);
        expect(filterVisibleLocalSongs(await appDatabase.local_music.toArray())).toEqual([]);
        expect((await getRemovedLibraryItems()).folders).toHaveLength(2);
        await restoreLibraryItems([], ['external_primary/Music']);
        expect(filterVisibleLocalSongs(await appDatabase.local_music.toArray()).map(s => s.id).sort()).toEqual(['b', 'c']);
        await restoreLibraryItems(['a'], []); expect(filterVisibleLocalSongs(await appDatabase.local_music.toArray())).toHaveLength(3);
        expect(await appDatabase.local_library_assignments.count()).toBe(3);
    });
    it('stale repair cannot undo restore; changed source discards old hashes', async () => {
        await assignImportedSongs([song('a', { identityAliases: ['sha256:old'] })]);
        await removeLibrarySongs(['a']); const stale = (await appDatabase.local_music.get('a'))!;
        await restoreLibraryItems(['a'], []);
        await appDatabase.transaction('rw', localIdentityTables(), () => reconcileImportedSongIdentities([stale], true));
        expect((await appDatabase.local_music.get('a'))?.removedAt).toBeUndefined();
        await assignImportedSongs([song('a', { fileSize: 200, fileLastModified: 2000 })]);
        expect((await appDatabase.local_music.get('a'))?.identityAliases).not.toContain('sha256:old');
        await assignImportedSongs([song('b', { sourcePath: 'primary:Other/b.flac', identityAliases: ['sha256:old'] })]);
        expect(await appDatabase.local_music.count()).toBe(2);
    });
    it('opaque imports need a complete hash; provider errors leave the library readable', async () => {
        const hash = vi.fn(async ({ refs }: { refs: string[] }) => ({ identities: refs.map(ref => ({ ref, hash: ref === 'different' ? 'different' : 'equal' })) }));
        vi.stubGlobal('window', { Capacitor: { Plugins: { FoliaNative: { localAudioIdentity: hash } } } });
        const rows = await enrichLegacyLocalIdentities([song('imported-a', { sourcePath: undefined }), song('scan', { sourcePath: undefined }), song('different', { sourcePath: undefined })]);
        await assignImportedSongs(rows); expect(await appDatabase.local_music.count()).toBe(2);
        hash.mockRejectedValueOnce(new Error('permission revoked'));
        expect(await enrichLegacyLocalIdentities([song('imported-unreadable'), song('unreadable')])).toHaveLength(2);
    });
    it('rolls back reference migrations together with songs', async () => {
        await assignImportedSongs([song('a')]);
        await appDatabase.local_music.put(song('b', { addedAt: 2, identityAliases: getLocalSongIdentityAliases(song('b')) }));
        await expect(appDatabase.transaction('rw', localIdentityTables(), async () => {
            await reconcileImportedSongIdentities([song('a')]); throw new Error('abort');
        })).rejects.toThrow('abort');
        expect(await appDatabase.local_music.count()).toBe(2); expect(await appDatabase.local_song_redirects.count()).toBe(0);
    });
    it('queue drops removed tracks, redirects merged ids and retains intentional repeats', async () => {
        await assignImportedSongs([song('a'), song('b', { sourcePath: 'primary:Other/b.flac' })]);
        const catalog = await getLocalLibraryCatalogSnapshot();
        const old = song('old', { sourcePath: 'primary:Music/song.flac' });
        const queue = buildLocalQueue([old, song('a'), song('a'), song('b')], undefined, catalog);
        const reconcile = createLocalPlaybackReconciler([song('a'), song('b', { removedAt: 5 })], [{ id: 'old', songId: 'a' }], catalog);
        expect(reconcile.queue(queue)).toHaveLength(2);
        expect(reconcile.queue(buildLocalQueue([song('a'), song('a')], undefined, catalog))).toHaveLength(2);
        expect(reconcile.rebuild(queue[3])).toBeNull();
    });
});
