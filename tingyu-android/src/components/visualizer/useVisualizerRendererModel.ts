import { machiFrontInteractionAllowed } from './machi/interactionContext';
import { useVisibleCoverArtwork } from '../../hooks/useVisibleCoverArtwork';
import { useMemo, useSyncExternalStore } from 'react';
import { smartSongKey } from '../../services/smartStageRuntime';
import type { OutputIdentity } from '../../services/playbackOutputIdentity';
import { getMatchingStageProOutput, reportFrontStageMusic, useStageProRuntimeDocument } from '../../services/stageProRuntimeBridge';
import { getDevicePerformanceTier, getStageQualityRevision, subscribeStageQuality } from '../../utils/stageQualityRuntime';
import { getStagePowerPolicy } from '../../utils/stagePowerPolicy';
import type { StageMusicBinding } from './stageMusicSignal';
import { applyStageProTuning, stageProModulation } from './stageProVisual';
import { useStageIdleWarmup } from '../../hooks/useStageIdleWarmup';
import { useShallow } from 'zustand/react/shallow';
import { PlayerState, type Theme, type VisualizerMode } from '../../types';
import type { VisualizerBackgroundConfig } from './backgrounds/definition';
import { audioBands, audioPower, currentTime, lyricCurrentTime } from '../../stores/motionSignals';
import { useAppViewStore } from '../../stores/useAppViewStore';
import { useAppChromeStore } from '../../stores/useAppChromeStore';
import { useSettingsModalStore } from '../../stores/useSettingsModalStore';
import { useThemeSettingsStore } from '../../stores/useThemeSettingsStore';
import { useTypographySettingsStore } from '../../stores/useTypographySettingsStore';
import { usePlayerChromeSettingsStore } from '../../stores/usePlayerChromeSettingsStore';
import { useVisualizerSettingsStore } from '../../stores/useVisualizerSettingsStore';
import { useVisualizerAssetStore } from '../../stores/useVisualizerAssetStore';
import { useStageSettingsStore } from '../../stores/useStageSettingsStore';
import { resolveMainWindowVisualizerMode } from '../../utils/obsBrowserSource';
import {
    selectDisplayCoverUrl,
    selectDisplayLyrics,
    selectDisplayPlayerState,
    selectDisplaySong,
    usePlaybackStore,
} from '../../stores/usePlaybackStore';
import { getSongAlbumLabel, getSongArtistLabel } from '../../services/onlineMusic/songMetadata';
import { useVisualizerBackgroundConfig } from './useVisualizerBackgroundConfig';
import { useVisualizerTunings } from './useVisualizerTunings';
import { NO_LYRIC_LINES } from '../../utils/lyrics/noLyricLines';
import { selectLibraryPlayerBackdrop, useLibraryPlayerOcclusionStore } from '../../stores/useLibraryPlayerOcclusionStore';
import { resolveVisualizerShowText } from '../app/presentation/playerVisualizerBackdrop';

const NO_STAGE_PRO_SUBSCRIPTION = () => () => {};
// Spectrum follows the heard Media3 timeline, not the separately calibrated lyric clock.
const frontPositionMs = () => currentTime.get() * 1000;

// src/components/visualizer/useVisualizerRendererModel.ts
//
// Assembles VisualizerRenderer's props. This was 47 of them written out in App.tsx's JSX, plus the
// memos that fed them.
//
// VisualizerRenderer itself stays a plain props component on purpose: the same visualizers render
// inside VisPlayground, the Theme Park preview and the OBS browser source, and none of those hosts
// has this app's stores to subscribe to. The subscription boundary is this file, not deeper.

/** What only App.tsx can supply: the theme bundle it derives, and the flags it computes. */
type VisualizerRendererModelDeps = {
    /** Built from `appStyle` + the active theme, which are not store state. */
    theme: Theme;
    subtitleTheme: Theme;
    /** The displayed song's id; visualizers infer "song changed" from it. */
    seed: string | number | undefined;
    frontStageMode: VisualizerMode;
    frontStageIdentity?: OutputIdentity;
    disableFrontStagePro?: boolean;
    /** Rendering into the OBS browser source instead of the window: freeze to a still (unless the user keeps the animation). */
    isObsBrowserSourceRendering: boolean;
    shouldPauseVisualizerBackground: boolean;
    hideTranslationSubtitle: boolean;
    isPlayerPageTransparent: boolean;
    onLyricLineSeek: (index: number) => void;
    onBack: () => void;
};

