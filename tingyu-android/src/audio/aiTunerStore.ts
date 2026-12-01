import type { SoundRecipe } from './soundRecipe';
import type { AiTunerMode, AiTunerSimplePresetId } from './aiTunerEngine';
import { validateAndSanitizeSoundRecipe } from './safeTuningEngine';

// src/audio/aiTunerStore.ts
// AI 调音师本地会话状态仓库：管理历史记录（撤销/恢复）、盲听状态及持久化的最近调音草稿，确保退出或断网不丢失。

export const AI_TUNER_SESSION_STORAGE_KEY = 'tingyu_ai_tuner_session_v1';
export const AI_TUNER_MAX_HISTORY = 24;

export type AiTunerHistoryEntry = {
    id: string;
    prompt: string;
    explanation: string;
    recipe: SoundRecipe;
    sourceMode: 'local_test' | 'remote_ai';
    createdAt: number;
};

export type AiTunerAbSession = {
    active: boolean;
    activeSlot: 'A' | 'B';
    winner: 'A' | 'B' | null;
    variantA: SoundRecipe;
    variantB: SoundRecipe;
    summaryA: string;
    summaryB: string;
};

export type AiTunerSessionState = {
    mode: AiTunerMode;
    activeSimplePresetId: AiTunerSimplePresetId | null;
    surpriseStep: number;
    lastPrompt: string;
    history: AiTunerHistoryEntry[];
    historyIndex: number;
    abSession: AiTunerAbSession | null;
};

export const createInitialAiTunerSession = (): AiTunerSessionState => ({
    mode: 'simple',
    activeSimplePresetId: null,
    surpriseStep: 0,
    lastPrompt: '',
    history: [],
    historyIndex: -1,
    abSession: null,
});

export const readStoredAiTunerSession = (
    storage: Pick<Storage, 'getItem'> | null = typeof window !== 'undefined' ? window.localStorage : null,
): AiTunerSessionState => {
    const fallback = createInitialAiTunerSession;
    if (!storage) return fallback();
    try {
        const raw = storage.getItem(AI_TUNER_SESSION_STORAGE_KEY);
        if (!raw) return fallback();
        const parsed = JSON.parse(raw) as Partial<AiTunerSessionState>;
        if (!parsed || typeof parsed !== 'object') return fallback();

        const history: AiTunerHistoryEntry[] = [];
        if (Array.isArray(parsed.history)) {
            for (const item of parsed.history.slice(-AI_TUNER_MAX_HISTORY)) {
                if (!item || typeof item !== 'object') continue;
                const checked = validateAndSanitizeSoundRecipe((item as AiTunerHistoryEntry).recipe, { trust: 'untrusted' });
                if (!checked.ok) continue;
                history.push({
                    id: typeof item.id === 'string' ? item.id.slice(0, 64) : `hist-${history.length}`,
                    prompt: typeof item.prompt === 'string' ? item.prompt.slice(0, 200) : '',
                    explanation: typeof item.explanation === 'string' ? item.explanation.slice(0, 200) : '',
                    recipe: checked.recipe,
                    sourceMode: item.sourceMode === 'remote_ai' ? 'remote_ai' : 'local_test',
                    createdAt: Number.isFinite(item.createdAt) ? Number(item.createdAt) : Date.now(),
                });
            }
        }
        const rawIndex = typeof parsed.historyIndex === 'number' && Number.isInteger(parsed.historyIndex)
            ? parsed.historyIndex
            : history.length - 1;
        const historyIndex = history.length === 0 ? -1 : Math.min(history.length - 1, Math.max(0, rawIndex));

        return {
            mode: parsed.mode === 'free' ? 'free' : 'simple',
            activeSimplePresetId: typeof parsed.activeSimplePresetId === 'string'
                ? parsed.activeSimplePresetId as AiTunerSimplePresetId
                : null,
            surpriseStep: Number.isInteger(parsed.surpriseStep) ? Number(parsed.surpriseStep) : 0,
            lastPrompt: typeof parsed.lastPrompt === 'string' ? parsed.lastPrompt.slice(0, 200) : '',
            history,
            historyIndex,
            abSession: null, // 盲听会话仅在当前打开试听周期内有效
        };
    } catch {
        return fallback();
    }
};

export const writeStoredAiTunerSession = (
    state: AiTunerSessionState,
    storage: Pick<Storage, 'setItem'> | null = typeof window !== 'undefined' ? window.localStorage : null,
): void => {
    if (!storage) return;
    try {
        storage.setItem(AI_TUNER_SESSION_STORAGE_KEY, JSON.stringify({
            ...state,
            abSession: null,
        }));
    } catch {
        // Ignore storage quota / private mode failures.
    }
};

export const pushAiTunerHistory = (
    state: AiTunerSessionState,
    entry: Omit<AiTunerHistoryEntry, 'id' | 'createdAt'>,
    now = Date.now(),
): AiTunerSessionState => {
    const truncated = state.historyIndex >= 0
        ? state.history.slice(0, state.historyIndex + 1)
        : [];
    const nextEntry: AiTunerHistoryEntry = {
        ...entry,
        id: `aih-${now.toString(36)}-${truncated.length}`,
        createdAt: now,
    };
    const nextHistory = [...truncated, nextEntry].slice(-AI_TUNER_MAX_HISTORY);
    return {
        ...state,
        history: nextHistory,
        historyIndex: nextHistory.length - 1,
    };
};

export const getCurrentAiHistoryEntry = (state: AiTunerSessionState): AiTunerHistoryEntry | null => (
    state.historyIndex >= 0 && state.historyIndex < state.history.length
        ? state.history[state.historyIndex]
        : null
);
