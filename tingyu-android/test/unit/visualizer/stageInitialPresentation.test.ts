// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { StageInitialHandoff, StageInitialPresentation, useStageSceneReadiness, type StageSceneReadiness } from '@/components/visualizer/StageSceneHandoff';

// The shared front/rear wrapper can report a visible render only on an actual renderer receipt.
vi.mock('@/components/visualizer/backgrounds/VisualizerBackgroundRenderer', () => ({ default: () => null }));
vi.mock('@/components/visualizer/stageSceneModules', () => ({ warmStageSceneModule: vi.fn(async () => {}) }));
let node: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let readiness: StageSceneReadiness | null;
const shown = vi.fn(), failed = vi.fn();
function Renderer() {
    readiness = useStageSceneReadiness();
    return React.createElement("canvas");
}
type Props = React.ComponentProps<typeof StageInitialPresentation>;
async function render(next: Partial<Props> = {}) {
    await act(async () => root.render(React.createElement(StageInitialPresentation, { mode: "hanabi", sceneId: 7, 
        identity: "A:epoch:lease:1", active: true, onPresented: shown, onFailure: failed, 
        children: React.createElement(Renderer), ...next })));
}
beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    node = document.createElement('div'); document.body.append(node);
    root = createRoot(node); shown.mockReset(); failed.mockReset();
});
afterEach(async () => { await act(async () => root.unmount()); node.remove(); });

it('does not count a mount, renders once on receipt and rejects failures after first frame', async () => {
    await render();
    expect(shown).not.toHaveBeenCalled();
    readiness!.painted(); readiness!.painted(); readiness!.failed('too-late');
    expect(shown).toHaveBeenCalledExactlyOnceWith('hanabi', 7, expect.any(Number));
    expect(failed).not.toHaveBeenCalled();
});

it('rejects stale lease/frame callbacks and isolated renderer errors allow the next candidate', async () => {
    await render();
    const stale = readiness!;
    await render({ identity: 'B:epoch:lease:2', sceneId: 8 });
    stale.painted(); stale.failed('stale-error');
    expect(shown).not.toHaveBeenCalled(); expect(failed).not.toHaveBeenCalled();
    const initial = readiness!;
    initial.failed('renderer-error'); initial.painted();
    expect(failed).toHaveBeenCalledExactlyOnceWith('hanabi', 8, 'renderer-error');
    expect(shown).not.toHaveBeenCalled();
    await render({ identity: 'B:epoch:lease:2', sceneId: 9, mode: 'monet' });
    readiness!.painted();
    expect(shown).toHaveBeenCalledExactlyOnceWith('monet', 9, expect.any(Number));
});

it('never reports an undisplayed or covered slot', async () => {
    await render({ active: false });
    expect(readiness).toBeNull();
    await render();
    const ready = readiness!;
    await render({ active: false });
    ready.painted(); ready.failed();
    expect(shown).not.toHaveBeenCalled(); expect(failed).not.toHaveBeenCalled();
    await render();
    readiness!.painted();
    expect(shown).toHaveBeenCalledExactlyOnceWith('hanabi', 7, expect.any(Number));
});

