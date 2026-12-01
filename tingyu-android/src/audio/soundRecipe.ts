import {
    AUDIO_EFFECT_CONTROLS,
    areAudioEffectsEqual,
    createNeutralAudioEffects,
    normalizeAudioEffects,
    type AudioEffectSettings,
} from '../utils/audioEffects';
import {
    AUDIO_EQUALIZER_BANDS,
    AUDIO_EQUALIZER_MAX_GAIN_DB,
    AUDIO_EQUALIZER_MIN_GAIN_DB,
    type AudioEqualizerSettings,
} from '../utils/audioEqualizer';
import {
    AUDIO_SOUND_PRESETS,
    AUDIO_SOUND_PRESET_IDS,
    type AudioSoundPresetId,
} from '../utils/audioPresets';

// src/audio/soundRecipe.ts
// 听屿音效 Pro 统一音效配方模型（与 UI 及播放引擎解耦，支持版本迁移、导入导出与来源/层级区分）。

export const SOUND_RECIPE_SCHEMA_VERSION = 1 as const;

export type SoundRecipeTier = 'free_preset' | 'official_pro' | 'user_custom';

export type SoundRecipeSource = 'builtin' | 'official' | 'user' | 'ai' | 'imported';

export type SoundPlaybackChannel = 'media3' | 'web_audio';

export type SoundRecipeCompatibility = {
    minEngineVersion: number;
    supportedChannels: readonly SoundPlaybackChannel[];
    requiresStereoForWidth: boolean;
    notes?: string;
};

export type SoundRecipeParams = {
    /** 十段均衡器增益（31Hz–16kHz，单位 dB） */
    gains: number[];
    /** 后级音效参数（高通/低通/饱和/BitCrush/抖晃/黑胶底噪/声场宽度/空间/动态） */
    effects: AudioEffectSettings;
    /** 建议前置余量衰减（dB，<= 0，用于防止多效果叠加削波） */
    headroomDb: number;
};

export type SoundRecipe = {
    schemaVersion: typeof SOUND_RECIPE_SCHEMA_VERSION;
    id: string;
    name: string;
    description: string;
    version: number;
    source: SoundRecipeSource;
    /** 第一阶段仅用于元数据归类，不做实际功能锁定 */
    tier: SoundRecipeTier;
    compatibility: SoundRecipeCompatibility;
    params: SoundRecipeParams;
    createdAt: number;
    updatedAt: number;
    legacyPresetId?: AudioSoundPresetId;
};

const PRESET_LABELS: Record<AudioSoundPresetId, { name: string; description: string }> = {
    flat: { name: '原声均衡', description: '全频段零增益与中性后级，直通原始听感。' },
    lofi: { name: 'Lo-Fi 磁带', description: '收窄高低频并叠加微暖失真、轻度抖晃与黑胶氛围。' },
    radio: { name: '复古收音机', description: '突出中频人声，收窄声场并强化复古动态。' },
    hall: { name: '音乐厅', description: '适度拓宽立体声场与空间混响感。' },
    vocal: { name: '清晰人声', description: '轻切超低频并增强中高频人声存在感。' },
    bass: { name: '澎湃低频', description: '增强低频下潜与动态冲击力。' },
};

const DEFAULT_COMPATIBILITY: SoundRecipeCompatibility = {
    minEngineVersion: 1,
    supportedChannels: ['media3', 'web_audio'],
    requiresStereoForWidth: true,
};

export const calculateSuggestedHeadroomDb = (
    gains: readonly number[],
    effects: AudioEffectSettings,
): number => {
    const maxBoost = gains.reduce((acc, g) => (g > acc ? g : acc), 0);
    const positiveSum = gains.reduce((acc, g) => (g > 0 ? acc + g : acc), 0);
    const eqMargin = Math.max(maxBoost * 0.42, positiveSum * 0.10);
    const spaceMargin = effects.space * 0.8;
    const widthMargin = effects.width > 1 ? (effects.width - 1) * 0.9 : 0;
    // Combine non-correlated peak margins sub-linearly so stacking effects does not stack redundant attenuation.
    const total = Math.min(6, Math.max(0, eqMargin + Math.hypot(spaceMargin, widthMargin)));
    return Number((-Math.round(total * 10) / 10).toFixed(1));
};

export const buildBuiltinSoundRecipes = (now = 1795400000000): SoundRecipe[] => (
    AUDIO_SOUND_PRESET_IDS.map((presetId) => {
        const preset = AUDIO_SOUND_PRESETS[presetId];
        const meta = PRESET_LABELS[presetId];
        const gains = [...preset.gains];
        const effects = { ...preset.effects };
        return {
            schemaVersion: SOUND_RECIPE_SCHEMA_VERSION,
            id: `builtin-${presetId}`,
            name: meta.name,
            description: meta.description,
            version: 1,
            source: 'builtin',
            tier: 'free_preset',
            compatibility: { ...DEFAULT_COMPATIBILITY },
            params: {
                gains,
                effects,
                headroomDb: calculateSuggestedHeadroomDb(gains, effects),
            },
            createdAt: now,
            updatedAt: now,
            legacyPresetId: presetId,
        };
    })
);

