import { useEffect } from 'react';
import { currentTime } from '../stores/motionSignals';
import { PlayerState } from '../types';
import { usePlaybackStore, selectDisplayPlayerState, selectDisplaySong } from '../stores/usePlaybackStore';
import { usePlaybackEngineTestStore, type ActualPlaybackEngine } from '../stores/usePlaybackEngineTestStore';
import { getPlaybackSongKey } from './appPlaybackGuards';
import { MAX_PROGRESS_STEP_SECONDS, MIN_LISTEN_SECONDS } from './playbackListenTracker';
import { isAndroidNativeRuntime } from './platform';

// src/utils/anonymousListeningTelemetry.ts
// 兼容播放通道（Web / HTMLAudioElement / Compat AutoMix）匿名收听时长与有效播放次数采集器。
// 严格遵循：
// 1. 当实际音频内核为 Media3 原生（actual === 'media3'）时完全静默，绝不与 NativeListeningTracker 重复统计；
// 2. 不依赖本地「听歌足迹」开关（useDiscoverySettingsStore.record），仅受设置页「匿名使用统计」控制；
// 3. 绝不向原生统计管理器或服务端发送任何歌曲名、歌手、专辑或曲目 ID。

const RESTART_POSITION_SECONDS = 2;
const WALL_CLOCK_TOLERANCE = 1.15;
const WALL_CLOCK_GRACE_SECONDS = 0.05;
const FLUSH_STEP_SECONDS = 10;

export type CompatTelemetryDelta = {
    deltaSeconds: number;
    deltaValidPlays: number;
};

type CompatSession = {
    songKey: string;
    totalDurationSeconds: number;
    listenedSeconds: number;
    flushedSeconds: number;
    validPlayCounted: boolean;
    validPlayEmitted: boolean;
    lastMediaTime: number;
    lastSampleWallMs: number;
};

function isShortSessionEffective(totalDurationSeconds: number, listenedSeconds: number): boolean {
    if (listenedSeconds >= MIN_LISTEN_SECONDS) return true;
    return totalDurationSeconds > 0 && totalDurationSeconds < MIN_LISTEN_SECONDS && listenedSeconds >= totalDurationSeconds * 0.8;
}

export class CompatListeningAccumulator {
    private session: CompatSession | null = null;
    private enabled = true;

    setEnabled(next: boolean): void {
        this.enabled = next;
        if (!next) {
            this.reset();
        }
    }

    isEnabled(): boolean {
        return this.enabled;
    }

    reset(): void {
        this.session = null;
    }

    startTrack(songKey: string, totalDurationSeconds: number): CompatTelemetryDelta | null {
        const flushed = this.settle();
        if (!this.enabled || !songKey) {
            this.session = null;
            return flushed;
        }
        this.session = {
            songKey,
            totalDurationSeconds: Number.isFinite(totalDurationSeconds) && totalDurationSeconds > 0 ? totalDurationSeconds : 0,
            listenedSeconds: 0,
            flushedSeconds: 0,
            validPlayCounted: false,
            validPlayEmitted: false,
            lastMediaTime: Number.NaN,
            lastSampleWallMs: Number.NaN,
        };
        return flushed;
    }

    /** 暂停、缓冲或内核离开 compat（'web'）时仅重锚点，不计任何时长。 */
    onPauseOrNonCompat(): CompatTelemetryDelta | null {
        if (!this.session) return null;
        this.session.lastMediaTime = Number.NaN;
        this.session.lastSampleWallMs = Number.NaN;
        return this.takeIncrementalDelta(false);
    }

    handleProgress(
        mediaTimeSeconds: number,
        nowMs: number,
        engine: ActualPlaybackEngine,
        playing: boolean,
    ): CompatTelemetryDelta | null {
        if (!this.enabled || engine !== 'web' || !playing) {
            if (this.session) {
                this.session.lastMediaTime = Number.NaN;
                this.session.lastSampleWallMs = Number.NaN;
            }
            return null;
        }
        const session = this.session;
        if (!session || !Number.isFinite(mediaTimeSeconds) || mediaTimeSeconds < 0) {
            return null;
        }

        const prevMedia = session.lastMediaTime;
        const prevWall = session.lastSampleWallMs;
        session.lastMediaTime = mediaTimeSeconds;
        session.lastSampleWallMs = nowMs;

        if (!Number.isFinite(prevMedia) || !Number.isFinite(prevWall)) {
            return null;
        }

        const mediaDelta = mediaTimeSeconds - prevMedia;
        if (mediaDelta > 0 && mediaDelta <= MAX_PROGRESS_STEP_SECONDS) {
            const wallDeltaSec = Math.max(0, (nowMs - prevWall) / 1000);
            const wallCeiling = wallDeltaSec * WALL_CLOCK_TOLERANCE + WALL_CLOCK_GRACE_SECONDS;
            const acceptedDelta = Math.min(mediaDelta, wallCeiling);
            if (acceptedDelta > 0) {
                session.listenedSeconds += acceptedDelta;
                if (session.totalDurationSeconds > 0 && session.listenedSeconds > session.totalDurationSeconds * 4) {
                    session.listenedSeconds = session.totalDurationSeconds * 4;
                }
                if (!session.validPlayCounted && session.listenedSeconds >= MIN_LISTEN_SECONDS) {
                    session.validPlayCounted = true;
                }
            }
            return this.takeIncrementalDelta(false);
        }

        // 单曲循环或用户重头再听：上一轮达到 >= 30s 有效门槛时结算上一轮并开启全新一轮会话（下一轮满 30s 才记新 1 次）。
        if (
            mediaDelta < 0
            && mediaTimeSeconds <= RESTART_POSITION_SECONDS
            && session.listenedSeconds >= MIN_LISTEN_SECONDS
        ) {
            const settled = this.settle();
            this.session = {
                songKey: session.songKey,
                totalDurationSeconds: session.totalDurationSeconds,
                listenedSeconds: 0,
                flushedSeconds: 0,
                validPlayCounted: false,
                validPlayEmitted: false,
                lastMediaTime: mediaTimeSeconds,
                lastSampleWallMs: nowMs,
            };
            return settled;
        }

        return null;
    }

