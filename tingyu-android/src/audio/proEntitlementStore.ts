import { registerPlugin } from '@capacitor/core';

// src/audio/proEntitlementStore.ts
// 听屿音效 Pro 第四阶段客户端权益与卡密状态管理：
// - 免费用户保留全部原有 EQ、免费预设、自定义配方、小白模式基础本地调音、基础 A/B 与官方声境有限试听。
// - Pro 用户解锁完整官方声境（含自然/鲜明模式）、云端 AI 调音（需服务端授权与额度）及第五阶段声境创意工坊预留权益。
// - 已通过 AI 生成并保存的本地配方永久可用，不因 Pro 过期或 AI 额度耗尽而删除或锁定。

export type ProTier = 'free' | 'pro';
export type ProEntitlementSource = 'free' | 'promo_trial' | 'paid_pro' | 'internal_test';
export type ProEntitlementScope = 'free' | 'sound_pro' | 'hifi_pro' | 'full_pro';
export type HifiEntitlementSource = 'free' | 'hifi_card' | 'full_pro' | 'internal_test';

export type ProEntitlementSnapshot = {
    accountId: string;
    tier: ProTier;
    isPro: boolean;
    isLifetime: boolean;
    proExpiresAt: number;
    aiCallsRemaining: number;
    paidAiCallsRemaining?: number;
    promoAiCallsRemaining?: number;
    promoCampaignId?: string;
    promoExpiresAt?: number;
    entitlementSource?: ProEntitlementSource;
    aiTokensRemaining: number;
    maxDevices: number;
    isInternalTester: boolean;
    workshopAccess: boolean;
    rearQualityEntitled?: boolean;
    hifiProActive?: boolean;
    hifiIsLifetime?: boolean;
    hifiExpiresAt?: number;
    hifiSource?: HifiEntitlementSource;
    entitlementScope?: ProEntitlementScope;
    hasBoundDevice: boolean;
    lastVerifiedAt: number;
};

export type ProPromoCampaignSnapshot = {
    visible: boolean;
    active: boolean;
    claimed: boolean;
    isPreview: boolean;
    soldOut: boolean;
    aiEnabled: boolean;
    claimPaused: boolean;
    campaignId: string;
    name: string;
    subtitle: string;
    description: string;
    maxClaims: number;
    claimedCount: number;
    remainingClaims: number;
    trialDays: number;
    aiCallsPerClaim: number;
    startsAt: number;
    endsAt: number;
    claimStatus: string;
    busy: boolean;
    notice: string;
    error: string;
};

export type ProPromoCampaignPayload = {
    id: string;
    name: string;
    subtitle?: string;
    description?: string;
    status?: string;
    aiEnabled?: boolean;
    claimPaused?: boolean;
    maxClaims: number;
    claimedCount: number;
    remainingClaims: number;
    trialDays: number;
    aiCallsPerClaim: number;
    startsAt?: number;
    endsAt?: number;
    claimed?: boolean;
    claimStatus?: string;
    isPreview?: boolean;
    previewOnly?: boolean;
    soldOut?: boolean;
};

