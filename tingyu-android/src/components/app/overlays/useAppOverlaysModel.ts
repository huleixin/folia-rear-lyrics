import { useVisibleCoverArtwork } from '../../../hooks/useVisibleCoverArtwork';
import { useMemo } from 'react';
import { resolvePlayerChromeHidden, useAndroidMobilePlayerStage } from '../../../hooks/useAndroidMobilePlayerStage';
import { useStageControlVisibility } from '../../../hooks/useStageControlVisibility';
import { usePlayerViewModeStore, isStageSurface } from '../../../stores/usePlayerViewModeStore';
import { PlayerState } from '../../../types';
import { currentTime, lyricCurrentTime } from '../../../stores/motionSignals';
import { useAppViewStore } from '../../../stores/useAppViewStore';
import { useAppChromeStore } from '../../../stores/useAppChromeStore';
import { useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';
import { useThemeSettingsStore } from '../../../stores/useThemeSettingsStore';
import { useStageSettingsStore } from '../../../stores/useStageSettingsStore';
import { usePlayerChromeSettingsStore } from '../../../stores/usePlayerChromeSettingsStore';
import { useAndroidLayoutSettingsStore } from '../../../stores/useAndroidLayoutSettingsStore';
import { useImmersiveChromeStore } from '../../../stores/useImmersiveChromeStore';
import { useImmersiveChromeReveal } from '../../../hooks/useImmersiveChromeReveal';
import { useActiveLibrarySuiteId } from '../../../library/app/librarySuiteChoice';
import { useSettingsSystemBarsVisibility } from '../../../hooks/useSettingsSystemBarsVisibility';
import { useSettingsModalStore } from '../../../stores/useSettingsModalStore';
import { useTranslation } from 'react-i18next';
import { useAudioSettingsStore } from '../../../stores/useAudioSettingsStore';
import {
    selectDisplayCoverUrl,
    selectDisplayDuration,
    selectDisplayLyrics,
    selectDisplayPlayerState,
    selectDisplaySong,
    usePlaybackStore,
} from '../../../stores/usePlaybackStore';
import { resolveLikeAvailability } from '../../../utils/playerLikeAvailability';
import { buildAppOverlaysModel, type AppOverlaysDeps, type AppOverlaysModel } from './buildAppOverlaysModel';

// src/components/app/overlays/useAppOverlaysModel.ts

const MEMORY_MONITOR_SHORTCUT_LABEL = 'Alt+Shift+M';

/**
 * The overlay model with everything this file can reach on its own already filled in.
 *
 * Store reads, the two motion signals and the five translated labels used to be 25 entries in
 * App.tsx's argument list plus 25 more in its dependency array - and adding one overlay field meant
 * editing App.tsx, the params type and the mapping below. Now a store-backed field is this file
 * alone.
 */
export const useAppOverlaysModel = (deps: AppOverlaysDeps): AppOverlaysModel => {
    const { t } = useTranslation();
    const currentView = useAppViewStore(state => state.view);
    const activeLibrarySuiteId = useActiveLibrarySuiteId();
    const shuffleEnabled = useAudioSettingsStore(state => state.shuffleEnabled);
    const isAndroidMobileStage = useAndroidMobilePlayerStage();
    const stageSurface = usePlayerViewModeStore(s => isStageSurface(s.mode, s.detour) && s.stageTransition !== 'to-minimal');
    const panelOpen = useAppViewStore(s => s.isPanelOpen);
    const livePlayerState = usePlaybackStore(s => s.playerState);
    const pendingSongKey = usePlaybackStore(s => s.pendingSongKey);
    const isPlayerChromeHidden = useAppChromeStore(state => state.isPlayerChromeHidden);
    const immersiveModeEnabled = useAndroidLayoutSettingsStore(state => state.immersiveModeEnabled);
    const autoHidePlayerChrome = usePlayerChromeSettingsStore(state => state.autoHidePlayerChrome);
    const immersiveChromeHidden = useImmersiveChromeStore(state => state.immersiveChromeHidden);
    const isDevDebugOverlayVisible = useAppChromeStore(state => state.isDevDebugOverlayVisible);
    const isMemoryMonitorVisible = useAppChromeStore(state => state.isMemoryMonitorVisible);
    const isSearchOpen = useSearchNavigationStore(state => state.isSearchOpen);
    const isDaylight = useThemeSettingsStore(state => state.isDaylight);
    const stageTrackPillMode = useStageSettingsStore(state => state.stageTrackPillMode);
    const stageTrackPillTimeoutSec = useStageSettingsStore(state => state.stageTrackPillTimeoutSec);
    const playerControlSlotPrimary = usePlayerChromeSettingsStore(state => state.playerControlSlotPrimary);
    const playerControlSlotSecondary = usePlayerChromeSettingsStore(state => state.playerControlSlotSecondary);
    const handleSetPlayerBottomBarOffset = usePlayerChromeSettingsStore(state => state.handleSetPlayerBottomBarOffset);
    const audioSrc = usePlaybackStore(state => state.audioSrc);
    const playQueue = usePlaybackStore(state => state.playQueue);
    const isFmMode = usePlaybackStore(state => state.isFmMode);
    const activePlaybackContext = usePlaybackStore(state => state.activePlaybackContext);
    // The held picture, not the live one: a blend keeps song, lyrics, duration and cover describing
    // the same track for its whole length. See the note on `coverUrl` above.
    const displaySong = usePlaybackStore(selectDisplaySong);
    const displayLyrics = usePlaybackStore(selectDisplayLyrics);
    const fallbackCoverUrl = usePlaybackStore(selectDisplayCoverUrl);
    const displayCoverUrl = useVisibleCoverArtwork(fallbackCoverUrl,displaySong,currentView === 'player' && !isAndroidMobileStage,'player');
    const displayDuration = usePlaybackStore(selectDisplayDuration);
    const displayPlayerState = usePlaybackStore(selectDisplayPlayerState);
    const playerControlSlotContext = useMemo(() => ({
        onShuffle: deps.shuffleQueue,
        canShuffle: !isFmMode && playQueue.length > 1,
        onLike: deps.handleLike,
        isLiked: deps.isDisplaySongLiked,
        likeDisabled: resolveLikeAvailability(
            displaySong,
            deps.isNowPlayingControlDisabled,
            activePlaybackContext === 'stage',
        ).disabled,
        invokeCommandById: deps.invokeCommandById,
        canInvokeCommandById: deps.canInvokeCommandById,
    }), [
        activePlaybackContext,
        deps.canInvokeCommandById,
        deps.handleLike,
        deps.invokeCommandById,
        deps.isDisplaySongLiked,
        deps.isNowPlayingControlDisabled,
        deps.shuffleQueue,
        displaySong,
        isFmMode,
        playQueue.length,
    ]);

    // Desktop keeps its existing reveal policy; Android stage has one five-second owner.
    const settingsOpen = useSettingsModalStore(state => state.settingsModalState.isOpen);
    const onSystemBarsVisible = useSettingsSystemBarsVisibility(settingsOpen);
    useImmersiveChromeReveal({
        suspended: isAndroidMobileStage,
        immersiveEnabled: immersiveModeEnabled,
        isPlayerView: currentView === 'player',
        // The compact Android stage owns its reveal timer so header and transport hide together,
        // regardless of the desktop player's auto-hide preference.
        autoHidePlayerChrome: isAndroidMobileStage ? false : autoHidePlayerChrome,
        startHidden: !isAndroidMobileStage,
        onSystemBarsVisible,
    });
    useStageControlVisibility({
        enabled: isAndroidMobileStage, active: isAndroidMobileStage && stageSurface,
        smart: immersiveModeEnabled, playing: livePlayerState === PlayerState.PLAYING,
        paused: livePlayerState === PlayerState.PAUSED,
        preparing: !!deps.playbackPreparing || !!pendingSongKey || (livePlayerState === PlayerState.IDLE && !!audioSrc),
        blocked: settingsOpen || panelOpen, onSystemBarsVisible,
    });

    // 全沉浸模式只在播放视图生效：强制收起控制条、命令面板按钮与右侧齿轮/面板按钮。
    // 歌单、歌曲浏览等界面保持原样，不会因为全沉浸而少掉浏览控件。
    const immersivePlayerChromeHidden = immersiveModeEnabled
        && (isAndroidMobileStage ? stageSurface : currentView === 'player')
        && immersiveChromeHidden;
    const effectivePlayerChromeHidden = resolvePlayerChromeHidden(isAndroidMobileStage, isPlayerChromeHidden, immersivePlayerChromeHidden);

    return useMemo(() => buildAppOverlaysModel({
        ...deps,
        // Android stage has exactly two visibility modes; the desktop's legacy permanent-hide
        // preference cannot remove its only transport controls.
        shouldHidePlayerProgressBar: isAndroidMobileStage && stageSurface ? false : deps.shouldHidePlayerProgressBar,
        currentView,
        isSearchOpen,
        isDaylight,
        isDevDebugOverlayVisible,
        isMemoryMonitorVisible,
        memoryMonitorShortcutLabel: MEMORY_MONITOR_SHORTCUT_LABEL,
        currentTime,
        lyricCurrentTime,
        currentSong: displaySong,
        playerState: displayPlayerState,
        duration: displayDuration,
        audioSrc,
        lyrics: displayLyrics,
        activePlaybackContext,
        isPlayerChromeHidden: effectivePlayerChromeHidden,
        shuffleEnabled: shuffleEnabled && activePlaybackContext !== 'stage' && !isFmMode,
        toggleLoop: activeLibrarySuiteId === 'mobile' && activePlaybackContext !== 'stage' && !isFmMode
            ? useAudioSettingsStore.getState().handleTogglePlaybackMode : deps.toggleLoop,
        immersivePlayerChromeHidden,
        playQueue,
        isFmMode,
        coverUrl: displayCoverUrl,
        stageTrackPillMode,
        stageTrackPillTimeoutSec,
        noTrackText: t('ui.noTrack'),
        prevTrackLabel: t('ui.previousTrack'),
        nextTrackLabel: t('ui.nextTrack'),
        stageTrackPillOpenPlayerLabel: t('ui.stageTrackPillOpenPlayer'),
        stageTrackPillOpenSongCardLabel: t('ui.stageTrackPillOpenSongCard'),
        stageTrackPillFocusLatticeLabel: t('home.latticeFocusCurrent'),
        playerControlSlotPrimary,
        playerControlSlotSecondary,
        playerControlSlotContext,
        onCommitPlayerBottomBarOffset: handleSetPlayerBottomBarOffset,
        // Spread rather than `deps`: the caller passes an object literal, so depending on the object
        // itself would rebuild this on every render and defeat the memo entirely. The key set is
        // fixed by the call site, so the array keeps a constant length.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), [
        ...Object.values(deps),
        shuffleEnabled,
        activeLibrarySuiteId,
        currentView,
        isSearchOpen,
        isDaylight,
        isDevDebugOverlayVisible,
        isMemoryMonitorVisible,
        displaySong,
        displayPlayerState,
        displayDuration,
        audioSrc,
        displayLyrics,
        activePlaybackContext,
        autoHidePlayerChrome,
        immersiveChromeHidden,
        effectivePlayerChromeHidden,
        immersivePlayerChromeHidden,
        isAndroidMobileStage,
        stageSurface,
        playQueue,
        isFmMode,
        displayCoverUrl,
        stageTrackPillMode,
        stageTrackPillTimeoutSec,
        playerControlSlotPrimary,
        playerControlSlotSecondary,
        playerControlSlotContext,
        handleSetPlayerBottomBarOffset,
        t,
    ]);
};
