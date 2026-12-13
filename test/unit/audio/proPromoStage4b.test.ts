import { beforeEach, describe, expect, it, vi } from 'vitest';

const { proBridge, chromeBridge } = vi.hoisted(() => ({
    proBridge: {
        getStatus: vi.fn(),
        getPromoStatus: vi.fn(),
        claimPromoCampaign: vi.fn(),
        redeemCard: vi.fn(),
        recoverAccount: vi.fn(),
        refreshStatus: vi.fn(),
        unbindDevice: vi.fn(),
        resetRecoveryCode: vi.fn(),
        callCloudAi: vi.fn(),
    },
    chromeBridge: {
        minimalTools: vi.fn().mockResolvedValue(undefined),
        addListener: vi.fn(async () => ({ remove: vi.fn(async () => {}) })),
    },
}));

vi.mock('@capacitor/core', () => ({
    Capacitor: { getPlatform: () => 'android' },
    registerPlugin: () => proBridge,
}));

vi.mock('../../../src/services/nativeChrome', () => ({
    PREHIDE_COMPOSE_CHROME: true,
    canUseComposeChrome: () => true,
    chromeNative: chromeBridge,
}));

import {
    canUseCloudAiTuning,
    canUseVividOfficialMode,
    createDefaultPromoCampaignSnapshot,
    createFreeEntitlementSnapshot,
    isProActive,
    normalizeProEntitlementSnapshot,
} from '../../../src/audio/proEntitlementStore';
import { useAudioSettingsStore } from '../../../src/stores/useAudioSettingsStore';
import { registerNativeTools, runNativeToolsAction, type NativeToolsSnapshot } from '../../../src/services/nativeMinimalTools';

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

