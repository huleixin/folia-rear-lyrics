import {
    evaluateFreePromptLocally,
    parseAndValidateStructuredAiPayload,
    type FreePromptLocalEvaluation,
} from './aiTunerEngine';
import {
    assertClientPayloadContainsNoModelSecret,
    type AiTuningServerRequest,
    type AiTuningServerResponse,
} from './soundProSecurityContract';
import { TingyuProPlugin } from './proEntitlementStore';
import type { SoundPlaybackChannel, SoundRecipe } from './soundRecipe';

// src/audio/aiTunerClient.ts
// AI 调音师服务端通信与第三阶段测试模式客户端：
// 1. 第三阶段默认关闭真实豆包调用（remoteEnabled = false），明确以「测试模式（本地智能模拟）」运行，不伪装成真实豆包输出。
// 2. 不在客户端存放任何豆包 API Key 或共享测试密钥，不传递本地 isPro 信任标记。
// 3. 当未来/内测服务端开启时，通过超时控制、AbortSignal 取消、幂等键与 SafeTuningEngine 严格校验。

export const AI_TUNER_DEFAULT_ENDPOINT = '/api/ai/tuner';
export const AI_TUNER_REQUEST_TIMEOUT_MS = 12000;

export type AiTunerClientResult =
    | {
        ok: true;
        recipe: SoundRecipe;
        explanation: string;
        sourceMode: 'local_test' | 'remote_ai';
        remainingQuota?: number;
        availableQuota?: number;
    }
    | {
        ok: false;
        code:
            | 'cancelled'
            | 'offline'
            | 'timeout'
            | 'unauthorized'
            | 'quota_exhausted'
            | 'invalid_ai_output'
            | 'unsupported_dsp'
            | 'clarify_needed'
            | 'server_error';
        message: string;
    };

export type AiTunerRequestOptions = {
    prompt: string;
    currentRecipe: SoundRecipe | null;
    continueFromCurrent?: boolean;
    targetChannel: SoundPlaybackChannel;
    remoteEnabled?: boolean;
    preferNativeProBridge?: boolean;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    endpoint?: string;
    entitlementProof?: string;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
};

