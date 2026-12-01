import { usePlaybackStore } from '../stores/usePlaybackStore';
import { useAudioSettingsStore } from '../stores/useAudioSettingsStore';
import { useAudioToolsStore, QUALITY_LABELS } from '../stores/useAudioToolsStore';
import { OFFICIAL_SOUNDSCAPE_METAS } from '../audio/officialSoundscapes';
import {
    AI_TUNER_SIMPLE_PRESETS,
    getDynamicFeedbackOptions,
    getFollowUpTweakSuggestions,
    type AiTunerFeedbackId,
} from '../audio/aiTunerEngine';
import { getCurrentAiHistoryEntry } from '../audio/aiTunerStore';
import { canUseCloudAiTuning, resolveCloudAiUnavailableReason, TingyuProPlugin } from '../audio/proEntitlementStore';
import { useLxSourceStore } from '../stores/useLxSourceStore';
import { isLocalPlaybackSong, resolveNavidromePlaybackCarrier } from '../utils/appPlaybackGuards';
import { confirmedPlaybackSource, playbackQualityDetails, playbackSourceLabel } from './playingAudioFormat';
import type { SourceRelayChoice } from './onlineMusic/playbackFallback';
import { omni } from './onlineMusic/omni';
import { readLyricFile } from '../utils/lyrics/lyricFileDecoding';
import { pickNativeSettingsFiles } from './nativeSettingsFilePicker';
import { canUseComposeChrome, chromeNative } from './nativeChrome';
import { isAndroidNativeRuntime } from '../utils/platform';
import { AUDIO_SOUND_PRESETS } from '../utils/audioPresets';
import { createNeutralAudioEffects } from '../utils/audioEffects';
import { AUDIO_EQUALIZER_CUSTOM_SLOT_IDS, isAudioEqualizerCustomSlotId, getAudioEqualizerCustomSlotIndex } from '../utils/audioEqualizer';
import type { SongResult } from '../types';
import type { AudioQualityPreference } from '../types/onlineMusic';
import {
    getPlatformQualityOptions,
    isAudioQualityPreference,
    type PlatformQualityOption,
} from './onlineMusic/qualityCapabilities';
import { useOnlineProviderAccountStore } from '../stores/useOnlineProviderAccountStore';
import { getPlaybackSourceRef } from '../utils/appPlaybackGuards';
import { refreshDolbyCapabilities, useDolbyCapabilitiesStore } from './nativeDolbyCapabilities';

// src/services/nativeMinimalTools.ts
//
// 原生工具页（音质 / 音频效果器 / 歌词工具 / 洛雪音源）的**唯一**数据入口，第 11 轮。
//
// 架构与 `nativeMinimalQueue.ts` 完全同构，包括第 10 轮用血换来的两条教训：
//  · 处理器**只注册一次**（App 传入稳定对象，内部 ref 转发最新面板模型），状态每次现读 store；
//  · 动作监听器 attach 带代次守卫，注册往复多少次都只剩一条活着的监听器。
//
// 状态分页推给原生（minimalTools 快照）；原生动作原样转交既有处理器 ——
// 音质走 useAudioToolsStore 的切换链，效果器走 useAudioSettingsStore 的音效链，
// 歌词走播放面板的同一批 handlers，洛雪走 useLxSourceStore + omni。
// 这里不实现任何业务，只是桥。

/** 工具页代号：与 Kotlin 侧 `openNativeTools(page)` 的编号一致。 */
export type NativeToolPage = 'quality' | 'effects' | 'lyrics' | 'lx';
const PAGE_INDEX: Record<NativeToolPage, number> = { quality: 1, effects: 2, lyrics: 3, lx: 4 };

export type NativeToolsHandlers = {
    seek?: (seconds: number) => void;
    like?: () => void;
    /** 音质切换（走 useAudioToolsStore 的请求链，由 useAudioQualitySwitch 真正执行）。 */
    switchQuality: (quality: AudioQualityPreference) => void;
    /** 歌词工具的处理器，来自播放面板模型（与 WebView 歌词工具同一批函数）。 */
    lyrics: {
        currentSong: SongResult | null;
        onlineLyricsState: { lyricsSource?: string; importedLyrics?: unknown; hasOnlineOverride?: boolean } | null;
        onChangeLyricsSource: (source: 'local' | 'embedded' | 'online') => void;
        onChangeOnlineLyricsSource: (source: 'online' | 'imported') => void;
        onMatchOnline: () => void;
        onMatchOnlineLyrics: () => void;
        onUpdateLocalLyrics: (content: string, translation: boolean, name: string) => Promise<void>;
        onImportOnlineLyrics: (content: string, name: string) => Promise<void>;
        onClearOnlineLyricsState: () => void;
        onLyricTimelineOffsetChange: (offsetMs: number) => void;
        lyricTimelineOffsetMs: number;
    } | null;
};