export type ProBridgePlugin = {
    getStatus: () => Promise<ProEntitlementSnapshot>;
    redeemCard: (opts: { code: string }) => Promise<{
        ok: boolean;
        code?: string;
        message?: string;
        entitlement?: ProEntitlementSnapshot;
        recoveryCode?: string;
        cardType?: string;
    }>;
    recoverAccount: (opts: { recoveryCode: string }) => Promise<{
        ok: boolean;
        code?: string;
        message?: string;
        entitlement?: ProEntitlementSnapshot;
    }>;
    refreshStatus: () => Promise<{
        ok: boolean;
        code?: string;
        message?: string;
        entitlement?: ProEntitlementSnapshot;
    }>;
    unbindDevice: () => Promise<{ ok: boolean; code?: string; message?: string }>;
    resetRecoveryCode: () => Promise<{ ok: boolean; code?: string; message?: string; recoveryCode?: string }>;
    callCloudAi: (opts: { payloadJson: string }) => Promise<Record<string, unknown>>;
    getCachedSharedAiStatus?: () => Promise<{
        ok: boolean;
        actorKey?: string;
        status?: 'unconfirmed' | 'ready' | 'stale_sync_error' | 'unavailable';
        hasConfirmedQuota?: boolean;
        availableQuota?: number;
        remainingQuota?: number;
        accountTotalQuota?: number;
        remoteEnabled?: boolean;
        entitled?: boolean;
        verifiedAt?: number;
        syncError?: string;
    }>;
    getSharedAiStatus: () => Promise<{
        ok: boolean;
        code?: string;
        message?: string;
        status?: 'unconfirmed' | 'ready' | 'stale_sync_error' | 'unavailable';
        hasConfirmedQuota?: boolean;
        hasCachedQuota?: boolean;
        availableQuota?: number;
        cachedAvailableQuota?: number;
        accountTotalQuota?: number;
        remoteEnabled?: boolean;
        entitled?: boolean;
        remainingQuota?: number;
        syncError?: string;
    }>;
    addListener: {
        (name: 'sharedAiQuotaChanged', listener: (event: {
            remainingQuota?: number;
            availableQuota?: number;
            accountTotalQuota?: number;
            hasConfirmedQuota?: boolean;
            status?: string;
            entitled?: boolean;
            remoteEnabled?: boolean;
            syncError?: string;
        }) => void): Promise<{ remove: () => Promise<void> }>;
        (name: 'entitlementChanged', listener: (event: ProEntitlementSnapshot) => void): Promise<{ remove: () => Promise<void> }>;
    };
    getPromoStatus: () => Promise<{
        ok: boolean;
        active?: boolean;
        visible?: boolean;
        claimed?: boolean;
        isPreview?: boolean;
        preview?: boolean;
        soldOut?: boolean;
        code?: string;
        message?: string;
        campaign?: ProPromoCampaignPayload | null;
        entitlement?: ProEntitlementSnapshot;
    }>;
    claimPromoCampaign: (opts: { campaignId?: string }) => Promise<{
        ok: boolean;
        preservedExistingPro?: boolean;
        code?: string;
        message?: string;
        entitlement?: ProEntitlementSnapshot;
        campaign?: ProPromoCampaignPayload | null;
        recoveryCode?: string;
    }>;
};

export const TingyuProPlugin = registerPlugin<ProBridgePlugin>('TingyuPro');

export const PRO_ENTITLEMENT_STORAGE_KEY = 'tingyu_pro_entitlement_cache_v1';

export const createFreeEntitlementSnapshot = (): ProEntitlementSnapshot => ({
    accountId: '',
    tier: 'free',
    isPro: false,
    isLifetime: false,
    proExpiresAt: 0,
    aiCallsRemaining: 0,
    paidAiCallsRemaining: 0,
    promoAiCallsRemaining: 0,
    promoCampaignId: '',
    promoExpiresAt: 0,
    entitlementSource: 'free',
    aiTokensRemaining: 0,
    maxDevices: 2,
    isInternalTester: false,
    workshopAccess: false,
    hifiProActive: false,
    hifiIsLifetime: false,
    hifiExpiresAt: 0,
    hifiSource: 'free',
    entitlementScope: 'free',
    hasBoundDevice: false,
    lastVerifiedAt: 0,
});

export const createDefaultPromoCampaignSnapshot = (): ProPromoCampaignSnapshot => ({
    visible: false,
    active: false,
    claimed: false,
    isPreview: false,
    soldOut: false,
    aiEnabled: false,
    claimPaused: false,
    campaignId: '',
    name: '',
    subtitle: '',
    description: '',
    maxClaims: 0,
    claimedCount: 0,
    remainingClaims: 0,
    trialDays: 7,
    aiCallsPerClaim: 2,
    startsAt: 0,
    endsAt: 0,
    claimStatus: '',
    busy: false,
    notice: '',
    error: '',
});

