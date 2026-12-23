import { createFrameRateLimitedRaf } from '../src/utils/frameRateLimiter';
import { configureVisualizerFrameChannel } from '../src/utils/visualizerFrameChannel';
import { configureRearQuality } from "../src/utils/stageQualityRuntime";
import { getRearQuality, setStagePowerMode, getStagePowerPolicy } from '../src/utils/stagePowerPolicy';
import { setRearAod } from '../src/services/rearAodRuntime';
import { setVisualizerRenderingSuspended, setVisualizerLowPowerDemand, invalidateVisualizerLowPower, requestVisualizerAnimationFrame, cancelVisualizerAnimationFrame } from '../src/utils/visualizerFrameChannel';
import { buildRearAodTimeline } from '../src/utils/rearAodTimeline';
import type { StageDelivery } from './transport';

// One host policy for every registry entry. Rendering requests never wake the display.
let current: StageDelivery | null = null;
let asleep = false, aod = false, phase = 'NORMAL', nextBeat = 0;
let hostDriven = false;
export function setHostDriven(value:boolean) {
    if (hostDriven === value) return;
    hostDriven = value;
    window.dispatchEvent(new Event('theme-workshop-cadence'));
    updateHostCadence();
    setVisualizerRenderingSuspended(asleep || !current || (aod && hostDriven));
}
let demand: ReturnType<typeof buildRearAodTimeline> = () => ({ delay: null, fps: 0 });
export function updatePowerData(data: StageDelivery | null) {
    const changed = current?.lines !== data?.lines;
    if (data && data.config !== current?.config) {
        configureRearQuality(data.config);
        configureVisualizerFrameChannel(getRearQuality() === 'eco' ? 30 : data.config.visualizerFrameRate ?? 60, createFrameRateLimitedRaf);
    }
    current = data;
    setVisualizerRenderingSuspended(asleep || !data || (aod && hostDriven));
    if (data && changed) demand = buildRearAodTimeline(data.lines, true);
    if (aod) invalidateVisualizerLowPower();
    updateHostCadence();
}
export function applyThemePower(next: string) {
    if (phase === next) return;
    phase = next; aod = next === 'AOD'; asleep = next === 'DEEP_SLEEP';
    setStagePowerMode(asleep ? 'DEEP_SLEEP' : aod ? 'AOD' : 'NORMAL');
    setRearAod(aod || asleep);
    setVisualizerRenderingSuspended(asleep || !current || (aod && hostDriven));
    setVisualizerLowPowerDemand(aod ? () => {
        if (!current || !current.playing) return null;
        const d = demand(current.position() / 1000, current.rate || 1, true).delay;
        return d === null ? null : Math.max(1000 / getStagePowerPolicy().fps, d);
    } : null);
    updateHostCadence();
    document.documentElement.dataset.themeSuspended = String(asleep);
    window.dispatchEvent(new Event('theme-power'));
}
export const themePower = () => ({ aod, asleep, phase, hostDriven });
export function requestThemeClock(fn: FrameRequestCallback) { return requestVisualizerAnimationFrame(fn); }
export function cancelThemeClock(id: number) { cancelVisualizerAnimationFrame(id); }
let lastHostRate = -1;
export function updateHostCadence() {
    const moving = aod && !asleep && current?.playing && !current.config?.staticMode && !hostDriven &&
        demand(current.position() / 1000, current.rate || 1, true).fps > 0;
    const rate = moving ? getStagePowerPolicy().fps : 0;
    if (rate !== lastHostRate) {
        lastHostRate = rate;
        (window as any).maml?.putInt('webDynamicFps', rate);
    }
}
let readySong = '';
export function setStageFrame(songId: string) {
    if (readySong === songId) return;
    readySong = songId;
    const bridge = (window as any).maml;
    try {
        if (!songId) bridge?.putInt('webAodReady', 0);
        bridge?.putString('webAodSong', songId);
        if (songId) {
            nextBeat = 0;
            stageHeartbeat();
            bridge?.putInt('webAodReady', 1);
        }
    } catch {}
}
export function stageHeartbeat(force = false) {
    if (asleep || !readySong || (!force && Date.now() < nextBeat)) return;
    nextBeat = Date.now() + 2000;
    try {
        const bridge = (window as any).maml;
        bridge?.putInt('webAodBeat', Math.floor(Date.now() / 1000));
        if (aod) bridge?.putInt('webAodAck', 1);
    } catch {}
}
export function stageFailed(reason: string) {
    setStageFrame('');
    try { const bridge = (window as any).maml; bridge?.putInt('webAodFailed', 1); bridge?.putString('webAodFailure', reason.slice(0, 120));if(aod)(window as any).themeSuspendForFallback?.(); } catch {}
}
/** Only decoration/quality knobs are capped; lyric timing, layout and font settings pass through. */
export function lowPowerProps<T extends Record<string, any>>(props: T): T {
    if (getRearQuality() === 'max' || !aod && getRearQuality() !== 'eco') return { ...props, paused: asleep || props.paused };
    const knobs = new Set(['sparkAmount','ornamentAmount','ambient','bloom','chorusBloom','grain','particleCount','particleDensity','particleAmount']);
    const copy = (value: any): any => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
        return Object.fromEntries(Object.entries(value).map(([key, v]) => [key,
            knobs.has(key) && typeof v === 'number' ? v * .35 : key === 'renderQuality' ? 'low' : v]));
    };
    return Object.fromEntries(Object.entries(props).map(([key, value]) => [key, key.endsWith('Tuning') ? copy(value) : value])) as T;
}
window.addEventListener('webglcontextlost', () => stageFailed('WebGL 上下文丢失，已回退精简歌词'), true);
