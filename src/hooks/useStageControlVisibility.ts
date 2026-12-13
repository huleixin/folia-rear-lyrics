import { useEffect, useRef } from 'react';
import { StageControlVisibility } from '../services/stageControlVisibility';
import { chromeNative, PREHIDE_COMPOSE_CHROME, hasBlockingChromeWindow } from '../services/nativeChrome';
import { useImmersiveChromeStore } from '../stores/useImmersiveChromeStore';
import { useStatusMessageStore } from '../stores/useStatusMessageStore';
import { isPlaybackFailureStatus } from '../services/playbackRecovery/playbackFailurePolicy';

// Shared stage control lifecycle; visualizers keep their existing rendering and gestures.
export const STAGE_CONTROL_ACTIVITY = 'tingyu-stage-control-activity';
export const STAGE_CONTROL_HOLD = 'tingyu-stage-control-hold';
export function stageControlActivity() { window.dispatchEvent(new Event(STAGE_CONTROL_ACTIVITY)); }
export function stageControlHold(key: string, held: boolean) {
    window.dispatchEvent(new CustomEvent(STAGE_CONTROL_HOLD, { detail: { key, held } }));
}

/** Lives outside the visualizer. Buffering retains the last transport intent. */
export function useStageControlVisibility({ enabled, active, smart, playing, paused, preparing, blocked, onSystemBarsVisible }: {
    enabled: boolean; active: boolean; smart: boolean; playing: boolean; paused: boolean; preparing: boolean; blocked: boolean;
    onSystemBarsVisible: (visible: boolean) => void;
}) {
    const latest = useRef({ onSystemBarsVisible }); latest.current = { onSystemBarsVisible };
    const controller = useRef<StageControlVisibility | null>(null);
    const intent = useRef(playing);
    // IDLE while resolving/loading the next source is not a user pause. An explicit PAUSED
    // state always wins, including a pause requested during buffering.
    if (playing || paused || !preparing) intent.current = playing;
    const failure = useStatusMessageStore(s => isPlaybackFailureStatus(s.message));
    useEffect(() => {
        if (!enabled) return;
        const manager = new StageControlVisibility(hidden => {
            useImmersiveChromeStore.getState().setImmersiveChromeHidden(hidden);
            latest.current.onSystemBarsVisible(!hidden);
        });
        controller.current = manager;
        useImmersiveChromeStore.getState().setImmersiveChromeHidden(false);
        latest.current.onSystemBarsVisible(true);
        let tapTimer: ReturnType<typeof setTimeout> | undefined;
        let pointer: { x: number; y: number } | undefined;
        let moved = false, dismissingPanel = false;
        const down = (e: PointerEvent) => {
            pointer = { x: e.clientX, y: e.clientY }; moved = false;
            // The menu starts closing on pointerdown; by click its closing animation may
            // have ended. Remember the panel hold so this gesture only dismisses it.
            dismissingPanel = !!document.querySelector('[data-testid="mobile-stage-chrome"] [role="menu"]');
        };
        const move = (e: PointerEvent) => { if (pointer && Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y) > 10) moved = true; };
        const release = () => manager.hold('web-controls', false);
        const click = (e: MouseEvent) => {
            const target = e.target instanceof Element ? e.target : null;
            if (!target?.closest('[data-testid="player-visual-surface"]') || target.closest('button,a,input,[role="button"],[role="slider"],.mobile-player-stage') || e.defaultPrevented || moved || dismissingPanel) return;
            clearTimeout(tapTimer);
            // A lyric's consumed click and a double click keep their original meaning.
            if (e.detail > 1) return;
            tapTimer = setTimeout(() => manager.tap(), 200);
        };
        const interaction = (e: Event) => manager.hold('native-gesture', !!(e as CustomEvent<{ held: boolean }>).detail?.held);
        const activity = () => manager.interact();
        const hold = (e: Event) => { const d = (e as CustomEvent<{ key: string; held: boolean }>).detail; if (d) manager.hold(d.key, d.held); };
        const media = (e: Event) => { if (['next', 'previous', 'seek', 'play', 'toggle'].includes((e as CustomEvent).detail?.action)) manager.interact(); };
        const key = (e: KeyboardEvent) => { if (!e.repeat && !e.defaultPrevented) manager.interact(); };
        const windowHold = () => manager.hold('web-dialog', hasBlockingChromeWindow());
        const overlaySelector = '[data-folia-keyboard-window="true"]';
        // Lyric DOM changes are frequent. Only window insertion/removal or window/ancestor
        // visibility changes can affect this hold, so they alone trigger a layout query.
        const relevant = (record: MutationRecord) => record.type === 'attributes'
            ? record.attributeName === 'data-folia-keyboard-window'
                || record.target instanceof Element && (record.target.matches(overlaySelector) || !!record.target.querySelector(overlaySelector))
            : [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element && (node.matches(overlaySelector) || !!node.querySelector(overlaySelector)));
        const observer = new MutationObserver(records => { if (records.some(relevant)) windowHold(); });
        observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-folia-keyboard-window', 'inert', 'aria-hidden', 'hidden'] });
        let disposed = false, received = false; let remove: (() => Promise<void>) | undefined;
        if (PREHIDE_COMPOSE_CHROME) void chromeNative.addListener('stageControlBlock', next => { if (disposed) return; received = true; manager.hold('native-window', next.blocked); }).then(listener => {
            if (disposed) { void listener.remove(); return; }
            remove = listener.remove;
            void chromeNative.getStageControlBlock().then(next => { if (!disposed && !received) manager.hold('native-window', next.blocked); }).catch(() => {});
        }).catch(() => {});
        window.addEventListener('pointerdown', down); window.addEventListener('pointermove', move, { passive: true });
        window.addEventListener('pointerup', release); window.addEventListener('pointercancel', release);
        window.addEventListener('click', click); window.addEventListener('keydown', key);
        window.addEventListener('tingyu-native-chrome-interaction', interaction);
        window.addEventListener(STAGE_CONTROL_ACTIVITY, activity); window.addEventListener(STAGE_CONTROL_HOLD, hold);
        window.addEventListener('folia-native-media-action', media); windowHold();
        return () => {
            disposed = true; clearTimeout(tapTimer); manager.dispose(); controller.current = null; observer.disconnect(); void remove?.();
            window.removeEventListener('pointerdown', down); window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', release); window.removeEventListener('pointercancel', release);
            window.removeEventListener('click', click); window.removeEventListener('keydown', key);
            window.removeEventListener('tingyu-native-chrome-interaction', interaction);
            window.removeEventListener(STAGE_CONTROL_ACTIVITY, activity); window.removeEventListener(STAGE_CONTROL_HOLD, hold);
            window.removeEventListener('folia-native-media-action', media);
        };
    }, [enabled]);
    useEffect(() => {
        controller.current?.update(active, smart ? 'smart' : 'always', intent.current, failure);
        controller.current?.hold('app-panel', blocked);
        if (!active) latest.current.onSystemBarsVisible(true);
    }, [enabled, active, smart, playing, paused, preparing, failure, blocked]);
}
