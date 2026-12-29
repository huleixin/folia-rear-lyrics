// src/stores/useAudioSettingsStore.ts
// Audio output and the media cache: stream quality, output device, the equalizer, how queued
// songs are added, and the cache ceiling.
//
// volume / isMuted / loopMode live here too. They are playback state rather than settings, but
// they are audio-output state, and this is their nearest owner until the Phase B transport store
// exists — at which point they may move once more.

import { create } from 'zustand';
import type { AudioQualityPreference } from '../types/onlineMusic';
import type { SongResult } from '../types';
import { normalizeQualityProfiles, QUALITY_PROFILES_KEY, qualityForSong, qualityForProvider, getDefaultQualityOptionsForProvider, type QualityNetwork, type QualityProfiles } from '../services/qualityProfiles';
import { isAudioQualityPreference } from '../services/onlineMusic/qualityCapabilities';
import { type QueueAddBehavior } from '../types';
import { getAudioEqualizerCustomSlotIndex, isAudioEqualizerCustomSlotId, readStoredAudioEqualizerSettings, resolveAudioEqualizerSettings, writeStoredAudioEqualizerSettings, type AudioEqualizerModeId, type AudioEqualizerSettings } from '../utils/audioEqualizer';
import { AUDIO_SOUND_PRESETS } from '../utils/audioPresets';
import {
    DEFAULT_SOUND_RECIPE_ID,
    calculateSuggestedHeadroomDb,
    cloneSoundRecipe,
    equalizerSettingsFromRecipe,
    scaleSoundRecipeIntensity,
    type SoundRecipe,
} from '../audio/soundRecipe';
import { resolveOfficialSoundscapeVariant, type SoundscapeStyleMode } from '../audio/officialSoundscapes';
import { validateAndSanitizeSoundRecipe, type TuningTrustLevel } from '../audio/safeTuningEngine';
import {
    applyLocalFeedbackRefinement,
    generateAbBlindPair,
    generateSimplePresetRecipe,
    type AiTunerFeedbackId,
    type AiTunerMode,
    type AiTunerSimplePresetId,
} from '../audio/aiTunerEngine';
import {
    getCurrentAiHistoryEntry,
    pushAiTunerHistory,
    readStoredAiTunerSession,
    writeStoredAiTunerSession,
    type AiTunerSessionState,
} from '../audio/aiTunerStore';
import { requestAiTunerGeneration } from '../audio/aiTunerClient';
import {
    TingyuProPlugin,
    canUseCloudAiTuning,
    createDefaultPromoCampaignSnapshot,
    normalizeProEntitlementSnapshot,
    readCachedProEntitlement,
    resolveCloudAiUnavailableReason,
    writeCachedProEntitlement,
    type ProEntitlementSnapshot,
    type ProPromoCampaignPayload,
    type ProPromoCampaignSnapshot,
} from '../audio/proEntitlementStore';
import {
    deleteSoundRecipeFromCollection,
    duplicateSoundRecipeInCollection,
    exportSoundRecipeJson,
    importSoundRecipeJson,
    readStoredSoundRecipeCollection,
    renameSoundRecipeInCollection,
    saveSoundRecipeToCollection,
    writeStoredSoundRecipeCollection,
    type SoundRecipeCollectionState,
} from '../audio/soundRecipeStore';
import { getStoredBoolean, setStoredBoolean } from './storagePrimitives';
import { setStatusMessage } from './useStatusMessageStore';
import i18n from '../i18n/config';
import { shufflePlayback } from '../services/shufflePlayback';
import { getTingyuPlayback } from '../platform/tingyuPlayback';
import { isCapacitorAndroid } from '../platform/runtime';
import {
    nextPlaybackMode,
    resolvePlaybackMode,
    resolvePlaybackModeState,
    type PlaybackMode,
} from '../utils/playbackMode';

export const CACHE_SIZE_KEY = 'folia_cache_size';

export const ENABLE_MEDIA_CACHE_KEY = 'folia_enable_media_cache';

/** What the toggle used to write to, before it was corrected to the prefixed key above. */
export const LEGACY_ENABLE_MEDIA_CACHE_KEY = 'enable_media_cache';

export const MEDIA_CACHE_LIMIT_GB_KEY = 'folia_media_cache_limit_gb';

/** Lab switch: start the restored last session playing instead of waiting for a press. */
export const AUTO_PLAY_ON_LAUNCH_KEY = 'folia_auto_play_on_launch';

export const ENABLE_TRANSCODE_FALLBACK_KEY = 'folia_enable_transcode_fallback';

/** Whether finished plays of online NetEase tracks are reported to the signed-in account. */
export const NETEASE_SCROBBLE_KEY = 'folia_netease_scrobble';

/** Whether pause fades out and resume fades in (services/playbackFade). On unless switched off. */
export const PLAYBACK_FADE_KEY = 'folia_playback_fade_enabled';

/**
 * Whether a song that cannot be played for an account restriction or an unknown reason counts down to
 * a skip, like a taken-down one (services/playbackRecovery/playbackFailurePolicy). Off unless asked for.
 */
export const AUTO_SKIP_UNPLAYABLE_KEY = 'folia_auto_skip_unplayable';

/** Whether queue/collection shuffling keeps unplayed tracks in the current round ahead of played ones. Off by default. */
export const SHUFFLE_ROUND_NO_REPEAT_KEY = 'folia_shuffle_round_no_repeat';

/** Whether Tingyu keeps playing when another app requests or plays audio. Off by default. */
export const ALLOW_SIMULTANEOUS_PLAYBACK_KEY = 'folia_allow_simultaneous_playback';

const syncNativeAudioFocusPolicy = (allowSimultaneous: boolean) => {
    if (!isCapacitorAndroid()) return;
    try {
        const native = getTingyuPlayback<{ command?: (payload: object) => Promise<unknown> }>();
        void native.command?.({ action: 'audioFocusPolicy', allowSimultaneous })?.catch(() => {});
    } catch {
        // Ignore when native bridge is unavailable (e.g. tests or non-Android).
    }
};

/** Gigabytes of cached audio to keep. Zero is the listener asking for no ceiling at all. */
export const DEFAULT_MEDIA_CACHE_LIMIT_GB = 5;

export type AudioQuality = AudioQualityPreference;
function readQualityProfiles(): QualityProfiles {
    if (typeof window === 'undefined') return normalizeQualityProfiles(null,null);
    const legacy=localStorage.getItem('default_audio_quality');
    try { return normalizeQualityProfiles(JSON.parse(localStorage.getItem(QUALITY_PROFILES_KEY)??'null'),legacy); }
    catch { return normalizeQualityProfiles(null,legacy); }
}
const initialProfiles=readQualityProfiles();
type QualityProfileBridge={
    setQualityProfiles(options:{profiles:QualityProfiles}):Promise<{network:QualityNetwork}>;
    getQualityNetwork():Promise<{network:QualityNetwork}>;
    addListener(name:'qualityNetwork',listener:(event:{network:QualityNetwork})=>void):Promise<{remove:()=>Promise<void>}>;
};
let profileSync:Promise<unknown>=Promise.resolve();
let lastNativeProfileSignature='';
const storeNetwork=(network:QualityNetwork)=>{
    if(network!=='wifi'&&network!=='mobile') return;
    const state=useAudioSettingsStore.getState();
    if(state.qualityNetwork===network) return;
    useAudioSettingsStore.setState({qualityNetwork:network,audioQuality:state.qualityProfiles[network].default});
};
function syncQualityProfilesToNative(profiles:QualityProfiles):Promise<unknown>{
    if(!isCapacitorAndroid()) return Promise.resolve();
    const signature=JSON.stringify(profiles);
    profileSync=profileSync.catch(()=>{}).then(async()=>{
        if(signature===lastNativeProfileSignature) return;
        const result=await getTingyuPlayback<QualityProfileBridge>().setQualityProfiles({profiles});
        lastNativeProfileSignature=signature;
        storeNetwork(result.network);
    }).catch(()=>{});
    return profileSync;
}
export async function refreshQualityNetwork():Promise<void>{
    if(!isCapacitorAndroid()) return;
    await syncQualityProfilesToNative(useAudioSettingsStore.getState().qualityProfiles);
    try { storeNetwork((await getTingyuPlayback<QualityProfileBridge>().getQualityNetwork()).network); } catch { /* conservative mobile fallback */ }
}
export function watchQualityNetwork():()=>void {
    if(!isCapacitorAndroid()) return ()=>{};
    let closed=false;
    let remove:(()=>Promise<void>)|undefined;
    void getTingyuPlayback<QualityProfileBridge>().addListener('qualityNetwork',event=>storeNetwork(event.network))
        .then(handle=>{if(closed) void handle.remove();else remove=()=>handle.remove();}).catch(()=>{});
    void refreshQualityNetwork();
    return ()=>{closed=true;void remove?.();};
}
export function preferredQualityForSong(song:SongResult|null|undefined,fallback?:AudioQualityPreference):AudioQualityPreference {
    const s=useAudioSettingsStore.getState();
    return isCapacitorAndroid()?qualityForSong(s.qualityProfiles,s.qualityNetwork,song):(fallback??s.audioQuality);
}
export function preferredQualityForProvider(provider:string|null|undefined,fallback?:AudioQualityPreference):AudioQualityPreference {
    const s=useAudioSettingsStore.getState();
    return isCapacitorAndroid()?qualityForProvider(s.qualityProfiles,s.qualityNetwork,provider):(fallback??s.audioQuality);
}

