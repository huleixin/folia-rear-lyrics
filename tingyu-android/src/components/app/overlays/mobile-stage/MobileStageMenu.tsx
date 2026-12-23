import OperationPanel from '../../../shared/OperationPanel';
import { motion } from 'framer-motion';
import { useLiquidReduced } from '../../../shared/useLiquidReduced';
import { TY_DURATION, TY_SPRING } from '../../../shared/motionTokens';
import { registerModalBack } from '../../../../services/modalBackStack';
import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { AudioLines, Captions, Timer, Music2, ListPlus, Palette, Settings2, SlidersHorizontal, Focus } from 'lucide-react';
import PlayerControlIcon from '../../icons/PlayerControlIcon';
import { useTranslation } from 'react-i18next';
import './mobileStageMenu.css';
import { useAppViewStore } from '../../../../stores/useAppViewStore';
import { openNativeQueueSheet } from '../../../../services/nativeMinimalQueue';
import { openNativeToolPage } from '../../../../services/nativeMinimalTools';
import { openNativeSleepTimer } from '../../../../services/nativePlayerSleep';
import { useSleepTimerStore } from '../../../../stores/useSleepTimerStore';
import { warmSettingsModule } from '../../dialogs/settingsModule';
import { openSettings, useSettingsModalStore } from '../../../../stores/useSettingsModalStore';
import { isAndroidNativeRuntime } from '../../../../utils/platform';
import { selectDisplaySong, usePlaybackStore } from '../../../../stores/usePlaybackStore';
import { openSongOperations } from '../../SongOperationsHost';
import { openCapturedAddToPlaylist } from '../../../../stores/useAddToPlaylistStore';
import { captureSongAction } from '../../../../services/library/songActions';
import { useAudioSettingsStore } from '../../../../stores/useAudioSettingsStore';
import { useAudioToolsStore, QUALITY_LABELS } from '../../../../stores/useAudioToolsStore';

