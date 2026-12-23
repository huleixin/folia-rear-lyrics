import tuningSchema from '../../../android/app/src/main/assets/stage-pro-tuning-v1.json';
import {
    DEFAULT_CADENZA_TUNING, DEFAULT_CLADDAGH_TUNING, DEFAULT_CLASSIC_TUNING, DEFAULT_DIORAMA_TUNING,
    DEFAULT_FUME_TUNING, DEFAULT_LUMIERE_TUNING, DEFAULT_PENDOLO_TUNING, DEFAULT_TEMPERA_TUNING,
    type VisualizerMode,
} from '../../types';
import { DEFAULT_MACHI_TUNING } from './machi/types';
import { DEFAULT_HANABI_TUNING } from './hanabi/types';
import { DEFAULT_NEBBIA_TUNING } from './nebbia/types';
import { DEFAULT_METAPHOR_TUNING } from './metaphor/types';
import type { VisualizerTuningBundle } from './tuningRegistry';

type TuningRule = { label: string; min: number; max: number; step: number; default: number; ordinary?: boolean };
type TuningParams = Readonly<Record<string, unknown>>;
const catalog: Readonly<Record<string, Readonly<Record<string, TuningRule>>>> = tuningSchema;

// A persisted legacy override is still valid, but all of these fields have an
// existing free control. Show it there, and relinquish it when the user edits
// that free control. Presets keep their saved overrides unchanged.
export const ordinaryStageFields = (mode: VisualizerMode) =>
    Object.keys(catalog[mode] ?? {}).filter(key => catalog[mode][key].ordinary);
export function captureOrdinaryStageTuning(mode: VisualizerMode, tuning: object | undefined) {
    if (!tuning) return undefined;
    const entries = ordinaryStageFields(mode).flatMap(key => {
        const value = (tuning as TuningParams)[key];
        return typeof value === 'number' && Number.isFinite(value) ? [[key,value]] : [];
    });
    return Object.fromEntries(entries);
}
export function editableStageRules(mode: VisualizerMode) {
    const rules = catalog[mode];
    if (!rules) return undefined;
    const ordinary = ordinaryStageFields(mode);
    const advanced = Object.fromEntries(Object.entries(rules).filter(([key]) => !ordinary.includes(key)));
    return Object.keys(advanced).length ? advanced : undefined;
}
export function showEffectiveOrdinaryTuning<T extends object>(mode: VisualizerMode, base: T, params?: TuningParams): T {
    const sanitized = sanitizeStageProParams(mode, params, false);
    const values = ordinaryStageFields(mode).filter(key => sanitized?.[key] !== undefined);
    return values.length ? Object.assign({}, base, Object.fromEntries(values.map(key => [key, sanitized![key]]))) : base;
}

/** Scope parameters to the selected built-in style; unlisted, nonfinite and malformed values never reach a renderer. */
export function sanitizeStageProParams(mode: VisualizerMode, params: TuningParams | null | undefined, limited: boolean) {
    const rules = Object.prototype.hasOwnProperty.call(catalog, mode) ? catalog[mode] : undefined;
    if (!rules || !params) return undefined;
    const result: Record<string, number> = {};
    for (const [key, rule] of Object.entries(rules)) {
        const value = params[key];
        if (typeof value !== 'number' || !Number.isFinite(value)) continue;
        // Low/eco leaves existing quality policy in control. In particular, new Pro overrides
        // must never increase work beyond the ordinary default for effects or motion.
        result[key] = Math.max(rule.min, Math.min(limited ? rule.default : rule.max, value));
    }
    return Object.keys(result).length ? result : undefined;
}

export function applyStageProTuning(
    mode: VisualizerMode,
    bundle: VisualizerTuningBundle | undefined,
    params: TuningParams | null | undefined,
    limited = false,
): VisualizerTuningBundle | undefined {
    if (!params || mode === 'sonnet') return bundle;
    const tuning = sanitizeStageProParams(mode, params, limited);
    if (!tuning) return bundle;
    switch (mode) {
        case 'classic': return { ...bundle, classic: { ...(bundle?.classic ?? DEFAULT_CLASSIC_TUNING), ...tuning } };
        case 'cadenza': return { ...bundle, cadenza: { ...(bundle?.cadenza ?? DEFAULT_CADENZA_TUNING), ...tuning } };
        case 'fume': return { ...bundle, fume: { ...(bundle?.fume ?? DEFAULT_FUME_TUNING), ...tuning } };
        case 'pendolo': return { ...bundle, pendolo: { ...(bundle?.pendolo ?? DEFAULT_PENDOLO_TUNING), ...tuning } };
        case 'machi': return { ...bundle, machi: { ...(bundle?.machi ?? DEFAULT_MACHI_TUNING), ...tuning } };
        case 'claddagh': return { ...bundle, claddagh: { ...(bundle?.claddagh ?? DEFAULT_CLADDAGH_TUNING), ...tuning } };
        case 'diorama': return { ...bundle, diorama: { ...(bundle?.diorama ?? DEFAULT_DIORAMA_TUNING), ...tuning } };
        case 'hanabi': return { ...bundle, hanabi: { ...(bundle?.hanabi ?? DEFAULT_HANABI_TUNING), ...tuning } };
        case 'lumiere': return { ...bundle, lumiere: { ...(bundle?.lumiere ?? DEFAULT_LUMIERE_TUNING), ...tuning } };
        case 'metaphor': return { ...bundle, metaphor: { ...(bundle?.metaphor ?? DEFAULT_METAPHOR_TUNING), ...tuning } };
        case 'nebbia': return { ...bundle, nebbia: { ...(bundle?.nebbia ?? DEFAULT_NEBBIA_TUNING), ...tuning } };
        case 'tempera': return { ...bundle, tempera: { ...(bundle?.tempera ?? DEFAULT_TEMPERA_TUNING), ...tuning } };
        default: return bundle;
    }
}

/** Sonnet reads these multipliers in the current frame, without resetting the Pixi context or scenes. */
export const stageProModulation = (mode: VisualizerMode, params: TuningParams | null | undefined, limited = false) =>
    mode === 'sonnet' ? sanitizeStageProParams(mode, params, limited) : undefined;
