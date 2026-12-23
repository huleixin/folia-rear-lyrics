import './utils/intlSegmenter';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom/client';
import './i18n/config';
import './index.css';
import { useMotionValue } from 'framer-motion';
import VisualizerRenderer from './components/visualizer/VisualizerRenderer';
import { PlayerState, type VisualizerFrameRate } from './types';
import type { ObsBrowserSourceAudio, ObsBrowserSourceClock } from './types/obsBrowserSource';
import type { TvStageConfig } from './types/tvStage';
import { installGlobalVisualizerFrameRateLimiter } from './utils/frameRateLimiter';
import { setDevicePerformanceTier, setStageRenderSettings } from './utils/stageQualityRuntime';
import { normalizeStageRenderSettings } from './utils/stageQualitySettings';
import { StageInitialPresentation } from './components/visualizer/StageSceneHandoff';
import { findLatestActiveLineIndex } from './utils/appPlaybackHelpers';
import { NO_LYRIC_LINES } from './utils/lyrics/noLyricLines';
import { requestVisualizerAnimationFrame, cancelVisualizerAnimationFrame } from './utils/visualizerFrameChannel';
import { applyStageProTuning, stageProModulation } from './components/visualizer/stageProVisual';
import { publishStageMusic, type StageMusicBinding } from './components/visualizer/stageMusicSignal';

const softwareFallback = new URLSearchParams(window.location.search).get('quality') === 'software';
if (softwareFallback) {
    // A separate TV document only. Never change the phone's saved quality or refresh rate.
    setDevicePerformanceTier('low');
    setStageRenderSettings(normalizeStageRenderSettings({ preset: 'battery' }));
}
// Internal 15 Hz cast fallback is not a user-facing stage setting; the numeric RAF channel
// supports the rate directly, without widening the persisted phone preference enum.
installGlobalVisualizerFrameRateLimiter(softwareFallback ? 15 as VisualizerFrameRate : 30, true);

/** Native clock is sampled from decoded audio position. Extrapolate just one sample interval,
 * never run indefinitely on a stale foreground WebView time. */
function resolveClock(clock: ObsBrowserSourceClock | null, receivedAt: number) {
    if (!clock) return 0;
    const elapsed = clock.playerState === PlayerState.PLAYING
        ? Math.min(0.20, Math.max(0, performance.now() - receivedAt) / 1000) : 0;
    const value = clock.currentTime + elapsed * (clock.playbackRate || 1);
    return (clock.duration > 0 ? Math.min(clock.duration, value) : value) - (clock.lyricOffsetMs || 0) / 1000;
}
const signal = (path: 'ready' | 'error', token?: number) => { void fetch('/__tingyu_tv/' + path + (token ? '?token=' + token : ''), { cache: 'no-store' }).catch(() => {}); };

