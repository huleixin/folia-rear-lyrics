import { currentDirectStage, takeDirectStage, playerSceneCommitted } from '../utils/nativeStageCommit';
import { scheduleUiWarmup } from '../services/uiWarmup';
import { navigationMark } from '../services/navigationTiming';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePlayerViewModeStore } from '../stores/usePlayerViewModeStore';
import { chromeNative, PREHIDE_COMPOSE_CHROME } from '../services/nativeChrome';
import { diagnosticEvent } from '../services/diagnostics/diagnosticLog';
import { useAppViewStore } from '../stores/useAppViewStore';
import { useSettingsModalStore } from '../stores/useSettingsModalStore';

import { usePlaybackStore } from '../stores/usePlaybackStore';
import { getPlaybackSongKey } from '../utils/appPlaybackGuards';
import { useVisualizerSettingsStore } from '../stores/useVisualizerSettingsStore';
import { useWorkshopSnapshot } from '../services/stageWorkshopBridge';
import { isAndroidNativeRuntime } from '../utils/platform';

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
    const workshop=useWorkshopSnapshot(view==='player'&&isAndroidNativeRuntime());
    const sceneShiftSelected=(workshop.frontRequested??workshop.selections.front)==='ext:cloudy.huanjing';
    useEffect(()=>{
        if(!sceneShiftSelected||view!=='player'||settingsOpen)return;
        return scheduleUiWarmup(()=>import('../components/visualizer/workshop/SceneShiftStage'),'stage');
    },[sceneShiftSelected,view,settingsOpen]);
    // Use the same import function as the explicit request. The idle queue
    // already handles startup gates, interaction cooldown, cancellation and
    // deduplication. No renderer, texture or extra player is mounted here.
    const idleLyrics = usePlayerViewModeStore(s => s.mode === 'minimal' && s.page === 'lyrics'
        && !s.detour && s.stageTransition === 'idle');
    useEffect(() => {
        if (!PREHIDE_COMPOSE_CHROME || sceneShiftSelected || !idleLyrics || view !== 'player' || settingsOpen) return;
        const load = scenes[selectedScenePath(mode)];
        if (load) return scheduleUiWarmup(load, 'stage');
    }, [idleLyrics, mode, view, settingsOpen,sceneShiftSelected]);
    const track=usePlaybackStore(s=>preparing && s.currentSong ? getPlaybackSongKey(s.currentSong) : '');
    const [layout,updateLayout]=useState(0);
    const inFlight = useRef<object | null>(null);
    const identity = useRef<object | null>(null);
    useEffect(()=>{
        if(!preparing || !PREHIDE_COMPOSE_CHROME)return;
        const resized=()=>{ inFlight.current=null; updateLayout(value=>value+1); };
        window.addEventListener('resize',resized);
        return ()=>window.removeEventListener('resize',resized);
    },[preparing]);
    useEffect(()=>{
        const visit={request,layout,track,mode};
        identity.current=visit;
        inFlight.current=null;
        return ()=>{if(identity.current===visit)identity.current=null};
    },[request,layout,track,mode]);
    useEffect(() => {
        if (!PREHIDE_COMPOSE_CHROME||sceneShiftSelected) return;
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
    }, [sceneShiftSelected]);
    useEffect(() => {
        if (!preparing) return;
        if (view !== 'player' || settingsOpen) { usePlayerViewModeStore.getState().failStageEntry(request, 'navigation-interrupted'); return; }
        diagnosticEvent('ui', 'info', 'stage-body-mount', { request, mode });
    }, [preparing, request, mode, view, settingsOpen]);
    const ready = useCallback(() => {
        const visit=identity.current;
        if (!visit || inFlight.current===visit) return;
        const current=()=>identity.current===visit && inFlight.current===visit;
        const s = usePlayerViewModeStore.getState();
        if (!s.detour || !s.preparingStage || s.stageTransitionId !== request) return;
        inFlight.current = visit;
        diagnosticEvent('ui', 'info', 'stage-renderer-initialized', { request, mode });
        if (!PREHIDE_COMPOSE_CHROME) { s.stageSurfaceReady(request); return; }
        const start = performance.timeOrigin + performance.now();
        void chromeNative.prepareStageSurface({ request }).then(result => {
            if(!current())return;
            const song=usePlaybackStore.getState().currentSong;
            if((song ? getPlaybackSongKey(song) : '')!==track)return;
            navigationMark(result.accepted ? 'stage:webview-draw' : 'stage:visual-rejected',start);
            if (result.accepted && result.request === request) usePlayerViewModeStore.getState().stageSurfaceReady(request);
            else usePlayerViewModeStore.getState().failStageEntry(request, result.reason || 'visual-state-rejected');
        }).catch(() => {
            if(current())usePlayerViewModeStore.getState().failStageEntry(request, 'visual-state-bridge-error');
        });
    }, [request, mode, layout, track]);
    const failed = useCallback(() => {
        usePlayerViewModeStore.getState().failStageEntry(request, 'renderer-initialization-error');
    }, [request]);
    const visit = useSettingsModalStore(s => s.settingsModalState);
    const stageMode = usePlayerViewModeStore(s => s.mode === 'stage');
    const direct = PREHIDE_COMPOSE_CHROME && stageMode && view === 'player' && !settingsOpen
        ? currentDirectStage() : 0;
    const directReady = useCallback(() => {
        if (mode !== useVisualizerSettingsStore.getState().visualizerMode ||
            useAppViewStore.getState().view !== 'player' || !takeDirectStage(direct)) return;
        void chromeNative.prepareStageSurface({request: direct, direct: true}).catch(() => {});
    }, [direct, mode]);
    const returning = PREHIDE_COMPOSE_CHROME && view === 'player' && !visit.isOpen && visit.origin?.view === 'player';
    const resumed = useCallback(() => {
        if (mode === useVisualizerSettingsStore.getState().visualizerMode &&
            visit === useSettingsModalStore.getState().settingsModalState) playerSceneCommitted(visit, true);
    }, [visit, mode]);
    const resumeFailed = useCallback(() => playerSceneCommitted(visit, false), [visit]);
    return {
        surfaceRequest: request,
        onSurfaceReady: preparing ? ready : direct ? directReady : returning ? resumed : undefined,
        onSurfaceError: !preparing && returning ? resumeFailed : detour ? failed : undefined,
    };
}
