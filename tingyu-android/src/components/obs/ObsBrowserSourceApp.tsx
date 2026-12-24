import {getStagePowerPolicy,setStagePowerMode} from '../../utils/stagePowerPolicy';
import {buildRearAodTimeline} from '../../utils/rearAodTimeline';
import {subscribeVisualizerLowPowerCadence,setVisualizerLowPowerDemand,invalidateVisualizerLowPower} from '../../utils/visualizerFrameChannel';
import {reportRearAodFrames} from '../../services/rearAodDiagnostics';
import type {RearAodCadenceChange} from '../../utils/rearAodCadence';
import {useRearAod,isRearAod} from '../../services/rearAodRuntime';
import {useRearPreparing} from '../../services/rearPreparation';
import {MotionConfig} from 'framer-motion';
import { requestVisualizerAnimationFrame, cancelVisualizerAnimationFrame } from '../../utils/visualizerFrameChannel';
import { useRearStageActive } from '../../hooks/useStageActivity';
import { isRearStageActive } from '../../utils/stageActivity';
import { configureRearQuality } from '../../utils/stageQualityRuntime';
import { setGlobalVisualizerFrameRate } from '../../utils/frameRateLimiter';
import { rearStageLines } from '../../utils/rearStagePresentation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMotionValue } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import VisualizerRenderer from '../visualizer/VisualizerRenderer';
import {fixedRearReceipt,isFixedRearMode,safeBuiltinMode,type FixedRearReceipt} from '../../services/rearFixedStageProjection';
import { StageInitialHandoff } from '../visualizer/StageSceneHandoff';
import type { StageMusicBinding } from '../visualizer/stageMusicSignal';
import { reportRearStageMusic, reportRearSceneOutcome, reportRearScenePresented } from '../../services/rearLyricsTransport';
import { applyStageProTuning, stageProModulation } from '../visualizer/stageProVisual';
import { NO_LYRIC_LINES } from '../../utils/lyrics/noLyricLines';
import { PlayerState, type VisualizerMode } from '../../types';
import type { ObsBrowserSourceAudio, ObsBrowserSourceClock, ObsBrowserSourceConfig } from '../../types/obsBrowserSource';
import { findLatestActiveLineIndex } from '../../utils/appPlaybackHelpers';
import { buildObsBrowserSourceConfigSignature, resolveObsBrowserSourceClockTime } from '../../utils/obsBrowserSource';
import type { LyricsSurfaceTransport } from '../../types/lyricsSurfaceTransport';
import { getRearSafeInset, getVisualizerSurface } from '../../utils/visualizerSurface';
import { rearMachiInteractionAllowed } from '../rear/rearMachiInteraction';
import type { WorkshopStageProps } from '../visualizer/workshop/WorkshopStageRenderer';
const WorkshopStageRenderer=React.lazy(()=>import('../visualizer/workshop/WorkshopStageRenderer'));
class WorkshopRearErrorBoundary extends React.Component<{fallback:React.ReactNode;children:React.ReactNode;onError?:()=>void},{failed:boolean}> {
    state={failed:false};
    static getDerivedStateFromError(){return {failed:true};}
    componentDidCatch(){this.props.onError?.();}
    render(){return this.state.failed?this.props.fallback:this.props.children;}
}

// src/components/obs/ObsBrowserSourceApp.tsx
// Read-only OBS browser source renderer driven by Folia's main playback clock.

const EMPTY_SPECTRUM = new Uint8Array(0);

const buildEventSourceUrl = () => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token') ?? '';
    const devPort = params.get('obsPort');
    const baseUrl = devPort ? `http://127.0.0.1:${devPort}` : window.location.origin;
    const url = new URL('/obs/events', baseUrl);
    url.searchParams.set('token', token);
    return url.toString();
};