function TvStage() {
    const [config, setConfig] = useState<TvStageConfig | null>(null);
    const [playing, setPlaying] = useState(false);
    const [line, setLine] = useState(-1);
    const activeLine = useRef(-1);
    const state = useRef({ clock: null as ObsBrowserSourceClock | null, receivedAt: 0, clockSequence: -1, config: null as TvStageConfig | null });
    const currentTime = useMotionValue(0);
    const audioPower = useMotionValue(0), bass = useMotionValue(0), lowMid = useMotionValue(0), mid = useMotionValue(0),
        vocal = useMotionValue(0), treble = useMotionValue(0), spectrum = useMotionValue(new Uint8Array(0));
    const audioBands = useMemo(() => ({ bass, lowMid, mid, vocal, treble, spectrum }), [bass, lowMid, mid, vocal, treble, spectrum]);
    const updateTime = () => {
        const now = resolveClock(state.current.clock, state.current.receivedAt);
        currentTime.set(now);
        const next = findLatestActiveLineIndex(state.current.config?.lyrics?.lines ?? NO_LYRIC_LINES, now);
        if (next !== activeLine.current) { activeLine.current = next; setLine(next); }
    };
    useEffect(() => {
        let cancelled = false, timer = 0, failures = 0, revision = -1;
        const clockWindow = window as Window & { __tingyuTvClock?: (sequence: number, token: number, positionUs: number, playing: boolean) => void };
        clockWindow.__tingyuTvClock = (sequence, token, positionUs, active) => {
            const current = state.current;
            if (cancelled || token !== current.config?.tvPaintToken || !current.clock || sequence <= current.clockSequence) return;
            current.clockSequence = sequence;
            current.clock = { ...current.clock, currentTime: positionUs / 1_000_000,
                playerState: active ? PlayerState.PLAYING : PlayerState.PAUSED };
            current.receivedAt = performance.now();
            setPlaying(active);
            updateTime();
        };
        const poll = async () => {
            try {
                const result = await fetch('/__tingyu_tv/state?revision=' + revision, { cache: 'no-store' });
                if (!result.ok) throw new Error('transport');
                const packet = await result.json() as { revision: number; config?: TvStageConfig; clock: ObsBrowserSourceClock; clockSequence?: number; audio?: ObsBrowserSourceAudio; pro?: TvStageConfig["tvStagePro"] };
                if (cancelled) return;
                failures = 0;
                if (packet.config) {
                    const next = packet.config;
                    state.current.config = next;
                    setConfig(next);
                    revision = packet.revision;
                    if (next.tvStagePro?.music) publishStageMusic('front', next.tvStagePro);
                }
                if (packet.pro?.music) publishStageMusic("front", packet.pro);
                // A delayed fetch must not restore an older native playback position.
                const sequence = packet.clockSequence ?? state.current.clockSequence + 1;
                if (sequence >= state.current.clockSequence || packet.config) {
                    if (sequence >= state.current.clockSequence || !state.current.clock) {
                        state.current.clock = packet.clock;
                        state.current.clockSequence = sequence;
                        state.current.receivedAt = performance.now();
                    } else if (state.current.clock) {
                        state.current.clock = { ...packet.clock, currentTime: state.current.clock.currentTime,
                            playerState: state.current.clock.playerState };
                    }
                    setPlaying(state.current.clock?.playerState === PlayerState.PLAYING);
                }
                if (packet.audio) {
                    audioPower.set(packet.audio.audioPower || 0);
                    bass.set(packet.audio.bands?.bass || 0); lowMid.set(packet.audio.bands?.lowMid || 0);
                    mid.set(packet.audio.bands?.mid || 0); vocal.set(packet.audio.bands?.vocal || 0);
                    treble.set(packet.audio.bands?.treble || 0); spectrum.set(new Uint8Array(packet.audio.spectrum || []));
                }
                updateTime();
            } catch {
                if (!cancelled && ++failures >= 10) signal('error');
            } finally {
                if (!cancelled) timer = window.setTimeout(poll, 100);
            }
        };
        void poll();
        return () => { cancelled = true; clearTimeout(timer); delete clockWindow.__tingyuTvClock; };
    }, []);
    useEffect(() => {
        if (!playing) return;
        let frame = 0;
        let count = 0, started = 0, previous = 0, maxGap = 0;
        const render = (timestamp: number) => {
            updateTime();
            if (!(started > 0)) started = timestamp;
            if (previous > 0) maxGap = Math.max(maxGap, timestamp - previous);
            previous = timestamp;
            count++;
            const elapsed = timestamp - started;
            if (elapsed >= 2_000) {
                // The same clock/RAF callback this stage already uses, not a second loop.
                void fetch('/__tingyu_tv/frames?count=' + count + '&elapsed=' + Math.round(elapsed)
                    + '&gap=' + Math.round(maxGap), { cache: 'no-store' }).catch(() => {});
                count = 0; started = timestamp; maxGap = 0;
            }
            frame = requestVisualizerAnimationFrame(render);
        };
        frame = requestVisualizerAnimationFrame(render);
        return () => cancelVisualizerAnimationFrame(frame);
    }, [playing]);

    useEffect(() => {
        const font = config?.tvUploadedFont;
        if (!font || !font.url.startsWith('data:') || !/^[\w-]{1,100}$/.test(font.family)) return;
        let closed = false;
        const face = new FontFace(font.family, 'url("' + font.url + '")');
        void face.load().then(loaded => { if (!closed) document.fonts.add(loaded); }).catch(() => {});
        return () => { closed = true; document.fonts.delete(face); };
    }, [config?.tvUploadedFont?.id]);

    const mode = config?.visualizerMode ?? 'still';
    const pro = config?.tvStagePro;
    const paintToken = config?.tvPaintToken ?? 0;
    const tunings = useMemo(() => {
        const result = applyStageProTuning(mode, config?.visualizerTunings, pro?.stage === mode ? pro.params : undefined, true);
        // TV always keeps its own stable horizontal view. Never mutate the source profile.
        if (!result?.machi) return result;
        return { ...result, machi: { ...result.machi, parallaxEnabled: false } };
    }, [mode, config?.visualizerTunings, pro?.params, pro?.stage]);
    const music = useMemo<StageMusicBinding | undefined>(() => pro?.rhythm && pro.stage === mode && pro.musicSupported !== false && mode !== 'still' && !config?.staticMode
        ? { screen: 'front', receipt: pro, limited: true, report: () => {}, mediaPositionMs: () => {
            const clock = state.current.clock;
            return (resolveClock(clock, state.current.receivedAt) * 1000) + (clock?.lyricOffsetMs || 0);
        } } : undefined, [pro, mode, config?.staticMode]);

    if (!config?.hasTrack || !paintToken) return <div aria-hidden="true" style={{width:'100%',height:'100%',background:'#09090b'}}/>;
    return <div style={{width:'100%', height:'100%', overflow:'hidden', position:'relative', backgroundColor:config.theme.backgroundColor}}>
        <StageInitialPresentation identity={'tv:' + paintToken + ':' + mode} mode={mode} sceneId={paintToken} active
            onPresented={() => signal('ready', paintToken)} onFailure={() => signal('error')}>
        <VisualizerRenderer key={paintToken + ':' + mode} sceneOwner="external" mode={mode}
            currentTime={currentTime} currentLineIndex={line} lines={config.lyrics?.lines ?? NO_LYRIC_LINES}
            theme={config.theme} subtitleTheme={config.subtitleTheme} isDaylight={config.isDaylight}
            audioPower={audioPower} audioBands={audioBands}
            songTitle={config.song?.name} songArtist={config.songArtist} songAlbum={config.songAlbum}
            coverUrl={config.coverUrl} seed={config.seed} showText={true}
            staticMode={config.staticMode} paused={!playing} machiInteractive={false} machiPersist={false}
            visualizerTunings={tunings} stageProModulation={stageProModulation(mode, pro?.params, true)} stageMusicBinding={music}
            visualizerOpacity={config.visualizerOpacity} background={config.background}
            lyricsFontScale={config.lyricsFontScale} subtitleFontScale={config.subtitleFontScale}
            subtitleOverlayOpacity={config.subtitleOverlayOpacity} subtitleOverlayBackground={config.subtitleOverlayBackground ?? true}
            subtitleUpcomingLyricsBlur={config.subtitleUpcomingLyricsBlur ?? true} showHarmonySubtitle={config.showHarmonySubtitle ?? true}
            harmonySubtitleBackground={config.harmonySubtitleBackground ?? true} isPlayerChromeHidden
            hideTranslationSubtitle={config.hideTranslationSubtitle} showSubtitleTranslation={config.showSubtitleTranslation ?? true}
            subtitleContentMode={config.subtitleContentMode} subtitleOverlayLayout={config.subtitleOverlayLayout}
            cappellaCustomEmojiImages={config.cappellaCustomEmojiImages} cappellaCustomAvatarImages={config.cappellaCustomAvatarImages}
            monetPortraitImage={config.monetPortraitImage} temperaLayerImageAssets={config.temperaLayerImageAssets}
        />
        </StageInitialPresentation>
    </div>;
}
window.addEventListener('error', () => signal('error'));
window.addEventListener('unhandledrejection', () => signal('error'));
ReactDOM.createRoot(document.getElementById('root')!).render(<TvStage/>);