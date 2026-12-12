import { navigationMark } from '../services/navigationTiming';
import { useCallback, useEffect, useRef } from 'react';
import { usePlayerViewModeStore } from '../stores/usePlayerViewModeStore';
import { chromeNative, PREHIDE_COMPOSE_CHROME } from '../services/nativeChrome';
import { diagnosticEvent } from '../services/diagnostics/diagnosticLog';
import { useAppViewStore } from '../stores/useAppViewStore';
import { useSettingsModalStore } from '../stores/useSettingsModalStore';

import { useVisualizerSettingsStore } from '../stores/useVisualizerSettingsStore';

// Resolve only the exact entry requested by the player. Vite reuses the same module as
// React.lazy; no second renderer, image decode or WebGL context is created here.
const scenes = import.meta.glob('../components/visualizer/*/Visualizer*.tsx');
export function selectedScenePath(mode: string) {
    if (!/^[a-z]+$/.test(mode)) return '';
    const suffix = mode === 'classic' ? '' : mode[0].toUpperCase() + mode.slice(1);
    return '../components/visualizer/' + mode + '/Visualizer' + suffix + '.tsx';
}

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
        if (!PREHIDE_COMPOSE_CHROME) return;
        return usePlayerViewModeStore.subscribe((next, previous) => {
            if (!next.preparingStage || previous.preparingStage && previous.stageTransitionId === next.stageTransitionId) return;
            const requestId = next.stageTransitionId;
            const load = scenes[selectedScenePath(useVisualizerSettingsStore.getState().visualizerMode)];
            if (!load) return;
            const start = performance.timeOrigin + performance.now();
            void load().then(() => {
                if (usePlayerViewModeStore.getState().stageTransitionId === requestId) navigationMark('stage:module-ready', start);
            }, () => { /* The scene boundary owns the normal lazy load error and retry. */ });
        });
    }, []);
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
