// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
const settings=vi.hoisted(()=>({save:vi.fn(),update:vi.fn(),export:vi.fn()}));
vi.mock('@/utils/platform',()=>({isAndroidNativeRuntime:()=>true}));
vi.mock('react-i18next',()=>({useTranslation:()=>({i18n:{getFixedT:()=>((key:string)=>key)}})}));
vi.mock('@/services/navigationTiming',()=>({setNavigationDiagnostics:settings.save,updatePerformanceRecording:settings.update,
    webPerformanceSnapshot:()=>({supportedEntries:['longtask'],longTaskCount:0,longTasksBySurface:{},samples:[]})}));
vi.mock('@/services/exportDiagnosticReport',()=>({exportDiagnosticReport:settings.export}));
vi.mock('@/services/performanceSurfaces',()=>({registeredPerformanceSurfaces:new Set(['home','settings-section-appearance'])}));
vi.mock('@/components/modal/settings/navigation/settingsAnchorModel',()=>({SETTINGS_ANCHOR_DEFINITIONS:{}}));
import StartupDiagnosticsControl from '@/components/modal/StartupDiagnosticsControl';
const empty={enabled:false,nativeNow:1000,startedAt:1000,recording:false,frameWindowStartedAt:0,frames:{observedFrames:0,retainedFrames:0},samples:[]};
const report={...empty,recording:false,frameWindowStartedAt:1000,recordingStoppedAt:61203,nativeNow:61203,
 device:{sdk:37,lastDisplayRefreshHz:120},frames:{observedFrames:9954,retainedFrames:4096,sessionBudgetFrames:0,recentBudgetFrames:0,
    sessionBudgetCoverage:0,recentBudgetCoverage:0,sessionDeadlineOverruns:null,budgetOverruns:null,sessionDeadlineOverrunRatio:null,budgetOverrunRatio:null,
    sessionCadenceFrames:9954,recentCadenceFrames:4096,sessionBeyondDisplayInterval:6000,recentBeyondDisplayInterval:2100,
    sessionBeyondDisplayIntervalRatio:6000/9954,recentBeyondDisplayIntervalRatio:2100/4096,sessionCadenceCoverage:1,recentCadenceCoverage:1,
    p95Ms:26.155464,sessionMeanMs:12,sessionP95MsUpperBound:28,rawDeadlineMaxMs:25541.094681},
 performance:{current:'home',visited:1,measured:1,attributedFrames:9876,unattributedFrames:78,events:[],pages:[{id:'home',renderer:'compose-bridge',frames:9876,budgetFrames:0,late:null,severe:null,cadenceFrames:9876,cadenceOver:5800,cadenceOverrunRatio:5800/9876,deadlineOverrunRatio:null,firstFrameMeanMs:18,readyMeanMs:0,contentDrawnMeanMs:20,maxMs:151.85706}]}};
const mounts:Array<{host:HTMLElement;root:ReturnType<typeof createRoot>}>=[];
async function mount(){(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;const host=document.createElement('div');document.body.append(host);const root=createRoot(host);mounts.push({host,root});await act(async()=>root.render(createElement(StartupDiagnosticsControl)));return host;}
const click=async(host:HTMLElement,label:string)=>{const b=[...host.querySelectorAll('button')].find(b=>b.textContent===label);expect(b).toBeDefined();await act(async()=>b!.click());};
afterEach(async()=>{for(const {host,root} of mounts.splice(0)){await act(async()=>root.unmount());host.remove();}vi.resetAllMocks();});
it('actual performance recording action persists opt-in, starts and stops through the bridge',async()=>{
    let state:any=empty;
    settings.save.mockResolvedValue(undefined);settings.update.mockImplementation(async (command?:string)=>{
        if(command==='start')state={...empty,enabled:true,recording:true,frameWindowStartedAt:1000};
        if(command==='stop')state=report;
        return state;
    });const host=await mount();
    await click(host,'开始诊断');expect(settings.save).toHaveBeenCalledWith(true);expect(settings.update).toHaveBeenCalledWith('start');
    await click(host,'停止记录');expect(settings.update).toHaveBeenCalledWith('stop');expect(settings.save).toHaveBeenLastCalledWith(false);
});
it('shows unavailable system deadline instead of zero, separate full/recent cadence, and exports identical evidence',async()=>{
    settings.update.mockResolvedValue(report);settings.export.mockResolvedValue(undefined);const host=await mount();
    expect(host.textContent).toContain('有效样本 0 / 9954（覆盖 0.0%）；超限 暂无数据');
    expect(host.textContent).toContain('全会话超过显示刷新周期：6000 / 9954（60.3%）');
    expect(host.textContent).toContain('最近窗口超过显示刷新周期：2100 / 4096（51.3%）');
    expect(host.textContent).toContain('不等于物理掉帧率');
    await click(host,'查看页面列表');expect(host.textContent).toContain('模型交接 0.0 ms');
    await click(host,'导出脱敏报告');const actual=JSON.parse(settings.export.mock.calls[0][0]);
    expect(actual.schemaVersion).toBe(5);expect(actual.frames).toEqual(report.frames);expect(actual.performance).toEqual(report.performance);
});
it('shows failure without pretending recording has started',async()=>{
    settings.update.mockResolvedValue(empty);settings.save.mockRejectedValue(Error('bridge failed'));const host=await mount();await click(host,'开始诊断');
    expect(host.textContent).toContain('操作未完成');expect(settings.update).not.toHaveBeenCalledWith('start');
});
