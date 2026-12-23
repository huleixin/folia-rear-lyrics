// @vitest-environment jsdom
import {act,createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';

const fixture=vi.hoisted(()=>({
    selected:null as null|{id:string;versionCode:number;generation:number;scope:'manual'},
    painted:undefined as (()=>void)|undefined,
    failed:undefined as (()=>void)|undefined,
}));
vi.mock('@/components/visualizer/useVisualizerRendererModel',()=>({
    useVisualizerRendererModel:()=>({mode:'hanabi',baseMode:'hanabi'}),
}));
vi.mock('@/components/visualizer/VisualizerRenderer',()=>({
    default:()=>createElement('div',{'data-test':'builtin'}),
}));
vi.mock('@/components/visualizer/StageSceneHandoff',()=>({
    StageInitialHandoff:({children}:{children:(mode:string,preparing:boolean)=>unknown})=>children('hanabi',false),
}));
vi.mock('@/components/visualizer/workshop/WorkshopStageRenderer',()=>({
    default:({onSurfaceReady,onSurfaceError}:{onSurfaceReady:()=>void;onSurfaceError:()=>void})=>{
        fixture.painted=onSurfaceReady;fixture.failed=onSurfaceError;
        return createElement('canvas',{'data-test':'workshop'});
    },
}));
vi.mock('@/services/stageWorkshopBridge',()=>({
    useWorkshopSnapshot:()=>({initialized:true,manualOverrides:{},selections:{front:'ext:cloudy.huanjing'}}),
    useWorkshopActive:()=>fixture.selected,
    clearFailedWorkshopStage:vi.fn(),
    retryFrontWorkshopStage:vi.fn(),
}));
vi.mock('@/services/stageProRuntimeBridge',()=>({
    useStageProRuntimeDocument:()=>null,
    getMatchingWorkshopStageOutput:()=>null,
    reportFrontSceneAction:vi.fn(),
}));
vi.mock('@/stores/useVisualizerSettingsStore',()=>({useVisualizerSettingsStore:()=>false}));
vi.mock('@/stores/usePlaybackStore',()=>({usePlaybackStore:()=>180,selectDisplayDuration:()=>180}));
vi.mock('@/services/diagnostics/diagnosticLog',()=>({diagnosticEvent:vi.fn()}));
vi.mock('@/utils/stageSurfaceFrame',()=>({afterStageDomCommit:(ready:()=>void)=>{ready();return()=>{};}}));
import {PlayerScene} from '@/components/visualizer/PlayerScene';

it('waits for the selected Scene Shift frame without mounting a different stage',async()=>{
    const globals=globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT?:boolean};
    const previous=globals.IS_REACT_ACT_ENVIRONMENT;
    globals.IS_REACT_ACT_ENVIRONMENT=true;
    const host=document.createElement('div');
    document.body.append(host);
    const root=createRoot(host);
    const handoff=vi.fn(),failed=vi.fn();
    const inputs={} as Parameters<typeof PlayerScene>[0]['inputs']; // The renderer model is mocked above.
    const props={covered:false,inputs,startup:{surfaceRequest:1,onSurfaceReady:handoff,onSurfaceError:failed}};
    try{
        await act(async()=>root.render(createElement(PlayerScene,props)));
        expect(host.querySelector('[data-test=builtin]')).toBeNull();
        expect(host.textContent).toContain('正在准备换景舞台');
        fixture.selected={id:'ext:cloudy.huanjing',versionCode:1,generation:2,scope:'manual'};
        await act(async()=>root.render(createElement(PlayerScene,props)));
        await act(async()=>{await vi.dynamicImportSettled();});
        expect(host.querySelector('[data-test=builtin]')).toBeNull();
        const canvas=host.querySelector('[data-test=workshop]');
        expect(canvas).not.toBeNull();
        expect(canvas?.parentElement?.style.visibility).toBe('hidden');
        expect(handoff).not.toHaveBeenCalled();
        await act(async()=>fixture.painted?.());
        expect(host.querySelector('[data-test=builtin]')).toBeNull();
        expect(canvas?.parentElement?.style.visibility).toBe('visible');
        expect(handoff).toHaveBeenCalledTimes(1);
        // The ordinary player sees a descriptor gap during an entitlement/registry refresh.
        // The former Canvas has unmounted; its ready callback must never publish a replacement.
        const oldPaint=fixture.painted;
        fixture.selected=null;
        await act(async()=>root.render(createElement(PlayerScene,props)));
        expect(host.querySelector('[data-test=workshop]')).toBeNull();
        fixture.selected={id:'ext:cloudy.huanjing',versionCode:1,generation:2,scope:'manual'};
        await act(async()=>root.render(createElement(PlayerScene,props)));
        await act(async()=>{await vi.dynamicImportSettled();});
        const nextCanvas=host.querySelector('[data-test=workshop]');
        expect(nextCanvas).not.toBeNull();
        expect(nextCanvas).not.toBe(canvas);
        expect(nextCanvas?.parentElement?.style.visibility).toBe('hidden');
        expect(handoff).toHaveBeenCalledTimes(1);
        await act(async()=>oldPaint?.());
        expect(nextCanvas?.parentElement?.style.visibility).toBe('hidden');
        await act(async()=>fixture.painted?.());
        expect(nextCanvas?.parentElement?.style.visibility).toBe('visible');
        expect(handoff).toHaveBeenCalledTimes(2);
        // New native entry + rapid covered/uncovered revisit requires its own real frame.
        const beforeReentry=fixture.painted;
        const revisit={...props,startup:{...props.startup,surfaceRequest:2}};
        await act(async()=>root.render(createElement(PlayerScene,{...revisit,covered:true})));
        await act(async()=>root.render(createElement(PlayerScene,revisit)));
        expect(nextCanvas?.parentElement?.style.visibility).toBe('hidden');
        await act(async()=>beforeReentry?.());
        expect(handoff).toHaveBeenCalledTimes(2);
        await act(async()=>fixture.painted?.());
        expect(nextCanvas?.parentElement?.style.visibility).toBe('visible');
        expect(handoff).toHaveBeenCalledTimes(3);
        // Renderer failure cannot certify the error/empty screen as a ready stage.
        await act(async()=>fixture.failed?.());
        expect(host.querySelector('[data-test=workshop]')).toBeNull();
        expect(failed).toHaveBeenCalledTimes(1);
        expect(handoff).toHaveBeenCalledTimes(3);
        // An explicit revisit is a new attempt, not the previous failed boundary.
        const nextVisit={...props,startup:{...props.startup,surfaceRequest:3}};
        await act(async()=>root.render(createElement(PlayerScene,nextVisit)));
        await act(async()=>{await vi.dynamicImportSettled();});
        const finalCanvas=host.querySelector('[data-test=workshop]');
        expect(finalCanvas).not.toBeNull();
        expect(finalCanvas?.parentElement?.style.visibility).toBe('hidden');
        await act(async()=>fixture.painted?.());
        expect(finalCanvas?.parentElement?.style.visibility).toBe('visible');
        expect(handoff).toHaveBeenCalledTimes(4);
    }finally{
        await act(async()=>root.unmount());
        host.remove();
        globals.IS_REACT_ACT_ENVIRONMENT=previous;
        fixture.selected=null;
        fixture.painted=undefined;
    }
});
