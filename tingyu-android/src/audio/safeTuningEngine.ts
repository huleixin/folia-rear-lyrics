import {
    AUDIO_EFFECT_CONTROLS,
    type AudioEffectId,
    type AudioEffectSettings,
} from '../utils/audioEffects';
import {
    AUDIO_EQUALIZER_BANDS,
    AUDIO_EQUALIZER_MAX_GAIN_DB,
    AUDIO_EQUALIZER_MIN_GAIN_DB,
} from '../utils/audioEqualizer';
import {
    SOUND_RECIPE_SCHEMA_VERSION,
    calculateSuggestedHeadroomDb,
    isNeutralSoundRecipe,
    migrateLegacySoundRecipe,
    type SoundPlaybackChannel,
    type SoundRecipe,
    type SoundRecipeSource,
} from './soundRecipe';

// src/audio/safeTuningEngine.ts
// 听屿音效 Pro 安全调音引擎：区分用户显式操作与 AI/外部导入，执行结构/范围校验、余量防削波及硬件/格式旁路裁决。

export type TuningTrustLevel = 'user_explicit' | 'untrusted';

export type DspBypassReason =
    | 'none'
    | 'user_bypass'
    | 'usb_bit_perfect'
    | 'neutral_recipe'
    | 'unsupported_format'
    | 'unsupported_sample_rate'
    | 'unsupported_channels'
    | 'validation_failed';

export type DspTargetFormat = {
    channel: SoundPlaybackChannel;
    sampleRate: number;
    channels: number;
    /** Media3 侧实际解码编码，例如 PCM_16BIT；Web Audio 固定为 float32 */
    encoding?: 'pcm_16bit' | 'float32' | 'other';
    bitPerfectRequested?: boolean;
    userBypassRequested?: boolean;
};

export type RecipeValidationResult =
    | { ok: true; recipe: SoundRecipe; trust: TuningTrustLevel; warnings: string[] }
    | { ok: false; error: string };

export type SafeDspEvaluation = {
    applied: boolean;
    bypassed: boolean;
    bypassReason: DspBypassReason;
    headroomDb: number;
    headroomLinear: number;
    safeGains: number[];
    safeEffects: AudioEffectSettings;
    warnings: string[];
    error?: string;
};

type EffectSafetyBound = { min: number; max: number };

const UNTRUSTED_GAIN_LIMIT_DB = 9;
const UNTRUSTED_EFFECT_BOUNDS: Record<AudioEffectId, EffectSafetyBound> = {
    highpass: { min: 20, max: 600 },
    lowpass: { min: 2500, max: 20000 },
    drive: { min: 0, max: 0.65 },
    crush: { min: 0, max: 0.55 },
    wow: { min: 0, max: 0.5 },
    noise: { min: 0, max: 0.35 },
    width: { min: 0.25, max: 1.5 },
    space: { min: 0, max: 0.7 },
    punch: { min: 0, max: 0.7 },
};

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const hasForbiddenKeysDeep = (val: unknown, depth = 0): boolean => {
    if (depth > 8 || !val || typeof val !== 'object') return false;
    if (Array.isArray(val)) return val.some(item => hasForbiddenKeysDeep(item, depth + 1));
    for (const key of Object.keys(val)) {
        if (FORBIDDEN_KEYS.has(key)) return true;
        if (hasForbiddenKeysDeep((val as Record<string, unknown>)[key], depth + 1)) return true;
    }
    return false;
};

export const resolveTrustLevel = (source: SoundRecipeSource, explicitOverride?: TuningTrustLevel): TuningTrustLevel => {
    if (explicitOverride) return explicitOverride;
    return source === 'ai' || source === 'imported' ? 'untrusted' : 'user_explicit';
};

