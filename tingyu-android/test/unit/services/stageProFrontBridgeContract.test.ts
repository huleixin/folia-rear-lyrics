import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
    getMatchingStageProOutput,getMatchingWorkshopStageOutput, offerStageProFeatures, setFrontStageProVisible, startFrontStageProRuntime,
    useStageProRuntimeDocument,
} from '@/services/stageProRuntimeBridge';
import { BUILTIN_VISUALIZER_MODES } from '@/types/visualizerModes';

// Exercise the production Capacitor subscriber with controllable process-boundary receipts.
const bridge = vi.hoisted(() => ({
    runtimeState: vi.fn(),
    runtimeAction: vi.fn(),
    features: vi.fn(),
    addListener: vi.fn(),
    remove: vi.fn(),
    warm: vi.fn(),
}));

vi.mock('@capacitor/core', async importOriginal => ({
    ...await importOriginal<typeof import('@capacitor/core')>(),
    registerPlugin: () => bridge,
}));
vi.mock('@/components/visualizer/stageSceneModules', async importOriginal => ({
    ...await importOriginal<typeof import('@/components/visualizer/stageSceneModules')>(),
    warmStageSceneModule: bridge.warm,
}));
vi.mock('@/utils/platform', () => ({ isAndroidNativeRuntime: () => true }));

const deferred = <T>() => {
    let resolve!: (next: T) => void;
    const promise = new Promise<T>(accept => { resolve = accept; });
    return { promise, resolve };
};
const flush = async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve();
};
const doc = (revision: number, trackId: string, active = true, stage: 'still' | 'sonnet' = 'still') => ({
    revision, entitled: active, installed: active, screens: { front: { mode: 'smart' } },
    outputs: {
        front: { trackId, stage, mode: 'smart' as const, reason: 'test-rhythm' },
        rear: { trackId, stage: 'claddagh' as const, mode: 'smart' as const, reason: 'test-atmosphere' },
    },
});

let event: (value: ReturnType<typeof doc>) => void;
let pulse: (value: Pick<ReturnType<typeof doc>, 'revision' | 'outputs'>) => void;
const cleanup = new Set<() => void>();
const start = () => {
    const dispose = startFrontStageProRuntime();
    cleanup.add(dispose);
    return () => { cleanup.delete(dispose); dispose(); };
};

beforeEach(() => {
    vi.clearAllMocks();
    bridge.addListener.mockReset().mockImplementation(async (name, callback) => {
        if (name === 'runtimeChanged') event = callback;
        if (name === 'runtimeOutput') pulse = callback;
        return { remove: name === 'runtimeChanged' ? bridge.remove : vi.fn().mockResolvedValue(undefined) };
    });
    bridge.remove.mockReset().mockResolvedValue(undefined);
    bridge.runtimeAction.mockReset().mockResolvedValue(undefined);
    bridge.runtimeState.mockReset().mockResolvedValue(doc(1, 'online:qq:1'));
    bridge.features.mockReset().mockResolvedValue(undefined);
});
afterEach(async () => {
    for (const dispose of cleanup) dispose();
    cleanup.clear();
    await flush();
});

it('cannot replace newer native state with the delayed initial Capacitor read', async () => {
    const delayed = deferred<ReturnType<typeof doc>>();
    bridge.runtimeState.mockReturnValue(delayed.promise);
    start();
    await flush();
    expect(bridge.addListener).toHaveBeenCalledWith('runtimeChanged', expect.any(Function));
    expect(bridge.runtimeState).toHaveBeenCalledTimes(1);

    event(doc(3, 'online:netease:1'));
    delayed.resolve(doc(1, 'online:qq:1'));
    await flush();
    const current = useStageProRuntimeDocument.getState().document;
    expect(current?.revision).toBe(3);
    expect(getMatchingStageProOutput(current, 'online:qq:1')).toBeNull();
    expect(getMatchingStageProOutput(current, 'online:netease:1')?.stage).toBe('still');
    expect(getMatchingStageProOutput({ ...doc(4, 'online:netease:1'), installed: false }, 'online:netease:1')).toBeNull();
    expect(getMatchingStageProOutput(doc(5, 'online:netease:1', false), 'online:netease:1')).toBeNull();
});

