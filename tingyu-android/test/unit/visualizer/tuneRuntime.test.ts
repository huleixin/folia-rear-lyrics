// @vitest-environment jsdom
import React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { motionValue } from 'framer-motion';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import zhCN from '@/i18n/locales/zh-CN';
import { getVisualizerModeLabel } from '@/components/visualizer/registry';
import VisualizerTune from '@/components/visualizer/tune/VisualizerTune';
import { applyVisualizerTuningsToSettings, collectVisualizerTunings } from '@/components/visualizer/tuningRegistry';
import TuneSettingsPanel from '@/components/visualizer/tune/TuneSettingsPanel';
import { createRuntime, type RuntimeProps } from '@/components/visualizer/tune/runtime';
import { getShownScene } from '@/components/visualizer/tune/shownScene';
import { DEFAULT_TUNE_TUNING, normalizeTuneTuning, type TuneTuning } from '@/components/visualizer/tune/types';
import { readStoredTuneTuning } from '@/stores/visualizerSettingsPersistence';
import { useVisualizerSettingsStore } from '@/stores/useVisualizerSettingsStore';
import { compressConfig, decompressConfig } from '@/utils/appearanceCodec';
import { configureVisualizerFrameChannel, setVisualizerRenderingSuspended } from '@/utils/visualizerFrameChannel';

const minimalFpxBytes = new Uint8Array([70, 80, 88, 49, 2, 0, 0, 0, 1, 0, 0, 0, 65, 0, 0, 0, 3, 0, 160, 0, 96]);

const pixiHarness = vi.hoisted(() => {
    const instances: Array<{
        start: ReturnType<typeof vi.fn>;
        stop: ReturnType<typeof vi.fn>;
        render: ReturnType<typeof vi.fn>;
        destroy: ReturnType<typeof vi.fn>;
        rendererResize: ReturnType<typeof vi.fn>;
        ticker: {
            maxFPS: number;
            deltaMS: number;
            started: boolean;
            start: ReturnType<typeof vi.fn>;
            stop: ReturnType<typeof vi.fn>;
            add: ReturnType<typeof vi.fn>;
            remove: ReturnType<typeof vi.fn>;
        };
        destroyedMeshes: number;
        destroyedContainers: number;
    }> = [];
    return { instances };
});

vi.mock('../../../src/components/visualizer/loadPixi', () => ({
    loadPixi: async () => {
        const tickerCallbacks = new Set<() => void>();
        let currentApp: (typeof pixiHarness.instances)[number] | null = null;

        class MockContainer {
            children: unknown[] = [];
            destroyed = false;
            addChild(...items: unknown[]) {
                this.children.push(...items);
            }
            destroy() {
                this.destroyed = true;
                if (currentApp) currentApp.destroyedContainers += 1;
            }
        }
        class MockPoint {
            x = 0;
            y = 0;
            set(x: number, y = x) {
                this.x = x;
                this.y = y;
            }
        }
        class MockSprite extends MockContainer {
            anchor = new MockPoint();
            scale = new MockPoint();
            position = new MockPoint();
            visible = true;
            alpha = 1;
            width = 0;
            height = 0;
            texture: unknown;
            constructor(texture: unknown) {
                super();
                this.texture = texture;
            }
        }
        class MockRectangle {
            constructor(public x = 0, public y = 0, public width = 0, public height = 0) {}
        }
        class MockSource {
            width = 40;
            height = 10;
            update = vi.fn();
            destroy = vi.fn();
        }
        class MockTexture {
            source: MockSource;
            frame: MockRectangle;
            constructor(opts?: { source?: MockSource; frame?: MockRectangle }) {
                this.source = opts?.source ?? new MockSource();
                this.frame = opts?.frame ?? new MockRectangle(0, 0, 40, 10);
            }
            update = vi.fn();
            destroy = vi.fn();
        }
        class MockMesh {
            destroyed = false;
            destroy() {
                this.destroyed = true;
                if (currentApp) currentApp.destroyedMeshes += 1;
            }
        }
        class MockUniformGroup {
            uniforms: Record<string, unknown> = { uPrism: 0 };
            update = vi.fn();
        }
        class MockGeometry { destroy = vi.fn(); }
        class MockShader { destroy = vi.fn(); }
        class MockApplication {
            canvas = document.createElement('canvas');
            stage = new MockContainer();
            screen = { width: 800, height: 600 };
            renderer = {
                name: 'webgl',
                type: 1,
                resolution: 1,
                resize: vi.fn((w: number, h: number, res: number) => {
                    this.screen.width = w;
                    this.screen.height = h;
                    this.renderer.resolution = res;
                }),
            };
            ticker = {
                maxFPS: 0,
                deltaMS: 16.6,
                started: false,
                start: vi.fn(() => { this.ticker.started = true; }),
                stop: vi.fn(() => { this.ticker.started = false; }),
                add: vi.fn((cb: () => void) => { tickerCallbacks.add(cb); }),
                remove: vi.fn((cb: () => void) => { tickerCallbacks.delete(cb); }),
                trigger: () => { for (const cb of tickerCallbacks) cb(); },
            };
            start = vi.fn(() => {
                this.ticker.started = true;
            });
            stop = vi.fn(() => {
                this.ticker.started = false;
            });
            render = vi.fn();
            destroy = vi.fn(() => {
                this.canvas.remove();
            });
            async init() {
                currentApp = {
                    start: this.start,
                    stop: this.stop,
                    render: this.render,
                    destroy: this.destroy,
                    rendererResize: this.renderer.resize,
                    ticker: this.ticker,
                    destroyedMeshes: 0,
                    destroyedContainers: 0,
                };
                pixiHarness.instances.push(currentApp);
            }
        }
        return {
            Application: MockApplication,
            Container: MockContainer,
            Sprite: MockSprite,
            Rectangle: MockRectangle,
            CanvasSource: MockSource,
            BufferImageSource: MockSource,
            Texture: MockTexture,
            Mesh: MockMesh,
            UniformGroup: MockUniformGroup,
            Geometry: MockGeometry,
            Shader: MockShader,
            GlProgram: { from: vi.fn(() => ({})) },
            RendererType: { WEBGL: 1 },
        };
    },
}));

