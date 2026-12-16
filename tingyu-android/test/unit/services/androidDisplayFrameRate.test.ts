import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// test/unit/services/androidDisplayFrameRate.test.ts
// 动画帧率限制不能再锁定系统刷新率；这里既固定接入点，也覆盖运行时的 60/90/120Hz 节拍、切换档位、进出舞台与前后台恢复。

const repoRoot = path.resolve(__dirname, '../../..');
const read = (relativePath: string) => readFileSync(path.join(repoRoot, relativePath), 'utf8');

const createStorage = () => {
    const store = new Map<string, string>();
    return {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value); },
        removeItem: (key: string) => { store.delete(key); },
    };
};

afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.resetModules();
});

describe('android display frame rate', () => {
    it('only clears the historical system request on startup', () => {
        const service = read('src/services/androidDisplayFrameRate.ts');
        const entry = read('src/index.tsx');

        expect(service).not.toMatch(/export const applyAndroidDisplayFrameRate/);
        expect(service).toMatch(/export const clearAndroidDisplayFrameRateRequest/);
        expect(service).toMatch(/setDisplayFrameRate\(\{ fps: 0 \}\)/);
        expect(service).toMatch(/export const installAndroidDisplayFrameRate[\s\S]*clearAndroidDisplayFrameRateRequest\(\);/);
        expect(entry).toMatch(/installAndroidDisplayFrameRate\(\);/);
    });

    it('does not request a system refresh rate when the visualizer cap changes', () => {
        const store = read('src/stores/useVisualizerSettingsStore.ts');

        expect(store).not.toMatch(/androidDisplayFrameRate/);
        expect(store).toMatch(/handleSetVisualizerFrameRate[\s\S]*?set\(\{ visualizerFrameRate: frameRate \}\);/);
    });

    it('labels clearing the request in diagnostics', () => {
        const service = read('src/services/androidDisplayFrameRate.ts');
        const report = read('src/utils/buildDiagnosticReport.ts');

        expect(service).toMatch(/cleared: true/);
        expect(report).toMatch(/action=\$\{requestAction\}/);
    });

    it('clears legacy native request on startup and never sends native fps requests when tier changes', async () => {
        vi.resetModules();
        const setDisplayFrameRate = vi.fn().mockResolvedValue({
            fps: 0,
            cleared: true,
            windowChanged: true,
            viewReadback: 0,
            windowPreferred: 0,
            windowMin: 0,
            windowMax: 0,
            windowModeId: 0,
        });
        const localStorage = createStorage();
        const rafCallbacks = new Map<number, FrameRequestCallback>();
        let nextRafId = 0;

        vi.stubGlobal('localStorage', localStorage);
        vi.stubGlobal('window', {
            localStorage,
            requestAnimationFrame: (cb: FrameRequestCallback) => {
                const id = ++nextRafId;
                rafCallbacks.set(id, cb);
                return id;
            },
            cancelAnimationFrame: (id: number) => {
                rafCallbacks.delete(id);
            },
            matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            dispatchEvent: () => true,
            Capacitor: {
                getPlatform: () => 'android',
                Plugins: { FoliaNative: { setDisplayFrameRate } },
            },
        });

        const service = await import('../../../src/services/androidDisplayFrameRate');
        const limiter = await import('../../../src/utils/frameRateLimiter');
        const { useVisualizerSettingsStore } = await import('../../../src/stores/useVisualizerSettingsStore');

        limiter.installGlobalVisualizerFrameRateLimiter();
        service.installAndroidDisplayFrameRate();
        await Promise.resolve();

        expect(setDisplayFrameRate).toHaveBeenCalledTimes(1);
        expect(setDisplayFrameRate).toHaveBeenCalledWith({ fps: 0 });
        expect(service.readLastDisplayFrameRateRequest()).toMatchObject({
            fps: 0,
            ok: true,
            cleared: true,
            viewReadback: 0,
            windowPreferred: 0,
            windowModeId: 0,
        });

        setDisplayFrameRate.mockClear();
        const store = useVisualizerSettingsStore.getState();
        for (const tier of [30, 60, 90, 120, 'off'] as const) {
            store.handleSetVisualizerFrameRate(tier);
            expect(useVisualizerSettingsStore.getState().visualizerFrameRate).toBe(tier);
            expect(limiter.getGlobalVisualizerFrameRate()).toBe(tier);
        }
        expect(setDisplayFrameRate).not.toHaveBeenCalled();
    });

    it('throttles stage cadence independently across 60/90/120Hz while handling enter/exit and suspend/resume', async () => {
        vi.resetModules();
        const setDisplayFrameRate = vi.fn().mockResolvedValue({ fps: 0 });
        const callbacks = new Map<number, FrameRequestCallback>();
        let nextId = 0;
        const nativeRaf = (cb: FrameRequestCallback) => {
            const id = ++nextId;
            callbacks.set(id, cb);
            return id;
        };
        const nativeCancel = (id: number) => {
            callbacks.delete(id);
        };
        const localStorage = createStorage();

        vi.stubGlobal('localStorage', localStorage);
        vi.stubGlobal('window', {
            localStorage,
            requestAnimationFrame: nativeRaf,
            cancelAnimationFrame: nativeCancel,
            matchMedia: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }),
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            dispatchEvent: () => true,
            Capacitor: {
                getPlatform: () => 'android',
                Plugins: { FoliaNative: { setDisplayFrameRate } },
            },
        });

        const limiter = await import('../../../src/utils/frameRateLimiter');
        const channel = await import('../../../src/utils/visualizerFrameChannel');

        limiter.installGlobalVisualizerFrameRateLimiter();

        let uiFrames = 0;
        let stageFrames = 0;
        let stageHandle = 0;
        let stageMounted = true;

        const tickUi = () => {
            uiFrames += 1;
            window.requestAnimationFrame(tickUi);
        };
        const tickStage = () => {
            stageFrames += 1;
            if (stageMounted) {
                stageHandle = channel.requestVisualizerAnimationFrame(tickStage);
            }
        };
        const pump = (startMs: number, endMs: number, stepMs: number) => {
            for (let t = startMs; t < endMs; t += stepMs) {
                const batch = [...callbacks.values()];
                callbacks.clear();
                batch.forEach((fn) => fn(t));
            }
        };

        window.requestAnimationFrame(tickUi);
        stageHandle = channel.requestVisualizerAnimationFrame(tickStage);

        // 1) 120Hz display cadence (~8.33ms): stage at 30 FPS -> UI stays ~120, stage ~30.
        limiter.setGlobalVisualizerFrameRate(30);
        uiFrames = 0;
        stageFrames = 0;
        pump(0, 1000, 1000 / 120);
        expect(uiFrames).toBeGreaterThanOrEqual(118);
        expect(stageFrames).toBeGreaterThanOrEqual(29);
        expect(stageFrames).toBeLessThanOrEqual(32);

        // 2) Switch to 60 FPS on 90Hz display cadence (~11.11ms): UI stays ~90, stage ~60.
        limiter.setGlobalVisualizerFrameRate(60);
        uiFrames = 0;
        stageFrames = 0;
        pump(1000, 2000, 1000 / 90);
        expect(uiFrames).toBeGreaterThanOrEqual(88);
        expect(stageFrames).toBeGreaterThanOrEqual(55);
        expect(stageFrames).toBeLessThanOrEqual(63);

        // 3) Background/hidden suspension stops stage callbacks immediately without stalling UI RAF,
        // and foreground recovery restores stage cadence at the active cap.
        channel.setVisualizerRenderingSuspended(true);
        stageFrames = 0;
        uiFrames = 0;
        pump(2000, 2500, 1000 / 60);
        expect(uiFrames).toBeGreaterThanOrEqual(28);
        expect(stageFrames).toBe(0);

        channel.setVisualizerRenderingSuspended(false);
        pump(2500, 3500, 1000 / 60);
        expect(stageFrames).toBeGreaterThanOrEqual(55);
        expect(stageFrames).toBeLessThanOrEqual(63);

        // 4) Exit stage -> cancel handle; re-enter stage -> uncapped 'off' tracks display cadence cleanly.
        stageMounted = false;
        channel.cancelVisualizerAnimationFrame(stageHandle);
        stageFrames = 0;
        pump(3500, 3800, 1000 / 60);
        expect(stageFrames).toBe(0);

        stageMounted = true;
        limiter.setGlobalVisualizerFrameRate('off');
        stageHandle = channel.requestVisualizerAnimationFrame(tickStage);
        pump(3800, 4800, 1000 / 120);
        expect(stageFrames).toBeGreaterThanOrEqual(115);
        expect(setDisplayFrameRate).not.toHaveBeenCalled();
    });
});
