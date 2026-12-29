import {preferredQualityForProvider} from '../../../stores/useAudioSettingsStore';
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from 'react';
import { applyOnlineAudioSourceMetadata, loadOnlineSongAudioSource } from '../../../services/onlinePlayback';
import { classifyPlaybackError } from '../../../services/playbackRecovery/onlinePlaybackFailure';
import type { SongResult } from '../../../types';
import type { AudioQualityPreference } from '../../../types/onlineMusic';
import type { OnlineRecoveryOptions, OnlineRecoveryResult } from '../../../types/playbackFailure';
import {
    getOnlineProviderIdForSong,
    getPlaybackSongKey,
    isLocalPlaybackSong,
    isNavidromePlaybackSong,
    isSamePlaybackSong,
    isStagePlaybackSong,
    replacePlaybackSongInQueue,
} from '../../../utils/appPlaybackGuards';
import { setAudioSrc, setCurrentSong, setPlayQueue, usePlaybackStore } from '../../../stores/usePlaybackStore';

import { useLxSourceStore } from '../../../stores/useLxSourceStore';
import { currentSongQuality, useAudioToolsStore } from '../../../stores/useAudioToolsStore';
import { doesManualPinMatchSong, resolveManualSwitchResumeTime, type SwitchResumeResetReason } from '../../../services/manualSourceOverride';
import { armRecoveryPosition } from '../../../services/androidSessionRecovery';
import { probeAudioSource } from '../../../services/probeAudioSource';
import { isNativeAudioElement } from '../../../services/nativeAudioElement';
import { selectPlaybackResolution } from '../../../services/playingAudioFormat';

// src/components/app/playback/createOnlineRecoveryController.ts

const explicitQualityEpoch = new WeakMap<object, number>();
const failedSources = new WeakMap<object, { key: string; urls: Set<string> }>();

type RecoveryControllerParams = {
    audioQuality: AudioQualityPreference;
    currentSong: SongResult | null;
    audioSrc: string | null;
    audioRef: RefObject<HTMLAudioElement | null>;
    currentSongRef: MutableRefObject<string | number | null>;
    /** Bumped on every commit of the current song, a replay of the same song included (see usePlaybackRuntimeRefs). */
    playbackGenerationRef: MutableRefObject<number>;
    blobUrlRef: MutableRefObject<string | null>;
    shouldAutoPlayRef: MutableRefObject<boolean>;
    pendingResumeTimeRef: MutableRefObject<number | null>;
    /** In-flight refreshes keyed by playback song key plus generation, so a recovery for one playback never answers for another. */
    onlinePlaybackRecoveryRef: MutableRefObject<Map<string, Promise<OnlineRecoveryResult>>>;
    lastAudioRecoverySourceRef: MutableRefObject<string | null>;
    currentOnlineAudioUrlFetchedAtRef: MutableRefObject<number | null>;
    persistLastPlaybackCache: (song: SongResult | null, queue: SongResult[]) => Promise<void>;
    /** Queue at creation. No longer read: a successful refresh replaces the song inside the store's live queue. */
    playQueue: SongResult[];
    onlineAudioUrlTtlMs: number;
    onlineAudioUrlRefreshBufferMs: number;
    onPositionApplied?: (seconds: number) => void;
    onSourceSwitched?: (info: {
        song: SongResult;
        audioSrc: string;
        playbackCandidate?: SongResult;
        resetReason: SwitchResumeResetReason;
    }) => void;
};

// Provider stream URLs carry a per-request token in the query (QQ mints a fresh `vkey`/`guid`
// every call), so comparing whole URLs never matches and the error -> refresh -> error cycle
// runs unbounded. The origin+path identifies the media file itself, which is what "we already
// refreshed this and it still failed" actually means. Cleared again once playback succeeds.
export const getOnlineRecoveryKey = (src: string | null | undefined): string | null => {
    if (!src) {
        return null;
    }

    try {
        const parsedUrl = new URL(src);
        // Only remote streams carry a token in the query; blob: and friends have no meaningful origin.
        if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
            return src;
        }
        return `${parsedUrl.origin}${parsedUrl.pathname}`;
    } catch {
        return src;
    }
};