export const resolveStoredAudioQuality = (saved: string | null): AudioQuality => (
    isAudioQualityPreference(saved) ? saved : 'high'
);

/**
 * Reads the media cache toggle, honouring the key its own setter used to write to.
 *
 * The setter wrote a bare 'enable_media_cache' while startup read the folia-prefixed key, so the
 * setting silently reverted to off on every restart. Anyone who switched it on has their real
 * preference sitting under the legacy key, and simply correcting the setter would throw that
 * away once more - so read it as a fallback and promote it to the canonical key.
 */
export const readStoredEnableMediaCache = (): boolean => {
    if (typeof window === 'undefined') {
        return false;
    }

    const canonical = localStorage.getItem(ENABLE_MEDIA_CACHE_KEY);
    if (canonical !== null) {
        return canonical === 'true';
    }

    const legacy = localStorage.getItem(LEGACY_ENABLE_MEDIA_CACHE_KEY);
    if (legacy === null) {
        return false;
    }

    localStorage.setItem(ENABLE_MEDIA_CACHE_KEY, legacy);
    return legacy === 'true';
};

export const readStoredMediaCacheLimitGb = (): number => {
    if (typeof window === 'undefined') {
        return DEFAULT_MEDIA_CACHE_LIMIT_GB;
    }

    const saved = localStorage.getItem(MEDIA_CACHE_LIMIT_GB_KEY);
    const parsed = saved === null ? NaN : Number(saved);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_MEDIA_CACHE_LIMIT_GB;
};

const readStoredAudioQuality = (): AudioQuality => {
    if (typeof window === 'undefined') {
        return 'high';
    }

    const saved = localStorage.getItem('default_audio_quality');
    const quality = resolveStoredAudioQuality(saved);
    if (saved === 'exhigh') {
        localStorage.setItem('default_audio_quality', 'high');
    }
    return quality;
};

const readStoredQueueAddBehavior = (): QueueAddBehavior => {
    if (typeof window === 'undefined') {
        return 'next';
    }

    const saved = localStorage.getItem('queue_add_behavior');
    return saved === 'append' ? 'append' : 'next';
};

const readStoredAudioOutputDeviceId = (): string => {
    if (typeof window === 'undefined') {
        return '';
    }

    return localStorage.getItem('audio_output_device_id') ?? '';
};

const readStoredLoopMode = (): 'off' | 'all' | 'one' => {
    if (typeof window === 'undefined') {
        return 'off';
    }

    const saved = localStorage.getItem('player_loop_mode');
    return saved === 'all' || saved === 'one' ? saved : 'off';
};

const readStoredVolume = () => {
    if (typeof window === 'undefined') {
        return 1;
    }

    const saved = localStorage.getItem('player_volume');
    const parsed = saved !== null ? parseFloat(saved) : 1;
    return Number.isFinite(parsed) ? parsed : 1;
};

export type AudioSettingsState = {
    audioQuality: AudioQuality;
    qualityProfiles: QualityProfiles;
    qualityNetwork: QualityNetwork;
    setQualityProfile: (network:QualityNetwork,provider:string|null,quality:AudioQualityPreference|null)=>void;
    enableMediaCache: boolean;
    /** Gigabytes of cached audio to keep before the oldest is dropped. Zero means no ceiling. */
    mediaCacheLimitGb: number;
    queueAddBehavior: QueueAddBehavior;
    /** Whether entering the app starts the restored session by itself. Off unless asked for. */
    autoPlayOnLaunch: boolean;
    /** Electron-only recovery for local and Navidrome formats Chromium cannot decode. */
    enableTranscodeFallback: boolean;
    /** Report finished plays of online NetEase tracks to the signed-in account. Off by default. */
    neteaseScrobbleEnabled: boolean;
    /** Short fade when pausing and resuming instead of cutting the sound. On by default. */
    playbackFadeEnabled: boolean;
    /** Count down to a skip when a song is restricted or fails for an unknown reason. Off by default. */
    autoSkipUnplayable: boolean;
    /** Keep playing even when other apps play audio (without ducking/pausing on media focus loss). Off by default. */
    allowSimultaneousPlayback: boolean;
    audioOutputDeviceId: string;
    audioEqualizerSettings: AudioEqualizerSettings;
    soundRecipeCollection: SoundRecipeCollectionState;
    soundBypass: boolean;
    isAudioEqualizerOpen: boolean;
    aiTunerSession: AiTunerSessionState;
    aiTunerBusy: boolean;
    aiTunerError: string | null;
    aiTunerNotice: string | null;
    preferCloudAi: boolean;
    proEntitlement: ProEntitlementSnapshot;
    sharedAiQuota: number | null;
    refreshSharedAiQuota: () => Promise<void>;
    proBusy: boolean;
    proNotice: string | null;
    proError: string | null;
    proRecoveryCode: string | null;
    proPromo: ProPromoCampaignSnapshot;
    volume: number;
    isMuted: boolean;
    loopMode: 'off' | 'all' | 'one';
    shuffleEnabled: boolean;
    shuffleRoundNoRepeat: boolean;
    handleSetShuffleEnabled: (enabled: boolean) => void;
    handleSetPlaybackMode: (mode: PlaybackMode) => void;
    handleTogglePlaybackMode: (isFmMode?: boolean) => void;
    handleToggleShuffleRoundNoRepeat: (enable: boolean) => void;
    setAudioQuality: (quality: AudioQuality) => void;
    handleToggleMediaCache: (enable: boolean) => void;
    handleSetMediaCacheLimitGb: (gigabytes: number) => void;
    handleSetQueueAddBehavior: (behavior: QueueAddBehavior) => void;
    handleToggleAutoPlayOnLaunch: (enable: boolean) => void;
    handleToggleTranscodeFallback: (enable: boolean) => void;
    handleToggleNeteaseScrobble: (enable: boolean) => void;
    handleTogglePlaybackFade: (enable: boolean) => void;
    handleToggleAutoSkipUnplayable: (enable: boolean) => void;
    handleToggleAllowSimultaneousPlayback: (enable: boolean) => void;
    handleSetAudioOutputDeviceId: (deviceId: string) => void;
    handleSetAudioEqualizerSettings: (settings: AudioEqualizerSettings) => void;
    handleApplyAudioSoundPreset: (modeId: AudioEqualizerModeId) => void;
    handleSetSoundBypass: (bypass: boolean) => void;
    handleApplySoundRecipe: (
        recipeOrId: string | SoundRecipe,
        options?: { trust?: TuningTrustLevel; intensity?: number },
    ) => { ok: boolean; error?: string; warnings?: string[] };
    handleSetSoundRecipeIntensity: (intensity: number) => void;
    handleSetSoundscapeStyleMode: (mode: SoundscapeStyleMode) => void;
    handleToggleVintageVinylNoise: (enabled: boolean) => void;
    handleSaveActiveAsCustomRecipe: (name?: string) => { ok: boolean; error?: string; recipe?: SoundRecipe };
    handleSaveSoundRecipe: (
        recipeInput: unknown,
        options?: { trust?: TuningTrustLevel; setActive?: boolean },
    ) => { ok: boolean; error?: string; recipe?: SoundRecipe; warnings?: string[] };
    handleDuplicateSoundRecipe: (sourceId: string, name?: string) => { ok: boolean; error?: string; recipe?: SoundRecipe };
    handleRenameSoundRecipe: (recipeId: string, name: string) => { ok: boolean; error?: string; recipe?: SoundRecipe };
    handleDeleteSoundRecipe: (recipeId: string) => { ok: boolean; error?: string };
    handleUndoSoundRecipe: () => boolean;
    handleRestoreDefaultSoundRecipe: () => void;
    handleImportSoundRecipeJson: (
        rawJson: string,
        setActive?: boolean,
    ) => { ok: boolean; error?: string; recipe?: SoundRecipe; warnings?: string[] };
    exportActiveSoundRecipeJson: (recipeId?: string) => string | null;
    openAudioEqualizer: () => void;
    closeAudioEqualizer: () => void;
    handleSetAiTunerMode: (mode: AiTunerMode) => void;
    handleRunAiSimplePreset: (presetId: AiTunerSimplePresetId) => void;
    handleApplyAiFeedback: (feedbackId: AiTunerFeedbackId) => void;
    handleSubmitAiFreePrompt: (prompt: string) => Promise<void>;
    handleContinueAiPrompt: (prompt: string) => Promise<void>;
    handleCancelAiGeneration: () => void;
    handleStartAiAbBlind: () => void;
    handleSwitchAiAbSlot: (slot: 'A' | 'B') => void;
    handlePickAiAbWinner: (winner: 'A' | 'B') => void;
    handleUndoAiTuner: () => boolean;
    handleRedoAiTuner: () => boolean;
    handleRegenerateAiTuner: () => Promise<void>;
    handleSaveAiRecipe: (customName?: string) => { ok: boolean; error?: string; recipe?: SoundRecipe };
    handleTogglePreferCloudAi: (prefer: boolean) => void;
    handleSyncNativeProStatus: (snapshot?: ProEntitlementSnapshot) => Promise<void>;
    handleRefreshPromoStatus: () => Promise<void>;
    handleClaimPromoCampaign: (campaignId?: string) => Promise<{ ok: boolean; preservedExistingPro?: boolean; message?: string }>;
    handleDismissProRecoveryCode: () => void;
    handleSetVolume: (val: number) => void;
    /** Sets the mute switch; the same value is a no-op. */
    handleSetMuted: (muted: boolean) => void;
    handleToggleMute: () => void;
    /** Sets the repeat mode; the mode already in effect is a no-op. */
    handleSetLoopMode: (mode: 'off' | 'all' | 'one') => void;
    handleToggleLoopMode: (isFmMode?: boolean) => void;
};

