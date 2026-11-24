import {
    readStoredAudioEqualizerSettings,
    type AudioEqualizerSettings,
} from '../utils/audioEqualizer';
import {
    DEFAULT_SOUND_RECIPE_ID,
    SOUND_RECIPE_SCHEMA_VERSION,
    buildBuiltinSoundRecipes,
    cloneSoundRecipe,
    createRecipeId,
    recipeFromEqualizerSettings,
    serializeSoundRecipe,
    type SoundRecipe,
    type SoundRecipeTier,
} from './soundRecipe';
import { OFFICIAL_PRO_SOUNDSCAPES, isOfficialSoundscapeId, type SoundscapeStyleMode } from './officialSoundscapes';
import {
    validateAndSanitizeSoundRecipe,
    type TuningTrustLevel,
} from './safeTuningEngine';

// src/audio/soundRecipeStore.ts
// 听屿音效 Pro 配方本地仓库：管理内置/用户/导入配方、向后兼容迁移、撤回与恢复默认，绝不覆盖老用户原均衡器配置。

export const SOUND_RECIPES_STORAGE_KEY = 'tingyu_sound_recipes_v1';

export type SoundRecipeCollectionState = {
    schemaVersion: typeof SOUND_RECIPE_SCHEMA_VERSION;
    activeRecipeId: string;
    previousRecipeId: string | null;
    /** 当前配方应用强度 [0, 1]，默认 1 */
    activeIntensity: number;
    /** 官方声境风格模式：自然（默认）或 鲜明 */
    activeStyleMode: SoundscapeStyleMode;
    /** 黄金年代可选黑胶氛围底噪，默认关闭 */
    vintageVinylNoise: boolean;
    recipes: SoundRecipe[];
};

const isProtectedSeedRecipeId = (id: string) => id.startsWith('builtin-') || isOfficialSoundscapeId(id);

const buildSeedRecipes = (now?: number): SoundRecipe[] => [
    ...buildBuiltinSoundRecipes(now),
    ...OFFICIAL_PRO_SOUNDSCAPES,
];

export const createInitialSoundRecipeCollection = (
    legacySettings: AudioEqualizerSettings = readStoredAudioEqualizerSettings(),
    now = Date.now(),
): SoundRecipeCollectionState => {
    const seeds = buildSeedRecipes(now);
    const recipes: SoundRecipe[] = [...seeds];
    let activeRecipeId = DEFAULT_SOUND_RECIPE_ID;

    // 兼容迁移原有两个自定义槽位，保留用户已有曲线且不覆盖原 audio_equalizer_settings
    legacySettings.customSlots.forEach((slot, idx) => {
        const hasNonNeutral = slot.gains.some(g => g !== 0)
            || Object.values(slot.effects).some((v, i) => v !== seeds[0].params.effects[Object.keys(slot.effects)[i] as keyof typeof slot.effects]);
        const presetId = idx === 0 ? 'custom1' : 'custom2';
        if (hasNonNeutral || legacySettings.preset === presetId) {
            const migrated = recipeFromEqualizerSettings(
                { gains: slot.gains, effects: slot.effects, preset: presetId },
                { id: `migrated-${presetId}`, name: idx === 0 ? '原自定义方案 1' : '原自定义方案 2', now },
            );
            recipes.push(migrated);
            if (legacySettings.preset === presetId) {
                activeRecipeId = migrated.id;
            }
        }
    });

    if (legacySettings.preset && !legacySettings.preset.startsWith('custom')) {
        const matched = seeds.find(b => b.legacyPresetId === legacySettings.preset);
        if (matched) activeRecipeId = matched.id;
    }

    return {
        schemaVersion: SOUND_RECIPE_SCHEMA_VERSION,
        activeRecipeId,
        previousRecipeId: null,
        activeIntensity: 1,
        activeStyleMode: 'natural',
        vintageVinylNoise: false,
        recipes,
    };
};

export const readStoredSoundRecipeCollection = (
    storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined' ? window.localStorage : null,
    legacySettings?: AudioEqualizerSettings,
): SoundRecipeCollectionState => {
    const fallback = () => createInitialSoundRecipeCollection(legacySettings);
    if (!storage) return fallback();
    try {
        const raw = storage.getItem(SOUND_RECIPES_STORAGE_KEY);
        if (!raw) return fallback();
        const parsed = JSON.parse(raw) as Partial<SoundRecipeCollectionState>;
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.recipes)) {
            return fallback();
        }
        const seeds = buildSeedRecipes();
        const seedIds = new Set(seeds.map(b => b.id));
        const sanitizedUserRecipes: SoundRecipe[] = [];
        for (const item of parsed.recipes) {
            if (!item || typeof item !== 'object') continue;
            if (typeof (item as SoundRecipe).id === 'string' && seedIds.has((item as SoundRecipe).id)) continue;
            const checked = validateAndSanitizeSoundRecipe(item);
            if (checked.ok) sanitizedUserRecipes.push(checked.recipe);
        }
        const recipes = [...seeds, ...sanitizedUserRecipes];
        const activeExists = recipes.some(r => r.id === parsed.activeRecipeId);
        const prevExists = typeof parsed.previousRecipeId === 'string' && recipes.some(r => r.id === parsed.previousRecipeId);
        const rawIntensity = typeof parsed.activeIntensity === 'number' && Number.isFinite(parsed.activeIntensity)
            ? Math.min(1, Math.max(0, parsed.activeIntensity))
            : 1;
        return {
            schemaVersion: SOUND_RECIPE_SCHEMA_VERSION,
            activeRecipeId: activeExists ? parsed.activeRecipeId! : DEFAULT_SOUND_RECIPE_ID,
            previousRecipeId: prevExists ? parsed.previousRecipeId! : null,
            activeIntensity: rawIntensity,
            activeStyleMode: parsed.activeStyleMode === 'vivid' ? 'vivid' : 'natural',
            vintageVinylNoise: parsed.vintageVinylNoise === true,
            recipes,
        };
    } catch {
        return fallback();
    }
};

