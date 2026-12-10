import { describe, expect, it, vi } from 'vitest';
import {
    buildPerfCheckLadder,
    frameStats,
    framesSmooth,
    medianOf,
    rateStep,
    recommendStep,
    stepSmooth,
    targetIntervalMs,
} from '../../../src/components/perfCheck/perfCheckPlan';
import { PerfCheckCancelled, runPerfCheck, sampleVisualizerFrames } from '../../../src/components/perfCheck/perfCheckRunner';
import { createPerfCpu, perfStage } from '../../../src/components/perfCheck/perfCheckTask';
import { readCurrentPerfCheckSettings, applyPerfCheckChoice } from '../../../src/components/perfCheck/perfCheckPlatform';
import { useVisualizerSettingsStore } from '../../../src/stores/useVisualizerSettingsStore';
import {
    noteFrameSample,
    readFpsHistory,
    resetFrameTimingDiagnostics,
} from '../../../src/utils/frameTimingDiagnostics';

describe('perfCheckPlan', () => {
    it('builds quality degradation steps cleanly without redundant steps', () => {
        const ladder = buildPerfCheckLadder(
            { frameRate: 'off', scale: 1, antialias: 'on' },
            { refreshMs: 1000 / 120, autoAntialias: false },
        );
        expect(ladder.map(s => s.settings)).toEqual([
            { frameRate: 'off', scale: 1, antialias: 'on' },
            { frameRate: 'off', scale: 1, antialias: 'off' },
            { frameRate: 'off', scale: 0.75, antialias: 'off' },
            { frameRate: 60, scale: 0.75, antialias: 'off' },
            { frameRate: 60, scale: 0.5, antialias: 'off' },
        ]);
        expect(ladder[1].changes).toEqual(['antialias']);
        expect(ladder[2].changes).toEqual(['scale']);
        expect(ladder[3].changes).toEqual(['frameRate']);
        expect(ladder[4].changes).toEqual(['scale']);
    });

    it('skips antialias off step when autoAntialias is false and antialias is auto', () => {
        const ladder = buildPerfCheckLadder(
            { frameRate: 60, scale: 1, antialias: 'auto' },
            { refreshMs: 1000 / 60, autoAntialias: false },
        );
        expect(ladder.map(s => s.settings)).toEqual([
            { frameRate: 60, scale: 1, antialias: 'auto' },
            { frameRate: 60, scale: 0.75, antialias: 'auto' },
            { frameRate: 60, scale: 0.5, antialias: 'auto' },
        ]);
    });

    it('computes frame statistics, tail lowFps, smoothness and recommendations accurately', () => {
        const target = targetIntervalMs(60, 1000 / 120);
        expect(target).toBeCloseTo(16.6667, 2);

        const smoothIntervals = Array.from({ length: 100 }, () => 16.67);
        const smoothFrames = frameStats(smoothIntervals, target);
        expect(smoothFrames.fps).toBeCloseTo(60, 0);
        expect(framesSmooth(smoothFrames)).toBe(true);

        const choppyIntervals = [
            ...Array.from({ length: 90 }, () => 16.67),
            ...Array.from({ length: 10 }, () => 40),
        ];
        const choppyFrames = frameStats(choppyIntervals, target);
        expect(choppyFrames.droppedShare).toBe(0.1);
        expect(framesSmooth(choppyFrames)).toBe(false);

        const steps = [
            {
                settings: { frameRate: 60 as const, scale: 1, antialias: 'off' as const },
                changes: [],
                picture: smoothFrames,
                withAnalysis: choppyFrames,
                inference: { segmentMs: 25, realtime: 2, beatsMs: 100 },
                smooth: stepSmooth(choppyFrames, { segmentMs: 25, realtime: 2, beatsMs: 100 }),
            },
            {
                settings: { frameRate: 60 as const, scale: 0.75, antialias: 'off' as const },
                changes: ['scale' as const],
                picture: smoothFrames,
                withAnalysis: smoothFrames,
                inference: { segmentMs: 20, realtime: 2.5, beatsMs: 120 },
                smooth: stepSmooth(smoothFrames, { segmentMs: 20, realtime: 2.5, beatsMs: 120 }),
            },
        ];

        expect(recommendStep(steps)).toBe(1);
        expect(rateStep(steps[0])).toBe('fair');
        expect(rateStep(steps[1])).toBe('smooth');
        expect(medianOf([30, 10, 20])).toBe(20);
    });
});