const createIdempotencyKey = () => (
    `ait-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
);

export const requestAiTunerGeneration = async (
    options: AiTunerRequestOptions,
): Promise<AiTunerClientResult> => {
    const localEval: FreePromptLocalEvaluation = evaluateFreePromptLocally(
        options.prompt,
        options.currentRecipe,
        { forceFollowUp: options.continueFromCurrent },
    );

    if (localEval.kind === 'unsupported') {
        return {
            ok: false,
            code: 'unsupported_dsp',
            message: localEval.message,
        };
    }
    if (localEval.kind === 'clarify') {
        return {
            ok: false,
            code: 'clarify_needed',
            message: localEval.message,
        };
    }

    if (localEval.kind === 'recipe' && !options.remoteEnabled) {
        return {
            ok: true,
            recipe: localEval.recipe,
            explanation: localEval.explanation,
            sourceMode: 'local_test',
        };
    }

    if (!options.remoteEnabled) {
        const fallback = localEval.kind === 'recipe' ? localEval.recipe : localEval.fallbackRecipe;
        const msg = localEval.kind === 'recipe' ? localEval.explanation : localEval.fallbackExplanation;
        return {
            ok: true,
            recipe: fallback,
            explanation: msg,
            sourceMode: 'local_test',
        };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return {
            ok: false,
            code: 'offline',
            message: '当前网络离线，仍可使用已保存配方与预设声境。',
        };
    }

    const boundedHistory = Array.isArray(options.history) ? options.history.slice(-4) : undefined;
    const baseRecipePayload = options.continueFromCurrent && options.currentRecipe
        ? {
            name: options.currentRecipe.name.slice(0, 48),
            gains: options.currentRecipe.params.gains,
            effects: options.currentRecipe.params.effects,
        }
        : undefined;
    const payload: AiTuningServerRequest & {
        history?: Array<{ role: 'user' | 'assistant'; content: string }>;
        baseRecipe?: { name: string; gains: number[]; effects: Record<string, number> };
    } = {
        prompt: options.prompt.trim().slice(0, 240),
        targetChannel: options.targetChannel,
        entitlementProof: options.entitlementProof ?? '',
        idempotencyKey: createIdempotencyKey(),
        ...(boundedHistory ? { history: boundedHistory } : {}),
        ...(baseRecipePayload ? { baseRecipe: baseRecipePayload } : {}),
    };
    const serialized = JSON.stringify(payload);
    if (!assertClientPayloadContainsNoModelSecret(serialized)) {
        return {
            ok: false,
            code: 'unauthorized',
            message: '客户端请求载荷安全校验未通过。',
        };
    }

    if (options.preferNativeProBridge) {
        try {
            const rawRes = await TingyuProPlugin.callCloudAi({ payloadJson: serialized }) as AiTuningServerResponse;
            if (!rawRes || !rawRes.ok) {
                const errCode = (rawRes as { code?: string })?.code;
                return {
                    ok: false,
                    code: errCode === 'user_quota_exceeded' || errCode === 'global_budget_exhausted' || errCode === 'rate_limited'
                        ? 'quota_exhausted'
                        : errCode === 'entitlement_required' || errCode === 'unauthorized'
                            ? 'unauthorized'
                            : 'server_error',
                    message: (rawRes as { message?: string })?.message || '云端 AI 服务暂未开放或请求失败，已保留当前音效。',
                };
            }
            const validated = parseAndValidateStructuredAiPayload(rawRes.recipe);
            if (!validated.ok) {
                return {
                    ok: false,
                    code: 'invalid_ai_output',
                    message: '云端 AI 返回参数未通过安全校验，已拒绝应用并保留当前音效。',
                };
            }
            const rawAvailable = (rawRes as { availableQuota?: unknown }).availableQuota;
            return {
                ok: true,
                recipe: validated.recipe,
                explanation: validated.explanation,
                sourceMode: 'remote_ai',
                remainingQuota: rawRes.remainingQuota,
                availableQuota: typeof rawAvailable === 'number' && Number.isFinite(rawAvailable)
                    ? Math.max(0, rawAvailable)
                    : undefined,
            };
        } catch {
            return {
                ok: false,
                code: 'server_error',
                message: '云端 AI 调用失败，已保留当前本地音效。',
            };
        }
    }

    const fetchFn = options.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : null);
    if (!fetchFn) {
        return {
            ok: false,
            code: 'server_error',
            message: '当前环境不支持网络请求，已保留原有音效。',
        };
    }

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (options.signal) {
        if (options.signal.aborted) {
            return { ok: false, code: 'cancelled', message: '已取消本次生成，保留当前音效。' };
        }
        options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = setTimeout(() => controller.abort('timeout'), AI_TUNER_REQUEST_TIMEOUT_MS);

    try {
        const res = await fetchFn(options.endpoint ?? AI_TUNER_DEFAULT_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: serialized,
            signal: controller.signal,
        });
        const data = (await res.json().catch(() => null)) as AiTuningServerResponse | null;
        if (!res.ok || !data || !data.ok) {
            const code = data && !data.ok ? data.code : 'upstream_failed';
            if (code === 'unauthorized' || code === 'entitlement_required' || res.status === 401 || res.status === 403) {
                return {
                    ok: false,
                    code: 'unauthorized',
                    message: (data && !data.ok && data.message) || '当前设备暂未开启云端 AI 调音权限。',
                };
            }
            if (code === 'user_quota_exceeded' || code === 'global_budget_exhausted' || code === 'rate_limited' || res.status === 429) {
                return {
                    ok: false,
                    code: 'quota_exhausted',
                    message: (data && !data.ok && data.message) || '当前 AI 调音额度已用尽，请稍后再试或使用本地官方声境。',
                };
            }
            return {
                ok: false,
                code: 'server_error',
                message: (data && !data.ok && data.message) || 'AI 服务暂时不可用，已保留当前音效。',
            };
        }

        const validated = parseAndValidateStructuredAiPayload(data.recipe);
        if (!validated.ok) {
            return {
                ok: false,
                code: 'invalid_ai_output',
                message: 'AI 返回参数未通过安全校验，已拒绝应用并保留当前音效。',
            };
        }
        return {
            ok: true,
            recipe: validated.recipe,
            explanation: validated.explanation,
            sourceMode: 'remote_ai',
            remainingQuota: data.remainingQuota,
            availableQuota: typeof (data as { availableQuota?: unknown }).availableQuota === 'number'
                ? Math.max(0, Number((data as { availableQuota?: unknown }).availableQuota))
                : undefined,
        };
    } catch (err) {
        if (options.signal?.aborted) {
            return { ok: false, code: 'cancelled', message: '已取消本次生成，保留当前音效。' };
        }
        if ((err as { name?: string })?.name === 'AbortError' || controller.signal.reason === 'timeout') {
            return { ok: false, code: 'timeout', message: 'AI 调音请求超时，可安全重试，当前音效未受影响。' };
        }
        return { ok: false, code: 'server_error', message: '网络请求失败，已保留当前音效。' };
    } finally {
        clearTimeout(timer);
        options.signal?.removeEventListener('abort', onExternalAbort);
    }
};
