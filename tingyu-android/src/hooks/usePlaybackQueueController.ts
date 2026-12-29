import { currentRouteSource } from '../services/mobileRouteCursor';
import { isDiscoveryRoamingActive, ensureDiscoveryRoamingNext, useDiscoveryRoaming, markRoamingSongFailed } from '../services/discovery/roaming';
import { assertOwnedPlaybackScope, resolveOwnedNavidromeSong, type OwnedPlaybackSong } from '../services/ownedPlaylistService';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { MotionValue } from 'framer-motion';
import { applyOnlineAudioSourceMetadata, loadOnlineSongAudioSource, loadOnlineSongLyrics } from '../services/onlinePlayback';
import { registerNativePlaybackSource, selectPlaybackResolution } from '../services/playingAudioFormat';
import { useAudioToolsStore } from '../stores/useAudioToolsStore';
import { getSongReplacement, isSongUnavailable } from '../services/onlineMusic/songAvailability';
import { getSongResourceCacheKey } from '../services/onlineMusic/resourceKeys';
import { omni } from '../services/onlineMusic/omni';
import { announceExternalPlayback, beginExternalPlayback, isExternalRoute, stopExternalPlayback } from '../services/onlineMusic/externalPlayback';
import { shufflePlayback } from '../services/shufflePlayback';
import { getCachedSongCoverUrl, hasCachedSongAudio } from '../services/onlineMusic/resourceCache';
import { getPrefetchedData, invalidateAndRefetch, prefetchNearbySongs, refreshPrefetchAfterQueueEdit } from '../services/prefetchService';
import { getLocalSong } from '../services/db';
import { retireBlobUrl } from '../services/playbackBlobUrls';
import type { ThemeCacheSongKey } from '../services/themeCache';
import { loadOnlineLyricsState } from '../utils/onlineLyricsState';
import { PlayerState, type StagePlayerQueueDiffOp, type StagePlayerQueueRequest, type StagePlayerSnapshot } from '../types';
import type { LocalSong, QueueAddBehavior, SongResult, StatusMessage, UnifiedSong } from '../types';
import type { AudioQualityPreference, MediaId } from '../types/onlineMusic';
import type { LibraryPlayOptions, NextTrackOptions, PlaybackNavigationOptions, SkipPromptMessageKey, UnavailableReplacementRequest } from '../types/appPlayback';
import type { PlaybackFailure, PlaybackFailureSkipOptions } from '../types/playbackFailure';
import type { NavidromeSong } from '../types/navidrome';
import {
    getOnlineProviderIdForSong,
    getPlaybackSongKey,
    isLocalPlaybackSong,
    isNavidromePlaybackSong,
    isSamePlaybackSong,
    replacePlaybackSongInQueue,
    resolveNavidromePlaybackCarrier,
} from '../utils/appPlaybackGuards';
import {
    checkAndSchedulePersonalFmReplenish,
    endPersonalFmPlaybackSession,
    ensurePersonalFmNextTracks,
} from '../services/onlineMusic/personalFmSession';
import { applyQueueAddBehavior } from '../utils/queueAddBehavior';
import { moveQueueItem } from '../utils/queueReorder';
import { buildStagePlayerSnapshot, resolveStagePlayerQueueItemIndex } from '../utils/stagePlayerSnapshot';
import type { LocalLibraryDisplayCatalog } from '../services/playbackAdapters';
import type { SearchReturnView, SearchSource } from '../stores/useSearchNavigationStore';
import { dispatchSearchTrackAction } from '../components/app/search/searchTrackActions';
import { playbackFade } from '../services/playbackFade';
import { getProviderSongMetadata, getSongCoverUrl } from '../services/onlineMusic/songMetadata';
import { markNativeQueueAdoption } from '../services/nativeAudioElement';
import { resolveLocalSongLyrics } from '../utils/lyrics/localSongLyrics';
import { useLyricSettingsStore } from '../stores/useLyricSettingsStore';
import { clearStatusMessage, setStatusMessage as setStatusMsg } from '../stores/useStatusMessageStore';
import { shuffleQueueInRounds, useShuffleRoundTracking } from '../components/app/playback/shuffle/useShuffleRoundTracking';
import { usePersonalFmLookahead } from '../components/app/playback/start/usePersonalFmLookahead';
import { shuffledCopy } from '../utils/shuffledCopy';
import { noteLyricsDiagnostic } from '../utils/lyricsDiagnostics';
import { adoptNativeTrackDisplay, setAudioSrc, setCachedCoverUrl, setCurrentLineIndex, setCurrentSong, setDuration, setIsFmMode, setPlayQueue, setPlaybackRoute, setPlayerState, usePlaybackStore } from '../stores/usePlaybackStore';
import { useTranslation } from 'react-i18next';
import { currentTime } from '../stores/motionSignals';
import { setIsPanelOpen, setPanelTab } from '../stores/useAppViewStore';
import { useAudioSettingsStore, preferredQualityForSong, refreshQualityNetwork } from '../stores/useAudioSettingsStore';
import { useSettingsModalStore } from '../stores/useSettingsModalStore';
import { useSearchNavigationStore } from '../stores/useSearchNavigationStore';
import { showLatticeFmNotice, usePlaybackEntryViewStore } from '../stores/usePlaybackEntryViewStore';
import { useStableActionSurface } from './useStableCallbacks';
import { logSkipTx } from '../services/skipTxLog';
import { diagnosticEvent } from '../services/diagnostics/diagnosticLog';
import { hasBeforePlayHook, notifyPlaybackFailed, runBeforePlayHook } from '../services/hostExtensionHooks';
import { classifyPlaybackError, isTransientPlaybackFailure } from '../services/playbackRecovery/onlinePlaybackFailure';
import { PLAYBACK_RETRYING_MESSAGE_KEY, isAutoSkipFailure } from '../services/playbackRecovery/playbackFailurePolicy';
import { presentPlaybackFailure, type PlaybackFailurePresenterDeps } from '../components/app/playback/presentPlaybackFailure';
import { isAndroidNativeRuntime } from '../utils/platform';
import { getFoliaNative } from '../platform/foliaNative';

// src/hooks/usePlaybackQueueController.ts

type SetState<T> = Dispatch<SetStateAction<T>>;

type SearchDeps = {
    submitSearch: (args: {
        reuse?: boolean;
        query: string;
        sourceTab: SearchSource;
        deps: {
            localSongs: LocalSong[];
            localLibraryCatalog?: LocalLibraryDisplayCatalog;
            t: (key: string, fallback?: string) => string;
        };
        returnView?: SearchReturnView;
    }) => Promise<boolean>;
    loadMoreSearchResults: (args: {
        deps: {
            localSongs: LocalSong[];
            localLibraryCatalog?: LocalLibraryDisplayCatalog;
            t: (key: string, fallback?: string) => string;
        };
    }) => Promise<void>;
};

type UsePlaybackQueueControllerParams = {

    isNowPlayingStageActive: boolean;
    shouldNavigateToPlayerOnTrackChange: boolean;
    localSongs: LocalSong[];
    localLibraryCatalog: LocalLibraryDisplayCatalog;
    userId?: MediaId;
    setLyrics: (nextLyrics: any) => void;
    setIsLyricsLoading: SetState<boolean>;
    navigateToPlaybackView: () => void;
    navigateToSearch: (args: {
        query: string;
        sourceTab: SearchSource;
        replace?: boolean;
        returnView?: SearchReturnView;
    }) => void;
    persistLastPlaybackCache: (song: SongResult | null, queue: SongResult[]) => Promise<void>;
    restoreCachedThemeForSong: (songOrId: ThemeCacheSongKey | SongResult, options?: {
        allowLastUsedFallback?: boolean;
        preserveCurrentOnMiss?: boolean;
        shouldApply?: () => boolean;
    }) => Promise<unknown>;
    interruptStagePlaybackForMainTransition: () => unknown;
    onPlayLocalSong: (localSong: LocalSong, queue?: LocalSong[], options?: LibraryPlayOptions) => Promise<void>;
    onPlayNavidromeSong: (
        navidromeSong: NavidromeSong,
        queue?: NavidromeSong[],
        options?: LibraryPlayOptions,
    ) => Promise<void>;
    onAddLocalSongToQueue: (localSong: LocalSong) => void;
    onAddNavidromeSongsToQueue: (songs: NavidromeSong[]) => void;
    searchDeps: SearchDeps;
    audioRef: MutableRefObject<HTMLAudioElement | null>;
    blobUrlRef: MutableRefObject<string | null>;
    shouldAutoPlayRef: MutableRefObject<boolean>;
    currentSongRef: MutableRefObject<string | number | null>;
    /** Bumped on every commit of the current song, a replay of the same song included (see usePlaybackRuntimeRefs). */
    playbackGenerationRef: MutableRefObject<number>;
    mainPlaybackSnapshotRef: MutableRefObject<{
        currentSong: SongResult | null;
        lyrics: any;
        cachedCoverUrl: string | null;
        audioSrc: string | null;
        playQueue: SongResult[];
        isFmMode: boolean;
        playerState: PlayerState;
        currentTime: number;
        duration: number;
        currentLineIndex: number;
    } | null>;
    playbackAutoSkipCountRef: MutableRefObject<number>;
    pendingResumeTimeRef: MutableRefObject<number | null>;
    currentOnlineAudioUrlFetchedAtRef: MutableRefObject<number | null>;
    lastAudioRecoverySourceRef: MutableRefObject<string | null>;
    /**
     * The track the LISTENER is on, or null when that is just `currentSong`.
     *
     * Non-null only while an automix blend holds the now-playing picture, where the queue has
     * already advanced to the arriving track seconds before anyone hears it. Queue navigation has
     * to step from what is on screen, or it is off by a song in both directions.
     */
    getDisplaySong?: () => SongResult | null;
    /** Ends a blend that a manual skip has overtaken. Called before navigating away from it. */
    endHeldTransition?: () => void;
};

const MAX_UNAVAILABLE_AUTO_SKIP_COUNT = 2;
const MAX_CONTINUATION_AUTO_SKIP_COUNT = 3;
const UNAVAILABLE_SKIP_CONFIRM_TIMEOUT_MS = 5000;
const UNAVAILABLE_SKIP_CONFIRM_INTERVAL_MS = 1000;

const formatContinuationSkipDiagnosticReason = (failure: PlaybackFailure): string => {
    const parts = [
        failure.providerId ?? '',
        failure.reason,
        failure.upstreamCode !== undefined ? String(failure.upstreamCode) : '',
        failure.reason === 'network' && failure.message ? failure.message : '',
    ].filter(Boolean);
    return parts.join(' ').slice(0, 120);
};

// 「无法播放时自动跳过」在失败发生那一刻读取，不订阅：presenter 与连跳计数用的是同一刻的值。
const readAutoSkipUnplayable = () => useAudioSettingsStore.getState().autoSkipUnplayable;

const getStageSnapshotSongDurationMs = (song: SongResult | null, fallbackSec = 0): number => {
    return Math.max(0, Math.floor(getProviderSongMetadata(song).durationMs || fallbackSec * 1000 || 0));
};

type StagePlayerQueueDiffDraft = {
    ops: StagePlayerQueueDiffOp[];
    requiresReload?: true;
};

