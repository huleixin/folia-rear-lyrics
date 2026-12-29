import { OnlineProviderError } from '../types/onlineMusic';
import { readPersistentAudio } from './persistentAudioCache';
import { readSharedLyricRecord } from './sharedSongResources';
import { registerCachedAudioFormat, registerPlaybackResolution, sourceMatchesRequestedQuality } from './playingAudioFormat';
import { fileAudioFormat } from '../utils/actualAudioFormat';
import { parseEmbeddedMetadataAsync } from '../utils/localMetadataWorkerClient';
import { selectedLxScript } from './lxSource/selection';
import { LyricData, OnlineLyricsState, ReplayGainInfo, SongResult } from '../types';
import { saveToCache } from './db';
import { PrefetchedSongData, isUrlValid, updatePrefetchedAudioUrl } from './prefetchService';
import { isPureMusicLyricText } from '../utils/lyrics/pureMusic';
import { migrateLyricDataRenderHints } from '../utils/lyrics/renderHints';
import { loadOnlineLyricsState, markOnlineLyricsPureMusic, resolveOnlineLyrics, resolveOnlineLyricsPureMusic, saveOnlineLyricsState } from '../utils/onlineLyricsState';
import { autoMatchBestLyric } from '../utils/lyrics/autoMatchBestLyric';
import { hasRenderableLyrics } from '../utils/lyrics/validity';
import { createSafeObjectUrl } from '../utils/blobGuards';
import type { AudioQualityPreference, MediaId, OmniAudioSource } from '../types/onlineMusic';
import type { OnlineAudioSourceResult, PlaybackFailure } from '../types/playbackFailure';
import { omni } from './onlineMusic/omni';
import { getSongResourceCacheKey } from './onlineMusic/resourceKeys';
import { getCachedSongAudioBlob, getCachedSongReplayGain, getSongCacheWithLegacyMigration } from './onlineMusic/resourceCache';
import { toPlayableAudioUrl } from '../utils/appPlaybackHelpers';
import { getPlaybackSourceRef } from '../utils/appPlaybackGuards';
import { getProviderSongMetadata } from './onlineMusic/songMetadata';
import { useLyricSettingsStore } from '../stores/useLyricSettingsStore';
import { useOnlineProviderAccountStore } from '../stores/useOnlineProviderAccountStore';
import { saveLyricCacheSongMetadata } from './lyricExport/lyricCacheMetadata';
import { describeLyricsShape, noteLyricsDiagnostic } from '../utils/lyricsDiagnostics';
import { classifyMissingAudioUrl, classifyPlaybackError } from './playbackRecovery/onlinePlaybackFailure';
import { resolvePlaybackFailurePolicy, sleepForPlaybackRetry } from './playbackRecovery/playbackFailurePolicy';
import { getProviderPlaybackCooldown, noteProviderFailure } from './playbackRecovery/providerPlaybackCooldown';
import { noteOnlinePlaybackOutcome } from '../utils/onlinePlaybackDiagnostics';
import { isCachedSongAudioDistrusted } from './playbackRecovery/mediaCacheGuard';
import { diagnosticEvent } from './diagnostics/diagnosticLog';
import { isCapacitorAndroid } from '../platform/runtime';
import { probeNativePlaybackSource } from './probeAudioSource';

// QQ's bundled resolver, account recheck, source relay and loader retry all consume the
// same foreground budget. It is deliberately not applied to a selected custom script.
const QQ_FOREGROUND_RESOLVE_BUDGET_MS = 15_000;
const QQ_FOREGROUND_RETRY_MIN_MS = 5_000;

async function boundedQqResolution<T>(deadline: number, current: () => boolean,
    resolve: (signal: AbortSignal, current: () => boolean) => Promise<T>): Promise<T> {
    const controller = new AbortController();
    const remaining = deadline - Date.now();
    const timeoutError = () => new OnlineProviderError('timeout', 'QQ playback resolution budget exhausted', 'qq', undefined, undefined, undefined, { stage: 'resolve-budget' });
    if (remaining <= 0) throw timeoutError();
    if (!current()) throw new DOMException('Playback changed', 'AbortError');
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setInterval> | undefined;
    try {
        return await Promise.race([
            new Promise<never>((_, reject) => {
                timeout = setTimeout(() => { reject(timeoutError()); controller.abort(); }, remaining);
                poll = setInterval(() => {
                    if (!current()) { reject(new DOMException('Playback changed', 'AbortError')); controller.abort(); }
                }, 100);
            }),
            resolve(controller.signal, () => !controller.signal.aborted && current() && Date.now() < deadline),
        ]);
    } finally {
        clearTimeout(timeout);
        clearInterval(poll);
    }
}

