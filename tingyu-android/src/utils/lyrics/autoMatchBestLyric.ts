import { AmllDbPlatform, LyricData, LyricProviderSource, SongResult } from '../../types';
import { getOnlineMusicProvider } from '../../services/onlineMusic/providerRegistry';
import type { OnlineProviderId, ProviderLyricSearchAlias, ProviderLyricsResult } from '../../types/onlineMusic';
import { applyNeteaseChorusByTime } from './chorusEffects';
import type { NeteaseChorusRange } from './chorusEffects';
import { searchQQLyrics, fetchQQLyrics } from './providers/qqLyricProvider';
import { requestProviderLyrics } from '../../services/onlineMusic/lyricRequests';
import { fetchAmllDbLyrics, getAmllDbMusicIds } from './providers/amllDbProvider';
import { searchAmllDbLyricCandidates } from './lyricMatchSources';
import { normalizeLyricMatchDurationMs } from './duration';
import { AUTO_MATCH_MIN_SCORE, calculateMatchScoreDetails, isCoverSingersRecording, isSameSongTitleVersion } from './matchScore';
import { buildLyricSearchQuery } from './searchQuery';
import { buildLyricSourceOrder } from './sourcePriority';
import { resolveProviderLyricsChorus } from './chorusResolver';
import { hasRenderableLyrics } from './validity';
import type { LocalSongMetadataLyricCandidate } from './localSongMatchContext';

// src/utils/lyrics/autoMatchBestLyric.ts
// Utility module for preferring word-by-word lyrics while retaining a usable line-by-line fallback.

const PROVIDER_SEARCH_TIMEOUT_MS = 3500;
const PROVIDER_LYRIC_TIMEOUT_MS = 5000;
const AUTO_MATCH_SEARCH_LIMIT = 10;
const SHOULD_LOG_MATCH_DETAILS = import.meta.env.DEV;

type PlatformLyricSource = 'netease' | 'qq' | 'kugou';

const isPlatformLyricSource = (source: LyricProviderSource): source is PlatformLyricSource => (
    source === 'netease' || source === 'qq' || source === 'kugou'
);

const hasChorusMarkers = (lyrics: LyricData | null): boolean => (
    Boolean(lyrics?.lines.some(line => line.isChorus))
);

const getProviderChorusRanges = (providerId: OnlineProviderId, song: SongResult) => (
    getOnlineMusicProvider(providerId)?.lyrics?.getChorusRanges?.(song.id) ?? Promise.resolve([])
);

export interface AutoMatchProviderCandidate {
    providerId: PlatformLyricSource;
    song: SongResult;
    lyricsResult: ProviderLyricsResult;
}

export interface AutoMatchBestLyricOptions {
    album?: string;
    preferredSource?: LyricProviderSource;
    metadataCandidate?: LocalSongMetadataLyricCandidate;
    exactMatchOnly?: boolean;
    /**
     * Ask this one source and no other: its best-scoring song and that song's lyrics.
     * No other source (including AMLL DB) is tried, and nothing falls back.
     */
    onlySource?: LyricProviderSource;
    providerCandidate?: AutoMatchProviderCandidate;
    /**
     * The song has lyrics of its own (embedded or beside a local file, or its platform's) or its platform calls it
     * pure music (hasOwnLyricAnswer): an original's lyrics taken on a cover's timing alone never stand in for them.
     */
    songHasLyrics?: boolean;
    /**
     * Retry a platform search once without the album when the search with the album found no matching candidate.
     */
    retryWithoutAlbum?: boolean;
    /**
     * When an AMLL DB direct search wins, also look up a platform song in source order for cover/album details
     * without fetching that platform song's lyrics.
     */
    findPlatformSong?: boolean;
    alternateArtist?: () => Promise<string | null>;
    searchAlias?: () => Promise<ProviderLyricSearchAlias | null>;
    onOutcome?: (outcome: AutoMatchOutcome) => void;
    /** @deprecated Use providerCandidate so the baseline follows the song's provider. */
    neteaseCandidate?: {
        id: number | string;
        lyrics: LyricData | null;
        isPureMusic?: boolean;
        chorusRanges?: NeteaseChorusRange[];
    };
}

