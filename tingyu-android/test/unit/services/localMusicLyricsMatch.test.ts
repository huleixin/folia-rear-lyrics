import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LocalSong } from '@/types';
import { matchLyrics } from '@/services/localMusicService';
import { autoMatchBestLyric } from '@/utils/lyrics/autoMatchBestLyric';
import { applyMatchedMetadata } from '@/services/localLibraryCatalogService';
import { neteaseApi } from '@/services/netease';
import { getLocalLibraryCatalogSnapshot } from '@/services/localLibraryEntityRepository';

// test/unit/services/localMusicLyricsMatch.test.ts

const lyricSettings = vi.hoisted(() => ({
    autoUseBestLyric: true,
    preferredAlternativeLyricSource: 'amll',
    localLyricsPriority: 'local' as 'local' | 'online',
}));

vi.mock('@/utils/lyrics/autoMatchBestLyric', () => ({ autoMatchBestLyric: vi.fn() }));
vi.mock('@/services/localLibraryCatalogService', () => ({ applyMatchedMetadata: vi.fn() }));
vi.mock('@/services/localLibraryEntityRepository', () => ({
    getLocalLibraryCatalogSnapshot: vi.fn().mockResolvedValue({ entities: [], assignments: [] }),
}));
vi.mock('@/services/netease', () => ({
    neteaseApi: {
        cloudSearch: vi.fn(),
        getLyric: vi.fn(),
        getSongDetail: vi.fn(),
    },
}));
// Lyric sourcing moved to its own store; this suite drives it through the same fixture.
vi.mock('@/stores/useLyricSettingsStore', () => ({
    useLyricSettingsStore: {
        getState: () => lyricSettings,
    },
}));

const song = (): LocalSong => ({
    id: 'local-song',
    fileName: 'wrong-file.flac',
    filePath: 'Library/wrong-file.flac',
    title: 'Correct title',
    titleOrigin: 'manual-match',
    importedMetadata: { title: 'Wrong title', titleSource: 'filename', artistNames: ['Wrong artist'], albumName: 'Wrong album' },
    onlineMetadata: {
        source: 'netease', songId: 987, title: 'Correct title', artists: [{ name: 'Correct artist' }],
        album: { name: 'Correct album' }, matchMode: 'manual', matchedAt: 1,
    },
    duration: 200000,
    fileSize: 1,
    mimeType: 'audio/flac',
    addedAt: 1,
});

