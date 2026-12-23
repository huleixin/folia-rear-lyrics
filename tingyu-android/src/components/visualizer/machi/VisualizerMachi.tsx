import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Settings } from 'lucide-react';
import type { Line, Theme } from '../../../types';
import { loadLucideIcons } from '../../../services/lucideIconResolver';
import { useVisualizerSettingsStore } from '../../../stores/useVisualizerSettingsStore';
import { stageModeQuality } from '../../../utils/stageQualitySettings';
import { getRearSafeInset } from '../../../utils/visualizerSurface';
import { isMainAppSurface } from '../../../utils/appSurface';
import MachiFramingPanel, { MACHI_FRAMING_OPEN_EVENT } from './MachiFramingPanel';
import { normalizeMachiTuning, rebaseMachiTemporaryDraft } from './machiTuning';
import { MachiInteractionContext } from './interactionContext';
import { beginMachiTap, moveMachiTap, finishMachiTap, type MachiTap } from './machiTap';
import { getLineRenderEndTime } from '../../../utils/lyrics/renderHints';
import type { VisualizerSharedProps } from '../definition';
import { useVisualizerPixiHost } from '../pixiRuntimeHost';
import { useVisualizerRuntime } from '../runtime';
import { useVisualizerSongCommit } from '../songHandover';
import { resolveSubtitleFontSizes } from '../subtitleFontSizes';
import VisualizerShell from '../VisualizerShell';
import VisualizerSubtitleOverlay from '../VisualizerSubtitleOverlay';
import StageCompatibilityFallback from '../StageCompatibilityFallback';
import { useRearStageReadingArea } from '../RearStageReadingArea';
import type { MachiRuntime, MachiSongContext } from './createMachiRuntime';
import { DEFAULT_MACHI_TUNING, DEFAULT_MACHI_VIEW, type MachiCameraView, type MachiSceneId, type MachiTuning } from './types';

// src/components/visualizer/machi/VisualizerMachi.tsx
// 町景的 React 外壳：挂共享 shell 与底部字幕层，把按需加载的 three.js 运行时建一次（useVisualizerPixiHost 托管，
// 它与渲染器无关），换歌、换主题、换设置（场景、时间、天气）、暂停、静态模式都就地推给运行时。
// WebGL 上下文丢了就换一个 epoch 重建；透明模式（播放页透明）切换时也重建（画布带不带 alpha 只能在建上下文时定）。
// 每帧的时间只在运行时的循环里读 currentTime，不进 React state。

const EMPTY_LINES: Line[] = [];
let lastRearCalibrationRequest=0; // Current renderer document only; never persisted.

/** 主题没有图标时招牌上用的兜底图标。 */
export const MACHI_FALLBACK_ICONS = ['Store', 'Umbrella', 'CloudRain', 'Moon'];

/** 招牌同步画图标：建运行时与换歌 / 换主题前先把主题图标和兜底图标加载好。 */
const loadMachiIcons = (theme: Theme) => loadLucideIcons([...(theme.lyricsIcons ?? []), ...MACHI_FALLBACK_ICONS]);

interface VisualizerMachiProps extends VisualizerSharedProps {
    machiTuning?: MachiTuning;
}

