import React, { useCallback, useEffect, useRef, useState } from 'react';
import { stageControlActivity, stageControlHold } from '../../../../hooks/useStageControlVisibility';
import {
    ChevronDown,
    Heart,
    MoreHorizontal,
    Music2,
    RectangleHorizontal,
    RectangleVertical,
} from 'lucide-react';
import PlaybackModeIcon from '../../icons/PlaybackModeIcon';
import PlayerControlIcon from '../../icons/PlayerControlIcon';
import { useTranslation } from 'react-i18next';
import { openNativeQueueSheet } from '../../../../services/nativeMinimalQueue';
import { useAppViewStore } from '../../../../stores/useAppViewStore';
import { usePlayerViewModeStore } from '../../../../stores/usePlayerViewModeStore';
import { setStatusMessage } from '../../../../stores/useStatusMessageStore';
import { PlayerState } from '../../../../types';
import { colorWithAlpha, mixColors } from '../../../visualizer/colorMix';
import { useVisualizerSettingsStore } from '../../../../stores/useVisualizerSettingsStore';
import { resolveStageEdgeColors, resolveMobileStagePalette } from './mobileStagePalette';
import ProgressBar from '../../../ProgressBar';
import type { AppOverlaysModel } from '../buildAppOverlaysModel';
import MobileStageMenu from './MobileStageMenu';
import { useMobileGlass } from '../../../../hooks/useMobileGlass';
import { useMobileStageSubtitleClearance } from './useMobileStageSubtitleClearance';
import { useComposeChrome } from '../../../../hooks/useComposeChrome';
import { PREHIDE_COMPOSE_CHROME } from '../../../../services/nativeChrome';
import { useReducedMotionFor } from '../../../../hooks/useReducedMotionFor';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { playbackModeLabelKey, playbackModeLegacyToken, resolvePlaybackMode } from '../../../../utils/playbackMode';
import { selectDisplaySong, usePlaybackStore } from '../../../../stores/usePlaybackStore';
import { useFrontStageMode } from '../../../../hooks/useSmartStage';
import { scheduleSettingsWarmup } from '../../dialogs/settingsModule';
import { useVisibleLyricStage } from '../../../../hooks/useAndroidMobilePlayerStage';
import { useStageOrientation } from '../../../../hooks/useStageOrientation';
import '../../../../styles/composeChrome.css';
import './mobileStageChrome.css';
import './playerStageTransition.css';
import '../../../../styles/mobileGlass.css';

// src/components/app/overlays/mobile-stage/MobileStageChrome.tsx
// Main-display chrome only: reuse the existing playback/seek actions and MotionValue clock.
export { resolveMobileStagePalette };