// Creates online-stream refresh and recovery helpers without tying them to a React hook.
export const createOnlineRecoveryController = ({
    audioQuality,
    currentSong,
    audioSrc,
    audioRef,
    currentSongRef,
    playbackGenerationRef,
    blobUrlRef,
    shouldAutoPlayRef,
    pendingResumeTimeRef,
    onlinePlaybackRecoveryRef,
    lastAudioRecoverySourceRef,
    currentOnlineAudioUrlFetchedAtRef,
    persistLastPlaybackCache,
    onlineAudioUrlTtlMs,
    onlineAudioUrlRefreshBufferMs,
    onPositionApplied,
    onSourceSwitched,
}: RecoveryControllerParams) => {
    const shouldRefreshCurrentOnlineAudioSource = () => {
        if (!currentSong || isLocalPlaybackSong(currentSong) || isNavidromePlaybackSong(currentSong) || isStagePlaybackSong(currentSong)) {
            return false;
        }

        if (!audioSrc || audioSrc.startsWith('blob:')) {
            return false;
        }

        const fetchedAt = currentOnlineAudioUrlFetchedAtRef.current;
        if (!fetchedAt) {
            return false;
        }

        return Date.now() - fetchedAt >= onlineAudioUrlTtlMs - onlineAudioUrlRefreshBufferMs;
    };

    // Fetches a fresh source for the current online song and reports a structured outcome: the
    // caller decides what a failure means, and a result for a song that is no longer playing (or
    // has been played again since the refresh started) is reported as stale so nothing acts on it. A failure never touches the queue or the cache.
    const recoverOnlinePlaybackSource = async ({
        failedSrc,
        resumeAt,
        autoplay,
        shouldAutoplay,
        force = false,
        bypassMediaCache = false,
        qualityOverride,
        exactQuality,
        requestId,
        sameProvider,
        sourceChoice,
        bypassManualOverride = false,
        signal,
    }: OnlineRecoveryOptions): Promise<OnlineRecoveryResult> => {
        const song = currentSong;
        const audioElement = audioRef.current;

        if (!song || !audioElement || isLocalPlaybackSong(song) || isNavidromePlaybackSong(song) || isStagePlaybackSong(song)) {
            return { status: 'not-attempted' };
        }

        const activePin = !bypassManualOverride ? useAudioToolsStore.getState?.()?.manualSource : null;
        const effectiveSourceChoice = sourceChoice
            ?? (!bypassManualOverride && doesManualPinMatchSong(activePin, song) ? activePin!.choice : undefined);
        const providerId = effectiveSourceChoice?.kind === 'official'
            ? effectiveSourceChoice.id
            : getOnlineProviderIdForSong(song) ?? undefined;

        const actual = sameProvider ? selectPlaybackResolution(song, audioSrc) : undefined;
        const preferredQuality=qualityOverride??currentSongQuality(song,actual?.requestedQuality??preferredQualityForProvider(providerId,audioQuality));
        const actualProvider = actual?.providerId;
        if (!effectiveSourceChoice && providerId && actualProvider && actualProvider !== providerId) return { status: 'not-attempted' };
        const lx = useLxSourceStore.getState();
        if (!effectiveSourceChoice && !bypassManualOverride && sameProvider && lx.extensionEnabled && lx.activeId && lx.policy.routing !== 'original-first') {
            return { status: 'not-attempted' };
        }

        const normalizedFailedSrc = getOnlineRecoveryKey(failedSrc || audioElement.currentSrc || audioSrc || null);
        // A manual retry (force) is the listener asking again, so it may refresh the same file once more.
        if (!force && normalizedFailedSrc && lastAudioRecoverySourceRef.current === normalizedFailedSrc) {
            return { status: 'not-attempted' };
        }

        const songKey = getPlaybackSongKey(song);
        // 同一首歌重新点播落地也算换了一次播放，只比歌曲 key 不够：旧任务的结果会套到新播放上，失败时暂停它，
        // 成功时把进度拉回第一次出错的位置。所以按「歌曲 key + 播放代次」去重：代次变了就新开任务，不接手旧任务
        // （否则重播自己的出错会拿到旧任务的 stale 而被吞掉），旧任务的结果也按陈旧处理。
        const generation = playbackGenerationRef.current;
        const sourceRevision = useLxSourceStore.getState().revision;
        const baseKey = `${songKey}#${generation}`;
        const pendingMap = onlinePlaybackRecoveryRef.current;
        let failed = failedSources.get(pendingMap);
        if (!failed || failed.key !== baseKey || force) {
            failed = { key: baseKey, urls: new Set() };
            failedSources.set(pendingMap, failed);
        }
        if (failedSrc && normalizedFailedSrc && !qualityOverride && !force) failed.urls.add(normalizedFailedSrc);
        if (failed.urls.size > 4) return { status: 'not-attempted' };
        const excludedUrls = new Set(failed.urls);
        const isExplicitSwitch = Boolean(qualityOverride || sourceChoice || bypassManualOverride);
        if (!isExplicitSwitch) {
            const qualityTask = Array.from(pendingMap.entries()).reverse().find(([key]) => key.startsWith(`${baseKey}#quality:`));
            if (qualityTask) return qualityTask[1];
        }
        const nextQualityEpoch = (explicitQualityEpoch.get(pendingMap) ?? 0) + 1;
        const choiceSuffix = effectiveSourceChoice
            ? `:${effectiveSourceChoice.kind}:${effectiveSourceChoice.id}`
            : bypassManualOverride ? ':auto' : '';
        const recoveryKey = isExplicitSwitch
            ? `${baseKey}#quality:${preferredQuality}${sameProvider || effectiveSourceChoice || bypassManualOverride ? `${choiceSuffix}:${nextQualityEpoch}` : ''}`
            : baseKey;
        const pendingRecovery = onlinePlaybackRecoveryRef.current.get(recoveryKey);
        if (pendingRecovery) {
            return pendingRecovery;
        }
        if (isExplicitSwitch) explicitQualityEpoch.set(pendingMap, nextQualityEpoch);
        const qualityEpoch = explicitQualityEpoch.get(pendingMap) ?? 0;
        const isCurrent = () => !signal?.aborted
            && useLxSourceStore.getState().revision === sourceRevision
            && playbackGenerationRef.current === generation
            && currentSongRef.current === songKey
            && (explicitQualityEpoch.get(pendingMap) ?? 0) === qualityEpoch;

        const recoveryTask = (async (): Promise<OnlineRecoveryResult> => {
            if (normalizedFailedSrc && !isExplicitSwitch) {
                lastAudioRecoverySourceRef.current = normalizedFailedSrc;
            }

            try {
                const audioResult = await loadOnlineSongAudioSource(song, preferredQuality, null, {
                    stage: 'refresh', bypassMediaCache, isCurrent,
                    requestId,
                    ...(exactQuality ? { exactQuality: true } : {}),
                    ...(exactQuality && actual?.actualMediaId ? { playbackMediaId: actual.actualMediaId } : {}),
                    ...(exactQuality && actual?.playbackCandidate
                        && (effectiveSourceChoice?.kind === 'script' || effectiveSourceChoice?.id === actualProvider)
                        ? { playbackCandidate: actual.playbackCandidate } : {}),
                    ...(sameProvider && !effectiveSourceChoice ? { sameProvider } : {}),
                    ...(effectiveSourceChoice ? { sourceChoice: effectiveSourceChoice } : {}),
                    ...(!isExplicitSwitch && excludedUrls.size ? { excludedUrls } : {}),
                });
                if (!isCurrent() || !audioRef.current) {
                    if (audioResult.kind === 'ok' && audioResult.blobUrl) {
                        URL.revokeObjectURL(audioResult.blobUrl);
                    }
                    return { status: 'stale' };
                }

                if (audioResult.kind === 'failed') {
                    return { status: 'failed', failure: { ...audioResult.failure, stage: 'refresh' } };
                }

                let decodedDurationSec: number | null = null;
                if (!(exactQuality && isNativeAudioElement(audioRef.current))
                    && (effectiveSourceChoice || bypassManualOverride || (qualityOverride && !isNativeAudioElement(audioRef.current)))) {
                    const probeResult = await probeAudioSource(audioResult.audioSrc, isCurrent);
                    decodedDurationSec = probeResult?.duration ?? null;
                    if (!isCurrent()) {
                        if (audioResult.blobUrl) URL.revokeObjectURL(audioResult.blobUrl);
                        return { status: 'stale' };
                    }
                }

                if (blobUrlRef.current && blobUrlRef.current !== audioResult.blobUrl) {
                    URL.revokeObjectURL(blobUrlRef.current);
                    blobUrlRef.current = null;
                }

                if (audioResult.blobUrl) {
                    blobUrlRef.current = audioResult.blobUrl;
                }

                const resolvedSong = applyOnlineAudioSourceMetadata(song, audioResult.replayGain);
                const replayGain = resolvedSong.replayGain;
                if (replayGain) {
                    setCurrentSong(prev => {
                        if (!prev || !isSamePlaybackSong(prev, song)) return prev;
                        return { ...prev, replayGain };
                    });
                    // The store's queue as of now, not the one captured at creation: a manual retry can be
                    // pressed long after the error, and queue edits made meanwhile must survive it.
                    const resolvedQueue = replacePlaybackSongInQueue(usePlaybackStore.getState().playQueue, resolvedSong);
                    setPlayQueue(resolvedQueue);
                    void persistLastPlaybackCache(
                        resolvedSong,
                        resolvedQueue,
                    );
                }

                const requestedResumeSec = Math.max(0, resumeAt ?? audioRef.current.currentTime ?? 0);
                const sourceTransition = !exactQuality && (sourceChoice || bypassManualOverride);
                const resumeDecision = sourceTransition
                    ? resolveManualSwitchResumeTime({
                        requestedResumeSec,
                        originalSong: song,
                        playbackCandidate: audioResult.playbackCandidate,
                        decodedDurationSec,
                    })
                    : { resumeSec: requestedResumeSec, resetReason: null as SwitchResumeResetReason };

                pendingResumeTimeRef.current = resumeDecision.resumeSec;
                if (isNativeAudioElement(audioRef.current)) {
                    armRecoveryPosition(songKey, Math.round(resumeDecision.resumeSec * 1000), () => {
                        pendingResumeTimeRef.current = null;
                    }, { skipPresentation: true });
                }
                if (resumeDecision.resetReason) {
                    onPositionApplied?.(resumeDecision.resumeSec);
                }
                // Resolving a fresh source must not undo a pause while the request
                // was in flight. Other recovery callers retain their autoplay policy.
                shouldAutoPlayRef.current = autoplay && (shouldAutoplay?.() ?? true);
                currentOnlineAudioUrlFetchedAtRef.current = audioResult.audioSrc.startsWith('blob:')
                    ? null
                    : Date.now();
                setAudioSrc(audioResult.audioSrc);
                if (sourceTransition) {
                    onSourceSwitched?.({
                        song,
                        audioSrc: audioResult.audioSrc,
                        playbackCandidate: audioResult.playbackCandidate,
                        resetReason: resumeDecision.resetReason,
                    });
                }
                return {
                    status: 'recovered',
                    reportedQuality: audioResult.reportedQuality,
                    returnedQualityLabel: audioResult.returnedQualityLabel,
                    qualityFallbackReason: audioResult.qualityFallbackReason,
                    playbackCandidate: audioResult.playbackCandidate,
                    backupSource: audioResult.backupSource,
                    provenance: audioResult.provenance,
                    resetReason: resumeDecision.resetReason,
                    resumeSec: resumeDecision.resumeSec,
                };
            } catch (error) {
                if (!isCurrent()) return { status: 'stale' };
                console.error('[App] Failed to recover online playback source', error);
                return { status: 'failed', failure: classifyPlaybackError(error, { stage: 'refresh', providerId }) };
            } finally {
                onlinePlaybackRecoveryRef.current.delete(recoveryKey);
            }
        })();

        onlinePlaybackRecoveryRef.current.set(recoveryKey, recoveryTask);
        return recoveryTask;
    };

    return {
        shouldRefreshCurrentOnlineAudioSource,
        recoverOnlinePlaybackSource,
    };
};
