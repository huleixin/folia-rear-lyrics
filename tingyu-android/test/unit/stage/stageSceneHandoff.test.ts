// @vitest-environment jsdom
import { act, createElement, useContext, useEffect, useLayoutEffect, type ComponentProps, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StageSceneHandoff, useStageSceneReadiness, type StageSceneProposal } from '../../../src/components/visualizer/StageSceneHandoff';

import type { VisualizerBackgroundRenderProps } from '../../../src/components/visualizer/backgrounds/definition';
import { StageSharedBackdrop, sameStageBackdrop } from '../../../src/components/visualizer/StageSharedBackdrop';

vi.mock('../../../src/components/visualizer/backgrounds/VisualizerBackgroundRenderer', () => ({
    default: ({ coverUrl }: VisualizerBackgroundRenderProps) => createElement('canvas', { 'data-cover': coverUrl }),
}));

const warm = vi.hoisted(() => vi.fn<(style: string) => Promise<void>>());
vi.mock('../../../src/components/visualizer/stageSceneModules', () => ({ warmStageSceneModule: warm }));

type Props = Omit<ComponentProps<typeof StageSceneHandoff>, 'children'>;
const target: StageSceneProposal = { id: 1, style: 'cadenza', positionMs: 32500 };
const slot = (root: HTMLElement, name: string) => root.querySelector<HTMLElement>('[data-stage-scene="' + name + '"]');