export type NativeToolsSnapshot = {
    v: number;
    /** 当前打开的工具页（宿主动作 toolsOpen/toolsClose 维护）。 */
    page: '' | NativeToolPage;
    quality: {
        current: string;
        currentLabel: string;
        preferredLabel: string;
        actual: string;
        specs: string;
        status: string;
        source: string;
        originalSource: string;
        songTitle: string;
        attempts: string[];
        choices: { key: string; label: string }[];
        searchingSources: boolean;
        reported: string;
        switching: boolean;
        downgraded: boolean;
        notice: string;
        error: string;
        local: boolean;
        options: PlatformQualityOption[];
    };
    effects: {
        enabled: boolean;
        preset: string;
        gains: number[];
        effects: Record<string, number>;
        activeRecipeId: string;
        activeIntensity: number;
        styleMode: 'natural' | 'vivid';
        vintageVinylNoise: boolean;
        headroomDb: number;
        bypass: boolean;
        officialSoundscapes: { id: string; name: string; englishName: string; accentHint: string; tagline: string }[];
        userRecipes: { id: string; name: string }[];
        aiTuner: {
            mode: 'simple' | 'free';
            busy: boolean;
            testMode: boolean;
            activeSimplePresetId: string;
            lastPrompt: string;
            explanation: string;
            error: string;
            notice: string;
            canUndo: boolean;
            canRedo: boolean;
            hasRecipe: boolean;
            abActive: boolean;
            abSlot: 'A' | 'B';
            abWinner: '' | 'A' | 'B';
            abSummaryA: string;
            abSummaryB: string;
            simplePresets: { id: string; title: string; subtitle: string }[];
            feedbackOptions: { id: string; label: string }[];
            preferCloudAi: boolean;
            cloudAvailable: boolean;
            cloudReason: string;
            sourceLabel: string;
            recipeName: string;
            currentEntryId: string;
            aiCallsRemaining: number;
            followUpSuggestions: string[];
        };
        pro: {
            tier: 'free' | 'pro';
            isPro: boolean;
            isLifetime: boolean;
            proExpiresAt: number;
            aiCallsRemaining: number;
            paidAiCallsRemaining: number;
            promoAiCallsRemaining: number;
            promoExpiresAt: number;
            entitlementSource: 'free' | 'promo_trial' | 'paid_pro' | 'internal_test';
            isInternalTester: boolean;
            hasBoundDevice: boolean;
            busy: boolean;
            notice: string;
            error: string;
            recoveryCode: string;
        };
        promo: {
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
            busy: boolean;
            notice: string;
            error: string;
        };
    };
    lyrics: {
        title: string;
        artist: string;
        local: boolean;
        navi: boolean;
        sources: { id: string; label: string }[];
        selected: string;
        offsetMs: number;
        busy: boolean;
        message: string;
        hasOnlineOverride: boolean;
        imported: boolean;
    };
    lx: {
        activeName: string;
        scripts: { id: string; name: string; meta: string; active: boolean; backup: boolean; backupRank: number; caps: { name: string; qualitys: string }[]; hasUpdateUrl: boolean; canRollback: boolean }[];
        selectedId: string;
        policy: { autoDowngrade: boolean; autoSwitch: boolean; retries: number; preferredSource: string; routing: string; scriptFallback: boolean; priority: string[] };
        qualities: { value: string; label: string }[];
        busy: boolean;
        message: string;
        failed: boolean;
    };
};

let handlers: NativeToolsHandlers | null = null;
let version = 0;
let lastSent = '';
let pageOpen: NativeToolPage | '' = '';
let syncTimer: number | undefined;
let lxMessage = '';
let lxFailed = false;
let lxBusy = false;
let lxSelectedId = '';

export function registerNativeTools(next: NativeToolsHandlers | null): void {
    handlers = next;
    if (!next) {
        pageOpen = '';
        lastSent = '';
        if (syncTimer !== undefined && typeof window !== 'undefined') {
            window.clearInterval(syncTimer);
            syncTimer = undefined;
        }
        void detachToolsActionListener();
        return;
    }
    // 对账循环只在整个会话挂一次；没有工具页打开时是纯内存比较，零字节。
    if (syncTimer === undefined && typeof window !== 'undefined') {
        syncTimer = window.setInterval(() => { syncNativeTools(); }, 1000);
    }
    void attachToolsActionListener();
}

/**
 * WebView 侧入口（舞台菜单、迷你播放器等）：让原生打开工具页。
 * Compose 桥可用时才走；否则调用方回退到原有 WebView 弹窗。
 */
export async function openNativeToolPage(page: NativeToolPage): Promise<boolean> {
    if (page==='lx' || !isAndroidNativeRuntime()) return false;
    if (page === 'effects' && usePlaybackStore.getState().playbackRoute === 'external') {
        return false;
    }
    try {
        if (!(await canUseComposeChrome())) return false;
        await chromeNative.openMinimalTools({ page: PAGE_INDEX[page] });
        return true;
    } catch {
        return false;
    }
}

// ---- 快照 ----

let relayChoiceFrame: { sessionId: number; busy: boolean; items: { choice: SourceRelayChoice; key: string; label: string }[] } | null = null;