let activeAiAbortController: AbortController | null = null;

async function runAiFreePromptGeneration(
    get: () => AudioSettingsState,
    set: (partial: Partial<AudioSettingsState>) => void,
    rawPrompt: string,
    continueFromCurrent: boolean,
): Promise<void> {
    const trimmed = rawPrompt.trim();
    if (!trimmed) {
        set({ aiTunerBusy: false, aiTunerError: '请先选择预设感觉或输入调音描述。' });
        return;
    }
    const ent = get().proEntitlement;
    const sharedQuota = get().sharedAiQuota;
    if (sharedQuota !== null ? sharedQuota <= 0 : !canUseCloudAiTuning(ent)) {
        set({
            aiTunerBusy: false,
            aiTunerError: resolveCloudAiUnavailableReason(ent)
                || '请先兑换 Pro 卡密或加入内部测试白名单，且确保剩余 AI 额度大于 0。',
        });
        return;
    }

    const session = get().aiTunerSession;
    const currentEntry = getCurrentAiHistoryEntry(session);
    const fallbackActive = get().soundRecipeCollection.recipes.find(
        r => r.id === get().soundRecipeCollection.activeRecipeId && r.id !== 'builtin-flat',
    ) ?? null;
    const baseRecipe = continueFromCurrent ? (currentEntry?.recipe ?? fallbackActive) : null;
    const isFollowUp = Boolean(continueFromCurrent && baseRecipe);

    if (activeAiAbortController) {
        activeAiAbortController.abort();
    }
    const controller = new AbortController();
    activeAiAbortController = controller;
    set({ aiTunerBusy: true, aiTunerError: null });

    const targetChannel = isCapacitorAndroid() ? 'media3' : 'web_audio';
    const recentHistory = session.history.slice(-2).flatMap(h => ([
        { role: 'user' as const, content: h.prompt },
        { role: 'assistant' as const, content: h.explanation },
    ]));
    const res = await requestAiTunerGeneration({
        prompt: trimmed,
        currentRecipe: baseRecipe,
        continueFromCurrent: isFollowUp,
        targetChannel,
        remoteEnabled: true,
        preferNativeProBridge: isCapacitorAndroid(),
        history: recentHistory,
        signal: controller.signal,
    });
    if (activeAiAbortController === controller) {
        activeAiAbortController = null;
    }
    if (!res.ok) {
        set({ aiTunerBusy: false, aiTunerError: res.message });
        return;
    }
    const resolved = resolveAudioEqualizerSettings({
        ...equalizerSettingsFromRecipe(res.recipe, get().audioEqualizerSettings, true),
        headroomDb: res.recipe.params.headroomDb,
        bypass: false,
    });
    writeStoredAudioEqualizerSettings(resolved);
    const nextSession = pushAiTunerHistory({
        ...session,
        mode: 'free',
        lastPrompt: isFollowUp ? session.lastPrompt : trimmed,
        abSession: null,
    }, {
        prompt: trimmed,
        explanation: res.explanation,
        recipe: res.recipe,
        sourceMode: res.sourceMode,
    });
    writeStoredAiTunerSession(nextSession);
    const currentEnt = get().proEntitlement;
    const confirmedAvail = res.sourceMode === 'remote_ai'
        ? (typeof res.availableQuota === 'number' ? Math.max(0, res.availableQuota)
            : typeof res.remainingQuota === 'number' ? Math.max(0, res.remainingQuota) : null)
        : null;
    const nextEnt = (res.sourceMode === 'remote_ai' && typeof res.remainingQuota === 'number')
        ? normalizeProEntitlementSnapshot({
            ...currentEnt,
            aiCallsRemaining: Math.max(0, res.remainingQuota),
            promoAiCallsRemaining: currentEnt.entitlementSource === 'promo_trial'
                ? Math.max(0, res.remainingQuota)
                : currentEnt.promoAiCallsRemaining,
        })
        : currentEnt;
    if (nextEnt !== currentEnt) {
        writeCachedProEntitlement(nextEnt);
    }
    set({
        audioEqualizerSettings: resolved,
        soundBypass: false,
        aiTunerBusy: false,
        aiTunerSession: nextSession,
        proEntitlement: nextEnt,
        ...(confirmedAvail !== null ? { sharedAiQuota: confirmedAvail } : {}),
        aiTunerError: null,
        aiTunerNotice: res.explanation,
    });
    if (res.sourceMode === 'remote_ai') {
        void get().handleSyncNativeProStatus();
    }
}

function mapPromoPayloadToSnapshot(
    campaign: ProPromoCampaignPayload | null | undefined,
    flags: { active?: boolean; visible?: boolean; claimed?: boolean; isPreview?: boolean; soldOut?: boolean; notice?: string; error?: string },
): ProPromoCampaignSnapshot {
    if (!campaign || !flags.active) {
        return {
            ...createDefaultPromoCampaignSnapshot(),
            notice: flags.notice ?? '',
            error: flags.error ?? '',
        };
    }
    const isPreview = Boolean(flags.isPreview ?? campaign.isPreview ?? campaign.previewOnly);
    const endsAt = Number(campaign.endsAt || 0);
    if (!isPreview && endsAt > 0 && Date.now() >= endsAt) {
        return {
            ...createDefaultPromoCampaignSnapshot(),
            notice: flags.notice ?? '',
            error: flags.error ?? '',
        };
    }
    const maxClaims = Math.max(0, Number(campaign.maxClaims || 0));
    const remainingClaims = Math.max(0, Number(campaign.remainingClaims || 0));
    const claimed = isPreview ? false : Boolean(flags.claimed ?? campaign.claimed);
    const soldOut = Boolean(flags.soldOut ?? campaign.soldOut ?? (maxClaims > 0 && remainingClaims <= 0));
    return {
        visible: Boolean(flags.visible),
        active: Boolean(flags.active),
        claimed,
        isPreview,
        soldOut,
        aiEnabled: campaign.aiEnabled !== false,
        claimPaused: campaign.claimPaused === true,
        campaignId: campaign.id || '',
        name: campaign.name || '听屿音效 Pro · 限免体验活动',
        subtitle: campaign.subtitle || '',
        description: campaign.description || '',
        maxClaims,
        claimedCount: Math.max(0, Number(campaign.claimedCount || 0)),
        remainingClaims,
        trialDays: Math.max(1, Number(campaign.trialDays || 7)),
        aiCallsPerClaim: Math.max(0, Number(campaign.aiCallsPerClaim || 0)),
        startsAt: Number(campaign.startsAt || 0),
        endsAt,
        claimStatus: campaign.claimStatus || '',
        busy: false,
        notice: flags.notice ?? '',
        error: flags.error ?? '',
    };
}