export interface LoadOnlineAudioSourceOptions {
    stage?: 'resolve-url' | 'refresh' | 'restore';
    bypassMediaCache?: boolean;
    sameProvider?: boolean;
    exactQuality?: boolean;
    playbackCandidate?: SongResult;
    playbackMediaId?: string;
    requestId?: number;
    sourceChoice?: import('./onlineMusic/playbackFallback').SourceRelayChoice;
    excludedUrls?: ReadonlySet<string>;
    isCurrent?: () => boolean;
    retry?: {
        isCurrent: () => boolean;
        onRetrying?: (failure: PlaybackFailure, attempt: number) => void;
        sleep?: (ms: number) => Promise<void>;     // 测试注入；默认 sleepForPlaybackRetry
    };
}

/**
 * 解析一首在线歌曲的音源：媒体缓存 → 有效预取 → provider。
 * provider 失败时归一成 PlaybackFailure（不回写可用性、预取或缓存），按策略表对网络 / 超时做有限次静默重试，
 * 每次等待后检查请求是否仍是当前的；限流冷却期内不发请求。
 */
export async function loadOnlineSongAudioSource(
    song: SongResult,
    audioQuality: AudioQualityPreference,
    prefetched: PrefetchedSongData | null,
    options: LoadOnlineAudioSourceOptions = {},
): Promise<OnlineAudioSourceResult> {
    const lxSelected=!!selectedLxScript();
    // 缓存 blob 解码失败过（distrust）或调用方要求绕过时不读缓存；读缓存出错只记日志，继续走 provider。
    // resourceKeys scopes custom audio by script id + quality + provider-aware song key;
    // that path explicitly excludes legacy/platform entries when a custom source is selected.
    const useMediaCache = !options.excludedUrls?.size && !options.bypassMediaCache && !options.exactQuality;
    if (useMediaCache && !isCachedSongAudioDistrusted(song)) {
        const persistent=await readPersistentAudio(song,audioQuality);
        if (!(options.isCurrent?.() ?? options.retry?.isCurrent?.() ?? true)) return {kind:'failed',failure:{reason:'unknown',stage:options.stage??'resolve-url'}};
        if(persistent){
            registerCachedAudioFormat(song,persistent.url,persistent.format??null);
            registerPlaybackResolution(song,persistent.url,{
                url:persistent.url,
                fetchedAt:Date.now(),
                quality:persistent.reportedQuality??audioQuality,
                provenance:persistent.provenance,
                ...(persistent.providerId&&!persistent.originalRecording&&!persistent.provenance
                    ? {backupSource:{providerId:persistent.providerId,mediaId:persistent.actualMediaId??''}} : {}),
                ...(persistent.reportedQuality?{reportedQuality:persistent.reportedQuality}:{}),
                ...(persistent.qualityFallbackReason?{qualityFallbackReason:persistent.qualityFallbackReason}:{}),
            },true,persistent.providerId,undefined,{requestedQuality:audioQuality});
            return {
                kind:'ok',
                audioSrc:persistent.url,
                replayGain:persistent.originalRecording?(song.replayGain??prefetched?.replayGain??await getCachedSongReplayGain(song)):undefined,
                reportedQuality:persistent.reportedQuality,
                qualityFallbackReason:persistent.qualityFallbackReason,
            };
        }
        let cachedAudioBlob: Blob | null = null;
        try {
            cachedAudioBlob = await getCachedSongAudioBlob(song,audioQuality);
        } catch (error) {
            console.warn('[OnlinePlayback] Failed to read the cached audio; asking the provider instead', error);
        }
        if (cachedAudioBlob) {
            const blobUrl = createSafeObjectUrl(cachedAudioBlob);
            if (blobUrl) {
                registerPlaybackResolution(song,blobUrl,null,true,undefined,undefined,{requestedQuality:audioQuality});
                if (typeof Worker !== 'undefined') void parseEmbeddedMetadataAsync(new File([cachedAudioBlob], 'cached-audio'))
                    .then(metadata => registerCachedAudioFormat(song, blobUrl, metadata ? fileAudioFormat(metadata) : null)).catch(() => {});
                // Nothing on this path ever asks the provider again, so the stored gain is the only
                // one a cached track can have. Without it every cached track reaches the fader at 0dB.
                let replayGain = song.replayGain ?? prefetched?.replayGain;
                if (!replayGain) {
                    replayGain = await getCachedSongReplayGain(song);
                    if (replayGain) console.log(`[Cache] ReplayGain recovered for "${song.name}" from the store, not the provider`);
                }
                return { kind: 'ok', audioSrc: blobUrl, blobUrl, replayGain };
            }
        }
    }

    if (useMediaCache && prefetched?.audioUrlQuality === audioQuality && prefetched.audioUrl && prefetched.audioUrl !== 'CACHED_IN_DB' && isUrlValid(prefetched.audioUrlFetchedAt)) {
        return {
            kind: 'ok',
            audioSrc: prefetched.audioUrl,
            replayGain: song.replayGain ?? prefetched.replayGain,
        };
    }

    const sourceRef = getPlaybackSourceRef(song);
    const providerId = sourceRef.kind === 'online' ? sourceRef.providerId : undefined;
    const stage = options.stage ?? 'resolve-url';
    const sleep = options.retry?.sleep ?? sleepForPlaybackRetry;
    const requestProvider = options.sourceChoice?.kind === 'official' ? options.sourceChoice.id : providerId;
    const qqDeadline = requestProvider === 'qq' && !lxSelected && options.sourceChoice?.kind !== 'script'
        ? Date.now() + QQ_FOREGROUND_RESOLVE_BUDGET_MS : undefined;
    const startedAt = Date.now();
    const current = () => options.isCurrent?.() ?? options.retry?.isCurrent?.() ?? true;

    for (let attempt = 0; ; attempt += 1) {
        if (!current()) return { kind:'failed', failure:{ reason:'unknown', stage, providerId } };
        const cooldown = providerId ? getProviderPlaybackCooldown(providerId, 'play') : null;
        if (cooldown && !lxSelected) {
            // 冷却期内**不会发起取流**，所以这条必须单独留痕：报告里否则既没有请求也没有失败。
            noteOnlinePlaybackOutcome({
                stage: 'resolve',
                outcome: 'error',
                providerId: providerId ?? 'unknown',
                mediaId: getPlaybackSourceRef(song)?.kind === 'online' ? getPlaybackSourceRef(song)?.mediaId : undefined,
                quality: audioQuality,
                kind: 'rate-limited(cooldown)',
                code: cooldown.remainingMs,
                detail: 'provider cooldown: request skipped',
            });
            // Skip this provider's transport, but allow another catalog to supply the recording.
        }

        // 必须在请求之前读：鉴权失败后 transport 可能已经清理了会话，事后读会把“已失效”误判成“未登录”。
        const account = requestProvider ? useOnlineProviderAccountStore.getState().accounts[requestProvider] : undefined;

        let source: OmniAudioSource | null = null;
        let failure: PlaybackFailure | null = null;
        let lxAttemptsSpent = false;
        try {
            const resolveSource = (signal?: AbortSignal, isCurrent = options.isCurrent ?? options.retry?.isCurrent) => omni.getAudioSource(song, audioQuality, {
                excludedUrls: options.excludedUrls,
                isCurrent,
                ...(signal ? { signal } : {}),
                skipPrimary: !!cooldown && !lxSelected,
                ...(options.sameProvider ? {sameProvider:true} : {}),
                ...(options.exactQuality ? {exactQuality:true} : {}),
                ...(options.playbackCandidate ? {playbackCandidate:options.playbackCandidate} : {}),
                ...(options.playbackMediaId ? {playbackMediaId:options.playbackMediaId} : {}),
                ...(options.sourceChoice ? {sourceChoice:options.sourceChoice} : {}),
            });
            source = qqDeadline === undefined ? await resolveSource() : await boundedQqResolution(qqDeadline, current, resolveSource);
            if (!source && cooldown && !lxSelected) failure = { reason: 'rate-limited', stage: 'cooldown', providerId, retryAfterMs: cooldown.remainingMs };
        } catch (error) {
            lxAttemptsSpent = error instanceof OnlineProviderError && error.details?.stage === 'lx-resolve';
            if (!lxAttemptsSpent) console.warn('[OnlinePlayback] Provider audio source is temporarily unavailable', error);
            failure = classifyPlaybackError(error, {
                stage,
                providerId: requestProvider,
                account: { status: account?.status, error: account?.error },
            });
        }

        if (!(options.isCurrent?.() ?? options.retry?.isCurrent?.() ?? true)) {
            return { kind: 'failed', failure: failure ?? { reason: 'unknown', stage, providerId } };
        }
        if (!failure) {
            const url = toPlayableAudioUrl(source?.url);
            if (url) {
                const actualProvider = source?.backupSource?.providerId ?? source?.provenance?.providerId ?? requestProvider;
                const actualMediaId = source?.backupSource?.mediaId ?? source?.provenance?.mediaId
                    ?? options.playbackMediaId ?? (sourceRef.kind === 'online' ? sourceRef.mediaId : undefined);
                if (options.requestId) diagnosticEvent('audio', 'info', 'quality-switch-resolved', {
                    requestId: options.requestId, providerId: actualProvider, mediaId: actualMediaId,
                    target: audioQuality, requested: source?.requestedQuality, wire: source?.requestedQualityCode,
                    returned: source?.reportedQuality, fallback: source?.qualityFallbackReason, source: 'non-preview',
                });
                if (options.exactQuality && source) {
                    const target = audioQuality;
                    if (source.qualityFallbackReason || (source.requestedQuality && source.requestedQuality !== target)
                        || (source.reportedQuality && source.reportedQuality !== target)) {
                        return { kind: 'failed', failure: { reason: 'unknown', stage, providerId: actualProvider,
                            reportedQuality: source.reportedQuality,
                            qualityFallbackReason: source.qualityFallbackReason ?? 'different-tier' } };
                    }
                    if (isCapacitorAndroid()) {
                        let probe: Awaited<ReturnType<typeof probeNativePlaybackSource>>;
                        try { probe = await probeNativePlaybackSource(url); } catch { probe = { error: 'request' }; }
                        if (!(options.isCurrent?.() ?? true)) return { kind: 'failed', failure: { reason: 'unknown', stage } };
                        const reportedTier = source.provenance?.scriptId ? undefined : source.reportedQuality;
                        const mismatch = 'format' in probe && !sourceMatchesRequestedQuality(target, reportedTier, probe.format);
                        const fullDurationMs = source.playbackCandidate?.durationMs ?? song.durationMs;
                        const probablePreview = 'format' in probe && !!probe.duration && fullDurationMs >= 90000
                            && probe.duration <= 45 && probe.duration * 2000 < fullDurationMs;
                        if (options.requestId) diagnosticEvent('audio', 'info', 'quality-switch-probed', {
                            requestId: options.requestId, providerId: actualProvider, mediaId: actualMediaId,
                            outcome: 'error' in probe ? probe.error : probablePreview ? 'short-clip' : mismatch ? 'mismatch' : 'ready',
                            ...('format' in probe ? { mime: probe.format.mime, sampleRate: probe.format.sampleRate,
                                bits: probe.format.bitsPerSample, channels: probe.format.channels } : {}),
                        });
                        if (probablePreview) return { kind: 'failed', failure: { reason: 'preview-only', stage, providerId: actualProvider } };
                        if ('error' in probe || mismatch) {
                            const qualityFallbackReason = 'error' in probe
                                ? probe.error === 'format' ? 'decode-failed' : 'request-failed'
                                : 'format-mismatch';
                            noteOnlinePlaybackOutcome({ stage: 'resolve', outcome: 'error', providerId: actualProvider ?? 'unknown',
                                quality: target, kind: 'quality-probe', detail: qualityFallbackReason });
                            return { kind: 'failed', failure: { reason: 'unknown', stage, providerId: actualProvider, qualityFallbackReason } };
                        }
                    }
                }
                registerPlaybackResolution(song, url, source, false, undefined, undefined, {
                    id: options.requestId,
                    manualQuality: options.exactQuality ? audioQuality : undefined,
                    requestedQuality:audioQuality,
                });
                const replayGain = applyOnlineAudioSourceMetadata(song, source?.replayGain).replayGain;
                // 预取条目只在成功时更新；失败永不回写。
                if(!options.exactQuality && !options.sourceChoice && !source?.backupSource && !source?.provenance && !source?.qualityFallbackReason) {
                    updatePrefetchedAudioUrl(song, url, audioQuality, replayGain);
                }
                return {
                    kind: 'ok',
                    audioSrc: url,
                    replayGain,
                    reportedQuality: source?.reportedQuality,
                    returnedQualityLabel: source?.returnedQualityLabel,
                    qualityFallbackReason: source?.qualityFallbackReason,
                    playbackCandidate: source?.playbackCandidate,
                    backupSource: source?.backupSource,
                    provenance: source?.provenance,
                };
            }
            failure = classifyMissingAudioUrl(source?.url, { stage, providerId });
            console.warn('[OnlinePlayback] Provider returned no playable audio URL', failure.reason);
        }

        if(!lxSelected)noteProviderFailure(failure);
        if (options.requestId) diagnosticEvent('audio', 'warn', 'quality-switch-refused', {
            requestId: options.requestId, providerId: requestProvider, mediaId: options.playbackMediaId,
            target: audioQuality, wire: failure.requestedQualityCode, upstream: failure.upstreamCode,
            cause: failure.qualityFallbackReason ?? failure.reason,
        });
        // 「暂时无法播放这首歌」来自 invalid-response / unknown 两档；这里把它们真正的原因
        // （stage、reason、上游码、是否拿到了地址）记下来，否则报告里只有一条 ok 记录、对不上。
        noteOnlinePlaybackOutcome({
            stage: 'resolve',
            outcome: 'error',
            providerId: providerId ?? 'unknown',
            mediaId: sourceRef.kind === 'online' ? sourceRef.mediaId : undefined,
            quality: audioQuality,
            kind: failure.reason,
            code: failure.upstreamCode ?? failure.httpStatus ?? failure.mediaErrorCode,
            detail: [failure.stage ? 'stage=' + failure.stage : '', failure.message ?? ''].filter(Boolean).join(' ').slice(0, 140),
            elapsedMs: Date.now() - startedAt,
        });

        const delays = options.sourceChoice || lxAttemptsSpent ? [] : resolvePlaybackFailurePolicy(failure, 'play').autoRetryDelaysMs;
        const retry = options.retry;
        if (retry && attempt < delays.length && retry.isCurrent()
            && (qqDeadline === undefined || qqDeadline - Date.now() >= delays[attempt] + QQ_FOREGROUND_RETRY_MIN_MS)) {
            retry.onRetrying?.(failure, attempt + 1);
            await sleep(delays[attempt]);
            if (!retry.isCurrent()) return { kind: 'failed', failure };
            continue;
        }
        return { kind: 'failed', failure };
    }
}

