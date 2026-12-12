// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLyricStageStartup } from '@/hooks/useLyricStageStartup';
import { usePlayerViewModeStore as store } from '@/stores/usePlayerViewModeStore';
import { useAppViewStore } from '@/stores/useAppViewStore';
import { StageRenderCommit } from '@/components/visualizer/StageRenderLifecycle';

// test/unit/hooks/lyricStageStartup.test.tsx
const idle = vi.hoisted(() => vi.fn(() => vi.fn()));
vi.mock('@/services/uiWarmup', async original => ({
    ...await original<typeof import('@/services/uiWarmup')>(), scheduleUiWarmup: idle,
}));
const prepare=vi.hoisted(()=>vi.fn());
vi.mock('@/services/nativeChrome',()=>({PREHIDE_COMPOSE_CHROME:true,chromeNative:{prepareStageSurface:prepare}}));
vi.mock('@/services/diagnostics/diagnosticLog',()=>({diagnosticEvent:vi.fn()}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
let host:HTMLDivElement, root:ReturnType<typeof createRoot>, callback:(()=>void)|undefined;
function Probe(){const s=useLyricStageStartup('classic');callback=s.onSurfaceReady;return null}
beforeEach(()=>{
    idle.mockClear();prepare.mockReset();vi.useFakeTimers();store.getState().endStageTransition();
    store.setState({mode:'minimal',page:'lyrics',detour:false,preparingStage:false,stageReady:false,stageTransition:'idle',stageTransitionId:0});
    useAppViewStore.setState({view:'player'});
    host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(()=>{act(()=>root.unmount());store.getState().endStageTransition();host.remove();vi.useRealTimers()});
it('does not reveal either surface before the matching native visual-state acknowledgement',async()=>{
    let complete:(v:unknown)=>void=()=>{};
    prepare.mockImplementation(()=>new Promise(resolve=>{complete=resolve}));
    act(()=>{store.getState().openStage();root.render(h(Probe))});
    act(()=>{callback?.();callback?.()});
    expect(prepare).toHaveBeenCalledTimes(1);expect(store.getState().stageReady).toBe(false);
    await act(async()=>complete({accepted:true,request:store.getState().stageTransitionId}));
    expect(store.getState()).toMatchObject({stageReady:true,preparingStage:false});
});
it('a late native frame cannot reopen a cancelled entry',async()=>{
    let complete:(v:unknown)=>void=()=>{};
    prepare.mockImplementation(()=>new Promise(resolve=>{complete=resolve}));
    act(()=>{store.getState().openStage();root.render(h(Probe))});const request=store.getState().stageTransitionId;
    act(()=>callback?.());act(()=>store.getState().closeStage());
    await act(async()=>complete({accepted:true,request}));
    expect(store.getState()).toMatchObject({detour:false,stageReady:false,page:'lyrics'});
});
it('a failed native readiness request restores the original player',async()=>{
    prepare.mockRejectedValue(Error('WebView detached'));
    act(()=>{store.getState().openStage();root.render(h(Probe))});
    await act(async()=>callback?.());
    expect(store.getState()).toMatchObject({detour:false,stageReady:false,preparingStage:false});
});
it('the readiness sentinel stays suspended until the lazy renderer commits',async()=>{
    let resolve:(v:{default:React.ComponentType})=>void=()=>{};
    const scene=new Promise<{default:React.ComponentType}>(r=>{resolve=r});
    const Lazy=React.lazy(()=>scene);const ready=vi.fn();let frame:FrameRequestCallback|undefined;
    vi.stubGlobal('requestAnimationFrame',(f:FrameRequestCallback)=>{frame=f;return 1});vi.stubGlobal('cancelAnimationFrame',vi.fn());
    try {
        act(()=>root.render(h(React.Suspense,{fallback:null},h(Lazy),h(StageRenderCommit,{ready,request:1}))));
        expect(frame).toBeUndefined();expect(ready).not.toHaveBeenCalled();
        await act(async()=>resolve({default:()=>h('div',null,'real scene')}));
        expect(host.textContent).toBe('real scene');act(()=>frame?.(0));expect(ready).toHaveBeenCalledOnce();
    } finally {vi.unstubAllGlobals()}
});

it('retiring a layout drops both success and failure from the previous draw fence',async()=>{
    const finish:Array<(value:unknown)=>void>=[];
    prepare.mockImplementation(()=>new Promise(resolve=>finish.push(resolve)));
    act(()=>{store.getState().openStage();root.render(h(Probe))});
    const request=store.getState().stageTransitionId;
    act(()=>callback?.());
    act(()=>{window.dispatchEvent(new Event('resize'))});
    act(()=>callback?.());
    expect(finish).toHaveLength(2);
    await act(async()=>finish[0]({accepted:true,request}));
    expect(store.getState().preparingStage).toBe(true);
    await act(async()=>finish[1]({accepted:true,request}));
    expect(store.getState().stageReady).toBe(true);
});

it('queues just the requested scene module on the lyric page and cancels on departure', () => {
    act(() => root.render(h(Probe)));
    expect(idle).toHaveBeenCalledWith(expect.any(Function), 'stage');
    const cancel = idle.mock.results[0].value;
    act(() => store.setState({ page: 'cover' }));
    expect(cancel).toHaveBeenCalledOnce();
    expect(prepare).not.toHaveBeenCalled();
});