export const useVisualizerRendererModel = ({
    theme,
    subtitleTheme,
    seed,
    frontStageMode: visualizerMode,
    frontStageIdentity,
    disableFrontStagePro,
    isObsBrowserSourceRendering,
    shouldPauseVisualizerBackground,
    hideTranslationSubtitle,
    isPlayerPageTransparent,
    onLyricLineSeek,
    onBack,
}: VisualizerRendererModelDeps) => {
    const baseMode = useVisualizerSettingsStore(state => state.visualizerMode);
    const currentView = useAppViewStore(state => state.view);
    const isPanelOpen = useAppViewStore(state => state.isPanelOpen);
    const isPlayerChromeHidden = useAppChromeStore(state => state.isPlayerChromeHidden);
    const onPlayerPanelGuideHotspotChange = useAppChromeStore(state => state.setIsPlayerPanelGuideHotspotActive);
    const isSettingsModalOpen = useSettingsModalStore(state => state.settingsModalState.isOpen);
    const isSettingsSubviewOpen = useSettingsModalStore(state => state.isSubSettingsViewOpen);
    // 首页墙后面透出来的 visualizer 要不要画歌词（bravais「墙后的画面」，stage 经契约报告；没有 stage 时为 false）。
    const backdropLyrics = useLibraryPlayerOcclusionStore(state => selectLibraryPlayerBackdrop(state).lyrics);
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);
    const staticMode = useThemeSettingsStore(state => state.staticMode);
    const alwaysShowPlayerBackButton = usePlayerChromeSettingsStore(state => state.alwaysShowPlayerBackButton);
    useStageIdleWarmup(visualizerMode);
    const obsKeepMainWindowAnimation = useStageSettingsStore(state => state.obsKeepMainWindowAnimation);
    const visualizerOpacity = useVisualizerSettingsStore(state => state.visualizerOpacity);
    const disableGeometricBackground = useVisualizerSettingsStore(state => state.disableVisualizerGeometricBackground);
    const onMonetTuningChange = useVisualizerSettingsStore(state => state.handleSetMonetTuning);
    const onMachiTuningChange = useVisualizerSettingsStore(state => state.handleSetMachiTuning);
    const typography = useTypographySettingsStore(useShallow(state => ({
        lyricsFontScale: state.lyricsFontScale,
        subtitleFontScale: state.subtitleFontScale,
        subtitleOverlayOpacity: state.subtitleOverlayOpacity,
        subtitleOverlayBackground: state.subtitleOverlayBackground,
        subtitleUpcomingLyricsBlur: state.subtitleUpcomingLyricsBlur,
        showHarmonySubtitle: state.showHarmonySubtitle,
        harmonySubtitleBackground: state.harmonySubtitleBackground,
        showSubtitleTranslation: state.showSubtitleTranslation,
        subtitleContentMode: state.subtitleContentMode,
        subtitleOverlayLayout: state.subtitleOverlayLayout,
    })));
    const assets = useVisualizerAssetStore(useShallow(state => ({
        cappellaCustomEmojiImages: state.cappellaCustomEmojiImages,
        cappellaCustomAvatarImages: state.cappellaCustomAvatarImages,
        monetPortraitImage: state.monetPortraitImage,
    })));
    const currentLineIndex = usePlaybackStore(state => state.currentLineIndex);
    // The held picture throughout: song, lyrics, cover and transport must describe one track for the
    // whole length of a blend.
    const displaySong = usePlaybackStore(selectDisplaySong);
    const displayLyrics = usePlaybackStore(selectDisplayLyrics);
    const fallbackCoverUrl = usePlaybackStore(selectDisplayCoverUrl);
    const displayPlayerState = usePlaybackStore(selectDisplayPlayerState);
    const backgroundConfig = useVisualizerBackgroundConfig();
    const stageArtworkVisible=currentView==='player'&&!isObsBrowserSourceRendering&&!isSettingsModalOpen
        &&(['monet','nomand'].includes(backgroundConfig.mode??'')||['monet','pendolo'].includes(visualizerMode));
    const displayCoverUrl=useVisibleCoverArtwork(fallbackCoverUrl,displaySong,stageArtworkVisible,'stage');
    const baseTunings = useVisualizerTunings();
    const trackId = isObsBrowserSourceRendering || disableFrontStagePro ? null : smartSongKey(displaySong);
    const held = usePlaybackStore(state => state.transitionDisplay !== null);
    const stagePro = useStageProRuntimeDocument(state => getMatchingStageProOutput(state.document, trackId, held ? state.previousFront : undefined, frontStageIdentity));
    const expectsAutomaticStage = useStageProRuntimeDocument(({ document }) => {
        const front = document?.screens?.front;
        return document?.entitled === true && document.installed && front?.configured === true
            && (front.mode === 'smart' || front.mode === 'random');
    });
    useSyncExternalStore(stagePro ? subscribeStageQuality : NO_STAGE_PRO_SUBSCRIPTION, getStageQualityRevision, getStageQualityRevision);
    const limited = getDevicePerformanceTier() === 'low' || getStagePowerPolicy().mode !== 'NORMAL';
    const proParams = stagePro?.stage === visualizerMode ? stagePro.params : undefined;
    const visualizerTunings = useMemo(() => applyStageProTuning(visualizerMode, baseTunings, proParams, limited), [visualizerMode, baseTunings, proParams, limited]);
    const proModulation = useMemo(() => stageProModulation(visualizerMode, proParams, limited), [visualizerMode, proParams, limited]);

    const stageMusicBinding = useMemo<StageMusicBinding | undefined>(() => stagePro?.rhythm && stagePro.musicSupported !== false
        && visualizerMode !== 'still' && stagePro.stage === visualizerMode
        && currentView === 'player' && !held && !staticMode && !isSettingsModalOpen && !isSettingsSubviewOpen
        ? { screen: 'front', receipt: stagePro, limited, mediaPositionMs: frontPositionMs, report: reportFrontStageMusic } : undefined,
    [stagePro, visualizerMode, currentView, held, staticMode, limited, isSettingsModalOpen, isSettingsSubviewOpen]);

    const songArtist = useMemo(
        () => (displaySong ? getSongArtistLabel(displaySong) || null : null),
        [displaySong],
    );
    const songAlbum = useMemo(
        () => (displaySong ? getSongAlbumLabel(displaySong) || null : null),
        [displaySong],
    );

    const background = useMemo<VisualizerBackgroundConfig>(() => ({
        ...backgroundConfig,
        transparent: isPlayerPageTransparent,
        common: {
            ...backgroundConfig.common,
            // A settings subview covers the geometry anyway, and drawing it under an opaque panel
            // is the one place the cost buys nothing.
            disableGeometricBackground: disableGeometricBackground || isSettingsSubviewOpen,
        },
    }), [backgroundConfig, isPlayerPageTransparent, disableGeometricBackground, isSettingsSubviewOpen]);

    const mode: VisualizerMode = resolveMainWindowVisualizerMode(visualizerMode, isObsBrowserSourceRendering, obsKeepMainWindowAnimation);

    const stageHandoffEnabled = currentView === 'player' && !held && !staticMode
        && !isSettingsModalOpen && !isSettingsSubviewOpen && !isObsBrowserSourceRendering;
    return {
        mode, baseMode, baseTunings, stageHandoffEnabled,
        frontShow: !held && mode === stagePro?.stage ? stagePro : undefined,
        // State can describe the new audible song before native publishes that song's choice.
        // Keep the proven old style only during this bounded automatic-selection gap.
        waitingForDecision: stageHandoffEnabled && expectsAutomaticStage && !!trackId && !stagePro,
        currentTime: lyricCurrentTime,
        currentLineIndex,
        lines: displayLyrics?.lines || NO_LYRIC_LINES,
        theme,
        subtitleTheme,
        isDaylight,
        audioPower,
        audioBands,
        songTitle: displaySong?.name,
        songArtist,
        songAlbum,
        coverUrl: displayCoverUrl,
        showText: resolveVisualizerShowText({ currentView, isSettingsModalOpen, isPanelOpen, backdropLyrics }),
        seed,
        staticMode,
        backgroundStaticMode: shouldPauseVisualizerBackground
            || (
                background.mode === 'latent'
                && background.latent?.tuning?.dynamicOnlyInPlayer
                && currentView !== 'player'
            ),
        paused: displayPlayerState !== PlayerState.PLAYING,
        visualizerOpacity,
        background,
        ...typography,
        isPlayerChromeHidden,
        hideTranslationSubtitle,
        visualizerTunings,
        stageProModulation: proModulation,
        stageMusicBinding,
        onMonetTuningChange,
        onMachiTuningChange,
        machiPersist: true,
        machiInteractive: machiFrontInteractionAllowed({view:currentView,settingsOpen:isSettingsModalOpen,
            settingsSubview:isSettingsSubviewOpen,playerPanel:isPanelOpen,external:isObsBrowserSourceRendering}),
        ...assets,
        // Only these two read a click on a lyric line; the rest have no line hit-testing at all.
        onLyricLineSeek: ['monet', 'pendolo'].includes(visualizerMode) ? onLyricLineSeek : undefined,
        onBack,
        isPanelOpen,
        alwaysShowBackButton: alwaysShowPlayerBackButton || isPanelOpen,
        onPlayerPanelGuideHotspotChange,
    };
};