export const applyOnlineAudioSourceMetadata = (
    song: SongResult,
    replayGain?: ReplayGainInfo,
): SongResult => replayGain
    ? { ...song, replayGain: { ...song.replayGain, ...replayGain } }
    : song;

export async function loadOnlineSongLyrics(
    song: SongResult,
    prefetched: PrefetchedSongData | null,
    userId: MediaId | null | undefined,
    callbacks: {
        isCurrent: () => boolean;
        onLyrics: (lyrics: LyricData | null) => void;
        onPureMusicChange?: (isPureMusic: boolean) => void;
        onStateChange?: (state: OnlineLyricsState | null) => void;
        onAutoMatchStart?: () => void;
        onDone: () => void;
    }
): Promise<void> {
    const { isCurrent, onLyrics, onPureMusicChange, onStateChange, onAutoMatchStart } = callbacks;
    let done = false;
    const onDone = () => {
        if (done || !isCurrent()) return;
        done = true;
        callbacks.onDone();
    };
    const lyricCacheKey = getSongResourceCacheKey('lyric', song);
    const onlineLyricsState = await loadOnlineLyricsState(song);
  const initialSettingsLyricSettings = useLyricSettingsStore.getState();
    noteLyricsDiagnostic('load:start', song, {
        cacheKey: lyricCacheKey,
        hasPrefetchedLyrics: Boolean(prefetched?.lyrics),
        hasPrefetchedRaw: Boolean(prefetched?.lyricRaw),
        hasOverride: Boolean(onlineLyricsState?.hasOnlineOverride),
        autoUseBest: initialSettingsLyricSettings.autoUseBestLyric,
    });

    if (!isCurrent()) return;
    onStateChange?.(onlineLyricsState);

    const sharedRecord = await readSharedLyricRecord(song);
    const cachedLyrics = sharedRecord?.lyrics ?? await getSongCacheWithLegacyMigration<LyricData>('lyric', song, migrateLyricDataRenderHints, { skipShared: true });
    if (!isCurrent()) return;
    const preferredCachedLyrics = resolveOnlineLyrics(onlineLyricsState, cachedLyrics);
    const hasAuthoritativeLyricsSelection = onlineLyricsState?.lyricsSource === 'imported'
        || Boolean(onlineLyricsState?.hasOnlineOverride);
    const sharedLyrics = sharedRecord?.lyrics;
    if (!isCurrent()) return;
    if (sharedLyrics && !hasAuthoritativeLyricsSelection) {
        noteLyricsDiagnostic('cache-hit', song, { source: 'unified-native', confirmedBy: sharedRecord?.confirmedBy ?? 'unknown' });
        onPureMusicChange?.(false);
        onLyrics(sharedLyrics);
        onDone();
        if (sharedRecord?.confirmedBy === 'native' && !sharedRecord.userChoice) {
            // 立即展示后台原生已取得的权威歌词，同时异步尝试升级为更高精度的逐字舞台版。
            void omni.getLyrics(song, { userId, refreshResourceCache: true }).then(result => {
                if (isCurrent() && result.lyrics?.lines.length) onLyrics(result.lyrics);
            }).catch(() => {});
        }
        return;
    }
    if (preferredCachedLyrics && (hasAuthoritativeLyricsSelection || !initialSettingsLyricSettings.autoUseBestLyric)) {
        const cachedText = preferredCachedLyrics.lines.map(line => line.fullText).join('\n');
        noteLyricsDiagnostic('cache-hit', song, describeLyricsShape(preferredCachedLyrics));
        onPureMusicChange?.(resolveOnlineLyricsPureMusic(onlineLyricsState, cachedText));
        onLyrics(preferredCachedLyrics);
        onDone();
        return;
    }

    if (prefetched?.lyricRaw?.isPureMusic && !prefetched.lyrics
        && (hasAuthoritativeLyricsSelection || !initialSettingsLyricSettings.autoUseBestLyric)) {
        noteLyricsDiagnostic('pure-music', song, { source: 'prefetched-raw' });
        onPureMusicChange?.(true);
        onLyrics(null);
        onDone();
        return;
    }

    if (prefetched?.lyrics) {
        const preferredPrefetchedLyrics = resolveOnlineLyrics(onlineLyricsState, prefetched.lyrics);
        const effectiveLyrics = preferredPrefetchedLyrics ?? prefetched.lyrics;

  const settingsLyricSettings = useLyricSettingsStore.getState();
        const shouldAutoMatch = settingsLyricSettings.autoUseBestLyric
            && effectiveLyrics?.resourceCacheTier !== 'stage'
            && !onlineLyricsState?.hasOnlineOverride
            && onlineLyricsState?.lyricsSource !== 'imported'
            && !onlineLyricsState?.matchedIsPureMusic;

        if (!shouldAutoMatch) {
            const effectiveText = effectiveLyrics?.lines.map(line => line.fullText).join('\n') ?? '';
            onPureMusicChange?.(
                onlineLyricsState?.lyricsSource === 'online' && typeof onlineLyricsState.matchedIsPureMusic === 'boolean'
                    ? onlineLyricsState.matchedIsPureMusic
                    : (prefetched.lyricRaw?.isPureMusic || isPureMusicLyricText(effectiveText) || isPureMusicLyricText(prefetched.lyricRaw?.mainLrc))
            );
            noteLyricsDiagnostic('prefetch-hit', song, describeLyricsShape(effectiveLyrics));
            onLyrics(effectiveLyrics);
            saveToCache(lyricCacheKey, prefetched.lyrics);
            saveLyricCacheSongMetadata(song);
            onDone();
            return;
        }
    }

    const processed = prefetched?.lyrics
        ? {
            mainLrc: prefetched.lyricRaw?.mainLrc ?? null,
            yrcLrc: prefetched.lyricRaw?.yrcLrc ?? null,
            transLrc: prefetched.lyricRaw?.transLrc ?? null,
            isPureMusic: prefetched.lyricRaw?.isPureMusic ?? false,
            lyrics: prefetched.lyrics,
            failure: undefined,
            chorusRanges: [],
          }
        : await (async () => {
            noteLyricsDiagnostic('provider:request', song, { userId: userId == null ? 'missing' : 'present' });
            // Optional lyric fallback must not hold up ready online audio on a slow source.
            const releaseAudio = setTimeout(onDone, 900);
            let result: Awaited<ReturnType<typeof omni.getLyrics>>;
            try { result = await omni.getLyrics(song, { userId }); }
            finally { clearTimeout(releaseAudio); }
            return {
                mainLrc: result.mainText ?? null,
                yrcLrc: result.wordByWordText ?? null,
                transLrc: result.translationText ?? null,
                isPureMusic: result.isPureMusic,
                lyrics: result.lyrics,
                failure: result.failure,
                chorusRanges: result.chorusRanges || [],
            };
        })();
    if (processed.failure && !processed.lyrics) {
        if (!isCurrent()) return;
        noteLyricsDiagnostic('provider:unreached', song, { reason: processed.failure.kind });
        // Do not erase a cached provisional lyric or set an instrumental/empty answer.
        if (preferredCachedLyrics) onLyrics(preferredCachedLyrics);
        onDone();
        return;
    }
    const parsedLyrics = processed.lyrics;
    noteLyricsDiagnostic('provider:result', song, {
        mainLrcChars: processed.mainLrc?.length ?? 0,
        yrcChars: processed.yrcLrc?.length ?? 0,
        translationChars: processed.transLrc?.length ?? 0,
        pureMusic: processed.isPureMusic,
        ...describeLyricsShape(parsedLyrics),
    });

    if (!isCurrent()) return;

    let resolvedLyrics = resolveOnlineLyrics(onlineLyricsState, parsedLyrics);
    let finalState = onlineLyricsState;

  const settingsLyricSettings = useLyricSettingsStore.getState();
    const shouldAutoMatch = settingsLyricSettings.autoUseBestLyric
        && parsedLyrics?.resourceCacheTier !== 'stage'
        && !onlineLyricsState?.hasOnlineOverride
        && onlineLyricsState?.lyricsSource !== 'imported'
        && !onlineLyricsState?.matchedIsPureMusic;

    if (shouldAutoMatch) {
        // The lyrics in hand are already displayable, so hand them over and report done BEFORE the
        // search below. `onDone` is what releases the audio: playback waits on it, and this search
        // asks every provider for a better lyric file - seconds when it finds none, which is
        // exactly what an instrumental interlude does. Holding the audio for an OPTIONAL upgrade
        // is what turned a song change into several seconds of silence, and with blended changes
        // the outgoing track has already ended by then, so the silence is all the listener gets.
        // A better match, if one turns up, replaces these below.
        if (resolvedLyrics) {
            noteLyricsDiagnostic('apply:before-auto-match', song, describeLyricsShape(resolvedLyrics));
            onLyrics(resolvedLyrics);
        }
        onDone();

        try {
            onAutoMatchStart?.();
            noteLyricsDiagnostic('auto-match:start', song);
            const metadata = getProviderSongMetadata(song);
            const artistName = metadata.artists.map(a => a.name).join(', ');
            const bestMatch = await autoMatchBestLyric(song.name, artistName, metadata.durationMs, {
                album: metadata.album?.name,
                preferredSource: settingsLyricSettings.preferredAlternativeLyricSource,
                songHasLyrics: hasRenderableLyrics(resolvedLyrics) || processed.isPureMusic === true,
                providerCandidate: song.sourceRef?.kind === 'online'
                    && (song.sourceRef.providerId === 'netease' || song.sourceRef.providerId === 'kugou' || song.sourceRef.providerId === 'qq')
                    ? {
                        providerId: song.sourceRef.providerId as 'netease' | 'kugou' | 'qq',
                        song,
                        lyricsResult: {
                            lyrics: parsedLyrics,
                            mainText: processed.mainLrc,
                            wordByWordText: processed.yrcLrc,
                            translationText: processed.transLrc,
                            isPureMusic: processed.isPureMusic,
                            chorusRanges: processed.chorusRanges,
                        },
                    }
                    : undefined
            });
            if (!isCurrent()) return;
            const latestState = await loadOnlineLyricsState(song);
            if (!isCurrent()) return;
            if (latestState?.hasOnlineOverride || latestState?.lyricsSource === 'imported' || latestState?.matchedIsPureMusic) {
                return;
            }
            const ownProviderId = song.sourceRef?.kind === 'online' ? song.sourceRef.providerId : null;
            if (bestMatch && 'lyrics' in bestMatch && bestMatch.source !== ownProviderId) {
                const overrideState: OnlineLyricsState = {
                    ...(latestState ?? onlineLyricsState),
                    lyricsSource: 'online',
                    matchedSongId: bestMatch.id,
                    hasOnlineOverride: true,
                    onlineOverrideLyrics: bestMatch.lyrics,
                    matchedLyricsSource: bestMatch.source,
                    matchedLyricsProviderPlatform: bestMatch.matchedLyricsProviderPlatform,
                };
                await saveOnlineLyricsState(song, overrideState);
                if (!isCurrent()) return;
                resolvedLyrics = bestMatch.lyrics;
                finalState = overrideState;
                noteLyricsDiagnostic('auto-match:hit', song, {
                    source: bestMatch.source,
                    ...describeLyricsShape(bestMatch.lyrics),
                });
                onStateChange?.(overrideState);
            } else if (bestMatch?.isPureMusic) {
                // Checked against `true`, not with `in`: a MATCH object also carries
                // `isPureMusic: false`, so `'isPureMusic' in bestMatch` was true for it too - and
                // a best match from the track's own provider (which fails the branch above) then
                // landed here and had its perfectly good lyrics thrown away as instrumental.
                const pureMusic = markOnlineLyricsPureMusic(latestState ?? onlineLyricsState);
                await saveOnlineLyricsState(song, pureMusic);
                if (!isCurrent()) return;
                resolvedLyrics = null;
                finalState = pureMusic;
                noteLyricsDiagnostic('auto-match:pure-music', song, { source: bestMatch.source || 'unknown' });
                onStateChange?.(pureMusic);
            } else {
                noteLyricsDiagnostic('auto-match:miss', song);
            }
        } catch (error) {
            noteLyricsDiagnostic('auto-match:error', song, {
                message: error instanceof Error ? error.message : String(error),
            });
            console.warn('[OnlinePlayback] Failed to auto-match best lyric:', error);
        }
    }

    if (!isCurrent()) return;

    const resolvedText = resolvedLyrics?.lines.map(line => line.fullText).join('\n') ?? '';
    onPureMusicChange?.(
        finalState?.lyricsSource === 'online' && typeof finalState.matchedIsPureMusic === 'boolean'
            ? finalState.matchedIsPureMusic
            : (resolvedLyrics ? isPureMusicLyricText(resolvedText) : processed.isPureMusic)
    );

    if (!resolvedLyrics) {
        noteLyricsDiagnostic('apply:null', song, { reason: 'no-resolved-lyrics', pureMusic: processed.isPureMusic });
        onLyrics(null);
        onDone();
        return;
    }

    noteLyricsDiagnostic('apply:lyrics', song, describeLyricsShape(resolvedLyrics));
    onLyrics(resolvedLyrics);
    saveToCache(lyricCacheKey, resolvedLyrics);
    saveLyricCacheSongMetadata(song);
    onDone();
}
