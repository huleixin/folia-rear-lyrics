// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';
import { appDatabase } from '@/services/appDatabase';
import { addOwnedPlaylistTracks, changeOwnedPlaylistSource, createOwnedPlaylist, deleteOwnedPlaylist, duplicateOwnedPlaylist,
    linkOwnedPlaylistMatch, mergeOwnedPlaylistEntries, moveOwnedPlaylistEntry, ownedPlaybackSong, previewPlaylistMerges, readOwnedPlaylistEntries, readOwnedPlaylists, removeOwnedPlaylistEntries, useOwnedPlaylistSettings } from '@/services/ownedPlaylistService';
import { exportOwnedPlaylistBackup, restoreOwnedPlaylistBackup } from '@/services/ownedPlaylistBackup';
import { readOwnedCoverDataUrl } from '@/services/ownedPlaylistFiles';
import { appendPlaylistTracks, snapshotPlaylistSource } from '@/services/ownedPlaylistTracks';
import { buildLocalPlaylistImportSources, commitOwnedPlaylistImportSession, listUnloggedImportProviders, prepareOwnedPlaylistImport, readPlaylistImportPages, runOwnedPlaylistImport } from '@/services/ownedPlaylistImport';
import { useLibraryOrganization } from '@/library/core/state/useLibraryOrganization';
import { songSourceLabel, songSubtitleWithSource } from '@/services/onlineMusic/songSourcePresentation';
import { createSyncLibraryZipBlob, OWNED_PLAYLISTS_ARCHIVE_PATH, readSyncLibraryZipArchive } from '@/services/sync/syncArchive';
import { SYNC_SCHEMA_VERSION } from '@/services/sync/syncTypes';
import type { OwnedPlaylistEntry } from '@/types/ownedPlaylists';

vi.mock('@/services/onlineMusic/omni', () => ({ omni: {
    getProviderSummaries: () => [], getProviderLabel: (id: string) => id,
    supportsPlaylistImport: () => true,
    getCollectionDetail: async () => null,
    getCollectionTracks: async (collection: { providerId: string }, page: { offset: number }) => ({
        items: [song(collection.providerId, String(page.offset))], total: 2,
        hasMore: page.offset === 0, nextOffset: page.offset + 1,
    }),
} }));
Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });
const song = (providerId: string, mediaId: string, name = 'Same recording', code = ''): SongResult & { sourceRef: { kind: 'online'; providerId: string; mediaId: string } } => ({
    id: mediaId, name, artists: [{ id: 5, name: 'Artist' }], album: { id: 5, name: 'Original release', coverUrl: 'https://cover.example/art?token=secret' },
    durationMs: 180000,
    sourceRef: { kind: 'online', providerId, mediaId, ...({ providerData: { isrc: code, streamUrl: 'https://audio.example/?token=secret' } }) },
});
afterEach(async () => {
    await appDatabase.owned_playlist_entries.clear();
    await appDatabase.owned_playlists.clear();
});