describe('localMusicService lyric matching', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        lyricSettings.localLyricsPriority = 'local';
        vi.mocked(applyMatchedMetadata).mockResolvedValue(undefined);
        vi.mocked(getLocalLibraryCatalogSnapshot).mockResolvedValue({ entities: [], assignments: [] });
    });

    it('never matches a song the user marked as instrumental', async () => {
        lyricSettings.localLyricsPriority = 'online';
        const marked = { ...song(), markedPureMusic: true, matchedIsPureMusic: true, hasManualLyricSelection: false };

        await expect(matchLyrics(marked)).resolves.toBeNull();

        expect(autoMatchBestLyric).not.toHaveBeenCalled();
        expect(neteaseApi.cloudSearch).not.toHaveBeenCalled();
        expect(applyMatchedMetadata).not.toHaveBeenCalled();
    });

    it('passes the selected metadata identity into playback matching without replacing it', async () => {
        const lyrics = { lines: [], isWordByWord: true };
        vi.mocked(autoMatchBestLyric).mockResolvedValue({
            lyrics,
            source: 'netease',
            id: 987,
            song: {
                id: 987,
                name: 'Correct title',
                artists: [{ id: 1, name: 'Correct artist' }],
                album: { id: 2, name: 'Correct album' },
                durationMs: 200000,
            },
        });
        const localSong = song();

        await expect(matchLyrics(localSong)).resolves.toBe(lyrics);

        expect(autoMatchBestLyric).toHaveBeenCalledWith('Correct title', 'Correct artist', 200000, {
            album: 'Correct album',
            preferredSource: 'amll',
            metadataCandidate: { source: 'netease', songId: 987 },
            exactMatchOnly: false,
            retryWithoutAlbum: true,
            songHasLyrics: false,
        });
        expect(neteaseApi.cloudSearch).not.toHaveBeenCalled();
        expect(applyMatchedMetadata).toHaveBeenCalledWith('local-song', {}, expect.objectContaining({
            lyricsOnly: true,
            skipIfMarkedPureMusic: true,
            skipIfManualLyrics: true,
            songPatch: expect.objectContaining({
                matchedLyricsSongId: 987,
                matchedLyricsSource: 'netease',
            }),
        }));
    });

    it('fetches and uses an online match when online lyrics are preferred over local lyrics', async () => {
        lyricSettings.localLyricsPriority = 'online';
        const lyrics = { lines: [], isWordByWord: true };
        vi.mocked(autoMatchBestLyric).mockResolvedValue({
            lyrics,
            source: 'netease',
            id: 987,
            song: {
                id: 987,
                name: 'Correct title',
                artists: [{ id: 1, name: 'Correct artist' }],
                album: { id: 2, name: 'Correct album' },
                durationMs: 200000,
            },
        });
        const localSong = {
            ...song(),
            hasLocalLyrics: true,
            localLyricsContent: '[00:00.00]Local lyrics',
        };

        await expect(matchLyrics(localSong)).resolves.toBe(lyrics);

        expect(autoMatchBestLyric).toHaveBeenCalledWith('Correct title', 'Correct artist', 200000, expect.objectContaining({
            preferredSource: 'amll',
            songHasLyrics: true,
        }));
        expect(localSong.matchedLyrics).toBe(lyrics);
    });

    it('never overwrites a manual lyric selection even when online priority or missing cover runs matchLyrics', async () => {
        lyricSettings.localLyricsPriority = 'online';
        const manualLyrics = { lines: [{ startTime: 0, endTime: 2, fullText: 'Manual', words: [] }], isWordByWord: false };
        const manualSong: LocalSong = {
            ...song(),
            onlineMetadata: undefined,
            hasManualLyricSelection: true,
            lyricsSource: 'online',
            matchedLyrics: manualLyrics,
            matchedLyricsSongId: 111,
            matchedLyricsSource: 'qq',
        };

        await matchLyrics(manualSong);

        expect(autoMatchBestLyric).not.toHaveBeenCalled();
        expect(manualSong.matchedLyrics).toBe(manualLyrics);
        expect(manualSong.matchedLyricsSongId).toBe(111);
    });

    it('writes AMLL direct search lyrics without overwriting metadata when platformSong is absent, and never copies coverTimingOnly metadata', async () => {
        const ttmlLyrics = { lines: [{ startTime: 0, endTime: 5, fullText: 'Test', words: [{ text: 'Test', startTime: 0, endTime: 5 }] }], isWordByWord: true };
        const amllOnlySong = { ...song(), onlineMetadata: undefined };
        vi.mocked(autoMatchBestLyric).mockResolvedValue({
            lyrics: ttmlLyrics,
            source: 'amll',
            id: 555,
            matchedLyricsProviderPlatform: 'ncm',
            song: {
                id: 555,
                name: 'Song',
                artists: [{ id: 0, name: 'Alias One' }, { id: 0, name: 'Alias Two' }],
                album: { id: 0, name: '' },
                durationMs: 0,
                amllDbPlatform: 'ncm',
            },
        });

        await expect(matchLyrics(amllOnlySong)).resolves.toBe(ttmlLyrics);
        expect(applyMatchedMetadata).toHaveBeenCalledWith('local-song', {}, expect.objectContaining({
            lyricsOnly: true,
            skipIfManualLyrics: true,
        }));

        vi.mocked(applyMatchedMetadata).mockClear();
        vi.mocked(autoMatchBestLyric).mockResolvedValue({
            lyrics: ttmlLyrics,
            source: 'qq',
            id: 777,
            coverTimingOnly: true,
            song: {
                id: 777,
                name: 'Original Title',
                artists: [{ id: 1, name: 'Original Singer' }],
                album: { id: 1, name: 'Original Album', coverUrl: 'https://example.com/orig.jpg' },
                durationMs: 200000,
            },
        });

        await expect(matchLyrics({ ...song(), onlineMetadata: undefined })).resolves.toBe(ttmlLyrics);
        expect(applyMatchedMetadata).toHaveBeenCalledWith('local-song', {}, expect.objectContaining({
            lyricsOnly: true,
            skipIfManualLyrics: true,
        }));
    });
});
