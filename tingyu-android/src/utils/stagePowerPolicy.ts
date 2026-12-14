// Shared opt-in power policy. NORMAL is inert for main-screen, LSP and Shizuku hosts.
export type StagePowerMode = 'NORMAL' | 'AOD' | 'DEEP_SLEEP';
const profiles = {
    NORMAL: { mode: 'NORMAL', fps: 60, backgroundFps: 30, scale: 1, effects: 1 },
    AOD: { mode: 'AOD', fps: 10, backgroundFps: 1, scale: .65, effects: .35 },
    DEEP_SLEEP: { mode: 'DEEP_SLEEP', fps: 0, backgroundFps: 0, scale: .65, effects: 0 },
} as const;
export type RearQuality = 'auto' | 'max' | 'eco';
let rearQuality: RearQuality | null = null;
export const getRearQuality = () => rearQuality;
export function setRearQuality(value: RearQuality) {
    if (value === rearQuality) return;
    rearQuality = value;
    for (const fn of listeners) fn();
}
const rearAod = {
    auto: { ...profiles.AOD, fps: 15, backgroundFps: 10 },
    max: { ...profiles.AOD, fps: 30, backgroundFps: 30, scale: 1, effects: 1 },
    eco: { ...profiles.AOD, backgroundFps: 6 },
};
let mode: StagePowerMode = 'NORMAL';
const listeners = new Set<() => void>();
export const getStagePowerPolicy = () => mode === "AOD" && rearQuality ? rearAod[rearQuality] : profiles[mode];
export const subscribeStagePowerPolicy = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export function setStagePowerMode(next: StagePowerMode) {
    if (next === mode) return;
    mode = next;
    if (typeof document !== 'undefined') document.documentElement.dataset.stagePower = next;
    for (const fn of listeners) fn();
}