describe('runPerfCheck', () => {
    it('does not recommend settings when the test stage produced no valid frame samples',async()=>{
        await expect(runPerfCheck({current:{frameRate:60,scale:1,antialias:'off'},apply:()=>{},onProgress:()=>{},signal:new AbortController().signal,
            deps:{readDisplayMetrics:async()=>null,measureRafMs:async()=>16.67,sampleFrames:async()=>[],
                runCpu:()=>({ops:1,durationMs:1,opsPerSecond:1,index:'unknown'}),collectGpu:()=>({supported:false}),waitFn:async()=>{}}})).rejects.toThrow('未产生有效帧样本');
    });
    it('distinguishes native display refresh rate, uncapped RAF cadence, and GPU render FPS without auto-overwriting settings', async () => {
        useVisualizerSettingsStore.setState({
            visualizerFrameRate: 60,
            stageRenderSettings: { preset: 'high', quality: { scale: 1, antialias: 'on' }, modes: {} },
        });
        const before = readCurrentPerfCheckSettings();
        const appliedPreviews: unknown[] = [];

        const report = await runPerfCheck({
            current: { frameRate: 60, scale: 1, antialias: 'on' },
            apply: settings => appliedPreviews.push(settings),
            onProgress: () => undefined,
            signal: new AbortController().signal,
            deps: {
                readDisplayMetrics: async () => ({ totalMb: 120, byType: { GPU: 40 }, processes: 1, refreshHz: 120 }),
                measureRafMs: async () => 1000 / 90,
                sampleFrames: async () => Array.from({ length: 60 }, () => 1000 / 60),
                runCpu: () => ({ ops: 1000, durationMs: 18, opsPerSecond: 55_000_000, index: 'fast' }),
                collectGpu: () => ({
                    supported: true,
                    renderer: 'Adreno (TM) 750',
                    vendor: 'Qualcomm',
                    version: 'WebGL 2.0',
                    maxTextureSize: 8192,
                }),
                waitFn: async () => undefined,
            },
        });

        expect(report.displayRefreshHz).toBe(120);
        expect(report.rafHz).toBeCloseTo(90, 1);
        expect(report.steps[0].picture.fps).toBeCloseTo(60, 1);
        expect(report.gpuRenderer).toBe('Adreno (TM) 750');
        expect(report.cpuIndex).toBe('fast');
        expect(appliedPreviews.length).toBeGreaterThan(0);

        // User settings remain untouched until explicit user confirmation via applyPerfCheckChoice.
        expect(readCurrentPerfCheckSettings()).toEqual(before);

        await applyPerfCheckChoice({ frameRate: 90, scale: 0.75, antialias: 'off' });
        expect(readCurrentPerfCheckSettings()).toEqual({ frameRate: 90, scale: 0.75, antialias: 'off' });
    });

    it('aborts cleanly via AbortController', async () => {
        const controller = new AbortController();
        const promise = runPerfCheck({
            current: { frameRate: 60, scale: 1, antialias: 'on' },
            apply: () => undefined,
            onProgress: (progress) => {
                if (progress.phase === 'warmup') controller.abort();
            },
            signal: controller.signal,
            deps: {
                readDisplayMetrics: async () => ({ totalMb: 0, byType: {}, processes: 1, refreshHz: 60 }),
                measureRafMs: async () => 16.67,
                sampleFrames: async () => [16.67, 16.67],
                runCpu: () => ({ ops: 100, durationMs: 12, opsPerSecond: 1e7, index: 'fast' }),
                collectGpu: () => ({
                    supported: true,
                    renderer: 'Test GPU',
                }),
                waitFn: vi.fn(async (_ms, sig) => {
                    if (sig.aborted) throw new PerfCheckCancelled();
                }),
            },
        });

        await expect(promise).rejects.toBeInstanceOf(PerfCheckCancelled);
    });

    it('degrades to null when native display metrics time out or reject', async () => {
        const report = await runPerfCheck({
            current: { frameRate: 60, scale: 1, antialias: 'off' },
            apply: () => undefined,
            onProgress: () => undefined,
            signal: new AbortController().signal,
            deps: {
                readDisplayMetrics: async () => { throw Error('bridge stuck'); },
                measureRafMs: async () => 16.67,
                sampleFrames: async () => Array.from({ length: 30 }, () => 16.67),
                runCpu: () => ({ ops: 1000, durationMs: 12, opsPerSecond: 1e7, index: 'fast' }),
                collectGpu: () => ({ supported: true, renderer: 'Controlled GPU' }),
                waitFn: async () => undefined,
            },
        });
        expect(report.displayRefreshHz).toBeNull();
        expect(report.rafHz).toBeCloseTo(60, 1);
    });

    it('aborts in-flight CPU probes immediately when frame sampling fails', async () => {
        let cpuAborted = false;
        await expect(runPerfCheck({
            current: { frameRate: 60, scale: 1, antialias: 'off' },
            apply: () => undefined,
            onProgress: () => undefined,
            signal: new AbortController().signal,
            deps: {
                readDisplayMetrics: async () => null,
                measureRafMs: async () => 16.67,
                sampleFrames: async (ms) => ms <= 2600
                    ? Array.from({ length: 10 }, () => 16.67)
                    : Promise.reject(Error('测试舞台帧回调停发')),
                runCpu: (budget, stepSignal) => {
                    if (budget === 80) return { ops: 1000, durationMs: 12, opsPerSecond: 1e7, index: 'fast' };
                    return new Promise((_resolve, reject) => {
                        stepSignal?.addEventListener('abort', () => {
                            cpuAborted = true;
                            reject(new PerfCheckCancelled());
                        }, { once: true });
                    });
                },
                collectGpu: () => ({ supported: true }),
                waitFn: async () => undefined,
            },
        })).rejects.toThrow('停发');
        expect(cpuAborted).toBe(true);
    });

    it('fails fast when visualizer frame callbacks stop arriving and cleans up on cancel', async () => {
        const cancelAnimationFrame = vi.fn();
        vi.stubGlobal('window', {
            requestAnimationFrame: vi.fn(() => 42),
            cancelAnimationFrame,
        });
        try {
            await expect(sampleVisualizerFrames(2600, new AbortController().signal, 30)).rejects.toThrow('停发');
            expect(cancelAnimationFrame).toHaveBeenCalledWith(42);
            const controller = new AbortController();
            const task = sampleVisualizerFrames(2600, controller.signal, 5000);
            controller.abort();
            await expect(task).rejects.toBeInstanceOf(PerfCheckCancelled);
            expect(cancelAnimationFrame).toHaveBeenCalledTimes(2);
        } finally {
            vi.unstubAllGlobals();
        }
    });
});

