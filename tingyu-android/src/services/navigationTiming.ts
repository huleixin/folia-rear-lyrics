import { chromeNative } from './nativeChrome';
import { isAndroidNativeRuntime } from '../utils/platform';

// src/services/navigationTiming.ts
// Same opt-in recorder for startup, input and export. No user text or resource URLs.
export type NavigationSample = { phase: string; at: number; elapsedMs?: number; gestureId?: number; detail?: Record<string,unknown> };
let enabled = false;
try { enabled = localStorage.getItem('tingyu_navigation_diagnostics') === '1'; } catch { /* Storage unavailable. */ }
let recording = enabled;
const sessionLimit = 30 * 60_000;
let sessionStartedAt = performance.now();
let sessionEndsAt = sessionStartedAt + sessionLimit;
let surface = 'launch';
let hostVisible = true;
type ShellPhases = {receivedMonotonicMs?:number; parseMs?:number; mainQueueMs?:number; hostUntilAckMs?:number};
type ShellTrace = {correlationId:string; surface:string; renderer:string; trace:ShellPhases|void; superseded:boolean; preparationMs?:number};
type ClockAnchor = {webMonotonicMs:number; nativeMonotonicMs:number; uncertaintyMs:number};
let clockAnchor: ClockAnchor | undefined;
type WebSample = {kind:string; surface:string; atMs:number; durationMs:number; shell?:ShellTrace;
    estimatedReturnMs?:number;estimatedOutboundMs?:number;clockUncertaintyMs?:number};
const webSamples: WebSample[] = [];
const routes: { atMs:number; surface:string }[] = [{atMs:0,surface}];
const interactions = new Map<number, WebSample>();
const webTotals = new Map<string,{count:number; totalMs:number; maxMs:number}>();
const webWork: WebSample[] = [];
type AnimationScript = {sourceURL?:string;duration:number; invokerType?:string; forcedStyleAndLayoutDuration?:number; sourceCharPosition?:number};
const animationFrames: {surface:string;atMs:number;durationMs:number;blockingMs?:number;
    scriptMs:number;forcedLayoutMs:number;largestInvoker?:string;sourceCharPosition?:number;bundle?:string}[] = [];