const theme = {
    name: 'Dark',
    backgroundColor: '#111827',
    primaryColor: '#f9fafb',
    accentColor: '#38bdf8',
    secondaryColor: '#9ca3af',
    fontStyle: 'sans' as const,
    animationIntensity: 'normal' as const,
};

function makeProps(overrides: Partial<RuntimeProps> = {}): RuntimeProps {
    return {
        currentTime: motionValue(1.5),
        currentLineIndex: 0,
        lines: [{ fullText: 'A long English lyric line for wrapping verification across screens', startTime: 0, endTime: 5, words: [] }],
        theme,
        audioPower: motionValue(120),
        audioBands: {
            bass: motionValue(80),
            lowMid: motionValue(60),
            mid: motionValue(50),
            vocal: motionValue(40),
            treble: motionValue(30),
            spectrum: motionValue(new Uint8Array(16).fill(40)),
        },
        paused: false,
        staticMode: false,
        showText: true,
        seed: 'track-1',
        transparent: false,
        reserveTop: 0,
        character: 'claude',
        scene: 'auto',
        keywordColors: true,
        ...overrides,
    };
}

function makeFakeCanvasContext() {
    return {
        font: '',
        textBaseline: 'alphabetic',
        textAlign: 'left',
        fillStyle: '',
        strokeStyle: '',
        globalAlpha: 1,
        imageSmoothingEnabled: false,
        canvas: { width: 160, height: 100 },
        clearRect: vi.fn(),
        fillRect: vi.fn(),
        fillText: vi.fn(),
        strokeRect: vi.fn(),
        beginPath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        stroke: vi.fn(),
        arc: vi.fn(),
        fill: vi.fn(),
        measureText: vi.fn(() => ({ width: 6 })),
        getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(16 * 32 * 4) })),
        drawImage: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        scale: vi.fn(),
    } as unknown as CanvasRenderingContext2D;
}

