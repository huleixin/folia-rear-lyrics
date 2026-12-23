import {useSleepTimerStore} from '../../../stores/useSleepTimerStore';
import React, { useRef, useSyncExternalStore } from 'react';
import PlayerControlIcon from '../../../components/app/icons/PlayerControlIcon';
import { useTranslation } from 'react-i18next';
import type { LibrarySuiteStageProps } from '../../core/contracts/suite';
import {
    usePlaybackStore,
    selectDisplaySong,
    selectDisplayCoverUrl,
    selectDisplayPlayerState,
} from '../../../stores/usePlaybackStore';
import { PlayerState } from '../../../types';
import { getSongArtistLabel } from '../../../services/onlineMusic/songMetadata';
import MobileArtwork from './MobileArtwork';
import { useMobileGlass } from '../../../hooks/useMobileGlass';
import { openNativeQueueSheet } from '../../../services/nativeMinimalQueue';
import { useAppViewStore } from '../../../stores/useAppViewStore';
import { useMiniPlayerSwipe } from './useMiniPlayerSwipe';
import MiniPlayerProgress from './MiniPlayerProgress';
import { currentTime } from '../../../stores/motionSignals';
import { getPlaybackSongKey, getPlaybackSourceRef } from '../../../utils/appPlaybackGuards';
import { selectDisplayDuration } from '../../../stores/usePlaybackStore';
import { useComposeChrome } from '../../../hooks/useComposeChrome';
import { useNativeChromeCover } from '../../../hooks/useNativeChromeCover';
import { recoveryReady } from '../../../services/playbackRecoverySnapshot';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { useSettingsModalStore } from '../../../stores/useSettingsModalStore';
import { useAudioSettingsStore } from '../../../stores/useAudioSettingsStore';
import { useAudioToolsStore, QUALITY_LABELS } from '../../../stores/useAudioToolsStore';
import { QualityButton } from '../../../components/audio-tools/AudioToolButtons';
import { PREHIDE_COMPOSE_CHROME } from '../../../services/nativeChrome';
import { confirmedPlaybackSource, playbackSourceLabel, usePlayingAudioFormat } from '../../../services/playingAudioFormat';
import { omni } from '../../../services/onlineMusic/omni';
import { openNativeToolPage } from '../../../services/nativeMinimalTools';

function subscribeRecovery(notify: () => void) {
    window.addEventListener('tingyu-playback-recovery-ready', notify);
    return () => window.removeEventListener('tingyu-playback-recovery-ready', notify);
}

// The outgoing deck or cached artwork can still be visible after currentSong is gone.
// A cleared queue can also have a perfectly valid current song (including radio).
function miniTrackKey(state: ReturnType<typeof usePlaybackStore.getState>) {
    const current = state.currentSong;
    if (!current) return '';
    const id = String(getPlaybackSourceRef(current).mediaId ?? '').trim();
    return !id || id === 'null' || id === 'undefined' ? '' : getPlaybackSongKey(current);
}