export const useAudioSettingsStore = create<AudioSettingsState>((set, get) => ({
    audioQuality: isCapacitorAndroid()?initialProfiles.mobile.default:readStoredAudioQuality(),
    qualityProfiles: initialProfiles,
    qualityNetwork: 'mobile',
    setQualityProfile: (network,provider,quality) => {
        if (network!=='wifi'&&network!=='mobile') return;
        if(provider!==null && quality!==null && !getDefaultQualityOptionsForProvider(provider).some(o=>o.id===quality)) return;
        if(provider===null && !isAudioQualityPreference(quality)) return;
        const old=get().qualityProfiles;
        const profile={...old[network],providers:{...old[network].providers}};
        if(provider===null) profile.default=quality!;
        else if(quality===null) delete profile.providers[provider];
        else profile.providers[provider]=quality;
        const profiles={...old,[network]:profile};
        if(typeof window!=='undefined') {
            localStorage.setItem(QUALITY_PROFILES_KEY,JSON.stringify(profiles));
            // Retain the legacy setting for older/desktop code without replacing either network profile.
            localStorage.setItem('default_audio_quality',profiles.wifi.default);
        }
        set({qualityProfiles:profiles,audioQuality:profiles[get().qualityNetwork].default});
        void syncQualityProfilesToNative(profiles);
    },
    enableMediaCache: readStoredEnableMediaCache(),
    mediaCacheLimitGb: readStoredMediaCacheLimitGb(),
    queueAddBehavior: readStoredQueueAddBehavior(),
    autoPlayOnLaunch: getStoredBoolean(AUTO_PLAY_ON_LAUNCH_KEY, false),
    enableTranscodeFallback: getStoredBoolean(
        ENABLE_TRANSCODE_FALLBACK_KEY,
        typeof window !== 'undefined' && Boolean(window.electron?.requestTranscodeFallback),
    ),
    // Off unless asked for: it writes to the listener's music account, so it is never a default.
    neteaseScrobbleEnabled: getStoredBoolean(NETEASE_SCROBBLE_KEY, false),
    playbackFadeEnabled: getStoredBoolean(PLAYBACK_FADE_KEY, true),
    // Off unless asked for: skipping a song the listener picked is not something to do by default.
    autoSkipUnplayable: getStoredBoolean(AUTO_SKIP_UNPLAYABLE_KEY, false),
    shuffleRoundNoRepeat: getStoredBoolean(SHUFFLE_ROUND_NO_REPEAT_KEY, false),
    allowSimultaneousPlayback: (() => {
        const enabled = getStoredBoolean(ALLOW_SIMULTANEOUS_PLAYBACK_KEY, false);
        if (enabled) syncNativeAudioFocusPolicy(true);
        return enabled;
    })(),
    audioOutputDeviceId: readStoredAudioOutputDeviceId(),
    audioEqualizerSettings: readStoredAudioEqualizerSettings(),
    soundRecipeCollection: readStoredSoundRecipeCollection(),
    soundBypass: readStoredAudioEqualizerSettings().bypass === true,
    isAudioEqualizerOpen: false,
    aiTunerSession: readStoredAiTunerSession(),
    aiTunerBusy: false,
    aiTunerError: null,
    aiTunerNotice: null,
    preferCloudAi: false,
    proEntitlement: readCachedProEntitlement(),
    sharedAiQuota: null,
    refreshSharedAiQuota: async () => {
        try {
            const cached = await TingyuProPlugin.getCachedSharedAiStatus?.();
            if (cached?.ok) {
                if (cached.hasConfirmedQuota && Number.isFinite(cached.availableQuota ?? cached.remainingQuota)) {
                    set({ sharedAiQuota: Math.max(0, (cached.availableQuota ?? cached.remainingQuota)!) });
                } else if (cached.status === 'unavailable') {
                    set({ sharedAiQuota: 0 });
                }
            }
        } catch { /* 缓存查询失败不阻塞实时请求 */ }
        try {
            const result = await TingyuProPlugin.getSharedAiStatus();
            if (result.ok) {
                const quota = result.availableQuota ?? result.remainingQuota;
                if (Number.isFinite(quota)) {
                    set({ sharedAiQuota: result.entitled && result.remoteEnabled ? Math.max(0, quota!) : 0 });
                }
            } else if (result.hasCachedQuota && Number.isFinite(result.cachedAvailableQuota)) {
                set({ sharedAiQuota: Math.max(0, result.cachedAvailableQuota!) });
            } else if (result.code === 'unauthorized' || result.code === 'pro_device_not_bound' || result.code === 'device_revoked') {
                set({ sharedAiQuota: 0 });
            }
        } catch { /* Keep the existing confirmed cache or fallback on old native bridges. */ }
    },
    proBusy: false,
    proNotice: null,
    proError: null,
    proRecoveryCode: null,
    proPromo: createDefaultPromoCampaignSnapshot(),
    volume: readStoredVolume(),
    isMuted: getStoredBoolean('player_is_muted', false),
    loopMode: readStoredLoopMode(),
    shuffleEnabled: (() => {
        const enabled = getStoredBoolean('player_shuffle_enabled', false);
        shufflePlayback.setEnabled(enabled);
        return enabled;
    })(),
    setAudioQuality: (quality) => {
        if (isCapacitorAndroid()) { get().setQualityProfile(get().qualityNetwork,null,quality); return; }
        if (typeof window !== 'undefined') {
            localStorage.setItem('default_audio_quality', quality);
        }
        set({ audioQuality: quality });
    },
    handleToggleMediaCache: (enable) => {
        setStoredBoolean(ENABLE_MEDIA_CACHE_KEY, enable);
        set({ enableMediaCache: enable });
    },
    handleSetMediaCacheLimitGb: (gigabytes) => {
        const next = Number.isFinite(gigabytes) && gigabytes >= 0 ? gigabytes : DEFAULT_MEDIA_CACHE_LIMIT_GB;
        if (typeof window !== 'undefined') {
            localStorage.setItem(MEDIA_CACHE_LIMIT_GB_KEY, String(next));
        }
        set({ mediaCacheLimitGb: next });
    },
    handleSetQueueAddBehavior: (behavior) => {
        if (typeof window !== 'undefined') {
            localStorage.setItem('queue_add_behavior', behavior);
        }
        set({ queueAddBehavior: behavior });
        setStatusMessage({
            type: 'info',
            text: i18n.t('notifications.' + (behavior === 'next' ? 'queueInsertNext' : 'queueAppend')),
        });
    },
    handleToggleAutoPlayOnLaunch: (enable) => {
        setStoredBoolean(AUTO_PLAY_ON_LAUNCH_KEY, enable);
        set({ autoPlayOnLaunch: enable });
        setStatusMessage({
            type: 'info',
            text: i18n.t('notifications.' + (enable ? 'autoPlayOnLaunchOn' : 'autoPlayOnLaunchOff')),
        });
    },
    handleToggleTranscodeFallback: (enable) => {
        setStoredBoolean(ENABLE_TRANSCODE_FALLBACK_KEY, enable);
        set({ enableTranscodeFallback: enable });
    },
    handleToggleNeteaseScrobble: (enable) => {
        setStoredBoolean(NETEASE_SCROBBLE_KEY, enable);
        set({ neteaseScrobbleEnabled: enable });
    },
    handleTogglePlaybackFade: (enable) => {
        setStoredBoolean(PLAYBACK_FADE_KEY, enable);
        set({ playbackFadeEnabled: enable });
    },
    handleToggleAutoSkipUnplayable: (enable) => {
        setStoredBoolean(AUTO_SKIP_UNPLAYABLE_KEY, enable);
        set({ autoSkipUnplayable: enable });
    },
    handleToggleShuffleRoundNoRepeat: (enable) => {
        setStoredBoolean(SHUFFLE_ROUND_NO_REPEAT_KEY, enable);
        set({ shuffleRoundNoRepeat: enable });
    },
    handleToggleAllowSimultaneousPlayback: (enable) => {
        setStoredBoolean(ALLOW_SIMULTANEOUS_PLAYBACK_KEY, enable);
        set({ allowSimultaneousPlayback: enable });
        syncNativeAudioFocusPolicy(enable);
    },
    handleSetAudioOutputDeviceId: (deviceId) => {
        set({ audioOutputDeviceId: deviceId });
        if (typeof window === 'undefined') {
            return;
        }

        if (deviceId) {
            localStorage.setItem('audio_output_device_id', deviceId);
        } else {
            localStorage.removeItem('audio_output_device_id');
        }
    },
    handleSetAudioEqualizerSettings: (settings) => {
        const currentBypass = get().soundBypass;
        const resolved = resolveAudioEqualizerSettings({
            ...settings,
            headroomDb: settings.headroomDb ?? calculateSuggestedHeadroomDb(settings.gains, settings.effects),
            bypass: settings.bypass ?? currentBypass,
        });
        writeStoredAudioEqualizerSettings(resolved);
        set({ audioEqualizerSettings: resolved, soundBypass: resolved.bypass === true });
    },
    // Applies a built-in sound preset or a saved custom slot, and turns processing on.
    handleApplyAudioSoundPreset: (modeId) => {
        const current = get().audioEqualizerSettings;
        const source = isAudioEqualizerCustomSlotId(modeId)
            ? current.customSlots[getAudioEqualizerCustomSlotIndex(modeId)]
            : AUDIO_SOUND_PRESETS[modeId];
        if (!source) {
            return;
        }

        const resolved = resolveAudioEqualizerSettings({
            ...current,
            enabled: true,
            preset: modeId,
            gains: [...source.gains],
            effects: { ...source.effects },
            headroomDb: calculateSuggestedHeadroomDb(source.gains, source.effects),
            bypass: false,
        });
        const collection = get().soundRecipeCollection;
        const builtinId = modeId.startsWith('custom') ? collection.activeRecipeId : `builtin-${modeId}`;
        const nextCollection: SoundRecipeCollectionState = collection.recipes.some(r => r.id === builtinId)
            ? {
                ...collection,
                previousRecipeId: collection.activeRecipeId !== builtinId ? collection.activeRecipeId : collection.previousRecipeId,
                activeRecipeId: builtinId,
            }
            : collection;
        writeStoredAudioEqualizerSettings(resolved);
        writeStoredSoundRecipeCollection(nextCollection);
        set({ audioEqualizerSettings: resolved, soundRecipeCollection: nextCollection, soundBypass: false });
    },
    handleSetSoundBypass: (bypass) => {
        const current = get().audioEqualizerSettings;
        const resolved = resolveAudioEqualizerSettings({ ...current, bypass });
        writeStoredAudioEqualizerSettings(resolved);
        set({ audioEqualizerSettings: resolved, soundBypass: bypass });
    },
    handleApplySoundRecipe: (recipeOrId, options = {}) => {
        const collection = get().soundRecipeCollection;
        const candidate = typeof recipeOrId === 'string'
            ? collection.recipes.find(r => r.id === recipeOrId)
            : recipeOrId;
        if (!candidate) return { ok: false, error: 'recipe_not_found' };
        const checked = validateAndSanitizeSoundRecipe(candidate, { trust: options.trust });
        if (!checked.ok) return { ok: false, error: checked.error };
        const intensity = typeof options.intensity === 'number' && Number.isFinite(options.intensity)
            ? Math.min(1, Math.max(0, options.intensity))
            : 1;
        const variant = resolveOfficialSoundscapeVariant(
            checked.recipe,
            collection.activeStyleMode,
            { vintageVinylNoise: collection.vintageVinylNoise },
        );
        const scaled = scaleSoundRecipeIntensity(variant, intensity);
        const nextCollection: SoundRecipeCollectionState = {
            ...collection,
            previousRecipeId: collection.activeRecipeId !== checked.recipe.id ? collection.activeRecipeId : collection.previousRecipeId,
            activeRecipeId: collection.recipes.some(r => r.id === checked.recipe.id) ? checked.recipe.id : collection.activeRecipeId,
            activeIntensity: intensity,
        };
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(scaled, get().audioEqualizerSettings, true),
            headroomDb: scaled.params.headroomDb,
            bypass: false,
        });
        writeStoredAudioEqualizerSettings(resolved);
        writeStoredSoundRecipeCollection(nextCollection);
        set({ audioEqualizerSettings: resolved, soundRecipeCollection: nextCollection, soundBypass: false });
        return { ok: true, warnings: checked.warnings };
    },
    handleSetSoundRecipeIntensity: (intensity) => {
        const clamped = Number.isFinite(intensity) ? Math.min(1, Math.max(0, intensity)) : 1;
        const collection = get().soundRecipeCollection;
        const active = collection.recipes.find(r => r.id === collection.activeRecipeId);
        if (!active) return;
        const variant = resolveOfficialSoundscapeVariant(
            active,
            collection.activeStyleMode,
            { vintageVinylNoise: collection.vintageVinylNoise },
        );
        const scaled = scaleSoundRecipeIntensity(variant, clamped);
        const nextCollection: SoundRecipeCollectionState = {
            ...collection,
            activeIntensity: clamped,
        };
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(scaled, get().audioEqualizerSettings, true),
            headroomDb: scaled.params.headroomDb,
            bypass: get().soundBypass,
        });
        writeStoredAudioEqualizerSettings(resolved);
        writeStoredSoundRecipeCollection(nextCollection);
        set({ audioEqualizerSettings: resolved, soundRecipeCollection: nextCollection });
    },
    handleSetSoundscapeStyleMode: (mode) => {
        const nextMode: SoundscapeStyleMode = mode === 'vivid' ? 'vivid' : 'natural';
        const collection = get().soundRecipeCollection;
        const active = collection.recipes.find(r => r.id === collection.activeRecipeId);
        const nextCollection: SoundRecipeCollectionState = { ...collection, activeStyleMode: nextMode };
        if (!active) {
            writeStoredSoundRecipeCollection(nextCollection);
            set({ soundRecipeCollection: nextCollection });
            return;
        }
        const variant = resolveOfficialSoundscapeVariant(
            active,
            nextMode,
            { vintageVinylNoise: collection.vintageVinylNoise },
        );
        const scaled = scaleSoundRecipeIntensity(variant, collection.activeIntensity);
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(scaled, get().audioEqualizerSettings, get().audioEqualizerSettings.enabled),
            headroomDb: scaled.params.headroomDb,
            bypass: get().soundBypass,
        });
        writeStoredAudioEqualizerSettings(resolved);
        writeStoredSoundRecipeCollection(nextCollection);
        set({ audioEqualizerSettings: resolved, soundRecipeCollection: nextCollection });
    },
    handleToggleVintageVinylNoise: (enabled) => {
        const collection = get().soundRecipeCollection;
        const nextCollection: SoundRecipeCollectionState = { ...collection, vintageVinylNoise: enabled };
        const active = collection.recipes.find(r => r.id === collection.activeRecipeId);
        if (!active || active.id !== 'official-vintage') {
            writeStoredSoundRecipeCollection(nextCollection);
            set({ soundRecipeCollection: nextCollection });
            return;
        }
        const variant = resolveOfficialSoundscapeVariant(
            active,
            collection.activeStyleMode,
            { vintageVinylNoise: enabled },
        );
        const scaled = scaleSoundRecipeIntensity(variant, collection.activeIntensity);
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(scaled, get().audioEqualizerSettings, get().audioEqualizerSettings.enabled),
            headroomDb: scaled.params.headroomDb,
            bypass: get().soundBypass,
        });
        writeStoredAudioEqualizerSettings(resolved);
        writeStoredSoundRecipeCollection(nextCollection);
        set({ audioEqualizerSettings: resolved, soundRecipeCollection: nextCollection });
    },
    handleSaveActiveAsCustomRecipe: (name) => {
        const collection = get().soundRecipeCollection;
        const active = collection.recipes.find(r => r.id === collection.activeRecipeId);
        if (!active) return { ok: false, error: 'recipe_not_found' };
        const variant = resolveOfficialSoundscapeVariant(
            active,
            collection.activeStyleMode,
            { vintageVinylNoise: collection.vintageVinylNoise },
        );
        const scaled = scaleSoundRecipeIntensity(variant, collection.activeIntensity);
        const modeTag = collection.activeStyleMode === 'vivid' ? '鲜明' : '自然';
        const customName = name?.trim() || `${active.name.replace(/\s+(Galaxy|Pulse|Whisper|Vintage)$/i, '')}(${modeTag}) · 我的配方`;
        const copy = cloneSoundRecipe(scaled, { name: customName, source: 'user', tier: 'user_custom' });
        const res = saveSoundRecipeToCollection(collection, copy, { trust: 'user_explicit', setActive: true });
        if (!res.ok) return res;
        const nextState: SoundRecipeCollectionState = { ...res.state, activeIntensity: 1 };
        writeStoredSoundRecipeCollection(nextState);
        set({ soundRecipeCollection: nextState });
        return { ok: true, recipe: res.recipe };
    },
    handleSaveSoundRecipe: (recipeInput, options = {}) => {
        const res = saveSoundRecipeToCollection(get().soundRecipeCollection, recipeInput, options);
        if (!res.ok) return res;
        writeStoredSoundRecipeCollection(res.state);
        if (options.setActive) {
            const resolved = resolveAudioEqualizerSettings({
                ...equalizerSettingsFromRecipe(res.recipe, get().audioEqualizerSettings, true),
                headroomDb: res.recipe.params.headroomDb,
                bypass: false,
            });
            writeStoredAudioEqualizerSettings(resolved);
            set({ soundRecipeCollection: res.state, audioEqualizerSettings: resolved, soundBypass: false });
        } else {
            set({ soundRecipeCollection: res.state });
        }
        return { ok: true, recipe: res.recipe, warnings: res.warnings };
    },
    handleDuplicateSoundRecipe: (sourceId, name) => {
        const res = duplicateSoundRecipeInCollection(get().soundRecipeCollection, sourceId, { name });
        if (!res.ok) return res;
        writeStoredSoundRecipeCollection(res.state);
        set({ soundRecipeCollection: res.state });
        return { ok: true, recipe: res.recipe };
    },
    handleRenameSoundRecipe: (recipeId, name) => {
        const res = renameSoundRecipeInCollection(get().soundRecipeCollection, recipeId, name);
        if (!res.ok) return res;
        writeStoredSoundRecipeCollection(res.state);
        set({ soundRecipeCollection: res.state });
        return { ok: true, recipe: res.recipe };
    },
    handleDeleteSoundRecipe: (recipeId) => {
        const wasActive = get().soundRecipeCollection.activeRecipeId === recipeId;
        const res = deleteSoundRecipeFromCollection(get().soundRecipeCollection, recipeId);
        if (!res.ok) return res;
        writeStoredSoundRecipeCollection(res.state);
        if (wasActive) {
            const fallback = res.state.recipes.find(r => r.id === res.state.activeRecipeId);
            if (fallback) {
                const resolved = resolveAudioEqualizerSettings({
                    ...equalizerSettingsFromRecipe(fallback, get().audioEqualizerSettings, get().audioEqualizerSettings.enabled),
                    headroomDb: fallback.params.headroomDb,
                    bypass: false,
                });
                writeStoredAudioEqualizerSettings(resolved);
                set({ soundRecipeCollection: res.state, audioEqualizerSettings: resolved, soundBypass: false });
                return { ok: true };
            }
        }
        set({ soundRecipeCollection: res.state });
        return { ok: true };
    },
    handleUndoSoundRecipe: () => {
        const collection = get().soundRecipeCollection;
        if (!collection.previousRecipeId) return false;
        const prev = collection.recipes.find(r => r.id === collection.previousRecipeId);
        if (!prev) return false;
        const nextCollection: SoundRecipeCollectionState = {
            ...collection,
            activeRecipeId: prev.id,
            previousRecipeId: collection.activeRecipeId,
        };
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(prev, get().audioEqualizerSettings, true),
            headroomDb: prev.params.headroomDb,
            bypass: false,
        });
        writeStoredAudioEqualizerSettings(resolved);
        writeStoredSoundRecipeCollection(nextCollection);
        set({ soundRecipeCollection: nextCollection, audioEqualizerSettings: resolved, soundBypass: false });
        return true;
    },
    handleRestoreDefaultSoundRecipe: () => {
        const collection = get().soundRecipeCollection;
        const flat = collection.recipes.find(r => r.id === DEFAULT_SOUND_RECIPE_ID);
        if (!flat) return;
        const nextCollection: SoundRecipeCollectionState = {
            ...collection,
            previousRecipeId: collection.activeRecipeId !== flat.id ? collection.activeRecipeId : collection.previousRecipeId,
            activeRecipeId: flat.id,
        };
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(flat, get().audioEqualizerSettings, false),
            headroomDb: 0,
            bypass: false,
        });
        writeStoredAudioEqualizerSettings(resolved);
        writeStoredSoundRecipeCollection(nextCollection);
        set({ soundRecipeCollection: nextCollection, audioEqualizerSettings: resolved, soundBypass: false });
    },
    handleImportSoundRecipeJson: (rawJson, setActive = true) => {
        const res = importSoundRecipeJson(get().soundRecipeCollection, rawJson, { setActive });
        if (!res.ok) return res;
        writeStoredSoundRecipeCollection(res.state);
        if (setActive) {
            const resolved = resolveAudioEqualizerSettings({
                ...equalizerSettingsFromRecipe(res.recipe, get().audioEqualizerSettings, true),
                headroomDb: res.recipe.params.headroomDb,
                bypass: false,
            });
            writeStoredAudioEqualizerSettings(resolved);
            set({ soundRecipeCollection: res.state, audioEqualizerSettings: resolved, soundBypass: false });
        } else {
            set({ soundRecipeCollection: res.state });
        }
        return { ok: true, recipe: res.recipe, warnings: res.warnings };
    },
    exportActiveSoundRecipeJson: (recipeId) => exportSoundRecipeJson(get().soundRecipeCollection, recipeId),
    openAudioEqualizer: () => set({ isAudioEqualizerOpen: true }),
    closeAudioEqualizer: () => set({ isAudioEqualizerOpen: false }),
    handleSetAiTunerMode: (mode) => {
        const nextSession = { ...get().aiTunerSession, mode };
        writeStoredAiTunerSession(nextSession);
        set({ aiTunerSession: nextSession, aiTunerError: null });
    },
    handleRunAiSimplePreset: (presetId) => {
        const session = get().aiTunerSession;
        const generated = generateSimplePresetRecipe(presetId, session.surpriseStep);
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(generated.recipe, get().audioEqualizerSettings, true),
            headroomDb: generated.recipe.params.headroomDb,
            bypass: false,
        });
        writeStoredAudioEqualizerSettings(resolved);
        const nextSession = pushAiTunerHistory({
            ...session,
            mode: 'simple',
            activeSimplePresetId: generated.resolvedPresetId,
            surpriseStep: generated.nextSurpriseStep,
            abSession: null,
        }, {
            prompt: presetId,
            explanation: generated.explanation,
            recipe: generated.recipe,
            sourceMode: 'local_test',
        });
        writeStoredAiTunerSession(nextSession);
        set({
            audioEqualizerSettings: resolved,
            soundBypass: false,
            aiTunerSession: nextSession,
            aiTunerError: null,
            aiTunerNotice: generated.explanation,
        });
    },
    handleApplyAiFeedback: (feedbackId) => {
        const session = get().aiTunerSession;
        const currentEntry = getCurrentAiHistoryEntry(session);
        const baseRecipe = currentEntry?.recipe
            ?? get().soundRecipeCollection.recipes.find(r => r.id === get().soundRecipeCollection.activeRecipeId);
        if (!baseRecipe) return;
        const refined = applyLocalFeedbackRefinement(baseRecipe, feedbackId, {
            currentPresetId: session.activeSimplePresetId,
            surpriseStep: session.surpriseStep,
        });
        if (refined.satisfied) {
            set({ aiTunerNotice: refined.explanation, aiTunerError: null });
            return;
        }
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(refined.recipe, get().audioEqualizerSettings, true),
            headroomDb: refined.recipe.params.headroomDb,
            bypass: false,
        });
        writeStoredAudioEqualizerSettings(resolved);
        const nextSession = pushAiTunerHistory({
            ...session,
            activeSimplePresetId: refined.nextPresetId ?? session.activeSimplePresetId,
            surpriseStep: refined.nextSurpriseStep ?? session.surpriseStep,
            abSession: null,
        }, {
            prompt: feedbackId,
            explanation: refined.explanation,
            recipe: refined.recipe,
            sourceMode: 'local_test',
        });
        writeStoredAiTunerSession(nextSession);
        set({
            audioEqualizerSettings: resolved,
            soundBypass: false,
            aiTunerSession: nextSession,
            aiTunerError: null,
            aiTunerNotice: refined.explanation,
        });
    },
    handleSubmitAiFreePrompt: async (prompt) => {
        await runAiFreePromptGeneration(get, set, prompt, false);
    },
    handleContinueAiPrompt: async (prompt) => {
        await runAiFreePromptGeneration(get, set, prompt, true);
    },
    handleCancelAiGeneration: () => {
        if (activeAiAbortController) {
            activeAiAbortController.abort();
            activeAiAbortController = null;
        }
        set({ aiTunerBusy: false, aiTunerNotice: '已取消本次生成，当前音效未改变。' });
    },
    handleStartAiAbBlind: () => {
        const session = get().aiTunerSession;
        const currentEntry = getCurrentAiHistoryEntry(session);
        const baseRecipe = currentEntry?.recipe
            ?? get().soundRecipeCollection.recipes.find(r => r.id === get().soundRecipeCollection.activeRecipeId);
        if (!baseRecipe) return;
        const pair = generateAbBlindPair(baseRecipe, isCapacitorAndroid() ? 'media3' : 'web_audio');
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(pair.variantA, get().audioEqualizerSettings, true),
            headroomDb: pair.variantA.params.headroomDb,
            bypass: false,
        });
        writeStoredAudioEqualizerSettings(resolved);
        const nextSession: AiTunerSessionState = {
            ...session,
            abSession: {
                active: true,
                activeSlot: 'A',
                winner: null,
                variantA: pair.variantA,
                variantB: pair.variantB,
                summaryA: pair.summaryA,
                summaryB: pair.summaryB,
            },
        };
        set({
            audioEqualizerSettings: resolved,
            soundBypass: false,
            aiTunerSession: nextSession,
            aiTunerError: null,
            aiTunerNotice: '已进入 A/B 盲听：正在播放方案 A，可随时切换方案 B 或原声对比。',
        });
    },
    handleSwitchAiAbSlot: (slot) => {
        const session = get().aiTunerSession;
        const ab = session.abSession;
        if (!ab || !ab.active) return;
        const target = slot === 'B' ? ab.variantB : ab.variantA;
        const checked = validateAndSanitizeSoundRecipe(target, { trust: 'untrusted' });
        if (!checked.ok) {
            set({ aiTunerError: '方案切换校验失败，已保留上一个有效配方。' });
            return;
        }
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(checked.recipe, get().audioEqualizerSettings, true),
            headroomDb: checked.recipe.params.headroomDb,
            bypass: false,
        });
        writeStoredAudioEqualizerSettings(resolved);
        set({
            audioEqualizerSettings: resolved,
            soundBypass: false,
            aiTunerSession: {
                ...session,
                abSession: { ...ab, activeSlot: slot },
            },
            aiTunerError: null,
            aiTunerNotice: `正在试听方案 ${slot}（同一首歌曲无缝切换，零 Token 消耗）`,
        });
    },
    handlePickAiAbWinner: (winner) => {
        const session = get().aiTunerSession;
        const ab = session.abSession;
        if (!ab || !ab.active) return;
        const chosen = winner === 'B' ? ab.variantB : ab.variantA;
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(chosen, get().audioEqualizerSettings, true),
            headroomDb: chosen.params.headroomDb,
            bypass: false,
        });
        writeStoredAudioEqualizerSettings(resolved);
        const nextSession = pushAiTunerHistory({
            ...session,
            abSession: {
                ...ab,
                active: false,
                activeSlot: winner,
                winner,
            },
        }, {
            prompt: `ab-pick-${winner}`,
            explanation: `已选定方案 ${winner} 作为当前听感，可继续微调或直接保存。`,
            recipe: chosen,
            sourceMode: 'local_test',
        });
        writeStoredAiTunerSession(nextSession);
        set({
            audioEqualizerSettings: resolved,
            soundBypass: false,
            aiTunerSession: nextSession,
            aiTunerError: null,
            aiTunerNotice: `已选定方案 ${winner}，可继续微调或点击「保存配方」。`,
        });
    },
    handleUndoAiTuner: () => {
        const session = get().aiTunerSession;
        if (session.historyIndex <= 0) return false;
        const nextIndex = session.historyIndex - 1;
        const target = session.history[nextIndex];
        if (!target) return false;
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(target.recipe, get().audioEqualizerSettings, true),
            headroomDb: target.recipe.params.headroomDb,
            bypass: false,
        });
        writeStoredAudioEqualizerSettings(resolved);
        const nextSession: AiTunerSessionState = { ...session, historyIndex: nextIndex, abSession: null };
        writeStoredAiTunerSession(nextSession);
        set({
            audioEqualizerSettings: resolved,
            soundBypass: false,
            aiTunerSession: nextSession,
            aiTunerNotice: `已撤销回上一步：${target.explanation}`,
        });
        return true;
    },
    handleRedoAiTuner: () => {
        const session = get().aiTunerSession;
        if (session.historyIndex < 0 || session.historyIndex >= session.history.length - 1) return false;
        const nextIndex = session.historyIndex + 1;
        const target = session.history[nextIndex];
        if (!target) return false;
        const resolved = resolveAudioEqualizerSettings({
            ...equalizerSettingsFromRecipe(target.recipe, get().audioEqualizerSettings, true),
            headroomDb: target.recipe.params.headroomDb,
            bypass: false,
        });
        writeStoredAudioEqualizerSettings(resolved);
        const nextSession: AiTunerSessionState = { ...session, historyIndex: nextIndex, abSession: null };
        writeStoredAiTunerSession(nextSession);
        set({
            audioEqualizerSettings: resolved,
            soundBypass: false,
            aiTunerSession: nextSession,
            aiTunerNotice: `已恢复调整：${target.explanation}`,
        });
        return true;
    },
    handleRegenerateAiTuner: async () => {
        const session = get().aiTunerSession;
        if (session.mode === 'free' && session.lastPrompt) {
            await get().handleSubmitAiFreePrompt(session.lastPrompt);
            return;
        }
        get().handleRunAiSimplePreset('surprise_me');
    },
    handleSaveAiRecipe: (customName) => {
        const session = get().aiTunerSession;
        const currentEntry = getCurrentAiHistoryEntry(session);
        if (!currentEntry) return { ok: false, error: 'no_ai_recipe' };
        const copy = cloneSoundRecipe(currentEntry.recipe, {
            name: customName?.trim() || currentEntry.recipe.name,
            source: 'ai',
            tier: 'user_custom',
        });
        const res = saveSoundRecipeToCollection(get().soundRecipeCollection, copy, {
            trust: 'untrusted',
            setActive: true,
        });
        if (!res.ok) return res;
        writeStoredSoundRecipeCollection(res.state);
        set({
            soundRecipeCollection: res.state,
            aiTunerNotice: `已保存「${res.recipe.name}」，可随时在「我的音效配方」中使用。`,
        });
        return { ok: true, recipe: res.recipe };
    },
    handleTogglePreferCloudAi: (prefer) => {
        if (prefer && !canUseCloudAiTuning(get().proEntitlement)) {
            const reason = resolveCloudAiUnavailableReason(get().proEntitlement)
                || '请先兑换 Pro 卡密或加入内部测试白名单，且确保剩余 AI 额度大于 0。';
            set({
                preferCloudAi: false,
                aiTunerError: reason,
            });
            return;
        }
        set({
            preferCloudAi: prefer,
            aiTunerError: null,
            aiTunerNotice: prefer
                ? '已切换为「云端豆包 AI」（需服务端已开启且消耗 AI 额度）。'
                : '已切换为「本地智能调音」（免费、零 Token 消耗）。',
        });
    },
    handleSyncNativeProStatus: async (snapshot) => {
        try {
            const raw = snapshot ?? await TingyuProPlugin.getStatus();
            if (!raw || typeof raw !== 'object') return;
            const ent = normalizeProEntitlementSnapshot(raw);
            writeCachedProEntitlement(ent);
            const cloudReady = canUseCloudAiTuning(ent);
            set((state) => ({
                proEntitlement: ent,
                preferCloudAi: cloudReady && (state.preferCloudAi || !canUseCloudAiTuning(state.proEntitlement)),
                proRecoveryCode: ent.hasBoundDevice ? state.proRecoveryCode : '',
                aiTunerError: cloudReady ? null : state.aiTunerError,
            }));
        } catch {
            // 非原生或插件不可用时保留本地缓存快照。
        }
    },
    handleRefreshPromoStatus: async () => {
        try {
            const res = await TingyuProPlugin.getPromoStatus();
            if (!res || !res.ok) return;
            const isPreview = Boolean(res.isPreview ?? res.preview ?? res.campaign?.isPreview ?? res.campaign?.previewOnly);
            const soldOut = Boolean(res.soldOut ?? res.campaign?.soldOut);
            const nextPromo = mapPromoPayloadToSnapshot(res.campaign, {
                active: res.active,
                visible: res.visible,
                claimed: res.claimed,
                isPreview,
                soldOut,
            });
            if (res.entitlement) {
                const ent = normalizeProEntitlementSnapshot(res.entitlement);
                writeCachedProEntitlement(ent);
                const cloudReady = canUseCloudAiTuning(ent);
                set((state) => ({
                    proPromo: nextPromo,
                    proEntitlement: ent,
                    preferCloudAi: cloudReady,
                    aiTunerError: cloudReady ? null : state.aiTunerError,
                }));
            } else {
                set({ proPromo: nextPromo });
            }
        } catch {
            // 非原生或离线时保持默认关闭/已保存状态，不误导用户。
        }
    },
    handleClaimPromoCampaign: async (campaignId) => {
        const currentPromo = get().proPromo;
        if (currentPromo.isPreview) {
            const previewMsg = '预览演示：当前活动尚未正式发布，未占用领取名额、未发放实际权益、未消耗 AI 额度。';
            set({
                proPromo: { ...currentPromo, busy: false, error: '', notice: previewMsg },
            });
            return { ok: false, message: previewMsg };
        }
        set({
            proPromo: { ...currentPromo, busy: true, error: '', notice: '' },
        });
        try {
            const res = await TingyuProPlugin.claimPromoCampaign({
                campaignId: campaignId || currentPromo.campaignId,
            });
            if (!res.ok || !res.entitlement) {
                const errMsg = res.message || '限免活动领取未成功，请稍后重试。';
                set({
                    proPromo: {
                        ...get().proPromo,
                        busy: false,
                        error: errMsg,
                    },
                });
                return { ok: false, message: errMsg };
            }
            const ent = normalizeProEntitlementSnapshot(res.entitlement);
            writeCachedProEntitlement(ent);
            const cloudReady = canUseCloudAiTuning(ent);
            const successMsg = res.message || (res.preservedExistingPro
                ? '已领取活动赠送 AI 调音次数，原有 Pro / 内测权益保持不变。'
                : '限免体验已激活！高级声境与真实 AI 调音立即可用。');
            const nextPromo = mapPromoPayloadToSnapshot(res.campaign ?? {
                id: currentPromo.campaignId,
                name: currentPromo.name,
                subtitle: currentPromo.subtitle,
                description: currentPromo.description,
                maxClaims: currentPromo.maxClaims,
                claimedCount: Math.min(currentPromo.maxClaims, currentPromo.claimedCount + 1),
                remainingClaims: Math.max(0, currentPromo.remainingClaims - 1),
                trialDays: currentPromo.trialDays,
                aiCallsPerClaim: currentPromo.aiCallsPerClaim,
                startsAt: currentPromo.startsAt,
                endsAt: currentPromo.endsAt,
            }, {
                active: true,
                visible: true,
                claimed: true,
                notice: successMsg,
            });
            set((state) => ({
                proBusy: false,
                proEntitlement: ent,
                preferCloudAi: cloudReady,
                proRecoveryCode: res.recoveryCode || state.proRecoveryCode,
                proPromo: nextPromo,
                proNotice: successMsg,
                proError: null,
                aiTunerError: cloudReady ? null : state.aiTunerError,
            }));
            return { ok: true, preservedExistingPro: Boolean(res.preservedExistingPro), message: successMsg };
        } catch {
            const errMsg = '领取限免权益失败，请检查网络连接后重试。';
            set({
                proPromo: { ...get().proPromo, busy: false, error: errMsg },
            });
            return { ok: false, message: errMsg };
        }
    },
    handleDismissProRecoveryCode: () => {
        set({ proRecoveryCode: '' });
    },
    handleSetVolume: (val) => {
        // Only explicit player controls reach the DAC. Deck fades and state restoration also set HTMLMediaElement.volume.
        if (isCapacitorAndroid() && Number.isFinite(val)) {
            const native = getTingyuPlayback<{ configureUsbAudio: (options: object) => Promise<unknown> }>();
            void native.configureUsbAudio({ action: 'setPlayerHardwareVolume', fraction: val }).catch(() => {});
        }
        if (typeof window !== 'undefined') {
            localStorage.setItem('player_volume', String(val));
        }
        set({ volume: val });
    },
    // The toggles below delegate to these setters, so persistence and the toast live in one place
    // (Folium's playback.setMuted / setLoopMode call the setters directly).
    handleSetMuted: (muted) => {
        if (muted === get().isMuted) {
            return;
        }
        setStoredBoolean('player_is_muted', muted);
        set({ isMuted: muted });
    },
    handleToggleMute: () => {
        get().handleSetMuted(!get().isMuted);
    },
    handleSetLoopMode: (mode) => {
        // "repeat one" without shuffle is the same thing as the `one` mode; `off` and `all` keep
        // their own meanings and both clear shuffle, exactly as this setter always did.
        get().handleSetPlaybackMode(mode === 'one' ? 'one' : mode === 'all' ? 'all' : 'order');
    },
    handleSetShuffleEnabled: enabled => {
        // Disabling shuffle used to mean "back to playing the queue in order"; keep that, so the
        // button's four-step cycle lands on `order` and not on whatever loop mode was left behind.
        get().handleSetPlaybackMode(enabled ? 'shuffle' : 'order');
    },
    handleSetPlaybackMode: (mode) => {
        const state = get();
        if (resolvePlaybackMode(state.shuffleEnabled, state.loopMode) === mode) {
            return;
        }
        const next = resolvePlaybackModeState(mode);
        if (typeof window !== 'undefined') {
            localStorage.setItem('player_loop_mode', next.loopMode);
        }
        setStoredBoolean('player_shuffle_enabled', next.shuffleEnabled);
        shufflePlayback.setEnabled(next.shuffleEnabled);
        set({ loopMode: next.loopMode, shuffleEnabled: next.shuffleEnabled });
        // No toast. The mode is drawn by the control that was pressed — the stage prints its name
        // under the button, the minimal page shows it next to the transport for a moment — and a
        // full-width pill at the top of the screen would be a second, louder copy of it over the
        // lyrics.
    },
    handleTogglePlaybackMode: (isFmMode = false) => {
        const state = get();
        if (isFmMode) {
            state.handleSetPlaybackMode(state.loopMode === 'one' ? 'order' : 'one');
            return;
        }
        state.handleSetPlaybackMode(nextPlaybackMode(resolvePlaybackMode(state.shuffleEnabled, state.loopMode)));
    },
    /**
     * The old name for the same button. Kept because the remote/headset cycle and the desktop
     * floating bar call it by this name; in Personal FM it toggles strictly between order and single-track loop.
     */
    handleToggleLoopMode: (isFmMode = false) => {
        get().handleTogglePlaybackMode(isFmMode);
    },
}));

