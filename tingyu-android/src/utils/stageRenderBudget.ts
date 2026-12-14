import { getStageRenderScale, isRearQualityLimited, isRearQualitySurface } from './stageQualityRuntime';
import { isAndroidNativeRuntime } from './platform';
import { getStagePowerPolicy } from './stagePowerPolicy';

import { snapResolutionToTexturePool } from '../components/visualizer/pixiTextureBudget';

export function rearPanelDensity() {
    const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio;
    return Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

/** Sonnet and Tempera composite text into the scene texture. Size that texture for the panel. */
export function resolveSceneResolution(width: number, height: number, tuning: number, mode: string) {
    if (isRearQualitySurface()) return rearPanelDensity() * (isRearQualityLimited() ? getStageRenderScale(mode) : 1);
    return snapResolutionToTexturePool(width, height, resolveStageRenderRatio(tuning, tuning, mode));
}

// src/utils/stageRenderBudget.ts
/** Raster density only: never changes CSS dimensions, lyric positions or rear camera geometry. */
export function resolveStageRenderRatio(ratio: number | undefined, maximum = 2, mode = '') {
    if (isRearQualitySurface() && ['fume', 'pendolo', 'nebbia', 'hanabi', 'lumiere'].includes(mode)) return rearPanelDensity() * (isRearQualityLimited() ? getStageRenderScale(mode) : 1);
    const requested = Math.min(maximum, Math.max(1, Number.isFinite(ratio) ? ratio! : 1));
    if (getStagePowerPolicy().mode !== 'NORMAL') return Math.max(.5, requested * getStageRenderScale(mode));
    if (isRearQualitySurface()) return requested * getStageRenderScale(mode);
    const base = isAndroidNativeRuntime() ? Math.min(requested, 1.5) : requested;
    // Dense phone screens do not need desktop-size full-screen intermediate textures.
    return Math.min(3, base * getStageRenderScale(mode));
}