export default function MobileStageChrome({
    chrome,
    controls,
}: {
    chrome: NonNullable<AppOverlaysModel['mobileStage']>;
    controls: AppOverlaysModel['floatingControls'];
}) {
    const { t } = useTranslation();
    const [menuOpen, setMenuOpen] = useState(false);
    // 关闭动画哨兵：menuOpen 翻 false 后菜单还挂着播 120ms 退场，播完才摘除。
    const [menuRendered, setMenuRendered] = useState(false);
    useEffect(() => {
        if (menuOpen) setMenuRendered(true);
    }, [menuOpen]);
    const closeMenu = useCallback(() => setMenuOpen(false), []);
    const stageTransition = usePlayerViewModeStore(state => state.stageTransition);
    const preparingStage = usePlayerViewModeStore(state => state.preparingStage);
    const visibleLyricStage = useVisibleLyricStage();
    const orientation = useStageOrientation(visibleLyricStage);
    useEffect(() => {
        if (orientation.error) setStatusMessage({ type: 'error', text: orientation.error });
    }, [orientation.error]);
    const panelOpen = useAppViewStore((state) => state.isPanelOpen);
    const stageRef = useRef<HTMLDivElement>(null);
    const playerRef = useRef<HTMLElement>(null);
    const hidden = preparingStage || panelOpen || (chrome.hidden && !menuOpen);
    useEffect(scheduleSettingsWarmup,[]);

    useMobileStageSubtitleClearance(stageRef, !!controls && !controls.hideControlBar);
    useEffect(() => { stageControlHold('stage-menu', menuRendered); return () => stageControlHold('stage-menu', false); }, [menuRendered]);
    const openQueue = () => {
        // Android 上队列只有 Compose 这一份；打不开（非原生环境）才退回旧面板。
        void openNativeQueueSheet().then(handled => {
            if (handled) return;
            const state = useAppViewStore.getState();
            state.setPanelTab('queue');
            state.setIsPanelOpen(true);
        });
    };
    const { bg, ink, rawAccent, accent, lightBackground, backdropColor } = resolveMobileStagePalette(controls);
    const stagePreference = useVisualizerSettingsStore(s => s.visualizerMode);
    const displaySong = usePlaybackStore(selectDisplaySong);
    const scene = useFrontStageMode(displaySong, stagePreference);
    const nightSky = useVisualizerSettingsStore(s => !s.hanabiTuning.textOnly && s.hanabiTuning.sky >= .5);
    const windowScene = useVisualizerSettingsStore(s => s.nebbiaTuning.behind);
    const vignette = useVisualizerSettingsStore(s => s.visualizerBackgroundMode === 'common' && !s.disableVisualizerVignette);
    const edges = React.useMemo(() => resolveStageEdgeColors(controls?.theme, backdropColor, scene, nightSky, windowScene, vignette),
        [controls?.theme, backdropColor, scene, nightSky, windowScene, vignette]);
    const style = {
        '--mps-ink': ink,
        '--mps-muted': colorWithAlpha(ink, 0.65),
        '--mps-glass': mixColors('#111a16', bg, 0.22, lightBackground ? 0.7 : 0.56),
        '--mps-border': colorWithAlpha(ink, 0.15),
        '--mps-track': colorWithAlpha(ink, 0.18),
        '--mps-accent': rawAccent,
        '--mps-mint': rawAccent,
    } as React.CSSProperties;
    const disabled = !controls || !!controls.controlsDisabled;
    const song = usePlaybackStore(s=>s.currentSong);
    const reducedMotion = useReducedMotionFor('uiMicroMotion');
    // Native controls receive the same discrete direction as the WebView stage.
    const moving = stageTransition !== 'idle';
    // The same resolver the minimal page's single mode button uses — one name for the pair of
    // booleans, so the two views cannot show different modes for the same state.
    const mode = resolvePlaybackMode(controls?.shuffleEnabled, controls?.loopMode);
    const loop = playbackModeLegacyToken(mode);
    const nativeHeader=PREHIDE_COMPOSE_CHROME && !!controls && !controls.hideControlBar;
    const compose = useComposeChrome(playerRef,'stage',!preparingStage&&!!controls&&!controls.hideControlBar&&(PREHIDE_COMPOSE_CHROME||!hidden),{
        ...(nativeHeader?{title:chrome.song?.title||t('mobileLibrary.nothingPlaying'),artist:chrome.song?.artist||t('mobileLibrary.chooseMusic'),cover:chrome.song?.coverUrl||''}:{}),
        controlsHidden:hidden||!!controls?.hideControlBar,
        playerTransition:stageTransition,playing:controls?.playerState===PlayerState.PLAYING,disabled:disabled||moving,duration:controls?.duration||0,
        trackKey:song?getPlaybackSongKey(song):'',canNext:!!controls?.trackNavigation?.canNext,canPrevious:!!controls?.trackNavigation?.canPrev,
        loop,light:lightBackground,backdropColor,accent,ink,reducedMotion,labels:{...edges,nativeHeader:nativeHeader?'1':'0',collapse:t('mobileStage.back'),
        rotate:t(orientation.landscape?'mobileStage.restoreOrientation':'mobileStage.landscape'),
        landscape:orientation.landscape?'1':'0',pending:orientation.pending?'1':'0',
        like:t(controls?.slotContext.isLiked?'mobileStage.unlike':'mobileStage.like'),liked:controls?.slotContext.isLiked?'1':'0',
        likeDisabled:controls?.slotContext.likeDisabled?'1':'0',more:t('mobileStage.more'),play:t('mobileLibrary.play'),pause:t('mobileLibrary.pause'),queue:t('mobileStage.queue'),seek:t('mobileStage.seek'),loop:t('mobileStage.loop'),loopValue:t(playbackModeLabelKey(mode)),
        previous:controls?.trackNavigation?.prevLabel||t('ui.previousTrack'),next:controls?.trackNavigation?.nextLabel||t('ui.nextTrack')},
    },{collapseStage:chrome.onBack,stageRotate:()=>{closeMenu();void orientation.toggle()},
        stageLike:()=>controls?.slotContext.onLike(),stageMore:()=>setMenuOpen(value=>!value),
        toggle:controls?.onTogglePlay,previous:controls?.trackNavigation?.onPrev,next:controls?.trackNavigation?.onNext,loop:controls?.onToggleLoop,queue:openQueue,seek:controls?.onSeek},controls?.currentTime);
    useMobileGlass(playerRef,!compose&&!hidden&&!!controls&&!controls.hideControlBar);
    return (
        <div
            ref={stageRef}
            className="mobile-player-stage"
            style={style}
            data-testid="mobile-stage-chrome"
            data-hidden={hidden || undefined}
            data-stage-landscape={orientation.landscape || undefined}
            data-stage-motion={preparingStage || stageTransition === 'idle' ? undefined : stageTransition}
            inert={moving || undefined}
            onClick={event => { event.stopPropagation(); stageControlActivity(); }}
            onPointerDown={() => stageControlHold('web-controls', true)}
            onPointerUp={() => stageControlHold('web-controls', false)}
            onPointerCancel={() => stageControlHold('web-controls', false)}
        >
            {nativeHeader && menuRendered && <MobileStageMenu nativeAnchor onClose={closeMenu} closing={!menuOpen}
                onClosed={()=>setMenuRendered(false)} lightBackdrop={lightBackground} backdrop={backdropColor} hasFixedQueue machiFramingAvailable={scene === 'machi'}/>}
            {!nativeHeader && <header className="mps-header">
                {/* Collapse, on its own, where the minimal page keeps it. It used to be a chevron
                    laid over the artwork: the same pixels answered "go back" and "that is the
                    sleeve", the cover could not be shown whole, and the gesture the listener had
                    just learned on the minimal page was not there. Three separate things now —
                    arrow, sleeve, titles — on the same 44dp target the minimal bar uses. */}
                <button
                    type="button"
                    className="mps-icon mps-collapse"
                    aria-label={t('mobileStage.back')}
                    onClick={chrome.onBack}
                    data-testid="stage-collapse"
                >
                    <ChevronDown size={23} strokeWidth={1.8} />
                </button>
                <span className="mps-art" aria-hidden="true">
                    <Music2 size={23} />
                    {chrome.song?.coverUrl && (
                        <img
                            key={chrome.song.coverUrl}
                            src={chrome.song.coverUrl}
                            alt=""
                            onError={(event) => {
                                event.currentTarget.hidden = true;
                            }}
                        />
                    )}
                </span>
                <div className="mps-song">
                    <strong>{chrome.song?.title || t('mobileLibrary.nothingPlaying')}</strong>
                    <span>{chrome.song?.artist || t('mobileLibrary.chooseMusic')}</span>
                </div>
                <button
                    className="mps-icon"
                    type="button"
                    aria-label={t(orientation.landscape ? 'mobileStage.restoreOrientation' : 'mobileStage.landscape')}
                    aria-pressed={orientation.landscape}
                    disabled={orientation.pending}
                    data-testid="stage-orientation"
                    onClick={() => { closeMenu(); void orientation.toggle(); }}
                >
                    {orientation.landscape ? <RectangleVertical size={21} /> : <RectangleHorizontal size={21} />}
                </button>
                <button
                    className="mps-icon mps-like"
                    aria-label={t(controls?.slotContext.isLiked ? 'mobileStage.unlike' : 'mobileStage.like')}
                    aria-pressed={controls?.slotContext.isLiked || undefined}
                    disabled={!controls || controls.slotContext.likeDisabled}
                    onClick={() => controls?.slotContext.onLike()}
                >
                    <Heart size={21} fill={controls?.slotContext.isLiked ? 'currentColor' : 'none'} />
                </button>
                <button
                    className="mps-icon"
                    data-mps-more="true"
                    aria-label={t('mobileStage.more')}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    onClick={() => setMenuOpen((value) => !value)}
                >
                    <MoreHorizontal size={23} />
                </button>
                {menuRendered && (
                    <MobileStageMenu
                        backdrop={backdropColor}
                        lightBackdrop={lightBackground}
                        closing={!menuOpen}
                        onClosed={() => setMenuRendered(false)}
                        onClose={closeMenu}
                        hasFixedQueue={Boolean(controls && !controls.hideControlBar)}
                        machiFramingAvailable={scene === 'machi'}
                    />
                )}
            </header>}
            {controls && !controls.hideControlBar && (
                <section ref={playerRef} className="mps-player" style={compose?{height:96,boxSizing:"border-box"}:undefined} aria-label={t('mobileStage.playback')}>
                    {!compose && <>
                    <div className="mps-transport">
                        <button
                            className="mps-secondary"
                            aria-label={t('mobileStage.loop')}
                            aria-pressed={mode !== 'order'}
                            data-mode={mode}
                            disabled={disabled}
                            onClick={controls.onToggleLoop}
                        >
                            <PlaybackModeIcon mode={mode} size={21} />
                            <span>{t(playbackModeLabelKey(mode))}</span>
                        </button>
                        <div className="mps-main-transport">
                            <button
                                className="mps-icon"
                                aria-label={controls.trackNavigation?.prevLabel || t('ui.previousTrack')}
                                disabled={disabled || !controls.trackNavigation?.canPrev}
                                onClick={controls.trackNavigation?.onPrev}
                            >
                                <PlayerControlIcon kind="previous" size={25} />
                            </button>
                            <button
                                className="mps-toggle"
                                aria-label={t(
                                    controls.playerState === PlayerState.PLAYING
                                        ? 'mobileLibrary.pause'
                                        : 'mobileLibrary.play'
                                )}
                                disabled={disabled || !controls.canTogglePlay}
                                onClick={controls.onTogglePlay}
                            >
                                {controls.playerState === PlayerState.PLAYING ? (
                                    <PlayerControlIcon kind="pause" size={28} />
                                ) : (
                                    <PlayerControlIcon kind="play" size={28} />
                                )}
                            </button>
                            <button
                                className="mps-icon"
                                aria-label={controls.trackNavigation?.nextLabel || t('ui.nextTrack')}
                                disabled={disabled || !controls.trackNavigation?.canNext}
                                onClick={controls.trackNavigation?.onNext}
                            >
                                <PlayerControlIcon kind="next" size={25} />
                            </button>
                        </div>
                        <button
                            className="mps-secondary"
                            aria-label={t('mobileLibrary.queue')}
                            onClick={openQueue}
                        >
                            <PlayerControlIcon kind="queue" size={22} />
                            <span>{t('mobileStage.queue')}</span>
                        </button>
                    </div>
                    <div className="mps-progress">
                        <ProgressBar
                            renderActive={!compose}
                            currentTime={controls.currentTime}
                            duration={controls.duration}
                            onSeek={controls.onSeek}
                            primaryColor={accent}
                            secondaryColor={ink}
                            trackColor={colorWithAlpha(ink, 0.18)}
                            disabled={disabled || controls.duration <= 0}
                            ariaLabel={t('mobileStage.seek')}
                        />
                    </div>
                    </>}
                </section>
            )}
        </div>
    );
}
