// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, beforeEach } from 'vitest';
import {
    OFFICIAL_PRO_SOUNDSCAPES,
    OFFICIAL_SOUNDSCAPE_METAS,
} from '@/audio/officialSoundscapes';
import {
    isNeutralSoundRecipe,
    scaleSoundRecipeIntensity,
} from '@/audio/soundRecipe';
import {
    evaluateSafeDspApplication,
    validateAndSanitizeSoundRecipe,
} from '@/audio/safeTuningEngine';
import { useAudioSettingsStore } from '@/stores/useAudioSettingsStore';
import AudioEqualizerDialog from '@/components/panelTab/AudioEqualizerDialog';
import type { Theme } from '@/types';

// test/unit/audio/officialSoundscapesStage2.test.ts

const TEST_THEME: Theme = {
    name: 'Glacier',
    primaryColor: '#385B73',
    secondaryColor: '#567082',
    accentColor: '#385B73',
    backgroundColor: '#F6F9FC',
    fontStyle: 'sans',
    animationIntensity: 'normal',
};

describe('听屿音效 Pro 第二阶段：四大官方 Pro 声境与完整音效界面', () => {
    beforeEach(() => {
        localStorage.clear();
        document.body.innerHTML = '';
        useAudioSettingsStore.getState().handleRestoreDefaultSoundRecipe();
    });

    it('四款官方声境均通过安全校验、具备独立声学参数与防削波余量且无锁定', () => {
        expect(OFFICIAL_PRO_SOUNDSCAPES).toHaveLength(4);
        expect(OFFICIAL_SOUNDSCAPE_METAS).toHaveLength(4);

        const signatures = new Set<string>();
        for (const recipe of OFFICIAL_PRO_SOUNDSCAPES) {
            expect(recipe.tier).toBe('official_pro');
            expect(recipe.source).toBe('official');
            expect(recipe.params.headroomDb).toBeLessThan(0);

            const checked = validateAndSanitizeSoundRecipe(recipe);
            expect(checked.ok).toBe(true);

            const m3 = evaluateSafeDspApplication(recipe, {
                channel: 'media3',
                sampleRate: 48000,
                channels: 2,
                encoding: 'pcm_16bit',
            });
            const wa = evaluateSafeDspApplication(recipe, {
                channel: 'web_audio',
                sampleRate: 48000,
                channels: 2,
                encoding: 'float32',
            });
            expect(m3.applied).toBe(true);
            expect(wa.applied).toBe(true);
            expect(m3.headroomDb).toBe(recipe.params.headroomDb);

            signatures.add(JSON.stringify(recipe.params));
        }
        expect(signatures.size).toBe(4);
    });

    it('声境强度缩放 [0..1] 平滑插值参数并在强度为 0 时回归中性直通', () => {
        const pulse = OFFICIAL_PRO_SOUNDSCAPES.find(r => r.id === 'official-pulse')!;
        const half = scaleSoundRecipeIntensity(pulse, 0.5);
        expect(half.params.gains[0]).toBeCloseTo(2.25, 2);
        expect(half.params.effects.punch).toBeCloseTo(0.21, 2);
        expect(half.params.headroomDb).toBeGreaterThan(pulse.params.headroomDb);
        expect(half.params.headroomDb).toBeLessThan(0);

        const zero = scaleSoundRecipeIntensity(pulse, 0);
        expect(isNeutralSoundRecipe(zero)).toBe(true);
        expect(zero.params.headroomDb).toBe(0);
    });

    it('Store 支持官方声境切换、强度调节、A/B 旁路对比与另存为个人配方', () => {
        const store = useAudioSettingsStore.getState();
        expect(store.handleApplySoundRecipe('official-galaxy').ok).toBe(true);
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.effects.width).toBe(1.32);

        useAudioSettingsStore.getState().handleSetSoundRecipeIntensity(0.5);
        expect(useAudioSettingsStore.getState().soundRecipeCollection.activeIntensity).toBe(0.5);
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.effects.width).toBeCloseTo(1.16, 2);

        useAudioSettingsStore.getState().handleSetSoundBypass(true);
        expect(useAudioSettingsStore.getState().audioEqualizerSettings.bypass).toBe(true);
        useAudioSettingsStore.getState().handleSetSoundBypass(false);

        const saved = useAudioSettingsStore.getState().handleSaveActiveAsCustomRecipe('我的银河');
        expect(saved.ok).toBe(true);
        expect(saved.recipe?.tier).toBe('user_custom');
        expect(useAudioSettingsStore.getState().soundRecipeCollection.activeRecipeId).toBe(saved.recipe?.id);
    });

    it('听屿音效界面完整展示官方 Pro 声境、免费预设、A/B 对比、强度滑杆与 AI 调音师预留入口', () => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        const root = createRoot(host);

        act(() => {
            useAudioSettingsStore.getState().openAudioEqualizer();
            root.render(React.createElement(AudioEqualizerDialog, { isDaylight: true, theme: TEST_THEME }));
        });

        const bodyText = () => document.body.textContent || '';
        expect(bodyText()).toContain('官方 Pro 声境');
        expect(bodyText()).toContain('银河漫游');
        expect(bodyText()).toContain('深海律动');
        expect(bodyText()).toContain('耳畔温柔');
        expect(bodyText()).toContain('黄金年代');
        expect(bodyText()).toContain('AI 调音师');
        expect(bodyText()).toContain('原声 A/B 对比');

        const findButton = (needle: string) =>
            Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes(needle));

        // 默认优先展示官方 Pro 声境，展开「专业调音」后展示原有免费预设与 EQ 滑杆
        expect(bodyText()).not.toContain('免费音效与自定义槽位');
        act(() => {
            findButton('专业调音')?.click();
        });
        expect(bodyText()).toContain('免费音效与自定义槽位');

        act(() => {
            findButton('银河漫游')?.click();
        });
        expect(document.querySelector('input[aria-label="声境强度"]')).toBeTruthy();
        expect(findButton('另存为个人配方')).toBeTruthy();

        act(() => {
            findButton('原声 A/B 对比')?.click();
        });
        expect(bodyText()).toContain('原声 A/B：原声直通');

        act(() => {
            findButton('另存为个人配方')?.click();
        });
        expect(bodyText()).toContain('银河漫游(自然) · 我的配方');

        act(() => {
            useAudioSettingsStore.getState().closeAudioEqualizer();
            root.unmount();
        });
    });
});