describe('Tune Tingyu integration, lifecycle and persistence', () => {
    let resizeObservers: Array<{ cb: ResizeObserverCallback }> = [];
    let hiddenFlag = false;
    let mountedRoot: Root | null = null;

    beforeEach(() => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        pixiHarness.instances.length = 0;
        resizeObservers = [];
        hiddenFlag = false;
        localStorage.clear();
        useVisualizerSettingsStore.getState().handleResetTuneTuning();
        setVisualizerRenderingSuspended(false);

        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            status: 200,
            arrayBuffer: async () => minimalFpxBytes.buffer.slice(0),
        })));
        vi.stubGlobal('ResizeObserver', class {
            cb: ResizeObserverCallback;
            constructor(cb: ResizeObserverCallback) {
                this.cb = cb;
                resizeObservers.push({ cb });
            }
            observe = vi.fn();
            disconnect = vi.fn();
            unobserve = vi.fn();
        });
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => makeFakeCanvasContext()) as never);
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hiddenFlag });
    });

    afterEach(() => {
        if (mountedRoot) {
            act(() => { mountedRoot?.unmount(); });
            mountedRoot = null;
        }
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        setVisualizerRenderingSuspended(false);
        delete (globalThis as { __tuneDebug?: unknown }).__tuneDebug;
    });

    it('keeps original name 调谐, persists tuning, and round-trips via appearanceCodec', () => {
        const zhLabel = getVisualizerModeLabel('tune', key => {
            const parts = key.split('.');
            let cur: unknown = zhCN;
            for (const p of parts) cur = (cur as Record<string, unknown> | undefined)?.[p];
            return typeof cur === 'string' ? cur : key;
        });
        expect(zhLabel).toBe('调谐');

        const edited: TuneTuning = { character: 'gemini', scene: 'room', keywordColors: false };
        useVisualizerSettingsStore.getState().handleSetTuneTuning(edited);
        expect(readStoredTuneTuning()).toEqual(edited);
        expect(normalizeTuneTuning({ character: 'unknown', scene: 'bad', keywordColors: 'no' })).toEqual(DEFAULT_TUNE_TUNING);

        const bundle = collectVisualizerTunings({ tuneTuning: edited });
        const decoded = decompressConfig(compressConfig({ visualizerMode: 'tune', visualizerTunings: bundle }));
        const setter = vi.fn();
        applyVisualizerTuningsToSettings({ handleSetTuneTuning: setter }, decoded.visualizerTunings);
        expect(decoded.visualizerMode).toBe('tune');
        expect(decoded.visualizerTunings?.tune).toEqual(edited);
        expect(setter).toHaveBeenCalledWith(edited);
        expect(decompressConfig(compressConfig({ visualizerMode: 'tune', tuneTuning: edited })).tuneTuning).toEqual(edited);
    });

    it('renders TuneSettingsPanel with scene switcher, keyword toggle, and 8 character portraits', () => {
        const container = document.createElement('div');
        document.body.appendChild(container);
        mountedRoot = createRoot(container);
        const onChange = vi.fn();

        act(() => {
            mountedRoot!.render(React.createElement(TuneSettingsPanel, {
                t: (k: string) => k,
                isDaylight: false,
                theme,
                controlCardBg: 'rgba(0,0,0,0.5)',
                rangeInputClass: '',
                tuneTuning: { character: 'claude', scene: 'hills', keywordColors: true },
                onTuneTuningChange: onChange,
            } as React.ComponentProps<typeof TuneSettingsPanel>));
        });

        const radios = container.querySelectorAll('[role="radio"]');
        expect(radios.length).toBe(8);
        const deepseekBtn = [...radios].find(btn => btn.textContent?.includes('options.tuneName_deepseek')) as HTMLButtonElement;
        expect(deepseekBtn).toBeTruthy();
        act(() => { deepseekBtn.click(); });
        expect(onChange).toHaveBeenCalledWith({ character: 'deepseek' });

        const nextBtn = [...container.querySelectorAll('button')].find(btn => btn.textContent === 'options.tuneScene_room') as HTMLButtonElement;
        expect(nextBtn).toBeTruthy();
        act(() => { nextBtn.click(); });
        expect(onChange).toHaveBeenCalledWith({ scene: 'room' });

        const toggle = container.querySelector('[role="switch"]') as HTMLButtonElement;
        expect(toggle.getAttribute('aria-checked')).toBe('true');
        act(() => { toggle.click(); });
        expect(onChange).toHaveBeenCalledWith({ keywordColors: false });
        container.remove();
    });

    it('supports portrait/landscape resize, pause/seek, rapid swaps, instrumental tracks, FPS channel, background suspend, and teardown', async () => {
        const host = document.createElement('div');
        let clientW = 390;
        let clientH = 844;
        Object.defineProperty(host, 'clientWidth', { configurable: true, get: () => clientW });
        Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => clientH });
        const ac = new AbortController();
        let props = makeProps({ scene: 'auto' });

        configureVisualizerFrameChannel(30, (req, cancel, rate) => ({
            setFrameRate: vi.fn(),
            getFrameRate: () => rate,
            requestAnimationFrame: req,
            cancelAnimationFrame: cancel,
            setSuspended: vi.fn(),
            hasPending: () => false,
            flushPending: vi.fn(),
            dispose: vi.fn(),
        }));

        const runtime = await createRuntime(host, { seed: props.seed!, lines: props.lines }, ac.signal, () => props);
        const app = pixiHarness.instances[0];
        expect(app).toBeTruthy();
        expect(app.ticker.maxFPS).toBe(30);
        expect(app.start).toHaveBeenCalledTimes(1);
        expect(getShownScene()).not.toBeNull();

        // Orientation switch portrait -> landscape rebuilds grid & renderer without destroying app
        clientW = 844;
        clientH = 390;
        resizeObservers.forEach(ro => ro.cb([], {} as ResizeObserver));
        expect(app.rendererResize).toHaveBeenCalledWith(844, 390, expect.any(Number));
        expect(app.destroyedMeshes).toBeGreaterThanOrEqual(1);

        // Pause & seek renders once and stops ticker
        app.stop.mockClear();
        app.render.mockClear();
        props = makeProps({ paused: true });
        props.currentTime.set(12.5);
        runtime.refresh();
        expect(app.stop).toHaveBeenCalled();
        expect(app.render).toHaveBeenCalled();

        // Resume, rapid track swaps including instrumental empty-lyric track
        props = makeProps({ paused: false });
        runtime.refresh();
        runtime.swap({ seed: 'track-2-instrumental', lines: [] });
        runtime.swap({ seed: 'track-3-cjk', lines: [{ fullText: '星光与夜风一起飘过窗边', startTime: 0, endTime: 4, words: [] }] });
        expect(getShownScene()).not.toBeNull();

        // Background visibility suspension stops loop and resumes on foreground return
        app.stop.mockClear();
        hiddenFlag = true;
        document.dispatchEvent(new Event('visibilitychange'));
        expect(app.stop).toHaveBeenCalled();

        app.start.mockClear();
        hiddenFlag = false;
        document.dispatchEvent(new Event('visibilitychange'));
        expect(app.start).toHaveBeenCalled();

        // Global visualizer suspension stops loop too
        app.ticker.stop.mockClear();
        setVisualizerRenderingSuspended(true);
        expect(app.ticker.stop).toHaveBeenCalled();

        // Destroy frees WebGL context, removes canvas, clears shownScene
        runtime.destroy();
        expect(app.destroy).toHaveBeenCalled();
        expect(host.querySelector('canvas')).toBeNull();
        expect(getShownScene()).toBeNull();
    });

    it('mounts and unmounts VisualizerTune repeatedly without leaking runtimes or failing on empty/instrumental lines', async () => {
        for (let cycle = 0; cycle < 3; cycle += 1) {
            const container = document.createElement('div');
            document.body.appendChild(container);
            const root = createRoot(container);
            const time = motionValue(cycle === 1 ? 0 : 1.5);
            await act(async () => {
                root.render(React.createElement(VisualizerTune, {
                    currentTime: time,
                    currentLineIndex: cycle === 1 ? -1 : 0,
                    lines: cycle === 1 ? [] : [{ fullText: '反复进出舞台与纯音乐切换', startTime: 0, endTime: 4, words: [] }],
                    theme,
                    audioPower: motionValue(80),
                    audioBands: makeProps().audioBands,
                    seed: `cycle-${cycle}`,
                    showText: true,
                    tuneTuning: { character: 'folia', scene: 'flight', keywordColors: true },
                }));
                await Promise.resolve();
                await Promise.resolve();
            });
            await act(async () => {
                root.unmount();
            });
            container.remove();
        }
        expect(pixiHarness.instances.length).toBe(3);
        for (const inst of pixiHarness.instances) {
            expect(inst.destroy).toHaveBeenCalledTimes(1);
        }
        expect(getShownScene()).toBeNull();
    });
});