async function findSourceChoices() {
    const { currentSong: song, audioSrc } = usePlaybackStore.getState();
    const current = confirmedPlaybackSource(song, audioSrc);
    if (!song || !current || relayChoiceFrame?.busy) return;
    const frame = { sessionId: current.sessionId, busy: true, items: [] } as NonNullable<typeof relayChoiceFrame>;
    relayChoiceFrame = frame;
    lastSent = '';
    syncNativeTools();
    const isCurrent = () => relayChoiceFrame === frame && pageOpen === 'quality'
        && confirmedPlaybackSource(usePlaybackStore.getState().currentSong, usePlaybackStore.getState().audioSrc)?.sessionId === frame.sessionId;
    const candidates: SourceRelayChoice[] = omni.getProviderSummaries().filter(provider => provider.availability.configured
        && !provider.providerId.startsWith('lx-') && omni.getProviderCapabilities(provider.providerId).playback
        && (provider.providerId === current.originalProviderId || omni.getProviderCapabilities(provider.providerId).search))
        .filter(provider => current.scriptId || provider.providerId !== current.providerId)
        .map(provider => ({kind:'official',id:provider.providerId}));
    const linkedProviders = ((song as { ownedLinkedSources?: SongResult[] }).ownedLinkedSources ?? [])
        .map(item => getPlaybackSourceRef(item))
        .filter((ref): ref is Extract<typeof ref, { kind: 'online' }> => ref.kind === 'online' && !ref.providerId.startsWith('lx-') && ref.providerId !== current.providerId)
        .map(ref => ref.providerId)
        .filter(id => omni.getProviderAvailability(id).configured && omni.getProviderCapabilities(id).playback);
    for (const id of linkedProviders.reverse()) {
        if (!candidates.some(item => item.kind === 'official' && item.id === id)) {
            candidates.unshift({ kind: 'official', id });
        }
    }
    if (current.scriptId) candidates.push(...useLxSourceStore.getState().scripts.filter(script=>!script.disabled&&script.id!==current.scriptId)
        .map(script => ({kind:'script' as const,id:script.id})));
    const deadline = Date.now() + 20_000;
    const quality = useAudioSettingsStore.getState().audioQuality;
    while (isCurrent() && candidates.length && Date.now() < deadline) {
        const batch = candidates.splice(0,2);
        await Promise.all(batch.map(async choice => {
            let timer: ReturnType<typeof setTimeout> | undefined;
            const cancellation = new AbortController();
            try {
                const audio = await Promise.race([
                    omni.getAudioSource(song, quality, {sourceChoice:choice,isCurrent,signal:cancellation.signal}),
                    new Promise<null>(resolve=>{timer=setTimeout(()=>{cancellation.abort();resolve(null);},Math.min(5000,deadline-Date.now()));}),
                ]);
                if (audio?.url && isCurrent()) frame.items.push({choice,key:`${choice.kind}:${choice.id}`,label:choice.kind==='script'
                    ? `洛雪 · ${audio.provenance?.scriptName ?? choice.id}` : omni.getProviderLabel(choice.id)});
            } catch { /* A candidate without a valid authorized response stays off the list. */ }
            finally { clearTimeout(timer); }
        }));
        syncNativeTools();
    }
    frame.busy = false;
    if (isCurrent() && !frame.items.length) useAudioToolsStore.setState({notice:'暂未找到具备播放授权的同曲来源'});
    syncNativeTools();
}

function buildQualitySnapshot() {
    const tools = useAudioToolsStore.getState();
    const settings = useAudioSettingsStore.getState();
    const { currentSong: song, audioSrc } = usePlaybackStore.getState();
    const local = song ? isLocalPlaybackSong(song) || !!resolveNavidromePlaybackCarrier(song) : false;
    const dolbyReport = useDolbyCapabilitiesStore.getState().report;
    const details = playbackQualityDetails(song, audioSrc, settings.audioQuality, undefined, dolbyReport);
    const confirmed = confirmedPlaybackSource(song, audioSrc);
    const choiceFrame = confirmed && relayChoiceFrame?.sessionId === confirmed.sessionId ? relayChoiceFrame : null;
    const sourceRef = song ? getPlaybackSourceRef(song) : null;
    const account = sourceRef?.kind === 'online'
        ? useOnlineProviderAccountStore.getState().accounts[sourceRef.providerId]
        : undefined;
    const lxState = useLxSourceStore.getState();
    const lxScript = confirmed?.scriptId
        ? lxState.scripts.find(item => item.id === confirmed.scriptId)
        : undefined;
    const options = local ? [] : getPlatformQualityOptions(song, {
        hasAccount: account ? account.status === 'authenticated' : undefined,
        dolbyReport,
        ...(lxScript ? {
            lxCapabilities: lxScript.capabilities,
            lxPreferredSource: lxState.policy.preferredSource,
            lxAutoSwitch: lxState.policy.autoSwitch,
        } : {}),
    });
    return {
        current: settings.audioQuality,
        currentLabel: QUALITY_LABELS[settings.audioQuality] ?? settings.audioQuality,
        preferredLabel: details.preferredLabel,
        actual: details.actual,
        specs: details.specs,
        status: details.status,
        source: playbackSourceLabel(confirmed,id=>omni.getProviderLabel(id)) || (local ? resolveNavidromePlaybackCarrier(song) ? 'Navidrome' : '本地音乐' : ''),
        originalSource: confirmed?.originalProviderId ? omni.getProviderLabel(confirmed.originalProviderId) : '',
        songTitle: song?.name ?? '',
        attempts: confirmed?.relayAttempts?.map(attempt=>`${omni.getProviderLabel(attempt.source)} · ${attempt.result}`)??[],
        choices: choiceFrame?.items.map(({key,label})=>({key,label}))??[],
        searchingSources: choiceFrame?.busy??false,
        reported: details.reportedLabel,
        switching: tools.switching,
        downgraded: details.downgraded,
        notice: tools.notice,
        error: tools.error,
        local,
        options,
    };
}

const EFFECT_KEYS = ['highpass', 'lowpass', 'drive', 'crush', 'wow', 'noise', 'width', 'space', 'punch'] as const;