describe('perfCheckTask worker lifecycle', () => {
    it('executes CPU probes in a dedicated Worker and terminates it on cancel, error, and dispose', async () => {
        const instances: Array<{
            onmessage: ((event: MessageEvent) => void) | null;
            onerror: (() => void) | null;
            onmessageerror: (() => void) | null;
            postMessage: ReturnType<typeof vi.fn>;
            terminate: ReturnType<typeof vi.fn>;
        }> = [];
        const FakeWorker = vi.fn(function (this: any) {
            const inst: (typeof instances)[number] = {
                onmessage: null,
                onerror: null,
                onmessageerror: null,
                postMessage: vi.fn((budget: number) => {
                    if (budget === 45) {
                        queueMicrotask(() => inst.onmessage?.({ data: { ops: 500, durationMs: 12, opsPerSecond: 5e7, index: 'fast' } } as MessageEvent));
                    }
                }),
                terminate: vi.fn(),
            };
            instances.push(inst);
            return inst;
        });
        vi.stubGlobal('Worker', FakeWorker);
        try {
            const controller = new AbortController();
            const cpu = createPerfCpu(controller.signal);
            const result = await cpu.run(45);
            expect(result.index).toBe('fast');
            expect(instances).toHaveLength(1);
            expect(instances[0].terminate).not.toHaveBeenCalled();

            // Aborting a single step terminates the worker cleanly.
            const stepController = new AbortController();
            const stepRun = cpu.run(80, stepController.signal);
            await vi.waitFor(() => expect(instances[0].postMessage).toHaveBeenCalledWith(80));
            stepController.abort();
            await expect(stepRun).rejects.toBeInstanceOf(PerfCheckCancelled);
            expect(instances[0].terminate).toHaveBeenCalledTimes(1);

            // Worker error cleans up and rejects.
            const errorRun = cpu.run(60);
            await vi.waitFor(() => expect(instances).toHaveLength(2));
            instances[1].onerror?.();
            await expect(errorRun).rejects.toThrow('无法启动');
            expect(instances[1].terminate).toHaveBeenCalledTimes(1);

            // Dispose terminates an active idle worker on cancel.
            await cpu.run(45);
            expect(instances).toHaveLength(3);
            controller.abort();
            expect(instances[2].terminate).toHaveBeenCalledTimes(1);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it('rejects perfStage on timeout and aborts inner work', async () => {
        let aborted = false;
        await expect(perfStage('桥接探测', 20, new AbortController().signal, (inner) => new Promise(() => {
            inner.addEventListener('abort', () => { aborted = true; }, { once: true });
        }))).rejects.toThrow('桥接探测超时');
        expect(aborted).toBe(true);
    });
});

describe('frameTimingDiagnostics fps history', () => {
    it('records and resets fps history snapshots', () => {
        resetFrameTimingDiagnostics();
        for (let t = 0; t <= 2200; t += 20) {
            noteFrameSample(20, t);
        }
        const history = readFpsHistory();
        expect(history.length).toBeGreaterThanOrEqual(2);
        expect(history[0]).toBeGreaterThan(40);
        resetFrameTimingDiagnostics();
        expect(readFpsHistory()).toEqual([]);
    });
});
