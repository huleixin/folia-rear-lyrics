import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import type { LocalSong, SongResult } from '@/types';
import { appDatabase } from '@/services/appDatabase';
import { putLocalSongs, removeLocalSong } from '@/services/repositories/localSongRepository';
import { refreshRecoveredLocalArtwork, resolveLocalPlaybackArtwork } from '@/services/localAlbumArtworkService';

const makeSong = (id: string, url?: string): LocalSong => ({
    id, title: id, titleOrigin: 'import', fileName: id + '.mp3', filePath: '/music/Example/' + id + '.mp3',
    folderName: 'music', duration: 120000,
    importedMetadata: { title: id, titleSource: 'filename', artistNames: ['Band'], albumName: 'Example' },
    ...(url ? { onlineMetadata: { source: 'qq', coverUrl: url, artists: [], matchMode: 'manual', matchedAt: 0 } } : {}),
} as LocalSong);

it('resolves the existing indexed same-folder cohort and reflects donor update/removal', async () => {
    const own = makeSong('cover-database-empty');
    const donor = makeSong('cover-database-source', 'https://images.example/one');
    try {
        await putLocalSongs([own, donor]);
        expect(await resolveLocalPlaybackArtwork(own)).toBe('https://images.example/one');
        await putLocalSongs([makeSong(donor.id, 'https://images.example/two')]);
        expect(await resolveLocalPlaybackArtwork(own)).toBe('https://images.example/two');
        await removeLocalSong(donor.id);
        expect(await resolveLocalPlaybackArtwork(own)).toBeNull();
        expect((await appDatabase.local_music.get(own.id))?.onlineMetadata).toBeUndefined();
    } finally {
        await removeLocalSong(donor.id);
        await removeLocalSong(own.id);
    }
});

it('replaces stale native recovery artwork on current and queue without touching playback state', async () => {
    const track = makeSong('cover-restore-empty');
    const donor = makeSong('cover-restore-source', 'https://images.example/latest');
    const saved = {
        id: 17, name: 'saved', artists: [], album: { id: 0, name: 'Example', coverUrl: 'https://images.example/old' },
        sourceRef: { kind: 'local', mediaId: track.id }, durationMs: 120000,
    } as SongResult;
    const plan = { song: saved, queue: [saved, saved], positionMs: 14200, mode: 'shuffle', order: ['local:' + track.id] };
    try {
        await putLocalSongs([track, donor]);
        const restored = await refreshRecoveredLocalArtwork(plan);
        expect(restored.song.album.coverUrl).toBe('https://images.example/latest');
        expect(restored.queue.map(row => row.album.coverUrl)).toEqual(['https://images.example/latest', 'https://images.example/latest']);
        expect(restored.positionMs).toBe(plan.positionMs);
        expect(restored.order).toBe(plan.order);
        expect(restored.song.sourceRef).toBe(saved.sourceRef);
        await removeLocalSong(donor.id);
        const missing = await refreshRecoveredLocalArtwork(plan);
        expect(missing.song.album.coverUrl).toBeUndefined();
        expect(missing.queue.every(row => !row.album.coverUrl)).toBe(true);
        expect(saved.album.coverUrl).toBe('https://images.example/old');
    } finally {
        await removeLocalSong(donor.id);
        await removeLocalSong(track.id);
    }
});
