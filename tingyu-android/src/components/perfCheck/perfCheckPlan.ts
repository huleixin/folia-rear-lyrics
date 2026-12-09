import type { PerfCheckFrames, PerfCheckInference, PerfCheckSettings, PerfCheckStepResult } from './perfCheckTypes';

// src/components/perfCheck/perfCheckPlan.ts
// Pure performance check ladder, statistics, smoothness threshold and recommendation policy.

export const targetIntervalMs = (frameRate: PerfCheckSettings['frameRate'], refreshMs: number): number => {
    if (frameRate === 'off') return refreshMs;
    const refreshes = Math.max(1, Math.ceil((1000 / frameRate - 1) / refreshMs - 1e-6));
    return refreshes * refreshMs;
};

export interface PerfCheckLadderContext {
    refreshMs: number;
    autoAntialias: boolean;
}

export const buildPerfCheckLadder = (
    current: PerfCheckSettings,
    { refreshMs, autoAntialias }: PerfCheckLadderContext,
): { settings: PerfCheckSettings; changes: (keyof PerfCheckSettings)[] }[] => {
    const steps: { settings: PerfCheckSettings; changes: (keyof PerfCheckSettings)[] }[] = [{ settings: current, changes: [] }];
    const next = (patch: Partial<PerfCheckSettings>) => {
        const last = steps[steps.length - 1].settings;
        const changes = (Object.keys(patch) as (keyof PerfCheckSettings)[]).filter(key => patch[key] !== last[key]);
        if (changes.length) steps.push({ settings: { ...last, ...patch }, changes });
    };
    const antialiased = current.antialias === 'on' || (current.antialias === 'auto' && autoAntialias);
    if (antialiased) next({ antialias: 'off' });
    if (current.scale > 0.75) next({ scale: 0.75 });
    if (targetIntervalMs(60, refreshMs) > targetIntervalMs(current.frameRate, refreshMs) + 0.5) next({ frameRate: 60 });
    if (steps[steps.length - 1].settings.scale > 0.5) next({ scale: 0.5 });
    return steps;
};

export const frameStats = (intervals: readonly number[], targetMs: number): PerfCheckFrames => {
    const targetFps = 1000 / targetMs;
    if (!intervals.length) return { fps: 0, lowFps: 0, droppedShare: 1, targetFps };
    const total = intervals.reduce((sum, ms) => sum + ms, 0);
    const sorted = [...intervals].sort((a, b) => a - b);
    const slowest = sorted.slice(Math.floor(sorted.length * 0.99));
    const slowMean = slowest.reduce((sum, ms) => sum + ms, 0) / slowest.length;
    const dropped = intervals.filter(ms => ms > targetMs * 1.5).length;
    return {
        fps: (intervals.length * 1000) / total,
        lowFps: 1000 / slowMean,
        droppedShare: dropped / intervals.length,
        targetFps,
    };
};

export const framesSmooth = (frames: PerfCheckFrames): boolean => (
    frames.fps >= frames.targetFps * 0.9 && frames.droppedShare <= 0.05
);

export const inferenceKeepsUp = (inference: PerfCheckInference): boolean => (
    inference.realtime === null || inference.realtime >= 1
);

export const stepSmooth = (withAnalysis: PerfCheckFrames, inference: PerfCheckInference): boolean => (
    framesSmooth(withAnalysis) && inferenceKeepsUp(inference)
);

export const recommendStep = (steps: readonly Pick<PerfCheckStepResult, 'smooth' | 'withAnalysis'>[]): number => {
    const smooth = steps.findIndex(step => step.smooth);
    if (smooth >= 0) return smooth;
    let best = 0;
    steps.forEach((step, index) => {
        const ratio = (frames: PerfCheckFrames) => frames.fps / frames.targetFps;
        if (ratio(step.withAnalysis) > ratio(steps[best].withAnalysis)) best = index;
    });
    return best;
};

export const medianOf = (values: readonly number[]): number | null => {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[sorted.length >> 1];
};

export type PerfCheckRating = 'smooth' | 'fair' | 'poor' | 'behind';

export const rateStep = (step: Pick<PerfCheckStepResult, 'smooth' | 'withAnalysis' | 'inference'>): PerfCheckRating => {
    if (step.smooth) return 'smooth';
    if (framesSmooth(step.withAnalysis)) return 'behind';
    return step.withAnalysis.fps >= step.withAnalysis.targetFps * 0.75 ? 'fair' : 'poor';
};
