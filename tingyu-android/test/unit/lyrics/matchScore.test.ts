import { describe, expect, it } from 'vitest';
import type { SongResult } from '@/types';
import { AUTO_MATCH_MIN_SCORE, calculateMatchScore, calculateMatchScoreDetails, normalizeLyricMatchText, type MatchScoreDetails } from '@/utils/lyrics/matchScore';

// test/unit/lyrics/matchScore.test.ts

describe('calculateMatchScore', () => {
    it('keeps non-Chinese international letters while removing punctuation', () => {
        expect(normalizeLyricMatchText('さよならの夏 - Café!')).toBe('sayonarano夏 café');
        expect(normalizeLyricMatchText('안녕, мир?')).toBe('안녕 мир');
    });

    it('normalizes accidental ms * 1000 durations before scoring', () => {
        const score = calculateMatchScore(
            {
                title: 'Night of Bloom (feat. nayuta)',
                artist: 'Kirara Magic/Xomu/nayuta',
                durationMs: 286000000
            },
            {
                id: 201,
                name: 'Night of Bloom',
                artists: [
                    { id: 1, name: 'Kirara Magic' },
                    { id: 2, name: 'Xomu' },
                    { id: 3, name: 'nayuta' }
                ],
                album: { id: 1, name: 'Night of Bloom' },
                durationMs: 286000
            }
        );

        expect(score).toBeGreaterThanOrEqual(85);
    });

    it('keeps same-title same-duration candidates below the threshold when both artist and album miss', () => {
        const score = calculateMatchScore(
            {
                title: 'Night of Bloom (feat. nayuta)',
                artist: 'Kirara Magic/Xomu/nayuta',
                album: 'Night of Bloom',
                durationMs: 286000
            },
            {
                id: 202,
                name: 'Night of Bloom',
                artists: [{ id: 1, name: 'Ayrex' }],
                album: { id: 1, name: 'First Love' },
                durationMs: 286000
            }
        );

        expect(score).toBeLessThan(75);
    });

    it('allows a strong album hit to identify providers with unreliable artist fields', () => {
        const details = calculateMatchScoreDetails(
            {
                title: 'SAKURAスキップ',
                artist: '高田憂希/山口愛/戸田めぐみ/竹尾歩美',
                album: 'TVアニメ「NEW GAME!」オープニングテーマ「SAKURAステップ」',
                durationMs: 249000
            },
            {
                id: 401,
                name: 'SAKURAスキップ',
                artists: [{ id: 1, name: 'fourfolium' }],
                album: { id: 1, name: 'TVアニメ「NEW GAME!」オープニングテーマ「SAKURAステップ」' },
                durationMs: 249000
            }
        );

        expect(details.titleMatched).toBe(true);
        expect(details.artistMatched).toBe(false);
        expect(details.albumMatched).toBe(true);
        expect(details.durationMatched).toBe(true);
        expect(details.score).toBeGreaterThanOrEqual(75);
    });

    it('treats parenthesized title translations as aliases but keeps version markers significant', () => {
        const aliasDetails = calculateMatchScoreDetails(
            {
                title: 'SAKURAスキップ',
                artist: '高田憂希/山口愛/戸田めぐみ/竹尾歩美',
                album: 'TVアニメ「NEW GAME!」オープニングテーマ「SAKURAステップ」',
                durationMs: 249000
            },
            {
                id: 402,
                name: 'SAKURAスキップ (樱花跳)',
                artists: [{ id: 1, name: 'fourfolium' }],
                album: { id: 1, name: 'TVアニメ「NEW GAME!」オープニングテーマ「SAKURAステップ」' },
                durationMs: 249000
            }
        );
        const instrumentalDetails = calculateMatchScoreDetails(
            {
                title: 'SAKURAスキップ',
                artist: '高田憂希/山口愛/戸田めぐみ/竹尾歩美',
                album: 'TVアニメ「NEW GAME!」オープニングテーマ「SAKURAステップ」',
                durationMs: 249000
            },
            {
                id: 403,
                name: 'SAKURAスキップ (instrumental)',
                artists: [{ id: 1, name: 'fourfolium' }],
                album: { id: 1, name: 'TVアニメ「NEW GAME!」オープニングテーマ「SAKURAステップ」' },
                durationMs: 249000
            }
        );

        expect(aliasDetails.titleMatched).toBe(true);
        expect(aliasDetails.score).toBeGreaterThanOrEqual(75);
        expect(instrumentalDetails.score).toBeLessThan(aliasDetails.score);
    });

    it('gives duration enough weight to penalize otherwise similar wrong-length results', () => {
        const exactDurationScore = calculateMatchScore(
            {
                title: 'Song Title',
                artist: 'Artist Name',
                album: 'Album Name',
                durationMs: 200000
            },
            {
                id: 301,
                name: 'Song Title',
                artists: [{ id: 1, name: 'Artist Name' }],
                album: { id: 1, name: 'Album Name' },
                durationMs: 200000
            }
        );
        const wrongDurationScore = calculateMatchScore(
            {
                title: 'Song Title',
                artist: 'Artist Name',
                album: 'Album Name',
                durationMs: 200000
            },
            {
                id: 302,
                name: 'Song Title',
                artists: [{ id: 1, name: 'Artist Name' }],
                album: { id: 1, name: 'Album Name' },
                durationMs: 245000
            }
        );

        expect(exactDurationScore).toBe(100);
        expect(wrongDurationScore).toBeLessThan(75);
    });

    it('marks duration as matched only when the difference is at most three seconds', () => {
        const target = {
            title: 'Song Title',
            artist: 'Artist Name',
            durationMs: 200000
        };
        const result = {
            id: 303,
            name: 'Song Title',
            artists: [{ id: 1, name: 'Artist Name' }],
            album: { id: 1, name: 'Album Name' }
        };

        expect(calculateMatchScoreDetails(target, { ...result, durationMs: 203000 }).durationMatched).toBe(true);
        expect(calculateMatchScoreDetails(target, { ...result, durationMs: 203001 }).durationMatched).toBe(false);
    });

    it('strips feat. tags from album and handles partial artist arrays safely', () => {
        const details = calculateMatchScoreDetails(
            {
                title: 'イグニッション',
                artist: '*Luna, ゆある, ねんね',
                album: 'イグニッション',
                durationMs: 200000
            },
            {
                id: 501,
                name: 'イグニッション (feat. Yuaru、Nenne)',
                artists: [{ id: 1, name: '*Luna' }],
                album: { id: 1, name: 'イグニッション (feat. Yuaru、Nenne)' },
                durationMs: 200000
            }
        );

        expect(details.titleMatched).toBe(true);
        expect(details.artistMatched).toBe(true);
        expect(details.albumMatched).toBe(true);
        expect(details.score).toBeGreaterThanOrEqual(90);
    });

    it('normalizes traditional chinese to simplified and katakana to romaji', () => {
        const details = calculateMatchScoreDetails(
            {
                title: '深藍',
                artist: 'ルルティア',
                album: 'NODE from R',
                durationMs: 200000
            },
            {
                id: 601,
                name: '深蓝',
                artists: [{ id: 1, name: 'RURUTIA' }],
                album: { id: 1, name: 'NODE from R' },
                durationMs: 200000
            }
        );

        expect(details.titleMatched).toBe(true);
        expect(details.artistMatched).toBe(true);
        expect(details.score).toBeGreaterThanOrEqual(95);
    });
});