export type AutoMatchBestLyricMatch = {
    lyrics: LyricData;
    source: LyricProviderSource;
    id: number | string;
    qqMid?: string;
    kgHash?: string;
    song: SongResult;
    matchedLyricsProviderPlatform?: AmllDbPlatform;
    isPureMusic?: false;
    platformSong?: {
        source: PlatformLyricSource;
        song: SongResult;
    };
    /**
     * Taken on a cover's timing alone (MatchScoreDetails.coverTimingMatched), as the last resort: the lyrics are an
     * original's, and `song` is not this song. Its cover, artists and album are not this song's to take.
     */
    coverTimingOnly?: true;
};

export type AutoMatchBestLyricPureMusic = {
    isPureMusic: true;
    source?: LyricProviderSource;
    id?: number | string;
};

export type AutoMatchBestLyricResult = AutoMatchBestLyricMatch | AutoMatchBestLyricPureMusic | null;

export type AutoMatchOutcome = 'found' | 'none' | 'unreached';

const getNumericNeteaseId = (id: number | string): number | null => {
    const numericId = typeof id === 'number' ? id : Number(id);
    return Number.isSafeInteger(numericId) && numericId > 0 ? numericId : null;
};

const songKeyForSource = (source: PlatformLyricSource, song: Pick<SongResult, 'id' | 'qqMid' | 'kgHash' | 'sourceRef'>): string => {
    if (source === 'qq') {
        return String(song.qqMid ?? (song.sourceRef?.kind === 'online' ? song.sourceRef.mediaId : song.id));
    }
    if (source === 'kugou') {
        return String(song.kgHash ?? song.id).toUpperCase();
    }
    return String(song.id);
};

const isSelectedMetadataCandidate = (
    source: PlatformLyricSource,
    song: SongResult,
    candidate?: AutoMatchBestLyricOptions['metadataCandidate'],
): boolean => {
    if (!candidate || candidate.source !== source) return false;
    if (source === 'qq') {
        return String(song.qqMid ?? song.id) === String(candidate.songId) || String(song.id) === String(candidate.songId);
    }
    if (source === 'kugou') {
        return String(song.kgHash ?? song.id).toUpperCase() === String(candidate.songId).toUpperCase();
    }
    return String(song.id) === String(candidate.songId);
};

interface CandidatePick {
    song: SongResult | null;
    coverTiming: SongResult | null;
}

function selectBestCandidate(
    source: LyricProviderSource,
    songs: SongResult[],
    target: { title: string; artist: string; durationMs: number; album?: string },
): CandidatePick {
    const isReliableCandidate = (details: ReturnType<typeof calculateMatchScoreDetails>) =>
        details.titleMatched && details.identityMatched;
    const isAcceptedCandidate = (details: ReturnType<typeof calculateMatchScoreDetails>) =>
        isReliableCandidate(details) && details.score >= AUTO_MATCH_MIN_SCORE;

    // The cover singer's own recording, when one passes, goes first.
    const scored = songs
        .slice(0, AUTO_MATCH_SEARCH_LIMIT)
        .map((song) => {
            const details = calculateMatchScoreDetails(target, song, 'lyrics');
            return { song, details, coverSingers: isAcceptedCandidate(details) && isCoverSingersRecording(target, song) };
        })
        .sort((a, b) => Number(b.coverSingers) - Number(a.coverSingers) || b.details.score - a.details.score);

    if (SHOULD_LOG_MATCH_DETAILS) {
        for (const item of scored) {
            console.log(
                `[autoMatchBestLyric] ${source} candidate "${item.song.name}" score=${item.details.score} ` +
                `(title=${item.details.titleMatched ? 'hit' : 'miss'}, artist=${item.details.artistMatched ? 'hit' : 'miss'}, ` +
                `coverTiming=${item.details.coverTimingMatched ? 'hit' : 'miss'}, ` +
                `album=${item.details.albumMatched === null ? 'n/a' : (item.details.albumMatched ? 'hit' : 'miss')}, ` +
                `duration=${item.details.durationMatched === null ? 'n/a' : (item.details.durationMatched ? 'hit' : 'miss')})`
            );
        }
    }

    const best = scored.find(item => isReliableCandidate(item.details)) ?? scored[0];
    // The song taken on its identity is not kept again for the last resort.
    const coverTiming = scored.find(item => item.details.coverTimingMatched
        && !(item === best && isAcceptedCandidate(item.details)))?.song ?? null;
    if (!best) {
        return { song: null, coverTiming };
    }

    console.log(`[autoMatchBestLyric] Best ${source} candidate: "${best.song.name}" score=${best.details.score}`);
    if (!isReliableCandidate(best.details)) {
        console.log(`[autoMatchBestLyric] Skipping ${source} candidate because title and identity fields did not match`);
        return { song: null, coverTiming };
    }
    if (!isAcceptedCandidate(best.details)) {
        console.log(`[autoMatchBestLyric] Skipping ${source} candidate because score ${best.details.score} is below ${AUTO_MATCH_MIN_SCORE}`);
        return { song: null, coverTiming };
    }

    return { song: best.song, coverTiming };
}