// Owns queue navigation, online playback loading, and search-triggered playback.
export function usePlaybackQueueController({
    isNowPlayingStageActive,
    shouldNavigateToPlayerOnTrackChange,
    localSongs,
    localLibraryCatalog,
    userId,
    setLyrics,
    setIsLyricsLoading,
    navigateToPlaybackView,
    navigateToSearch,
    persistLastPlaybackCache,
    restoreCachedThemeForSong,
    interruptStagePlaybackForMainTransition,
    onPlayLocalSong,
    onPlayNavidromeSong,
    onAddLocalSongToQueue,
    onAddNavidromeSongsToQueue,
    searchDeps,
    audioRef,
    blobUrlRef,
    shouldAutoPlayRef,
    currentSongRef,
    playbackGenerationRef,
    mainPlaybackSnapshotRef,
    playbackAutoSkipCountRef,
    pendingResumeTimeRef,
    currentOnlineAudioUrlFetchedAtRef,
    lastAudioRecoverySourceRef,
    getDisplaySong,
    endHeldTransition,
}: UsePlaybackQueueControllerParams) {
    // Owned here, not passed in: nothing outside this hook reads or writes them. They were declared
    // in App.tsx only because everything about playback used to be.
    /** Rising id that lets a newer load invalidate an in-flight older one. */
    const playbackRequestIdRef = useRef(0);
    /** Rising id per playSong call: a newer call supersedes an older one still awaiting `beforePlay`. */
    const playSongCallIdRef = useRef(0);
    /** FM state from before the oldest play request that has not landed yet; a failed latest request puts it back. */
    const fmModeBeforePendingPlayRef = useRef<boolean | null>(null);
    const pendingUnavailableSkipTimerRef = useRef<number | null>(null);
    const pendingUnavailableSkipIntervalRef = useRef<number | null>(null);

    // Stage 接管同一个 audio 元素：还没落地的主播放请求就此作废（loader 不再重试，迟到的结果按陈旧丢弃）。否则迟到的失败
    // 会暂停 Stage 的音频并在 Stage 上弹出重试 / 跳过，迟到的成功会落进 Stage 上下文、离开 Stage 时又被旧主快照盖掉。
    // 进入 Stage 的入口（openStagePlayer 各分支、restoreStagePlaybackHandoff）都在碰 audio 之前同步切换 context，订阅 store
    // 能一并覆盖；作废靠递增请求 id，离开 Stage 后旧请求也不会重新变成「最新」。
    useEffect(() => usePlaybackStore.subscribe((state, previous) => {
        if (state.activePlaybackContext !== 'stage' || previous.activePlaybackContext === 'stage') return;
        playbackRequestIdRef.current += 1;
        // 被作废的请求不会再跑 restoreFmModeIfNotLanded：openStagePlayer 刚存的主快照可能带着它写进去的 FM 状态，改回请求之前的值。
        const fmModeBeforeRequest = fmModeBeforePendingPlayRef.current;
        fmModeBeforePendingPlayRef.current = null;
        const mainSnapshot = mainPlaybackSnapshotRef.current;
        if (fmModeBeforeRequest !== null && mainSnapshot && mainSnapshot.isFmMode !== fmModeBeforeRequest) {
            mainPlaybackSnapshotRef.current = { ...mainSnapshot, isFmMode: fmModeBeforeRequest };
        }
    }), [mainPlaybackSnapshotRef]);

    // Read here rather than passed in: every one of these lives in a store, a module-level setter or
    // i18n, and App.tsx was naming 15 of them purely to hand them straight back.
    const { t } = useTranslation();
    const audioQuality = useAudioSettingsStore(state => state.audioQuality);
    const qualityProfiles=useAudioSettingsStore(s=>s.qualityProfiles);
    const qualityNetwork=useAudioSettingsStore(s=>s.qualityNetwork);
    const queueAddBehavior = useAudioSettingsStore(state => state.queueAddBehavior);
    const loopMode = useAudioSettingsStore(state => state.loopMode);
    const shuffleEnabled = useAudioSettingsStore(state => state.shuffleEnabled);
    const activePlaybackContext = usePlaybackStore(state => state.activePlaybackContext);
    const currentSong = usePlaybackStore(state => state.currentSong);
    const playQueue = usePlaybackStore(state => state.playQueue);
    const playerState = usePlaybackStore(state => state.playerState);
    const isFmMode = usePlaybackStore(state => state.isFmMode);
    const searchQuery = useSearchNavigationStore(state => state.searchQuery);
    const searchSourceTab = useSearchNavigationStore(state => state.searchSourceTab);
    const searchReturnView = useSearchNavigationStore(state => state.searchReturnView);
    const previousShuffle = useRef(shuffleEnabled);
    useEffect(() => {
        if (previousShuffle.current === shuffleEnabled) return;
        previousShuffle.current = shuffleEnabled;
        if (currentSong && !isFmMode && !isNowPlayingStageActive)
            invalidateAndRefetch(currentSong, playQueue, audioQuality, userId);
    }, [shuffleEnabled, currentSong, isFmMode, isNowPlayingStageActive, playQueue, audioQuality, qualityProfiles, qualityNetwork, userId]);

    useEffect(() => {
        if (!isFmMode || !currentSong || playQueue.length === 0) {
            endPersonalFmPlaybackSession();
            return;
        }
        checkAndSchedulePersonalFmReplenish({
            isFmMode,
            currentSong,
            playQueue,
            setPlayQueue,
            getLiveState: () => {
                const live = usePlaybackStore.getState();
                return {
                    isFmMode: live.isFmMode,
                    currentSong: live.currentSong,
                    playQueue: live.playQueue,
                };
            },
        });
    }, [isFmMode, currentSong, playQueue, setPlayQueue]);

    const [pendingUnavailableReplacement, setPendingUnavailableReplacement] = useState<UnavailableReplacementRequest | null>(null);

    const appendOnlineSongsToMainQueue = useCallback((songs: SongResult[], options?: { suppressToast?: boolean; next?: boolean }) => {
        const addBehavior = options?.next ? 'next' : queueAddBehavior;
        if (songs.length === 0) {
            return { changed: false, deduplicated: false, affectedCount: 0, baseQueue: [], affectedSongs: [], addBehavior };
        }

        const live = usePlaybackStore.getState();
        const mainSnapshot = live.activePlaybackContext === 'stage' ? mainPlaybackSnapshotRef.current : null;
        const queueAnchorSong = mainSnapshot?.currentSong ?? (live.activePlaybackContext === 'main' ? live.currentSong : null);
        const existingQueue = mainSnapshot?.playQueue ?? (live.activePlaybackContext === 'main' ? live.playQueue : []);
        const baseQueue = existingQueue.length > 0 ? existingQueue : (queueAnchorSong ? [queueAnchorSong] : []);
        const queueableSongs = songs.filter(song => !isSongUnavailable(song));
        const { nextQueue, affectedSongs, changed } = applyQueueAddBehavior({
            queue: baseQueue,
            songs: queueableSongs,
            currentSong: queueAnchorSong,
            behavior: addBehavior,
        });

        if (addBehavior === 'next' && affectedSongs.length > 0 && shufflePlayback.active()) {
            for (let i = affectedSongs.length - 1; i >= 0; i--) {
                shufflePlayback.insertNext(getPlaybackSongKey(affectedSongs[i]));
            }
        }
        if (live.activePlaybackContext === 'stage') {
            mainPlaybackSnapshotRef.current = mainSnapshot
                ? { ...mainSnapshot, playQueue: nextQueue }
                : {
                    currentSong: queueAnchorSong,
                    lyrics: null,
                    cachedCoverUrl: null,
                    audioSrc: null,
                    playQueue: nextQueue,
                    isFmMode: false,
                    playerState: PlayerState.IDLE,
                    currentTime: 0,
                    duration: 0,
                    currentLineIndex: -1,
                };
        } else {
            setPlayQueue(nextQueue);
        }

        if (changed && affectedSongs.length > 0) {
            void persistLastPlaybackCache(queueAnchorSong, nextQueue);
        }

        if (changed && affectedSongs.length > 0 && !options?.suppressToast) {
            if (addBehavior === 'next') {
                setStatusMsg({ type: 'success', text: t('status.added_to_next_play'), nonce: Date.now(), durationMs: 1200 });
            } else {
                setStatusMsg({ type: 'success', text: t('status.added_to_play_queue'), nonce: Date.now(), durationMs: 1200 });
            }
        }

        return {
            changed,
            deduplicated: nextQueue.length - baseQueue.length < queueableSongs.length,
            affectedCount: affectedSongs.length,
            currentSong: queueAnchorSong,
            baseQueue,
            queue: nextQueue,
            affectedSongs,
            addBehavior,
        };
    }, [mainPlaybackSnapshotRef, persistLastPlaybackCache, queueAddBehavior, setPlayQueue, setStatusMsg, t]);

    const addOnlineSongToQueue = useCallback((song: SongResult) => {
        if (isSongUnavailable(song)) {
            return;
        }

        appendOnlineSongsToMainQueue([song], { next: true });
    }, [appendOnlineSongsToMainQueue]);

    // Batch variant; returns how many songs the queue actually took so callers that want their own toast can count.
    const addOnlineSongsToQueue = useCallback((songs: SongResult[], options?: { suppressToast?: boolean }) => {
        return appendOnlineSongsToMainQueue(songs, options).affectedCount;
    }, [appendOnlineSongsToMainQueue]);

    const clearPendingUnavailableSkip = useCallback(() => {
        if (pendingUnavailableSkipTimerRef.current !== null) {
            window.clearTimeout(pendingUnavailableSkipTimerRef.current);
            pendingUnavailableSkipTimerRef.current = null;
        }

        if (pendingUnavailableSkipIntervalRef.current !== null) {
            window.clearInterval(pendingUnavailableSkipIntervalRef.current);
            pendingUnavailableSkipIntervalRef.current = null;
        }
    }, [pendingUnavailableSkipIntervalRef, pendingUnavailableSkipTimerRef]);

    const isQueueSongPlayable = useCallback((queuedSong: SongResult) => {
        if (isLocalPlaybackSong(queuedSong) || isNavidromePlaybackSong(queuedSong)) {
            return true;
        }
        return !isSongUnavailable(queuedSong) && omni.canPlaySong(queuedSong);
    }, []);

    // Keeps unavailable provider entries in the queue so they can be retried after configuration changes.
    const getPlayableOnlineQueue = useCallback((queue: SongResult[]) => {
        return [...queue];
    }, []);

    const getNextPlayableQueueSong = useCallback((
        queue: SongResult[],
        song: SongResult,
        excludedKeys?: ReadonlySet<string>,
    ) => {
        const isEligible = (candidate: SongResult) => (
            isQueueSongPlayable(candidate) && !excludedKeys?.has(getPlaybackSongKey(candidate))
        );
        if (!isDiscoveryRoamingActive() && !usePlaybackStore.getState().isFmMode && shufflePlayback.active()) {
            const candidate = shufflePlayback.next(queue, song);
            if (candidate && isEligible(candidate)) return candidate;
            if (!excludedKeys?.size) return null;
            const currentKey = getPlaybackSongKey(song);
            return queue.find(item => getPlaybackSongKey(item) !== currentKey && isEligible(item)) ?? null;
        }
        const currentSongKey = getPlaybackSongKey(song);
        const currentIndex = queue.findIndex(queuedSong => getPlaybackSongKey(queuedSong) === currentSongKey);
        if (currentIndex === -1) {
            return null;
        }

        for (let index = currentIndex + 1; index < queue.length; index += 1) {
            const candidate = queue[index];
            if (isEligible(candidate)) {
                return candidate;
            }
        }

        if (loopMode === 'all' && !isDiscoveryRoamingActive() && !usePlaybackStore.getState().isFmMode && queue.length > 1) {
            for (let index = 0; index < currentIndex; index += 1) {
                const candidate = queue[index];
                if (isEligible(candidate)) {
                    return candidate;
                }
            }
        }

        return null;
    }, [isQueueSongPlayable, loopMode]);

    const buildQueueWithReplacementSong = useCallback((
        queue: SongResult[],
        originalSong: SongResult,
        replacementSong: SongResult
    ) => {
        const normalizedQueue = queue.length > 0 ? queue : [originalSong];
        const replacedQueue = normalizedQueue.flatMap((queuedSong) => {
            if (isLocalPlaybackSong(queuedSong) || isNavidromePlaybackSong(queuedSong)) {
                return [queuedSong];
            }

            if (getPlaybackSongKey(queuedSong) === getPlaybackSongKey(originalSong)) {
                return [replacementSong];
            }

            if (isSongUnavailable(queuedSong)) {
                return [];
            }

            return [queuedSong];
        });

        if (replacedQueue.length === 0) {
            return [replacementSong];
        }

        if (!replacedQueue.some(queuedSong => (
            getPlaybackSongKey(queuedSong) === getPlaybackSongKey(replacementSong)
        ))) {
            replacedQueue.push(replacementSong);
        }

        return replacedQueue;
    }, []);

    const showTimedSkipPrompt = useCallback((
        messageKey: SkipPromptMessageKey,
        onSkip: () => void,
        onCancel?: () => void
    ) => {
        clearPendingUnavailableSkip();

        let remainingSeconds = Math.ceil(UNAVAILABLE_SKIP_CONFIRM_TIMEOUT_MS / 1000);
        const skip = () => {
            clearPendingUnavailableSkip();
            clearStatusMessage(true);
            onSkip();
        };
        const cancel = () => {
            clearPendingUnavailableSkip();
            clearStatusMessage(true);
            onCancel?.();
        };
        const buildMessage = (seconds: number): StatusMessage => ({
            type: 'error',
            text: t(messageKey, { seconds }),
            persistent: true,
            sticky: true,
            actionLabel: t('status.skipUnavailableAction'),
            cancelLabel: t('status.cancel'),
            onAction: skip,
            onCancel: cancel,
        });

        let lastBuilt = buildMessage(remainingSeconds);
        setStatusMsg(lastBuilt);
        pendingUnavailableSkipTimerRef.current = window.setTimeout(skip, UNAVAILABLE_SKIP_CONFIRM_TIMEOUT_MS);
        pendingUnavailableSkipIntervalRef.current = window.setInterval(() => {
            remainingSeconds -= 1;
            if (remainingSeconds <= 0) {
                if (pendingUnavailableSkipIntervalRef.current !== null) {
                    window.clearInterval(pendingUnavailableSkipIntervalRef.current);
                    pendingUnavailableSkipIntervalRef.current = null;
                }
                return;
            }

            // 只更新本次倒计时自己发出的那条消息；期间出现的其他常驻消息不覆盖。
            setStatusMsg(current => {
                if (current !== lastBuilt) {
                    return current;
                }
                lastBuilt = buildMessage(remainingSeconds);
                return lastBuilt;
            });
        }, UNAVAILABLE_SKIP_CONFIRM_INTERVAL_MS);
    }, [clearPendingUnavailableSkip, pendingUnavailableSkipIntervalRef, pendingUnavailableSkipTimerRef, setStatusMsg, t]);

    const continuationAbortRevisionRef = useRef(0);
    const cancelAutomaticContinuation = useCallback(() => {
        continuationAbortRevisionRef.current += 1;
    }, []);

    const presenterDeps = useMemo<PlaybackFailurePresenterDeps>(() => ({
        t, setStatusMsg, setPlayerState, audioRef, shouldAutoPlayRef, setIsLyricsLoading, showTimedSkipPrompt,
        maxAutoSkipCount: MAX_UNAVAILABLE_AUTO_SKIP_COUNT,
        getAutoSkipUnplayable: readAutoSkipUnplayable,
        notifyFailure: notifyPlaybackFailed,
        openLogin: () => { useSettingsModalStore.getState().openSettings('options', 'accounts'); },
        getProviderLabel: providerId => omni.getProviderLabel?.(providerId) ?? providerId,
    }), [audioRef, setIsLyricsLoading, shouldAutoPlayRef, showTimedSkipPrompt, t]);

    // Loads one requested song and normalizes queue behavior across sources.
    const playSong = useCallback(async (
        requestedSong: SongResult,
        queue: SongResult[] = [],
        isFmCall: boolean = false,
        options: PlaybackNavigationOptions = {}
    ) => {
        // Extension layers (Folium `playback.beforePlay`) may cancel or redirect this play.
        // Without an installed hook this is skipped entirely, so the common path stays synchronous.
        // The hook is async, so a later playSong may finish its hook first; this call then drops
        // out instead of replacing the song the user picked last.
        // An automix advance skips the hook (see `isAutomixAdvance`).
        const playSongCallId = ++playSongCallIdRef.current;
        usePlaybackStore.setState({ pendingSongKey: getPlaybackSongKey(requestedSong) });
        try {
        // Invalidate older URL/file/hook work before the first await, even if this hook is slow.
        const playbackRequestId = ++playbackRequestIdRef.current;
        const startAbortRevision = continuationAbortRevisionRef.current;
        const isLatestPlaybackRequest = () => playbackRequestIdRef.current === playbackRequestId
            && playSongCallIdRef.current === playSongCallId;
        const isAutomaticContinuation = options.transition === 'automatic' || Boolean(options.isAutomixAdvance);
        const isAutomaticContinuationCurrent = () => isLatestPlaybackRequest()
            && continuationAbortRevisionRef.current === startAbortRevision;
        const manual = !isAutomaticContinuation && !options.nativeHandoff;
        const androidAppleRelay = isAndroidNativeRuntime() && getOnlineProviderIdForSong(requestedSong) === 'appleMusic';
        if (manual && !androidAppleRelay) {
            endHeldTransition?.();
            playbackFade.flush();
            shouldAutoPlayRef.current = false;
            pendingResumeTimeRef.current = null;
            ++playbackGenerationRef.current;
            audioRef.current?.pause();
            setAudioSrc(null);
            setPlayerState(PlayerState.IDLE);
        }
        // 没传队列，或传的就是 store 里的当前队列（下一首 / 上一首 / 模组 playQueueItem / FM 续歌）：失败按钮按点击时的最新队列走。
        // 只有还没写进 store 的显式队列（如从歌单点歌）才用快照。在 beforePlay 的 await 之前取，比较的是调用方看到的队列。
        // 队列面板传的是 App 套过本地库展示信息的副本（playerDisplayQueue，每次都是新数组），不是 store 数组，所以也走快照。
        const queueFollowsStore = queue.length === 0 || queue === usePlaybackStore.getState().playQueue;
        // A native handoff reports an already audible item; a veto/redirect now would only falsify the UI.
        const allowedSong = !options.isAutomixAdvance && !options.nativeHandoff && hasBeforePlayHook()
            ? await runBeforePlayHook(requestedSong)
            : requestedSong;
        if (!allowedSong || playSongCallIdRef.current !== playSongCallId) {
            return;
        }
        const song = allowedSong;
        if(!options.nativeHandoff) await refreshQualityNetwork();
        if(!isLatestPlaybackRequest())return;
        const audioQuality=preferredQualityForSong(song,useAudioSettingsStore.getState().audioQuality);
        // A pause still fading out belongs to the song being replaced. Run it now instead of
        // dropping it: the old song is still sounding and the new one can take seconds to load, so
        // dropping it would leave the old song at full volume under a PAUSED player. The fade node
        // is back at unity afterwards, so the new song does not start silent. The automix advance is
        // left alone: that is the blend's own handover, and a pause pressed during it is still meant.
        if (!options.isAutomixAdvance && !manual) {
            playbackFade.flush();
        }
        interruptStagePlaybackForMainTransition();

        console.log('[App] playSong initiated:', song.name, song.id, 'isFm:', isFmCall);
        // 切歌时间线：JS 侧真正开始推进这次切歌（队内导航/队列点播/FM 都汇到这里）。
        // 与原生 SKIP_REQUEST 相减即得命令桥与 JS 调度的开销。
        logSkipTx('SKIP_REQUEST', getPlaybackSongKey(song), { channel: 'playSong' });
        // 新请求取代上一首的替代版本弹窗。
        setPendingUnavailableReplacement(null);
        clearPendingUnavailableSkip();
        clearStatusMessage(true);
        setStatusMsg(prev => prev?.persistent ? null : prev);
        const shouldNavigateToPlayer = options.shouldNavigateToPlayer ?? true;
        const wasFmMode = usePlaybackStore.getState().isFmMode;
        // 前面还有没落地的请求时沿用它记下的值：那次请求写进去的 FM 状态从没对应过真正在播的歌。
        const fmModeToRestore = fmModeBeforePendingPlayRef.current ?? wasFmMode;
        fmModeBeforePendingPlayRef.current = fmModeToRestore;
        setIsFmMode(isFmCall);
        if (isFmCall && !wasFmMode) {
            setPanelTab('queue');
            setIsPanelOpen(true);
            if (usePlaybackEntryViewStore.getState().playbackEntryView === 'lattice') {
                showLatticeFmNotice();
            }
        }

        // 点歌没有落地：FM 状态退回本次请求之前的值，否则会和仍在播的上一首、旧队列对不上，handleNextTrack 会按错的模式选歌。
        // 重试 / 跳过 / 替代版本都带着 isFmCall 重新调用 playSong，会再设一次；更新的请求已经写了自己的值，不能覆盖。
        const restoreFmModeIfNotLanded = () => {
            if (!isLatestPlaybackRequest()) return;
            fmModeBeforePendingPlayRef.current = null;
            if (usePlaybackStore.getState().isFmMode !== fmModeToRestore) setIsFmMode(fmModeToRestore);
        };
        const isLocal = isLocalPlaybackSong(song);
        const isNavidrome = isNavidromePlaybackSong(song);
        let prefetched: ReturnType<typeof getPrefetchedData> = null;
        let preloadedOnlineAudioResult: Awaited<ReturnType<typeof loadOnlineSongAudioSource>> | null = null;
        const queueContext = queue.length > 0 ? queue : playQueue.length === 0 ? [song] : playQueue;
        const newQueue = getPlayableOnlineQueue(queueContext);
        if(options.nativeHandoff){
            const handoff=options.nativeHandoff,key=getPlaybackSongKey(song),generation=++playbackGenerationRef.current;
            logSkipTx('AUDIO_SOURCE_READY', key, { channel: 'native-handoff' });
            currentSongRef.current=key;shouldAutoPlayRef.current=false;pendingResumeTimeRef.current=null;
            lastAudioRecoverySourceRef.current=null;currentOnlineAudioUrlFetchedAtRef.current=Date.now();
            fmModeBeforePendingPlayRef.current=null;markNativeQueueAdoption(key);
            retireBlobUrl(blobUrlRef.current);blobUrlRef.current=null;
            useAudioToolsStore.getState().clearManualSource();
            adoptNativeTrackDisplay(song);
            setLyrics(null);
            registerNativePlaybackSource(song,handoff.uri,handoff.playbackSource);
            setAudioSrc(handoff.uri);setDuration((song.durationMs??0)/1000);currentTime.set(handoff.position);
            setPlayerState(handoff.playing?PlayerState.PLAYING:PlayerState.PAUSED);setIsLyricsLoading(true);
            const isCurrent=()=> {
                const live=usePlaybackStore.getState();
                return currentSongRef.current===key&&playbackGenerationRef.current===generation
                    &&live.activePlaybackContext==='main'&&isSamePlaybackSong(live.currentSong,song);
            };
            void persistLastPlaybackCache(song,queueContext);
            // Local artwork is resolved by syncCurrentLocalCover from the live record (including
            // album fallback). An old per-track cache must not overwrite that replacement.
            if (!isLocal) {
                const expectedArtwork = getSongCoverUrl(song);
                void getCachedSongCoverUrl(song).then(cover => {
                    if (!cover) return;
                    const live = usePlaybackStore.getState();
                    if (isCurrent() && !live.cachedCoverUrl && getSongCoverUrl(live.currentSong) === expectedArtwork) {
                        setCachedCoverUrl(cover);
                    } else if (cover.startsWith('blob:')) URL.revokeObjectURL(cover);
                }).catch(() => {});
            }
            void restoreCachedThemeForSong(song,{preserveCurrentOnMiss:false,shouldApply:isCurrent}).catch(() => {});
            void (async()=>{
                try{
                    if(isLocal){
                        const record=await getLocalSong(song.localRef.songId);
                        if(record){const result=await resolveLocalSongLyrics(record,useLyricSettingsStore.getState().localLyricsPriority);
                            if(isCurrent()){setLyrics(result.lyrics);usePlaybackStore.getState().setActiveLocalLyricsSource(result.source);}}
                    }else await loadOnlineSongLyrics(song,getPrefetchedData(song,audioQuality),userId,{
                        isCurrent,onLyrics:lyrics=>{if(isCurrent())setLyrics(lyrics)},
                        onPureMusicChange:()=>{},onStateChange:state=>{if(isCurrent())setCurrentSong(prev=>prev?{...prev,onlineLyricsState:state??undefined}:prev)},
                        onAutoMatchStart:()=>{},onDone:()=>{if(isCurrent())setIsLyricsLoading(false)},
                    });
                }catch(error){console.warn('[NativeQueue] Optional lyrics failed',error)}
                finally{if(isCurrent())setIsLyricsLoading(false)}
            })();
            return;
        }
        const skipCount = options.unavailableSkipCount ?? 0;
        playbackAutoSkipCountRef.current = skipCount;
        // For the plays this one defers (the replacement dialog, the timed skip): they start after a
        // prompt or a countdown, so they are not the blend's advance even when this call was.
        const deferredPlayOptions: PlaybackNavigationOptions = { ...options, isAutomixAdvance: undefined };
        const providerId = getOnlineProviderIdForSong(song) ?? undefined;

        // 按策略表展示这次点歌的失败；“跳过”只在有下一首可播歌曲时提供，只有 taken-down 才累计连跳次数。
        // 自动接续（上一首自然播完自动推进）失败时，在已有重试耗尽后自动跳到队列里再下一首（本轮不重试已跳过项），
        // 直到播出下一首或达到连续跳过上限 / 队列耗尽后单次停播提示。
        const handleAutomaticContinuationFailure = (failure: PlaybackFailure) => {
            if (!isAutomaticContinuationCurrent()) return;
            restoreFmModeIfNotLanded();
            const failedKey = getPlaybackSongKey(song);
            const nextSkipped = new Set<string>(options.skippedContinuationKeys ?? []);
            nextSkipped.add(failedKey);
            const nextSkipCount = skipCount + 1;
            const resolvedProvider = failure.providerId ?? providerId ?? 'unknown';
            diagnosticEvent('playback', 'warn', 'continuation-auto-skip', {
                provider: resolvedProvider,
                reason: formatContinuationSkipDiagnosticReason(failure),
                skippedCount: nextSkipCount,
            });

            const live = usePlaybackStore.getState();
            const liveQueue = queueFollowsStore
                ? (live.activePlaybackContext === 'stage' ? mainPlaybackSnapshotRef.current?.playQueue ?? [] : live.playQueue)
                : [];
            const targetQueue = liveQueue.length > 0 ? liveQueue : queueContext;
            const nextCandidate = getNextPlayableQueueSong(targetQueue, song, nextSkipped);

            if (nextCandidate && nextSkipCount <= MAX_CONTINUATION_AUTO_SKIP_COUNT) {
                void latestQueueActionsRef.current.playSong(nextCandidate, targetQueue, isFmCall, {
                    ...deferredPlayOptions,
                    transition: 'automatic',
                    unavailableSkipCount: nextSkipCount,
                    skippedContinuationKeys: Array.from(nextSkipped),
                });
                return;
            }

            const reportedSkippedCount = nextSkipCount > MAX_CONTINUATION_AUTO_SKIP_COUNT
                ? MAX_CONTINUATION_AUTO_SKIP_COUNT
                : nextSkipCount;
            shouldAutoPlayRef.current = false;
            audioRef.current?.pause();
            setPlayerState(PlayerState.IDLE);
            setIsLyricsLoading(false);
            setStatusMsg({
                type: 'error',
                text: reportedSkippedCount > 0
                    ? t('status.continuationExhaustedSkipped', { count: reportedSkippedCount })
                    : t('status.continuationExhaustedNone'),
            });
            notifyPlaybackFailed({ song, reason: failure.reason, phase: 'play', willAutoSkip: false });
        };

        const presentOnlineFailure = (failure: PlaybackFailure) => {
            if (androidAppleRelay && isLatestPlaybackRequest()) usePlaybackStore.setState({ pendingSongKey: '' });
            if (isAutomaticContinuation) {
                handleAutomaticContinuationFailure(failure);
                return;
            }
            restoreFmModeIfNotLanded();
            const nextSong = getNextPlayableQueueSong(queueContext, song);
            const skipCountAfterSkip = isAutoSkipFailure(failure, 'play', { autoSkipUnplayable: readAutoSkipUnplayable() }) ? skipCount + 1 : 0;
            // 按钮可能很久以后才被点：队列跟着 store 走时，读点击那一刻的主队列（Stage 期间主队列在 mainPlaybackSnapshotRef 里）。
            const readClickTimeQueue = (): SongResult[] | null => {
                if (!queueFollowsStore) return null;
                const live = usePlaybackStore.getState();
                const liveQueue = live.activePlaybackContext === 'stage' ? mainPlaybackSnapshotRef.current?.playQueue ?? [] : live.playQueue;
                return liveQueue.length > 0 ? liveQueue : null;
            };
            // 两个按钮都经 latestQueueActionsRef 调用最新一次渲染的 playSong，用的是点击时的音质、Stage 中断和队列。
            presentPlaybackFailure({
                failure, song, context: 'play', isCurrent: isLatestPlaybackRequest, skipCount,
                // 原本没传队列时仍传空队列，保持“不改写 store 队列”的语义；队列已被清空时同样交给 playSong 自己处理。
                retry: () => void latestQueueActionsRef.current.playSong(
                    song, queue.length > 0 && queueFollowsStore ? readClickTimeQueue() ?? [] : queue, isFmCall,
                    { ...deferredPlayOptions, unavailableSkipCount: 0 },
                ),
                skip: nextSong ? () => {
                    if (!isLatestPlaybackRequest()) return;
                    // 显式传入的队列还没写进 store，用快照；否则读最新队列，期间的编辑不被旧快照覆盖。
                    // 传入的就是 store 队列时同样读最新队列（见 queueFollowsStore），只有从未写进 store 的队列才用快照。
                    const targetQueue = readClickTimeQueue() ?? newQueue;
                    void latestQueueActionsRef.current.playSong(getNextPlayableQueueSong(targetQueue, song) ?? nextSong, targetQueue, isFmCall, {
                        ...deferredPlayOptions,
                        unavailableSkipCount: skipCountAfterSkip,
                    });
                } : undefined,
            }, presenterDeps);
        };

        // 下架：先查替代版本；查询本身暂时失败时只提示该失败、不倒计时，查不到才进入下架倒计时。
        const presentTakenDown = async (failure: PlaybackFailure) => {
            setIsLyricsLoading(false);
            setStatusMsg({ type: 'info', text: t('status.loadingSong') });
            let replacement: Awaited<ReturnType<typeof getSongReplacement>> = null;
            let lookupFailure: PlaybackFailure | null = null;
            try {
                replacement = await getSongReplacement(song);
            } catch (error) {
                console.error('[App] Failed to load replacement song before dialog:', error);
                lookupFailure = classifyPlaybackError(error, { stage: 'replacement', providerId });
            }
            if (!isLatestPlaybackRequest()) return;

            if (replacement?.song && !isSongUnavailable(replacement.song)) {
                restoreFmModeIfNotLanded();
                setStatusMsg(null);
                setPendingUnavailableReplacement({
                    originalSong: song,
                    replacementSong: replacement.song,
                    replacementSongId: replacement.song.id,
                    typeDesc: replacement.label,
                    queue: queueContext,
                    isFmCall,
                    options: deferredPlayOptions,
                });
                // 弹的是替代版本对话框而不是失败消息，但这首歌本身放不了：照样报告一次（不倒计时）。
                notifyPlaybackFailed({ song, reason: 'taken-down', phase: 'play', willAutoSkip: false });
                return;
            }
            presentOnlineFailure(lookupFailure && isTransientPlaybackFailure(lookupFailure) ? lookupFailure : failure);
        };

        if ((song as Partial<OwnedPlaybackSong>).ownedAccountScope) {
            try { await assertOwnedPlaybackScope(song); }
            catch {
                if (!isLatestPlaybackRequest()) return;
                if (isAutomaticContinuation) {
                    handleAutomaticContinuationFailure({ reason: 'unknown', stage: 'resolve-url' });
                    return;
                }
                restoreFmModeIfNotLanded();
                setStatusMsg({ type: 'error', text: '请连接原来的音乐服务器或登录原来的音乐账号' });
                notifyPlaybackFailed({ song, reason: null, phase: 'play', willAutoSkip: false });
                return;
            }
            if (!isLatestPlaybackRequest()) return;
        }

        if (!isLocal && !isNavidrome && isSongUnavailable(song)) {
            if (isAutomaticContinuation) {
                handleAutomaticContinuationFailure({ reason: 'taken-down', stage: 'static', providerId });
                return;
            }
            await presentTakenDown({ reason: 'taken-down', stage: 'static', providerId });
            return;
        }

        if (isLocal) {
            if (isExternalRoute()) {
                stopExternalPlayback('local song started');
                setPlaybackRoute('web');
            }
            // 从库里按 id 取这一首的最新记录，而不是只信 localSongs 状态：邻近预热、匹配写回都先落库，
            // 状态里的对象可能还是旧快照，拿旧快照会在出声前重新提取封面、出声后重新联网匹配。读不到时退回状态里的记录。
            const localData = (await getLocalSong(song.localRef.songId))
                ?? localSongs.find(ls => ls.id === song.localRef.songId)
                ?? null;
            if (!isLatestPlaybackRequest()) return;

            if (!localData) {
                if (isAutomaticContinuation) {
                    handleAutomaticContinuationFailure({ reason: 'unknown', stage: 'resolve-url' });
                    return;
                }
                restoreFmModeIfNotLanded();
                setStatusMsg({ type: 'error', text: t('status.localFilePlaybackError') });
                notifyPlaybackFailed({ song, reason: null, phase: 'play', willAutoSkip: false });
                return;
            }
            const resolvedLocalData = localData;

            const localQueue = queueContext
                .map(queuedSong => {
                    const songId = (queuedSong as UnifiedSong).localRef?.songId;
                    return songId ? localSongs.find(localSong => localSong.id === songId) : undefined;
                })
                .filter((queuedSong): queuedSong is LocalSong => Boolean(queuedSong));
            fmModeBeforePendingPlayRef.current = null;
            // 失败时库内播放据此判断这次点歌是否已被取代（取代了就不提示、不报告）。
            await onPlayLocalSong(resolvedLocalData, localQueue, {
                shouldNavigateToPlayer,
                unifiedQueue: newQueue,
                isCurrent: isLatestPlaybackRequest,
            });
            return;
        }

        if (isNavidrome) {
            if (isExternalRoute()) {
                stopExternalPlayback('navidrome song started');
                setPlaybackRoute('web');
            }
            const navidromeSong = (song as Partial<OwnedPlaybackSong>).ownedEntryId
                ? await resolveOwnedNavidromeSong(song).catch(() => null)
                : resolveNavidromePlaybackCarrier(song);
            if (!isLatestPlaybackRequest()) return;
            if (!navidromeSong) {
                if (isAutomaticContinuation) {
                    handleAutomaticContinuationFailure({ reason: 'unknown', stage: 'resolve-url' });
                    return;
                }
                restoreFmModeIfNotLanded();
                setStatusMsg({ type: 'error', text: t('status.playbackError') });
                notifyPlaybackFailed({ song, reason: null, phase: 'play', willAutoSkip: false });
                return;
            }

            const navidromeQueue = queueContext
                .map(queuedSong => resolveNavidromePlaybackCarrier(queuedSong))
                .filter((queuedSong): queuedSong is NavidromeSong => Boolean(queuedSong));
            fmModeBeforePendingPlayRef.current = null;
            await onPlayNavidromeSong(navidromeSong, navidromeQueue, {
                shouldNavigateToPlayer,
                unifiedQueue: newQueue,
                isCurrent: isLatestPlaybackRequest,
            });
            return;
        }

        if (omni.canPlayExternally(song) && !androidAppleRelay) {
            endHeldTransition?.();
            playbackFade.flush();
            audioRef.current?.pause();
            retireBlobUrl(blobUrlRef.current);
            blobUrlRef.current = null;
            clearPendingUnavailableSkip();
            setStatusMsg(prev => prev?.persistent ? null : prev);

            const songKey = getPlaybackSongKey(song);
            fmModeBeforePendingPlayRef.current = null;
            shouldAutoPlayRef.current = false;
            const landedGeneration = ++playbackGenerationRef.current;
            pendingResumeTimeRef.current = null;
            lastAudioRecoverySourceRef.current = null;
            currentOnlineAudioUrlFetchedAtRef.current = null;

            setLyrics(null);
            noteLyricsDiagnostic('queue:reset', song);
            setCurrentLineIndex(-1);
            const startAtSec = options.startAtSec ?? 0;
            currentTime.set(startAtSec);
            useAudioToolsStore.getState().clearManualSource();
            setDuration((song.durationMs ?? 0) / 1000);
            setCurrentSong(song);
            currentSongRef.current = songKey;
            setCachedCoverUrl(null);
            setAudioSrc(null);
            setIsLyricsLoading(true);
            if (queue.length > 0 || playQueue.length === 0) {
                setPlayQueue(newQueue);
            }
            void persistLastPlaybackCache(song, newQueue);
            if (shouldNavigateToPlayer) {
                navigateToPlaybackView();
            }
            setPlayerState(PlayerState.IDLE);

            void getCachedSongCoverUrl(song).then(cachedCoverUrl => {
                if (currentSongRef.current !== songKey || playbackGenerationRef.current !== landedGeneration) {
                    if (cachedCoverUrl?.startsWith('blob:')) URL.revokeObjectURL(cachedCoverUrl);
                    return;
                }
                if (cachedCoverUrl) setCachedCoverUrl(cachedCoverUrl);
            }).catch(error => console.warn('[Playback] Optional artwork load failed', error));

            void (async () => {
                try {
                    noteLyricsDiagnostic('queue:load:start', song);
                    const isCurrentLyrics = () => currentSongRef.current === songKey && playbackGenerationRef.current === landedGeneration;
                    const lyricData = getPrefetchedData(song, audioQuality);
                    await loadOnlineSongLyrics(song, lyricData, userId, {
                        isCurrent: isCurrentLyrics,
                        onLyrics: resolvedLyrics => { if (isCurrentLyrics()) setLyrics(resolvedLyrics); },
                        onPureMusicChange: isPureMusic => {
                            if (!isCurrentLyrics()) return;
                            setCurrentSong(prev => prev && isSamePlaybackSong(prev, song) ? { ...prev, isPureMusic } : prev);
                        },
                        onStateChange: state => {
                            if (!isCurrentLyrics()) return;
                            setCurrentSong(prev => prev && isSamePlaybackSong(prev, song) ? { ...prev, onlineLyricsState: state ?? undefined } : prev);
                        },
                        onAutoMatchStart: () => {
                            if (!isCurrentLyrics()) return;
                            setStatusMsg({ type: 'info', text: t('status.matchingBestLyrics') });
                        },
                        onDone: () => {
                            if (!isCurrentLyrics()) return;
                            noteLyricsDiagnostic('queue:load:done', song);
                            setIsLyricsLoading(false);
                        },
                    });
                } catch {
                    if (currentSongRef.current === songKey && playbackGenerationRef.current === landedGeneration) {
                        setIsLyricsLoading(false);
                    }
                }
            })();

            try {
                await beginExternalPlayback(song, startAtSec);
                if (currentSongRef.current !== songKey || playbackGenerationRef.current !== landedGeneration) {
                    return;
                }
                announceExternalPlayback();
            } catch (error) {
                if (!isLatestPlaybackRequest()) return;
                const failure = classifyPlaybackError(error, { stage: 'resolve-url', providerId });
                presentOnlineFailure(failure);
                return;
            }

            void restoreCachedThemeForSong(song).catch(() => {});
            if (newQueue.length > 1) {
                prefetchNearbySongs(song, newQueue, audioQuality, userId);
            }
            return;
        }

        if (isExternalRoute() && !androidAppleRelay) {
            stopExternalPlayback('web online song started');
            setPlaybackRoute('web');
        }

        prefetched = getPrefetchedData(song, audioQuality);

        const hasImmediatePrefetchedAudio = Boolean(
            prefetched?.audioUrl &&
            prefetched.audioUrl !== 'CACHED_IN_DB'
        );
        const hasCachedAudioBlob = hasImmediatePrefetchedAudio
            ? null
            : await hasCachedSongAudio(song);

        if (!isLatestPlaybackRequest()) return;

        if (!hasImmediatePrefetchedAudio && !hasCachedAudioBlob) {
            setStatusMsg({ type: 'info', text: t('status.loadingSong') });
        }

        try {
            logSkipTx('AUDIO_RESOLVE_START', getPlaybackSongKey(song), { channel: 'online' });
            const resolveActive = isAutomaticContinuation ? isAutomaticContinuationCurrent : isLatestPlaybackRequest;
            preloadedOnlineAudioResult = await loadOnlineSongAudioSource(song, audioQuality, prefetched, {
                retry: {
                    isCurrent: resolveActive,
                    onRetrying: () => {
                        if (resolveActive()) setStatusMsg({ type: 'info', text: t(PLAYBACK_RETRYING_MESSAGE_KEY) });
                    },
                },
            });
            if (!resolveActive()) {
                if (preloadedOnlineAudioResult.kind === 'ok' && preloadedOnlineAudioResult.blobUrl) {
                    URL.revokeObjectURL(preloadedOnlineAudioResult.blobUrl);
                }
                return;
            }

        // 只有 taken-down 走替代版本与倒计时；其余原因按策略表停播并给出重试 / 跳过，保留队列。
        // 「无法播放时自动跳过」打开时受限类与原因不明的失败也倒计时（不找替代版本），由 presenter 按策略决定。
            if (preloadedOnlineAudioResult.kind === 'failed') {
                logSkipTx('SKIP_FAILED', getPlaybackSongKey(song), {
                    reason: preloadedOnlineAudioResult.failure.reason ?? 'unknown',
                });
                if (isAutomaticContinuation) {
                    handleAutomaticContinuationFailure(preloadedOnlineAudioResult.failure);
                    return;
                }
                if (preloadedOnlineAudioResult.failure.reason === 'taken-down') await presentTakenDown(preloadedOnlineAudioResult.failure);
                else presentOnlineFailure(preloadedOnlineAudioResult.failure);
                return;
            }
            logSkipTx('AUDIO_SOURCE_READY', getPlaybackSongKey(song), {
                channel: 'online',
                kind: preloadedOnlineAudioResult.blobUrl ? 'blob' : 'url',
            });
        } catch (error) {
            const resolveActive = isAutomaticContinuation ? isAutomaticContinuationCurrent : isLatestPlaybackRequest;
            if (!resolveActive()) return;
            console.error('[App] Failed to fetch song URL:', error);
            presentOnlineFailure(classifyPlaybackError(error, { stage: 'resolve-url', providerId }));
            return;
        }

        // 先等歌词状态，再确认仍是最新请求，之后才写各个 ref：被取代的请求不得改动当前歌曲。
        const audioResult = preloadedOnlineAudioResult;
        if (!isLatestPlaybackRequest()) {
            if (audioResult.blobUrl) URL.revokeObjectURL(audioResult.blobUrl);
            return;
        }
        const routedSong = selectPlaybackResolution(song, audioResult.audioSrc)?.playbackCandidate ?? song;
        const onlineLyricsState = await loadOnlineLyricsState(routedSong);
        if (!isLatestPlaybackRequest()) {
            if (audioResult.blobUrl) URL.revokeObjectURL(audioResult.blobUrl);
            return;
        }
        // 加载期间上一首的播放中失败可能已弹出常驻消息或倒计时；新歌落地后它们不再适用，与开头的清理一致。
        clearPendingUnavailableSkip();
        setStatusMsg(prev => prev?.persistent ? null : prev);

        fmModeBeforePendingPlayRef.current = null;
        shouldAutoPlayRef.current = true;
        const songKey = getPlaybackSongKey(song);
        const resolvedSong = applyOnlineAudioSourceMetadata(song, audioResult.replayGain);
        const resolvedQueue = replacePlaybackSongInQueue(newQueue, resolvedSong);
        // Keep the outgoing track (including an external session) alive until the relay has
        // produced a usable URL. A failed Apple match must not interrupt the current song.
        if (isExternalRoute()) {
            stopExternalPlayback('resolved online replacement ready');
            setPlaybackRoute('web');
        }
        currentSongRef.current = songKey;
        // 同一首歌重新点播也是一次新的播放：之前那次播放在途的刷新和失败据此作废（见 usePlaybackRuntimeRefs）。
        const landedGeneration = ++playbackGenerationRef.current;
        pendingResumeTimeRef.current = null;
        lastAudioRecoverySourceRef.current = null;
        currentOnlineAudioUrlFetchedAtRef.current = null;

        setLyrics(null);
        noteLyricsDiagnostic('queue:reset', song);
        setCurrentLineIndex(-1);
        currentTime.set(0);
        useAudioToolsStore.getState().clearManualSource();
        setDuration(0);
        setCurrentSong({ ...resolvedSong, onlineLyricsState: onlineLyricsState ?? undefined });
        setCachedCoverUrl(null);
        setAudioSrc(null);
        setIsLyricsLoading(true);

        // Handed over rather than revoked here: during a blend the song this replaces is still
        // sounding on the other deck, and taking its URL away leaves that deck unable to seek. See
        // `retireBlobUrl` - the failure is silent and permanent, with no error event to notice it by.
        retireBlobUrl(blobUrlRef.current);
        blobUrlRef.current = null;

        if (queue.length > 0 || playQueue.length === 0) {
            setPlayQueue(resolvedQueue);
        }

        void persistLastPlaybackCache({ ...resolvedSong, onlineLyricsState: onlineLyricsState ?? undefined }, resolvedQueue);

        if (shouldNavigateToPlayer) {
            navigateToPlaybackView();
        }
        setPlayerState(PlayerState.IDLE);

        // Artwork is optional UI work, not a prerequisite for starting the next decoder.
        // A slow cache/network read must not hold an otherwise prepared background track.
        void getCachedSongCoverUrl(song).then(cachedCoverUrl => {
            if (currentSongRef.current !== songKey || playbackGenerationRef.current !== landedGeneration) {
                if (cachedCoverUrl?.startsWith('blob:')) URL.revokeObjectURL(cachedCoverUrl);
                return;
            }
            if (cachedCoverUrl) setCachedCoverUrl(cachedCoverUrl);
            else if (prefetched?.coverUrl) setCachedCoverUrl(prefetched.coverUrl);
        }).catch(error => console.warn('[Playback] Optional artwork load failed', error));
        // 本次请求已经落地（当前歌曲、队列都已写入、audioSrc 已置空）：只有别的播放也落地了才放弃，
        // 并回收这个还没交给任何 deck 的 blob。更新的请求只是开始、尚未落地不算取代，仍要接上音源，
        // 否则那次请求失败时，当前歌会停在没有音源的半落地状态。
        if (currentSongRef.current !== songKey || playbackGenerationRef.current !== landedGeneration) {
            if (audioResult.blobUrl) URL.revokeObjectURL(audioResult.blobUrl);
            return;
        }

        if (audioResult.blobUrl) {
            blobUrlRef.current = audioResult.blobUrl;
            currentOnlineAudioUrlFetchedAtRef.current = null;
        } else if (audioResult.audioSrc.startsWith('http')) {
            currentOnlineAudioUrlFetchedAtRef.current =
                prefetched?.audioUrl === audioResult.audioSrc
                    ? prefetched.audioUrlFetchedAt
                    : Date.now();
        } else {
            currentOnlineAudioUrlFetchedAtRef.current = null;
        }
        setAudioSrc(audioResult.audioSrc);
        const lyricSong=routedSong;

        const lyricsTask = (async () => {
            try {
                noteLyricsDiagnostic('queue:load:start', song);
                const isCurrentLyrics = () => currentSongRef.current === songKey && playbackGenerationRef.current === landedGeneration;
                await loadOnlineSongLyrics(lyricSong, lyricSong===song?prefetched:getPrefetchedData(lyricSong), userId, {
                    isCurrent: isCurrentLyrics,
                    onLyrics: resolvedLyrics => { if (isCurrentLyrics()) setLyrics(resolvedLyrics); },
                    onPureMusicChange: isPureMusic => {
                        if (!isCurrentLyrics()) return;
                        setCurrentSong(prev => {
                            if (!prev || !isSamePlaybackSong(prev, song)) return prev;
                            return { ...prev, isPureMusic };
                        });
                    },
                    onStateChange: state => {
                        if (!isCurrentLyrics()) return;
                        setCurrentSong(prev => {
                            if (!prev || !isSamePlaybackSong(prev, song)) return prev;
                            return { ...prev, onlineLyricsState: state ?? undefined };
                        });
                    },
                    onAutoMatchStart: () => {
                        if (!isCurrentLyrics()) return;
                        setStatusMsg({ type: 'info', text: t('status.matchingBestLyrics') });
                    },
                    onDone: () => {
                        if (!isCurrentLyrics()) return;
                        noteLyricsDiagnostic('queue:load:done', song);
                        setIsLyricsLoading(false);
                    },
                });
            } catch (error) {
                if (currentSongRef.current !== songKey || playbackGenerationRef.current !== landedGeneration) {
                    noteLyricsDiagnostic('queue:discard', song, { reason: 'stale-lyric-error' }); return;
                }
                noteLyricsDiagnostic('queue:load:error', song, {
                    message: error instanceof Error ? error.message : String(error),
                });
                console.warn('[App] Lyric fetch failed', error);
                setLyrics(null);
                setIsLyricsLoading(false);
            }
        })();

        if (audioResult.blobUrl) {
            // The decoder already has the complete track locally. Lyrics and optional best-match
            // upgrades may still use the network, so they must not hold cached audio behind the
            // autoplay gate on a weak or unavailable connection.
            setIsLyricsLoading(false);
            void lyricsTask;
        } else {
            await lyricsTask;
        }

        try {
            await restoreCachedThemeForSong(song);
            if (currentSongRef.current !== songKey || !isLatestPlaybackRequest()) return;
        } catch (error) {
            console.warn('Theme load error', error);
        }

        if (newQueue.length > 1) {
            prefetchNearbySongs(resolvedSong, resolvedQueue, audioQuality, userId);
        }
        } finally {
            if (playSongCallIdRef.current === playSongCallId) usePlaybackStore.setState({ pendingSongKey: '' });
        }
    }, [
        audioQuality,
        audioRef,
        blobUrlRef,
        clearPendingUnavailableSkip,
        currentOnlineAudioUrlFetchedAtRef,
        currentSongRef,
        currentTime,
        endHeldTransition,
        getNextPlayableQueueSong,
        getPlayableOnlineQueue,
        interruptStagePlaybackForMainTransition,
        isFmMode,
        lastAudioRecoverySourceRef,
        localSongs,
        mainPlaybackSnapshotRef,
        navigateToPlaybackView,
        onPlayLocalSong,
        onPlayNavidromeSong,
        pendingResumeTimeRef,
        persistLastPlaybackCache,
        playQueue,
        playbackAutoSkipCountRef,
        playbackGenerationRef,
        playbackRequestIdRef,
        presenterDeps,
        restoreCachedThemeForSong,
        setAudioSrc,
        setCachedCoverUrl,
        setCurrentLineIndex,
        setCurrentSong,
        setDuration,
        setIsFmMode,
        setIsLyricsLoading,
        setIsPanelOpen,
        setLyrics,
        setPanelTab,
        setPlayQueue,
        setPlayerState,
        setStatusMsg,
        shouldAutoPlayRef,
        showTimedSkipPrompt,
        t,
        userId,
    ]);

    const playOnlineQueueFromStart = useCallback((songs: SongResult[], options?: { shuffle?: boolean }) => {
        const retainedSongs = getPlayableOnlineQueue(songs);
        if (options?.shuffle) {
            const shuffledQueue = useAudioSettingsStore.getState().shuffleRoundNoRepeat
                ? shuffleQueueInRounds(retainedSongs, null)
                : shuffledCopy(retainedSongs);
            const firstPlayable = shuffledQueue.find(isQueueSongPlayable);
            if (!firstPlayable) {
                setStatusMsg({ type: 'error', text: t('status.noPlayableSongs') });
                return;
            }
            void playSong(firstPlayable, shuffledQueue, false);
            return;
        }
        const firstPlayableSong = retainedSongs.find(isQueueSongPlayable);
        if (!firstPlayableSong) {
            setStatusMsg({ type: 'error', text: t('status.noPlayableSongs') });
            return;
        }

        void playSong(firstPlayableSong, retainedSongs, false);
    }, [getPlayableOnlineQueue, isQueueSongPlayable, playSong, setStatusMsg, t]);

    const handleQueueAddAndPlay = useCallback((song: SongResult) => {
        const live = usePlaybackStore.getState();
        const { nextQueue } = applyQueueAddBehavior({
            queue: live.playQueue.length ? live.playQueue : [live.currentSong ?? song], songs: [song],
            currentSong: live.currentSong, behavior: 'next',
        });
        void playSong(song, nextQueue, false);
    }, [playSong]);

    const handleSearchOverlaySubmit = useCallback(async (requestedSource?: SearchSource, reuse = false) => {
        // A discovery chip sets the query and submits in one gesture, before React re-renders.
        const liveSearch = useSearchNavigationStore.getState();
        const trimmedQuery = liveSearch.searchQuery.trim();
        if (!trimmedQuery) {
            if (requestedSource) useSearchNavigationStore.setState({ searchSourceTab: requestedSource });
            return;
        }
        const sourceTab = requestedSource ?? liveSearch.searchSourceTab;

        const search = searchDeps.submitSearch({
            query: trimmedQuery,
            sourceTab,
            deps: {
                localSongs,
                localLibraryCatalog,
                t: (key, fallback) => t(key, fallback ?? ''),
            },
            returnView: searchReturnView,
            reuse,
        });

        // Commit the search entry with the user action; a late provider response must never navigate.
        navigateToSearch({
            query: trimmedQuery,
            sourceTab,
            replace: Boolean(currentRouteSource().state?.search),
            returnView: searchReturnView,
        });
        await search;
    }, [
        localLibraryCatalog,
        localSongs,
        navigateToSearch,
        searchDeps,
        searchQuery,
        searchReturnView,
        searchSourceTab,
        t,
    ]);

    const handleSearchLoadMore = useCallback(async () => {
        await searchDeps.loadMoreSearchResults({
            deps: {
                localSongs,
                localLibraryCatalog,
                t: (key, fallback) => t(key, fallback ?? ''),
            },
        });
    }, [localLibraryCatalog, localSongs, searchDeps, t]);

    const handleSearchResultPlay = useCallback((track: UnifiedSong) => {
        if (!isSongUnavailable(track)) {
            handleQueueAddAndPlay(track);
        }
    }, [handleQueueAddAndPlay]);

    const handleUnavailableReplacementConfirm = useCallback(async () => {
        if (!pendingUnavailableReplacement) {
            return;
        }

        const { originalSong, replacementSong, replacementSongId, queue, isFmCall, options } = pendingUnavailableReplacement;
        setPendingUnavailableReplacement(null);

        // playSong 在第一次 await 之前就领到自己的调用 id；抛错时 id 已被更新的点歌取代，说明用户已经离开这个替代版本。
        let replacementCallId: number | null = null;
        try {
            if (!replacementSong || String(replacementSong.id) !== String(replacementSongId) || isSongUnavailable(replacementSong)) {
                setStatusMsg({ type: 'error', text: t('status.songUnavailable') });
                return;
            }

            const replacementQueue = buildQueueWithReplacementSong(queue, originalSong, replacementSong);
            const replacementPlay = playSong(replacementSong, replacementQueue, isFmCall, options);
            replacementCallId = playSongCallIdRef.current;
            await replacementPlay;
        } catch (error) {
            // 被取代的请求抛错与其他陈旧结果一样丢弃：不在新歌上弹「播放出错」，也不报告。
            if (replacementCallId !== null && playSongCallIdRef.current !== replacementCallId) return;
            console.error('[App] Failed to load replacement song:', error);
            setStatusMsg({ type: 'error', text: t('status.playbackError') });
            // playSong 认得的失败都已自己展示、报告并正常返回；走到这里的是它没接住的异常（Electron 缓存查询、缓存条目迁移等），
            // 用户看到的同样是替代版本放不了，照样报告一次。原曲已在弹对话框时报告过（taken-down）。
            notifyPlaybackFailed({ song: replacementSong, reason: null, phase: 'play', willAutoSkip: false });
        }
    }, [buildQueueWithReplacementSong, pendingUnavailableReplacement, playSong, setStatusMsg, t]);

    const handleSearchResultAddToQueue = useCallback((track: UnifiedSong) => {
        dispatchSearchTrackAction(track, {
            localSongs,
            onLocal: onAddLocalSongToQueue,
            onNavidrome: navidromeSong => onAddNavidromeSongsToQueue([navidromeSong]),
            onOnline: addOnlineSongToQueue,
        });
    }, [
        addOnlineSongToQueue,
        localSongs,
        onAddLocalSongToQueue,
        onAddNavidromeSongsToQueue,
    ]);

    const handleNextTrack = useCallback(async (options?: NextTrackOptions) => {
        if (isNowPlayingStageActive) return;

        const stopAtQueueEnd = () => {
            if (audioRef.current) {
                audioRef.current.pause();
            }
            setPlayerState(PlayerState.IDLE);
        };

        // An emptied queue still has to stop playback at the end of the current track; returning
        // early here left the audio element `ended` while playerState stayed PLAYING.
        if (!currentSong || playQueue.length === 0) {
            if (options?.allowStopOnMissing) {
                stopAtQueueEnd();
            }
            return;
        }

        const shouldNavigateToPlayer = options?.shouldNavigateToPlayer ?? shouldNavigateToPlayerOnTrackChange;
        // Which track to step from. During a blend the queue has already advanced, so `currentSong`
        // is the one ARRIVING while the listener is still hearing - and pressing next about - the
        // one that is finishing. Stepping from the internal one is off by a song: "next" jumps over
        // the track being blended in. Non-null only while a blend holds the picture, and skipped
        // entirely for the callers that really do mean the internal track (see `fromSong`).
        const heldSong = options?.fromSong ? null : getDisplaySong?.() ?? null;
        // A skip the listener asked for overtakes the blend, and the blend has to be told. Without
        // this, "next" targets the very track being blended in - which `handleSongChanged` waves
        // through as the transition's own doing - leaving the fade running against a deck that is
        // reloading underneath it.
        if (heldSong) endHeldTransition?.();
        const currentSongKey = getPlaybackSongKey(heldSong ?? options?.fromSong ?? currentSong);
        const currentIndex = playQueue.findIndex(song => getPlaybackSongKey(song) === currentSongKey);

        const roaming = isDiscoveryRoamingActive();
        if (!isFmMode && !roaming && shufflePlayback.active()) {
            const next = shufflePlayback.next(playQueue, heldSong ?? options?.fromSong ?? currentSong);
            if (next) void playSong(next, playQueue, false, {
                shouldNavigateToPlayer, unavailableSkipCount: options?.unavailableSkipCount,
                isAutomixAdvance: options?.isAutomixAdvance,
                transition: options?.transition,
            });
            else if (options?.allowStopOnMissing) stopAtQueueEnd();
            return;
        }
        if (roaming && currentIndex >= playQueue.length - 1) {
            const requestedSong = usePlaybackStore.getState().currentSong;
            await ensureDiscoveryRoamingNext(!options?.allowStopOnMissing);
            const live = usePlaybackStore.getState();
            if (requestedSong !== live.currentSong || !isDiscoveryRoamingActive()) return;
            const index = live.playQueue.findIndex(song => getPlaybackSongKey(song) === currentSongKey);
            const next = index >= 0 ? live.playQueue[index + 1] : undefined;
            if (next) {
                void playSong(next, live.playQueue, false, { shouldNavigateToPlayer, unavailableSkipCount: options?.unavailableSkipCount });
            } else {
                if (options?.allowStopOnMissing) stopAtQueueEnd();
                setStatusMsg({ type: 'info', text: useDiscoveryRoaming.getState().notice || '暂时无法获取新的推荐歌曲' });
            }
            return;
        }
        if (isFmMode) {
            const requestedSong = usePlaybackStore.getState().currentSong;
            const fmContext = {
                isFmMode,
                currentSong,
                playQueue,
                setPlayQueue,
                getLiveState: () => {
                    const live = usePlaybackStore.getState();
                    return {
                        isFmMode: live.isFmMode,
                        currentSong: live.currentSong,
                        playQueue: live.playQueue,
                    };
                },
            };
            const activeFmSong = heldSong ?? options?.fromSong ?? currentSong;
            if (currentIndex >= playQueue.length - 1) {
                try {
                    const appended = await ensurePersonalFmNextTracks(fmContext, activeFmSong);
                    const freshState = usePlaybackStore.getState();
                    if (!freshState.isFmMode || freshState.currentSong !== requestedSong) return;
                    if (appended.length > 0) {
                        const freshIdx = freshState.playQueue.findIndex(s => getPlaybackSongKey(s) === currentSongKey);
                        const targetNext = freshIdx >= 0 ? freshState.playQueue[freshIdx + 1] : appended[0];
                        if (targetNext) {
                            void playSong(targetNext, freshState.playQueue, true, {
                                shouldNavigateToPlayer,
                                unavailableSkipCount: options?.unavailableSkipCount,
                                isAutomixAdvance: options?.isAutomixAdvance,
                                transition: options?.transition,
                            });
                            return;
                        }
                    }
                } catch (error) {
                    console.error('Failed to fetch FM tracks', error);
                }
                if (usePlaybackStore.getState().currentSong !== requestedSong || !usePlaybackStore.getState().isFmMode) return;
                if (options?.allowStopOnMissing) stopAtQueueEnd();
                setStatusMsg({ type: 'info', text: '暂时无法获取新的私人 FM 歌曲，可稍后重试' });
                return;
            } else {
                checkAndSchedulePersonalFmReplenish(fmContext);
            }
        }

        let nextIndex = -1;

        if (currentIndex >= 0 && currentIndex < playQueue.length - 1) {
            nextIndex = currentIndex + 1;
        } else if (currentIndex < 0 && playQueue.length > 0) {
            nextIndex = 0;
        } else if (!roaming && !isFmMode && loopMode === 'all') {
            nextIndex = 0;
        }

        if (nextIndex >= 0) {
            void playSong(playQueue[nextIndex], playQueue, isFmMode, {
                shouldNavigateToPlayer,
                unavailableSkipCount: options?.unavailableSkipCount,
                isAutomixAdvance: options?.isAutomixAdvance,
                transition: options?.transition,
            });
        } else if (options?.allowStopOnMissing) {
            stopAtQueueEnd();
        }
    }, [audioRef, currentSong, endHeldTransition, getDisplaySong, isFmMode, isNowPlayingStageActive, loopMode, playQueue, playSong, setPlayQueue, setPlayerState, shouldNavigateToPlayerOnTrackChange, setStatusMsg]);

    const handlePrevTrack = useCallback((options?: Pick<PlaybackNavigationOptions, 'shouldNavigateToPlayer'>) => {
        if (isNowPlayingStageActive) return;
        if (!currentSong || playQueue.length === 0) return;

        const shouldNavigateToPlayer = options?.shouldNavigateToPlayer ?? shouldNavigateToPlayerOnTrackChange;

        // Same as handleNextTrack, and more visibly wrong without it: stepping back from the track
        // a blend has already advanced to lands on the one the listener is hearing, so "previous"
        // replays the current song instead of going past it.
        const heldSong = getDisplaySong?.() ?? null;
        if (heldSong) endHeldTransition?.();
        const currentSongKey = getPlaybackSongKey(heldSong ?? currentSong);
        const roaming = isDiscoveryRoamingActive();
        if (!isFmMode && !roaming && shufflePlayback.active()) {
            const previous = shufflePlayback.previous(playQueue, heldSong ?? currentSong, true);
            if (previous) void playSong(previous, playQueue, false, { shouldNavigateToPlayer });
            return;
        }
        const currentIndex = playQueue.findIndex(song => getPlaybackSongKey(song) === currentSongKey);
        let prevIndex = -1;

        if (currentIndex > 0) {
            prevIndex = currentIndex - 1;
        } else if (!roaming && !isFmMode && loopMode === 'all') {
            prevIndex = playQueue.length - 1;
        }

        if (prevIndex >= 0) {
            void playSong(playQueue[prevIndex], playQueue, isFmMode, {
                shouldNavigateToPlayer,
            });
        }
    }, [currentSong, endHeldTransition, getDisplaySong, isFmMode, isNowPlayingStageActive, loopMode, playQueue, playSong, shouldNavigateToPlayerOnTrackChange]);

    // 失败消息可能挂很久才被点：按钮经这里调用最新一次渲染的 handleNextTrack / playSong，按点击时的队列走，期间的编辑不被旧快照覆盖。
    // 点歌失败（playSong 里的 presentOnlineFailure）的重试 / 跳过也用它；那些闭包只在点击时读 .current，晚于这里的声明。
    const latestQueueActionsRef = useRef({ handleNextTrack, playSong });
    latestQueueActionsRef.current = { handleNextTrack, playSong };

    // 不带 failure：本地、Navidrome、转码的旧路径，倒计时跳歌，行为不变。
    // 带 failure：在线源播放中失败，按策略表展示（PAUSED），失败歌曲已不是当前歌曲时什么都不做。
    const skipAfterPlaybackFailure = useCallback((failure?: PlaybackFailure, options: PlaybackFailureSkipOptions = {}) => {
        const { failedSongKey, failedGeneration } = options;
        // 失败所属的那次播放是否仍在：歌曲没换，而且没有重新点播同一首（代次没变）。
        const isFailedPlaybackCurrent = () => (!failedSongKey || currentSongRef.current === failedSongKey)
            && (failedGeneration === undefined || playbackGenerationRef.current === failedGeneration);
        if (failure && !isFailedPlaybackCurrent()) return;
        clearPendingUnavailableSkip();
        const skipCount = playbackAutoSkipCountRef.current;
        const currentSongKey = currentSong ? getPlaybackSongKey(currentSong) : null;
        const currentIndex = currentSongKey
            ? playQueue.findIndex(song => getPlaybackSongKey(song) === currentSongKey)
            : -1;
        const hasNextTrack = currentIndex >= 0 && (
            currentIndex < playQueue.length - 1 ||
            isFmMode || isDiscoveryRoamingActive() || (loopMode === 'all' && playQueue.length > 1)
        );

        if (failure) {
            const failedSong = options.failedSongKey
                ? playQueue.find(queued => getPlaybackSongKey(queued) === options.failedSongKey) ?? currentSong
                : currentSong;
            if (failedSong && isDiscoveryRoamingActive()) markRoamingSongFailed(failedSong);
            // 与点歌失败相同：只有走倒计时的原因才累计连跳次数（见 presentOnlineFailure）。
            const skipCountAfterSkip = isAutoSkipFailure(failure, 'mid-playback', { autoSkipUnplayable: readAutoSkipUnplayable() }) ? skipCount + 1 : 0;
            presentPlaybackFailure({
                failure, song: failedSong, context: 'mid-playback', skipCount,
                isCurrent: isFailedPlaybackCurrent,
                retry: options.retry ?? (failedSong ? () => {
                    const live = usePlaybackStore.getState();
                    void latestQueueActionsRef.current.playSong(failedSong, live.playQueue, live.isFmMode, { shouldNavigateToPlayer: false });
                } : undefined),
                skip: hasNextTrack ? () => void latestQueueActionsRef.current.handleNextTrack({
                    allowStopOnMissing: true,
                    shouldNavigateToPlayer: false,
                    unavailableSkipCount: skipCountAfterSkip,
                    fromSong: failedSong ?? undefined,
                }) : undefined,
            }, presenterDeps);
            return;
        }

        // 不带 failure 的路径没有原因码（报告为 unknown）。调用方是 onError（同步）和转码失败（已按 audioSrc 代次排除陈旧），
        // 失败的就是当前这首。
        if (!hasNextTrack || skipCount >= MAX_UNAVAILABLE_AUTO_SKIP_COUNT) {
            setPlayerState(PlayerState.IDLE);
            notifyPlaybackFailed({ song: currentSong, reason: null, phase: 'mid-playback', willAutoSkip: false });
            return;
        }

        const nextSkipCount = skipCount + 1;
        showTimedSkipPrompt('status.playbackErrorPrompt', () => {
            playbackAutoSkipCountRef.current = nextSkipCount;
            void handleNextTrack({
                allowStopOnMissing: true,
                shouldNavigateToPlayer: false,
                unavailableSkipCount: nextSkipCount,
                // The track that failed is the one on the active deck, which mid-blend is NOT the
                // one on screen. Skipping from the displayed track would step onto the broken one.
                fromSong: currentSong ?? undefined,
            });
        });
        notifyPlaybackFailed({ song: currentSong, reason: null, phase: 'mid-playback', willAutoSkip: true });
    }, [clearPendingUnavailableSkip, currentSong, currentSongRef, handleNextTrack, isFmMode, loopMode, playQueue, playbackAutoSkipCountRef, playbackGenerationRef, presenterDeps, setPlayerState, showTimedSkipPrompt]);

    const buildStageQueueOperationSnapshot = useCallback((
        nextCurrentSong: SongResult | null,
        nextQueue: SongResult[],
    ): StagePlayerSnapshot => {
        const nextCurrentSongKey = nextCurrentSong ? getPlaybackSongKey(nextCurrentSong) : null;
        const queueCurrentIndex = nextCurrentSongKey
            ? nextQueue.findIndex(song => getPlaybackSongKey(song) === nextCurrentSongKey)
            : -1;
        const hasQueueNeighbors = nextQueue.length > 1;
        const hasCurrentSong = Boolean(nextCurrentSong);
        const audioElement = audioRef.current;
        const audioCurrentTimeSec = Number.isFinite(audioElement?.currentTime) ? audioElement?.currentTime ?? 0 : currentTime.get();
        const audioDurationSec = Number.isFinite(audioElement?.duration) && (audioElement?.duration ?? 0) > 0
            ? audioElement?.duration ?? 0
            : 0;
        const fallbackDurationMs = getStageSnapshotSongDurationMs(nextCurrentSong, audioDurationSec);

        return buildStagePlayerSnapshot({
            activePlaybackContext,
            isExternalPlaybackSourceActive: isNowPlayingStageActive,
            currentSong: nextCurrentSong,
            playQueue: nextQueue,
            playerState,
            positionMs: Math.max(0, Math.floor(audioCurrentTimeSec * 1000)),
            durationMs: fallbackDurationMs,
            canGoPrevious: hasCurrentSong && (queueCurrentIndex > 0 || (loopMode === 'all' && hasQueueNeighbors)),
            canGoNext: hasCurrentSong && (
                isFmMode
                || queueCurrentIndex >= 0 && queueCurrentIndex < nextQueue.length - 1
                || (loopMode === 'all' && hasQueueNeighbors)
            ),
            coverUrl: getProviderSongMetadata(nextCurrentSong).coverUrl || null,
        });
    }, [activePlaybackContext, audioRef, currentTime, isFmMode, isNowPlayingStageActive, loopMode, playerState]);

    const buildReloadQueueDiffDraft = useCallback((): StagePlayerQueueDiffDraft => ({
        ops: [],
        requiresReload: true,
    }), []);

    const buildStageQueueAddDiffDraft = useCallback((
        action: 'append' | 'insert-next',
        baseQueue: SongResult[],
        nextQueue: SongResult[],
        affectedSongs: SongResult[],
        snapshot: StagePlayerSnapshot,
    ): StagePlayerQueueDiffDraft => {
        const workingQueue = [...baseQueue];
        const ops: StagePlayerQueueDiffOp[] = [];
        const orderedAffectedSongs = action === 'append' ? [...affectedSongs].reverse() : affectedSongs;

        for (const song of orderedAffectedSongs) {
            const songKey = getPlaybackSongKey(song);
            const targetIndex = nextQueue.findIndex(candidate => getPlaybackSongKey(candidate) === songKey);
            if (targetIndex < 0 || targetIndex > workingQueue.length) {
                return buildReloadQueueDiffDraft();
            }

            const currentIndex = workingQueue.findIndex(candidate => getPlaybackSongKey(candidate) === songKey);
            if (currentIndex < 0) {
                const item = snapshot.queue.items[targetIndex];
                if (!item) {
                    return buildReloadQueueDiffDraft();
                }
                ops.push({ op: 'insert', index: targetIndex, item });
                workingQueue.splice(targetIndex, 0, song);
                continue;
            }

            if (currentIndex !== targetIndex) {
                const [movedSong] = workingQueue.splice(currentIndex, 1);
                workingQueue.splice(targetIndex, 0, movedSong);
                ops.push({ op: 'move', from: currentIndex, to: targetIndex });
            }
        }

        const matchesNextQueue = workingQueue.length === nextQueue.length
            && workingQueue.every((song, index) => (
                Boolean(nextQueue[index])
                && getPlaybackSongKey(song) === getPlaybackSongKey(nextQueue[index])
            ));
        return matchesNextQueue ? { ops } : buildReloadQueueDiffDraft();
    }, [buildReloadQueueDiffDraft]);

    const handleStageExternalPlayRequest = useCallback(async (request: { requestId: string; songId: number; appendToQueue?: boolean; }) => {
        try {
            const song = await omni.getSongDetail('netease', request.songId);
            if (!song) {
                throw new Error(`Song ${request.songId} was not found.`);
            }

            let actionData: any = undefined;
            let baseSnapshot: StagePlayerSnapshot | undefined;
            let snapshot: StagePlayerSnapshot | undefined;
            if (request.appendToQueue) {
                actionData = appendOnlineSongsToMainQueue([song], { suppressToast: true });
                baseSnapshot = buildStageQueueOperationSnapshot(actionData.currentSong ?? currentSong, actionData.baseQueue ?? playQueue);
                snapshot = buildStageQueueOperationSnapshot(actionData.currentSong ?? currentSong, actionData.queue ?? playQueue);
                actionData = {
                    ...actionData,
                    diff: buildStageQueueAddDiffDraft(
                        actionData.addBehavior === 'next' ? 'insert-next' : 'append',
                        actionData.baseQueue ?? [],
                        actionData.queue ?? [],
                        actionData.affectedSongs ?? [],
                        snapshot,
                    ),
                };
            } else {
                await playSong(song, [song], false, { shouldNavigateToPlayer: true });
            }
            await window.electron?.completeStageExternalPlayRequest?.({
                requestId: request.requestId,
                ok: true,
                result: actionData,
                baseSnapshot,
                snapshot,
            });
        } catch (error) {
            console.warn('[Stage] Failed to handle external play request', error);
            await window.electron?.completeStageExternalPlayRequest?.({
                requestId: request.requestId,
                ok: false,
                error: error instanceof Error ? error.message : String(error),
            });
        }
    }, [appendOnlineSongsToMainQueue, buildStageQueueAddDiffDraft, buildStageQueueOperationSnapshot, currentSong, playQueue, playSong]);

    const resolveStageQueueIndex = useCallback((queue: SongResult[], request: StagePlayerQueueRequest): number => {
        const requestedIndex = typeof request.index === 'number' && Number.isInteger(request.index)
            ? request.index
            : request.fromIndex;
        if (typeof requestedIndex === 'number' && Number.isInteger(requestedIndex) && requestedIndex >= 0 && requestedIndex < queue.length) {
            return requestedIndex;
        }

        return resolveStagePlayerQueueItemIndex(queue, request.queueItemId || request.fromQueueItemId);
    }, []);

    const loadStageQueueSongs = useCallback(async (request: StagePlayerQueueRequest) => {
        const singleSongId = typeof request.songId === 'number' && Number.isInteger(request.songId) && request.songId > 0
            ? request.songId
            : null;
        const songIds = Array.isArray(request.songIds) && request.songIds.length > 0
            ? request.songIds
            : singleSongId !== null
                ? [singleSongId]
                : [];

        if (songIds.length === 0) {
            throw new Error('Queue append requires songId or songIds.');
        }

        const songs: SongResult[] = [];
        for (const songId of songIds) {
            const song = await omni.getSongDetail('netease', songId);
            if (song && !isSongUnavailable(song)) {
                songs.push(song);
            }
        }

        if (songs.length === 0) {
            throw new Error('No queueable songs were found.');
        }

        return songs;
    }, []);

    const handleStagePlayerQueueRequest = useCallback(async (request: StagePlayerQueueRequest) => {
        const complete = async (ok: boolean, error?: unknown, result?: any, snapshot?: StagePlayerSnapshot) => {
            await window.electron?.completeStagePlayerQueueRequest?.({
                requestId: request.requestId,
                ok,
                error: ok ? null : error instanceof Error ? error.message : String(error),
                result,
                snapshot,
            });
        };

        try {
            if (activePlaybackContext !== 'main' || isNowPlayingStageActive) {
                throw new Error('Queue editing is not supported in the current playback context.');
            }

            const baseQueue = playQueue.length > 0 ? [...playQueue] : (currentSong ? [currentSong] : []);
            let nextQueue = baseQueue;

            let actionData: any = undefined;
            let diffDraft: StagePlayerQueueDiffDraft | undefined;

            if (request.action === 'append' || request.action === 'insert-next') {
                const songs = await loadStageQueueSongs(request);
                const { nextQueue: newQueue, affectedSongs, changed } = applyQueueAddBehavior({
                    queue: baseQueue,
                    songs,
                    currentSong,
                    behavior: request.action === 'append' ? 'append' : 'next',
                });
                nextQueue = newQueue;
                actionData = {
                    changed,
                    affectedCount: affectedSongs.length,
                    deduplicated: nextQueue.length - baseQueue.length < songs.length,
                };
                const nextSnapshot = buildStageQueueOperationSnapshot(currentSong, nextQueue);
                diffDraft = buildStageQueueAddDiffDraft(request.action, baseQueue, nextQueue, affectedSongs, nextSnapshot);
            } else if (request.action === 'remove') {
                const removeIndex = resolveStageQueueIndex(baseQueue, request);
                if (removeIndex < 0) {
                    throw new Error('Queue item was not found.');
                }
                if (
                    currentSong
                    && baseQueue[removeIndex]
                    && getPlaybackSongKey(baseQueue[removeIndex]) === getPlaybackSongKey(currentSong)
                ) {
                    throw new Error('Removing the current track is not supported.');
                }
                nextQueue = baseQueue.filter((_, index) => index !== removeIndex);
                diffDraft = { ops: [{ op: 'remove', index: removeIndex }] };
            } else if (request.action === 'move') {
                const fromIndex = resolveStageQueueIndex(baseQueue, request);
                const toIndex = typeof request.toIndex === 'number' && Number.isInteger(request.toIndex)
                    ? request.toIndex
                    : -1;
                if (fromIndex < 0 || toIndex < 0 || toIndex >= baseQueue.length) {
                    throw new Error('Queue move requires valid from and to indexes.');
                }
                if (!baseQueue[fromIndex]) {
                    throw new Error('Queue item was not found.');
                }
                nextQueue = moveQueueItem(baseQueue, fromIndex, toIndex);
                diffDraft = fromIndex === toIndex ? { ops: [] } : { ops: [{ op: 'move', from: fromIndex, to: toIndex }] };
            } else if (request.action === 'select') {
                const selectIndex = resolveStageQueueIndex(baseQueue, request);
                if (selectIndex < 0) {
                    throw new Error('Queue select requires a valid queueItemId or index.');
                }
                const selectedSong = baseQueue[selectIndex];
                if (!selectedSong) {
                    throw new Error('Queue item was not found.');
                }
                await playSong(selectedSong, baseQueue, isFmMode, { shouldNavigateToPlayer: true });
                await complete(
                    true,
                    null,
                    { diff: { ops: [{ op: 'select', index: selectIndex }] } },
                    buildStageQueueOperationSnapshot(selectedSong, baseQueue),
                );
                return;
            } else if (request.action === 'clear') {
                nextQueue = currentSong ? [currentSong] : [];
                diffDraft = currentSong ? buildReloadQueueDiffDraft() : { ops: [{ op: 'clear' }] };
            } else {
                throw new Error(`Unsupported queue action: ${request.action}`);
            }

            setPlayQueue(nextQueue);
            void persistLastPlaybackCache(currentSong, nextQueue);
            // 舞台的就地编辑（move / remove）与应用里的就地编辑（createQueueMutations.updateQueueOrder）一样：
            // 正在播放那首前后的预取窗口变了就重新预取。
            if (request.action === 'move' || request.action === 'remove') {
                refreshPrefetchAfterQueueEdit(currentSong, baseQueue, nextQueue, audioQuality, userId);
            }
            await complete(
                true,
                null,
                {
                    ...actionData,
                    ...(diffDraft ? { diff: diffDraft } : {}),
                },
                buildStageQueueOperationSnapshot(currentSong, nextQueue),
            );
        } catch (error) {
            console.warn('[Stage] Failed to handle player queue request', error);
            await complete(false, error);
        }
    }, [activePlaybackContext, audioQuality, buildStageQueueOperationSnapshot, currentSong, isFmMode, isNowPlayingStageActive, loadStageQueueSongs, persistLastPlaybackCache, playQueue, playSong, resolveStageQueueIndex, setPlayQueue, setStatusMsg, t, userId]);

    useEffect(() => {
        if (!window.electron?.onStagePlayerQueueRequest) {
            return;
        }

        return window.electron.onStagePlayerQueueRequest((request) => {
            void handleStagePlayerQueueRequest(request);
        });
    }, [handleStagePlayerQueueRequest]);

    usePersonalFmLookahead(isNowPlayingStageActive);

    const reshuffleRoundQueue = useCallback((nextQueue: SongResult[], activeSong: SongResult) => {
        setPlayQueue(nextQueue);
        void persistLastPlaybackCache(activeSong, nextQueue);
        if (nextQueue.length > 1) {
            invalidateAndRefetch(activeSong, nextQueue, audioQuality, userId);
        }
    }, [audioQuality, persistLastPlaybackCache, setPlayQueue, userId]);

    useShuffleRoundTracking({
        currentSong,
        playQueue,
        isFmMode,
        isStageActive: isNowPlayingStageActive,
        reshuffle: reshuffleRoundQueue,
    });

    const shuffleQueue = useCallback(() => {
        if (isNowPlayingStageActive) return;
        if (!playQueue || playQueue.length <= 1) return;

        let nextQueue: SongResult[];
        if (useAudioSettingsStore.getState().shuffleRoundNoRepeat) {
            nextQueue = shuffleQueueInRounds(playQueue, currentSong);
        } else {
            const currentSongKey = currentSong ? getPlaybackSongKey(currentSong) : null;
            let songsToShuffle: SongResult[] = [];
            let firstSong: SongResult | null = null;

            if (currentSongKey) {
                firstSong = playQueue.find(song => getPlaybackSongKey(song) === currentSongKey) || null;
                songsToShuffle = playQueue.filter(song => getPlaybackSongKey(song) !== currentSongKey);
            } else {
                songsToShuffle = [...playQueue];
            }

            for (let index = songsToShuffle.length - 1; index > 0; index -= 1) {
                const randomIndex = Math.floor(Math.random() * (index + 1));
                [songsToShuffle[index], songsToShuffle[randomIndex]] = [songsToShuffle[randomIndex], songsToShuffle[index]];
            }

            nextQueue = firstSong ? [firstSong, ...songsToShuffle] : songsToShuffle;
        }

        setPlayQueue(nextQueue);
        setStatusMsg({ type: 'success', text: t('status.queueShuffled') || 'Queue Shuffled' });

        if (currentSong && nextQueue.length > 1) {
            invalidateAndRefetch(currentSong, nextQueue, audioQuality, userId);
        }
    }, [audioQuality, currentSong, isNowPlayingStageActive, playQueue, setPlayQueue, setStatusMsg, t, userId]);

    const clearQueue = useCallback(() => {
        if (isNowPlayingStageActive) return;
        if (!playQueue || playQueue.length === 0) return;

        setPlayQueue([]);
        if (isAndroidNativeRuntime()) void getFoliaNative<{ rearQueueCleared(x: { songKey: string }): Promise<void> }>()
            .rearQueueCleared({songKey:currentSong ? getPlaybackSongKey(currentSong) : ''}).catch(() => {});
        void persistLastPlaybackCache(currentSong, []);
        setStatusMsg({ type: 'success', text: t('status.queueCleared') || 'Queue cleared', nonce: Date.now(), durationMs: 1200 });
    }, [currentSong, isNowPlayingStageActive, persistLastPlaybackCache, playQueue, setPlayQueue, setStatusMsg, t]);

    // Wrapped so the callbacks this hook hands back keep one identity for the app's lifetime. They
    // are all invoked from events or effects, and their churn was what kept every build*Model memo
    // in App.tsx from ever holding - see useStableCallbacks.ts.
    return useStableActionSurface({
        pendingUnavailableReplacement,
        setPendingUnavailableReplacement,
        clearPendingUnavailableSkip,
        addOnlineSongToQueue,
        addOnlineSongsToQueue,
        playSong,
        playOnlineQueueFromStart,
        handleQueueAddAndPlay,
        handleSearchOverlaySubmit,
        handleSearchLoadMore,
        handleSearchResultPlay,
        handleSearchResultAddToQueue,
        handleUnavailableReplacementConfirm,
        handleNextTrack,
        handlePrevTrack,
        skipAfterPlaybackFailure,
        cancelAutomaticContinuation,
        handleStageExternalPlayRequest,
        shuffleQueue,
        clearQueue,
    });
}