export const DEFAULT_SOUND_RECIPE_ID = 'builtin-flat';

export const createRecipeId = (prefix = 'user'): string => {
    const rand = Math.random().toString(36).slice(2, 8);
    return `${prefix}-${Date.now().toString(36)}-${rand}`;
};

export const cloneSoundRecipe = (
    recipe: SoundRecipe,
    overrides: Partial<Pick<SoundRecipe, 'id' | 'name' | 'description' | 'source' | 'tier' | 'version'>> = {},
    now = Date.now(),
): SoundRecipe => ({
    ...recipe,
    id: overrides.id ?? createRecipeId('copy'),
    name: overrides.name ?? `${recipe.name} 副本`,
    description: overrides.description ?? recipe.description,
    version: overrides.version ?? 1,
    source: overrides.source ?? 'user',
    tier: overrides.tier ?? 'user_custom',
    compatibility: {
        ...recipe.compatibility,
        supportedChannels: [...recipe.compatibility.supportedChannels],
    },
    params: {
        gains: [...recipe.params.gains],
        effects: { ...recipe.params.effects },
        headroomDb: recipe.params.headroomDb,
    },
    createdAt: now,
    updatedAt: now,
    legacyPresetId: undefined,
});

export const recipeFromEqualizerSettings = (
    settings: Pick<AudioEqualizerSettings, 'gains' | 'effects' | 'preset'>,
    options: { id?: string; name?: string; description?: string; now?: number } = {},
): SoundRecipe => {
    const now = options.now ?? Date.now();
    const gains = AUDIO_EQUALIZER_BANDS.map((_, i) => {
        const val = Number(settings.gains[i] ?? 0);
        return Number.isFinite(val)
            ? Math.min(AUDIO_EQUALIZER_MAX_GAIN_DB, Math.max(AUDIO_EQUALIZER_MIN_GAIN_DB, val))
            : 0;
    });
    const effects = normalizeAudioEffects(settings.effects);
    const matchingBuiltin = AUDIO_SOUND_PRESET_IDS.find((presetId) => {
        const p = AUDIO_SOUND_PRESETS[presetId];
        return p.gains.every((g, i) => g === gains[i]) && areAudioEffectsEqual(p.effects, effects);
    });
    if (matchingBuiltin && !options.id && !options.name) {
        return buildBuiltinSoundRecipes(now).find(r => r.legacyPresetId === matchingBuiltin)!;
    }
    return {
        schemaVersion: SOUND_RECIPE_SCHEMA_VERSION,
        id: options.id ?? `migrated-${settings.preset || 'custom'}`,
        name: options.name ?? (settings.preset === 'custom2' ? '自定义方案 2' : '自定义方案 1'),
        description: options.description ?? '从原有均衡器与音效配置迁移的配方。',
        version: 1,
        source: 'user',
        tier: 'user_custom',
        compatibility: { ...DEFAULT_COMPATIBILITY },
        params: {
            gains,
            effects,
            headroomDb: calculateSuggestedHeadroomDb(gains, effects),
        },
        createdAt: now,
        updatedAt: now,
    };
};

export const equalizerSettingsFromRecipe = (
    recipe: SoundRecipe,
    base: AudioEqualizerSettings,
    enabled = true,
): AudioEqualizerSettings => {
    const matchingPreset = AUDIO_SOUND_PRESET_IDS.find((presetId) => {
        const p = AUDIO_SOUND_PRESETS[presetId];
        return p.gains.every((g, i) => g === recipe.params.gains[i])
            && areAudioEffectsEqual(p.effects, recipe.params.effects);
    });
    return {
        ...base,
        enabled,
        gains: [...recipe.params.gains],
        effects: { ...recipe.params.effects },
        preset: matchingPreset ?? (base.preset === 'custom2' ? 'custom2' : 'custom1'),
    };
};

export const isNeutralSoundRecipe = (recipe: SoundRecipe): boolean => (
    recipe.params.gains.every(g => g === 0)
    && AUDIO_EFFECT_CONTROLS.every(c => recipe.params.effects[c.id] === c.neutral)
);

/**
 * 按强度系数 [0, 1] 线性插值缩放配方的 EQ 与后级参数，并同步重算安全余量。
 * 0 代表中性原声直通，1 代表配方原始设定。
 */
