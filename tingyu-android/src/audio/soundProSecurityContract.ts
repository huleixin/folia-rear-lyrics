import type { SoundRecipe } from './soundRecipe';
import { validateAndSanitizeSoundRecipe } from './safeTuningEngine';

// src/audio/soundProSecurityContract.ts
// 听屿音效 Pro 预留 AI 与卡密安全架构契约（第一阶段仅定义边界与不变量，不接入真实豆包/支付/卡密业务）。

/**
 * 1. 密钥隔离红线：
 *    - 豆包 API Key 只能存放于 Cloudflare Worker / 服务端 Secret（如 DOUBAO_API_KEY）。
 *    - 客户端 APK、WebView、localStorage 及前端请求头绝对禁止包含或请求下发模型私钥。
 *    - 客户端只能向受鉴权的服务端端点提交文本调音意图，接收受约束的标准 SoundRecipe JSON。
 */
export type AiTuningServerRequest = {
    /** 用户自然语言描述或目标听感（有界长度） */
    prompt: string;
    /** 当前听歌环境元数据（非敏感，如输出通道能力） */
    targetChannel: 'media3' | 'web_audio';
    /** 服务端验权凭证（设备绑定授权票据或卡密会话，绝非本地 isPro 布尔值） */
    entitlementProof: string;
    /** 幂等请求 ID，用于服务端并发扣减与重试防重 */
    idempotencyKey: string;
};

export type AiTuningServerResponse =
    | {
        ok: true;
        recipe: SoundRecipe;
        remainingQuota: number;
    }
    | {
        ok: false;
        code:
            | 'unauthorized'
            | 'entitlement_required'
            | 'user_quota_exceeded'
            | 'global_budget_exhausted'
            | 'rate_limited'
            | 'unsafe_recipe_rejected'
            | 'upstream_failed';
        message: string;
    };

/**
 * 2. 服务端配额与成本风控策略契约（第二阶段服务端实现基线）：
 *    - 每次调用前服务端必须原子校验证书/卡密授权状态 + 用户日/月额度 + 单次请求成本上限 + 全局熔断阈值。
 *    - 必须采用数据库事务 / 条件更新（CAS）完成并发安全扣减；上游失败时必须回滚已扣额度。
 *    - 本地 `isPro` / `tier` 仅作客户端展示，绝不可作为服务端 AI 调用或卡密权益授权依据。
 *    - 配方生成并保存到本地后，后续所有加载、切换与播放均在本地 DSP 执行，零 Token 消耗。
 */
export type ServerQuotaAndBudgetContract = {
    perUserDailyLimit: number;
    perUserMonthlyLimit: number;
    perRequestMaxTokens: number;
    globalDailyCostCapUsd: number;
    requireServerSideEntitlementCheck: true;
    requireAtomicDeductionWithRollback: true;
    rejectClientIsProTrust: true;
    zeroTokenAfterLocalSave: true;
};

export const SOUND_PRO_SECURITY_BASELINE: ServerQuotaAndBudgetContract = {
    perUserDailyLimit: 20,
    perUserMonthlyLimit: 200,
    perRequestMaxTokens: 1200,
    globalDailyCostCapUsd: 10,
    requireServerSideEntitlementCheck: true,
    requireAtomicDeductionWithRollback: true,
    rejectClientIsProTrust: true,
    zeroTokenAfterLocalSave: true,
};

/**
 * 3. 客户端侧入口校验：即便未来从服务端 AI 接口拿到响应，进入本地播放前仍须经过
 *    SafeTuningEngine 的 `untrusted` 校验与范围钳位，绝不允许 AI 直接操作底层 PCM。
 */
export const acceptUntrustedAiRecipeResponse = (rawRecipe: unknown) => (
    validateAndSanitizeSoundRecipe(rawRecipe, { trust: 'untrusted' })
);

const FORBIDDEN_SECRET_PATTERNS = [
    /DOUBAO_API_KEY/i,
    /ARK_API_KEY/i,
    /Bearer\s+[a-zA-Z0-9._-]{20,}/,
];

export const assertClientPayloadContainsNoModelSecret = (serializedPayload: string): boolean => (
    !FORBIDDEN_SECRET_PATTERNS.some(pattern => pattern.test(serializedPayload))
);
