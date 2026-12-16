import { describe, expect, it } from 'vitest';
import type { SongResult } from '@/types';
import { AUTO_MATCH_MIN_SCORE, calculateMatchScoreDetails, isSameSongTitleVersion } from '@/utils/lyrics/matchScore';
import { buildLyricSearchQuery } from '@/utils/lyrics/searchQuery';

// test/unit/lyrics/localMatchPreprocess.test.ts

const candidate = (name: string, artists: string[], album = '', durationMs = 240_000): SongResult => ({
    id: 1,
    name,
    artists: artists.map((artistName, index) => ({ id: index + 1, name: artistName })),
    album: { id: 0, name: album },
    durationMs,
});

const henceforth = { title: 'Henceforth / 結城さくな(Cover)', artist: 'Sakuna Ch. 結城さくな', album: '', durationMs: 240_000 };

describe('a title naming its performer', () => {
    it('matches the singer\'s own recording of a cover whose title names the singer', () => {
        const details = calculateMatchScoreDetails(henceforth, candidate('Henceforth', ['結城さくな']));
        expect(details.titleMatched).toBe(true);
        expect(details.artistMatched).toBe(true);
        expect(details.durationMatched).toBe(true);
        expect(details.score).toBeGreaterThanOrEqual(AUTO_MATCH_MIN_SCORE);
    });

    it('searches the title without the singer, keeping the cover mark', () => {
        expect(buildLyricSearchQuery(henceforth.title, henceforth.artist, henceforth.album)).toBe('Henceforth (Cover) - Sakuna Ch. 結城さくな');
    });

    it('reads the title without the singer only on that singer\'s recordings', () => {
        const sakunaYoru = { title: '夜に駆ける / 結城さくな', artist: 'Sakuna Ch. 結城さくな', album: '夜に駆ける', durationMs: 240_000 };
        expect(calculateMatchScoreDetails(sakunaYoru, candidate('夜に駆ける', ['YOASOBI'], '夜に駆ける')).score).toBeLessThan(AUTO_MATCH_MIN_SCORE);
        const adoLemon = { title: 'Lemon / Ado', artist: '米津玄師, Ado', album: 'Lemon', durationMs: 240_000 };
        const original = calculateMatchScoreDetails(adoLemon, candidate('Lemon', ['米津玄師'], 'Lemon'));
        expect(original.titleMatched).toBe(false);
        expect(original.score).toBeLessThan(AUTO_MATCH_MIN_SCORE);
        expect(calculateMatchScoreDetails(adoLemon, candidate('Lemon', ['Ado'], 'Lemon')).titleSimilarity).toBe(1);
    });

    it('keeps a slash that is part of the title when scoring', () => {
        const target = { title: 'Love / Hate', artist: 'Someone', durationMs: 240_000 };
        expect(calculateMatchScoreDetails(target, candidate('Love', ['Someone'])).titleMatched).toBe(false);
        expect(calculateMatchScoreDetails(target, candidate('Love / Hate', ['Someone'])).score).toBe(100);
        expect(buildLyricSearchQuery('Fate/Zero / LiSA', 'LiSA')).toBe('Fate/Zero - LiSA');
    });
});

describe('a title marking a cover', () => {
    const cover = { title: 'Song Title (Cover)', artist: 'Aimer', album: 'Covers Vol.1', durationMs: 240_000 };

    it('is the same song as the cover singer\'s own recording, on another album', () => {
        const details = calculateMatchScoreDetails(cover, candidate('Song Title', ['Aimer'], 'Song Title'));
        expect(details.titleSimilarity).toBe(1);
        expect(details.score).toBeGreaterThanOrEqual(AUTO_MATCH_MIN_SCORE);
        for (const mark of ['Song Title (cover)', 'Song Title【翻唱】', 'Song Title（カバー）']) {
            expect(calculateMatchScoreDetails({ ...cover, title: mark }, candidate('Song Title', ['Aimer'])).titleSimilarity).toBe(1);
        }
    });

    it('is not the original singer\'s recording, even on an album of the same name', () => {
        const details = calculateMatchScoreDetails(cover, candidate('Song Title', ['Kenshi Yonezu'], 'Covers Vol.1'));
        expect(details.artistMatched).toBe(false);
        expect(details.score).toBeLessThan(AUTO_MATCH_MIN_SCORE);
    });

    it('reads original timing for a cover only when lengths match and version/language match', () => {
        const coverLyrics = calculateMatchScoreDetails(
            { title: 'Lemon（Cover：米津玄師）', artist: 'Ado', album: 'Covers', durationMs: 240_000 },
            candidate('Lemon', ['米津玄師'], 'Lemon'),
            'lyrics',
        );
        expect(coverLyrics.coverTimingMatched).toBe(true);
        expect(coverLyrics.score).toBeLessThan(AUTO_MATCH_MIN_SCORE);

        const wrongLength = calculateMatchScoreDetails(cover, candidate('Song Title', ['Original'], 'Other', 250_000), 'lyrics');
        expect(wrongLength.coverTimingMatched).toBe(false);

        const liveOther = calculateMatchScoreDetails(cover, candidate('Song Title (Live)', ['Original']), 'lyrics');
        expect(liveOther.coverTimingMatched).toBe(false);

        const cnCover = calculateMatchScoreDetails({ title: 'Lemon (Cover) (中文)', artist: 'Singer', durationMs: 240_000 }, candidate('Lemon', ['米津玄師']), 'lyrics');
        expect(cnCover.coverTimingMatched).toBe(false);

        const eightD = calculateMatchScoreDetails({ title: 'Lemon (Cover)', artist: 'Singer', durationMs: 240_000 }, candidate('Lemon (8D Audio)', ['米津玄師']), 'lyrics');
        expect(eightD.coverTimingMatched).toBe(true);
    });

    it('keeps versioned cover marks distinct', () => {
        const target = { title: 'Lemon (Piano Cover)', artist: 'Animenz', durationMs: 240_000 };
        const plain = candidate('Lemon', ['Animenz']);
        expect(calculateMatchScoreDetails(target, plain).titleSimilarity).toBeLessThan(1);
        expect(isSameSongTitleVersion(target, plain)).toBe(false);
    });
});

describe('a channel-style artist name', () => {
    it('matches either half without conflating different members of the same agency', () => {
        expect(calculateMatchScoreDetails(henceforth, candidate('Henceforth', ['結城さくな'])).artistMatched).toBe(true);
        const gura = { title: 'Song Title (Cover)', artist: 'Gawr Gura Ch. hololive-EN', durationMs: 240_000 };
        const calli = calculateMatchScoreDetails(gura, candidate('Song Title', ['Mori Calliope Ch. hololive-EN']));
        expect(calli.artistMatched).toBe(false);
        expect(calli.score).toBeLessThan(AUTO_MATCH_MIN_SCORE);
    });
});
