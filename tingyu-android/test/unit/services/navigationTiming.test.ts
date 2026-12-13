// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const native=vi.hoisted(()=>({navigationDiagnostics:vi.fn()}));
vi.mock('@/services/nativeChrome',()=>({chromeNative:native}));

// test/unit/services/navigationTiming.test.ts
beforeEach(()=>{vi.resetModules();localStorage.clear();native.navigationDiagnostics.mockReset().mockImplementation(async ({command})=>({enabled:true,recording:command==='start'}));delete (window as any).Capacitor});
afterEach(()=>{vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();delete (window as any).Capacitor});
it('uses event start time for attribution and one sample per Chromium interaction',async()=>{
    let listener: PerformanceObserverCallback | undefined;
    vi.stubGlobal('PerformanceObserver',class {
        static supportedEntryTypes=['longtask','event','long-animation-frame'];
        constructor(callback:PerformanceObserverCallback){listener=callback;}
        observe(){} disconnect(){}
    });
    const recorder=await import('@/services/navigationTiming');
    await recorder.updatePerformanceRecording('start');
    recorder.navigationSurface('settings-section-appearance');
    const start=performance.now();
    await new Promise(resolve=>setTimeout(resolve,4));
    recorder.navigationSurface('player-stage');
    const deliver=(entries:object[])=>listener?.({getEntries:()=>entries} as PerformanceObserverEntryList,{} as PerformanceObserver);
    deliver([
        {entryType:'longtask',startTime:start,duration:273},
        {entryType:'long-animation-frame',startTime:start,duration:284,blockingDuration:225,
            scripts:[{duration:90,forcedStyleAndLayoutDuration:30,invokerType:'user-callback',sourceURL:'private-text'}]},
        {entryType:'event',startTime:start,duration:40,interactionId:19,name:'private-text'},
        {entryType:'event',startTime:start,duration:96,interactionId:19,name:'private-text'},
    ]);
    const report=recorder.webPerformanceSnapshot();
    expect(report.longTasksBySurface['settings-section-appearance']?.maxMs).toBe(273);
    expect(report.recentInteractions).toEqual([{kind:'interaction',surface:'settings-section-appearance',atMs:start,durationMs:96}]);
    const exported=recorder.webPerformanceSnapshot(true);
    expect(exported.recentAnimationFrames).toMatchObject([{surface:'settings-section-appearance',scriptMs:90,forcedLayoutMs:30}]);
    expect(JSON.stringify(exported)).not.toContain('private-text');
    await recorder.updatePerformanceRecording('stop');
});
it('samples only during an explicit foreground recording and caps it at thirty minutes',async()=>{
    vi.useFakeTimers();
    const observe=vi.fn(),disconnect=vi.fn(),construct=vi.fn();
    vi.stubGlobal('PerformanceObserver',class{static supportedEntryTypes=['longtask'];constructor(){construct()}observe=observe;disconnect=disconnect});
    const recorder=await import('@/services/navigationTiming');
    expect(construct).not.toHaveBeenCalled();
    recorder.navigationMark('off');expect(recorder.navigationTimingSnapshot()).toEqual([]);
    await recorder.setNavigationDiagnostics(true);expect(observe).not.toHaveBeenCalled();
    await recorder.updatePerformanceRecording('start');expect(observe).toHaveBeenCalledOnce();
    recorder.navigationMark('first-touch');expect(recorder.navigationTimingSnapshot().some(s=>s.phase==='first-touch')).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);expect(disconnect).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(29*60_000+1);expect(disconnect).toHaveBeenCalledOnce();
    await recorder.updatePerformanceRecording('clear');expect(recorder.navigationTimingSnapshot()).toEqual([]);
    await vi.advanceTimersByTimeAsync(10000);expect(observe).toHaveBeenCalledOnce();
});
it('preserves startup evidence with a bounded recent tail and merges native timestamps into export',async()=>{
    const recorder=await import('@/services/navigationTiming');await recorder.updatePerformanceRecording('start');
    for(let i=0;i<400;i++)recorder.navigationMark(`phase-${i}`);
    recorder.navigationMark('https://private.example/token');
    const samples=recorder.navigationTimingSnapshot();
    expect(samples).toHaveLength(256);expect(samples.some(s=>s.phase==='phase-0')).toBe(true);expect(samples.at(-1)?.phase).toBe('phase-399');
    (window as any).Capacitor={getPlatform:()=> 'android'};
    const at=performance.timeOrigin+performance.now();
    native.navigationDiagnostics.mockResolvedValue({enabled:true,nativeNow:at,startedAt:at-500,samples:[{phase:'touch-received',at:at-100,elapsedMs:3}]});
    const report=(await recorder.navigationDiagnosticLines()).join('\n');
    expect(report).toContain('native touch-received');expect(report).toContain('alignmentUncertaintyMs');expect(report).not.toContain('private.example');
    await recorder.setNavigationDiagnostics(false);
});

