import { describe, expect, it } from 'vitest';
import { buildBuiltinSoundRecipes, cloneSoundRecipe } from '../../../src/audio/soundRecipe';
import { createInitialSoundRecipeCollection, saveSoundRecipeToCollection } from '../../../src/audio/soundRecipeStore';
import { useAudioSettingsStore } from '../../../src/stores/useAudioSettingsStore';
import { registerNativeTools, runNativeToolsAction } from '../../../src/services/nativeMinimalTools';
import { decodeSharedRecipe, encodeSharedRecipe } from '../../../src/audio/soundRecipeShare';

describe('sound recipe file sharing', () => {
    const original = cloneSoundRecipe(buildBuiltinSoundRecipes()[0], { id: 'personal-private-id', name: '夜间配方', description: 'private prompt', source: 'user' });
    const shared = encodeSharedRecipe(original);
    it('exports only user-visible name and DSP params, not identity/authority', () => {
        const raw = JSON.parse(shared);
        expect(Object.keys(raw).sort()).toEqual(['format', 'name', 'params', 'version']);
        expect(raw.params).toEqual(original.params);
        expect(shared).not.toContain('private');
        expect(encodeSharedRecipe(buildBuiltinSoundRecipes()[0])).toBe('');
    });
    it('imports independent recipe, safe same-name suffix, never activates or replaces', () => {
        const baseline = createInitialSoundRecipeCollection();
        const before = { ...baseline, recipes: [...baseline.recipes, original] };
        const imported = decodeSharedRecipe(shared, before.recipes)!;
        expect(imported.id).not.toEqual(original.id);
        expect(imported.name).toBe('夜间配方 (2)');
        expect(imported.source).toBe('imported');
        expect(imported.tier).toBe('user_custom');
        const saved = saveSoundRecipeToCollection(before, imported, { trust: 'untrusted', setActive: false });
        expect(saved.ok).toBe(true);
        if (saved.ok) {
            expect(saved.state.activeRecipeId).toBe(before.activeRecipeId);
            expect(saved.state.recipes).toContain(original);
            expect(decodeSharedRecipe(shared, saved.state.recipes)?.name).toBe('夜间配方 (3)');
        }
    });
    it('rejects invalid structure, metadata privilege injection, large files and malformed numbers', () => {
        const v = JSON.parse(shared);
        const invalid = [
            '', '{', ' '.repeat(8200), JSON.stringify({ ...v, tier: 'official_pro' }),
            JSON.stringify({ ...v, version: 2 }), JSON.stringify({ ...v, name: '' }),
            JSON.stringify({ ...v, params: { ...v.params, gains: [0] } }),
            JSON.stringify({ ...v, params: { ...v.params, path: '/private' } }),
            JSON.stringify({ ...v, params: { ...v.params, gains: [100, ...v.params.gains.slice(1)] } }),
            JSON.stringify({ ...v, params: { ...v.params, effects: { ...v.params.effects, width: '1' } } }),
            JSON.stringify({ ...v, params: { ...v.params, effects: { ...v.params.effects, token: 'a' } } }),
        ];
        invalid.forEach(raw => expect(decodeSharedRecipe(raw, [])).toBeNull());
    });
    it('native action imports into the actual store without changing DSP or membership', () => {
        registerNativeTools({ lyrics: null, seek: () => {}, like: () => {}, switchQuality: () => {} });
        const before = useAudioSettingsStore.getState();
        const n = before.soundRecipeCollection.recipes.length;
        expect(runNativeToolsAction('effectsImportSharedRecipe', 0, shared)).toBe(true);
        const after = useAudioSettingsStore.getState();
        expect(after.soundRecipeCollection.recipes).toHaveLength(n + 1);
        expect(after.soundRecipeCollection.activeRecipeId).toBe(before.soundRecipeCollection.activeRecipeId);
        expect(after.audioEqualizerSettings).toEqual(before.audioEqualizerSettings);
        expect(after.proEntitlement).toEqual(before.proEntitlement);
        expect(after.sharedAiQuota).toEqual(before.sharedAiQuota);
        expect(runNativeToolsAction('effectsImportSharedRecipe', 0, '{"tier":"official_pro"}')).toBe(false);
        expect(useAudioSettingsStore.getState().soundRecipeCollection.recipes).toHaveLength(n + 1);
    });
    it('uses existing untrusted safety limits rather than caller-supplied provenance', () => {
        const v = JSON.parse(shared);
        v.params.gains[0] = 12;
        v.params.effects.drive = 1;
        const imported = decodeSharedRecipe(JSON.stringify(v), [])!;
        expect(imported.params.gains[0]).toBe(9);
        expect(imported.params.effects.drive).toBe(0.65);
    });
});