export const writeStoredSoundRecipeCollection = (
    state: SoundRecipeCollectionState,
    storage: Pick<Storage, 'setItem'> | null = typeof window !== 'undefined' ? window.localStorage : null,
): void => {
    if (!storage) return;
    try {
        storage.setItem(SOUND_RECIPES_STORAGE_KEY, JSON.stringify(state));
    } catch {
        // Ignore storage quota / private mode failures.
    }
};

export const saveSoundRecipeToCollection = (
    state: SoundRecipeCollectionState,
    recipeInput: unknown,
    options: { trust?: TuningTrustLevel; setActive?: boolean } = {},
): { ok: true; state: SoundRecipeCollectionState; recipe: SoundRecipe; warnings: string[] } | { ok: false; error: string } => {
    const checked = validateAndSanitizeSoundRecipe(recipeInput, { trust: options.trust });
    if (!checked.ok) return checked;
    const recipe = isProtectedSeedRecipeId(checked.recipe.id)
        ? cloneSoundRecipe(checked.recipe, { id: createRecipeId('user'), source: 'user', tier: 'user_custom' })
        : checked.recipe;
    const idx = state.recipes.findIndex(r => r.id === recipe.id);
    const nextRecipes = idx >= 0
        ? state.recipes.map((r, i) => (i === idx ? { ...recipe, version: Math.max(recipe.version, r.version + 1), updatedAt: Date.now() } : r))
        : [...state.recipes, recipe];
    const saved = idx >= 0 ? nextRecipes[idx] : recipe;
    const setActive = options.setActive === true;
    return {
        ok: true,
        recipe: saved,
        warnings: checked.warnings,
        state: {
            ...state,
            recipes: nextRecipes,
            previousRecipeId: setActive && state.activeRecipeId !== saved.id ? state.activeRecipeId : state.previousRecipeId,
            activeRecipeId: setActive ? saved.id : state.activeRecipeId,
        },
    };
};

export const duplicateSoundRecipeInCollection = (
    state: SoundRecipeCollectionState,
    sourceId: string,
    overrides: { name?: string; tier?: SoundRecipeTier } = {},
): { ok: true; state: SoundRecipeCollectionState; recipe: SoundRecipe } | { ok: false; error: string } => {
    const found = state.recipes.find(r => r.id === sourceId);
    if (!found) return { ok: false, error: 'recipe_not_found' };
    const copy = cloneSoundRecipe(found, { name: overrides.name, tier: overrides.tier ?? 'user_custom' });
    return {
        ok: true,
        recipe: copy,
        state: {
            ...state,
            recipes: [...state.recipes, copy],
        },
    };
};

export const deleteSoundRecipeFromCollection = (
    state: SoundRecipeCollectionState,
    recipeId: string,
): { ok: true; state: SoundRecipeCollectionState } | { ok: false; error: string } => {
    if (isProtectedSeedRecipeId(recipeId)) return { ok: false, error: 'cannot_delete_builtin_recipe' };
    if (!state.recipes.some(r => r.id === recipeId)) return { ok: false, error: 'recipe_not_found' };
    const nextRecipes = state.recipes.filter(r => r.id !== recipeId);
    const nextActive = state.activeRecipeId === recipeId ? DEFAULT_SOUND_RECIPE_ID : state.activeRecipeId;
    const nextPrev = state.previousRecipeId === recipeId ? null : state.previousRecipeId;
    return {
        ok: true,
        state: {
            ...state,
            recipes: nextRecipes,
            activeRecipeId: nextActive,
            previousRecipeId: nextPrev,
        },
    };
};

export const importSoundRecipeJson = (
    state: SoundRecipeCollectionState,
    rawJson: string,
    options: { setActive?: boolean } = {},
) => saveSoundRecipeToCollection(state, rawJson, { trust: 'untrusted', setActive: options.setActive });

export const exportSoundRecipeJson = (
    state: SoundRecipeCollectionState,
    recipeId = state.activeRecipeId,
): string | null => {
    const recipe = state.recipes.find(r => r.id === recipeId);
    return recipe ? serializeSoundRecipe(recipe) : null;
};