function buildEffectsSnapshot() {
    const state = useAudioSettingsStore.getState();
    const eq = state.audioEqualizerSettings;
    const collection = state.soundRecipeCollection;
    const effects: Record<string, number> = {};
    for (const key of EFFECT_KEYS) effects[key] = eq.effects[key] ?? 0;
    return {
        enabled: eq.enabled,
        preset: eq.preset,
        gains: [...eq.gains],
        effects,
        activeRecipeId: collection.activeRecipeId,
        activeIntensity: collection.activeIntensity,
        styleMode: collection.activeStyleMode,
        vintageVinylNoise: collection.vintageVinylNoise,
        headroomDb: eq.headroomDb ?? 0,
        bypass: state.soundBypass,
        officialSoundscapes: OFFICIAL_SOUNDSCAPE_METAS.map(m => ({
            id: m.id,
            name: m.name,
            englishName: m.englishName,
            accentHint: m.accentHint,
            tagline: m.tagline,
        })),
        userRecipes: collection.recipes
            .filter(r => r.source === 'user' || r.source === 'ai')
            .map(r => ({ id: r.id, name: r.name })),
        aiTuner: (() => {
            const ai = state.aiTunerSession;
            const currentEntry = getCurrentAiHistoryEntry(ai);
            const activeRecipe = currentEntry?.recipe
                ?? collection.recipes.find(r => r.id === collection.activeRecipeId)
                ?? null;
            const feedbackOptions = getDynamicFeedbackOptions(ai.activeSimplePresetId, activeRecipe);
            const followUpSuggestions = getFollowUpTweakSuggestions(currentEntry?.recipe ?? null);
            const nativeRuntime = isAndroidNativeRuntime();
            const cloudAvailable = state.sharedAiQuota !== null
                ? state.sharedAiQuota > 0
                : canUseCloudAiTuning(state.proEntitlement);
            const cloudReason = cloudAvailable ? '' : resolveCloudAiUnavailableReason(state.proEntitlement);
            const displayedQuota = state.sharedAiQuota !== null
                ? state.sharedAiQuota
                : (nativeRuntime ? -1 : state.proEntitlement.aiCallsRemaining);
            return {
                mode: ai.mode,
                busy: state.aiTunerBusy,
                testMode: !cloudAvailable,
                activeSimplePresetId: ai.activeSimplePresetId ?? '',
                lastPrompt: ai.lastPrompt,
                explanation: currentEntry?.explanation ?? '',
                error: state.aiTunerError ?? '',
                notice: state.aiTunerNotice ?? '',
                canUndo: ai.historyIndex > 0,
                canRedo: ai.historyIndex >= 0 && ai.historyIndex < ai.history.length - 1,
                hasRecipe: Boolean(currentEntry),
                abActive: Boolean(ai.abSession?.active),
                abSlot: (ai.abSession?.activeSlot ?? 'A') as 'A' | 'B',
                abWinner: (ai.abSession?.winner ?? '') as '' | 'A' | 'B',
                abSummaryA: ai.abSession?.summaryA ?? '',
                abSummaryB: ai.abSession?.summaryB ?? '',
                simplePresets: AI_TUNER_SIMPLE_PRESETS.map(p => ({ id: p.id, title: p.title, subtitle: p.subtitle })),
                feedbackOptions,
                preferCloudAi: cloudAvailable,
                cloudAvailable,
                cloudReason,
                sourceLabel: '',
                recipeName: currentEntry?.recipe.name ?? '',
                currentEntryId: currentEntry?.id ?? '',
                aiCallsRemaining: displayedQuota,
                followUpSuggestions,
            };
        })(),
        pro: {
            tier: state.proEntitlement.tier,
            isPro: state.proEntitlement.isPro,
            isLifetime: state.proEntitlement.isLifetime,
            proExpiresAt: state.proEntitlement.proExpiresAt,
            aiCallsRemaining: state.proEntitlement.aiCallsRemaining,
            paidAiCallsRemaining: state.proEntitlement.paidAiCallsRemaining ?? 0,
            promoAiCallsRemaining: state.proEntitlement.promoAiCallsRemaining ?? 0,
            promoExpiresAt: state.proEntitlement.promoExpiresAt ?? 0,
            entitlementSource: state.proEntitlement.entitlementSource ?? (state.proEntitlement.isInternalTester ? 'internal_test' : state.proEntitlement.isPro ? 'paid_pro' : 'free'),
            isInternalTester: state.proEntitlement.isInternalTester,
            hasBoundDevice: state.proEntitlement.hasBoundDevice,
            busy: state.proBusy,
            notice: state.proNotice ?? '',
            error: state.proError ?? '',
            recoveryCode: state.proRecoveryCode ?? '',
        },
        promo: {
            visible: state.proPromo.visible,
            active: state.proPromo.active,
            claimed: state.proPromo.claimed,
            isPreview: state.proPromo.isPreview,
            soldOut: state.proPromo.soldOut,
            aiEnabled: state.proPromo.aiEnabled,
            claimPaused: state.proPromo.claimPaused,
            campaignId: state.proPromo.campaignId,
            name: state.proPromo.name,
            subtitle: state.proPromo.subtitle,
            description: state.proPromo.description,
            maxClaims: state.proPromo.maxClaims,
            claimedCount: state.proPromo.claimedCount,
            remainingClaims: state.proPromo.remainingClaims,
            trialDays: state.proPromo.trialDays,
            aiCallsPerClaim: state.proPromo.aiCallsPerClaim,
            startsAt: state.proPromo.startsAt,
            endsAt: state.proPromo.endsAt,
            busy: state.proPromo.busy,
            notice: state.proPromo.notice,
            error: state.proPromo.error,
        },
    };
}

