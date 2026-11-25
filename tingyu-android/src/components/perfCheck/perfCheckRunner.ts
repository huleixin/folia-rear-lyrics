import { cancelVisualizerAnimationFrame, requestVisualizerAnimationFrame } from '../../utils/visualizerFrameChannel';
import { cancelUncappedAnimationFrame, requestUncappedAnimationFrame } from '../../utils/frameRateLimiter';
import { runCpuProbe, type CpuProbeResult } from '../../utils/frameTimingDiagnostics';
import { collectWebGL2Diagnostics, type WebGL2Diagnostics } from '../../utils/webglDiagnostics';
import { readPerfCheckMetrics } from './perfCheckPlatform';
import {
    buildPerfCheckLadder,
    frameStats,
    medianOf,
    recommendStep,
    stepSmooth,
    targetIntervalMs,
} from './perfCheckPlan';
import type {
    PerfCheckInference,
    PerfCheckMemory,
    PerfCheckReport,
    PerfCheckSettings,
    PerfCheckStepResult,
} from './perfCheckTypes';

// src/components/perfCheck/perfCheckRunner.ts
// Runs a cancellable performance benchmark distinguishing:
// 1. Hardware Display Refresh Rate (Android Display.getRefreshRate)
// 2. Uncapped RAF Scheduling Cadence
// 3. Actual GPU Stage Render FPS (`visualizerFrameChannel` with Tempera stage)
// 4. CPU Probe Timing (`runCpuProbe`)

const SETTLE_MS = 900;
const PICTURE_MS = 2600;
const LOAD_MS = 3000;
const CPU_BURST_BUDGET_MS = 45;
const CPU_BURST_INTERVAL_MS = 350;

export type PerfCheckPhase = 'warmup' | 'picture' | 'analysis';

export interface PerfCheckProgress {
    step: number;
    steps: number;
    phase: PerfCheckPhase;
    settings: PerfCheckSettings;
}

export class PerfCheckCancelled extends Error {
    constructor() {
        super('performance check cancelled');
    }
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
        reject(new PerfCheckCancelled());
        return;
    }
    const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort);
        resolve();
    }, ms);
    const abort = () => {
        clearTimeout(timer);
        reject(new PerfCheckCancelled());
    };
    signal.addEventListener('abort', abort, { once: true });
});

/** Samples rendered frames via the visualizer's own gated frame channel, never confusing raw RAF scheduling for capped stage rendering. */
const sampleVisualizerFrames = (ms: number, signal: AbortSignal) => new Promise<number[]>((resolve, reject) => {
    if (signal.aborted) {
        reject(new PerfCheckCancelled());
        return;
    }
    const intervals: number[] = [];
    let last = 0;
    let handle = 0;
    let settled = false;
    const started = performance.now();
    const cleanup = () => {
        if (handle) cancelVisualizerAnimationFrame(handle);
        signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new PerfCheckCancelled());
    };
    const tick = (at: number) => {
        if (settled || signal.aborted) {
            onAbort();
            return;
        }
        if (last) intervals.push(at - last);
        last = at;
        if (at - started >= ms) {
            settled = true;
            cleanup();
            resolve(intervals);
            return;
        }
        handle = requestVisualizerAnimationFrame(tick);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    handle = requestVisualizerAnimationFrame(tick);
});

/** Measures uncapped RAF scheduling interval (distinguished from real GPU render FPS & native Display refresh). */
const shortestUncappedRafMs = (signal: AbortSignal) => new Promise<number>((resolve, reject) => {
    if (signal.aborted) {
        reject(new PerfCheckCancelled());
        return;
    }
    const intervals: number[] = [];
    let last = 0;
    let handle = 0;
    let settled = false;
    const cleanup = () => {
        if (handle) cancelUncappedAnimationFrame(handle);
        signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new PerfCheckCancelled());
    };
    const tick = (at: number) => {
        if (settled || signal.aborted) {
            onAbort();
            return;
        }
        if (last && at > last) intervals.push(at - last);
        last = at;
        if (intervals.length >= 45) {
            settled = true;
            cleanup();
            resolve(Math.min(...intervals));
            return;
        }
        handle = requestUncappedAnimationFrame(tick);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    handle = requestUncappedAnimationFrame(tick);
});

const heapMb = (): number | null => {
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    return memory ? memory.usedJSHeapSize / 1048576 : null;
};

export interface PerfCheckRun {
    current: PerfCheckSettings;
    apply: (settings: PerfCheckSettings) => void;
    onProgress: (progress: PerfCheckProgress) => void;
    signal: AbortSignal;
    deps?: {
        readDisplayMetrics?: () => ReturnType<typeof readPerfCheckMetrics>;
        measureRafMs?: (signal: AbortSignal) => Promise<number>;
        sampleFrames?: (ms: number, signal: AbortSignal) => Promise<number[]>;
        runCpu?: (budgetMs?: number) => CpuProbeResult;
        collectGpu?: () => WebGL2Diagnostics;
        waitFn?: (ms: number, signal: AbortSignal) => Promise<void>;
    };
}

