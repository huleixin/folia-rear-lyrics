// @vitest-environment jsdom
import {act,createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';

const fixture=vi.hoisted(()=>({
    descriptor:{id:'ext:cloudy.huanjing',versionCode:2,generation:6,scope:'manual'} as const,
    paint:undefined as (()=>void)|undefined,
    retry:vi.fn(),
}));
vi.mock('@/components/visualizer/useVisualizerRendererModel',()=>({
    useVisualizerRendererModel:()=>({mode:'hanabi',baseMode:'hanabi'}),
}));
vi.mock('@/components/visualizer/VisualizerRenderer',()=>({default:()=>createElement('div',{'data-test':'builtin'})}));
vi.mock('@/components/visualizer/StageSceneHandoff',()=>({StageInitialHandoff:({children}:{children:(mode:string,p:boolean)=>unknown})=>children('hanabi',false)}));
vi.mock('@/components/visualizer/workshop/WorkshopStageRenderer',()=>({
    default:({onSurfaceReady}:{onSurfaceReady:()=>void})=>{
        fixture.paint=onSurfaceReady;
        return createElement('canvas',{'data-test':'workshop'});
    },
}));
vi.mock('@/services/stageWorkshopBridge',()=>({
    useWorkshopSnapshot:()=>({initialized:true,manualOverrides:{},selections:{front:fixture.descriptor.id}}),
    useWorkshopActive:()=>fixture.descriptor,
    clearFailedWorkshopStage:vi.fn(),
    retryFrontWorkshopStage:fixture.retry,
}));
vi.mock('@/services/stageProRuntimeBridge',()=>({useStageProRuntimeDocument:()=>null,getMatchingWorkshopStageOutput:()=>null,reportFrontSceneAction:vi.fn()}));
vi.mock('@/stores/useVisualizerSettingsStore',()=>({useVisualizerSettingsStore:()=>false}));
vi.mock('@/stores/usePlaybackStore',()=>({usePlaybackStore:()=>180,selectDisplayDuration:()=>180}));
vi.mock('@/services/diagnostics/diagnosticLog',()=>({diagnosticEvent:vi.fn()}));
vi.mock('@/utils/stageSurfaceFrame',()=>({afterStageDomCommit:(ready:()=>void)=>{ready();return()=>{};}}));
import {PlayerScene} from '@/components/visualizer/PlayerScene';

it('a manual retry after a first frame timeout remounts, rejects old paint, and accepts the resumed attempt',async()=>{
    const globals=globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT?:boolean};
    const previous=globals.IS_REACT_ACT_ENVIRONMENT;
    globals.IS_REACT_ACT_ENVIRONMENT=true;
    const host=document.createElement('div');
    document.body.append(host);
    const root=createRoot(host);
    const handoff=vi.fn(),failed=vi.fn();
    const inputs={} as Parameters<typeof PlayerScene>[0]['inputs'];
    const props={covered:false,inputs,startup:{surfaceRequest:1,onSurfaceReady:handoff,onSurfaceError:failed}};
    vi.useFakeTimers();
    try{
        await act(async()=>root.render(createElement(PlayerScene,props)));
        await act(async()=>{await vi.dynamicImportSettled();});
        const oldCanvas=host.querySelector('[data-test=workshop]');
        expect(oldCanvas).not.toBeNull();
        const oldPaint=fixture.paint;
        // Simulate the graphics queue not delivering a real paint callback at all.
        await act(async()=>{vi.advanceTimersByTime(4500);});
        expect(host.textContent).toContain('暂未就绪');
        expect(host.querySelector('[data-test=workshop]')).toBeNull();
        expect(failed).toHaveBeenCalledTimes(1);
        expect(handoff).not.toHaveBeenCalled();
        const retry=host.querySelector('button');
        expect(retry?.textContent).toBe('重新加载');
        await act(async()=>retry?.click());
        await act(async()=>{await vi.dynamicImportSettled();});
        expect(fixture.retry).toHaveBeenCalledTimes(1);
        const newCanvas=host.querySelector('[data-test=workshop]');
        expect(newCanvas).not.toBeNull();
        expect(newCanvas).not.toBe(oldCanvas);
        expect(newCanvas?.parentElement?.style.visibility).toBe('hidden');
        // A late frame from the pre-timeout renderer must not revive it.
        await act(async()=>oldPaint?.());
        expect(handoff).not.toHaveBeenCalled();
        expect(newCanvas?.parentElement?.style.visibility).toBe('hidden');
        // Simulate the first real paint of the new renderer after scheduling resumes.
        await act(async()=>fixture.paint?.());
        expect(handoff).toHaveBeenCalledTimes(1);
        expect(newCanvas?.parentElement?.style.visibility).toBe('visible');
        expect(host.querySelector('button')).toBeNull();
    }finally{
        await act(async()=>root.unmount());
        host.remove();
        vi.useRealTimers();
        globals.IS_REACT_ACT_ENVIRONMENT=previous;
    }
});