/** 歌词来源选项：与 useMobileLyrics 的推导保持一致（读 store + 面板处理器给的在线状态）。 */
function buildLyricsSnapshot(): NativeToolsSnapshot['lyrics'] {
    const h = handlers?.lyrics;
    const song = usePlaybackStore.getState().currentSong;
    const local = song ? isLocalPlaybackSong(song) : false;
    const navi = song ? resolveNavidromePlaybackCarrier(song) : null;
    let sources: { id: string; label: string }[] = [];
    let selected = '';
    if (h) {
        if (local) {
            // 本地曲的来源列表需要本地曲库详情（hasLocalLyrics 等），面板模型没带给模块；
            // 原生页显示保守集合，选择动作仍走权威处理器（不认识的来源会被忽略）。
            sources = [{ id: 'local', label: '本地歌词' }, { id: 'embedded', label: '内嵌歌词' }, { id: 'online', label: '平台歌词' }];
            selected = h.onlineLyricsState?.lyricsSource || 'local';
        } else if (navi) {
            sources = [navi.lyricsSource === 'online' ? { id: 'online', label: '平台歌词' } : { id: 'embedded', label: '服务器歌词' }];
            selected = navi.lyricsSource === 'online' ? 'online' : 'embedded';
        } else {
            sources = [{ id: 'online', label: '平台歌词' }];
            if (h.onlineLyricsState?.importedLyrics) sources.push({ id: 'imported', label: '导入歌词' });
            selected = h.onlineLyricsState?.lyricsSource || 'online';
        }
    }
    return {
        title: song?.name ?? '',
        artist: song ? String((song as { artists?: { name?: string }[] }).artists?.[0]?.name ?? (song as { artist?: string }).artist ?? '') : '',
        local,
        navi: !!navi,
        sources,
        selected,
        offsetMs: h?.lyricTimelineOffsetMs ?? 0,
        busy: false,
        message: lyricsMessage,
        hasOnlineOverride: !!h?.onlineLyricsState?.hasOnlineOverride,
        imported: !!h?.onlineLyricsState?.importedLyrics,
    };
}

function buildLxSnapshot(): NativeToolsSnapshot['lx'] {
    const state = useLxSourceStore.getState();
    const active = state.scripts.find(script => script.id === state.activeId);
    return {
        activeName: active?.name || '平台原音源',
        scripts: state.scripts.map(script => ({
            id: script.id,
            name: script.name,
            meta: [script.version, script.author].filter(Boolean).join(' · '),
            active: script.id === state.activeId,
            backup: state.policy.scriptOrder.includes(script.id),
            backupRank: state.policy.scriptOrder.indexOf(script.id) + 1,
            caps: Object.values(script.capabilities ?? {}).map(cap => ({
                name: cap.name,
                qualitys: cap.qualitys.join(' / '),
            })),
            hasUpdateUrl: Boolean(script.importUrl),
            canRollback: Boolean(script.previous),
        })),
        selectedId: state.scripts.some(script => script.id === lxSelectedId) ? lxSelectedId : (state.activeId || state.scripts[0]?.id || ''),
        policy: { autoDowngrade: state.policy.autoDowngrade, autoSwitch: state.policy.autoSwitch, retries: state.policy.retries, preferredSource: state.policy.preferredSource || '', routing: state.policy.routing, scriptFallback: state.policy.scriptFallback, priority: state.policy.priority },
        qualities: [
            { value: 'standard', label: '标准 128k' }, { value: 'high', label: '高品质 320k' },
            { value: 'lossless', label: '无损 FLAC' }, { value: 'hires', label: 'Hi-Res FLAC 24bit' },
        ],
        busy: lxBusy,
        message: lxMessage,
        failed: lxFailed,
    };
}

function buildSnapshot(): NativeToolsSnapshot {
    return {
        v: version,
        page: pageOpen,
        quality: buildQualitySnapshot(),
        effects: buildEffectsSnapshot(),
        lyrics: buildLyricsSnapshot(),
        lx: buildLxSnapshot(),
    };
}

/** 对账：只在工具页打开时推，序列化后与上次比较 —— 没变就零字节。 */
export function syncNativeTools(): void {
    if (!handlers || !pageOpen) return;
    let snapshot: NativeToolsSnapshot;
    try {
        snapshot = buildSnapshot();
    } catch {
        return; // store 正在过渡（切歌等）：下一秒再对。
    }
    let encoded: string;
    try {
        encoded = JSON.stringify(snapshot);
    } catch {
        return;
    }
    if (encoded === lastSent) return;
    lastSent = encoded;
    try {
        void chromeNative.minimalTools(snapshot).catch(() => { lastSent = ''; });
    } catch {
        lastSent = '';
    }
}

// ---- 动作监听（代次守卫，R10 教训）----

type ToolsActionEvent = { id: string; action: string; value: number; text?: string };
let toolsActionListener: { remove: () => Promise<void> } | null = null;
let sharedQuotaListener: { remove: () => Promise<void> } | null = null;
let entitlementListener: { remove: () => Promise<void> } | null = null;
let listenerGeneration = 0;

function onToolsActionEvent(event: ToolsActionEvent): void {
    if (event.id !== 'minimal') return;
    runNativeToolsAction(event.action, typeof event.value === 'number' ? event.value : 0, typeof event.text === 'string' ? event.text : '');
}

