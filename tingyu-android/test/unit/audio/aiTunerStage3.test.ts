import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    AI_TUNER_SIMPLE_PRESETS,
    applyLocalFeedbackRefinement,
    evaluateFreePromptLocally,
    generateAbBlindPair,
    generateSimplePresetRecipe,
    getDynamicFeedbackOptions,
    parseAndValidateStructuredAiPayload,
} from '../../../src/audio/aiTunerEngine';
import { requestAiTunerGeneration } from '../../../src/audio/aiTunerClient';
import { resolveDisplaySoundEffectName } from '../../../src/audio/soundRecipe';
import { useAudioSettingsStore } from '../../../src/stores/useAudioSettingsStore';
import { registerNativeTools, runNativeToolsAction } from '../../../src/services/nativeMinimalTools';

function createMemoryStorage(): Storage {
    const map = new Map<string, string>();
    return {
        get length() { return map.size; },
        clear() { map.clear(); },
        getItem(k: string) { return map.get(k) ?? null; },
        key(i: number) { return Array.from(map.keys())[i] ?? null; },
        removeItem(k: string) { map.delete(k); },
        setItem(k: string, v: string) { map.set(k, v); },
    };
}

describe('听屿音效 Pro 第三阶段 · AI 智能调音师', () => {
    beforeEach(() => {
        vi.stubGlobal('localStorage', createMemoryStorage());
        useAudioSettingsStore.getState().handleRestoreDefaultSoundRecipe();
    });

    it('小白模式支持 6 个快捷选项、我也不知道本地轮换与动态反馈文案', () => {
        expect(AI_TUNER_SIMPLE_PRESETS).toHaveLength(6);

        const impact = generateSimplePresetRecipe('more_impact');
        expect(impact.recipe.params.effects.noise).toBe(0);
        expect(impact.recipe.params.gains[0]).toBeGreaterThan(3);

        const surprise1 = generateSimplePresetRecipe('surprise_me', 0);
        const surprise2 = generateSimplePresetRecipe('surprise_me', surprise1.nextSurpriseStep);
        expect(surprise1.resolvedPresetId).not.toBe(surprise2.resolvedPresetId);

        const impactFb = getDynamicFeedbackOptions('more_impact', impact.recipe);
        const warm = generateSimplePresetRecipe('warm_gentle');
        const warmFb = getDynamicFeedbackOptions('warm_gentle', warm.recipe);
        expect(impactFb[1].label).toBe('人声再靠前一点');
        expect(warmFb[2].label).toBe('有点太闷了');

        const refined = applyLocalFeedbackRefinement(warm.recipe, 'too_muddy');
        expect(refined.recipe.params.gains[7]).toBeGreaterThan(warm.recipe.params.gains[7]);
    });

    it('自由调音支持自然语言、连续微调、无法实现的 DSP 诚实拦截', () => {
        const live = evaluateFreePromptLocally('像在小型 Livehouse 听歌', null);
        expect(live.kind).toBe('recipe');
        if (live.kind !== 'recipe') throw new Error('expected recipe');
        expect(live.recipe.params.effects.space).toBeGreaterThan(0.2);
        expect(live.recipe.params.effects.width).toBeGreaterThan(1.2);

        const followUp = evaluateFreePromptLocally('温柔一点，但不要太闷', live.recipe);
        expect(followUp.kind).toBe('recipe');
        if (followUp.kind !== 'recipe') throw new Error('expected recipe');
        expect(followUp.recipe.params.effects.width).toBeGreaterThan(1.1);

        const impossible = evaluateFreePromptLocally('帮我把这首歌的人声完全消掉', live.recipe);
        expect(impossible.kind).toBe('unsupported');
    });

    it('A/B 双方案盲听生成两套差异化安全配方，且切换不触发远端调用', () => {
        const base = generateSimplePresetRecipe('live_concert').recipe;
        const pair = generateAbBlindPair(base, 'media3');
        expect(pair.variantA.id).not.toBe(pair.variantB.id);
        expect(pair.variantB.params.effects.width).toBeGreaterThan(pair.variantA.params.effects.width);
        expect(pair.variantA.params.headroomDb).toBeLessThanOrEqual(0);
        expect(pair.variantB.params.headroomDb).toBeLessThanOrEqual(0);
    });

    it('严格 Schema 校验拒绝未知 DSP 参数并钳位异常增益，且网络失败不破坏当前音效', async () => {
        const rejected = parseAndValidateStructuredAiPayload({
            name: 'bad',
            gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
            effects: { unknownReverb: 0.9 },
        });
        expect(rejected.ok).toBe(false);

        const extremeRejected = parseAndValidateStructuredAiPayload({
            name: 'extreme',
            gains: [25, 0, 0, 0, 0, 0, 0, 0, 0, -25],
            effects: { highpass: 20, lowpass: 20000, drive: 0.1, crush: 0, wow: 0, noise: 0, width: 1.2, space: 0.2, punch: 0.2 },
        });
        expect(extremeRejected.ok).toBe(false);

        const clamped = parseAndValidateStructuredAiPayload({
            name: 'clamped',
            explanation: '测试钳位',
            gains: [12, 0, 0, 0, 0, 0, 0, 0, 0, -12],
            effects: { highpass: 20, lowpass: 20000, drive: 0.1, crush: 0, wow: 0, noise: 0, width: 1.2, space: 0.2, punch: 0.2 },
        });
        expect(clamped.ok).toBe(true);
        if (clamped.ok) {
            expect(clamped.recipe.params.gains[0]).toBe(9);
            expect(clamped.recipe.params.gains[9]).toBe(-9);
        }

        const timeoutFetch = vi.fn().mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        const remoteErr = await requestAiTunerGeneration({
            prompt: '一段极其抽象的太空冥想电子质感',
            currentRecipe: null,
            targetChannel: 'media3',
            remoteEnabled: true,
            fetchImpl: timeoutFetch as unknown as typeof fetch,
        });
        expect(remoteErr.ok).toBe(false);
        if (!remoteErr.ok) expect(remoteErr.code).toBe('timeout');

        const unauthFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({
            ok: false,
            code: 'entitlement_required',
            message: '测试尚未开放',
        }), { status: 403 }));
        const unauthRes = await requestAiTunerGeneration({
            prompt: '一段极其抽象的太空冥想电子质感',
            currentRecipe: null,
            targetChannel: 'media3',
            remoteEnabled: true,
            fetchImpl: unauthFetch as unknown as typeof fetch,
        });
        expect(unauthRes.ok).toBe(false);
        if (!unauthRes.ok) expect(unauthRes.code).toBe('unauthorized');
    });

    it('Store 与 Native Bridge 支持撤销、恢复、A/B 选优与本地保存', async () => {
        registerNativeTools({
            lyrics: null,
            seek: () => {},
            like: () => {},
            switchQuality: () => {},
        });

        expect(runNativeToolsAction('effectsAiMode', 0)).toBe(true);
        expect(runNativeToolsAction('effectsAiSimplePreset', 0)).toBe(true);
        expect(useAudioSettingsStore.getState().aiTunerSession.history.length).toBeGreaterThan(0);

        expect(runNativeToolsAction('effectsAiFeedback', 0, 'need_more_punch')).toBe(true);
        expect(useAudioSettingsStore.getState().aiTunerSession.historyIndex).toBeGreaterThan(0);

        expect(runNativeToolsAction('effectsAiUndo', 0)).toBe(true);
        expect(runNativeToolsAction('effectsAiRedo', 0)).toBe(true);

        expect(runNativeToolsAction('effectsAiAbStart', 0)).toBe(true);
        expect(useAudioSettingsStore.getState().aiTunerSession.abSession?.active).toBe(true);
        expect(runNativeToolsAction('effectsAiAbSwitch', 1)).toBe(true);
        expect(useAudioSettingsStore.getState().aiTunerSession.abSession?.activeSlot).toBe('B');
        expect(runNativeToolsAction('effectsAiAbPick', 1)).toBe(true);
        expect(useAudioSettingsStore.getState().aiTunerSession.abSession?.active).toBe(false);
        expect(useAudioSettingsStore.getState().aiTunerSession.abSession?.winner).toBe('B');

        expect(runNativeToolsAction('effectsAiSave', 0, '我的夜间专属调音')).toBe(true);
        const saved = useAudioSettingsStore.getState().soundRecipeCollection.recipes.find(
            r => r.name === '我的夜间专属调音',
        );
        expect(saved?.source).toBe('ai');
    });

    it('自由调音支持基于当前已生成配方连续追加微调，且「当前音效」只返回可理解中文名', async () => {
        await useAudioSettingsStore.getState().handleSubmitAiFreePrompt('像在小型 Livehouse 听歌');
        const firstHist = useAudioSettingsStore.getState().aiTunerSession.history;
        const baseRecipe = firstHist[firstHist.length - 1]?.recipe;
        expect(baseRecipe).toBeDefined();
        expect(baseRecipe!.params.effects.width).toBeGreaterThan(1.2);

        // 追加“再温柔一点”：必须基于 Livehouse 当前配方追加，不推翻声场宽度
        await useAudioSettingsStore.getState().handleContinueAiPrompt('温柔一点');
        const nextHist = useAudioSettingsStore.getState().aiTunerSession.history;
        expect(nextHist.length).toBe(firstHist.length + 1);
        const refinedRecipe = nextHist[nextHist.length - 1]?.recipe;
        expect(refinedRecipe!.params.effects.width).toBeGreaterThan(1.2);
        expect(refinedRecipe!.params.effects.lowpass).toBeLessThanOrEqual(13800);

        // 当前音效展示名称不允许暴露 CUSTOM1 / official-galaxy 等内部标识
        expect(resolveDisplaySoundEffectName(
            { enabled: true, preset: 'custom1', bypass: false },
            { id: 'official-galaxy', name: '银河漫游' },
        )).toBe('银河漫游');
        expect(resolveDisplaySoundEffectName(
            { enabled: true, preset: 'custom1', bypass: false },
            null,
        )).toBe('自定义方案 1');
        expect(resolveDisplaySoundEffectName(
            { enabled: false, preset: 'custom1', bypass: false },
            null,
        )).toBe('已关闭（原声）');
    });
});