export const scaleSoundRecipeIntensity = (recipe: SoundRecipe, intensity: number): SoundRecipe => {
    const t = Number.isFinite(intensity) ? Math.min(1, Math.max(0, intensity)) : 1;
    if (t === 1) return recipe;
    const gains = recipe.params.gains.map(g => Number((g * t).toFixed(2)));
    const effects = AUDIO_EFFECT_CONTROLS.reduce((acc, control) => {
        const target = recipe.params.effects[control.id];
        const raw = control.neutral + (target - control.neutral) * t;
        acc[control.id] = control.unit === 'hz' ? Math.round(raw) : Number(raw.toFixed(4));
        return acc;
    }, {} as AudioEffectSettings);
    return {
        ...recipe,
        params: {
            gains,
            effects,
            headroomDb: calculateSuggestedHeadroomDb(gains, effects),
        },
    };
};

/**
 * 兼容旧版未带 schemaVersion / compatibility 的扁平配方或老配置格式迁移为 v1 SoundRecipe。
 */
export const migrateLegacySoundRecipe = (raw: unknown, now = Date.now()): SoundRecipe | null => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    if (obj.schemaVersion === SOUND_RECIPE_SCHEMA_VERSION && obj.params && typeof obj.params === 'object') {
        return null; // 已是 v1 格式，走标准校验器
    }
    const rawParams = (obj.params && typeof obj.params === 'object' ? obj.params : obj) as Record<string, unknown>;
    if (!Array.isArray(rawParams.gains)) return null;
    const gains = AUDIO_EQUALIZER_BANDS.map((_, i) => {
        const v = Number(rawParams.gains && (rawParams.gains as unknown[])[i]);
        return Number.isFinite(v)
            ? Math.min(AUDIO_EQUALIZER_MAX_GAIN_DB, Math.max(AUDIO_EQUALIZER_MIN_GAIN_DB, v))
            : 0;
    });
    const effects = normalizeAudioEffects(rawParams.effects);
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : createRecipeId('legacy');
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 48) : '迁移配方';
    const description = typeof obj.description === 'string' ? obj.description.trim().slice(0, 200) : '从旧版音效配方自动迁移。';
    return {
        schemaVersion: SOUND_RECIPE_SCHEMA_VERSION,
        id,
        name,
        description,
        version: Number.isInteger(obj.version) && (obj.version as number) >= 1 ? (obj.version as number) : 1,
        source: obj.source === 'ai' ? 'ai' : obj.source === 'official' ? 'official' : 'imported',
        tier: obj.tier === 'official_pro' ? 'official_pro' : obj.tier === 'free_preset' ? 'free_preset' : 'user_custom',
        compatibility: { ...DEFAULT_COMPATIBILITY },
        params: {
            gains,
            effects,
            headroomDb: calculateSuggestedHeadroomDb(gains, effects),
        },
        createdAt: Number.isFinite(obj.createdAt as number) ? Number(obj.createdAt) : now,
        updatedAt: now,
    };
};

export const serializeSoundRecipe = (recipe: SoundRecipe): string => JSON.stringify(recipe, null, 2);

const PRESET_DISPLAY_LABELS: Record<string, string> = {
    flat: '原声均衡',
    lofi: 'Lo-Fi',
    radio: '收音机',
    hall: '大厅',
    vocal: '人声',
    bass: '低音增强',
    custom1: '自定义方案 1',
    custom2: '自定义方案 2',
};

const OFFICIAL_DISPLAY_NAMES: Record<string, string> = {
    'official-galaxy': '银河漫游',
    'official-pulse': '深海律动',
    'official-whisper': '耳畔温柔',
    'official-vintage': '黄金年代',
};

/** 将内部预设/配方 ID 解析为用户可理解的中文「当前音效」名称，绝不暴露 CUSTOM1 或 official-galaxy 等内部标识。 */
export const resolveDisplaySoundEffectName = (
    eqSettings: Pick<AudioEqualizerSettings, 'enabled' | 'preset' | 'bypass'>,
    activeRecipe?: Pick<SoundRecipe, 'id' | 'name'> | null,
): string => {
    if (!eqSettings.enabled) return '已关闭（原声）';
    if (eqSettings.bypass) return '原声直通对比';
    if (activeRecipe && activeRecipe.id && activeRecipe.id !== 'builtin-flat') {
        if (OFFICIAL_DISPLAY_NAMES[activeRecipe.id]) return OFFICIAL_DISPLAY_NAMES[activeRecipe.id];
        if (activeRecipe.name?.trim()) return activeRecipe.name.trim();
    }
    if (OFFICIAL_DISPLAY_NAMES[eqSettings.preset]) return OFFICIAL_DISPLAY_NAMES[eqSettings.preset];
    return PRESET_DISPLAY_LABELS[eqSettings.preset] ?? '原声均衡';
};
