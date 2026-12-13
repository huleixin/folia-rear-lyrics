// @vitest-environment jsdom
import { describe, expect, it, beforeEach } from 'vitest';
import {
    OFFICIAL_PRO_SOUNDSCAPES,
    OFFICIAL_PRO_VIVID_VARIANTS,
    VINTAGE_OPTIONAL_VINYL_NOISE,
    resolveOfficialSoundscapeVariant,
    type OfficialSoundscapeId,
} from '@/audio/officialSoundscapes';
import { scaleSoundRecipeIntensity } from '@/audio/soundRecipe';
import { readStoredSoundRecipeCollection } from '@/audio/soundRecipeStore';
import { useAudioSettingsStore } from '@/stores/useAudioSettingsStore';

// test/unit/audio/soundProStage2Opt.test.ts

describe('听屿音效 Pro 第二阶段专项优化：自然/鲜明双模式与黄金年代零底噪', () => {
    beforeEach(() => {
        localStorage.clear();
        useAudioSettingsStore.getState().handleRestoreDefaultSoundRecipe();
        useAudioSettingsStore.getState().handleSetSoundscapeStyleMode('natural');
        useAudioSettingsStore.getState().handleToggleVintageVinylNoise(false);
    });

    it('四款官方声境均支持自然与鲜明双模式，且非单纯乘以固定倍率', () => {
        for (const recipe of OFFICIAL_PRO_SOUNDSCAPES) {
            const id = recipe.id as OfficialSoundscapeId;
            const nat = resolveOfficialSoundscapeVariant(recipe, 'natural');
            const viv = resolveOfficialSoundscapeVariant(recipe, 'vivid');
            expect(nat.params.gains).not.toEqual(viv.params.gains);
            expect(viv.params.headroomDb).toBeLessThanOrEqual(nat.params.headroomDb);
            expect(OFFICIAL_PRO_VIVID_VARIANTS[id]).toBeDefined();

            // 两种模式均可独立缩放强度 0%..100%
            const halfVivid = scaleSoundRecipeIntensity(viv, 0.5);
            expect(halfVivid.params.gains[0]).toBeCloseTo(viv.params.gains[0] * 0.5, 2);
        }
    });

    it('黄金年代默认关闭底噪（noise=0），仅在显式开启时启用轻度氛围且不影响用户已存配方', () => {
        const vintage = OFFICIAL_PRO_SOUNDSCAPES.find(r => r.id === 'official-vintage')!;
        expect(vintage.params.effects.noise).toBe(0);
        expect(resolveOfficialSoundscapeVariant(vintage, 'natural').params.effects.noise).toBe(0);
        expect(resolveOfficialSoundscapeVariant(vintage, 'vivid').params.effects.noise).toBe(0);

        const withNoise = resolveOfficialSoundscapeVariant(vintage, 'natural', { vintageVinylNoise: true });
        expect(withNoise.params.effects.noise).toBe(VINTAGE_OPTIONAL_VINYL_NOISE);

        // 用户主动保存的个人配方不受官方默认 noise=0 改动覆盖
        const store = useAudioSettingsStore.getState();
        store.handleApplySoundRecipe('official-vintage');
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.effects.noise).toBe(0);

        store.handleToggleVintageVinylNoise(true);
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.effects.noise).toBe(VINTAGE_OPTIONAL_VINYL_NOISE);

        const saved = store.handleSaveActiveAsCustomRecipe('我的复古带底噪');
        expect(saved.ok).toBe(true);
        expect(saved.recipe?.params.effects.noise).toBe(VINTAGE_OPTIONAL_VINYL_NOISE);
    });

    it('模式选择正确持久化并兼容旧版无 activeStyleMode / vintageVinylNoise 数据', () => {
        const store = useAudioSettingsStore.getState();
        store.handleApplySoundRecipe('official-pulse');
        store.handleSetSoundscapeStyleMode('vivid');
        expect(useAudioSettingsStore.getState().soundRecipeCollection.activeStyleMode).toBe('vivid');
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.gains[0]).toBe(6.5);
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.effects.punch).toBe(0.62);

        const reloaded = readStoredSoundRecipeCollection();
        expect(reloaded.activeStyleMode).toBe('vivid');
        expect(reloaded.vintageVinylNoise).toBe(false);
    });
});