it('retiring the front Activity cannot clobber a new front subscriber or write to the rear screen', async () => {
    const delayed = deferred<ReturnType<typeof doc>>();
    bridge.runtimeState.mockReturnValueOnce(delayed.promise);
    const stop = start();
    await flush();
    const retiredEvent = event;

    setFrontStageProVisible(true);
    await flush();
    offerStageProFeatures({ trackId: 'online:qq:1', bpm: 120 });
    stop();
    offerStageProFeatures({ trackId: 'online:qq:2', bpm: 124 });
    await flush();
    expect(bridge.features.mock.calls).toEqual([[{ trackId: 'online:qq:1', bpm: 120 }]]);
    expect(bridge.remove).toHaveBeenCalledTimes(1);
    expect(useStageProRuntimeDocument.getState().document).toBeNull();

    bridge.runtimeState.mockResolvedValue(doc(5, 'online:qq:3'));
    start();
    await flush();
    event(doc(6, 'online:qq:4'));
    delayed.resolve(doc(2, 'online:qq:2'));
    retiredEvent(doc(7, 'online:qq:2'));
    await flush();
    expect(useStageProRuntimeDocument.getState().document?.revision).toBe(6);
    expect(bridge.runtimeAction.mock.calls).toContainEqual([{ op: 'visibility', screen: 'front', active: false }]);
    expect(bridge.runtimeAction.mock.calls.every(([action]) => action.screen === 'front')).toBe(true);
});


it('ignores an out-of-order live Capacitor event after a newer lease for the same logical song', async () => {
    start();
    await flush();
    // Native plugin posts listener delivery on an IO scope. An older receipt may arrive last
    // even when the selected track key is again A and therefore indistinguishable by key alone.
    event(doc(3, 'online:qq:a'));
    event(doc(4, 'online:qq:b'));
    event(doc(5, 'online:qq:a', true, 'sonnet'));
    event(doc(3, 'online:qq:a'));
    await flush();
    const document = useStageProRuntimeDocument.getState().document;
    expect(document?.revision).toBe(5);
    expect(getMatchingStageProOutput(document, 'online:qq:a')?.stage).toBe('sonnet');
});

it('sends only the latest front visibility after a slow earlier bridge call', async () => {
    const first = deferred<unknown>();
    // End the last test at hidden. Let the next visible write remain in flight.
    start();
    await flush();
    bridge.runtimeAction.mockClear().mockReturnValueOnce(first.promise);
    setFrontStageProVisible(true);
    setFrontStageProVisible(false);
    setFrontStageProVisible(true);
    await flush();
    expect(bridge.runtimeAction.mock.calls).toEqual([[{ op: 'visibility', screen: 'front', active: true }]]);
    setFrontStageProVisible(false);
    first.resolve(undefined);
    await flush();
    expect(bridge.runtimeAction.mock.calls).toEqual([
        [{ op: 'visibility', screen: 'front', active: true }],
        [{ op: 'visibility', screen: 'front', active: false }],
    ]);
});

it('keeps the newest rhythm output separate from settings and requires the current output lease', async () => {
    const key = 'online:qq:a';
    const latest = doc(4, key, true, 'sonnet');
    const front = { ...latest.outputs.front, epoch: 'A-2', outputSessionId: 'session-2', params: { motionScale: 1.1 } };
    const outputs = { ...latest.outputs, front };
    const delayed = deferred<ReturnType<typeof doc>>();
    bridge.runtimeState.mockReturnValue(delayed.promise);
    start();
    await flush();
    pulse({ revision: 4, outputs });
    delayed.resolve(doc(2, key));
    await flush();
    expect(useStageProRuntimeDocument.getState().document?.revision).toBe(4);

    const config = doc(3, key);
    event({ ...config, screens: { front: { mode: 'fixed' } } });
    pulse({ revision: 3, outputs: config.outputs });
    const current = useStageProRuntimeDocument.getState().document;
    expect(current?.screens?.front?.mode).toBe('fixed');
    expect(getMatchingStageProOutput(current, key, undefined, { songKey: key, epoch: 'A-1', sessionId: 'session-1' })).toBeNull();
    expect(getMatchingStageProOutput(current, key, undefined, { songKey: key, epoch: 'A-2', sessionId: 'session-2' })).toMatchObject(front);

    event(doc(5, key, false));
    pulse({ revision: 4, outputs });
    expect(getMatchingStageProOutput(useStageProRuntimeDocument.getState().document, key)).toBeNull();
});