describe('my playlists', () => {
    it('links a confirmed match without replacing the primary source or moving the entry', async () => {
        const original = { song: song('qq', '42') };
        const candidate = { song: song('netease', '42') };
        const { id } = await createOwnedPlaylist({ name: 'Playlist' }, [original, { song: song('qq', '43') }], false);
        const before = await readOwnedPlaylistEntries(id);
        expect(before[0].sources).toHaveLength(1);
        await expect(linkOwnedPlaylistMatch(id, before[0].id, original, candidate)).resolves.toBe(true);
        await expect(linkOwnedPlaylistMatch(id, before[0].id, original, candidate)).resolves.toBe(false);
        const after = await readOwnedPlaylistEntries(id);
        expect(after.map(row => [row.id, row.primaryIdentity])).toEqual(before.map(row => [row.id, row.primaryIdentity]));
        expect(after[0].sources).toHaveLength(2);
        await changeOwnedPlaylistSource(id, after[0].id, after[0].sources[1].identity);
        await expect(linkOwnedPlaylistMatch(id, after[0].id, original, candidate)).rejects.toThrow('歌曲来源已变化');
        await removeOwnedPlaylistEntries(id, new Set([after[0].id]));
        await expect(linkOwnedPlaylistMatch(id, after[0].id, original, candidate)).rejects.toThrow('歌曲来源已变化');
        expect((await readOwnedPlaylistEntries(id)).map(row => row.id)).toEqual([after[1].id]);
    });
    it('keeps provider identities separate, preserves first source, and retries idempotently', async () => {
        const a = song('qq', 'matching', 'Same recording', 'USAAA2000001');
        const b = song('netease', 'matching', 'Same recording', 'USAAA2000001');
        const local: SongResult = { ...a, name: 'Local', sourceRef: { kind: 'local', mediaId: 'matching' } };
        const { id, result } = await createOwnedPlaylist({ name: '收藏' }, [a, b, local].map(song => ({ song })));
        expect(result).toMatchObject({ read: 3, added: 2, merged: 1, linked: 1 });
        const [first, second] = await readOwnedPlaylistEntries(id);
        expect(first.sources.map(source => source.song.sourceRef.kind === 'online' && source.song.sourceRef.providerId)).toEqual(['qq', 'netease']);
        expect(first.primaryIdentity).toBe(first.sources[0].identity);
        await changeOwnedPlaylistSource(id, first.id, first.sources[1].identity);
        await moveOwnedPlaylistEntry(id, second.id, -1);
        expect((await addOwnedPlaylistTracks(id, [a, b, local].map(song => ({ song })))).skipped).toBe(3);
        const copy = await duplicateOwnedPlaylist(id);
        await deleteOwnedPlaylist(id);
        const copied = await readOwnedPlaylistEntries(copy);
        expect(copied.map(row => row.primaryIdentity)).toEqual([second.primaryIdentity, first.sources[1].identity]);
    });

    it('retains live, conflicting recordings, and weak matches for manual review', () => {
        const rows: OwnedPlaylistEntry[] = [];
        const { result } = appendPlaylistTracks('one', rows, [
            song('qq', '0', 'Track (Live)', 'USAAA2000001'), song('netease', '0', 'Track (Live)', 'USAAA2000001'),
            song('qq', '42'), song('netease', '42'),
        ].map(song => ({ song })), true);
        expect(result).toMatchObject({ added: 4, suspected: 2, merged: 0 });
        expect(previewPlaylistMerges(rows).every(item => item.confidence === 'suspected')).toBe(true);
    });

    it('requires an unchanged preview revision before merging existing entries', async () => {
        const inputs = ['qq', 'netease'].map(id => ({ song: song(id, '1', 'Recording', 'USAAA2000001') }));
        const { id } = await createOwnedPlaylist({ name: 'Playlist' }, inputs, false);
        const prior = (await readOwnedPlaylists())[0];
        const suggestions = previewPlaylistMerges(await readOwnedPlaylistEntries(id));
        expect(suggestions).toHaveLength(1);
        expect(suggestions[0].confidence).toBe('high');
        await expect(mergeOwnedPlaylistEntries(id, suggestions, prior.updatedAt - 1)).rejects.toThrow('重新扫描');
        await mergeOwnedPlaylistEntries(id, suggestions, prior.updatedAt);
        expect((await readOwnedPlaylistEntries(id))[0].sources).toHaveLength(2);
    });

    it('adds backups without overwriting, and strips stream URLs and access credentials', async () => {
        const { id } = await createOwnedPlaylist({ name: 'Backup' }, [{ song: song('qq', '11') }]);
        const text = await exportOwnedPlaylistBackup();
        expect(text).not.toMatch(/secret|streamUrl/);
        const backup = { size: text.length, text: () => Promise.resolve(text) } as Blob;
        expect(await restoreOwnedPlaylistBackup(backup)).toMatchObject({ restored: 0, duplicates: 1 });
        await deleteOwnedPlaylist(id);
        expect(await restoreOwnedPlaylistBackup(backup)).toMatchObject({ restored: 1, duplicates: 0 });
        expect((await readOwnedPlaylistEntries(id))[0].sources[0].song.album.coverUrl).toBe('https://cover.example/art');
    });

    it('isolates account-scoped sources and validates pagination and cancellation', async () => {
        const track = song('fnmusic', '11');
        expect(snapshotPlaylistSource({ song: track })).toBeUndefined();
        expect(snapshotPlaylistSource({ song: track, accountScope: '11' })?.identity)
            .not.toBe(snapshotPlaylistSource({ song: track, accountScope: '12' })?.identity);
        const signal = new AbortController();
        const get = vi.fn(async (offset: number) => ({ items: [offset], hasMore: true, nextOffset: offset }));
        await expect(readPlaylistImportPages(get, signal.signal, () => {})).rejects.toThrow('分页');
        const sources = ['qq', 'netease'].map(providerId => ({ key: providerId,
            collection: { id: 'p', name: providerId, type: 'playlist', providerId } }));
        const result = await runOwnedPlaylistImport({ sources, target: { name: 'Mixed' }, smart: false,
            signal: signal.signal, progress: () => {} });
        expect(result.result).toMatchObject({ read: 4, added: 4, failed: 0 });
        signal.abort();
        await expect(runOwnedPlaylistImport({ sources, target: { name: 'Cancelled' }, smart: true,
            signal: signal.signal, progress: () => {} })).rejects.toMatchObject({ name: 'AbortError' });
        expect(await readOwnedPlaylists()).toHaveLength(1);
    });

    it('protects language/remix variants, attaches linked sources, converts cover data URLs, and embeds in sync zip backup', async () => {
        const rows: OwnedPlaylistEntry[] = [];
        const { result: protectedResult } = appendPlaylistTracks('lang', rows, [
            song('qq', '1', '晴天 (国语版)', 'CNAAA2000001'),
            song('netease', '2', '晴天 (粤语版)', 'CNAAA2000001'),
            song('qq', '3', '晴天 (Remix)', 'CNAAA2000001'),
        ].map(item => ({ song: item })), true);
        expect(protectedResult).toMatchObject({ added: 3, merged: 0 });

        const q = song('qq', '10', 'Same', 'USAAA2000002');
        const n = song('netease', '20', 'Same', 'USAAA2000002');
        const { id } = await createOwnedPlaylist({ name: '多源' }, [{ song: q }, { song: n }]);
        const [entry] = await readOwnedPlaylistEntries(id);
        const hydrated = ownedPlaybackSong(entry);
        expect(hydrated.ownedSourceCount).toBe(2);
        expect(hydrated.ownedLinkedSources).toHaveLength(1);
        expect(songSourceLabel(hydrated)).toBe('QQ音乐 +1 来源');
        expect(songSubtitleWithSource(hydrated, 'Artist')).toBe('Artist · QQ音乐 +1 来源');

        const coverBlob = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' });
        const dataUrl = await readOwnedCoverDataUrl(coverBlob);
        expect(dataUrl.startsWith('data:image/jpeg;base64,')).toBe(true);
        expect(await readOwnedCoverDataUrl(coverBlob)).toBe(dataUrl);

        const localSources = buildLocalPlaylistImportSources(
            [{ id: 'lp1', name: '本地精选', songIds: ['ls1'], createdAt: 1, updatedAt: 1 }],
            [{
                id: 'ls1', title: 'Local Song', filePath: '/music/a.mp3', fileName: 'a.mp3',
                duration: 180000, fileSize: 1024, mimeType: 'audio/mpeg', addedAt: 1,
                titleOrigin: 'import', importedMetadata: { title: 'Local Song', titleSource: 'embedded', artistNames: ['Local Artist'], albumName: 'Local Album' },
            }],
        );
        expect(localSources.map(item => item.key)).toEqual(['local-playlist:lp1', 'local-all']);

        const sparsePages = vi.fn(async (offset: number) => offset === 0
            ? { items: [], hasMore: true, nextOffset: 10 }
            : { items: ['ok'], hasMore: false, nextOffset: 11 });
        const collected: string[] = [];
        await readPlaylistImportPages(sparsePages, new AbortController().signal, items => collected.push(...items));
        expect(collected).toEqual(['ok']);

        const json = await exportOwnedPlaylistBackup();
        const zip = createSyncLibraryZipBlob({
            kind: 'folia-sync-export',
            schemaVersion: SYNC_SCHEMA_VERSION,
            exportedAt: new Date().toISOString(),
            settings: null,
            themes: [],
        }, { [OWNED_PLAYLISTS_ARCHIVE_PATH]: json });
        const zipFile = new File([zip], 'folia-sync.zip', { type: 'application/zip' });
        const unpacked = await readSyncLibraryZipArchive(zipFile);
        expect(unpacked.ownedPlaylistsJson).toBe(json);

        await deleteOwnedPlaylist(id);
        const restored = await restoreOwnedPlaylistBackup(new Blob([unpacked.ownedPlaylistsJson!], { type: 'application/json' }));
        expect(restored.restored).toBe(1);
        expect(appDatabase.local_music).toBeDefined();
        useOwnedPlaylistSettings.getState().setEnabled(false);
        expect(useOwnedPlaylistSettings.getState().enabled).toBe(false);
        useOwnedPlaylistSettings.getState().setEnabled(true);
        expect(await readOwnedPlaylists()).toHaveLength(1);
    });

    it('keeps display toggles independent from owned playlist data and exports required native menu icons', async () => {
        const { id } = await createOwnedPlaylist({ name: '保留测试' }, [{ song: song('qq', '1') }]);
        useLibraryOrganization.getState().patch({ showOwnedGroup: false, showSmartGroup: false });
        expect(useLibraryOrganization.getState().showOwnedGroup).toBe(false);
        expect(useLibraryOrganization.getState().showSmartGroup).toBe(false);
        expect(await readOwnedPlaylists()).toHaveLength(1);

        // Disabling feature switch preserves the saved display preference and playlist data.
        useLibraryOrganization.getState().patch({ showOwnedGroup: true });
        useOwnedPlaylistSettings.getState().setEnabled(false);
        expect(useLibraryOrganization.getState().showOwnedGroup).toBe(true);
        useOwnedPlaylistSettings.getState().setEnabled(true);
        expect(useLibraryOrganization.getState().showOwnedGroup).toBe(true);
        await deleteOwnedPlaylist(id);

        expect(listUnloggedImportProviders()).toEqual([]);

        const iconsPath = resolve(process.cwd(), 'android/app/src/main/res/raw/native_page_icons.json');
        const icons = JSON.parse(readFileSync(iconsPath, 'utf8')) as Record<string, unknown>;
        for (const icon of ['pencil', 'download', 'copy', 'list-checks', 'list-filter', 'trash-2', 'list-plus', 'folder-plus', 'plus', 'chevron-right', 'image']) {
            expect(Array.isArray(icons[icon]), `missing native icon ${icon}`).toBe(true);
        }
    });

    it('stages suspected duplicates during import without premature writes, reconciles 253->244 stats, and protects existing playlists', async () => {
        const makeTrack = (providerId: string, id: string, name: string, isrc = ''): SongResult => ({
            id, name, artists: [{ id: 1, name: 'Singer' }],
            album: { id: 1, name: 'Album', coverUrl: 'https://cover.example/a.jpg' },
            durationMs: 200_000,
            sourceRef: { kind: 'online', providerId, mediaId: id, providerData: { isrc } },
        });

        // Simulate 253 read tracks: 4 auto-handled cross-platform (ISRC match), 5 suspected pairs (same title+artist, no ISRC), 235 unique
        const inputs = [
            ...Array.from({ length: 4 }, (_, i) => [
                { song: makeTrack('qq', `auto-q-${i}`, `Auto ${i}`, `CNAAA200000${i}`) },
                { song: makeTrack('netease', `auto-n-${i}`, `Auto ${i}`, `CNAAA200000${i}`) },
            ]).flat(),
            ...Array.from({ length: 5 }, (_, i) => [
                { song: makeTrack('qq', `sus-q-${i}`, `Suspected ${i}`) },
                { song: makeTrack('netease', `sus-n-${i}`, `Suspected ${i}`) },
            ]).flat(),
            ...Array.from({ length: 235 }, (_, i) => ({ song: makeTrack('qq', `uniq-${i}`, `Unique ${i}`) })),
        ];
        expect(inputs).toHaveLength(253);

        const prepared = await prepareOwnedPlaylistImport({
            sources: [{ key: 'batch', name: 'Batch', source: 'qq', tracks: inputs }],
            target: { name: '耳机的另一端' },
            smart: true,
            signal: new AbortController().signal,
            progress: () => {},
        });
        expect(prepared.kind).toBe('confirm');
        // No empty playlist created before user confirmation
        expect(await readOwnedPlaylists()).toHaveLength(0);
        if (prepared.kind !== 'confirm') throw new Error('expected confirm');

        expect(prepared.session.staged.baseResult).toMatchObject({ read: 253, merged: 4, skipped: 0, added: 249 });
        expect(prepared.session.staged.groups).toHaveLength(5);

        // User confirms merging all 5 suspected groups
        const committed = await commitOwnedPlaylistImportSession(
            prepared.session,
            new Set(prepared.session.staged.groups.map(g => g.id)),
        );
        expect(committed.result).toMatchObject({
            read: 253,
            added: 244,
            skipped: 0,
            merged: 4,
            userMerged: 5,
            linked: 9,
            suspected: 0,
            failed: 0,
        });
        const savedEntries = await readOwnedPlaylistEntries(committed.id!);
        expect(savedEntries).toHaveLength(244);

        // Existing playlist protection: unrelated existing suspected duplicates must NOT be surfaced or merged
        const { id: existingId } = await createOwnedPlaylist({ name: '已有歌单' }, [
            { song: makeTrack('qq', 'old-1', 'Old Suspected') },
            { song: makeTrack('netease', 'old-2', 'Old Suspected') },
        ], false);
        const beforeExisting = await readOwnedPlaylistEntries(existingId);
        expect(beforeExisting).toHaveLength(2);

        const existingImport = await prepareOwnedPlaylistImport({
            sources: [{
                key: 'new-batch', name: 'New', source: 'kugou',
                tracks: [{ song: makeTrack('kugou', 'new-1', 'New Suspected') }, { song: makeTrack('qq', 'new-2', 'New Suspected') }],
            }],
            target: { id: existingId },
            smart: true,
            signal: new AbortController().signal,
            progress: () => {},
        });
        expect(existingImport.kind).toBe('confirm');
        if (existingImport.kind !== 'confirm') throw new Error('expected confirm');
        // Only the 1 new suspected pair should appear, NOT the pre-existing [old-1, old-2] pair
        expect(existingImport.session.staged.groups).toHaveLength(1);
        expect(existingImport.session.staged.groups[0].rows.map(r => r.sources[0].song.id)).toEqual(['new-1', 'new-2']);
        // Before confirm, existing playlist is untouched
        expect(await readOwnedPlaylistEntries(existingId)).toHaveLength(2);
    });

    it('inserts single and batch manually added tracks at the head while preserving batch order, dedupe, backup, and import order', async () => {
        const makeNamed = (id: string, cover?: string) => ({
            song: {
                ...song('qq', id, `Track ${id}`),
                album: { id: 5, name: `Album ${id}`, coverUrl: cover ?? `https://cover.example/${id}.jpg` },
            },
        });
        const { id } = await createOwnedPlaylist({ name: '首部插入' }, ['A', 'B', 'C', 'D'].map(id => makeNamed(id)), false);
        expect((await readOwnedPlaylistEntries(id)).map(row => row.sources[0].song.id)).toEqual(['A', 'B', 'C', 'D']);

        const putSpy = vi.spyOn(appDatabase.owned_playlist_entries, 'bulkPut');
        await addOwnedPlaylistTracks(id, [makeNamed('E')], false);
        expect(putSpy).toHaveBeenCalledTimes(1);
        expect(putSpy.mock.calls[0][0]).toHaveLength(1);
        putSpy.mockRestore();
        expect((await readOwnedPlaylistEntries(id)).map(row => row.sources[0].song.id)).toEqual(['E', 'A', 'B', 'C', 'D']);

        await addOwnedPlaylistTracks(id, [makeNamed('F')], false);
        expect((await readOwnedPlaylistEntries(id)).map(row => row.sources[0].song.id)).toEqual(['F', 'E', 'A', 'B', 'C', 'D']);

        // Batch add G, H, I (including duplicate E which must stay in place without duplication)
        const batchResult = await addOwnedPlaylistTracks(id, ['G', 'H', 'E', 'I'].map(x => makeNamed(x)), false);
        expect(batchResult).toMatchObject({ read: 4, added: 3, skipped: 1 });
        expect((await readOwnedPlaylistEntries(id)).map(row => row.sources[0].song.id))
            .toEqual(['G', 'H', 'I', 'F', 'E', 'A', 'B', 'C', 'D']);

        const summary = (await readOwnedPlaylists()).find(p => p.id === id);
        expect(summary?.trackCount).toBe(9);
        expect(summary?.firstTrackCover).toBe('https://cover.example/G.jpg');

        // Reordering adjacent entries still works across negative + zero positions
        const currentRows = await readOwnedPlaylistEntries(id);
        await moveOwnedPlaylistEntry(id, currentRows[0].id, 1);
        expect((await readOwnedPlaylistEntries(id)).map(row => row.sources[0].song.id))
            .toEqual(['H', 'G', 'I', 'F', 'E', 'A', 'B', 'C', 'D']);
        await moveOwnedPlaylistEntry(id, currentRows[0].id, -1);

        // Backup & restore retains exact order with negative positions
        const backupJson = await exportOwnedPlaylistBackup();
        await deleteOwnedPlaylist(id);
        await restoreOwnedPlaylistBackup({ size: backupJson.length, text: () => Promise.resolve(backupJson) } as Blob);
        expect((await readOwnedPlaylistEntries(id)).map(row => row.sources[0].song.id))
            .toEqual(['G', 'H', 'I', 'F', 'E', 'A', 'B', 'C', 'D']);

        // Importing an external playlist preserves original track order (appends)
        const imported = await runOwnedPlaylistImport({
            sources: [{ key: 'ext', name: 'Ext', source: 'qq', tracks: ['X', 'Y', 'Z'].map(x => makeNamed(x)) }],
            target: { id },
            smart: false,
            signal: new AbortController().signal,
            progress: () => {},
        });
        expect(imported.result).toMatchObject({ read: 3, added: 3 });
        expect((await readOwnedPlaylistEntries(id)).map(row => row.sources[0].song.id))
            .toEqual(['G', 'H', 'I', 'F', 'E', 'A', 'B', 'C', 'D', 'X', 'Y', 'Z']);
    });
});

