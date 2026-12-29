import { create } from 'zustand';
import type { SongResult } from '../types';
import type { AudioQualityPreference } from '../types/onlineMusic';
import type { ManualSourceChoice, ManualSourcePin, ManualSourceTarget } from '../services/manualSourceOverride';
import { GLOBAL_QUALITY_LABELS } from '../services/onlineMusic/qualityCapabilities';
import { useAudioSettingsStore, preferredQualityForProvider,preferredQualityForSong } from './useAudioSettingsStore';
import {usePlaybackStore} from './usePlaybackStore';
import { getPlaybackSongKey } from '../utils/appPlaybackGuards';

// src/stores/useAudioToolsStore.ts
export type AudioToolsTab = 'quality' | 'source';

export interface AudioToolsSwitchRequest {
    quality: AudioQualityPreference;
    id: number;
    reason?: 'source' | 'auto-source';
    sourceChoice?: ManualSourceChoice;
    targetLabel?: string;
}

let requestSequence = 0;
export const nextAudioToolsRequestId = (): number => {
    requestSequence += 1;
    return Date.now() * 1000 + (requestSequence % 1000);
};

export const QUALITY_LABELS: Record<AudioQualityPreference, string> = GLOBAL_QUALITY_LABELS;

type SongQuality = { songKey: string; quality: AudioQualityPreference };

export function currentSongQuality(song: SongResult | null | undefined, fallback: AudioQualityPreference,
    selection = useAudioToolsStore.getState().songQuality): AudioQualityPreference {
    return selection && song && selection.songKey === getPlaybackSongKey(song) ? selection.quality : fallback;
}

export const useAudioToolsStore = create<{
    open: boolean;
    activeTab: AudioToolsTab;
    switching: boolean;
    error: string;
    notice: string;
    request: AudioToolsSwitchRequest | null;
    manualSource: ManualSourcePin | null;
    songQuality: SongQuality | null;
    show: (tab?: AudioToolsTab) => void;
    setActiveTab: (tab: AudioToolsTab) => void;
    close: () => void;
    switchQuality: (quality: AudioQualityPreference) => void;
    switchSource: (target: ManualSourceTarget, targetLabel?: string) => void;
    setManualSource: (song: SongResult | null | undefined, choice: ManualSourceChoice, label: string) => void;
    clearManualSource: () => void;
}>((set) => ({
    open: false,
    activeTab: 'quality',
    switching: false,
    error: '',
    notice: '',
    request: null,
    manualSource: null,
    songQuality: null,
    show: (tab = 'quality') => set({ open: true, activeTab: tab, error: '', notice: '' }),
    setActiveTab: tab => set({ activeTab: tab }),
    close: () => set({ open: false }),
    switchQuality: quality => {
        set({
            request: {
                quality,
                id: nextAudioToolsRequestId(),
            },
            error: '',
            notice: '',
        });
    },
    switchSource: (target, targetLabel) => {
        const quality = target.kind === 'official' ? preferredQualityForProvider(target.id) : preferredQualityForSong(usePlaybackStore.getState().currentSong);
        if (target.kind === 'auto') {
            set({
                request: {
                    quality,
                    id: nextAudioToolsRequestId(),
                    reason: 'auto-source',
                    targetLabel: targetLabel || '自动选择',
                },
                error: '',
                notice: '',
            });
            return;
        }
        set({
            request: {
                quality,
                id: nextAudioToolsRequestId(),
                reason: 'source',
                sourceChoice: target,
                targetLabel,
            },
            error: '',
            notice: '',
        });
    },
    setManualSource: (song, choice, label) => {
        if (!song) {
            set({ manualSource: null });
            return;
        }
        set({
            manualSource: {
                songKey: getPlaybackSongKey(song),
                choice,
                label,
            },
        });
    },
    clearManualSource: () => set({ manualSource: null }),
}));