describe('stage handoff', () => {
    let container: HTMLDivElement;
    let root: ReturnType<typeof createRoot>;
    let paint: (() => void) | undefined;
    let fail: (() => void) | undefined;
    let callbacks: Pick<Props, 'onReady' | 'onFailure' | 'onPresented'>;
    let removed: string[];
    beforeEach(() => {
        warm.mockReset().mockResolvedValue(undefined);
        vi.useFakeTimers();
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => window.setTimeout(() => callback(performance.now()), 16));
        vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id));
        Object.defineProperty(document, 'hidden', { configurable: true, value: false });
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
        paint = fail = undefined;
        stageBackdrop = undefined;
        removed = [];
        callbacks = { onReady: vi.fn(), onFailure: vi.fn(), onPresented: vi.fn() };
    });
    afterEach(() => {
        act(() => root.unmount());
        container.remove();
        Reflect.deleteProperty(document, 'hidden');
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    const backdrop = { coverUrl: 'same-song-cover' } as VisualizerBackgroundRenderProps;
    let stageBackdrop: VisualizerBackgroundRenderProps | undefined;

    function Scene({ mode }: { mode: string }) {
        const readiness = useStageSceneReadiness();
        const sharing = useContext(StageSharedBackdrop);
        const setActive = sharing?.setActive;
        useLayoutEffect(() => { if (stageBackdrop) setActive?.(stageBackdrop); }, [setActive, stageBackdrop]);
        const reused = !!stageBackdrop && sameStageBackdrop(sharing?.active, stageBackdrop);
        const markReused = sharing?.markReused;
        useLayoutEffect(() => { markReused?.(reused); }, [markReused, reused]);
        const needsBackdrop = !!stageBackdrop && !setActive && !reused;
        useEffect(() => () => { removed.push(mode); }, [mode]);
        useEffect(() => {
            if (!readiness) return;
            paint = readiness.painted;
            fail = readiness.failed;
        }, [readiness]);
        return createElement('canvas', { width: 750, height: 420, 'data-local-backdrop': needsBackdrop || undefined });
    }

    function draw(stage: Partial<Props>) {
        act(() => root.render(createElement(StageSceneHandoff, {
            mode: 'classic', enabled: true, identity: 'track-1', proposal: target, ...callbacks, ...stage,
            children: (mode): ReactNode => createElement(Scene, { mode }),
        })));
    }

    it('keeps outgoing visible and reuses the exact prepared canvas only after authoritative commit', () => {
        draw({});
        const outgoing = slot(container, 'classic');
        const incoming = slot(container, 'cadenza');
        const preparedCanvas = incoming?.querySelector('canvas');
        expect(incoming?.style.visibility).toBe('hidden');
        expect(outgoing?.style.visibility).toBe('');
        act(() => paint?.());
        expect(callbacks.onReady).toHaveBeenCalledExactlyOnceWith(target, expect.objectContaining({ painted: expect.any(Number) }));
        expect(slot(container, 'classic')).toBe(outgoing);
        expect(slot(container, 'cadenza')?.style.opacity).toBe('0');
        draw({ mode: 'cadenza', proposal: undefined, sceneId: 1 });
        expect(slot(container, 'classic')).toBeNull();
        expect(removed).toEqual(['classic']);
        expect(slot(container, 'cadenza')?.querySelector('canvas')).toBe(preparedCanvas);
        expect(slot(container, 'cadenza')?.style.opacity).toBe('');
        act(() => { vi.runOnlyPendingTimers(); });
        expect(callbacks.onPresented).toHaveBeenCalledOnce();
    });

    it('reuses one unchanged backdrop before, during and after a compatible handoff', () => {
        stageBackdrop = backdrop;
        draw({ proposal: undefined });
        const original = container.querySelector('[data-stage-background="shared"] canvas');
        expect(original).not.toBeNull();
        const hanabi = { ...target, style: 'hanabi' as const };
        draw({ proposal: hanabi });
        expect(container.querySelector('[data-local-backdrop]')).toBeNull();
        expect(container.querySelector('[data-stage-background="shared"] canvas')).toBe(original);
        act(() => paint?.());
        draw({ mode: 'hanabi', sceneId: hanabi.id, proposal: undefined });
        expect(container.querySelector('[data-stage-background="shared"] canvas')).toBe(original);
        // A new track and a changed mode cannot reuse the old track's backdrop.
        stageBackdrop = { ...backdrop, coverUrl: 'other-song-cover' };
        draw({ mode: 'hanabi', identity: 'track-2', proposal: undefined });
        expect(container.querySelector('canvas[data-cover="same-song-cover"]')).toBeNull();
        expect(container.querySelector('canvas[data-cover="other-song-cover"]')).not.toBeNull();
        draw({ mode: 'still', proposal: undefined });
        expect(container.querySelector('[data-stage-background="shared"]')).toBeNull();
    });

    it('does not recreate a candidate-local backdrop on commit from an unsupported style', () => {
        stageBackdrop = backdrop;
        const hanabi = { ...target, style: 'hanabi' as const };
        draw({ mode: 'tempera', proposal: hanabi });
        const local = slot(container, 'hanabi')?.querySelector('[data-local-backdrop]');
        expect(local).not.toBeNull();
        act(() => paint?.());
        draw({ mode: 'hanabi', sceneId: hanabi.id, proposal: undefined });
        expect(slot(container, 'hanabi')?.querySelector('[data-local-backdrop]')).toBe(local);
        expect(container.querySelector('[data-stage-background="shared"]')).toBeNull();
    });

    it('never shares an incompatible background', () => {
        expect(sameStageBackdrop(backdrop, { ...backdrop, coverUrl: 'different-cover' })).toBe(false);
        expect(sameStageBackdrop(backdrop, { ...backdrop, staticMode: true })).toBe(false);
        expect(sameStageBackdrop(backdrop, { ...backdrop, paused: true })).toBe(false);
    });

    it('retires superseded same-target preparation without letting a stale callback arm the new ticket', () => {
        draw({});
        const latePaint = paint;
        const firstHidden = slot(container, 'cadenza');
        const second = { ...target, id: 2 };
        draw({ proposal: second });
        expect(slot(container, 'cadenza')).not.toBe(firstHidden);
        act(() => latePaint?.());
        expect(callbacks.onReady).not.toHaveBeenCalled();
        act(() => paint?.());
        expect(callbacks.onReady).toHaveBeenCalledExactlyOnceWith(second, expect.objectContaining({ painted: expect.any(Number) }));
    });

    it('drops the failed target after an early ready receipt, preserving outgoing until native responds', () => {
        draw({});
        act(() => paint?.());
        act(() => fail?.());
        expect(callbacks.onReady).toHaveBeenCalledOnce();
        expect(callbacks.onFailure).toHaveBeenCalledExactlyOnceWith(target, 'renderer-error', expect.objectContaining({ painted: expect.any(Number) }));
        expect(slot(container, 'classic')).not.toBeNull();
        expect(slot(container, 'cadenza')).toBeNull();
        expect(callbacks.onPresented).not.toHaveBeenCalled();
    });

    it('drops the hidden target on first-frame timeout without restarting the timer on unrelated rerenders', () => {
        draw({});
        act(() => { vi.advanceTimersByTime(900); });
        draw({ onFailure: vi.fn() });
        act(() => { vi.advanceTimersByTime(205); });
        expect(slot(container, 'classic')).not.toBeNull();
        expect(slot(container, 'cadenza')).toBeNull();
    });

    it('loads only the nominated module when eligible; no speculation while off or idle', () => {
        draw({ enabled: false });
        draw({ proposal: undefined });
        expect(warm).not.toHaveBeenCalled();
        draw({ });
        draw({ onFailure: vi.fn() });
        expect(warm.mock.calls).toEqual([['cadenza']]);
    });

    it('distinguishes a module error and never applies its failure to a replacement', async () => {
        let reject!: (error: Error) => void;
        warm.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail; }));
        warm.mockRejectedValueOnce(new Error('unavailable chunk'));
        draw({});
        const hidden = slot(container, 'cadenza');
        const replacement: StageSceneProposal = { ...target, id: 2, style: 'hanabi' };
        draw({ proposal: replacement });
        act(() => { hidden?.dispatchEvent(new Event('webglcontextlost')); });
        await act(async () => { reject(new Error('stale failure')); });
        expect(callbacks.onFailure).toHaveBeenCalledExactlyOnceWith(replacement, 'module-load-failed', expect.any(Object));
        expect(slot(container, 'classic')).not.toBeNull();
    });

    it('pausing or leaving makes both pending draws and the old watchdog stale', () => {
        draw({});
        const latePaint = paint;
        draw({ enabled: false });
        act(() => latePaint?.());
        act(() => { vi.advanceTimersByTime(1400); });
        expect(slot(container, 'cadenza')).toBeNull();
        expect(slot(container, 'classic')).not.toBeNull();
        expect(callbacks.onReady).not.toHaveBeenCalled();
        expect(callbacks.onFailure).not.toHaveBeenCalled();
    });
});
