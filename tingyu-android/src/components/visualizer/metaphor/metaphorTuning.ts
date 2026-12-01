import { normalizeLyricRenderOverride } from '../../../utils/lyricRenderQuality';
import {
    DEFAULT_METAPHOR_TUNING,
    METAPHOR_BOOLEAN_KEYS,
    METAPHOR_LIMITS,
    type MetaphorBooleanKey,
    type MetaphorNumberKey,
    type MetaphorTuning,
} from './types';

// src/components/visualizer/metaphor/metaphorTuning.ts
// Normalization and persistence helpers for Metaphor visualizer tuning.

const numberWithin = (value: unknown, fallback: number, min: number, max: number) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export const normalizeMetaphorTuning = (stored: unknown): MetaphorTuning => {
    const values = (stored && typeof stored === 'object' ? stored : {}) as Partial<Record<keyof MetaphorTuning, unknown>>;
    const base = DEFAULT_METAPHOR_TUNING;
    const numbers = Object.fromEntries((Object.keys(METAPHOR_LIMITS) as MetaphorNumberKey[]).map(key => [
        key,
        numberWithin(values[key], base[key], METAPHOR_LIMITS[key].min, METAPHOR_LIMITS[key].max),
    ])) as Pick<MetaphorTuning, MetaphorNumberKey>;
    const switches = Object.fromEntries(METAPHOR_BOOLEAN_KEYS.map(key => [
        key,
        typeof values[key] === 'boolean' ? values[key] : base[key],
    ])) as Pick<MetaphorTuning, MetaphorBooleanKey>;
    return {
        render: normalizeLyricRenderOverride(values.render),
        ...numbers,
        ...switches,
    };
};
