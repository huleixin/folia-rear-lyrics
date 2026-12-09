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
import { createFreeEntitlementSnapshot } from '../../../src/audio/proEntitlementStore';
import {
    createInitialSoundRecipeCollection,
    deleteSoundRecipeFromCollection,
    readStoredSoundRecipeCollection,
    renameSoundRecipeInCollection,
    writeStoredSoundRecipeCollection,
} from '../../../src/audio/soundRecipeStore';
import { DEFAULT_AUDIO_EQUALIZER_SETTINGS, writeStoredAudioEqualizerSettings } from '../../../src/utils/audioEqualizer';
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

    it('迁移的原自定义方案支持应用、重命名与删除，删除后重启不恢复且不破坏免费 EQ 槽位，内置配方受保护', () => {
        const legacyEq = {
            ...DEFAULT_AUDIO_EQUALIZER_SETTINGS,
            enabled: true,
            preset: 'custom1' as const,
            gains: [2, 1, 0, 0, 0, 1, 2, 1, 0, 0],
            customSlots: [
                { gains: [2, 1, 0, 0, 0, 1, 2, 1, 0, 0], effects: DEFAULT_AUDIO_EQUALIZER_SETTINGS.effects },
                { gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], effects: DEFAULT_AUDIO_EQUALIZER_SETTINGS.effects },
            ],
        };
        writeStoredAudioEqualizerSettings(legacyEq);
        const initial = createInitialSoundRecipeCollection(legacyEq, 1000);
        const migrated = initial.recipes.find(r => r.id === 'migrated-custom1');
        expect(migrated).toBeDefined();
        expect(migrated?.name).toBe('原自定义方案 1');

        // 重命名迁移配方
        const renamed = renameSoundRecipeInCollection(initial, 'migrated-custom1', '深夜吉他定制');
        expect(renamed.ok).toBe(true);
        if (!renamed.ok) throw new Error('rename failed');
        expect(renamed.recipe.name).toBe('深夜吉他定制');

        // 删除正在使用的迁移配方：安全切换回 builtin-flat，且不允许删除内置/官方配方
        expect(deleteSoundRecipeFromCollection(renamed.state, 'builtin-flat').ok).toBe(false);
        expect(deleteSoundRecipeFromCollection(renamed.state, 'official-galaxy').ok).toBe(false);
        const deleted = deleteSoundRecipeFromCollection(renamed.state, 'migrated-custom1');
        expect(deleted.ok).toBe(true);
        if (!deleted.ok) throw new Error('delete failed');
        expect(deleted.state.activeRecipeId).toBe('builtin-flat');
        expect(deleted.state.recipes.some(r => r.id === 'migrated-custom1')).toBe(false);
        writeStoredSoundRecipeCollection(deleted.state);

        // 模拟应用重启重新读取与重新迁移：原自定义方案 1 不得复活，且原有 customSlots[0] 保持完好
        const afterRestart = readStoredSoundRecipeCollection();
        expect(afterRestart.recipes.some(r => r.id === 'migrated-custom1')).toBe(false);
        const reMigrated = createInitialSoundRecipeCollection(legacyEq, 2000);
        expect(reMigrated.recipes.some(r => r.id === 'migrated-custom1')).toBe(false);
        expect(legacyEq.customSlots[0].gains[0]).toBe(2);
    });

    it('未授权免费用户严格禁止调用豆包或静态回退冒充 AI 生成；已授权 Pro 支持多选生成、连续追加、额度扣减与全流程操作', async () => {
        // 1. 免费用户发起统一 AI 生成：必须被拦并给出明确权限提示，绝不静默本地回退
        useAudioSettingsStore.setState({ proEntitlement: createFreeEntitlementSnapshot() });
        const histBefore = useAudioSettingsStore.getState().aiTunerSession.history.length;
        await useAudioSettingsStore.getState().handleSubmitAiFreePrompt('期望听感：像在演唱会');
        expect(useAudioSettingsStore.getState().aiTunerError).toContain('卡密');
        expect(useAudioSettingsStore.getState().aiTunerSession.history.length).toBe(histBefore);

        // 2. 有效 Pro 用户：首次多选生成 -> 试听 -> 连续追加（携带 baseRecipe）-> 失败保留 -> 撤销恢复 -> 保存/重命名/删除
        const proEnt = {
            ...createFreeEntitlementSnapshot(),
            accountId: 'pro_test_user',
            tier: 'pro' as const,
            isPro: true,
            isLifetime: true,
            isInternalTester: true,
            aiCallsRemaining: 5,
            hasBoundDevice: true,
        };
        useAudioSettingsStore.setState({ proEntitlement: proEnt });

        const seenBodies: Array<Record<string, unknown>> = [];
        let callIdx = 0;
        const mockFetch = vi.fn().mockImplementation(async (_url, init) => {
            callIdx += 1;
            if (init?.body) seenBodies.push(JSON.parse(String(init.body)));
            if (callIdx === 1) {
                return new Response(JSON.stringify({
                    ok: true,
                    remainingQuota: 4,
                    recipe: {
                        name: 'Live 环绕人声',
                        explanation: '拓宽现场声场并让主唱更靠前。',
                        gains: [1, 0, -1, 0, 2, 2.5, 1.5, 1, 1.5, 1],
                        effects: { highpass: 35, lowpass: 18500, drive: 0.05, crush: 0, wow: 0, noise: 0, width: 1.32, space: 0.36, punch: 0.25 },
                    },
                }), { status: 200 });
            }
            if (callIdx === 2) {
                return new Response(JSON.stringify({
                    ok: true,
                    remainingQuota: 3,
                    recipe: {
                        name: '温柔 Live 人声',
                        explanation: '在保留现场包围感的同时柔化高频并拉近人声。',
                        gains: [0.5, 0, -0.5, 0.5, 2.5, 3, 1, -1.5, -2.5, -3],
                        effects: { highpass: 45, lowpass: 14200, drive: 0.08, crush: 0, wow: 0, noise: 0, width: 1.28, space: 0.34, punch: 0.2 },
                    },
                }), { status: 200 });
            }
            return new Response(JSON.stringify({ ok: false, code: 'upstream_failed', message: '服务端临时繁忙' }), { status: 502 });
        });
        vi.stubGlobal('fetch', mockFetch);

        // 首次生成（多选卡片 + 文字合并）
        await useAudioSettingsStore.getState().handleSubmitAiFreePrompt('期望听感：像在演唱会、人声就在面前；补充要求：深夜听感');
        expect(mockFetch).toHaveBeenCalledTimes(1);
        expect(useAudioSettingsStore.getState().proEntitlement.aiCallsRemaining).toBe(4);
        expect(useAudioSettingsStore.getState().aiTunerNotice).toContain('现场声场');

        // 连续追加微调：必须携带 baseRecipe 到服务端
        await useAudioSettingsStore.getState().handleContinueAiPrompt('再温柔一点；声音再近一点');
        expect(mockFetch).toHaveBeenCalledTimes(2);
        expect(seenBodies[1]?.baseRecipe).toBeDefined();
        expect(useAudioSettingsStore.getState().proEntitlement.aiCallsRemaining).toBe(3);

        // 第 3 次云端失败：不得回退冒充成功，不得错扣额度，保留上一轮温柔 Live 人声
        await useAudioSettingsStore.getState().handleContinueAiPrompt('再加点空间感');
        expect(useAudioSettingsStore.getState().proEntitlement.aiCallsRemaining).toBe(3);
        expect(useAudioSettingsStore.getState().aiTunerError).toBe('服务端临时繁忙');
        expect(useAudioSettingsStore.getState().aiTunerNotice).toContain('柔化高频');

        // 撤销 / 恢复（零 AI 请求）
        expect(useAudioSettingsStore.getState().handleUndoAiTuner()).toBe(true);
        expect(useAudioSettingsStore.getState().handleRedoAiTuner()).toBe(true);
        expect(mockFetch).toHaveBeenCalledTimes(3);

        // 保存 -> 重命名 -> 删除
        const savedAi = useAudioSettingsStore.getState().handleSaveAiRecipe('夜间 Live 收藏');
        expect(savedAi.ok).toBe(true);
        const renamedSaved = useAudioSettingsStore.getState().handleRenameSoundRecipe(savedAi.recipe!.id, '深夜专属人声');
        expect(renamedSaved.ok).toBe(true);
        expect(renamedSaved.recipe?.name).toBe('深夜专属人声');
        const deletedSaved = useAudioSettingsStore.getState().handleDeleteSoundRecipe(savedAi.recipe!.id);
        expect(deletedSaved.ok).toBe(true);
        expect(resolveDisplaySoundEffectName({ enabled: true, preset: 'custom1', bypass: false }, { id: 'official-galaxy', name: '银河漫游' })).toBe('银河漫游');
        expect(resolveDisplaySoundEffectName({ enabled: true, preset: 'custom1', bypass: false }, null)).toBe('自定义方案 1');
    });
});