// src/library/suites/mobile/MobileMiniPlayer.tsx
// Transport actions stay with the host; gestures and the tiny progress ring never re-render the page.
export default function MobileMiniPlayer({
    onBackToPlayer,
    onTogglePlayback,
    onNextTrack,
    canNextTrack,
    onPreviousTrack,
    canPreviousTrack,
    nextTrackLabel,
    previousTrackLabel,
}: Pick<LibrarySuiteStageProps, 'onBackToPlayer' | 'onTogglePlayback' | 'onNextTrack' | 'canNextTrack' | 'onPreviousTrack' | 'canPreviousTrack' | 'nextTrackLabel' | 'previousTrackLabel'>) {
    const sleepPreferredMinutes=useSleepTimerStore(s=>s.sleepTimerHours*60+s.sleepTimerMinutes||30);
    const { t } = useTranslation();
    const song = usePlaybackStore(selectDisplaySong);
    const cover = usePlaybackStore(selectDisplayCoverUrl);
    const state = usePlaybackStore(selectDisplayPlayerState);
    const url = usePlaybackStore(s => s.audioSrc);
    const sourceLabel = usePlayingAudioFormat(format => playbackSourceLabel(confirmedPlaybackSource(song,url,format),id=>omni.getProviderLabel(id)));
    const glassRef = useRef<HTMLDivElement>(null);

    const trackKey = usePlaybackStore(miniTrackKey);
    const stillCurrent = () => !!trackKey && trackKey === miniTrackKey(usePlaybackStore.getState());
    const toggle = () => { if (stillCurrent()) onTogglePlayback?.(); };
    const next = () => { if (stillCurrent() && canNextTrack) onNextTrack?.(); };
    const previous = () => { if (stillCurrent() && canPreviousTrack) onPreviousTrack?.(); };
    useMiniPlayerSwipe(glassRef, next, previous, !!trackKey && !!canNextTrack, !!trackKey && !!canPreviousTrack);
    const openPlayer = () => {
        if (!stillCurrent() || !onBackToPlayer) return false;
        if(PREHIDE_COMPOSE_CHROME)useSettingsModalStore.getState().closeSettings();
        const result: unknown = onBackToPlayer();
        return result !== false;
    };
    const openQueue = () => {
        void openNativeQueueSheet().then(handled => {
            if (handled) return;
            const view = useAppViewStore.getState(); view.setPanelTab('queue'); view.setIsPanelOpen(true);
        });
    };
    const active = useAppViewStore(s=>s.view==='home'&&!s.isPanelOpen);
    const panelOpen = useAppViewStore(s=>s.isPanelOpen);
    const settingsOpen = useSettingsModalStore(s=>s.settingsModalState.isOpen);
    const settingsRoot = useSettingsModalStore(s=>!s.isSubSettingsViewOpen);
    const duration = usePlaybackStore(selectDisplayDuration);
    const quality = useAudioSettingsStore(s=>s.audioQuality);
    const reducedMotion = useReducedMotionFor('uiMicroMotion');
    // 启动专项（录屏 68710）：重建后 session restore 异步完成前 currentSong 为 null，
    // 此刻发布的迷你包就是「还没有播放音乐」，会顶掉原生缓存的上一会话迷你条。
    // 恢复未完成且当前无歌时暂不发包：原生继续显示缓存迷你条，恢复完成后若确实
    // 无歌再发布空态。恢复必然终止（成功/清空/失败都会 finishRecovery），这个
    // 闸门只是短暂启动窗口，不是固定延迟；暖恢复时 recoveryReady() 恒为 true。
    const recoveryHold = !useSyncExternalStore(subscribeRecovery, recoveryReady, recoveryReady) && !trackKey;
    // 搜索页现在也显示迷你条（2026-11-09）：封面解析不能再看 searchOpen，
    // 否则在搜索页点「下一首」会掉封面。设置页仍不需要。
    const nativeCover = useNativeChromeCover(cover,PREHIDE_COMPOSE_CHROME || (active&&!settingsOpen));
    const compose = useComposeChrome(glassRef,'mini',PREHIDE_COMPOSE_CHROME ? (!panelOpen || settingsOpen&&settingsRoot) : (active&&!settingsOpen),{
        title:song?.name||t('mobileLibrary.nothingPlaying'),artist:song?getSongArtistLabel(song):t('mobileLibrary.chooseMusic'),cover:nativeCover,
        trackKey,playing:!!trackKey&&state===PlayerState.PLAYING,disabled:!trackKey||!onTogglePlayback,
        sleepPreferredMinutes,
        duration,canNext:!!trackKey&&!!canNextTrack,canPrevious:!!trackKey&&!!canPreviousTrack,reducedMotion,ink:'#eef5ef',accent:'#86d8b8',
        labels:{next:nextTrackLabel||t('ui.nextTrack'),previous:previousTrackLabel||t('ui.previousTrack'),play:t('mobileLibrary.play'),pause:t('mobileLibrary.pause'),queue:t('mobileLibrary.queue'),quality:'音质切换',qualityValue:QUALITY_LABELS[quality],source:sourceLabel},
    },{openStage:openPlayer,toggle,next,previous,queue:openQueue,quality:()=>{void openNativeToolPage('quality').then(opened=>{if(!opened)useAudioToolsStore.getState().show();});}},currentTime,recoveryHold);
    useMobileGlass(glassRef,!compose);
    return (
        <div ref={glassRef} className="ml-mini" data-empty={!trackKey || undefined} data-testid="mobile-mini-player">
            {!compose && <>
            <div className="ml-mini-swipe-window">
                <span className="ml-mini-preview" aria-hidden="true">
                    <span data-direction="next">{nextTrackLabel || t('ui.nextTrack')}</span>
                    <span data-direction="previous">{previousTrackLabel || t('ui.previousTrack')}</span>
                </span>
            <button className="ml-mini-track" disabled={!trackKey || !onBackToPlayer} onClick={openPlayer} aria-label={t('mobileLibrary.openStage')}>
                <MobileArtwork scene="mini" src={cover} />
                <span className="ml-mini-copy">
                    <strong>{song?.name || t('mobileLibrary.nothingPlaying')}</strong>
                    <small>{song ? getSongArtistLabel(song) : t('mobileLibrary.chooseMusic')}</small>
                </span>
            </button>
            </div>
            <QualityButton />
            <div className="ml-mini-controls">
                <button
                    className="ml-icon ml-mini-toggle"
                    disabled={!trackKey || !onTogglePlayback}
                    onClick={toggle}
                    aria-label={t(state === PlayerState.PLAYING ? 'mobileLibrary.pause' : 'mobileLibrary.play')}
                >
                    <MiniPlayerProgress renderActive={!compose} />
                    {state === PlayerState.PLAYING ? (
                        <PlayerControlIcon kind="pause" size={22} />
                    ) : (
                        <PlayerControlIcon kind="play" size={22} />
                    )}
                </button>
                <button
                    className="ml-icon ml-mini-queue"
                    onClick={openQueue}
                    aria-label={t('mobileLibrary.queue')}
                >
                    <PlayerControlIcon kind="queue" size={24} />
                </button>
            </div>
            </>}
        </div>
    );
}