    settle(): CompatTelemetryDelta | null {
        const delta = this.takeIncrementalDelta(true);
        this.session = null;
        return delta;
    }

    private takeIncrementalDelta(forceFlushRemainder: boolean): CompatTelemetryDelta | null {
        const session = this.session;
        if (!this.enabled || !session) return null;
        if (!isShortSessionEffective(session.totalDurationSeconds, session.listenedSeconds)) {
            return null;
        }
        const wholeSeconds = session.totalDurationSeconds > 0
            ? Math.floor(Math.min(session.listenedSeconds, session.totalDurationSeconds + 2))
            : Math.floor(session.listenedSeconds);
        const pendingSeconds = Math.max(0, wholeSeconds - session.flushedSeconds);
        const pendingPlays = session.validPlayCounted && !session.validPlayEmitted ? 1 : 0;

        if (!forceFlushRemainder && pendingSeconds < FLUSH_STEP_SECONDS && pendingPlays === 0) {
            return null;
        }
        if (pendingSeconds <= 0 && pendingPlays <= 0) {
            return null;
        }

        session.flushedSeconds += pendingSeconds;
        if (pendingPlays > 0) session.validPlayEmitted = true;
        return { deltaSeconds: pendingSeconds, deltaValidPlays: pendingPlays };
    }
}

type FoliaTelemetryPlugin = {
    getTelemetryStatus?: () => Promise<{ enabled?: boolean }>;
    reportCompatListening?: (options: {
        deltaSeconds: number;
        deltaValidPlays: number;
        flushNow?: boolean;
    }) => Promise<{ accepted?: boolean }>;
};

function getFoliaTelemetryPlugin(): FoliaTelemetryPlugin | null {
    return ((window as unknown as { Capacitor?: { Plugins?: { FoliaNative?: FoliaTelemetryPlugin } } })
        .Capacitor?.Plugins?.FoliaNative) ?? null;
}

export function useAnonymousListeningTelemetry(): void {
    useEffect(() => {
        if (!isAndroidNativeRuntime()) return;
        const plugin = getFoliaTelemetryPlugin();
        if (!plugin?.reportCompatListening) return;

        const accumulator = new CompatListeningAccumulator();
        let activeSongKey = '';
        let playing = false;
        let engine: ActualPlaybackEngine = usePlaybackEngineTestStore.getState().actual;
        let lastClockSampleMs = 0;

        const pushDelta = (delta: CompatTelemetryDelta | null, flushNow: boolean) => {
            if (!delta || (delta.deltaSeconds <= 0 && delta.deltaValidPlays <= 0)) return;
            if (!accumulator.isEnabled()) return;
            void plugin.reportCompatListening?.({
                deltaSeconds: delta.deltaSeconds,
                deltaValidPlays: delta.deltaValidPlays,
                flushNow,
            })?.catch(() => {});
        };

        const syncTelemetryFlag = () => {
            void plugin.getTelemetryStatus?.().then(res => {
                if (typeof res?.enabled === 'boolean') {
                    accumulator.setEnabled(res.enabled);
                }
            }).catch(() => {});
        };
        syncTelemetryFlag();

        const syncState = () => {
            const pState = usePlaybackStore.getState();
            const song = selectDisplaySong(pState);
            const nextKey = song ? getPlaybackSongKey(song) : '';
            const nextPlaying = selectDisplayPlayerState(pState) === PlayerState.PLAYING;
            const nextEngine = usePlaybackEngineTestStore.getState().actual;

            if (nextKey !== activeSongKey) {
                const settled = accumulator.startTrack(nextKey, song ? (song.durationMs || 0) / 1000 : 0);
                pushDelta(settled, true);
                activeSongKey = nextKey;
            }
            if ((playing && !nextPlaying) || (engine === 'web' && nextEngine !== 'web')) {
                const flushed = accumulator.onPauseOrNonCompat();
                pushDelta(flushed, true);
            }
            playing = nextPlaying;
            engine = nextEngine;
        };

        syncState();
        const unsubPlayback = usePlaybackStore.subscribe(syncState);
        const unsubEngine = usePlaybackEngineTestStore.subscribe(syncState);

        const onStatusChanged = (ev: Event) => {
            const detail = (ev as CustomEvent<{ enabled?: boolean }>).detail;
            if (typeof detail?.enabled === 'boolean') {
                accumulator.setEnabled(detail.enabled);
            } else {
                syncTelemetryFlag();
            }
        };
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') {
                pushDelta(accumulator.onPauseOrNonCompat(), true);
            } else {
                syncTelemetryFlag();
            }
        };
        window.addEventListener('tingyu-telemetry-status-changed', onStatusChanged);
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('pagehide', onVisibility);

        const unsubClock = currentTime.on('change', value => {
            if (!playing || engine !== 'web' || !activeSongKey) return;
            const perfNow = performance.now();
            if (perfNow - lastClockSampleMs < 200) return;
            lastClockSampleMs = perfNow;
            const delta = accumulator.handleProgress(value, Date.now(), engine, playing);
            pushDelta(delta, false);
        });

        return () => {
            unsubPlayback();
            unsubEngine();
            unsubClock();
            window.removeEventListener('tingyu-telemetry-status-changed', onStatusChanged);
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('pagehide', onVisibility);
            pushDelta(accumulator.settle(), true);
        };
    }, []);
}