// AMLL DB's own search gives entries with no duration, whose artists are one act's names in several languages.
// One is taken when its title matches naming the same cut (isSameSongTitleVersion) and one of its artist names matches.
function selectAmllDbSearchCandidate(
    songs: SongResult[],
    target: { title: string; artist: string; durationMs: number; album?: string },
): SongResult | null {
    const passing = songs
        .slice(0, AUTO_MATCH_SEARCH_LIMIT)
        .flatMap((song) => {
            if (!isSameSongTitleVersion(target, song)) return [];
            const best = (song.artists.length > 0 ? song.artists : [{ id: 0, name: '' }])
                .map(alias => calculateMatchScoreDetails(target, { ...song, artists: [alias] }))
                .filter(details => details.titleMatched && details.artistMatched)
                .sort((a, b) => b.score - a.score)
                .at(0);
            return best ? [{ song, score: best.score }] : [];
        })
        .sort((a, b) => b.score - a.score);
    const picked = passing.at(0);
    if (!picked) {
        console.log('[autoMatchBestLyric] No AMLLDB search entry matched the title, its version and an artist name');
        return null;
    }
    console.log(`[autoMatchBestLyric] Best AMLLDB search entry: "${picked.song.name}" score=${picked.score}`);
    return picked.song;
}

const AMLL_DB_SEARCH_END_SLACK_MS = 10_000;
const AMLL_DB_SEARCH_MIN_END_RATIO = 0.6;
const fitsSongDuration = (lyrics: LyricData, durationMs: number): boolean => {
    if (durationMs <= 0) return true;
    const endMs = lyrics.lines.reduce((end, line) => Math.max(end, line.endTime), 0) * 1000;
    return endMs <= durationMs + AMLL_DB_SEARCH_END_SLACK_MS && endMs >= durationMs * AMLL_DB_SEARCH_MIN_END_RATIO;
};

// Bounds slow remote providers so one source cannot block the whole automatic match.
async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string, fallback: T): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
        return await Promise.race([
            promise,
            new Promise<T>((resolve) => {
                timer = setTimeout(() => {
                    console.warn(`[autoMatchBestLyric] ${label} timed out after ${timeoutMs}ms`);
                    resolve(fallback);
                }, timeoutMs);
            }),
        ]);
    } finally {
        if (timer) {
            clearTimeout(timer);
        }
    }
}

interface AutoMatchRun {
    amllDbSearched: boolean;
    answered: boolean;
    failed: boolean;
}

const TIMED_OUT = Symbol('timed out');