it('retries front visibility when real entitlement arrives without hiding or remounting', async () => {
    const key = 'online:qq:a';
    bridge.runtimeAction.mockImplementation(async (request) => request.active ? { error: 'not_entitled' } : undefined);
    bridge.runtimeState.mockResolvedValue(doc(1, key, false));
    start();
    await flush();
    setFrontStageProVisible(true);
    await flush();
    expect(bridge.runtimeAction.mock.calls.filter(([call]) => call.active)).toHaveLength(1);
    expect(getMatchingStageProOutput(useStageProRuntimeDocument.getState().document, key)).toBeNull();

    bridge.runtimeAction.mockResolvedValue(doc(3, key));
    event(doc(2, key));
    await flush();
    expect(bridge.runtimeAction.mock.calls.filter(([call]) => call.active)).toHaveLength(2);
    expect(getMatchingStageProOutput(useStageProRuntimeDocument.getState().document, key)?.stage).toBe('still');
});

it('processes identity-scoped music samples without notifying any React-store subscriber', async () => {
    start();
    await flush();
    const baseline = doc(12, 'music:fixture');
    const front = { ...baseline.outputs.front, stage: 'hanabi' as const, rhythm: true,
        epoch: 'e1', outputSessionId: 'ordinary-driver', generation: 19 };
    event({ ...baseline, outputs: { ...baseline.outputs, front } } as unknown as ReturnType<typeof doc>);
    const previous = useStageProRuntimeDocument.getState();
    const storeListener = vi.fn();
    const unsubscribe = useStageProRuntimeDocument.subscribe(storeListener);
    try {
        for (let sequence = 1; sequence <= 8; sequence++) {
            const live = { ...front, music: { sequence, rms: sequence / 10, low: .7, mid: .3, high: .4,
                transient: .8, shortEnergy: .6, longEnergy: .4 } };
            pulse({ revision: 12 + sequence, outputs: { ...baseline.outputs, front: live } } as unknown as Parameters<typeof pulse>[0]);
        }
        expect(storeListener).not.toHaveBeenCalled();
        expect(useStageProRuntimeDocument.getState()).toBe(previous);
        expect(useStageProRuntimeDocument.getState().document?.outputs?.front).not.toHaveProperty('music');
    } finally { unsubscribe(); }
});

it('advertises all supported renderer IDs without eager prewarm, and clears the list when the front closes', async () => {
    start();
    await flush();
    const state = {
        ...doc(3, 'music:fixture'),
        showSwitchAvailable: true,
        screens: { front: { mode: 'smart', showSwitch: true } },
    };
    event(state);
    setFrontStageProVisible(true);
    await flush();
    expect(bridge.runtimeAction.mock.calls).toContainEqual([
        { op: 'show-renderers', screen: 'front', styles: [...BUILTIN_VISUALIZER_MODES] },
    ]);
    expect(bridge.warm).not.toHaveBeenCalled();
    setFrontStageProVisible(false);
    await flush();
    const renderers = bridge.runtimeAction.mock.calls.filter(([request]) => request.op === 'show-renderers');
    expect(renderers.at(-1)).toEqual([{ op: 'show-renderers', screen: 'front', styles: [] }]);
    expect(bridge.warm).not.toHaveBeenCalled();
});

it('never starts a workshop decision for a temporary lease or incomplete new-song epoch',()=>{
    const track='local:next',session='accepted-lease',epoch='local:next#8';
    const state={...doc(8,track),outputs:{front:{...doc(8,track).outputs.front,workshopStageId:'ext:folium.moonfall',outputSessionId:session,epoch}}};
    const incomplete={sessionId:'temporary-lease',songKey:track,epoch:''};
    expect(getMatchingStageProOutput(state,track,undefined,incomplete)).not.toBeNull(); // builtin legacy unchanged
    expect(getMatchingWorkshopStageOutput(state,incomplete)).toBeNull();
    expect(getMatchingWorkshopStageOutput(state,{...incomplete,epoch})).toBeNull();
    expect(getMatchingWorkshopStageOutput(state,{sessionId:session,songKey:'local:old',epoch:'local:old#7'})).toBeNull();
    expect(getMatchingWorkshopStageOutput(state,{sessionId:session,songKey:track,epoch})?.workshopStageId).toBe('ext:folium.moonfall');
});