export const normalizeProEntitlementSnapshot = (
    raw: Partial<ProEntitlementSnapshot> | null | undefined,
): ProEntitlementSnapshot => {
    if (!raw || typeof raw !== 'object') return createFreeEntitlementSnapshot();
    const isPro = raw.isPro === true && raw.tier === 'pro';
    const isTester = raw.isInternalTester === true;
    const rawSource = raw.entitlementSource;
    const source: ProEntitlementSource = rawSource === 'internal_test' || rawSource === 'paid_pro' || rawSource === 'promo_trial' || rawSource === 'free'
        ? rawSource
        : isTester
            ? 'internal_test'
            : isPro
                ? 'paid_pro'
                : 'free';
    const promoCalls = Math.max(0, Number(raw.promoAiCallsRemaining || 0));
    const totalCalls = Math.max(0, Number(raw.aiCallsRemaining || 0));
    const paidCalls = raw.paidAiCallsRemaining !== undefined
        ? Math.max(0, Number(raw.paidAiCallsRemaining || 0))
        : Math.max(0, totalCalls - promoCalls);
    const hifiActive = raw.hifiProActive === true || isTester;
    const hifiExpires = Math.max(0, Number(raw.hifiExpiresAt || 0));
    const hifiLifetime = raw.hifiIsLifetime === true || (hifiActive && hifiExpires === 0);
    const rawHifiSource = raw.hifiSource;
    const hifiSource: HifiEntitlementSource =
        rawHifiSource === 'internal_test' || rawHifiSource === 'full_pro' || rawHifiSource === 'hifi_card' || rawHifiSource === 'free'
            ? rawHifiSource
            : isTester
                ? 'internal_test'
                : hifiActive
                    ? 'hifi_card'
                    : 'free';
    const scope: ProEntitlementScope =
        isPro && hifiActive
            ? 'full_pro'
            : hifiActive
                ? 'hifi_pro'
                : isPro
                    ? 'sound_pro'
                    : 'free';
    return {
        ...createFreeEntitlementSnapshot(),
        accountId: typeof raw.accountId === 'string' ? raw.accountId : '',
        tier: raw.tier === 'pro' ? 'pro' : 'free',
        isPro: raw.isPro === true,
        isLifetime: raw.isLifetime === true,
        proExpiresAt: Number(raw.proExpiresAt || 0),
        aiCallsRemaining: totalCalls,
        paidAiCallsRemaining: paidCalls,
        promoAiCallsRemaining: promoCalls,
        promoCampaignId: typeof raw.promoCampaignId === 'string' ? raw.promoCampaignId : '',
        promoExpiresAt: Number(raw.promoExpiresAt || 0),
        entitlementSource: source,
        aiTokensRemaining: Math.max(0, Number(raw.aiTokensRemaining || 0)),
        maxDevices: Math.max(1, Number(raw.maxDevices || 2)),
        isInternalTester: isTester,
        workshopAccess: raw.workshopAccess === true,
        hifiProActive: hifiActive,
        hifiIsLifetime: hifiLifetime,
        hifiExpiresAt: hifiExpires,
        hifiSource,
        entitlementScope: scope,
        hasBoundDevice: raw.hasBoundDevice === true,
        lastVerifiedAt: Number(raw.lastVerifiedAt || 0),
    };
};

export const isHifiProActive = (
    ent: ProEntitlementSnapshot,
    nowMs = Date.now(),
): boolean => (
    ent.isInternalTester === true
    || (ent.hifiProActive === true && (ent.hifiIsLifetime === true || Number(ent.hifiExpiresAt || 0) === 0 || Number(ent.hifiExpiresAt || 0) > nowMs))
);

export const isProActive = (
    ent: ProEntitlementSnapshot,
    nowMs = Date.now(),
): boolean => (
    ent.isPro
    && ent.tier === 'pro'
    && (ent.isLifetime || ent.proExpiresAt === 0 || ent.proExpiresAt > nowMs || Number(ent.promoExpiresAt || 0) > nowMs)
);

/** 免费用户可使用官方声境基础自然模式试听；鲜明模式完整调节与云端 AI 为 Pro（含有效限免体验）权益 */
export const canUseVividOfficialMode = (ent: ProEntitlementSnapshot, nowMs = Date.now()): boolean => (
    isProActive(ent, nowMs)
);

export const canUseCloudAiTuning = (ent: ProEntitlementSnapshot, nowMs = Date.now()): boolean => (
    (isProActive(ent, nowMs) || ent.isInternalTester) && ent.aiCallsRemaining > 0
);

export const resolveCloudAiUnavailableReason = (ent: ProEntitlementSnapshot, nowMs = Date.now()): string => {
    if (!isProActive(ent, nowMs) && !ent.isInternalTester) {
        return '请先兑换 Pro 卡密、领取限免活动或加入内部测试白名单，且确保剩余 AI 额度大于 0。';
    }
    if (ent.aiCallsRemaining <= 0) {
        return '当前账户剩余云端 AI 调音额度为 0 次，可使用本地智能调音或联系管理员补充额度。';
    }
    return '';
};

export const readCachedProEntitlement = (
    storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined' ? window.localStorage : null,
): ProEntitlementSnapshot => {
    if (!storage) return createFreeEntitlementSnapshot();
    try {
        const raw = storage.getItem(PRO_ENTITLEMENT_STORAGE_KEY);
        if (!raw) return createFreeEntitlementSnapshot();
        return normalizeProEntitlementSnapshot(JSON.parse(raw) as Partial<ProEntitlementSnapshot>);
    } catch {
        return createFreeEntitlementSnapshot();
    }
};

export const writeCachedProEntitlement = (
    ent: ProEntitlementSnapshot,
    storage: Pick<Storage, 'setItem'> | null = typeof window !== 'undefined' ? window.localStorage : null,
): void => {
    if (!storage) return;
    try {
        storage.setItem(PRO_ENTITLEMENT_STORAGE_KEY, JSON.stringify(ent));
    } catch {
        // ignore
    }
};
