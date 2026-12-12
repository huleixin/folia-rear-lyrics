import { navigationMark } from '../services/navigationTiming';
import { useCallback, useEffect, useRef } from 'react';
import { usePlayerViewModeStore } from '../stores/usePlayerViewModeStore';
import { chromeNative, PREHIDE_COMPOSE_CHROME } from '../services/nativeChrome';
import { diagnosticEvent } from '../services/diagnostics/diagnosticLog';
import { useAppViewStore } from '../stores/useAppViewStore';
import { useSettingsModalStore } from '../stores/useSettingsModalStore';

// src/hooks/useLyricStageStartup.ts
// A lazy scene commit and Chromium's visual-state acknowledgement precede the shared native motion.
export function useLyricStageStartup(mode: string) {
    const request = usePlayerViewModeStore(s => s.stageTransitionId);
    const preparing = usePlayerViewModeStore(s => s.preparingStage);
    const detour = usePlayerViewModeStore(s => s.detour);
    const view = useAppViewStore(s => s.view);
    const settingsOpen = useSettingsModalStore(s => s.settingsModalState.isOpen);
    const inFlight = useRef(-1);
    useEffect(() => {
        if (!preparing) return;
        if (view !== 'player' || settingsOpen) { usePlayerViewModeStore.getState().failStageEntry(request, 'navigation-interrupted'); return; }
        diagnosticEvent('ui', 'info', 'stage-body-mount', { request, mode });
    }, [preparing, request, mode, view, settingsOpen]);
    const ready = useCallback(() => {
        if (inFlight.current === request) return;
        const s = usePlayerViewModeStore.getState();
        if (!s.detour || !s.preparingStage || s.stageTransitionId !== request) return;
        inFlight.current = request;
        diagnosticEvent('ui', 'info', 'stage-renderer-initialized', { request, mode });
        if (!PREHIDE_COMPOSE_CHROME) { s.stageSurfaceReady(request); return; }
        const start = performance.timeOrigin + performance.now();
        void chromeNative.prepareStageSurface({ request }).then(result => {
            navigationMark(result.accepted ? 'stage:visual-ack' : 'stage:visual-rejected',start);
            if (result.accepted && result.request === request) usePlayerViewModeStore.getState().stageSurfaceReady(request);
            else usePlayerViewModeStore.getState().failStageEntry(request, result.reason || 'visual-state-rejected');
        }).catch(() => usePlayerViewModeStore.getState().failStageEntry(request, 'visual-state-bridge-error'));
    }, [request, mode]);
    const failed = useCallback(() => {
        usePlayerViewModeStore.getState().failStageEntry(request, 'renderer-initialization-error');
    }, [request]);
    return { surfaceRequest: request, onSurfaceReady: preparing ? ready : undefined, onSurfaceError: detour ? failed : undefined };
}