const ObsBrowserSourceApp: React.FC<{ transport?: LyricsSurfaceTransport; onConfigured?: () => void }> = ({ transport, onConfigured }) => {
    const aod=useRearAod();
    const { t } = useTranslation();
    const stageActive = useRearStageActive();
    const rearPreparing = useRearPreparing();
    const surfaceActive = stageActive || rearPreparing;
    const [config, setConfig] = useState<ObsBrowserSourceConfig | null>(null);
    const [connected, setConnected] = useState(false);
    const [failedWorkshop,setFailedWorkshop]=useState('');
    const [fixedRear,setFixedRear]=useState<FixedRearReceipt|null>(null);
    const lastTrustedBuiltin=useRef<VisualizerMode>('classic');
    const [currentLineIndex, setCurrentLineIndex] = useState(-1);
    const [playbackState, setPlaybackState] = useState<PlayerState>(PlayerState.IDLE);
    const [obsScale, setObsScale] = useState(1);
    const [obsDimensions, setObsDimensions] = useState({ width: '100vw', height: '100vh' });
    const currentLineIndexRef = useRef(-1);
    const monotonicClock=useRef({time:0,at:0,speed:1,playing:false});
    const clockRef = useRef<ObsBrowserSourceClock | null>(null);
    const refreshPausedClock = useRef<(() => void) | null>(null);
    const configRef = useRef<ObsBrowserSourceConfig | null>(null);
    const configSignatureRef = useRef<string | null>(null);
    const surfaceRef = useRef<HTMLDivElement>(null);
    const currentTime = useMotionValue(0);
    const updateStats=useRef({count:0,at:0});
    const audioPower = useMotionValue(0);
    const bass = useMotionValue(0);
    const lowMid = useMotionValue(0);
    const mid = useMotionValue(0);
    const vocal = useMotionValue(0);
    const treble = useMotionValue(0);
    const spectrum = useMotionValue(EMPTY_SPECTRUM);
    const audioBands = useMemo(() => ({
        bass,
        lowMid,
        mid,
        vocal,
        treble,
        spectrum,
    }), [bass, lowMid, mid, spectrum, treble, vocal]);

    useEffect(()=>{if(!aod)return;audioPower.set(0);bass.set(0);lowMid.set(0);mid.set(0);vocal.set(0);treble.set(0);spectrum.set(EMPTY_SPECTRUM);},[aod,audioPower,bass,lowMid,mid,vocal,treble,spectrum]);
    useEffect(() => {
        document.body.style.backgroundColor = 'transparent';
        document.documentElement.style.backgroundColor = 'transparent';
        document.body.style.overflow = 'hidden';
        document.title = 'Folia OBS';
    }, []);

    useEffect(() => {
        configRef.current = config;
    }, [config]);

    useEffect(() => {
        let isHandlingResize = false;
        
        const handleResize = () => {
            if (isHandlingResize) return;
            isHandlingResize = true;
            
            try {
                const isPortrait = window.innerHeight > window.innerWidth;
                const baseWidth = isPortrait ? 1080 : 1920;
                
                // The rear reading box is positioned by VisualizerShell; this root stays full-panel so a
                // surface offset is never applied a second time here.
                const realWidth = window.document.documentElement.clientWidth;
                const realHeight = window.document.documentElement.clientHeight;
                
                const scale = transport ? 1 : Math.max(1, realWidth / baseWidth);
                setObsScale(scale);
                setObsDimensions({
                    width: `${realWidth / scale}px`,
                    height: `${realHeight / scale}px`
                });

                // Globally override devicePixelRatio and window size for the OBS browser source.
                // This forces all child components to naturally render and layout exactly
                // as if they were in a 1920x1080 screen, while natively maintaining 4K text rasterization.
                if (!transport) try {
                    Object.defineProperty(window, 'devicePixelRatio', { get: () => scale, configurable: true });
                    Object.defineProperty(window, 'innerWidth', { get: () => realWidth / scale, configurable: true });
                    Object.defineProperty(window, 'innerHeight', { get: () => realHeight / scale, configurable: true });
                } catch {
                    // Ignore
                }
                
                // Force an event so any visualizer that caches window dimensions updates to the mocked size
                if (scale > 1.0) {
                    window.dispatchEvent(new Event('resize'));
                }
            } finally {
                isHandlingResize = false;
            }
        };
        handleResize();

        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, [transport]);

    useEffect(() => {
        if (transport) {
            return transport.subscribe({
                config: nextConfig => {
                    const nextFixed=fixedRearReceipt(nextConfig);setFixedRear(nextFixed);if(safeBuiltinMode(nextConfig.visualizerMode)===nextConfig.visualizerMode)lastTrustedBuiltin.current=nextConfig.visualizerMode;
                    const signature = buildObsBrowserSourceConfigSignature(nextConfig)+JSON.stringify(nextConfig.rearWorkshopStage??null)+(nextFixed?.key??'');
                    if (signature === configSignatureRef.current) return;
                    configSignatureRef.current = signature;
                    setConfig(nextConfig);
                    configureRearQuality(nextConfig); setGlobalVisualizerFrameRate(nextConfig.rearQuality === 'eco' ? 30 : nextConfig.visualizerFrameRate ?? 60);
                },
                clock: nextClock => {
                    clockRef.current = nextClock;
                    const oldAnchor=monotonicClock.current,now=performance.now();
                    const incoming=resolveObsBrowserSourceClockTime(nextClock);
                    const predicted=oldAnchor.time+(oldAnchor.playing?Math.max(0,now-oldAnchor.at)/1000*oldAnchor.speed:0);
                    const visualChange=Math.abs(incoming-predicted)>.15||oldAnchor.playing!==(nextClock.playerState===PlayerState.PLAYING)||oldAnchor.speed!==nextClock.playbackRate;
                    monotonicClock.current={time:resolveObsBrowserSourceClockTime(nextClock),at:performance.now(),speed:nextClock.playbackRate||1,playing:nextClock.playerState===PlayerState.PLAYING};
                    if(isRearAod()&&visualChange){invalidateVisualizerLowPower();if(window.parent!==window)window.parent.dispatchEvent(new Event('folia-rear-visual-change'));}
                    refreshPausedClock.current?.();
                    setPlaybackState(previous => previous === nextClock.playerState ? previous : nextClock.playerState);
                },
                audio: nextAudio => {
                    if(isRearAod())return;
                    audioPower.set(nextAudio.audioPower);
                    bass.set(nextAudio.bands.bass); lowMid.set(nextAudio.bands.lowMid);
                    mid.set(nextAudio.bands.mid); vocal.set(nextAudio.bands.vocal); treble.set(nextAudio.bands.treble);
                    spectrum.set(new Uint8Array(nextAudio.spectrum));
                },
                connected: value=>{if(!value){setFixedRear(null);configSignatureRef.current=null;}setConnected(value);},
            });
        }
        const eventSource = new EventSource(buildEventSourceUrl());

        eventSource.onopen = () => setConnected(true);
        eventSource.onerror = () => setConnected(false);
        eventSource.addEventListener('config', event => {
            const nextConfig = JSON.parse((event as MessageEvent).data) as ObsBrowserSourceConfig;
            const nextSignature = buildObsBrowserSourceConfigSignature(nextConfig);
            if (nextSignature === configSignatureRef.current) return;
            configSignatureRef.current = nextSignature;
            setConfig(nextConfig);
        });
        eventSource.addEventListener('clock', event => {
            const nextClock = JSON.parse((event as MessageEvent).data) as ObsBrowserSourceClock;
            clockRef.current = nextClock;
            refreshPausedClock.current?.();
            setPlaybackState(prev => (
                prev === nextClock.playerState ? prev : nextClock.playerState
            ));
        });
        eventSource.addEventListener('audio', event => {
            const nextAudio = JSON.parse((event as MessageEvent).data) as ObsBrowserSourceAudio;
            audioPower.set(nextAudio.audioPower);
            bass.set(nextAudio.bands.bass);
            lowMid.set(nextAudio.bands.lowMid);
            mid.set(nextAudio.bands.mid);
            vocal.set(nextAudio.bands.vocal);
            treble.set(nextAudio.bands.treble);
            spectrum.set(new Uint8Array(nextAudio.spectrum));
        });

        return () => {
            eventSource.close();
        };
    }, [audioPower, bass, lowMid, mid, spectrum, treble, vocal, transport]);

    // At a track boundary the previous style can remain visible while the first candidate
    // renders. It still receives the current song using its own line layout (not the new style's).
    const linesForMode = useMemo(() => {
        const lines = config?.lyrics?.lines ?? NO_LYRIC_LINES;
        const byStyle = new Map<VisualizerMode, typeof lines>();
        return (mode: VisualizerMode) => {
            if (!transport) return lines;
            const current = byStyle.get(mode) ?? rearStageLines(mode, lines, config?.lyrics?.isWordByWord);
            byStyle.set(mode, current);
            return current;
        };
    }, [transport, config?.lyrics]);
    const aodTimeline=useMemo(()=>buildRearAodTimeline(config?.lyrics?.lines??[],config?.lyrics?.isWordByWord===true),[config?.lyrics]);
    useEffect(() => {
        if (transport) setStagePowerMode(aod ? 'AOD' : 'NORMAL');
    }, [aod, transport]);
    useEffect(()=>{
        if(!aod||!surfaceActive)return;
        const demand=()=>{
            const clock=monotonicClock.current;
            const time=clock.time+(clock.playing?Math.max(0,performance.now()-clock.at)/1000*clock.speed:0);
            const {delay}=aodTimeline(time,clock.speed,clock.playing);
            if(!clock.playing || !transport || configRef.current?.staticMode) return delay;
            // A stage can animate between lyric boundaries even while the current row is static.
            const frameGap=1000/getStagePowerPolicy().fps;
            return Math.min(delay ?? frameGap,frameGap);
        };
        updateStats.current={count:0,at:performance.now()};
        const report=(trigger:Parameters<typeof reportRearAodFrames>[0],change?:RearAodCadenceChange)=>{
            const anchor=monotonicClock.current;
            const time=anchor.time+(anchor.playing?Math.max(0,performance.now()-anchor.at)/1000*anchor.speed:0);
            reportRearAodFrames(trigger,configRef.current?.visualizerMode??'unknown',aodTimeline(time,anchor.speed,anchor.playing).fps,updateStats.current.count,0,change);
        };
        setVisualizerLowPowerDemand(demand);report('state-change');
        const stopCadence=subscribeVisualizerLowPowerCadence(change=>report(change.reason==='recovered'?'cadence-up':'cadence-down',change));
        return()=>{stopCadence();setVisualizerLowPowerDemand(null);report('cancelled');};
    },[aod,surfaceActive,aodTimeline,transport]);
    useEffect(() => {
        if (!surfaceActive) return;
        let frameId = 0;
        const tick = () => {
            const anchor=monotonicClock.current;
            const lyricTime = aod?anchor.time+(anchor.playing?Math.max(0,performance.now()-anchor.at)/1000*anchor.speed:0):resolveObsBrowserSourceClockTime(clockRef.current);
            
            currentTime.set(lyricTime);
            if(aod){const now=performance.now(),stats=updateStats.current;stats.count++;
                if(now-stats.at>=30_000){
                    reportRearAodFrames('timeline',configRef.current?.visualizerMode??'unknown',aodTimeline(lyricTime,anchor.speed,anchor.playing).fps,stats.count,(now-stats.at)/Math.max(1,stats.count));stats.at=now;stats.count=0;
                }
            }

            const lines = configRef.current?.lyrics?.lines ?? [];
            const nextLineIndex = lines.length > 0 ? findLatestActiveLineIndex(lines, lyricTime) : -1;
            if (nextLineIndex !== currentLineIndexRef.current) {
                currentLineIndexRef.current = nextLineIndex;
                setCurrentLineIndex(nextLineIndex);
            }

            if (playbackState === PlayerState.PLAYING) frameId = requestVisualizerAnimationFrame(tick);
        };

        refreshPausedClock.current = playbackState === PlayerState.PLAYING ? null : tick;
        tick();
        if(aod)invalidateVisualizerLowPower();
        return () => { refreshPausedClock.current = null; cancelVisualizerAnimationFrame(frameId); };
    }, [currentTime, playbackState, surfaceActive, config,aod]);

    // This rear decision carries the service's actual smoothed audio modulation. Do not
    // start a second rhythm sampler from a potentially frozen foreground audio packet.
    const pro = transport ? config?.rearStageProSelection : undefined;
    const directorExpected=pro?.workshopStageId;
    const directorKey=directorExpected?JSON.stringify([pro?.trackId,pro?.epoch,pro?.outputSessionId,pro?.sceneId,directorExpected]):'';
    const directorManual=config?.rearWorkshopStage?.scope==='manual';
    const directorMatches=config?.rearWorkshopStage?.scope==='song'&&config?.rearWorkshopStage?.id===directorExpected;
    const [failedDirector,setFailedDirector]=useState('');
    const directorPending=!!directorKey&&!directorMatches&&!directorManual&&failedDirector!==directorKey;
    const directorStarted=useRef({key:'',at:0,presented:false});
    if(directorStarted.current.key!==directorKey)directorStarted.current={key:directorKey,at:performance.now(),presented:false};
    useEffect(()=>{
        if(!directorPending||!pro?.sceneId||!directorExpected||!stageActive||!connected)return;
        const timer=window.setTimeout(()=>{
            setFailedDirector(directorKey);
            reportRearSceneOutcome(pro,{id:pro.sceneId!,style:directorExpected},'decision_delivery_timeout',pro.stage);
        },400);
        return()=>window.clearTimeout(timer);
    },[directorPending,directorKey,stageActive,connected,pro?.sceneId,directorExpected]);
    const tuningLimited = aod || config?.rearQuality === 'eco' || config?.rearPerformanceTier === 'low';
    const effectiveTunings = useMemo(() => config && pro
        ? applyStageProTuning(config.visualizerMode, config.visualizerTunings, pro.params, tuningLimited)
        : config?.visualizerTunings, [config?.visualizerMode, config?.visualizerTunings, pro?.params, tuningLimited]);
    const modulation = useMemo(() => pro && config ? stageProModulation(config.visualizerMode, pro.params, tuningLimited) : undefined,
        [config?.visualizerMode, pro?.params, tuningLimited]);

    const stageMusicBinding = useMemo<StageMusicBinding | undefined>(() => stageActive && connected && pro?.rhythm
        && pro.musicSupported !== false && config?.visualizerMode !== 'still' && !config?.staticMode
        && config?.visualizerMode === pro.stage ? {
            screen: 'rear', receipt: pro, limited: tuningLimited, report: reportRearStageMusic,
            mediaPositionMs: () => {
                const clock = clockRef.current;
                // Lyric calibration is deliberately absent from the audio-time alignment.
                return clock ? resolveObsBrowserSourceClockTime(clock) * 1000 + (clock.lyricOffsetMs ?? 0) : Number.NaN;
            },
        } : undefined,
    [stageActive, connected, pro, config?.visualizerMode, config?.staticMode, tuningLimited]);

    // Only app-owned Shizuku receives this ephemeral, verified readiness flag.
    // Do not mount the ordinary renderer while the actual choice is unknown.
    const workshopPending = !!transport && (config?.workshopRearPending === true || (!!config?.rearWorkshopStage && !connected));
    const selectedWorkshop = transport && stageActive && connected && config?.hasTrack && config.activePlaybackContext==='main'
        && ((pro?.mode==='smart'||pro?.mode==='random') ? (directorMatches||directorManual)
            : (!config.randomVisualizer?.enabled || config.rearWorkshopStage?.scope==='song'
                || config.rearWorkshopStage?.scope==='manual'))
        ? config.rearWorkshopStage : null;
    const selectedWorkshopKey=selectedWorkshop?JSON.stringify([selectedWorkshop.id,selectedWorkshop.versionCode,selectedWorkshop.generation]):'';
    const selectedWorkshopActive=!!selectedWorkshop && failedWorkshop!==selectedWorkshopKey && (!directorKey||failedDirector!==directorKey);
    const workshopPaintKey=selectedWorkshopActive?JSON.stringify([selectedWorkshopKey,config?.playbackSongKey,config?.playbackSessionId,config?.playbackEpoch]):'';
    const liveWorkshopPaintKey=useRef('');
    liveWorkshopPaintKey.current=workshopPending?'':workshopPaintKey;
    const workshopConfiguredKey=useRef('');

    // Only the exact native-card receipt can reserve this renderer, even while visibility catches up.
    const intendedFixed=transport && config?.hasTrack && config.activePlaybackContext==='main' ? fixedRearReceipt(config) : null;
    const activeFixed=stageActive&&connected&&!rearPreparing&&fixedRear===intendedFixed ? intendedFixed : null;
    const fixedPreparing=!!intendedFixed&&!activeFixed;

    useEffect(() => {
        if (!config || !onConfigured || !surfaceActive || workshopPending || (selectedWorkshopActive && !rearPreparing) || (intendedFixed && !rearPreparing)) return;
        const confirm = () => {
            // A lazy mode must have mounted its shell/canvas before the native display can report success.
            if (surfaceRef.current?.querySelector(intendedFixed?'[data-fixed-rear-preparing]':'.font-sans, .font-serif, .font-mono, canvas')) {
                observer.disconnect(); onConfigured();
            }
        };
        // A hidden preparatory card may not receive rAF. This reports DOM preparation only;
        // native visual-state + onDraw remain mandatory before taking ownership.
        const observer = new MutationObserver(confirm);
        if (surfaceRef.current) observer.observe(surfaceRef.current, {childList:true,subtree:true});
        confirm();
        return () => observer.disconnect();
    }, [config, onConfigured, surfaceActive, workshopPending, selectedWorkshopActive, rearPreparing, intendedFixed]);

    if (!config) {
        return (
            <div className="h-screen w-screen bg-transparent grid place-items-center text-white/70 text-sm">
                {connected ? t('obs.waitingForPlayback', 'Waiting for Folia playback') : t('obs.connecting', 'Connecting to Folia')}
            </div>
        );
    }

    const displayMode = isFixedRearMode(config.visualizerMode)?(transport?lastTrustedBuiltin.current:'classic'):config.visualizerMode;
    const workshop=selectedWorkshop,workshopKey=selectedWorkshopKey;
    const workshopProps:WorkshopStageProps|null=workshop?{
        descriptor:workshop,enabled:surfaceActive && connected && !rearPreparing,
        // Artwork stays full-panel; only the actual rear reading rect avoids the camera.
        rearSafeArea:getRearSafeInset()??undefined,
        trackInstance:JSON.stringify([config.playbackSongKey,config.playbackSessionId,config.playbackEpoch]),
        duration:clockRef.current?.duration,currentTime,currentLineIndex,lines:config.lyrics?.lines??NO_LYRIC_LINES,
        theme:config.theme,subtitleTheme:config.subtitleTheme,isDaylight:config.isDaylight,audioPower,audioBands,
        songTitle:config.song?.name,songArtist:config.songArtist,songAlbum:config.songAlbum,coverUrl:config.coverUrl,
        showText:true,seed:config.seed,staticMode:config.staticMode,paused:playbackState!==PlayerState.PLAYING,
        visualizerOpacity:config.visualizerOpacity,background:config.background,lyricsFontScale:config.lyricsFontScale,
        subtitleFontScale:config.subtitleFontScale,subtitleOverlayOpacity:config.subtitleOverlayOpacity,
        showSubtitleTranslation:config.showSubtitleTranslation??true,hideTranslationSubtitle:config.hideTranslationSubtitle,
        subtitleContentMode:config.subtitleContentMode,
        onSurfaceReady:()=>{
            if(workshopPaintKey && liveWorkshopPaintKey.current===workshopPaintKey && workshopConfiguredKey.current!==workshopPaintKey){
                workshopConfiguredKey.current=workshopPaintKey;onConfigured?.();
            }
            if(pro?.sceneId&&directorMatches&&directorExpected&&!directorStarted.current.presented&&directorStarted.current.key===directorKey){
            directorStarted.current.presented=true;
            reportRearScenePresented(pro,{id:pro.sceneId,style:directorExpected},Math.round(performance.now()-directorStarted.current.at));
        }},
        onSurfaceError:()=>{setFailedWorkshop(workshopKey);if(pro?.sceneId&&directorMatches&&directorExpected){
            setFailedDirector(directorKey);reportRearSceneOutcome(pro,{id:pro.sceneId,style:directorExpected},'workshop-render-error',pro.stage);
        }},
    }:null;
    const renderMode = (mode: VisualizerMode, preparing = false, fixed:FixedRearReceipt|null=null) => <VisualizerRenderer sceneOwner="external"
                fixedRear={fixed??undefined}
                onSurfaceReady={fixed?onConfigured:undefined}
                mode={mode}
                machiInteractive={rearMachiInteractionAllowed({
                    rearTransport: !!transport, connected, stageActive, preparing: preparing || rearPreparing,
                    aod, mode, displayMode,
                })}
                // The receive-only rear host cannot author the front document's saved profile.
                // Existing phone-side independent appearance controls remain the owner.
                machiPersist={false}
                machiCalibrationRequest={transport&&!preparing&&!rearPreparing&&stageActive&&connected&&!aod&&mode===displayMode&&mode==='machi'?config.rearMachiCalibrationRequest:undefined}
                surfaceRequest={pro?.sceneId}
                visualizerTunings={mode === displayMode ? effectiveTunings : config.visualizerTunings}
                stageProModulation={mode === displayMode ? modulation : undefined}
                stageMusicBinding={mode === displayMode && !preparing ? stageMusicBinding : undefined}
                currentTime={currentTime}
                currentLineIndex={currentLineIndex}
                lines={linesForMode(mode)}
                theme={config.theme}
                subtitleTheme={config.subtitleTheme}
                isDaylight={config.isDaylight}
                audioPower={audioPower}
                audioBands={audioBands}
                songTitle={config.song?.name}
                songArtist={config.songArtist}
                songAlbum={config.songAlbum}
                coverUrl={config.coverUrl}
                showText={true}
                seed={config.seed}
                staticMode={config.staticMode||aod&&!transport}
                paused={playbackState !== PlayerState.PLAYING}
                visualizerOpacity={config.visualizerOpacity}
                background={config.background}
                lyricsFontScale={config.lyricsFontScale}
                subtitleFontScale={config.subtitleFontScale}
                subtitleOverlayOpacity={config.subtitleOverlayOpacity}
                subtitleOverlayBackground={config.subtitleOverlayBackground ?? true}
                subtitleUpcomingLyricsBlur={config.subtitleUpcomingLyricsBlur ?? true}
                showHarmonySubtitle={config.showHarmonySubtitle ?? true}
                harmonySubtitleBackground={config.harmonySubtitleBackground ?? true}
                isPlayerChromeHidden={true}
                hideTranslationSubtitle={config.hideTranslationSubtitle}
                showSubtitleTranslation={config.showSubtitleTranslation ?? true}
                subtitleContentMode={config.subtitleContentMode}
                subtitleOverlayLayout={config.subtitleOverlayLayout}
                cappellaCustomEmojiImages={config.cappellaCustomEmojiImages}
                cappellaCustomAvatarImages={config.cappellaCustomAvatarImages}
                monetPortraitImage={config.monetPortraitImage}
                temperaLayerImageAssets={config.temperaLayerImageAssets}
            />;
    return (
        <div
            ref={surfaceRef}
            data-visualizer-mode={workshopPending?'pending':intendedFixed?intendedFixed.mode:selectedWorkshopActive?workshop?.id:displayMode}
            data-workshop-rear-pending={workshopPending?'true':undefined}
            data-rear-spectrum={pro?.rhythm
                ? pro.musicSupported === false ? 'unavailable' : stageMusicBinding ? 'enabled' : 'inactive'
                : 'off'}
            className="overflow-hidden"
            style={{
                position: getVisualizerSurface() ? 'absolute' : transport ? 'relative' : undefined,
                left: getVisualizerSurface()?.left,
                top: getVisualizerSurface()?.top,
                overflow: getVisualizerSurface() ? 'visible' : 'hidden',
                width: obsDimensions.width,
                height: obsDimensions.height,
                zoom: obsScale,
                backgroundColor: config.background?.transparent ? 'transparent' : config.theme.backgroundColor,
                color: config.theme.primaryColor,
            }}
        >
            <MotionConfig reducedMotion={aod&&!transport?"always":"user"}>
                {surfaceActive && !workshopPending && (fixedPreparing ? <div data-fixed-rear-preparing aria-hidden="true" style={{position:'absolute',inset:0,pointerEvents:'none'}}/> : activeFixed ? renderMode(displayMode,false,activeFixed) : workshopProps && failedWorkshop!==workshopKey && (!directorKey||failedDirector!==directorKey) ?
                    <WorkshopRearErrorBoundary key={workshopKey} fallback={renderMode(displayMode)} onError={workshopProps.onSurfaceError}>
                        <React.Suspense fallback={null}>
                            <WorkshopStageRenderer {...workshopProps}/>
                        </React.Suspense>
                    </WorkshopRearErrorBoundary>
                    : transport ? <StageInitialHandoff
                    mode={displayMode} sceneId={pro?.workshopStageId?undefined:pro?.sceneId} baseMode={pro?.baseStage ?? displayMode}
                    identity={JSON.stringify([pro?.trackId, pro?.epoch, pro?.outputSessionId, pro?.generation])}
                    active={stageActive && connected && (!!pro || config.rearWaitingForStageDecision === true)}
                    waitingForDecision={config.rearWaitingForStageDecision||directorPending}
                    onFailure={(style, id, reason, retainedStyle) => {
                        if (pro && isRearStageActive()) reportRearSceneOutcome(pro, { id, style }, reason, retainedStyle);
                    }}
                    onPresented={(style, id, elapsedMs) => {
                        if (pro && isRearStageActive()) reportRearScenePresented(pro, { id, style }, elapsedMs);
                    }}
                >{renderMode}</StageInitialHandoff> : renderMode(displayMode))}
            </MotionConfig>
        </div>
    );
};

export default ObsBrowserSourceApp;