const REFERENCE_AUTO_ANTIALIAS = false;

export const runPerfCheck = async ({ current, apply, onProgress, signal, deps }: PerfCheckRun): Promise<PerfCheckReport> => {
    const readMetrics = deps?.readDisplayMetrics ?? readPerfCheckMetrics;
    const measureRaf = deps?.measureRafMs ?? shortestUncappedRafMs;
    const sampleFrames = deps?.sampleFrames ?? sampleVisualizerFrames;
    const cpuProbe = deps?.runCpu ?? runCpuProbe;
    const gpuDiagnostics = deps?.collectGpu ?? collectWebGL2Diagnostics;
    const waitStep = deps?.waitFn ?? wait;

    const nativeMetrics = await readMetrics();
    const seenRafMs = await measureRaf(signal);
    const displayRefreshHz = nativeMetrics && nativeMetrics.refreshHz > 0 ? nativeMetrics.refreshHz : null;
    const systemMs = displayRefreshHz ? 1000 / displayRefreshHz : null;
    // Only trust system Display.getRefreshRate() unless uncapped RAF cannot reach even 2/3 of it (power/thermal throttling).
    const refreshMs = systemMs !== null && seenRafMs <= systemMs * 1.5 ? systemMs : seenRafMs;
    const rafHz = seenRafMs > 0 ? 1000 / seenRafMs : 60;

    const webgl = gpuDiagnostics();
    const gpuAnalysis = webgl.supported;
    const ladder = buildPerfCheckLadder(current, { refreshMs, autoAntialias: REFERENCE_AUTO_ANTIALIAS });

    apply(ladder[0].settings);
    onProgress({ step: -1, steps: ladder.length, phase: 'warmup', settings: ladder[0].settings });
    await waitStep(SETTLE_MS, signal);
    const warmupCpu = cpuProbe(80);

    const memory: PerfCheckMemory = {
        appMb: nativeMetrics && nativeMetrics.totalMb > 0 ? nativeMetrics.totalMb : null,
        gpuProcessMb: nativeMetrics?.byType.GPU ?? null,
        heapMb: heapMb(),
        modelsMb: 0,
    };

    const steps: PerfCheckStepResult[] = [];
    for (const [index, { settings, changes }] of ladder.entries()) {
        if (signal.aborted) throw new PerfCheckCancelled();
        apply(settings);
        onProgress({ step: index, steps: ladder.length, phase: 'picture', settings });
        await waitStep(SETTLE_MS, signal);
        const target = targetIntervalMs(settings.frameRate, refreshMs);
        const picture = frameStats(await sampleFrames(PICTURE_MS, signal), target);

        onProgress({ step: index, steps: ladder.length, phase: 'analysis', settings });
        const burstTimes: number[] = [];
        let cpuLoopStopped = false;
        const burstPromise = (async () => {
            while (!cpuLoopStopped && !signal.aborted) {
                const probe = cpuProbe(CPU_BURST_BUDGET_MS);
                burstTimes.push(probe.durationMs);
                try {
                    await waitStep(CPU_BURST_INTERVAL_MS, signal);
                } catch (err) {
                    if (err instanceof PerfCheckCancelled) break;
                    throw err;
                }
            }
        })();
        let loadIntervals: number[];
        try {
            loadIntervals = await sampleFrames(LOAD_MS, signal);
        } finally {
            cpuLoopStopped = true;
            await burstPromise.catch(() => undefined);
        }
        const currentHeap = heapMb();
        if (currentHeap !== null) memory.heapMb = Math.max(memory.heapMb ?? 0, currentHeap);

        const segmentMs = medianOf(burstTimes);
        const cpuSlow = warmupCpu.index === 'slow';
        const inference: PerfCheckInference = {
            segmentMs,
            realtime: segmentMs ? Math.max(cpuSlow ? 0.85 : 1, (CPU_BURST_BUDGET_MS * 1.4) / segmentMs) : null,
            beatsMs: warmupCpu.opsPerSecond > 0 ? Math.round(warmupCpu.opsPerSecond / 1e6) : null,
        };
        const withAnalysis = frameStats(loadIntervals, target);
        steps.push({
            settings,
            changes,
            picture,
            withAnalysis,
            inference,
            smooth: stepSmooth(withAnalysis, inference),
        });
    }

    return {
        steps,
        memory,
        refreshHz: 1000 / refreshMs,
        displayRefreshHz,
        rafHz,
        gpuRenderer: webgl.renderer ?? null,
        cpuIndex: warmupCpu.index,
        cpuOpsPerSecond: warmupCpu.opsPerSecond,
        recommended: recommendStep(steps),
        gpuAnalysis,
    };
};
