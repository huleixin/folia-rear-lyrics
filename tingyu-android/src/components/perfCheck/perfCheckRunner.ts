import { cancelVisualizerAnimationFrame, requestVisualizerAnimationFrame } from '../../utils/visualizerFrameChannel';
import { cancelUncappedAnimationFrame, requestUncappedAnimationFrame } from '../../utils/frameRateLimiter';
import type { CpuProbeResult } from '../../utils/frameTimingDiagnostics';
import { createPerfCpu, isPerfCheckCancelled, PerfCheckCancelled, perfStage } from './perfCheckTask';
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
const FRAME_STALL_TIMEOUT_MS = 1800;

export { PerfCheckCancelled };

export type PerfCheckPhase = 'warmup' | 'picture' | 'analysis';

export interface PerfCheckProgress {
    step: number;
    steps: number;
    phase: PerfCheckPhase;
    settings: PerfCheckSettings;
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
export const sampleVisualizerFrames = (ms: number, signal: AbortSignal, stallMs = FRAME_STALL_TIMEOUT_MS) => new Promise<number[]>((resolve, reject) => {
    if (signal.aborted) {
        reject(new PerfCheckCancelled());
        return;
    }
    const intervals: number[] = [];
    let last = 0;
    let handle = 0;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    const started = performance.now();
    const cleanup = () => {
        if (handle) cancelVisualizerAnimationFrame(handle);
        handle = 0;
        if (stallTimer !== null) clearTimeout(stallTimer);
        stallTimer = null;
        signal.removeEventListener('abort', onAbort);
    };
    const armStallWatchdog = () => {
        if (stallTimer !== null) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(Error('测试舞台帧回调停发'));
        }, stallMs);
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
        armStallWatchdog();
        handle = requestVisualizerAnimationFrame(tick);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    armStallWatchdog();
    handle = requestVisualizerAnimationFrame(tick);
});

/** Measures uncapped RAF scheduling interval (distinguished from real GPU render FPS & native Display refresh). */
const shortestUncappedRafMs = (signal: AbortSignal, stallMs = FRAME_STALL_TIMEOUT_MS) => new Promise<number>((resolve, reject) => {
    if (signal.aborted) {
        reject(new PerfCheckCancelled());
        return;
    }
    const intervals: number[] = [];
    let last = 0;
    let handle = 0;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    const cleanup = () => {
        if (handle) cancelUncappedAnimationFrame(handle);
        handle = 0;
        if (stallTimer !== null) clearTimeout(stallTimer);
        stallTimer = null;
        signal.removeEventListener('abort', onAbort);
    };
    const armStallWatchdog = () => {
        if (stallTimer !== null) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(Error('刷新节奏采样停发'));
        }, stallMs);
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
        armStallWatchdog();
        handle = requestUncappedAnimationFrame(tick);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    armStallWatchdog();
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
        runCpu?: (budgetMs?: number, signal?: AbortSignal) => CpuProbeResult | Promise<CpuProbeResult>;
        collectGpu?: () => WebGL2Diagnostics;
        waitFn?: (ms: number, signal: AbortSignal) => Promise<void>;
    };
}

const REFERENCE_AUTO_ANTIALIAS = false;

export const runPerfCheck = async ({ current, apply, onProgress, signal, deps }: PerfCheckRun): Promise<PerfCheckReport> => {
    const readMetrics = deps?.readDisplayMetrics ?? readPerfCheckMetrics;
    const measureRaf = deps?.measureRafMs ?? shortestUncappedRafMs;
    const sampleFrames = deps?.sampleFrames ?? sampleVisualizerFrames;
    const cpu = createPerfCpu(signal);
    const cpuProbe = deps?.runCpu ?? cpu.run;
    const gpuDiagnostics = deps?.collectGpu ?? collectWebGL2Diagnostics;
    const waitStep = deps?.waitFn ?? wait;

    try {
    onProgress({step:-1,steps:0,phase:'warmup',settings:current});
    const nativeMetrics = await perfStage('设备信息读取',3000,signal,()=>readMetrics()).catch(error=>{
        if(isPerfCheckCancelled(error))throw error;
        return null;
    });
    const seenRafMs = await perfStage('刷新节奏采样',8000,signal,measureRaf);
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
    const warmupCpu = await cpuProbe(80, signal);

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
        const pictureSamples=await perfStage('画面采样',PICTURE_MS+5000,signal,child=>sampleFrames(PICTURE_MS, child));
        if(pictureSamples.length<2)throw Error('测试舞台未产生有效帧样本，无法提供性能推荐');
        const picture = frameStats(pictureSamples, target);

        onProgress({ step: index, steps: ladder.length, phase: 'analysis', settings });
        const burstTimes: number[] = [];
        let cpuLoopStopped = false;
        const burstController = new AbortController();
        const relayBurstAbort = () => burstController.abort();
        signal.addEventListener('abort', relayBurstAbort, { once: true });
        const burstPromise = (async () => {
            while (!cpuLoopStopped && !signal.aborted && !burstController.signal.aborted) {
                try {
                    const probe = await cpuProbe(CPU_BURST_BUDGET_MS, burstController.signal);
                    burstTimes.push(probe.durationMs);
                    await waitStep(CPU_BURST_INTERVAL_MS, burstController.signal);
                } catch (err) {
                    if (isPerfCheckCancelled(err)) break;
                    throw err;
                }
            }
        })();
        let loadIntervals: number[];
        try {
            loadIntervals = await perfStage('负载采样',LOAD_MS+5000,signal,child=>sampleFrames(LOAD_MS, child));
        } finally {
            cpuLoopStopped = true;
            burstController.abort();
            signal.removeEventListener('abort', relayBurstAbort);
            await burstPromise.catch(() => undefined);
        }
        const currentHeap = heapMb();
        if(loadIntervals.length<2)throw Error('负载检测未取得有效帧样本，无法提供性能推荐');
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
    } finally { cpu.dispose(); }
};