const scored = (name: string, artists: string[], album = '', durationMs = 200_000): SongResult => ({
    id: 1,
    name,
    artists: artists.map((artistName, index) => ({ id: index + 1, name: artistName })),
    album: { id: 0, name: album },
    durationMs,
});

const takenForLyrics = (details: MatchScoreDetails): boolean => (
    details.titleMatched && details.identityMatched && details.score >= AUTO_MATCH_MIN_SCORE
);

describe('matchScore PR #1455 identity, version, and similarity guards', () => {
    it('rejects Latin anagrams and substring artist accidents', () => {
        const lemon = { title: 'Lemon', artist: '米津玄師', durationMs: 200_000 };
        for (const other of ['Melon', 'Lemonade', 'Mole']) {
            expect(calculateMatchScoreDetails(lemon, scored(other, ['米津玄師'])).titleMatched).toBe(false);
        }
        expect(calculateMatchScoreDetails({ title: 'Story', artist: 'Ai', durationMs: 200_000 }, scored('Story', ['Ai Otsuka'])).artistMatched).toBe(false);
        expect(calculateMatchScoreDetails({ title: 'Target Song', artist: 'TENMON', durationMs: 200_000 }, scored('Target Song', ['Someone Else'])).artistMatched).toBe(false);
    });

    it('rejects same-title different-artist even when album names match in the same script', () => {
        const target = { title: 'Target Song', artist: 'Target Artist', album: 'Target Album', durationMs: 200_000 };
        const other = scored('Target Song', ['Someone Else'], 'Target Album');
        const details = calculateMatchScoreDetails(target, other, 'lyrics');
        expect(details.albumMatched).toBe(true);
        expect(details.identityMatched).toBe(false);
        expect(details.score).toBeLessThan(AUTO_MATCH_MIN_SCORE);

        const ost = { title: 'Main Theme', artist: 'TENMON', album: 'Kumo no Mukou, Yakusoku no Basho Original Soundtrack', durationMs: 88_000 };
        expect(takenForLyrics(calculateMatchScoreDetails(ost, scored('Main Theme', ['Nobuo Uematsu'], 'Final Fantasy Original Soundtrack', 88_000), 'lyrics'))).toBe(false);
    });

    it('identifies cross-script artist via matching album only when writing systems do not collide', () => {
        const cross = calculateMatchScoreDetails(
            { title: 'Lemon', artist: '米津玄師', album: 'STRAY SHEEP', durationMs: 200_000 },
            scored('Lemon', ['Kenshi Yonezu'], 'STRAY SHEEP'),
            'lyrics',
        );
        expect(cross.artistMatched).toBe(false);
        expect(cross.identityMatched).toBe(true);
        expect(takenForLyrics(cross)).toBe(true);

        const collided = calculateMatchScoreDetails(
            { title: '夜に駆ける', artist: 'ヨルシカ', album: '夜に駆ける', durationMs: 200_000 },
            scored('夜に駆ける', ['結城さくな'], '夜に駆ける'),
            'lyrics',
        );
        expect(collided.identityMatched).toBe(false);
        expect(takenForLyrics(collided)).toBe(false);
    });

    it('separates backing tracks, live takes, and different language versions', () => {
        for (const [title, other] of [
            ['Song Title', 'Song Title (Off Vocal)'],
            ['Song Title', 'Song Title (Instrumental)'],
            ['Song Title', 'Song Title (伴奏)'],
            ['Song Title (Off Vocal)', 'Song Title'],
            ['Lemon', 'Lemon (Japanese)'],
            ['Song', 'Song - English Version'],
        ]) {
            expect(calculateMatchScoreDetails({ title, artist: 'Aimer', album: 'Album', durationMs: 200_000 }, scored(other, ['Aimer'], 'Album'), 'lyrics').titleMatched).toBe(false);
        }
        expect(calculateMatchScoreDetails({ title: '小幸运', artist: '周深', durationMs: 200_000 }, scored('小幸运 (Live)', ['周深']), 'lyrics').titleMatched).toBe(false);
        expect(calculateMatchScoreDetails({ title: 'Fancy (Japanese ver.)', artist: 'TWICE', durationMs: 200_000 }, scored('FANCY -Japanese ver.-', ['TWICE'])).titleMatched).toBe(true);
    });

    it('matches Japanese kanji variants, iteration marks, and romanization variants cleanly', () => {
        for (const [a, b] of [['茅原実里', '茅原实里'], ['沢野弘之', '泽野弘之'], ['水樹奈々', '水樹奈奈'], ['Kotarou Oshio', 'Kotaro Oshio']]) {
            expect(calculateMatchScoreDetails({ title: 'Song', artist: a, durationMs: 200_000 }, scored('Song', [b])).artistMatched).toBe(true);
        }
        expect(calculateMatchScoreDetails({ title: 'Song', artist: '周杰伦', durationMs: 200_000 }, scored('Song', ['周华健'])).artistMatched).toBe(false);
    });
});

