// src/stores/useAudioSettingsStore.ts
// Audio output and the media cache: stream quality, output device, the equalizer, how queued
// songs are added, and the cache ceiling.
//
// volume / isMuted / loopMode live here too. They are playback state rather than settings, but
// they are audio-output state, and this is their nearest owner until the Phase B transport store
// exists — at which point they may move once more.

import { create } from 'zustand';
import type { AudioQualityPreference } from '../types/onlineMusic';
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
    deleteSoundRecipeFromCollection,
    duplicateSoundRecipeInCollection,
    exportSoundRecipeJson,
    importSoundRecipeJson,
    readStoredSoundRecipeCollection,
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
    volume: number;
    isMuted: boolean;
    loopMode: 'off' | 'all' | 'one';
    shuffleEnabled: boolean;
    handleSetShuffleEnabled: (enabled: boolean) => void;
    handleSetPlaybackMode: (mode: PlaybackMode) => void;
    handleTogglePlaybackMode: () => void;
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
    handleSetVolume: (val: number) => void;
    /** Sets the mute switch; the same value is a no-op. */
    handleSetMuted: (muted: boolean) => void;
    handleToggleMute: () => void;
    /** Sets the repeat mode; the mode already in effect is a no-op. */
    handleSetLoopMode: (mode: 'off' | 'all' | 'one') => void;
    handleToggleLoopMode: () => void;
};

export const useAudioSettingsStore = create<AudioSettingsState>((set, get) => ({
    audioQuality: readStoredAudioQuality(),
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
    volume: readStoredVolume(),
    isMuted: getStoredBoolean('player_is_muted', false),
    loopMode: readStoredLoopMode(),
    shuffleEnabled: (() => {
        const enabled = getStoredBoolean('player_shuffle_enabled', false);
        shufflePlayback.setEnabled(enabled);
        return enabled;
    })(),
    setAudioQuality: (quality) => {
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
    handleDeleteSoundRecipe: (recipeId) => {
        const wasActive = get().soundRecipeCollection.activeRecipeId === recipeId;
        const res = deleteSoundRecipeFromCollection(get().soundRecipeCollection, recipeId);
        if (!res.ok) return res;
        writeStoredSoundRecipeCollection(res.state);
        if (wasActive) {
            const fallback = res.state.recipes.find(r => r.id === res.state.activeRecipeId);
            if (fallback) {
                const resolved = resolveAudioEqualizerSettings({
                    ...equalizerSettingsFromRecipe(fallback, get().audioEqualizerSettings, true),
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
    handleSetVolume: (val) => {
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
    handleTogglePlaybackMode: () => {
        const state = get();
        state.handleSetPlaybackMode(nextPlaybackMode(resolvePlaybackMode(state.shuffleEnabled, state.loopMode)));
    },
    /**
     * The old name for the same button. Kept because the remote/headset cycle and the desktop
     * floating bar call it by this name; there is no separate three-step loop any more, because a
     * control that skips 随机 while the other view offers it is exactly the inconsistency this
     * unified.
     */
    handleToggleLoopMode: () => {
        get().handleTogglePlaybackMode();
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