async function attachToolsActionListener(): Promise<void> {
    if (toolsActionListener) return;
    const generation = ++listenerGeneration;
    try {
        const listener = await chromeNative.addListener('action', onToolsActionEvent);
        if (generation !== listenerGeneration) {
            try { await listener.remove(); } catch { /* 桥已不在。 */ }
            return;
        }
        toolsActionListener = listener;
        if (isAndroidNativeRuntime()) {
            const quota = await TingyuProPlugin.addListener('sharedAiQuotaChanged', (event) => {
                if (event.status === 'unconfirmed') {
                    useAudioSettingsStore.setState({ sharedAiQuota: null });
                } else {
                    const nextQuota = event.availableQuota ?? event.remainingQuota;
                    if (!Number.isFinite(nextQuota)) return;
                    const resolvedQuota = event.entitled === false || event.remoteEnabled === false
                        ? 0
                        : Math.max(0, nextQuota!);
                    useAudioSettingsStore.setState({ sharedAiQuota: resolvedQuota });
                }
                if (pageOpen === 'effects') { lastSent = ''; syncNativeTools(); }
            });
            if (generation !== listenerGeneration) await quota.remove();
            else {
                sharedQuotaListener = quota;
                const entitlement = await TingyuProPlugin.addListener('entitlementChanged', snapshot => {
                    void useAudioSettingsStore.getState().handleSyncNativeProStatus(snapshot);
                    if (pageOpen === 'effects') { lastSent = ''; syncNativeTools(); }
                });
                if (generation !== listenerGeneration) await entitlement.remove();
                else entitlementListener = entitlement;
            }
        }
    } catch {
        // 桥不在（非 Android 环境）就没有动作可接。
    }
}
async function detachToolsActionListener(): Promise<void> {
    listenerGeneration += 1;
    const listener = toolsActionListener;
    toolsActionListener = null;
    const quota = sharedQuotaListener;
    sharedQuotaListener = null;
    void quota?.remove().catch(()=>{});
    const entitlement = entitlementListener;
    entitlementListener = null;
    void entitlement?.remove().catch(()=>{});
    try { await listener?.remove(); } catch { /* 已断开就算了。 */ }
}

// ---- 歌词导入（SAF → 既有处理器）----

const LYRICS_ACCEPT = '.lrc,.ttml,.qrc,.krc,.yrc,.lys,.srt,.vtt,.txt,.fia,.json';

async function importLyricsFile(translation: boolean): Promise<void> {
    const h = handlers?.lyrics;
    if (!h) return;
    lyricsMessage = '正在读取歌词文件…'; lxFailed = false;
    try {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = LYRICS_ACCEPT;
        const files = await pickNativeSettingsFiles(input);
        if (!files || !files.length) { lyricsMessage = '已取消选择'; return; }
        const file = files[0];
        const content = await readLyricFile(file);
        if (!content.trim()) throw new Error('empty');
        if (usePlaybackStore.getState().currentSong && isLocalPlaybackSong(usePlaybackStore.getState().currentSong!)) {
            await h.onUpdateLocalLyrics(content, translation, file.name);
        } else {
            await h.onImportOnlineLyrics(content, file.name);
        }
        lyricsMessage = '歌词已导入';
    } catch (error) {
        lyricsMessage = error instanceof Error && error.message === 'empty' ? '文件里没有歌词' : '导入失败，换一个文件试试';
        lxFailed = true;
    }
    lastSent = '';
    syncNativeTools();
}

// ---- 洛雪音源（与 LxSourceDialog 同一条链）----

/**
 * 原生发来的工具动作。编码约定：
 *  · effectsBand：value = band*100 + (gainDb + 12)（增益整数 dB，-12..12）
 *  · effectsParam：value = paramIndex*10000 + 归一化位置(0..1000)
 *  · effectsPreset：value = 预设下标（flat lofi radio hall vocal bass custom1 custom2）
 *  · lyricsSource：value = 来源下标；lyricsOffset：value = 毫秒（可负）
 */
