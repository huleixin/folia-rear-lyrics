import { isAndroidNativeRuntime } from '../utils/platform';
import { getFoliaNative } from '../platform/foliaNative';
import { setDevicePerformanceTier } from '../utils/stageQualityRuntime';

// src/services/rearLyricsControl.ts
// Native preferences own this device-specific opt-in; never infer it from temporary window visibility.
/** Which rear-screen controller is running. `legacy` is the one-tap rollback. */
export type RearControlEngine = 'plan-a' | 'legacy';
/**
 * 锁屏后的启动路线（A/B）。
 * - auto：看得见就复用，看不见就走 1.3.39 的「Display 0 暂存 → 迁移」；
 * - reuse：只让已有任务回前台，永不迁移；
 * - migrate：无条件迁移。
 * 只影响 Shizuku；LSP 的判定未改。
 */
export type RearLockedRoute = 'auto' | 'reuse' | 'migrate';
export type RearLyricsStatus = {
    shizukuBrightness?:number; shizukuIdleSeconds?:number; shizukuDimBrightness?:number; shizukuBrightnessDetail?:string;
    nativeCardKeepAwake?:boolean; nativeCardKeepAwakeAvailable?:boolean; nativeCardKeepAwakeActive?:boolean; nativeCardKeepAwakeDetail?:string;
    themeDownloadState?:string;themeDownloadProgress?:number;themeDownloadError?:string;themeLatestVersion?:string;themeLatestBuildId?:string;themeChangelog?:string;themeCachedVersion?:string;themeCachedBuildId?:string;themeHasPrevious?:boolean;themeDiagnosticsEnabled?:boolean;
    themeState?:string;themeBuildId?:string;themeRendererBuildId?:string;themeExpectedBuildId?:string;themePackageVersion?:string;themeProtocolVersion?:number;themeLastQuery?:number;themeAod?:boolean;themeAodDisplayMode?:'simple'|'stage';themeAodPhysicalVerified?:boolean;themeRearDisplayState?:number;themeAodStyle?:number;themeAodExperimental?:boolean;
    nativeCardAod?:boolean; displayImplementation?:string; backendMode?: 'shizuku' | 'lsp' | 'theme'; lspConnected?: boolean; lspDetail?: string;
    controlEngine?: RearControlEngine; lockedRoute?: RearLockedRoute; lastLaunchRoute?: string;
    userDismissed?:boolean;rendererFailed?:boolean;hostConnected?:boolean;hostActive?:boolean;hostDetail?:string;displayMode?:'system-card'|'independent';
    returnedToSystem?: boolean; pauseReturnSeconds?: number;
    shizukuAvailable?: boolean; authorized?: boolean; rearDisplayId?: number; rearHardwareSupported?: boolean; active?: boolean;
    enabled?: boolean; starting?: boolean; message?: string; diagnostics?: string; build?: number;
    coverSleepEnabled?: boolean; sleeping?: boolean; sleepUnsupported?: boolean; sensorAvailable?: boolean; sleepDiagnostics?: string;
    cameraSuspended?:boolean;yieldingToCamera?:boolean;
};
export type DevicePerformanceTier = 'low' | 'balanced' | 'high';
export type SettingsDeviceCapabilities = { rearHardwareSupported?: boolean; model?: string; hardware?: string; mediaPerformanceClass?: number; performanceTier?: DevicePerformanceTier; totalRamMb?: number };
export type RearLyricsPlugin = {
    setThemeRearOptions:(options:{aod?:boolean;aodDisplayMode?:'simple'|'stage';diagnostics?:boolean})=>Promise<RearLyricsStatus>;
    checkThemeRearPackage:()=>Promise<void>;
    downloadThemeRearPackage:()=>Promise<{saved?:boolean;cancelled?:boolean;version?:string;sha256?:string}>;
    exportThemeRearPackage:(options?:{rollback?:boolean})=>Promise<{cancelled?:boolean;version?:string;sha256?:string}>;
    setShizukuRearDisplay:(options:{key:'brightness'|'idleSeconds'|'dimBrightness';value:number})=>Promise<void>;
    setRearCardKeepAwake: (options:{enabled:boolean})=>Promise<void>;
    setRearCardAod: (options:{enabled:boolean})=>Promise<void>;
    setRearLyricsBackend: (options: { mode: 'shizuku' | 'lsp' | 'theme' }) => Promise<void>;
    setRearControlEngine: (options: { engine: RearControlEngine }) => Promise<{ engine?: RearControlEngine }>;
    setRearLockedRoute: (options: { mode: RearLockedRoute }) => Promise<{ lockedRoute?: RearLockedRoute }>;
    getRearLyricsStatus: (options?: { includeDiagnostics?: boolean }) => Promise<RearLyricsStatus>;
    getSettingsDeviceCapabilities: () => Promise<SettingsDeviceCapabilities>;
    startRearLyrics: () => Promise<{ verified?: boolean;enabled?:boolean }>;
    returnFromRearLyrics: () => Promise<void>;
    setRearCoverSleep: (options: { enabled: boolean }) => Promise<void>;
};
const registered = getFoliaNative<RearLyricsPlugin>();
const capabilityCacheKey = 'tingyu.settings.device-capabilities.v2';
function readDeviceFacts(value: unknown): SettingsDeviceCapabilities | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const { rearHardwareSupported, model, hardware, mediaPerformanceClass, performanceTier, totalRamMb } = value as SettingsDeviceCapabilities;
    const facts: SettingsDeviceCapabilities = {};
    if (typeof rearHardwareSupported === 'boolean') facts.rearHardwareSupported = rearHardwareSupported;
    if (typeof model === 'string') facts.model = model;
    if (typeof hardware === 'string') facts.hardware = hardware;
    if (typeof mediaPerformanceClass === 'number' && Number.isInteger(mediaPerformanceClass) && mediaPerformanceClass > 0) facts.mediaPerformanceClass = mediaPerformanceClass;
    if (performanceTier === 'low' || performanceTier === 'balanced' || performanceTier === 'high') facts.performanceTier = performanceTier;
    if (typeof totalRamMb === 'number' && Number.isInteger(totalRamMb) && totalRamMb > 0) facts.totalRamMb = totalRamMb;
    return Object.keys(facts).length ? facts : null;
}
function saveSettingsDeviceCapabilities(value: SettingsDeviceCapabilities) {
    try {
        const serialized = JSON.stringify(value);
        if (localStorage.getItem(capabilityCacheKey) !== serialized) localStorage.setItem(capabilityCacheKey, serialized);
    } catch { /* Native cache remains authoritative. */ }
}
export function cachedSettingsDeviceCapabilities(): SettingsDeviceCapabilities | null {
    try {
        return readDeviceFacts(JSON.parse(localStorage.getItem(capabilityCacheKey) ?? 'null'));
    } catch { return null; }
}
let capabilityCheck: Promise<SettingsDeviceCapabilities | null> | undefined;
export function refreshSettingsDeviceCapabilities(): Promise<SettingsDeviceCapabilities | null> {
    const plugin = rearLyricsPlugin();
    if (!plugin?.getSettingsDeviceCapabilities) return Promise.resolve(cachedSettingsDeviceCapabilities());
    return capabilityCheck ??= plugin.getSettingsDeviceCapabilities().then(result => {
        const facts = readDeviceFacts(result);
        if (!facts) return cachedSettingsDeviceCapabilities();
        const next = { ...cachedSettingsDeviceCapabilities(), ...facts };
        saveSettingsDeviceCapabilities(next);
        if (next.performanceTier) setDevicePerformanceTier(next.performanceTier);
        return next;
    }, () => cachedSettingsDeviceCapabilities()).finally(() => { capabilityCheck = undefined; });
}
export const rearLyricsPlugin = (): RearLyricsPlugin | null => isAndroidNativeRuntime()
    ? (window as any).Capacitor?.Plugins?.FoliaNative ?? registered : null;