/**
 * The AudioSettings half of the former settings snapshot, for the surfaces that
 * legitimately edit this whole domain at once. Ordinary consumers select one field instead.
 */
export const selectAudioSettingsSnapshot = (state: AudioSettingsState) => ({
    audioQuality: state.audioQuality,
    enableMediaCache: state.enableMediaCache,
    mediaCacheLimitGb: state.mediaCacheLimitGb,
    queueAddBehavior: state.queueAddBehavior,
    autoPlayOnLaunch: state.autoPlayOnLaunch,
    enableTranscodeFallback: state.enableTranscodeFallback,
    neteaseScrobbleEnabled: state.neteaseScrobbleEnabled,
    playbackFadeEnabled: state.playbackFadeEnabled,
    autoSkipUnplayable: state.autoSkipUnplayable,
    allowSimultaneousPlayback: state.allowSimultaneousPlayback,
    audioOutputDeviceId: state.audioOutputDeviceId,
    audioEqualizerSettings: state.audioEqualizerSettings,
    isAudioEqualizerOpen: state.isAudioEqualizerOpen,
    volume: state.volume,
    isMuted: state.isMuted,
    loopMode: state.loopMode,
    setAudioQuality: state.setAudioQuality,
    handleToggleMediaCache: state.handleToggleMediaCache,
    handleSetMediaCacheLimitGb: state.handleSetMediaCacheLimitGb,
    handleSetQueueAddBehavior: state.handleSetQueueAddBehavior,
    handleToggleAutoPlayOnLaunch: state.handleToggleAutoPlayOnLaunch,
    handleToggleTranscodeFallback: state.handleToggleTranscodeFallback,
    handleToggleNeteaseScrobble: state.handleToggleNeteaseScrobble,
    handleTogglePlaybackFade: state.handleTogglePlaybackFade,
    handleToggleAutoSkipUnplayable: state.handleToggleAutoSkipUnplayable,
    handleToggleAllowSimultaneousPlayback: state.handleToggleAllowSimultaneousPlayback,
    handleSetAudioOutputDeviceId: state.handleSetAudioOutputDeviceId,
    handleSetAudioEqualizerSettings: state.handleSetAudioEqualizerSettings,
    handleApplyAudioSoundPreset: state.handleApplyAudioSoundPreset,
    openAudioEqualizer: state.openAudioEqualizer,
    closeAudioEqualizer: state.closeAudioEqualizer,
    handleSetVolume: state.handleSetVolume,
    handleToggleMute: state.handleToggleMute,
    handleToggleLoopMode: state.handleToggleLoopMode,
});

// Module-level handles for the assembly layer; actions need no subscription, so importing them
// where they are used keeps App.tsx out of the chain (see setStatusMessage).
export const handleSetVolume = (val: number) => useAudioSettingsStore.getState().handleSetVolume(val);
export const handleToggleMute = () => useAudioSettingsStore.getState().handleToggleMute();
export const setAudioQuality = (quality: AudioQuality) => useAudioSettingsStore.getState().setAudioQuality(quality);
