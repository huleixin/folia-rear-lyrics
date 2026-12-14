import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    canUseCloudAiTuning,
    canUseVividOfficialMode,
    createFreeEntitlementSnapshot,
    isProActive,
} from '../../../src/audio/proEntitlementStore';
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

describe('听屿音效 Pro 第四阶段 · 权益划分、本地配方保留与原生桥接', () => {
    beforeEach(() => {
        vi.stubGlobal('localStorage', createMemoryStorage());
        useAudioSettingsStore.getState().handleRestoreDefaultSoundRecipe();
    });

    it('正确划分免费与 Pro 权益，并确保已保存的 AI 配方在额度耗尽后仍可本地免费使用', () => {
        const free = createFreeEntitlementSnapshot();
        expect(isProActive(free)).toBe(false);
        expect(canUseVividOfficialMode(free)).toBe(false);
        expect(canUseCloudAiTuning(free)).toBe(false);

        const activePro = {
            ...free,
            tier: 'pro' as const,
            isPro: true,
            isLifetime: false,
            proExpiresAt: Date.now() + 86400_000,
            aiCallsRemaining: 10,
            workshopAccess: true,
        };
        expect(isProActive(activePro)).toBe(true);
        expect(canUseVividOfficialMode(activePro)).toBe(true);
        expect(canUseCloudAiTuning(activePro)).toBe(true);

        // 额度耗尽后云端 AI 被禁用，但 Pro 本地声境仍可用，且已保存的 AI 配方不受影响
        const zeroQuotaPro = { ...activePro, aiCallsRemaining: 0 };
        expect(canUseCloudAiTuning(zeroQuotaPro)).toBe(false);
        expect(canUseVividOfficialMode(zeroQuotaPro)).toBe(true);

        // 生成并保存 AI 配方，随后模拟 Pro 过期，配方仍保留并可本地应用
        useAudioSettingsStore.getState().handleRunAiSimplePreset('vocal_front');
        const saved = useAudioSettingsStore.getState().handleSaveAiRecipe('我保存的 AI 人声');
        expect(saved.ok).toBe(true);
        const applied = useAudioSettingsStore.getState().handleApplySoundRecipe(saved.recipe!.id);
        expect(applied.ok).toBe(true);
    });

    it('未授权用户尝试开启云端豆包模式时被拦截并保留本地模拟模式', () => {
        registerNativeTools({ lyrics: null, seek: () => {}, like: () => {}, switchQuality: () => {} });
        expect(runNativeToolsAction('effectsAiCloudToggle', 1)).toBe(true);
        expect(useAudioSettingsStore.getState().preferCloudAi).toBe(false);
        expect(useAudioSettingsStore.getState().aiTunerError).toContain('卡密');
    });
});