export const validateAndSanitizeSoundRecipe = (
    input: unknown,
    options: { trust?: TuningTrustLevel; allowLegacyMigration?: boolean } = {},
): RecipeValidationResult => {
    if (typeof input === 'string') {
        if (input.length > 32768) return { ok: false, error: 'recipe_payload_too_large' };
        try {
            input = JSON.parse(input);
        } catch {
            return { ok: false, error: 'invalid_json' };
        }
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return { ok: false, error: 'invalid_recipe_object' };
    }
    if (hasForbiddenKeysDeep(input)) {
        return { ok: false, error: 'forbidden_object_key' };
    }

    const raw = input as Record<string, unknown>;
    if (raw.schemaVersion !== SOUND_RECIPE_SCHEMA_VERSION) {
        if (options.allowLegacyMigration !== false) {
            const migrated = migrateLegacySoundRecipe(input);
            if (migrated) {
                return validateAndSanitizeSoundRecipe(migrated, {
                    ...options,
                    allowLegacyMigration: false,
                });
            }
        }
        return { ok: false, error: 'unsupported_schema_version' };
    }

    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!id || id.length > 80 || !/^[a-zA-Z0-9._-]+$/.test(id)) {
        return { ok: false, error: 'invalid_recipe_id' };
    }
    if (!name || name.length > 64) {
        return { ok: false, error: 'invalid_recipe_name' };
    }

    const source: SoundRecipeSource =
        raw.source === 'builtin' || raw.source === 'official' || raw.source === 'user' || raw.source === 'ai' || raw.source === 'imported'
            ? raw.source
            : 'imported';
    const trust = resolveTrustLevel(source, options.trust);

    const params = raw.params as Record<string, unknown> | undefined;
    if (!params || typeof params !== 'object' || Array.isArray(params)) {
        return { ok: false, error: 'missing_recipe_params' };
    }
    if (!Array.isArray(params.gains) || params.gains.length !== AUDIO_EQUALIZER_BANDS.length) {
        return { ok: false, error: 'invalid_eq_bands_length' };
    }

    const maxGainAbs = trust === 'untrusted' ? UNTRUSTED_GAIN_LIMIT_DB : AUDIO_EQUALIZER_MAX_GAIN_DB;
    const minGain = trust === 'untrusted' ? -UNTRUSTED_GAIN_LIMIT_DB : AUDIO_EQUALIZER_MIN_GAIN_DB;
    const warnings: string[] = [];
    const gains: number[] = [];

    for (let i = 0; i < AUDIO_EQUALIZER_BANDS.length; i++) {
        const g = params.gains[i];
        if (typeof g !== 'number' || !Number.isFinite(g)) {
            return { ok: false, error: `non_finite_eq_gain_band_${i}` };
        }
        if (trust === 'untrusted' && (g > AUDIO_EQUALIZER_MAX_GAIN_DB + 6 || g < AUDIO_EQUALIZER_MIN_GAIN_DB - 6)) {
            return { ok: false, error: `out_of_bounds_eq_gain_band_${i}` };
        }
        const clamped = Math.min(maxGainAbs, Math.max(minGain, g));
        if (clamped !== g) {
            warnings.push(`eq_band_${i}_clamped_to_${clamped}`);
        }
        gains.push(Number(clamped.toFixed(2)));
    }

    const rawEffects = params.effects as Record<string, unknown> | undefined;
    if (!rawEffects || typeof rawEffects !== 'object' || Array.isArray(rawEffects)) {
        return { ok: false, error: 'invalid_effects_object' };
    }

    const safeEffects = {} as AudioEffectSettings;
    for (const control of AUDIO_EFFECT_CONTROLS) {
        const v = rawEffects[control.id];
        if (v === undefined) {
            safeEffects[control.id] = control.neutral;
            continue;
        }
        if (typeof v !== 'number' || !Number.isFinite(v)) {
            return { ok: false, error: `non_finite_effect_${control.id}` };
        }
        const bound = trust === 'untrusted' ? UNTRUSTED_EFFECT_BOUNDS[control.id] : { min: control.min, max: control.max };
        if (v < control.min - (control.max - control.min) || v > control.max + (control.max - control.min)) {
            return { ok: false, error: `malicious_effect_range_${control.id}` };
        }
        const clamped = Math.min(bound.max, Math.max(bound.min, v));
        if (clamped !== v) {
            warnings.push(`effect_${control.id}_clamped_to_${clamped}`);
        }
        safeEffects[control.id] = Number(clamped.toFixed(4));
    }

    const suggestedHeadroom = calculateSuggestedHeadroomDb(gains, safeEffects);
    const rawHeadroom = params.headroomDb;
    let headroomDb = suggestedHeadroom;
    if (typeof rawHeadroom === 'number') {
        if (!Number.isFinite(rawHeadroom) || rawHeadroom > 0 || rawHeadroom < -18) {
            return { ok: false, error: 'invalid_headroom_db' };
        }
        // 取更保守（更低）的衰减余量，避免外部配方强行覆盖防削波保护
        headroomDb = Math.min(rawHeadroom, suggestedHeadroom);
    }

    const tier = raw.tier === 'free_preset' || raw.tier === 'official_pro' || raw.tier === 'user_custom'
        ? raw.tier
        : 'user_custom';
    const rawCompat = (raw.compatibility && typeof raw.compatibility === 'object' ? raw.compatibility : {}) as Record<string, unknown>;
    const supportedChannels: SoundPlaybackChannel[] = Array.isArray(rawCompat.supportedChannels)
        ? rawCompat.supportedChannels.filter((c): c is SoundPlaybackChannel => c === 'media3' || c === 'web_audio')
        : ['media3', 'web_audio'];

    const recipe: SoundRecipe = {
        schemaVersion: SOUND_RECIPE_SCHEMA_VERSION,
        id,
        name,
        description: typeof raw.description === 'string' ? raw.description.trim().slice(0, 240) : '',
        version: Number.isInteger(raw.version) && (raw.version as number) >= 1 ? (raw.version as number) : 1,
        source,
        tier,
        compatibility: {
            minEngineVersion: Number.isInteger(rawCompat.minEngineVersion) ? Number(rawCompat.minEngineVersion) : 1,
            supportedChannels: supportedChannels.length > 0 ? supportedChannels : ['media3', 'web_audio'],
            requiresStereoForWidth: rawCompat.requiresStereoForWidth !== false,
            ...(typeof rawCompat.notes === 'string' ? { notes: rawCompat.notes.slice(0, 160) } : {}),
        },
        params: {
            gains,
            effects: safeEffects,
            headroomDb,
        },
        createdAt: Number.isFinite(raw.createdAt as number) ? Number(raw.createdAt) : Date.now(),
        updatedAt: Number.isFinite(raw.updatedAt as number) ? Number(raw.updatedAt) : Date.now(),
        ...(typeof raw.legacyPresetId === 'string' ? { legacyPresetId: raw.legacyPresetId as SoundRecipe['legacyPresetId'] } : {}),
    };

    return { ok: true, recipe, trust, warnings };
};

