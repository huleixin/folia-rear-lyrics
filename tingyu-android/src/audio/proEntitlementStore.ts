import { registerPlugin } from '@capacitor/core';

// src/audio/proEntitlementStore.ts
// 听屿音效 Pro 第四阶段客户端权益与卡密状态管理：
// - 免费用户保留全部原有 EQ、免费预设、自定义配方、小白模式基础本地调音、基础 A/B 与官方声境有限试听。
// - Pro 用户解锁完整官方声境（含自然/鲜明模式）、云端 AI 调音（需服务端授权与额度）及第五阶段声境创意工坊预留权益。
// - 已通过 AI 生成并保存的本地配方永久可用，不因 Pro 过期或 AI 额度耗尽而删除或锁定。

export type ProTier = 'free' | 'pro';

export type ProEntitlementSnapshot = {
    accountId: string;
    tier: ProTier;
    isPro: boolean;
    isLifetime: boolean;
    proExpiresAt: number;
    aiCallsRemaining: number;
    aiTokensRemaining: number;
    maxDevices: number;
    isInternalTester: boolean;
    workshopAccess: boolean;
    hasBoundDevice: boolean;
    lastVerifiedAt: number;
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
    aiTokensRemaining: 0,
    maxDevices: 2,
    isInternalTester: false,
    workshopAccess: false,
    hasBoundDevice: false,
    lastVerifiedAt: 0,
});

export const isProActive = (
    ent: ProEntitlementSnapshot,
    nowMs = Date.now(),
): boolean => (
    ent.isPro
    && ent.tier === 'pro'
    && (ent.isLifetime || ent.proExpiresAt === 0 || ent.proExpiresAt > nowMs)
);

/** 免费用户可使用官方声境基础自然模式试听；鲜明模式完整调节与云端 AI 为 Pro 权益 */
export const canUseVividOfficialMode = (ent: ProEntitlementSnapshot, nowMs = Date.now()): boolean => (
    isProActive(ent, nowMs)
);

export const canUseCloudAiTuning = (ent: ProEntitlementSnapshot, nowMs = Date.now()): boolean => (
    (isProActive(ent, nowMs) || ent.isInternalTester) && ent.aiCallsRemaining > 0
);

export const resolveCloudAiUnavailableReason = (ent: ProEntitlementSnapshot, nowMs = Date.now()): string => {
    if (!isProActive(ent, nowMs) && !ent.isInternalTester) {
        return '请先兑换 Pro 卡密或加入内部测试白名单，且确保剩余 AI 额度大于 0。';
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
        const p = JSON.parse(raw) as Partial<ProEntitlementSnapshot>;
        return {
            ...createFreeEntitlementSnapshot(),
            accountId: typeof p.accountId === 'string' ? p.accountId : '',
            tier: p.tier === 'pro' ? 'pro' : 'free',
            isPro: p.isPro === true,
            isLifetime: p.isLifetime === true,
            proExpiresAt: Number(p.proExpiresAt || 0),
            aiCallsRemaining: Math.max(0, Number(p.aiCallsRemaining || 0)),
            aiTokensRemaining: Math.max(0, Number(p.aiTokensRemaining || 0)),
            maxDevices: Math.max(1, Number(p.maxDevices || 2)),
            isInternalTester: p.isInternalTester === true,
            workshopAccess: p.workshopAccess === true,
            hasBoundDevice: p.hasBoundDevice === true,
            lastVerifiedAt: Number(p.lastVerifiedAt || 0),
        };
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
