import type { DevicePerformanceTier } from '../services/rearLyricsControl';
import type { StageRenderSettings } from '../types/lyricRenderQuality';
import { readStageRenderSettings, stageModeQuality } from './stageQualitySettings';
import { resolveLyricAntialias } from './lyricRenderQuality';
import { getRearQuality, setRearQuality, getStagePowerPolicy, subscribeStagePowerPolicy } from './stagePowerPolicy';

// Low-frequency render policy bus. It has no store imports and cannot pull a renderer at startup.
const CAPABILITY_CACHE_KEY = 'tingyu.settings.device-capabilities.v2';
function readCachedPerformanceTier(): DevicePerformanceTier | null {
    try {
        if (typeof localStorage === 'undefined') return null;
        const raw = JSON.parse(localStorage.getItem(CAPABILITY_CACHE_KEY) ?? 'null') as { performanceTier?: unknown } | null;
        return raw?.performanceTier === 'low' || raw?.performanceTier === 'balanced' || raw?.performanceTier === 'high'
            ? raw.performanceTier
            : null;
    } catch {
        return null;
    }
}

let settings = readStageRenderSettings();
let deviceTier: DevicePerformanceTier | null = readCachedPerformanceTier();
let revision = 0;
const adaptive = new Map<string, number>();
const listeners = new Set<() => void>();
export const getStageQualityRevision = () => revision;
export const getDevicePerformanceTier = () => deviceTier;
let rearLimited = false;
export const isRearQualityLimited = () => rearLimited;
export const getStageAdaptiveScale = (mode: string) => {
    const scale = adaptive.get(mode) ?? (deviceTier === 'low' ? 0.75 : 1);
    return rearLimited ? (scale < .75 || deviceTier === 'low' && !adaptive.has(mode) ? .5 : .75) : scale;
};
export const subscribeStageQuality = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const isRearQualitySurface = () => getRearQuality() !== null || typeof document !== 'undefined' && document.documentElement.dataset.foliaSurface === 'rear-lyrics-panel';
export function configureRearQuality(config: Pick<import('../types/obsBrowserSource').ObsBrowserSourceConfig, 'rearQuality' | 'rearPerformanceTier' | 'rearQualityLimited'>) {
    const limited = config.rearQualityLimited === true;
    const profile = limited ? 'auto' : config.rearQuality ?? 'auto';
    const changedLimit = rearLimited !== limited;
    if (changedLimit || profile !== getRearQuality()) adaptive.clear();
    rearLimited = limited;
    setRearQuality(profile);
    if (changedLimit) emit();
    if (config.rearPerformanceTier) setDevicePerformanceTier(config.rearPerformanceTier);
}
function emit() { revision++; for (const listener of listeners) listener(); }
subscribeStagePowerPolicy(emit);
export function setDevicePerformanceTier(tier: DevicePerformanceTier | null) {
    if (deviceTier === tier) return;
    deviceTier = tier;
    emit();
}
export function setStageRenderSettings(next: StageRenderSettings) { settings = next; adaptive.clear(); emit(); }
export function setStageAdaptiveScale(mode: string, scale: number) {
    if (isRearQualitySurface() ? getRearQuality() !== 'auto' : settings.preset !== 'auto' || settings.modes[mode]?.scale && settings.modes[mode].scale !== 'global') return;
    if (adaptive.get(mode) === scale) return;
    adaptive.set(mode, scale);
    if (getRearQuality() === 'auto') adaptive.set('background', scale);
    emit();
    if (isRearQualitySurface() && window.parent !== window)
        window.parent.dispatchEvent(new CustomEvent('tingyu-rear-background-scale', { detail: { mode, scale: getStageAdaptiveScale(mode) } }));

}
export function rearBackgroundScale(mode: string) {
    const profile = getRearQuality();
    return profile === 'eco' ? .7 : profile === 'auto' ? getStageAdaptiveScale(mode) : 1;
}
export function getStageRenderScale(mode: string) {
    if (rearLimited) return Math.min(getStageAdaptiveScale(mode), getStagePowerPolicy().scale);
    // These stages composite glyphs into their main canvas. Keep that bitmap native.
    if (isRearQualitySurface() && ['fume', 'pendolo', 'nebbia', 'hanabi', 'lumiere'].includes(mode)) return 1;
    if (getStagePowerPolicy().mode !== 'NORMAL') return getStagePowerPolicy().scale;
    if (isRearQualitySurface()) {
        const profile = getRearQuality();
        return profile === 'eco' ? .75 : profile === 'auto' ? getStageAdaptiveScale(mode) : 1;
    }
    const quality = stageModeQuality(settings, mode);
    if (settings.preset !== 'auto') return quality.scale;
    const hasModeOverride = Boolean(settings.modes[mode]?.scale && settings.modes[mode].scale !== 'global');
    if (hasModeOverride) return quality.scale;
    const autoScale = adaptive.get(mode) ?? (deviceTier === 'low' ? 0.75 : 1);
    return quality.scale * autoScale;
}
export function getStageAntialias(mode: string, fallback: boolean) {
    if (isRearQualitySurface()) return fallback;
    const modeAa = settings.modes[mode]?.antialias;
    if (deviceTier === 'low' && settings.preset === 'auto' && (!modeAa || modeAa === 'global') && settings.quality.antialias === 'auto') {
        return false;
    }
    return resolveLyricAntialias(stageModeQuality(settings, mode).antialias, fallback);
}
export function getStageAntialiasMode(mode: string) {
    return isRearQualitySurface() ? 'auto' as const : stageModeQuality(settings, mode).antialias;
}