export const evaluateSafeDspApplication = (
    recipeInput: unknown,
    target: DspTargetFormat,
    options: { trust?: TuningTrustLevel } = {},
): SafeDspEvaluation => {
    const neutralGains = AUDIO_EQUALIZER_BANDS.map(() => 0);
    const neutralEffects = AUDIO_EFFECT_CONTROLS.reduce((acc, c) => {
        acc[c.id] = c.neutral;
        return acc;
    }, {} as AudioEffectSettings);

    if (target.bitPerfectRequested) {
        return {
            applied: false,
            bypassed: true,
            bypassReason: 'usb_bit_perfect',
            headroomDb: 0,
            headroomLinear: 1,
            safeGains: neutralGains,
            safeEffects: neutralEffects,
            warnings: [],
        };
    }

    if (target.userBypassRequested) {
        return {
            applied: false,
            bypassed: true,
            bypassReason: 'user_bypass',
            headroomDb: 0,
            headroomLinear: 1,
            safeGains: neutralGains,
            safeEffects: neutralEffects,
            warnings: [],
        };
    }

    if (!Number.isFinite(target.sampleRate) || target.sampleRate < 8000 || target.sampleRate > 384000) {
        return {
            applied: false,
            bypassed: true,
            bypassReason: 'unsupported_sample_rate',
            headroomDb: 0,
            headroomLinear: 1,
            safeGains: neutralGains,
            safeEffects: neutralEffects,
            warnings: ['sample_rate_out_of_supported_range'],
        };
    }

    if (!Number.isInteger(target.channels) || target.channels < 1 || target.channels > 8) {
        return {
            applied: false,
            bypassed: true,
            bypassReason: 'unsupported_channels',
            headroomDb: 0,
            headroomLinear: 1,
            safeGains: neutralGains,
            safeEffects: neutralEffects,
            warnings: ['channel_count_unsupported'],
        };
    }

    if (target.channel === 'media3' && target.encoding && target.encoding !== 'pcm_16bit') {
        return {
            applied: false,
            bypassed: true,
            bypassReason: 'unsupported_format',
            headroomDb: 0,
            headroomLinear: 1,
            safeGains: neutralGains,
            safeEffects: neutralEffects,
            warnings: ['media3_requires_pcm_16bit_for_software_dsp'],
        };
    }

    const validated = validateAndSanitizeSoundRecipe(recipeInput, options);
    if (!validated.ok) {
        return {
            applied: false,
            bypassed: true,
            bypassReason: 'validation_failed',
            headroomDb: 0,
            headroomLinear: 1,
            safeGains: neutralGains,
            safeEffects: neutralEffects,
            warnings: [],
            error: validated.error,
        };
    }

    const { recipe, warnings } = validated;
    if (isNeutralSoundRecipe(recipe)) {
        return {
            applied: false,
            bypassed: true,
            bypassReason: 'neutral_recipe',
            headroomDb: 0,
            headroomLinear: 1,
            safeGains: neutralGains,
            safeEffects: neutralEffects,
            warnings,
        };
    }

    const safeEffects = { ...recipe.params.effects };
    if (target.channels < 2 && safeEffects.width !== 1) {
        safeEffects.width = 1;
        warnings.push('mono_stream_width_neutralized');
    }
    const nyquistSafeMax = Math.floor(target.sampleRate * 0.475);
    if (safeEffects.lowpass > nyquistSafeMax) {
        safeEffects.lowpass = Math.max(500, nyquistSafeMax);
        warnings.push('lowpass_clamped_below_nyquist');
    }
    if (safeEffects.highpass > nyquistSafeMax) {
        safeEffects.highpass = Math.max(20, Math.min(2000, nyquistSafeMax));
        warnings.push('highpass_clamped_below_nyquist');
    }

    const headroomDb = recipe.params.headroomDb;
    const headroomLinear = Number(Math.pow(10, headroomDb / 20).toFixed(6));

    return {
        applied: true,
        bypassed: false,
        bypassReason: 'none',
        headroomDb,
        headroomLinear,
        safeGains: [...recipe.params.gains],
        safeEffects,
        warnings,
    };
};