export type SceneIdentity = {
    owner: 'player' | 'stage-editor' | 'rear-editor' | 'theme-editor' | 'benchmark' | 'external';
    instance: number;
};
const phases: {phase:string;surface:string;atMs:number;durationMs?:number;compareMs?:number;scene?:SceneIdentity}[] = [];
function recordPhase(phase:string, durationMs?:number, compareMs?:number, scene?:SceneIdentity) {
    if (phases.length >= 128) phases.shift();
    phases.push({phase,surface,atMs:performance.now(),durationMs,compareMs,scene});
}
let webSamplesSeen = 0;
let webTypes: string[] = [];
const samples: NavigationSample[] = [];
let observer: PerformanceObserver | undefined, stopTimer: ReturnType<typeof setTimeout> | undefined;
const now = () => performance.timeOrigin + performance.now();
function add(sample: NavigationSample) {
    if (!navigationDiagnosticsEnabled() || !/^[a-z0-9:-]{1,80}$/.test(sample.phase)) return;
    if (samples.length >= 256) samples.splice(128, 1);
    samples.push(sample);
}
export function navigationMark(phase: string, startedAt?: number, gestureId?: number, shell?:ShellTrace, scene?:SceneIdentity) {
    if (!navigationDiagnosticsEnabled()) return;
    const at = now();
    const elapsedMs = startedAt === undefined ? undefined : Math.max(0, at - startedAt);
    const startedMonotonicMs = startedAt === undefined ? undefined : startedAt - performance.timeOrigin;
    if (shell && (startedMonotonicMs === undefined || startedMonotonicMs < sessionStartedAt)) return;
    add({ phase, at, gestureId, elapsedMs });
    if (phase.startsWith('stage:') || phase === 'page-layout-capture') recordPhase(phase,elapsedMs,undefined,scene);
    if ((phase === 'shell-bridge-round-trip' || phase === 'page-bridge-round-trip') && elapsedMs !== undefined) {
        recordPerformanceWork(phase,elapsedMs,shell,startedMonotonicMs);
    }
}
export function navigationTimingSnapshot() { return samples.slice(); }
export function navigationDetail(phase:string,detail:Record<string,unknown>){
    if (!navigationDiagnosticsEnabled()) return;
    if (phase === 'settings:semantic-capture' && typeof detail.captureMs === 'number') {
        recordPhase(phase,detail.captureMs,typeof detail.compareMs === 'number' ? detail.compareMs : undefined);
    }
    add({phase,at:now(),detail});
}
export function navigationDiagnosticsEnabled() { return recording && performance.now() < sessionEndsAt; }
export const getNavigationPerformanceSurface = () => surface;
export function recordPerformanceWork(phase:'shell-bridge-round-trip'|'page-bridge-round-trip'|'settings-semantic-capture'|'cache-usage-scan', durationMs:number, shell?:ShellTrace, startedAtMs?:number) {
    if (!navigationDiagnosticsEnabled() || durationMs < 8 || !Number.isFinite(durationMs)) return;
    if (webWork.length >= 96) webWork.shift();
    webWork.push({kind:phase,surface:shell?.surface??surface,atMs:startedAtMs??performance.now()-durationMs,durationMs,shell});
}
export function navigationSurface(id: string) {
    if (surface === id) return;
    surface = id;
    if (!navigationDiagnosticsEnabled()) return;
    if (routes.length === 256) routes.shift();
    routes.push({ atMs:performance.now(), surface });
}
function captureWebEntry(entry: PerformanceEntry) {
    let index = routes.length - 1;
    while (index >= 0 && routes[index].atMs > entry.startTime) index--;
    const owner = routes[index]?.surface ?? 'unattributed';
    const atMs = entry.startTime;
    const durationMs = entry.duration;
    if (!Number.isFinite(durationMs) || durationMs <= 0) return;
    if (entry.entryType === 'long-animation-frame') {
        const frame = entry as PerformanceEntry & {scripts?:AnimationScript[];blockingDuration?:number};
        let scriptMs=0, forcedLayoutMs=0, largest:AnimationScript|undefined;
        for (const script of frame.scripts ?? []) {
            scriptMs += script.duration;
            forcedLayoutMs += script.forcedStyleAndLayoutDuration ?? 0;
            if (!largest || script.duration > largest.duration) largest=script;
        }
        // No URLs, handler names or user text. This describes overlapping work, not causality.
        const invoker = largest?.invokerType ?? '';
        if (animationFrames.length >= 64) animationFrames.shift();
        animationFrames.push({surface:owner,atMs,durationMs,blockingMs:frame.blockingDuration,
            scriptMs,forcedLayoutMs,sourceCharPosition:largest?.sourceCharPosition,
            // Only record the signed app's bundled filename, never a URL or query string.
            bundle:largest?.sourceURL?.startsWith(location.origin + '/assets/')
                ? largest.sourceURL.match(/\/assets\/([A-Za-z0-9_.-]{1,100}\.js)$/)?.[1] : undefined,
            largestInvoker:/^(classic-script|module-script|event-listener|user-callback|resolve-promise|reject-promise)$/.test(invoker)?invoker:undefined});
        return;
    }
    if (entry.entryType === 'event') {
        const id = (entry as PerformanceEntry & {interactionId?:number}).interactionId;
        if (!id) return; // Timing entries without an interaction ID cannot be counted as unique gestures.
        const prior = interactions.get(id);
        if (prior) {
            if (atMs < prior.atMs) Object.assign(prior, { atMs, surface:owner });
            prior.durationMs = Math.max(prior.durationMs, durationMs);
        } else {
            if (interactions.size === 256) interactions.delete(interactions.keys().next().value!);
            interactions.set(id,{kind:'interaction',surface:owner,atMs,durationMs});
        }
        return;
    }
    if (entry.entryType !== 'longtask') return;
    const key = webTotals.has(owner) || webTotals.size < 127 ? owner : 'other';
    const aggregate = webTotals.get(key) ?? {count:0,totalMs:0,maxMs:0};
    aggregate.count++; aggregate.totalMs += durationMs; aggregate.maxMs = Math.max(aggregate.maxMs, durationMs);
    webTotals.set(key,aggregate);
    webSamplesSeen++;
    if (webSamples.length >= 256) webSamples.shift();
    webSamples.push({kind:'longtask',surface:owner,atMs,durationMs});
    add({phase:'js-long-task',at:performance.timeOrigin + atMs,elapsedMs:durationMs});
}
function sampling() {
    observer?.disconnect(); observer = undefined; clearTimeout(stopTimer);
    const startedAt=performance.now(), remaining = sessionEndsAt - startedAt;
    if (!navigationDiagnosticsEnabled() || !hostVisible || document.hidden || typeof PerformanceObserver === 'undefined') return;
    try {
        observer = new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
                if (entry.startTime < startedAt || !navigationDiagnosticsEnabled() || !hostVisible || document.hidden) continue;
                captureWebEntry(entry);
            }
        });
        webTypes = [];
        for (const type of ['longtask', 'event', 'long-animation-frame']) {
            if (!PerformanceObserver.supportedEntryTypes?.includes(type)) continue;
            observer.observe({ type, ...(type === 'event' ? { durationThreshold: 24 } : {}) });
            webTypes.push(type);
        }
        stopTimer = setTimeout(() => { recording=false; observer?.disconnect(); observer = undefined; }, remaining);
    } catch { /* Unsupported WebView entry type. */ }
}
export async function setNavigationDiagnostics(value: boolean) {
    if (isAndroidNativeRuntime()) await chromeNative.navigationDiagnostics({ enabled: value });
    localStorage.setItem('tingyu_navigation_diagnostics', value ? '1' : '0');
    enabled = value;
    if (!value) recording = false;
    sampling();
}
export async function updatePerformanceRecording(command?: 'start'|'stop'|'clear') {
    const before = performance.now();
    const native = await chromeNative.navigationDiagnostics({ command });
    const after = performance.now();
    enabled = native.enabled;
    if (command === 'start' || command === 'clear') {
        samples.length = 0;
        webSamples.length = 0;
        webSamplesSeen = 0;
        webWork.length = 0;
        phases.length = animationFrames.length = 0;
        interactions.clear();
        webTotals.clear();
        routes.splice(0,routes.length,{atMs:after,surface});
        sessionStartedAt = after;
        sessionEndsAt = after + sessionLimit;
        clockAnchor = undefined;
    }
    if (typeof native.nativeMonotonicMs === 'number' && Number.isFinite(native.nativeMonotonicMs)) {
        const uncertaintyMs = (after-before)/2;
        if (!clockAnchor || uncertaintyMs < clockAnchor.uncertaintyMs) {
            clockAnchor = {webMonotonicMs:(before+after)/2,nativeMonotonicMs:native.nativeMonotonicMs,uncertaintyMs};
        }
    }
    if (command || recording !== Boolean(native.recording)) {
        recording = Boolean(native.recording);
        sampling();
    }
    return native;
}
function splitWork(item:WebSample): WebSample {
    const trace = item.shell?.trace;
    if (!clockAnchor || !trace || trace.receivedMonotonicMs === undefined ||
        trace.mainQueueMs === undefined || trace.hostUntilAckMs === undefined) return item;
    const sent = clockAnchor.nativeMonotonicMs + (item.atMs - clockAnchor.webMonotonicMs);
    const estimatedOutboundMs = trace.receivedMonotonicMs - sent;
    // Host work is nested within hostUntilAck. Shell has no separate parse phase.
    const estimatedReturnMs = item.durationMs - estimatedOutboundMs -
        (trace.parseMs ?? 0) - trace.mainQueueMs - trace.hostUntilAckMs;
    return {...item,estimatedOutboundMs,estimatedReturnMs,clockUncertaintyMs:clockAnchor.uncertaintyMs};
}
export function webPerformanceSnapshot(detailed=false) {
    return { supportedEntries:[...webTypes], longTaskCount:webSamplesSeen, longTasksBySurface:Object.fromEntries(webTotals),
        samples:[...webSamples], recentInteractions:[...interactions.values()],
        recentWork:detailed?webWork.map(splitWork):[...webWork], clockAnchor:clockAnchor??null,
        ...(detailed ? {sessionStartedAtMs:sessionStartedAt, currentSurface:surface,
            recentRoutes:routes.map((entry,i)=>({...entry,from:routes[i-1]?.surface??null})),
            recentPhases:[...phases],recentAnimationFrames:[...animationFrames],
            attribution:'Web monotonic ms. Compare overlapping intervals only. Unknown script unless browser reports it. Bridge estimates include queues and clock error.'} : {}),
        scope:'WebView long tasks and unique interaction IDs. Recent events bounded separately from session totals.' };
}
export async function navigationDiagnosticLines(): Promise<string[]> {
    const before = now();
    let native: Awaited<ReturnType<typeof chromeNative.navigationDiagnostics>> | undefined;
    if (isAndroidNativeRuntime()) {
        try { native = await chromeNative.navigationDiagnostics({}); } catch { /* Report JS evidence even if native bridge is unavailable. */ }
    }
    const after = now(), offset = native ? native.nativeNow - (before + after) / 2 : 0;
    const combined = [...samples.map(s => ({ ...s, source: 'js' })), ...(native?.samples ?? []).map(s => ({ ...s, at: s.at - offset, source: 'native' }))].sort((a,b)=>a.at-b.at);
    const origin = native ? native.startedAt - offset : performance.timeOrigin;
    const cached=combined.find(s=>s.phase==='cached-shell-frame-boundary');
    const liveNav=combined.find(s=>s.phase==='nav-live-surface-accepted');
    const livePage=combined.find(s=>s.phase==='page-native-commit:home');
    const touch=combined.find(s=>s.phase==='touch-received');
    const business=touch?.gestureId?combined.find(s=>s.gestureId===touch.gestureId&&s.at>=touch.at&&s.phase.endsWith('business-start')):undefined;
    const gap=(from:typeof cached,to:typeof cached)=>from&&to?`${Math.max(0,to.at-from.at).toFixed(1)}ms`:'not observed';
    return ['cold-start navigation (opt-in):',
        `  cached frame boundary -> live nav accepted: ${gap(cached,liveNav)}`,
        `  cached frame boundary -> home commit: ${gap(cached,livePage)}`,
        `  first touch received -> same-gesture business callback: ${gap(touch,business)}`,
 `  enabled: js=${enabled} native=${native?.enabled ?? 'unavailable'}`,
        `  originEpochMs=${origin.toFixed(1)} nativeMinusJsMs=${offset.toFixed(1)} alignmentUncertaintyMs<=${((after-before)/2).toFixed(1)}`,
        '  sampling: up to 30 minutes with foreground frame and WebView sampling; most recent bounded frame window',
        '  FrameMetrics/Compose frame boundaries are app-frame evidence, not physical screen presentation',
        `  app-frame distribution (latest sampling window): ${JSON.stringify(native?.frames ?? {status:'unavailable'})}`,
        `  frame window: startedAt=${native?.frameWindowStartedAt ?? 'unavailable'} active=${native?.frameSamplingActive ?? 'unavailable'}`,
        ...combined.map(s=>`  +${(s.at-origin).toFixed(1)}ms ${s.source} ${s.phase}${s.gestureId?` gesture=${s.gestureId}`:''}${s.elapsedMs===undefined?'':` durationOrLagMs=${s.elapsedMs.toFixed(1)}`}${s.detail?` detail=${JSON.stringify(s.detail)}`:''}`)];
}
sampling();
document.addEventListener('visibilitychange', sampling);
window.addEventListener('tingyu-main-stage-activity', () => {
    const visible = (window as Window & {__tingyuMainVisible?:boolean}).__tingyuMainVisible !== false;
    if (visible === hostVisible) return;
    hostVisible = visible;
    sampling();
});
navigationMark('js-module-graph-ready');