const VisualizerMachi: React.FC<VisualizerMachiProps> = (props) => {
    const {
        machiTuning = DEFAULT_MACHI_TUNING,
        currentTime,
        currentLineIndex,
        lines,
        theme,
        audioPower,
        audioBands,
        showText = true,
        lyricsFontScale = 1,
        staticMode = false,
        paused = false,
        isPreviewMode = false,
        seed = 'machi',
        songTitle,
        songArtist,
        songAlbum,
        isPlayerChromeHidden = false,
        hideTranslationSubtitle = false,
        subtitleContentMode, subtitleOverlayLayout, showSubtitleTranslation,
        subtitleTheme,
        subtitleFontScale,
        subtitleOverlayOpacity,
        subtitleOverlayBackground,
        subtitleUpcomingLyricsBlur,
        onMachiTuningChange,
    } = props;
    // 透明模式：町景不画天空，只留街景本身。样式小图也把背景标成透明，那只是「不画共用背景」，小图照样画天空。
    const transparent = !isPreviewMode && (props.background?.transparent ?? false);
    const rearSafe = props.rearSafeArea ?? getRearSafeInset();
    // Native lettering uses the whole camera-safe surface; empty subtitle lanes reserve no space.
    const readingArea = useRearStageReadingArea(rearSafe ?? undefined);
    const sceneShowText = showText;
    const { t } = useTranslation();
    const hostRef = useRef<HTMLDivElement>(null);
    const interactionRef = useRef<HTMLDivElement>(null);
    const [framingOpen,setFramingOpen] = useState(false);
    const framingOpenRef=useRef(false); framingOpenRef.current=framingOpen;
    const [temporaryFixed,setTemporaryFixed]=useState(false);
    const gearPress=useRef<MachiTap|null>(null);
    const dismissPress=useRef<MachiTap|null>(null);
    const dismissClickUntil=useRef(0);
    const [locked,setLocked] = useState(false);
    const [framingView,setFramingView] = useState<MachiCameraView>(DEFAULT_MACHI_VIEW);
    const [draft,setDraft] = useState<Partial<MachiTuning> | null>(null);
    const previousIncoming=useRef(machiTuning);
    const rear = !!rearSafe;
    const liveInteraction = useContext(MachiInteractionContext);
    const interactive = liveInteraction && !props.isPanelOpen && !isPreviewMode && (props.machiInteractive ?? (isMainAppSurface && !rear));
    const canPersist = (props.machiPersist ?? (!rear && !!onMachiTuningChange)) && !!onMachiTuningChange;
    const [runtimeInputReady,setRuntimeInputReady]=useState(false);
    const [gravityAvailable,setGravityAvailable] = useState<boolean | undefined>(typeof window.DeviceOrientationEvent === 'undefined' ? false : undefined);
    const openFramingRef = useRef<() => void>(() => {});
    const [runtimeFailed, setRuntimeFailed] = useState(false);
    // 歌词画布的全局分辨率与抗锯齿挡位：画质里跟随全局的两项用它。视频导出钉住了 1× 时，町景自己选的分辨率、抗锯齿和自动降级
    // 也不算（下面 shownTuning，pinMachiQualityForExport）。
    const [contextEpoch, setContextEpoch] = useState(0);
    const [shownScene, setShownScene] = useState<MachiSceneId | null>(null);
    const [drawn, setDrawn] = useState(false);
    const inputEnabled = interactive && runtimeInputReady && drawn && !locked && !props.isPanelOpen;
    const settings = useVisualizerSettingsStore(state => state.stageRenderSettings);
    const renderQuality = useMemo(() => stageModeQuality(settings, 'machi'), [settings]);
    const shownTuning = useMemo(() => draft ? normalizeMachiTuning({...machiTuning,...draft}) : machiTuning,[machiTuning,draft]);
    const latestRef = useRef({ theme, paused, showText: sceneShowText, staticMode, machiTuning, shownTuning, renderQuality, readingArea, onMachiTuningChange, canPersist, interactive });
    latestRef.current = { theme, paused, showText: sceneShowText, staticMode, machiTuning, shownTuning, renderQuality, readingArea, onMachiTuningChange, canPersist, interactive };

    // 真正在画的歌：切歌时滞后于 props，免得对着还没到的歌词换牌面（songHandover.ts）。
    const committedSong = useVisualizerSongCommit({ seed, lines, currentTime, readyGraceMs: 3000 });
    const committedLines = committedSong.isInstrumental ? EMPTY_LINES : committedSong.lines;

    const { activeLine, recentCompletedLine, nextLines } = useVisualizerRuntime({
        currentTime,
        currentLineIndex,
        lines,
        getLineEndTime: getLineRenderEndTime,
    });

    const songContext = useMemo<MachiSongContext>(() => ({
        seed: committedSong.seed ?? 'machi',
        lines: committedLines,
        isInstrumental: committedSong.isInstrumental,
        title: songTitle ?? '',
        artist: songArtist ?? '',
        album: songAlbum ?? '',
    }), [committedLines, committedSong.isInstrumental, committedSong.seed, songAlbum, songArtist, songTitle]);

    const runtimeRef = useVisualizerPixiHost<MachiRuntime, MachiSongContext>({
        hostRef,
        label: 'Machi',
        // 只有真正需要新 WebGL 上下文的输入；歌、主题、暂停、静态模式都就地推给运行时。
        rebuildKey: [currentTime, audioPower, audioBands, isPreviewMode, transparent, contextEpoch],
        song: songContext,
        create: async (host, song, signal) => {
            setDrawn(false);setRuntimeInputReady(false);
            const [{ MachiRuntime: Runtime }] = await Promise.all([
                import('./createMachiRuntime'),
                loadMachiIcons(latestRef.current.theme),
            ]);
            const latest = latestRef.current;
            const runtime = await Runtime.create({
                host,
                rearSafeArea: latest.readingArea,
                song,
                theme: latest.theme,
                tuning: latest.shownTuning,
                renderQuality: latest.renderQuality,
                currentTime,
                audioPower,
                audioBands,
                stageMusicDrawing: props.stageMusicDrawing,
                paused: latest.paused,
                staticMode: latest.staticMode,
                showText: latest.showText,
                previewMode: isPreviewMode,
                interactionElement: interactionRef.current,
                interactive: latest.interactive,
                persistView: latest.canPersist,
                onGravityAvailable: setGravityAvailable,
                onInteractionState: setRuntimeInputReady,
                transparent,
                // 自定义视角下拖动停稳了：新视角存进 tuning 里这个场景的那一份（宿主经 onMachiTuningChange 存）。
                onViewChange: (view, scene) => {
                    const latest = latestRef.current;
                    if (latest.canPersist) latest.onMachiTuningChange?.({ camera: 'custom', views: { ...latest.machiTuning.views, [scene]: view } } satisfies Partial<MachiTuning>);
                    if(framingOpenRef.current)setFramingView(view);
                },
                onViewSettled: view=>{if(framingOpenRef.current)setFramingView(view);},
                onManualView: view=>{if(framingOpenRef.current)setFramingView(view);},
                onSceneShown: setShownScene,
                fallbackIcons: MACHI_FALLBACK_ICONS,
                onContextLost: () => setRuntimeFailed(true),
                onSceneError: () => setRuntimeFailed(true),
                signal,
            });
            const current = latestRef.current;
            runtime.setRearSafeArea(current.readingArea);
            runtime.setTheme(current.theme);
            runtime.setTuning(current.shownTuning);
            runtime.setRenderQuality(current.renderQuality);
            runtime.setShowText(current.showText);
            runtime.setStaticMode(current.staticMode);
            runtime.setPaused(current.paused);
            if (!signal.aborted) setDrawn(true);
            return runtime;
        },
        swap: async (runtime, song) => {
            await loadMachiIcons(latestRef.current.theme);
            runtime.swapSong(song);
        },
        destroy: runtime => runtime.destroy(),
        onFailedChange: setRuntimeFailed,
    });

    const openFraming = () => {
        if (!interactive || !runtimeInputReady || !drawn || !runtimeRef.current || !shownScene) return;
        setFramingView(runtimeRef.current.currentView());
        setFramingOpen(true);
    };
    openFramingRef.current = openFraming;
    useEffect(() => {
        if (!interactive || rear || !isMainAppSurface) return;
        const open = () => openFramingRef.current();
        window.addEventListener(MACHI_FRAMING_OPEN_EVENT,open);
        return () => window.removeEventListener(MACHI_FRAMING_OPEN_EVENT,open);
    },[interactive,rear]);
    useEffect(() => {
        runtimeRef.current?.setInteraction(inputEnabled ? interactionRef.current : null, interactive, canPersist);
        if (!interactive || !runtimeInputReady) {setFramingOpen(false);dismissPress.current=null;gearPress.current=null;}
    },[interactive,inputEnabled,canPersist,runtimeRef,drawn,runtimeInputReady]);
    useEffect(()=>{
        const previous=previousIncoming.current;previousIncoming.current=machiTuning;
        if(!rear || previous===machiTuning)return;
        const change=rebaseMachiTemporaryDraft(previous,machiTuning,null,shownScene);
        if(change.cameraChanged)setTemporaryFixed(false);
        setDraft(current=>rebaseMachiTemporaryDraft(previous,machiTuning,current,shownScene).draft);
    },[rear,machiTuning,shownScene]);
    useEffect(() => {
        setDraft(null);
        if(temporaryFixed && rear){runtimeRef.current?.resetView();setTemporaryFixed(false);}
        if (!shownScene) return;
        setFramingView(runtimeRef.current?.currentView() ?? machiTuning.views[shownScene] ?? DEFAULT_MACHI_VIEW);
    },[shownScene,seed]);
    useEffect(() => {
        if (props.isPanelOpen) setFramingOpen(false);
    },[props.isPanelOpen]);
    const patchFraming = (patch: Partial<MachiTuning>, commit: boolean) => {
        if (commit && canPersist) {
            latestRef.current.onMachiTuningChange?.(patch);
            setDraft(null);
        } else setDraft(current=>({...current,...patch}));
    };
    const setFraming = (view: MachiCameraView,commit:boolean) => {
        setFramingView(view);
        runtimeRef.current?.previewView(view,commit);
    };
    const fixFraming = () => {
        if (!shownScene) return;
        if (!canPersist && rear) {
            runtimeRef.current?.fixTemporaryView();setTemporaryFixed(true);
            setFramingView(runtimeRef.current?.currentView() ?? framingView);return;
        }
        if (!canPersist) return;
        const view = runtimeRef.current?.currentView() || framingView;
        setFramingView(view);
        patchFraming({camera:'custom',views:{...machiTuning.views,[shownScene]:view}},true);
    };
    const resetFraming = () => {
        runtimeRef.current?.resetView(); setTemporaryFixed(false);
        setFramingView(shownTuning.camera === 'custom' && shownScene ? shownTuning.views[shownScene] : DEFAULT_MACHI_VIEW);
    };

    const closeFraming=()=>{
        runtimeRef.current?.closeFraming();setFramingOpen(false);
    };
    useEffect(()=>{
        const token=props.machiCalibrationRequest;
        if(!rear || !interactive || !runtimeInputReady || !drawn || !shownTuning.parallaxEnabled || !Number.isFinite(token) || !token)return;
        const age=Date.now()-token;
        if(age<0 || age>10000 || token<=lastRearCalibrationRequest)return;
        if(runtimeRef.current?.recalibrateGravity())lastRearCalibrationRequest=token;
    },[props.machiCalibrationRequest,rear,interactive,runtimeInputReady,drawn,shownTuning.parallaxEnabled,runtimeRef]);

    useEffect(() => {
        let cancelled = false;
        void loadMachiIcons(theme).then(() => {
            if (!cancelled) runtimeRef.current?.setTheme(theme);
        });
        return () => { cancelled = true; };
    }, [theme, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setTuning(shownTuning);
    }, [shownTuning, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setRenderQuality(renderQuality);
    }, [renderQuality, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setRearSafeArea(readingArea);
    }, [readingArea?.left, readingArea?.top, readingArea?.width, readingArea?.height, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setShowText(sceneShowText);
    }, [sceneShowText, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setStaticMode(staticMode);
    }, [staticMode, runtimeRef]);

    useEffect(() => {
        runtimeRef.current?.setPaused(paused);
    }, [paused, runtimeRef]);

    // 暂停时循环停着，拖动进度要手动补一帧。
    useEffect(() => currentTime.on('change', () => {
        if (paused || staticMode) runtimeRef.current?.renderOnce();
    }), [currentTime, paused, staticMode, runtimeRef]);

    const subtitleFontSizes = resolveSubtitleFontSizes(lyricsFontScale);

    return (
        <VisualizerShell
            theme={theme}
            audioPower={audioPower}
            audioBands={audioBands}
            sharedProps={props}
            renderBackground={false}
        >
            <div className="absolute inset-0 z-10 overflow-hidden"
                data-machi-framing-dismiss={rear && framingOpen ? 'true' : undefined}
                onPointerDownCapture={event=>{
                    dismissClickUntil.current=0;
                    if(!rear||!framingOpen)return;
                    dismissPress.current=beginMachiTap(dismissPress.current,event,performance.now());
                }}
                onPointerMoveCapture={event=>moveMachiTap(dismissPress.current,event)}
                onPointerCancelCapture={()=>{dismissPress.current=null;}}
                onPointerUpCapture={event=>{
                    if(!rear||!framingOpen)return;
                    // Do not stop the scene's pointerup: OrbitControls must complete it.
                    const press=dismissPress.current;dismissPress.current=null;
                    if(finishMachiTap(press,event,performance.now())){
                        dismissClickUntil.current=performance.now()+700;
                        closeFraming();
                    }
                }}
                onClick={event=>{
                    if(!rear||(!framingOpen && performance.now()>dismissClickUntil.current))return;
                    // Consume any synthesized click from the dismissal, not the next press.
                    dismissClickUntil.current=0;
                    event.stopPropagation();event.preventDefault();
                }}>
                {/* 拖拽旋转、缩放要收到指针，所以这一层不是 pointer-events-none；预览里不接拖拽。 */}
                <div
                    ref={hostRef}
                    className="absolute inset-0 z-10 pointer-events-none"
                    aria-hidden="true" data-machi-ready={drawn} data-machi-scene={shownScene ?? 'loading'}
                />
                {inputEnabled && !runtimeFailed && (
                    <div ref={interactionRef} data-machi-gesture="true" data-takes-drag="true"
                        aria-label={t('options.machiFraming')} className="absolute z-[11] pointer-events-auto"
                        style={{ touchAction:'none', userSelect:'none', ...(rearSafe ? {
                            left: rearSafe.left + 4, top: rearSafe.top + 4,
                            width: Math.max(1,rearSafe.width-8), height: Math.max(1,rearSafe.height-8)
                        } : {
                            left: 'max(18px, env(safe-area-inset-left))', right: 'max(18px, env(safe-area-inset-right))',
                            top:'max(60px, env(safe-area-inset-top))', bottom:'max(108px, env(safe-area-inset-bottom))'
                        }) }}
                    />
                )}
                {runtimeFailed && (
                    <StageCompatibilityFallback
                        theme={theme} fontScale={lyricsFontScale} area={readingArea}
                        text={showText && !committedSong.isInstrumental ? (activeLine?.fullText || t('ui.waitingForMusic')) : undefined}
                        onRetry={() => setContextEpoch(epoch => epoch + 1)}
                    />
                )}

            </div>

            <VisualizerSubtitleOverlay
                rearSafeArea={rearSafe ?? undefined}
                showText={showText}
                activeLine={activeLine}
                recentCompletedLine={recentCompletedLine}
                nextLines={nextLines}
                theme={theme}
                subtitleTheme={subtitleTheme}
                translationFontSize={subtitleFontSizes.translationFontSize}
                upcomingFontSize={subtitleFontSizes.upcomingFontSize}
                subtitleFontScale={subtitleFontScale}
                subtitleOverlayOpacity={subtitleOverlayOpacity}
                subtitleOverlayBackground={subtitleOverlayBackground}
                subtitleUpcomingLyricsBlur={subtitleUpcomingLyricsBlur}
                isPlayerChromeHidden={isPlayerChromeHidden}
                hideTranslationSubtitle={hideTranslationSubtitle}
                subtitleContentMode={subtitleContentMode}
                subtitleOverlayLayout={subtitleOverlayLayout}
                showSubtitleTranslation={showSubtitleTranslation}
            />
            {rearSafe && shownScene && drawn && interactive && runtimeInputReady && !runtimeFailed && !framingOpen && (
                <button type="button" data-machi-gear="true"
                    aria-label={t('options.machiRearFramingGear','町景取景')}
                    className="absolute z-40 pointer-events-auto flex justify-end items-end border-0 bg-transparent p-[8px]"
                    style={{
                        width:Math.min(48,Math.max(24,rearSafe.width)),height:Math.min(48,Math.max(24,rearSafe.height)),
                        left:Math.max(rearSafe.left,rearSafe.left+rearSafe.width-48-4),
                        top:Math.max(rearSafe.top,rearSafe.top+rearSafe.height-48-4),
                        color:theme.primaryColor,opacity:.78,touchAction:'manipulation',
                    }}
                    onPointerDown={event=>{
                        event.stopPropagation();
                        gearPress.current=beginMachiTap(gearPress.current,event,performance.now());
                        if(!event.isPrimary || event.button!==0)return;
                        try{event.currentTarget.setPointerCapture?.(event.pointerId);}catch{/* pointer canceled by host */}
                    }}
                    onPointerMove={event=>moveMachiTap(gearPress.current,event)}
                    onPointerCancel={()=>{gearPress.current=null;}}
                    onLostPointerCapture={()=>{gearPress.current=null;}}
                    onPointerUp={event=>{
                        event.stopPropagation();
                        const press=gearPress.current;gearPress.current=null;
                        const box=event.currentTarget.getBoundingClientRect();
                        if(finishMachiTap(press,event,performance.now()) && event.clientX>=box.left && event.clientX<=box.right && event.clientY>=box.top && event.clientY<=box.bottom){
                            event.preventDefault();openFramingRef.current();
                        }
                    }}
                    onClick={event=>{
                        event.stopPropagation();event.preventDefault();
                        // Keyboard/assistive activation has no pointer sequence.
                        // Pointerup owns genuine taps even when the host suppresses synthetic click.
                        if(event.detail===0)openFramingRef.current();
                    }}>
                    <Settings size={16} strokeWidth={1.6} aria-hidden="true"/>
                </button>
            )}
            {framingOpen && shownScene && interactive && runtimeInputReady && !runtimeFailed && (
                <MachiFramingPanel
                    tuning={shownTuning} scene={shownScene} view={framingView}
                    rear={rear} rearSafeArea={rearSafe ?? undefined} canPersist={canPersist}
                    temporaryFixed={temporaryFixed} frontBottomInset={isPlayerChromeHidden ? 12 : 104}
                    onViewChange={setFraming} onTuningChange={patchFraming}
                    onFix={fixFraming} onReset={resetFraming} locked={locked}
                    onLockedChange={setLocked} onClose={closeFraming}
                    gravityAvailable={gravityAvailable} onCalibrate={()=>runtimeRef.current?.recalibrateGravity()}
                />
            )}
        </VisualizerShell>
    );
};

export default VisualizerMachi;
