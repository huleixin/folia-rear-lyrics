import { describe, expect, it } from 'vitest';
import type { LocalSong } from '@/types';
import { needsLocalSongCoverMatch, noteLocalSongCoverMatchRun } from '@/utils/lyrics/localSongCoverMatch';

// test/unit/lyrics/localSongCoverMatch.test.ts

const song = (id: string, patch: Partial<LocalSong> = {}): LocalSong => ({
    id,
    fileName: 'song.flac',
    filePath: 'Library/song.flac',
    title: 'Song',
    titleOrigin: 'import',
    importedMetadata: { title: 'Song', titleSource: 'embedded', artistNames: ['Artist'] },
    duration: 200_000,
    fileSize: 1,
    mimeType: 'audio/flac',
    addedAt: 1,
    ...patch,
});

describe('needsLocalSongCoverMatch', () => {
    it('skips only AMLL-only songs without online details once already tried this run', () => {
        const amllOnly = song('amll-no-details', {
            matchedLyricsSource: 'amll',
            matchedLyrics: { lines: [], isWordByWord: true },
        });
        expect(needsLocalSongCoverMatch(amllOnly)).toBe(true);
        noteLocalSongCoverMatchRun(amllOnly);
        expect(needsLocalSongCoverMatch(amllOnly)).toBe(false);

        const withOnlineCover = song('with-online-cover', {
            onlineMetadata: { source: 'netease', artists: [], coverUrl: 'https://example.com/a.jpg', matchMode: 'auto', matchedAt: 1 },
        });
        expect(needsLocalSongCoverMatch(withOnlineCover)).toBe(false);

        const withLocalCover = song('with-local-cover', { localCoverAssetId: 'cover-1' });
        expect(needsLocalSongCoverMatch(withLocalCover)).toBe(false);
    });

    it('keeps trying other songs without AMLL-only fallback state', () => {
        const plain = song('plain-no-cover');
        noteLocalSongCoverMatchRun(plain);
        expect(needsLocalSongCoverMatch(plain)).toBe(true);
    });
});