async function matchUnderArtist(
    title: string,
    artist: string,
    durationMs: number,
    options: AutoMatchBestLyricOptions,
    run: AutoMatchRun,
    searchesWithoutAlbum = false,
): Promise<AutoMatchBestLyricResult> {
    const searchQuery = buildLyricSearchQuery(title, artist, options.album);
    const albumlessQuery = buildLyricSearchQuery(title, artist);
    const queryWithoutAlbum = searchesWithoutAlbum && albumlessQuery !== searchQuery ? albumlessQuery : null;
    const normalizedDurationMs = normalizeLyricMatchDurationMs(durationMs);
    console.log(`[autoMatchBestLyric] Initiating best lyric auto-match for "${searchQuery}" (Duration: ${normalizedDurationMs}ms)`);
    const targetSong = { title, artist, album: options.album, durationMs: normalizedDurationMs };
    const providerCandidate = options.providerCandidate ?? (options.neteaseCandidate ? {
        providerId: 'netease' as const,
        song: {
            id: options.neteaseCandidate.id,
            name: title,
            artists: artist ? [{ id: 0, name: artist }] : [],
            album: { id: 0, name: options.album || '' },
            durationMs: normalizedDurationMs,
            sourceRef: { kind: 'online' as const, providerId: 'netease', mediaId: String(options.neteaseCandidate.id) },
        },
        lyricsResult: {
            lyrics: options.neteaseCandidate.lyrics,
            isPureMusic: options.neteaseCandidate.isPureMusic ?? false,
            chorusRanges: options.neteaseCandidate.chorusRanges ?? [],
        },
    } : undefined);
    const activeProviderChorusRanges: NeteaseChorusRange[] = providerCandidate?.lyricsResult.chorusRanges ?? [];
    let discoveredNeteaseChorusRanges: NeteaseChorusRange[] = [];
    const bestCandidates = new Map<PlatformLyricSource, SongResult | null>();
    const coverTimingCandidates = new Map<PlatformLyricSource, SongResult>();
    const songHasLyrics = options.songHasLyrics === true
        || hasOwnLyricAnswer(providerCandidate?.lyricsResult.lyrics, providerCandidate?.lyricsResult.isPureMusic);
    let lineByLineFallback = null as AutoMatchBestLyricMatch | null;

    const searchOrder: LyricProviderSource[] = options.onlySource
        ? [options.onlySource]
        : options.exactMatchOnly && options.metadataCandidate
            ? [options.metadataCandidate.source]
            : buildLyricSourceOrder(options.preferredSource);

    const searchPlatformSongs = async (source: PlatformLyricSource, query: string): Promise<SongResult[] | typeof TIMED_OUT> => {
        const searchPromise = (async (): Promise<SongResult[]> => {
            if (source === 'netease') {
                const res = await getOnlineMusicProvider('netease')?.search?.searchSongs(query, AUTO_MATCH_SEARCH_LIMIT, 0);
                return res?.items || [];
            }
            if (source === 'qq') {
                return (await searchQQLyrics(query, 1, AUTO_MATCH_SEARCH_LIMIT)) ?? [];
            }
            const page = await getOnlineMusicProvider('kugou')?.search?.searchSongs(query, AUTO_MATCH_SEARCH_LIMIT, 0);
            return page?.items || [];
        })();
        const songs = await withTimeout<SongResult[] | typeof TIMED_OUT>(
            searchPromise,
            PROVIDER_SEARCH_TIMEOUT_MS,
            `${source} search`,
            TIMED_OUT,
        );
        if (songs === TIMED_OUT) {
            run.failed = true;
            return TIMED_OUT;
        }
        run.answered = true;
        return songs;
    };

    const findBestCandidate = async (source: PlatformLyricSource): Promise<SongResult | null> => {
        if (providerCandidate?.providerId === source) return providerCandidate.song;
        const picked = options.metadataCandidate?.source === source ? options.metadataCandidate : undefined;
        if (picked && source === 'netease') {
            const songId = getNumericNeteaseId(picked.songId);
            return songId ? {
                id: songId,
                name: title,
                artists: artist ? [{ id: 0, name: artist }] : [],
                album: { id: 0, name: options.album || '' },
                durationMs: normalizedDurationMs,
                sourceRef: { kind: 'online' as const, providerId: 'netease', mediaId: String(songId) },
            } : null;
        }

        const pickAmong = (songs: SongResult[], isRetry: boolean): SongResult | null => {
            if (picked) {
                const exactCandidate = songs.find(song => isSelectedMetadataCandidate(source, song, picked));
                if (exactCandidate || options.exactMatchOnly) {
                    return exactCandidate ?? null;
                }
            }
            const pick = selectBestCandidate(source, songs, targetSong);
            if (!isRetry && pick.coverTiming && !coverTimingCandidates.has(source)) {
                coverTimingCandidates.set(source, pick.coverTiming);
            }
            return pick.song;
        };

        const songs = await searchPlatformSongs(source, searchQuery);
        if (songs === TIMED_OUT) return null;
        const found = pickAmong(songs, false);
        if (found || !queryWithoutAlbum) return found;
        console.log(`[autoMatchBestLyric] ${source}: none taken for "${searchQuery}"; searching again as "${queryWithoutAlbum}"`);
        const songsWithoutAlbum = await searchPlatformSongs(source, queryWithoutAlbum);
        return songsWithoutAlbum === TIMED_OUT ? null : pickAmong(songsWithoutAlbum, true);
    };

    const getBestCandidate = async (source: PlatformLyricSource): Promise<SongResult | null> => {
        const found = bestCandidates.get(source);
        if (found !== undefined) return found;
        try {
            const candidate = await findBestCandidate(source);
            bestCandidates.set(source, candidate);
            return candidate;
        } catch (error) {
            bestCandidates.set(source, null);
            run.failed = true;
            throw error;
        }
    };

    const getProcessed = async (source: PlatformLyricSource, song: SongResult): Promise<ProviderLyricsResult | null> => {
        if (providerCandidate?.providerId === source && songKeyForSource(source, providerCandidate.song) === songKeyForSource(source, song)) {
            if (providerCandidate.lyricsResult.failure) {
                run.failed = true;
                return null;
            }
            return providerCandidate.lyricsResult;
        }
        const fetchPromise = requestProviderLyrics(source, 'match:' + songKeyForSource(source, song), async () => {
            if (source === 'netease') {
                return (await getOnlineMusicProvider('netease')?.lyrics?.getLyrics(song))
                    ?? { lyrics: null, isPureMusic: false, failure: { kind: 'unavailable' } };
            }
            if (source === 'kugou') {
                return (await getOnlineMusicProvider('kugou')?.lyrics?.getLyrics(song))
                    ?? { lyrics: null, isPureMusic: false, failure: { kind: 'unavailable' } };
            }
            const lyrics = await fetchQQLyrics(song, {
                chorusRanges: activeProviderChorusRanges.length > 0
                    ? activeProviderChorusRanges
                    : discoveredNeteaseChorusRanges,
            });
            return { lyrics: lyrics ?? null, isPureMusic: false };
        });

        let fetched: ProviderLyricsResult | null | typeof TIMED_OUT;
        try {
            fetched = await withTimeout<ProviderLyricsResult | null | typeof TIMED_OUT>(
                fetchPromise,
                PROVIDER_LYRIC_TIMEOUT_MS,
                `${source} lyric fetch for ${song.id}`,
                TIMED_OUT,
            );
        } catch (error) {
            run.failed = true;
            throw error;
        }
        if (fetched === TIMED_OUT || fetched?.failure) {
            run.failed = true;
            return null;
        }
        run.answered = true;
        return fetched;
    };

    // Applies chorus behavior from the active provider result to whichever lyric source wins.
    const resolveMatchedLyrics = async (
        lyrics: LyricData,
        sourceResult: ProviderLyricsResult | null,
        sourceProviderId: 'netease' | 'kugou',
        sourceSong: SongResult,
    ): Promise<LyricData> => {
        const providerResult = providerCandidate
            ? { ...providerCandidate.lyricsResult, lyrics, isPureMusic: false }
            : { ...(sourceResult ?? { isPureMusic: false }), lyrics, isPureMusic: false };
        const resolved = await resolveProviderLyricsChorus(providerResult, {
            providerId: providerCandidate?.providerId ?? sourceProviderId,
            songId: providerCandidate?.song.id ?? sourceSong.id,
        });
        return resolved.result.lyrics ?? lyrics;
    };

    const platformMatch = async (
        source: PlatformLyricSource,
        song: SongResult,
        processed: ProviderLyricsResult,
        lyrics: LyricData,
    ): Promise<AutoMatchBestLyricMatch> => ({
        lyrics: source === 'qq'
            ? lyrics
            : await resolveMatchedLyrics(lyrics, processed, source, song),
        source,
        id: song.id,
        ...(song.qqMid ? { qqMid: song.qqMid } : {}),
        ...(song.kgHash ? { kgHash: song.kgHash } : {}),
        song,
    });

    const tryAmllDbCandidate = async (
        platform: AmllDbPlatform,
        song: SongResult,
    ): Promise<AutoMatchBestLyricMatch | null> => {
        console.log(`[autoMatchBestLyric] Probing AMLLDB ${platform}/${song.id} for "${song.name || title}"`);
        const musicIds = getAmllDbMusicIds(platform, song);
        const lyrics = await withTimeout(
            fetchAmllDbLyrics(platform, musicIds),
            PROVIDER_LYRIC_TIMEOUT_MS * Math.max(1, musicIds.length),
            `AMLLDB lyric fetch for ${platform}/${song.id}`,
            null,
        );
        if (!hasRenderableLyrics(lyrics)) {
            console.log(`[autoMatchBestLyric] AMLLDB ${platform}/${song.id} returned no TTML lyrics. Continuing with the next source.`);
            return null;
        }
        const chorusRanges = !hasChorusMarkers(lyrics)
            ? activeProviderChorusRanges.length > 0
                ? activeProviderChorusRanges
                : platform === 'ncm'
                    ? (discoveredNeteaseChorusRanges.length > 0
                        ? discoveredNeteaseChorusRanges
                        : await getProviderChorusRanges('netease', song))
                    : []
            : [];
        const decoratedLyrics = chorusRanges.length > 0
            ? applyNeteaseChorusByTime(lyrics, chorusRanges)
            : lyrics;

        console.log(`[autoMatchBestLyric] Found AMLLDB ${lyrics.isWordByWord ? 'word-by-word' : 'line-by-line'} lyric match from ${platform}!`);
        return {
            lyrics: decoratedLyrics,
            source: 'amll',
            id: song.id,
            song,
            matchedLyricsProviderPlatform: platform,
            ...(platform === 'qq' ? { qqMid: song.qqMid } : {}),
        };
    };

    const tryPlatformSource = async (source: PlatformLyricSource): Promise<AutoMatchBestLyricResult> => {
        const song = await getBestCandidate(source);
        if (!song) return null;
        console.log(`[autoMatchBestLyric] Checking ${source} candidate: "${song.name}" by "${song.artists?.map(a => a.name).join(', ')}"`);
        const processed = await getProcessed(source, song);
        if (!processed) return null;

        if (processed.isPureMusic) {
            console.log(`[autoMatchBestLyric] ${source} candidate "${song.name}" is pure music. Skipping alternative lyric sources.`);
            return { isPureMusic: true, source, id: source === 'kugou' ? (song.kgHash ?? song.id) : song.id };
        }
        if (source === 'netease' && processed.chorusRanges && processed.chorusRanges.length > 0) {
            discoveredNeteaseChorusRanges = processed.chorusRanges;
        }
        if (!hasRenderableLyrics(processed.lyrics)) return null;

        const match = await platformMatch(source, song, processed, processed.lyrics);
        const acceptsExactNonWordByWord = options.exactMatchOnly
            && isSelectedMetadataCandidate(source, song, options.metadataCandidate);
        if (processed.lyrics.isWordByWord || acceptsExactNonWordByWord || options.onlySource === source) {
            console.log(`[autoMatchBestLyric] Found accepted ${source} lyric match!`);
            return match;
        }
        lineByLineFallback ??= match;
        console.log(`[autoMatchBestLyric] Keeping ${source} line-by-line lyrics as fallback while checking for word-by-word lyrics.`);
        return null;
    };

    const findAmllDbSearchCandidate = async (): Promise<SongResult | null> => {
        if (!title.trim() || !artist.trim()) {
            console.log('[autoMatchBestLyric] Skipping AMLLDB search because the title or artist is empty.');
            return null;
        }
        if (run.amllDbSearched) {
            console.log('[autoMatchBestLyric] Skipping AMLLDB search because this song was already searched there once.');
            return null;
        }
        run.amllDbSearched = true;
        const songs = await withTimeout<SongResult[] | typeof TIMED_OUT>(
            searchAmllDbLyricCandidates(searchQuery, targetSong),
            PROVIDER_SEARCH_TIMEOUT_MS,
            'amll search',
            TIMED_OUT,
        ).catch((error: unknown): typeof TIMED_OUT => {
            console.warn('[autoMatchBestLyric] AMLLDB search failed:', error);
            return TIMED_OUT;
        });
        if (songs === TIMED_OUT) {
            run.failed = true;
            return null;
        }
        return selectAmllDbSearchCandidate(songs, targetSong);
    };

    const tryAmllDb = async (): Promise<AutoMatchBestLyricResult> => {
        const probe = async (
            platform: AmllDbPlatform,
            song: SongResult,
            fits: (lyrics: LyricData) => boolean = () => true,
        ): Promise<AutoMatchBestLyricMatch | null> => {
            const found = await tryAmllDbCandidate(platform, song);
            const result = found && fits(found.lyrics) ? found : null;
            if (found && !result) {
                console.log(`[autoMatchBestLyric] AMLLDB ${platform}/${song.id} lyrics end at a time that does not fit the song's duration; taken for another cut.`);
            }
            if (result && !result.lyrics.isWordByWord) lineByLineFallback ??= result;
            return result;
        };
        let platformCandidateHasLyrics = false;

        if (options.metadataCandidate?.source === 'qq') {
            const qqCandidate = await getBestCandidate('qq').catch((error: unknown) => {
                console.warn('[autoMatchBestLyric] QQ search for AMLLDB probe failed:', error);
                return null;
            });
            if (qqCandidate && isSelectedMetadataCandidate('qq', qqCandidate, options.metadataCandidate)) {
                const result = await probe('qq', qqCandidate);
                if (result?.lyrics.isWordByWord) return result;
                platformCandidateHasLyrics ||= result !== null;
            }
        }

        const neteaseCandidate = await getBestCandidate('netease').catch((error: unknown) => {
            console.warn('[autoMatchBestLyric] The search for the AMLLDB probe\'s candidate failed:', error);
            return null;
        });
        if (neteaseCandidate) {
            const result = await probe('ncm', neteaseCandidate);
            if (result?.lyrics.isWordByWord) return result;
            platformCandidateHasLyrics ||= result !== null;
        }

        if (platformCandidateHasLyrics) {
            console.log('[autoMatchBestLyric] AMLLDB has only line-by-line lyrics under the platform candidate; not searching AMLLDB.');
            return null;
        }

        const searched = await findAmllDbSearchCandidate();
        const platform = searched?.amllDbPlatform;
        if (!searched || !platform) return null;
        const result = await probe(platform, searched, lyrics => fitsSongDuration(lyrics, normalizedDurationMs));
        return result?.lyrics.isWordByWord ? result : null;
    };

    const findPlatformSong = async (search: boolean): Promise<AutoMatchBestLyricMatch['platformSong']> => {
        const lookup = async (): Promise<AutoMatchBestLyricMatch['platformSong']> => {
            for (const source of searchOrder) {
                if (!isPlatformLyricSource(source)) continue;
                let song: SongResult | null | undefined;
                try {
                    song = search ? await getBestCandidate(source) : bestCandidates.get(source);
                } catch (error) {
                    console.warn(`[autoMatchBestLyric] ${source} search for a platform song failed:`, error);
                    continue;
                }
                if (song) return { source, song };
            }
            return undefined;
        };
        return search
            ? await withTimeout(lookup(), PROVIDER_SEARCH_TIMEOUT_MS, 'Platform song lookup', undefined)
            : await lookup();
    };

    const withPlatformSong = async <T extends AutoMatchBestLyricResult>(result: T): Promise<T> => {
        if (!result || 'isPureMusic' in result && result.isPureMusic) return result;
        if (result.source !== 'amll' || !result.song.amllDbPlatform) return result;
        const platformSong = await findPlatformSong(false) ?? (options.findPlatformSong ? await findPlatformSong(true) : undefined);
        return platformSong ? { ...result, platformSong } : result;
    };

    const trySource = async (source: LyricProviderSource): Promise<AutoMatchBestLyricResult> => {
        try {
            return isPlatformLyricSource(source)
                ? await tryPlatformSource(source)
                : source === 'amll' ? await tryAmllDb() : null;
        } catch (error) {
            console.error(`[autoMatchBestLyric] ${source} search/fetch failed:`, error);
            return null;
        }
    };

    for (const source of searchOrder) {
        const settled = await trySource(source);
        if (settled) return await withPlatformSong(settled);
    }

    if (lineByLineFallback) {
        console.log(`[autoMatchBestLyric] No word-by-word lyric match found; using ${lineByLineFallback.source} line-by-line fallback.`);
        return await withPlatformSong(lineByLineFallback);
    }

    // The last resort, for a cover with no lyrics of its own: an original's lyrics, its title the cover's without the
    // mark, of the same length.
    if (!songHasLyrics) {
        for (const source of searchOrder) {
            if (!isPlatformLyricSource(source)) continue;
            const song = coverTimingCandidates.get(source);
            if (!song) continue;
            try {
                const processed = await getProcessed(source, song);
                if (!processed || processed.isPureMusic || !hasRenderableLyrics(processed.lyrics)) continue;
                console.log(`[autoMatchBestLyric] Taking ${source} "${song.name}" on the cover's timing alone`);
                return { ...await platformMatch(source, song, processed, processed.lyrics), coverTimingOnly: true };
            } catch (error) {
                console.warn(`[autoMatchBestLyric] ${source} lyric fetch for the cover's timing failed:`, error);
            }
        }
    }

    console.log('[autoMatchBestLyric] No reliable lyric match found across any source.');
    return null;
}