describe('听屿音效 Pro · 限免体验活动客户端联调与权益保护', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
        proBridge.getPromoStatus.mockReset();
        proBridge.claimPromoCampaign.mockReset();
        vi.stubGlobal('localStorage', createMemoryStorage());
        useAudioSettingsStore.setState({
            proEntitlement: createFreeEntitlementSnapshot(),
            proPromo: createDefaultPromoCampaignSnapshot(),
            preferCloudAi: false,
            proBusy: false,
            proError: null,
            proNotice: null,
            aiTunerError: null,
        });
        useAudioSettingsStore.getState().handleRestoreDefaultSoundRecipe();
    });

    it('活动未开放时默认隐藏入口且零免费 AI；打开活动后领取立即激活 Pro 与 AI 调音并永久保留已存配方', async () => {
        const now = Date.now();
        const campaignPayload = {
            id: 'promo_initial_7d',
            name: '听屿音效 Pro · 首批限免体验',
            subtitle: '限时免费体验 7 天高级声境与 2 次真实 AI 调音',
            description: '活动结束后已保存配方可永久免费在本地使用。',
            status: 'active',
            aiEnabled: true,
            claimPaused: false,
            maxClaims: 100,
            claimedCount: 3,
            remainingClaims: 97,
            trialDays: 7,
            aiCallsPerClaim: 2,
            startsAt: now - 3600_000,
            endsAt: now + 7 * 86400_000,
        };

        proBridge.getPromoStatus
            .mockResolvedValueOnce({ ok: true, active: false, visible: false, claimed: false, campaign: null })
            .mockResolvedValue({ ok: true, active: true, visible: true, claimed: false, campaign: campaignPayload });
        proBridge.getStatus.mockResolvedValue(createFreeEntitlementSnapshot());
        chromeBridge.minimalTools.mockClear();

        await useAudioSettingsStore.getState().handleRefreshPromoStatus();
        expect(useAudioSettingsStore.getState().proPromo.visible).toBe(false);
        expect(canUseCloudAiTuning(useAudioSettingsStore.getState().proEntitlement)).toBe(false);

        registerNativeTools({ lyrics: null, seek: () => {}, like: () => {}, switchQuality: () => {} });
        expect(runNativeToolsAction('toolsOpen', 2)).toBe(true);
        await vi.waitFor(() => expect(proBridge.getPromoStatus).toHaveBeenCalledTimes(2));

        expect(useAudioSettingsStore.getState().proPromo.visible).toBe(true);
        expect(useAudioSettingsStore.getState().proPromo.remainingClaims).toBe(97);

        const futureExpire = now + 7 * 86400_000;
        proBridge.claimPromoCampaign.mockResolvedValueOnce({
            ok: true,
            preservedExistingPro: false,
            campaign: { ...campaignPayload, claimedCount: 4, remainingClaims: 96, claimed: true },
            entitlement: {
                ...createFreeEntitlementSnapshot(),
                accountId: 'pro_promo_1',
                tier: 'pro',
                isPro: true,
                isLifetime: false,
                proExpiresAt: futureExpire,
                aiCallsRemaining: 2,
                paidAiCallsRemaining: 0,
                promoAiCallsRemaining: 2,
                promoCampaignId: 'promo_initial_7d',
                promoExpiresAt: futureExpire,
                entitlementSource: 'promo_trial',
                workshopAccess: false,
                hasBoundDevice: true,
            },
            message: '已领取 7 天高级声境与 2 次真实 AI 调音，立即生效！',
        });

        expect(runNativeToolsAction('effectsPromoClaim', 0, 'promo_initial_7d')).toBe(true);
        await vi.waitFor(() => expect(useAudioSettingsStore.getState().proPromo.claimed).toBe(true));

        const stateAfterClaim = useAudioSettingsStore.getState();
        expect(isProActive(stateAfterClaim.proEntitlement, now)).toBe(true);
        expect(canUseVividOfficialMode(stateAfterClaim.proEntitlement, now)).toBe(true);
        expect(canUseCloudAiTuning(stateAfterClaim.proEntitlement, now)).toBe(true);
        expect(stateAfterClaim.preferCloudAi).toBe(true);
        expect(stateAfterClaim.proEntitlement.entitlementSource).toBe('promo_trial');
        expect(stateAfterClaim.proEntitlement.workshopAccess).toBe(false);

        await vi.waitFor(() => {
            const latestSnap = chromeBridge.minimalTools.mock.calls.at(-1)?.[0] as NativeToolsSnapshot | undefined;
            expect(latestSnap?.effects.promo.claimed).toBe(true);
            expect(latestSnap?.effects.promo.visible).toBe(true);
            expect(latestSnap?.effects.pro.entitlementSource).toBe('promo_trial');
        });

        // 用户保存的配方在活动体验过期后仍可永久本地使用
        useAudioSettingsStore.getState().handleRunAiSimplePreset('vocal_front');
        const saved = useAudioSettingsStore.getState().handleSaveAiRecipe('限免调出的人声');
        expect(saved.ok).toBe(true);
        const expiredMs = futureExpire + 60_000;
        expect(isProActive(stateAfterClaim.proEntitlement, expiredMs)).toBe(false);
        expect(useAudioSettingsStore.getState().handleApplySoundRecipe(saved.recipe!.id).ok).toBe(true);
    });

    it('已有永久正式 Pro / 内部测试权益领取活动时绝不降级或覆盖原权益', async () => {
        const lifetimeEnt = normalizeProEntitlementSnapshot({
            ...createFreeEntitlementSnapshot(),
            accountId: 'pro_tester_1',
            tier: 'pro',
            isPro: true,
            isLifetime: true,
            proExpiresAt: 0,
            aiCallsRemaining: 100,
            paidAiCallsRemaining: 100,
            entitlementSource: 'internal_test',
            isInternalTester: true,
            workshopAccess: true,
            hasBoundDevice: true,
        });
        useAudioSettingsStore.setState({ proEntitlement: lifetimeEnt, preferCloudAi: true });

        proBridge.claimPromoCampaign.mockResolvedValueOnce({
            ok: true,
            preservedExistingPro: true,
            entitlement: {
                ...lifetimeEnt,
                aiCallsRemaining: 102,
                promoAiCallsRemaining: 2,
                promoCampaignId: 'promo_initial_7d',
                promoExpiresAt: Date.now() + 7 * 86400_000,
            },
            message: '已领取活动赠送 2 次 AI 调音，你原有的 Pro / 内部测试权益保持不变。',
        });

        const res = await useAudioSettingsStore.getState().handleClaimPromoCampaign('promo_initial_7d');
        expect(res.ok).toBe(true);
        expect(res.preservedExistingPro).toBe(true);
        const after = useAudioSettingsStore.getState().proEntitlement;
        expect(after.isLifetime).toBe(true);
        expect(after.isInternalTester).toBe(true);
        expect(after.workshopAccess).toBe(true);
        expect(after.entitlementSource).toBe('internal_test');
        expect(after.paidAiCallsRemaining).toBe(100);
        expect(after.promoAiCallsRemaining).toBe(2);
    });

    it('未发布预览模式下不调用领取接口、不改变永久 Pro 与 AI 额度；名额领完标注 soldOut 且过期活动自动隐藏', async () => {
        const now = Date.now();
        const lifetimeEnt = normalizeProEntitlementSnapshot({
            ...createFreeEntitlementSnapshot(),
            accountId: 'pro_dev_preview_1',
            tier: 'pro',
            isPro: true,
            isLifetime: true,
            proExpiresAt: 0,
            aiCallsRemaining: 9999,
            paidAiCallsRemaining: 9999,
            entitlementSource: 'internal_test',
            isInternalTester: true,
            workshopAccess: true,
            hasBoundDevice: true,
        });
        useAudioSettingsStore.setState({ proEntitlement: lifetimeEnt, preferCloudAi: true });

        proBridge.getPromoStatus.mockResolvedValueOnce({
            ok: true,
            active: true,
            visible: true,
            claimed: false,
            isPreview: true,
            preview: true,
            soldOut: false,
            campaign: {
                id: 'promo_initial_7d',
                name: '听屿音效 Pro · 未发布预览',
                status: 'draft',
                maxClaims: 200,
                claimedCount: 0,
                remainingClaims: 200,
                trialDays: 7,
                aiCallsPerClaim: 2,
                startsAt: 0,
                endsAt: 0,
                isPreview: true,
            },
        });

        await useAudioSettingsStore.getState().handleRefreshPromoStatus();
        const previewState = useAudioSettingsStore.getState().proPromo;
        expect(previewState.visible).toBe(true);
        expect(previewState.isPreview).toBe(true);
        expect(previewState.soldOut).toBe(false);

        const claimAttempt = await useAudioSettingsStore.getState().handleClaimPromoCampaign('promo_initial_7d');
        expect(claimAttempt.ok).toBe(false);
        expect(proBridge.claimPromoCampaign).not.toHaveBeenCalled();
        expect(useAudioSettingsStore.getState().proEntitlement.aiCallsRemaining).toBe(9999);
        expect(useAudioSettingsStore.getState().proEntitlement.isLifetime).toBe(true);

        // 名额领完时保留 visible=true 且明确标识 soldOut=true
        proBridge.getPromoStatus.mockResolvedValueOnce({
            ok: true,
            active: true,
            visible: true,
            claimed: false,
            isPreview: false,
            soldOut: true,
            campaign: {
                id: 'promo_initial_7d',
                name: '听屿音效 Pro · 已领完测试',
                status: 'active',
                maxClaims: 200,
                claimedCount: 200,
                remainingClaims: 0,
                trialDays: 7,
                aiCallsPerClaim: 2,
                endsAt: now + 86400_000,
                soldOut: true,
            },
        });
        await useAudioSettingsStore.getState().handleRefreshPromoStatus();
        expect(useAudioSettingsStore.getState().proPromo.visible).toBe(true);
        expect(useAudioSettingsStore.getState().proPromo.soldOut).toBe(true);

        // 若 endsAt 已过期（即使本地缓存或延迟返回），自动隐藏
        proBridge.getPromoStatus.mockResolvedValueOnce({
            ok: true,
            active: true,
            visible: true,
            claimed: false,
            isPreview: false,
            soldOut: false,
            campaign: {
                id: 'promo_expired',
                name: '已过期限免',
                status: 'active',
                maxClaims: 200,
                claimedCount: 10,
                remainingClaims: 190,
                trialDays: 7,
                aiCallsPerClaim: 2,
                endsAt: now - 10_000,
            },
        });
        await useAudioSettingsStore.getState().handleRefreshPromoStatus();
        expect(useAudioSettingsStore.getState().proPromo.visible).toBe(false);
        expect(useAudioSettingsStore.getState().proPromo.active).toBe(false);
    });
});