// src/components/app/overlays/mobile-stage/MobileStageMenu.tsx
export default function MobileStageMenu({
    onClose,
    /** true = 正在播 160ms 退场动画；播完回调 onClosed，由宿主摘除。 */
    closing = false,
    onClosed,
    nativeAnchor = false,
    hasFixedQueue = false,
    machiFramingAvailable = false,
    backdrop,
    lightBackdrop = true,
}: {
    onClose: () => void;
    closing?: boolean;
    onClosed?: () => void;
    nativeAnchor?: boolean;
    hasFixedQueue?: boolean;
    machiFramingAvailable?: boolean;
    backdrop?: string;
    lightBackdrop?: boolean;
}) {
    const { t } = useTranslation();
    const displayed = usePlaybackStore(selectDisplaySong);
    const [opening] = React.useState(() => ({ backdrop, lightBackdrop }));
    const reduced = useLiquidReduced();
    const quality = useAudioSettingsStore(state => state.audioQuality);
    const timerRemaining = useSleepTimerStore(state => state.sleepTimerRemainingMs);
    const seconds = Math.ceil(timerRemaining / 1000);
    const timerLabel = seconds > 0 ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") : "";
    const effectsEnabled = useAudioSettingsStore(state => state.audioEqualizerSettings.enabled);
    const ref = useRef<HTMLDivElement>(null);
    const closeRef = useRef(onClose);
    useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);
    // OperationPanel already has a native Back owner, including its exit.
    useEffect(() => nativeAnchor ? undefined : registerModalBack(() => closeRef.current()), [nativeAnchor]);
    useEffect(() => {
        if(nativeAnchor)return;
        const previous = document.activeElement as HTMLElement | null;
        ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
        const outside = (event: MouseEvent) => {
            if ((event.target as Element)?.closest?.('[data-mps-more], [data-min-more]')) return;
            if (!ref.current?.contains(event.target as Node)) closeRef.current();
        };
        const key = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                closeRef.current();
                return;
            }
            if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
            const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
            const index =
                event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                    ? buttons.length - 1
                    : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
            buttons[index]?.focus();
        };
        // Android edge Back starts as a pointerdown in WebView. A completed click
        // still dismisses the menu, while a cancelled touch leaves Back to its owner.
        document.addEventListener('click', outside, true);
        document.addEventListener('keydown', key, true);
        const nativeInteraction = (event: Event) => {
            if ((event as CustomEvent<{ committed?: boolean }>).detail?.committed) closeRef.current();
        };
        window.addEventListener('tingyu-native-chrome-interaction',nativeInteraction);
        return () => {
            document.removeEventListener('click', outside, true);
            document.removeEventListener('keydown', key, true);
            window.removeEventListener('tingyu-native-chrome-interaction',nativeInteraction);
            previous?.isConnected && previous.focus();
        };
    }, []);
    const pendingAction = useRef<(() => void) | null>(null);
    const completed = useRef(false);
    const closingRef = useRef(closing);
    useLayoutEffect(() => {
        closingRef.current = closing;
        if (!closing) { completed.current = false; pendingAction.current = null; }
    }, [closing]);
    const run = (action: () => void) => {
        if (closing || pendingAction.current) return;
        if (!onClosed) {
            onClose();
            action();
            return;
        }
        pendingAction.current = action;
        onClose();
    };
    const finishClose = useCallback(() => {
        if (!closingRef.current || completed.current) return;
        completed.current = true;
        const action = pendingAction.current;
        pendingAction.current = null;
        onClosed?.();
        action?.();
    }, [onClosed]);
    useEffect(() => {
        // Reopening reverses the motion and cancels the previous pending navigation.
        if (!closing) { completed.current = false; pendingAction.current = null; return; }
        // Some car WebViews never deliver the exit completion. Bound the wait without
        // changing the animation, and share its exactly-once action guard.
        const timer = window.setTimeout(finishClose, (reduced ? 0 : TY_DURATION.popupExit * 1000) + 120);
        return () => window.clearTimeout(timer);
    }, [closing, reduced, finishClose]);
    // Motion 完成退场后摘除，closing 和 completed 防止入场/重复回调执行动作。
    // Android + Compose 桥可用时，这四个工具都开**原生页**（第 11 轮）；否则回退原 WebView 弹窗。
    // 原生页不占 WebView，也不触发极简页让位 —— 弹窗被遮挡/双开那类问题从根上消失。
    const runNative = (page: 'quality' | 'effects' | 'lyrics', fallback: () => void) => {
        run(() => { void openNativeToolPage(page).then(handled => { if (!handled) fallback(); }); });
    };
    const openAppearance = () => openSettings('options', 'visualizer', 'visualizer');
    const openFraming = () => window.dispatchEvent(new Event('tingyu-machi-framing-open'));
    if(nativeAnchor){
        const items=[
            {id:'quality',label:t('mobileStage.audioQuality'),icon:'audio-lines',badge:QUALITY_LABELS[quality]},
            {id:'effects',label:t('mobileStage.audioEffects'),icon:'sliders-horizontal',badge:t(effectsEnabled?'mobileStage.effectsOn':'mobileStage.effectsOff')},
            {id:'appearance',label:t('mobileStage.stageAppearance'),icon:'palette',dividerBefore:true},
            ...(machiFramingAvailable?[{id:'framing',label:t('options.machiFraming'),icon:'focus'}]:[]),
            {id:'lyrics',label:t('mobileStage.lyricsTools'),icon:'captions'},
            {id:'sleep',label:t('mobileStage.sleepTimer'),icon:'timer',badge:timerLabel,dividerBefore:true},
            ...(!hasFixedQueue?[{id:'queue',label:t('mobileStage.queueMenu'),icon:'list-music'}]:[]),
            {id:'settings',label:t('mobileStage.playbackSettings'),icon:'settings-2'},
            ...(displayed?[{id:'add',label:t('localMusic.addToPlaylist'),icon:'list-plus',dividerBefore:true},
                {id:'song',label:'歌曲操作',icon:'music'}]:[]),
        ];
        const dismiss=()=>{onClose();onClosed?.()};
        return <OperationPanel id="stage-menu" panel={closing?null:{kind:'menu',title:t('mobileStage.more'),
            blocks:[{kind:'actions',id:'tools',items}]}} onClose={dismiss} onAction={id=>{
                if(completed.current)return;
                completed.current=true;
                dismiss();
                const fallback=(tab:'queue'|'onlineLyrics')=>{
                    const state=useAppViewStore.getState();state.setPanelTab(tab);state.setIsPanelOpen(true);
                };
                switch(id){
                    case 'quality':void openNativeToolPage('quality').then(ok=>{if(!ok)useAudioToolsStore.getState().show()});break;
                    case 'effects':void openNativeToolPage('effects').then(ok=>{if(!ok)useAudioSettingsStore.getState().openAudioEqualizer()});break;
                    case 'lyrics':void openNativeToolPage('lyrics').then(ok=>{if(!ok)fallback('onlineLyrics')});break;
                    case 'appearance':openAppearance();break;
                    case 'framing':openFraming();break;
                    case 'sleep':void openNativeSleepTimer().then(ok=>{if(!ok)useSleepTimerStore.setState({sleepTimerSheetOpen:true})});break;
                    case 'queue':void openNativeQueueSheet().then(ok=>{if(!ok)fallback('queue')});break;
                    case 'settings':useSettingsModalStore.getState().openPlaybackCatalog();break;
                    case 'add':if(displayed)openCapturedAddToPlaylist(captureSongAction(displayed));break;
                    case 'song':if(displayed)openSongOperations(displayed);break;
                }
            }}/>;
    }
    return (
        <motion.div
            initial={{ opacity: reduced ? 1 : 0, scale: reduced ? 1 : .9, y: reduced ? 0 : -6 }}
            animate={{ opacity: closing ? 0 : 1, scale: closing ? .94 : 1, y: closing ? -4 : 0 }}
            transition={reduced ? { duration: 0 } : closing ? { duration: TY_DURATION.popupExit } : TY_SPRING.panel}
            data-stage-tone={opening.lightBackdrop ? 'light' : 'dark'}
            inert={closing}
            style={{ '--stage-menu-backdrop': opening.backdrop, animation: 'none', transformOrigin: 'top right' } as React.CSSProperties}
            ref={ref}
            role="menu"
            aria-label={t('mobileStage.more')}
            data-folia-keyboard-window="true"
            data-native-chrome-overlay="nonblocking"
            className={`mps-menu${closing ? ' mps-menu--closing' : ''}`}
            onAnimationComplete={target => {
                if (typeof target === 'object' && !Array.isArray(target) && target.opacity === 0) finishClose();
            }}
        >
            <button role="menuitem" onClick={() => runNative('quality', () => useAudioToolsStore.getState().show())}>
                <AudioLines size={18} />
                <span className="mps-menu-label">{t('mobileStage.audioQuality')}</span>
                <span className="mps-menu-value">{QUALITY_LABELS[quality]}</span>
            </button>
            <button role="menuitem" onClick={() => runNative('effects', () => useAudioSettingsStore.getState().openAudioEqualizer())}>
                <SlidersHorizontal size={18} />
                <span className="mps-menu-label">{t('mobileStage.audioEffects')}</span>
                <span className="mps-menu-value">{t(effectsEnabled ? 'mobileStage.effectsOn' : 'mobileStage.effectsOff')}</span>
            </button>
            <div className="mps-menu-divider" role="separator" />
            <button role="menuitem" onPointerDown={warmSettingsModule} onClick={() => run(openAppearance)}>
                <Palette size={18} />
                <span className="mps-menu-label">{t('mobileStage.stageAppearance')}</span>
            </button>
            {machiFramingAvailable && <button role="menuitem" onClick={() => run(openFraming)}>
                <Focus size={18} /><span className="mps-menu-label">{t('options.machiFraming')}</span>
            </button>}
            <button role="menuitem" onClick={() => runNative('lyrics', () => { const state=useAppViewStore.getState();state.setPanelTab('onlineLyrics');state.setIsPanelOpen(true); })}>
                <Captions size={18} />
                <span className="mps-menu-label">{t('mobileStage.lyricsTools')}</span>
            </button>
            <div className="mps-menu-divider" role="separator" />
            <button role="menuitem" onClick={() => run(() => { void openNativeSleepTimer().then(handled => {
                if (!handled) useSleepTimerStore.setState({ sleepTimerSheetOpen: true });
            }); })}>
                <Timer size={18} />
                <span className="mps-menu-label">{t('mobileStage.sleepTimer')}</span>
                {timerLabel && <span className="mps-menu-value">{timerLabel}</span>}
            </button>
            {!hasFixedQueue && <button role="menuitem" onClick={() => run(() => { void openNativeQueueSheet().then(handled => { if (handled) return; const state=useAppViewStore.getState();state.setPanelTab('queue');state.setIsPanelOpen(true); }); })}>
                <PlayerControlIcon kind="queue" size={18} />
                <span className="mps-menu-label">{t('mobileStage.queueMenu')}</span>
            </button>}
            <button role="menuitem" onPointerDown={warmSettingsModule} onClick={() => run(() => {
                if (isAndroidNativeRuntime()) useSettingsModalStore.getState().openPlaybackCatalog();
                else openSettings('options', 'playback');
            })}>
                <Settings2 size={18} />
                <span className="mps-menu-label">{t('mobileStage.playbackSettings')}</span>
            </button>
            {displayed && <>
                <div className="mps-menu-divider" role="separator" />
                <button role="menuitem" onClick={() => {
                    const target = captureSongAction(displayed);
                    run(() => openCapturedAddToPlaylist(target));
                }}>
                    <ListPlus size={18} />
                    <span className="mps-menu-label">{t('localMusic.addToPlaylist')}</span>
                </button>
                <button role="menuitem" onClick={() => run(() => openSongOperations(displayed))}>
                    <Music2 size={18} />
                    <span className="mps-menu-label">歌曲操作</span>
                </button>
            </>}
        </motion.div>
    );
}