export function runNativeToolsAction(action: string, value: number, text = ''): boolean {
    // Legacy native LX actions cannot bypass the deep settings and consent flow.
    if (action.startsWith('lx') || (action==='toolsOpen' && value===4)) return false;
    if (!handlers) return false;
    switch (action) {
        case 'padLike': { handlers.like?.(); return !!handlers.like; }
        case 'padSeek': {
            if (!Number.isFinite(value) || value < 0 || !handlers.seek) return false;
            handlers.seek(value); return true;
        }
        case 'toolsOpen': {
            pageOpen = ({ 1: 'quality', 2: 'effects', 3: 'lyrics', 4: 'lx' } as Record<number, NativeToolPage>)[value] ?? '';
            if (!pageOpen) return true;
            if (pageOpen === 'quality') {
                void refreshDolbyCapabilities().then(() => {
                    lastSent = '';
                    syncNativeTools();
                });
            } else if (pageOpen === 'effects') {
                void Promise.all([
                    useAudioSettingsStore.getState().handleSyncNativeProStatus(),
                    useAudioSettingsStore.getState().handleRefreshPromoStatus(),
                    useAudioSettingsStore.getState().refreshSharedAiQuota(),
                ]).then(() => {
                    lastSent = '';
                    syncNativeTools();
                });
            }
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'toolsClose': {
            relayChoiceFrame = null;
            pageOpen = '';
            lastSent = '';
            return true;
        }
        case 'qualityPick': {
            const qualities = ['standard', 'high', 'lossless', 'hires'] as const;
            const quality = qualities[value];
            if (!quality) return false;
            handlers.switchQuality(quality);
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'qualityPickId': {
            if (!isAudioQualityPreference(text)) return false;
            handlers.switchQuality(text);
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'sourceRelaySearch': {
            void findSourceChoices();
            return true;
        }
        case 'sourceRelayPick': {
            const playback = usePlaybackStore.getState();
            const source = confirmedPlaybackSource(playback.currentSong,playback.audioSrc);
            const picked = source && relayChoiceFrame?.sessionId === source.sessionId ? relayChoiceFrame.items.find(item=>item.key===text) : null;
            if (!picked) return false;
            useAudioToolsStore.setState({request:{quality:useAudioSettingsStore.getState().audioQuality,id:Date.now(),reason:'source',sourceChoice:picked.choice},error:'',notice:''});
            return true;
        }
        case 'effectsToggle': {
            const store = useAudioSettingsStore.getState();
            const eq = store.audioEqualizerSettings;
            store.handleSetAudioEqualizerSettings({ ...eq, enabled: !eq.enabled, bypass: false });
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsBypassToggle': {
            const store = useAudioSettingsStore.getState();
            store.handleSetSoundBypass(!store.soundBypass);
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsSelectOfficial': {
            const store = useAudioSettingsStore.getState();
            const meta = OFFICIAL_SOUNDSCAPE_METAS[value];
            if (!meta) return false;
            const res = store.handleApplySoundRecipe(meta.id, { intensity: 1 });
            lastSent = '';
            syncNativeTools();
            return res.ok;
        }
        case 'effectsIntensity': {
            const store = useAudioSettingsStore.getState();
            store.handleSetSoundRecipeIntensity(Math.min(100, Math.max(0, value)) / 100);
            lastSent = '';
            return true;
        }
        case 'effectsStyleMode': {
            const store = useAudioSettingsStore.getState();
            store.handleSetSoundscapeStyleMode(value >= 1 ? 'vivid' : 'natural');
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsVintageNoise': {
            const store = useAudioSettingsStore.getState();
            store.handleToggleVintageVinylNoise(!store.soundRecipeCollection.vintageVinylNoise);
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsSaveCustom': {
            const store = useAudioSettingsStore.getState();
            const res = store.handleSaveActiveAsCustomRecipe();
            lastSent = '';
            syncNativeTools();
            return res.ok;
        }
        case 'effectsSelectUserRecipe': {
            const store = useAudioSettingsStore.getState();
            const userRecipes = store.soundRecipeCollection.recipes.filter(r => r.source === 'user' || r.source === 'ai');
            const target = userRecipes[value];
            if (!target) return false;
            const res = store.handleApplySoundRecipe(target.id, { intensity: 1 });
            lastSent = '';
            syncNativeTools();
            return res.ok;
        }
        case 'effectsDeleteUserRecipe': {
            const store = useAudioSettingsStore.getState();
            const userRecipes = store.soundRecipeCollection.recipes.filter(r => r.source === 'user' || r.source === 'ai');
            const target = userRecipes[value];
            if (!target) return false;
            const res = store.handleDeleteSoundRecipe(target.id);
            lastSent = '';
            syncNativeTools();
            return res.ok;
        }
        case 'effectsRenameUserRecipe': {
            const sep = text.indexOf('|');
            if (sep <= 0) return false;
            const idx = Number(text.slice(0, sep));
            const nextName = text.slice(sep + 1).trim();
            if (!Number.isInteger(idx) || idx < 0 || !nextName) return false;
            const store = useAudioSettingsStore.getState();
            const userRecipes = store.soundRecipeCollection.recipes.filter(r => r.source === 'user' || r.source === 'ai');
            const target = userRecipes[idx];
            if (!target) return false;
            const res = store.handleRenameSoundRecipe(target.id, nextName);
            lastSent = '';
            syncNativeTools();
            return res.ok;
        }
        case 'effectsAiMode': {
            useAudioSettingsStore.getState().handleSetAiTunerMode(value >= 1 ? 'free' : 'simple');
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsAiSimplePreset': {
            const meta = AI_TUNER_SIMPLE_PRESETS[value];
            if (!meta) return false;
            useAudioSettingsStore.getState().handleRunAiSimplePreset(meta.id);
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsAiFeedback': {
            if (!text) return false;
            useAudioSettingsStore.getState().handleApplyAiFeedback(text as AiTunerFeedbackId);
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsAiFreePrompt': {
            const store = useAudioSettingsStore.getState();
            void store.handleSubmitAiFreePrompt(text).then(() => {
                lastSent = '';
                syncNativeTools();
            });
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsAiContinue': {
            const store = useAudioSettingsStore.getState();
            void store.handleContinueAiPrompt(text).then(() => {
                lastSent = '';
                syncNativeTools();
            });
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsAiCancel': {
            useAudioSettingsStore.getState().handleCancelAiGeneration();
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsAiAbStart': {
            useAudioSettingsStore.getState().handleStartAiAbBlind();
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsAiAbSwitch': {
            useAudioSettingsStore.getState().handleSwitchAiAbSlot(value >= 1 ? 'B' : 'A');
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsAiAbPick': {
            useAudioSettingsStore.getState().handlePickAiAbWinner(value >= 1 ? 'B' : 'A');
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsAiUndo': {
            const ok = useAudioSettingsStore.getState().handleUndoAiTuner();
            lastSent = '';
            syncNativeTools();
            return ok;
        }
        case 'effectsAiRedo': {
            const ok = useAudioSettingsStore.getState().handleRedoAiTuner();
            lastSent = '';
            syncNativeTools();
            return ok;
        }
        case 'effectsAiRegenerate': {
            void useAudioSettingsStore.getState().handleRegenerateAiTuner().then(() => {
                lastSent = '';
                syncNativeTools();
            });
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsAiSave': {
            const res = useAudioSettingsStore.getState().handleSaveAiRecipe(text || undefined);
            lastSent = '';
            syncNativeTools();
            return res.ok;
        }
        case 'effectsAiCloudToggle': {
            useAudioSettingsStore.getState().handleTogglePreferCloudAi(value >= 1);
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsProDismissRecovery': {
            useAudioSettingsStore.getState().handleDismissProRecoveryCode();
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsPromoRefresh': {
            void useAudioSettingsStore.getState().handleRefreshPromoStatus().then(() => {
                lastSent = '';
                syncNativeTools();
            });
            return true;
        }
        case 'effectsPromoClaim': {
            void useAudioSettingsStore.getState().handleClaimPromoCampaign(text).then(() => {
                lastSent = '';
                syncNativeTools();
            });
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsRestoreDefault': {
            const store = useAudioSettingsStore.getState();
            store.handleRestoreDefaultSoundRecipe();
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsPreset': {
            const preset = AUDIO_EQUALIZER_CUSTOM_SLOT_IDS.concat([]) as unknown as string[];
            const ids = ['flat', 'lofi', 'radio', 'hall', 'vocal', 'bass', ...preset];
            const presetId = ids[value];
            const store = useAudioSettingsStore.getState();
            const eq = store.audioEqualizerSettings;
            if (!presetId || presetId === eq.preset) return true;
            store.handleApplyAudioSoundPreset(presetId as never);
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsResetCustom': {
            // 与 AudioEqualizerDialog.resetActiveCustomSlot 同构：只清当前自定义槽。
            const store = useAudioSettingsStore.getState();
            const eq = store.audioEqualizerSettings;
            if (!isAudioEqualizerCustomSlotId(eq.preset)) return true;
            const slotIndex = getAudioEqualizerCustomSlotIndex(eq.preset);
            const gains = [...AUDIO_SOUND_PRESETS.flat.gains];
            const effects = createNeutralAudioEffects();
            store.handleSetAudioEqualizerSettings({
                ...eq,
                gains,
                effects: { ...effects },
                customSlots: eq.customSlots.map((slot, index) => (
                    index === slotIndex ? { gains: [...gains], effects: { ...effects } } : slot
                )),
            });
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'effectsBand': {
            const band = Math.floor(value / 100);
            const gain = (value % 100) - 12;
            if (band < 0 || band > 9) return false;
            const store = useAudioSettingsStore.getState();
            const eq = store.audioEqualizerSettings;
            if (eq.gains[band] === gain) return true;
            const gains = [...eq.gains];
            gains[band] = gain;
            // 滑动中写入 store（实时可听）；持久化交给 handleSetAudioEqualizerSettings 的既有语义。
            store.handleSetAudioEqualizerSettings({ ...eq, gains, preset: eq.preset.startsWith('custom') ? eq.preset : 'custom1' });
            lastSent = '';
            return true; // 拖动中不每次都全量对账，松手后由定时对账收敛。
        }
        case 'effectsParam': {
            const index = Math.floor(value / 10000);
            const norm = (value % 10000) / 1000; // 0..1
            const store = useAudioSettingsStore.getState();
            const eq = store.audioEqualizerSettings;
            const key = EFFECT_KEYS[index];
            if (!key) return false;
            const next = { ...eq.effects };
            if (key === 'highpass') next.highpass = Math.round(20 * Math.pow(2000 / 20, norm));
            else if (key === 'lowpass') next.lowpass = Math.round(500 * Math.pow(20000 / 500, norm));
            else if (key === 'width') next.width = Math.round(norm * 200) / 100;
            else next[key] = Math.round(norm * 100) / 100;
            store.handleSetAudioEqualizerSettings({ ...eq, effects: next, preset: eq.preset.startsWith('custom') ? eq.preset : 'custom1' });
            lastSent = '';
            return true;
        }
        case 'lyricsSource': {
            const h = handlers.lyrics;
            if (!h) return false;
            const snapshot = buildLyricsSnapshot();
            const source = snapshot.sources[value];
            if (!source) return false;
            if (snapshot.local) h.onChangeLyricsSource(source.id as 'local' | 'embedded' | 'online');
            else if (!snapshot.navi) h.onChangeOnlineLyricsSource(source.id as 'online' | 'imported');
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'lyricsMatch': {
            const h = handlers.lyrics;
            if (!h) return false;
            if (h.currentSong && (isLocalPlaybackSong(h.currentSong) || resolveNavidromePlaybackCarrier(h.currentSong))) h.onMatchOnline();
            else h.onMatchOnlineLyrics();
            lastSent = '';
            syncNativeTools();
            return true;
        }
        case 'lyricsImport': {
            void importLyricsFile(value === 1);
            return true;
        }
        case 'lyricsOffset': {
            const h = handlers.lyrics;
            if (!h) return false;
            const ms = Math.max(-60000, Math.min(60000, Math.round(value)));
            h.onLyricTimelineOffsetChange(ms);
            lastSent = '';
            return true;
        }
        case 'lyricsClearOnline': {
            handlers.lyrics?.onClearOnlineLyricsState();
            lastSent = '';
            syncNativeTools();
            return true;
        }
        default:
            return false;
    }
}

/** 歌词工具的状态消息（导入结果等）。原生侧随下一包快照看到。 */
export let lyricsMessage = '';
export function setLyricsMessage(message: string): void {
    lyricsMessage = message;
    lastSent = '';
}