export async function setShizukuRearDisplay(key:'brightness'|'idleSeconds'|'dimBrightness',value:number){const plugin=rearLyricsPlugin();if(!plugin)return false;const state=await plugin.getRearLyricsStatus();if(state.backendMode!=='shizuku')return false;await plugin.setShizukuRearDisplay({key,value});return true;}
export const canUseRearLyrics = () => rearLyricsPlugin() !== null;
export const canUseWindowRear = () => canUseRearLyrics() && lastRearStatus?.backendMode !== 'theme';
export async function setRearLyricsBackend(mode: 'shizuku' | 'lsp' | 'theme') {
    const plugin = rearLyricsPlugin();
    if (!plugin) return false;
    const status = await plugin.getRearLyricsStatus();
    if (status.enabled || status.starting || status.sleeping) return false;
    await plugin.setRearLyricsBackend({ mode });
    return true;
}
/** One-tap rollback of the rear-screen controller; both engines stay compiled in. */
export async function setRearControlEngine(engine: RearControlEngine) {
    const plugin = rearLyricsPlugin();
    if (!plugin) return false;
    const status = await plugin.getRearLyricsStatus();
    if (status.backendMode==='theme' || status.enabled || status.starting || status.sleeping) return false;
    const result = await plugin.setRearControlEngine({ engine });
    return result?.engine === engine;
}
/** A/B for the locked-screen path. Cheap to flip so a device test can compare both. */
export async function setRearLockedRoute(mode: RearLockedRoute) {
    const plugin = rearLyricsPlugin();
    if (!plugin) return false;
    if((await plugin.getRearLyricsStatus()).backendMode==='theme')return false;
    const result = await plugin.setRearLockedRoute({ mode });
    return result?.lockedRoute === mode;
}
export async function toggleRearCoverSleep() {    const plugin = rearLyricsPlugin();
    if (!plugin) return false;
    const status = await plugin.getRearLyricsStatus();
    if(status.backendMode==='theme')return false;
    await plugin.setRearCoverSleep({ enabled: !status.coverSleepEnabled });
    return true;
}
export async function toggleRearLyrics() {
    const plugin = rearLyricsPlugin();
    if (!plugin) return false;
    const status = await plugin.getRearLyricsStatus();
    if (status.enabled) await plugin.returnFromRearLyrics(); else await plugin.startRearLyrics();
    return true;
}

