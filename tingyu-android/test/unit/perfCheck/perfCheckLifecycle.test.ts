// @vitest-environment jsdom
import {act,createElement as h} from 'react';
import { readFileSync } from 'node:fs';
import {createRoot,type Root} from 'react-dom/client';
import {beforeEach,afterEach,it,vi,expect} from 'vitest';
import PerfCheckApp from '@/components/perfCheck/PerfCheckApp';
import PerfCheckOverlay from '@/components/perfCheck/PerfCheckOverlay';
import { usePerfCheckOverlayStore } from '@/components/perfCheck/perfCheckOverlayStore';
import { resetModalBackStack, runTopModalBack } from '@/services/modalBackStack';
const fixture=vi.hoisted(()=>({run:vi.fn(),rate:vi.fn(),quality:vi.fn(),cancel:vi.fn(),apply:vi.fn(async()=>true),
    current:{frameRate:60,scale:1,antialias:'on'},stage:{preset:'custom',quality:{scale:1,antialias:'on'}}}));
vi.mock('@/components/visualizer/VisualizerRenderer',async()=>{const {createElement}=await import('react');return {default:()=>createElement('canvas',{'data-test-stage':true})};});
vi.mock('@/components/perfCheck/perfCheckRunner',async importOriginal=>({...await importOriginal<object>(),runPerfCheck:fixture.run}));
vi.mock('@/components/perfCheck/perfCheckPlatform',()=>({readCurrentPerfCheckSettings:()=>fixture.current,applyPerfCheckChoice:fixture.apply}));
vi.mock('@/stores/useVisualizerSettingsStore',()=>({useVisualizerSettingsStore:{getState:()=>({stageRenderSettings:fixture.stage})}}));
vi.mock('@/utils/frameRateLimiter',()=>({setGlobalVisualizerFrameRate:fixture.rate,requestUncappedAnimationFrame:()=>1,cancelUncappedAnimationFrame:fixture.cancel}));
vi.mock('@/utils/stageQualityRuntime',()=>({setStageRenderSettings:fixture.quality}));
let root:Root;
beforeEach(()=>{vi.clearAllMocks();vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);const host=document.createElement('div');document.body.append(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());document.body.replaceChildren();vi.unstubAllGlobals();});
const frames={fps:60,lowFps:55,droppedShare:.01,targetFps:60};
const report={steps:[{settings:fixture.current,changes:[],picture:frames,withAnalysis:frames,inference:{segmentMs:2,realtime:2,beatsMs:30},smooth:true}],memory:{appMb:null,gpuProcessMb:null,heapMb:null,modelsMb:0},refreshHz:60,displayRefreshHz:60,rafHz:60,gpuRenderer:'Controlled GPU',cpuIndex:'fast',cpuOpsPerSecond:30000000,recommended:0,gpuAnalysis:true};
it('starts with a real test canvas and restores runtime before displaying the report, then releases rendering',async()=>{
    let resolve!:(value:unknown)=>void;fixture.run.mockImplementation(()=>new Promise(r=>resolve=r));
    await act(async()=>root.render(h(PerfCheckApp,{embedded:true,onClose:()=>{}})));
    expect(document.querySelector('canvas')).not.toBeNull();expect(fixture.run).toHaveBeenCalledTimes(1);
    const args=fixture.run.mock.calls[0][0];args.apply({frameRate:30,scale:.75,antialias:'off'});
    expect(fixture.rate).toHaveBeenLastCalledWith(30);expect(fixture.apply).not.toHaveBeenCalled();
    await act(async()=>resolve(report));
    expect(fixture.rate).toHaveBeenLastCalledWith(60);expect(fixture.quality).toHaveBeenLastCalledWith(fixture.stage);
    expect(document.querySelector('canvas')).toBeNull();expect(fixture.cancel).toHaveBeenCalled();
    expect(document.body.textContent).toContain('保留当前设置');expect(fixture.apply).not.toHaveBeenCalled();
    const apply=[...document.querySelectorAll('button')].find(b=>b.textContent==='应用推荐配置')!;
    await act(async()=>apply.click());expect(fixture.apply).toHaveBeenCalledTimes(1);
});
it('shows the actual failure reason and removes the test renderer',async()=>{
    fixture.run.mockRejectedValue(Error('Controlled render failure'));
    await act(async()=>root.render(h(PerfCheckApp,{embedded:true,onClose:()=>{}})));
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('Controlled render failure');
    expect(document.querySelector('canvas')).toBeNull();expect(fixture.rate).toHaveBeenLastCalledWith(60);
});
it('cancels on exit and never lets a late result change runtime settings',async()=>{
    let resolve!:(value:unknown)=>void;fixture.run.mockImplementation(()=>new Promise(r=>resolve=r));
    await act(async()=>root.render(h(PerfCheckApp,{embedded:true,onClose:()=>{}})));
    const args=fixture.run.mock.calls[0][0];await act(async()=>root.unmount());
    expect(args.signal.aborted).toBe(true);fixture.rate.mockClear();
    await act(async()=>resolve(report));expect(fixture.rate).not.toHaveBeenCalled();
    const host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
it('keeps PerfCheckOverlay visible under native settings CSS without lifting other WebView overlay rules',async()=>{
    resetModalBackStack();
    usePerfCheckOverlayStore.setState({open:true});
    const css=readFileSync('src/styles/nativePages.css','utf8');
    expect(css).toContain("html[data-native-settings-document='true'] [data-folia-keyboard-window='true']");
    expect(css).toContain("html[data-native-settings-document='true'] [data-native-perf-check='true']");
    expect(css).toContain("html[data-native-settings-document='true'] [data-native-perf-check='true'] *");
    fixture.run.mockImplementation(()=>new Promise(()=>{}));
    await act(async()=>root.render(h(PerfCheckOverlay)));
    const portal=document.querySelector('[data-native-perf-check="true"]')!;
    expect(portal).not.toBeNull();
    expect(portal.getAttribute('data-folia-keyboard-window')).toBe('true');
    await act(async()=>{expect(runTopModalBack()).toBe(true);});
    expect(usePerfCheckOverlayStore.getState().open).toBe(false);
    await act(async()=>usePerfCheckOverlayStore.setState({open:false}));
});