it('does not attribute a later gesture callback to an earlier unhandled touch',async()=>{
    const recorder=await import('@/services/navigationTiming');await recorder.updatePerformanceRecording('start');
    recorder.navigationMark('chrome-business-start',undefined,2);
    (window as any).Capacitor={getPlatform:()=> 'android'};
    const at=performance.timeOrigin+performance.now();
    native.navigationDiagnostics.mockResolvedValue({enabled:true,nativeNow:at,startedAt:at-1000,samples:[
        {phase:'touch-received',at:at-200,gestureId:1},{phase:'touch-received',at:at-100,gestureId:2}
    ]});
    const report=(await recorder.navigationDiagnosticLines()).join('\n');
    expect(report).toContain('first touch received -> same-gesture business callback: not observed');
    expect(report).toContain('chrome-business-start gesture=2');
    await recorder.setNavigationDiagnostics(false);
});

it('correlates the native monotonic clock and attributes a late shell acknowledgement to the requested surface',async()=>{
    native.navigationDiagnostics.mockImplementation(async ({command})=>({
        enabled:true,recording:command==='start',nativeMonotonicMs:123,
    }));
    const recorder=await import('@/services/navigationTiming');
    await recorder.updatePerformanceRecording('start');
    recorder.navigationSurface('settings-section-appearance');
    const sent = performance.timeOrigin + performance.now();
    recorder.navigationSurface('player-stage');
    await new Promise(resolve=>setTimeout(resolve,12));
    recorder.navigationMark('shell-bridge-round-trip',sent,undefined,{
        correlationId:'42:3',surface:'settings-section-appearance',renderer:'compose-bridge',
        superseded:true,trace:{receivedMonotonicMs:124,mainQueueMs:3,hostUntilAckMs:7},
    });
    const work=recorder.webPerformanceSnapshot(true).recentWork[0];
    expect(work).toMatchObject({estimatedReturnMs:expect.any(Number),estimatedOutboundMs:expect.any(Number)});
    expect(work.estimatedReturnMs!+work.estimatedOutboundMs!+10).toBeCloseTo(work.durationMs);
    expect(recorder.webPerformanceSnapshot().clockAnchor).toMatchObject({nativeMonotonicMs:123});
    expect(recorder.webPerformanceSnapshot().recentWork).toMatchObject([{
        surface:'settings-section-appearance',shell:{correlationId:'42:3',superseded:true,trace:{hostUntilAckMs:7}},
    }]);
    await recorder.updatePerformanceRecording('start');
    recorder.navigationMark('shell-bridge-round-trip',sent,undefined,{
        correlationId:'42:3',surface:'settings-section-appearance',renderer:'compose-bridge',superseded:true,trace:undefined,
    });
    expect(recorder.webPerformanceSnapshot().recentWork).toHaveLength(0);
    await recorder.updatePerformanceRecording('stop');
});
