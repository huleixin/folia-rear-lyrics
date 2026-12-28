// SPDX-License-Identifier: AGPL-3.0-or-later
// Adapted from Folia v0.8.6, src/components/visualizer/miro/tuning.ts.
export interface MiroTuning {
    snowNight: boolean;
    swapTranslation: boolean;
    transparent: boolean;
    keywordColors: boolean;
    themeColorMix: number;
}
export const DEFAULT_MIRO_TUNING: MiroTuning = {
    snowNight: false, swapTranslation: false, transparent: false, keywordColors: true, themeColorMix: 1,
};
export function normalizeMiroTuning(raw: unknown): MiroTuning {
    const value = raw && typeof raw === 'object' ? raw as Partial<MiroTuning> : {};
    return {
        snowNight: value.snowNight === true && value.transparent !== true,
        swapTranslation: value.swapTranslation === true,
        transparent: value.transparent === true,
        keywordColors: value.keywordColors !== false,
        themeColorMix: typeof value.themeColorMix === 'number' && Number.isFinite(value.themeColorMix) ? Math.min(1, Math.max(0, value.themeColorMix)) : 1,
    };
}
export function mergeMiroTuning(held: unknown, patch: Partial<MiroTuning>) {
    return normalizeMiroTuning({ ...normalizeMiroTuning(held), ...(patch.snowNight ? { transparent: false } : {}), ...patch });
}
