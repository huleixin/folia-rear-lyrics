import { useEffect } from "react";
import type { VisualizerMode } from "../types";
import { scheduleUiWarmup } from '../services/uiWarmup';
import { isMainStageActive } from '../utils/stageActivity';

// src/hooks/useStageIdleWarmup.ts
// Load only the selected heavy stage after the first screen has settled.
export function useStageIdleWarmup(mode: VisualizerMode) {
    useEffect(() => {
        if (mode !== "nebbia" || document.documentElement.dataset.foliaSurface === "rear-lyrics-panel") return;
        let stopped = false;
        let cancelWarmup: (() => void) | undefined;
        const canWarm = () => !stopped && !document.hidden && isMainStageActive() && !document.querySelector('[data-nebbia-ready]');
        const cancelQueued = scheduleUiWarmup(async () => {
            if (!canWarm()) return;
            const [shader, strokes] = await Promise.all([
                import('../components/visualizer/nebbia/nebbiaShaderWarmup'),
                import('../components/visualizer/nebbia/nebbiaStrokes'),
            ]);
            if (!canWarm()) return;
            cancelWarmup = shader.cancelNebbiaShaderWarmup;
            shader.warmNebbiaShaders();
            void strokes.loadNebbiaStrokes().catch(() => undefined);
        }, 'stage');
        return () => { stopped = true; cancelQueued(); cancelWarmup?.(); };
    }, [mode]);
}
