import { useCallback, useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import type { MotionValue } from 'framer-motion';
import { findLatestActiveLineIndex } from '../utils/appPlaybackHelpers';
import { PlayerState } from '../types';
import type { AudioBands, LyricData } from '../types';
import { setCurrentLineIndex, setPlayerState } from '../stores/usePlaybackStore';
import { selectDisplayLyrics, usePlaybackStore } from '../stores/usePlaybackStore';
import { audioBands, audioPower, currentTime, lyricCurrentTime } from '../stores/motionSignals';
import type { RearPlaybackClockReader } from '../types/rearLyricsClock';
import { usePlayerFrameDemand } from './usePlayerFrameDemand';
import { useLyricPreviewClockDemand } from './useLyricPreviewClockDemand';
import { useRearRuntimeStore } from '../stores/useRearRuntimeStore';
import { isMainStageActive } from '../utils/stageActivity';
import { isAndroidNativeRuntime } from '../utils/platform';
import { playbackWorkPolicy, startPlaybackWorkScheduler } from '../utils/playbackWorkScheduler';
import { isNativeAudioElement, nativeAudioSpectrum } from '../services/nativeAudioElement';
import { getExternalPosition, isExternalPaused, isExternalPlaybackSounding } from '../services/onlineMusic/externalPlayback';

// src/hooks/usePlaybackVisualizerBridge.ts

type UsePlaybackVisualizerBridgeParams = {

    audioRef: MutableRefObject<HTMLAudioElement | null>;
    analyserRef: MutableRefObject<AnalyserNode | null>;
    animationFrameRef: MutableRefObject<number>;
    effectiveLoopMode: 'off' | 'all' | 'one';
    isNowPlayingStageActive: boolean;
    isPlayerCapStageActive: boolean;
    stageActiveEntryKind: string | null;
    stageLyricsSession: unknown;
    stageLyricsClockRef: MutableRefObject<{
        startTimeSec: number;
        endTimeSec: number;
        baseTimeSec: number;
        startedAtMs: number | null;
    }>;
    getSyntheticStageLyricsTime: () => number;
    syncStageLyricsClock: (timeSec: number, endTimeSec: number, nextPlayerState: PlayerState, startTimeSec?: number) => void;
    getNowPlayingDisplayTime: () => number;
    getPlayerCapDisplayTime: () => number;
    syncNowPlayingClock: (progressSec: number, durationSec: number, paused: boolean) => void;
    lyricTimelineOffsetMs: number;
    /** True while an automix handover is in progress and a deck other than the active one sounds. */
    isTransitionAudible: () => boolean;
    /**
     * The deck the on-screen track is playing on while a transition holds the picture, else null.
     *
     * The clock below has to follow whatever is on screen. From the moment a blend arms, the
     * active deck is seconds into the NEXT track while the title, cover and lyrics still belong to
     * the one finishing - so reading the active deck here puts the progress bar and the lyric
     * read-head near zero under a song that is three minutes in.
     */
    getDisplayElement?: () => HTMLAudioElement | null;
};

// Runs the requestAnimationFrame loop for audio-reactive visuals and lyric timing.
const EMPTY_FREQUENCY_DATA = new Uint8Array(0);

export function usePlaybackVisualizerBridge({
    audioRef,
    analyserRef,
    animationFrameRef,
    effectiveLoopMode,
    isNowPlayingStageActive,
    isPlayerCapStageActive,
    stageActiveEntryKind,
    stageLyricsSession,
    stageLyricsClockRef,
    getSyntheticStageLyricsTime,
    syncStageLyricsClock,
    getNowPlayingDisplayTime,
    getPlayerCapDisplayTime,
    syncNowPlayingClock,
    lyricTimelineOffsetMs,
    isTransitionAudible,
    getDisplayElement,
}: UsePlaybackVisualizerBridgeParams) {
    // Read here rather than passed in: store fields and the module-level motion signals.
    const activePlaybackContext = usePlaybackStore(state => state.activePlaybackContext);
    const playerState = usePlaybackStore(state => state.playerState);
    const duration = usePlaybackStore(state => state.duration);
    // The lyrics on screen, matching the deck getDisplayElement points at.
    const lyrics = usePlaybackStore(selectDisplayLyrics);
    const frameDemand = usePlayerFrameDemand();
    const lyricPreviewDemand = useLyricPreviewClockDemand();
    const rearAwake = useRearRuntimeStore(state => state.enabled && !state.sleeping);

    const currentLineIndexRef = useRef(-1);
    const frequencyDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

    const updateLoop = useCallback((sampleAudio: boolean) => {
        // Normally the active deck; the outgoing one for as long as a blend holds the picture on
        // the track it is finishing, so that clock and picture never describe different songs.
        const audioElement = getDisplayElement?.() ?? audioRef.current;
        const isActuallyPlaying = Boolean(audioElement && !audioElement.paused && !audioElement.ended);
        // Mid-handover a deck can be loading while the other one is still sounding. The analyser
        // is downstream of both, so it has real signal: dropping to the idle breath here would put
        // a visible stutter at exactly the moment meant to be seamless.
        const hasAudibleSignal = isActuallyPlaying || isTransitionAudible();

        const nativeBins=nativeAudioSpectrum(audioElement);
        if (sampleAudio && hasAudibleSignal && (analyserRef.current||nativeBins)) {
            const bufferLength = nativeBins?.length??analyserRef.current!.frequencyBinCount;
            let dataArray = frequencyDataRef.current;
            if (!dataArray || dataArray.length !== bufferLength) {
                dataArray = new Uint8Array(bufferLength);
                frequencyDataRef.current = dataArray;
            }
            if(nativeBins)dataArray.set(nativeBins);else analyserRef.current!.getByteFrequencyData(dataArray);
            audioBands.spectrum?.set(dataArray);

            const getEnergy = (minHz: number, maxHz: number): number => {
                const start = Math.floor(minHz / 21.5);
                const end = Math.floor(maxHz / 21.5);
                let sum = 0;
                for (let index = start; index <= end; index += 1) {
                    sum += dataArray[index];
                }
                const count = end - start + 1;
                return count > 0 ? sum / count : 0;
            };

            const bass = getEnergy(20, 150);
            const lowMid = getEnergy(150, 400);
            const mid = getEnergy(400, 1200);
            const vocal = getEnergy(1000, 3500);
            const treble = getEnergy(3500, 12000);

            const process = (value: number, boost = 2) => {
                const normalized = value / 255;
                return Math.pow(normalized, boost) * 255;
            };

            audioPower.set(process((bass + lowMid) / 2, 3));
            audioBands.bass.set(process(bass, 1.8));
            audioBands.lowMid.set(process(lowMid, 2));
            audioBands.mid.set(process(mid, 2));
            audioBands.vocal.set(process(vocal, 1.5));
            audioBands.treble.set(process(treble, 2));
        } else if (sampleAudio) {
            const time = Date.now() / 2000;
            const breath = (Math.sin(time) + 1) * 20;
            audioPower.set(breath);
            audioBands.bass.set(breath);
            audioBands.lowMid.set(breath);
            audioBands.mid.set(breath);
            audioBands.vocal.set(breath);
            audioBands.treble.set(breath);
            audioBands.spectrum?.set(EMPTY_FREQUENCY_DATA);
        }

        const hasLoadedAudioSource = Boolean(
            audioElement
            && !audioElement.ended
            && (
                isActuallyPlaying
                || audioElement.readyState > 0
                || audioElement.currentTime > 0
                || Boolean(typeof audioElement.getAttribute === 'function' ? audioElement.getAttribute('src') : (audioElement as { src?: string }).src)
                || isNativeAudioElement(audioElement)
            )
        );
        const isManualFallbackStage = isNowPlayingStageActive
            || isPlayerCapStageActive
            || Boolean(activePlaybackContext === 'stage' && stageActiveEntryKind === 'lyrics' && stageLyricsSession && lyrics);

        if (isExternalPlaybackSounding()) {
            const nextTime = getExternalPosition();
            currentTime.set(nextTime);
            const effectiveLyricTime = nextTime - lyricTimelineOffsetMs / 1000;
            lyricCurrentTime.set(effectiveLyricTime);
            if (lyrics) {
                const foundIndex = findLatestActiveLineIndex(lyrics.lines, effectiveLyricTime);
                if (foundIndex !== currentLineIndexRef.current) {
                    currentLineIndexRef.current = foundIndex;
                    setCurrentLineIndex(foundIndex);
                }
            } else if (currentLineIndexRef.current !== -1) {
                currentLineIndexRef.current = -1;
                setCurrentLineIndex(-1);
            }
        } else if (audioElement && hasLoadedAudioSource && (isActuallyPlaying || !isManualFallbackStage)) {
            const time = audioElement.currentTime;
            currentTime.set(time);

            const effectiveLyricTime = time - lyricTimelineOffsetMs / 1000;
            lyricCurrentTime.set(effectiveLyricTime);

            if (lyrics) {
                const foundIndex = findLatestActiveLineIndex(lyrics.lines, effectiveLyricTime);
                if (foundIndex !== currentLineIndexRef.current) {
                    currentLineIndexRef.current = foundIndex;
                    setCurrentLineIndex(foundIndex);
                }
            } else if (currentLineIndexRef.current !== -1) {
                currentLineIndexRef.current = -1;
                setCurrentLineIndex(-1);
            }
        } else if (isNowPlayingStageActive) {
            const nextTime = getNowPlayingDisplayTime();
            const hasReachedEnd = playerState === PlayerState.PLAYING && duration > 0 && nextTime >= duration;

            currentTime.set(nextTime);

            const effectiveLyricTime = nextTime - lyricTimelineOffsetMs / 1000;
            lyricCurrentTime.set(effectiveLyricTime);

            if (lyrics) {
                const foundIndex = findLatestActiveLineIndex(lyrics.lines, effectiveLyricTime);
                if (foundIndex !== currentLineIndexRef.current) {
                    currentLineIndexRef.current = foundIndex;
                    setCurrentLineIndex(foundIndex);
                }
            } else if (currentLineIndexRef.current !== -1) {
                currentLineIndexRef.current = -1;
                setCurrentLineIndex(-1);
            }

            if (hasReachedEnd) {
                if (effectiveLoopMode === 'one' || effectiveLoopMode === 'all') {
                    syncNowPlayingClock(0, duration, false);
                    currentTime.set(0);
                    if (lyrics) {
                        const restartedLineIndex = findLatestActiveLineIndex(lyrics.lines, 0);
                        if (restartedLineIndex !== currentLineIndexRef.current) {
                            currentLineIndexRef.current = restartedLineIndex;
                            setCurrentLineIndex(restartedLineIndex);
                        }
                    }
                } else {
                    syncNowPlayingClock(duration, duration, true);
                    setPlayerState(PlayerState.PAUSED);
                }
            }
        } else if (isPlayerCapStageActive) {
            // PlayerCap: clock extrapolated from progress×duration; a passive source, looping/ending is driven by the external player, so no end/loop handling here.
            const nextTime = getPlayerCapDisplayTime();
            currentTime.set(nextTime);

            const effectiveLyricTime = nextTime - lyricTimelineOffsetMs / 1000;
            lyricCurrentTime.set(effectiveLyricTime);

            if (lyrics) {
                const foundIndex = findLatestActiveLineIndex(lyrics.lines, effectiveLyricTime);
                if (foundIndex !== currentLineIndexRef.current) {
                    currentLineIndexRef.current = foundIndex;
                    setCurrentLineIndex(foundIndex);
                }
            } else if (currentLineIndexRef.current !== -1) {
                currentLineIndexRef.current = -1;
                setCurrentLineIndex(-1);
            }
        } else if (activePlaybackContext === 'stage' && stageActiveEntryKind === 'lyrics' && stageLyricsSession && lyrics) {
            const nextTime = getSyntheticStageLyricsTime();
            const clock = stageLyricsClockRef.current;
            const hasReachedEnd = playerState === PlayerState.PLAYING && nextTime >= clock.endTimeSec;

            currentTime.set(nextTime);
            /*
             * 这条分支是「只有歌词、没有音频」的舞台会话，它自己步行时间轴。以前只写了
             * `currentTime`，没写 `lyricCurrentTime` —— 于是这条路径上两个本应相同的时钟就分叉了：
             * 舞台的歌词索引（这一行自己算）在走，而所有读 `lyricCurrentTime` 的地方
             * （极简歌词页、封面上的实时歌词）停在上一次的值上不动。
             *
             * 这个会话的时间轴本身就是歌词坐标（`nextTime` 直接拿去和 `lyrics.lines` 比），
             * 所以这里不需要再减偏移 —— 与下面索引用的同一个值。
             */
            lyricCurrentTime.set(nextTime);

            const foundIndex = findLatestActiveLineIndex(lyrics.lines, nextTime);
            if (foundIndex !== currentLineIndexRef.current) {
                currentLineIndexRef.current = foundIndex;
                setCurrentLineIndex(foundIndex);
            }

            if (hasReachedEnd) {
                if (effectiveLoopMode === 'one' || effectiveLoopMode === 'all') {
                    syncStageLyricsClock(clock.startTimeSec, clock.endTimeSec, PlayerState.PLAYING, clock.startTimeSec);
                    currentTime.set(clock.startTimeSec);
                    lyricCurrentTime.set(clock.startTimeSec);
                    const restartedLineIndex = findLatestActiveLineIndex(lyrics.lines, clock.startTimeSec);
                    if (restartedLineIndex !== currentLineIndexRef.current) {
                        currentLineIndexRef.current = restartedLineIndex;
                        setCurrentLineIndex(restartedLineIndex);
                    }
                } else {
                    syncStageLyricsClock(clock.endTimeSec, clock.endTimeSec, PlayerState.PAUSED, clock.startTimeSec);
                    setPlayerState(PlayerState.PAUSED);
                }
            }
        }

    }, [
        activePlaybackContext,
        analyserRef,
        animationFrameRef,
        audioBands,
        audioPower,
        audioRef,
        currentTime,
        duration,
        effectiveLoopMode,
        getNowPlayingDisplayTime,
        getPlayerCapDisplayTime,
        getSyntheticStageLyricsTime,
        isNowPlayingStageActive,
        isPlayerCapStageActive,
        lyrics,
        playerState,
        setCurrentLineIndex,
        setPlayerState,
        stageActiveEntryKind,
        stageLyricsClockRef,
        stageLyricsSession,
        syncNowPlayingClock,
        syncStageLyricsClock,
        lyricTimelineOffsetMs,
        lyricCurrentTime,
        isTransitionAudible,
        getDisplayElement,
    ]);

    useEffect(() => {
        return startPlaybackWorkScheduler(updateLoop, () => playbackWorkPolicy(
            isAndroidNativeRuntime(), isMainStageActive(), frameDemand, rearAwake && playerState === PlayerState.PLAYING, playerState === PlayerState.PLAYING, lyricPreviewDemand,
        ), animationFrameRef);
    }, [animationFrameRef, updateLoop, frameDemand, rearAwake, playerState, lyricPreviewDemand]);

    // The rear publisher must sample independently of this WebView's RAF lifecycle.
    return useCallback<RearPlaybackClockReader>(() => {
        if (isExternalPlaybackSounding()) {
            return { currentTime: getExternalPosition(), playbackRate: 1, advancing: !isExternalPaused() };
        }
        const audio = getDisplayElement?.() ?? audioRef.current;
        const playing = Boolean(audio && !audio.paused && !audio.ended);
        const synthetic = activePlaybackContext === 'stage' && stageActiveEntryKind === 'lyrics'
            && Boolean(stageLyricsSession && lyrics);
        if (audio && (playing || (!isNowPlayingStageActive && !isPlayerCapStageActive && !synthetic))) {
            return { currentTime: audio.currentTime, playbackRate: audio.playbackRate,
                advancing: playing && audio.readyState >= 3 && !audio.seeking, media: audio };
        }
        const read = isNowPlayingStageActive ? getNowPlayingDisplayTime
            : isPlayerCapStageActive ? getPlayerCapDisplayTime : synthetic ? getSyntheticStageLyricsTime : null;
        return read ? { currentTime: read(), playbackRate: 1, advancing: playerState === PlayerState.PLAYING } : null;
    }, [activePlaybackContext, audioRef, getDisplayElement, getNowPlayingDisplayTime, getPlayerCapDisplayTime,
        getSyntheticStageLyricsTime, isNowPlayingStageActive, isPlayerCapStageActive, lyrics,
        playerState, stageActiveEntryKind, stageLyricsSession]);
}