export async function toggleRearCardAod(){const p=rearLyricsPlugin();if(!p)return false;const s=await p.getRearLyricsStatus();if(s.backendMode==='theme')return false;await p.setRearCardAod({enabled:s.nativeCardAod===false});return true;}

let lastRearStatus: RearLyricsStatus | null = null;
export function rememberRearControlStatus(status: RearLyricsStatus) {
    if (typeof status.rearHardwareSupported === 'boolean') {
        const cached = cachedSettingsDeviceCapabilities();
        if (cached?.rearHardwareSupported !== status.rearHardwareSupported) {
            saveSettingsDeviceCapabilities({ ...cached, rearHardwareSupported: status.rearHardwareSupported });
        }
    }
    lastRearStatus = status;
}
export const rearCardKeepAwakeCanToggle = (status: RearLyricsStatus | null) => status?.backendMode === 'lsp'
    && (status.nativeCardKeepAwake === true || status.nativeCardKeepAwakeAvailable === true);
export const canUseRearCardKeepAwake = () => canUseRearLyrics() && rearCardKeepAwakeCanToggle(lastRearStatus);
export async function toggleRearCardKeepAwake() {
    const plugin = rearLyricsPlugin(); if (!plugin) return false;
    const status = await plugin.getRearLyricsStatus(); rememberRearControlStatus(status);
    if (!rearCardKeepAwakeCanToggle(status)) return false;
    await plugin.setRearCardKeepAwake({ enabled: !status.nativeCardKeepAwake });
    return true;
}

export const canUseThemeRear=()=>canUseRearLyrics()&&(lastRearStatus?.rearHardwareSupported===true||cachedSettingsDeviceCapabilities()?.rearHardwareSupported===true);
export const canConfigureThemeRear=()=>canUseThemeRear()&&lastRearStatus?.backendMode==='theme';
export async function exportThemeRearPackage(){const p=rearLyricsPlugin();if(!p||!canUseThemeRear())return false;await p.exportThemeRearPackage();return true;}
export async function toggleThemeRearAod(){const p=rearLyricsPlugin();if(!p)return false;const s=await p.getRearLyricsStatus();if(s.backendMode!=='theme')return false;await p.setThemeRearOptions({aod:!s.themeAod});return true;}

export async function setThemeRearAodDisplay(mode:'simple'|'stage'){const p=rearLyricsPlugin();if(!p)return false;const s=await p.getRearLyricsStatus();if(s.backendMode!=='theme')return false;await p.setThemeRearOptions({aodDisplayMode:mode});return true;}
