// @vitest-environment jsdom
import {act,createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';

const fixture=vi.hoisted(()=>({
    draw:vi.fn(()=>({phase:'lyrics',transparent:false,firstLyricTime:89,sections:1})),
    dispose:vi.fn(),
    commit:undefined as (()=>void)|undefined,
    queue:vi.fn(()=>45),
    cancel:vi.fn(),
}));
vi.mock('@/components/visualizer/workshop/SceneShiftRenderer.mjs',()=>({
    createSceneShiftAdapter:()=>({render:fixture.draw,setHostCover:()=>{},clearFonts:()=>{},dispose:fixture.dispose}),
}));
vi.mock('@/utils/fontStacks',()=>({resolveThemeFontStack:()=> 'sans-serif',resolveThemeFontWeight:()=>600}));
vi.mock('@/utils/stageQualityRuntime',()=>({getDevicePerformanceTier:()=> 'high',getStageRenderScale:()=>1,subscribeStageQuality:()=>()=>{}}));
vi.mock('@/utils/visualizerFrameChannel',()=>({requestVisualizerAnimationFrame:fixture.queue,cancelVisualizerAnimationFrame:fixture.cancel}));
vi.mock('@/services/diagnostics/diagnosticLog',()=>({diagnosticEvent:vi.fn()}));
vi.mock('@/utils/stageSurfaceFrame',()=>({afterStageDomCommit:(cb:()=>void)=>{fixture.commit=cb;return()=>{if(fixture.commit===cb)fixture.commit=undefined;};}}));
import SceneShiftStage,{type SceneShiftProps} from '@/components/visualizer/workshop/SceneShiftStage';

it('real front component paints via one task despite missing RAF, then honors the new readiness fence',async()=>{
    const globals=globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT?:boolean};
    const previous=globals.IS_REACT_ACT_ENVIRONMENT;
    globals.IS_REACT_ACT_ENVIRONMENT=true;
    const rootElement=document.createElement('div');document.body.append(rootElement);
    const root=createRoot(rootElement);
    const h=vi.spyOn(HTMLElement.prototype,'clientHeight','get').mockReturnValue(732);
    const w=vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockReturnValue(412);
    const hidden=vi.spyOn(document,'hidden','get').mockReturnValue(false);
    const raf=vi.spyOn(window,'requestAnimationFrame').mockImplementation(()=>74); // no native callback at all
    const before=vi.fn(),after=vi.fn(),failure=vi.fn();
    const props={
        descriptor:{id:'ext:cloudy.huanjing',versionCode:2,generation:6,target:'front',scope:'manual',songIdentity:null,stage:{renderer:'scene-shift-v1'},settings:{}},
        enabled:true,trackInstance:'fixture',duration:160,lines:[],theme:{primaryColor:'#ffffff',accentColor:'#c7362f',backgroundColor:'#111111'},
        songTitle:'Fixture',currentTime:{get:()=>90,on:()=>()=>{}},paused:false,showText:true,surfaceRequest:1,
        onSurfaceReady:before,onSurfaceError:failure,
    } as unknown as SceneShiftProps;
    const wait=async()=>{await act(async()=>{await new Promise(r=>setTimeout(r,50));});};
    try{
        await act(async()=>root.render(createElement(SceneShiftStage,props)));
        await wait();
        expect(fixture.draw).toHaveBeenCalledTimes(1);
        expect(failure).not.toHaveBeenCalled();
        expect(before).not.toHaveBeenCalled(); // Canvas ready receipt cannot bypass DOM commit.
        expect(fixture.draw.mock.calls).not.toHaveLength(0);
        const commit=fixture.commit;
        expect(commit).toBeTypeOf('function');
        await act(async()=>commit?.());
        expect(before).toHaveBeenCalledTimes(1);
        // Ordinary update can enqueue one graphics frame; it is deliberately dropped by the queue stub.
        await act(async()=>root.render(createElement(SceneShiftStage,{...props,paused:true})));
        expect(fixture.queue).toHaveBeenCalled();
        const drawCount=fixture.draw.mock.calls.length;
        await act(async()=>root.render(createElement(SceneShiftStage,{...props,paused:true,surfaceRequest:2,onSurfaceReady:after})));
        await wait();
        expect(fixture.cancel).toHaveBeenCalledWith(45);
        expect(fixture.draw).toHaveBeenCalledTimes(drawCount+1);
        expect(after).not.toHaveBeenCalled(); // same rule on recovery
        await act(async()=>fixture.commit?.());
        expect(after).toHaveBeenCalledTimes(1);
        expect(failure).not.toHaveBeenCalled();
    }finally{
        await act(async()=>root.unmount());
        rootElement.remove();h.mockRestore();w.mockRestore();hidden.mockRestore();raf.mockRestore();
        globals.IS_REACT_ACT_ENVIRONMENT=previous;
    }
});