export const hasOwnLyricAnswer = (lyrics: LyricData | null | undefined, isPureMusic?: boolean): boolean =>
    hasRenderableLyrics(lyrics ?? null) || isPureMusic === true;

const isLastResort = (result: AutoMatchBestLyricResult): boolean =>
    result !== null && !('isPureMusic' in result && result.isPureMusic) && result.coverTimingOnly === true;

const INSTRUMENTAL_MARKER = /instrumental|\binst\b|off\s*vocal|karaoke|伴奏|カラオケ|インスト/iu;

export async function autoMatchBestLyric(
    title: string,
    artist: string,
    durationMs: number,
    options: AutoMatchBestLyricOptions = {},
): Promise<AutoMatchBestLyricResult> {
    const run: AutoMatchRun = { amllDbSearched: false, answered: false, failed: false };
    const result = await matchUnderNames(title, artist, durationMs, options, run);
    options.onOutcome?.(result !== null ? 'found' : run.answered && !run.failed ? 'none' : 'unreached');
    return result;
}

async function matchUnderNames(
    title: string,
    artist: string,
    durationMs: number,
    options: AutoMatchBestLyricOptions,
    run: AutoMatchRun,
): Promise<AutoMatchBestLyricResult> {
    const match = await matchUnderArtist(title, artist, durationMs, options, run, options.retryWithoutAlbum === true);
    let best = match;
    if (match && (('isPureMusic' in match && match.isPureMusic) || (!('isPureMusic' in match && match.isPureMusic) && match.lyrics.isWordByWord)) && !isLastResort(match)) {
        return match;
    }
    if (options.searchAlias) {
        const alias = await withTimeout(options.searchAlias().catch(() => null), 10000, 'Song alias', null);
        const dropsInstrumental = alias !== null && INSTRUMENTAL_MARKER.test(title) && !INSTRUMENTAL_MARKER.test(alias.title);
        if (alias && alias.title !== title && !dropsInstrumental) {
            console.log(`[autoMatchBestLyric] Searching again as "${alias.title}" by "${alias.artist}"`);
            const result = await matchUnderArtist(alias.title, alias.artist, durationMs, { ...options, album: alias.album || options.album }, run);
            if (isLastResort(result)) {
                best ??= result;
            } else if (result && (!best || isLastResort(best) || (!('isPureMusic' in result && result.isPureMusic) && result.lyrics.isWordByWord))) {
                return result;
            }
        }
    }
    if ((best && !isLastResort(best)) || !options.alternateArtist) return best;
    const alternate = await withTimeout(
        options.alternateArtist().catch(() => null),
        PROVIDER_SEARCH_TIMEOUT_MS,
        'Alternate artist name',
        null,
    );
    if (!alternate || alternate === artist) return best;
    console.log(`[autoMatchBestLyric] Searching again with the artist as "${alternate}"`);
    const alternateMatch = await matchUnderArtist(title, alternate, durationMs, options, run);
    return alternateMatch && !isLastResort(alternateMatch) ? alternateMatch : best ?? alternateMatch;
}