it('keeps the current visible frame during bounded candidate failure and never shows the failed candidate', async () => {
    const live = new Map<string, StageSceneReadiness | null>();
    function HandoffProbe({ style, preparing }: { style: string; preparing: boolean }) {
        live.set(style + ':' + preparing,useStageSceneReadiness());
        return React.createElement('canvas');
    }
    async function candidate(mode: Props['mode'], sceneId: number) {
        await act(async () => root.render(React.createElement(StageInitialHandoff, {
            mode, sceneId, identity: 'song-A', active: true, baseMode: 'classic', onPresented: shown, onFailure: failed,
            children: (style,preparing) => React.createElement(HandoffProbe,{style,preparing}),
        })));
    }
    await candidate('hanabi',7);
    expect(node.querySelector('[data-stage-scene=classic]')?.getAttribute('aria-hidden')).toBeNull();
    expect(node.querySelector('[data-stage-scene=hanabi]')?.getAttribute('aria-hidden')).toBe('true');
    const failedCandidate = live.get('hanabi:true')!;
    await act(async () => failedCandidate.failed('renderer-error'));
    expect(node.querySelector('[data-stage-scene=hanabi]')).toBeNull();
    expect(node.querySelector('[data-stage-scene=classic]')?.getAttribute('aria-hidden')).toBeNull();
    expect(failed).toHaveBeenCalledExactlyOnceWith('hanabi',7,'renderer-error',undefined);
    await candidate('monet',8);
    // A late warm candidate cannot replace the new fallback or report visibility.
    await act(async () => failedCandidate.painted());
    expect(node.querySelector('[data-stage-scene=monet]')?.getAttribute('aria-hidden')).toBe('true');
    expect(shown).not.toHaveBeenCalled();
    await act(async () => live.get('monet:true')!.painted());
    expect(node.querySelector('[data-stage-scene=classic]')).toBeNull();
    expect(node.querySelector('[data-stage-scene=monet]')?.getAttribute('aria-hidden')).toBeNull();
    await act(async () => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
    expect(shown).toHaveBeenCalledExactlyOnceWith('monet',8,expect.any(Number));
});

it('retains the proven style, with new track inputs, while a valid front decision is in flight', async () => {
    const receipts = new Map<string, StageSceneReadiness | null>();
    function Probe({ style, preparing, track }: { style: string; preparing: boolean; track: string }) {
        receipts.set(style+':'+preparing,useStageSceneReadiness());
        return React.createElement('div',{'data-lyric-track':track});
    }
    async function update(mode: Props['mode'], track: string, options: Partial<React.ComponentProps<typeof StageInitialHandoff>> = {}) {
        await act(async () => root.render(React.createElement(StageInitialHandoff, {
            mode, identity: track, active: true, baseMode:'classic', onPresented: shown, onFailure: failed,
            children: (style,preparing) => React.createElement(Probe,{style,preparing,track}),...options,
        })));
    }
    await update('hanabi','song-A',{sceneId: 10});
    await act(async () => receipts.get('hanabi:true')!.painted());
    await act(async () => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
    expect(node.querySelector('[data-stage-scene=hanabi]')?.getAttribute('aria-hidden')).toBeNull();

    await update('classic','song-B',{waitingForDecision:true});
    expect(node.querySelector('[data-stage-scene=classic]')).toBeNull();
    expect(node.querySelector('[data-stage-scene=hanabi] [data-lyric-track=song-B]')).not.toBeNull();
    await update('monet','song-B',{sceneId: 11});
    expect(node.querySelector('[data-stage-scene=monet]')?.getAttribute('aria-hidden')).toBe('true');
    expect(node.querySelector('[data-stage-scene=hanabi] [data-lyric-track=song-B]')).not.toBeNull();

    // User switches to manual during preparation: cancel the candidate and show manual immediately.
    await update('monet','song-B');
    expect(node.querySelector('[data-stage-scene=hanabi]')).toBeNull();
    expect(node.querySelector('[data-stage-scene=monet]')?.getAttribute('aria-hidden')).toBeNull();
    expect(shown).toHaveBeenCalledTimes(1);
});

it('commits the visible stage when the next automatic receipt exceeds its delivery budget', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const frames = new Map<string, StageSceneReadiness | null>();
    function Probe({ style, preparing, track }: { style: string; preparing: boolean; track: string }) {
        frames.set(style + ':' + preparing, useStageSceneReadiness());
        return React.createElement('canvas', { 'data-lyric-track': track });
    }
    const tick = () => act(async () => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
    const update = async (mode: Props['mode'], track: string, sceneId?: number, waitingForDecision?: boolean) =>
        act(async () => root.render(React.createElement(StageInitialHandoff, {
            mode, identity: track, sceneId, waitingForDecision, active: true, baseMode: 'still',
            children: (style, preparing) => React.createElement(Probe, { style, preparing, track }),
            onPresented: shown, onFailure: failed,
        })));
    try {
        await update('classic', 'A', 7);
        await act(async () => frames.get('classic:true')!.painted());
        await tick();
        await update('still', 'B', undefined, true);
        await act(async () => { await vi.advanceTimersByTimeAsync(1250); });
        expect(node.querySelector('[data-stage-scene=still]')).toBeNull();
        expect(node.querySelector('[data-stage-scene=classic] [data-lyric-track=B]')).not.toBeNull();
        await update('claddagh', 'B', 8);
        expect(node.querySelector('[data-stage-scene=claddagh]')).toBeNull();
        expect(failed).toHaveBeenCalledExactlyOnceWith('claddagh', 8, 'decision_delivery_timeout', 'classic');
        await update('classic', 'B', 9); // Native validates the retained style against the current pool.
        await tick();
        expect(shown).toHaveBeenLastCalledWith('classic', 9, expect.any(Number));
        expect(shown).toHaveBeenCalledTimes(2);
        expect(node.querySelector('[data-stage-scene=classic] [data-lyric-track=B]')).not.toBeNull();
    } finally { vi.useRealTimers(); }
});
