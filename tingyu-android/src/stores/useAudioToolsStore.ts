import { create } from 'zustand';
import type { AudioQualityPreference } from '../types/onlineMusic';
import { GLOBAL_QUALITY_LABELS } from '../services/onlineMusic/qualityCapabilities';

// src/stores/useAudioToolsStore.ts
export const QUALITY_LABELS: Record<AudioQualityPreference, string> = GLOBAL_QUALITY_LABELS;
export const useAudioToolsStore = create<{
    open: boolean; switching: boolean; error: string; notice: string;
    request: { quality: AudioQualityPreference; id: number; reason?: 'source'; sourceChoice?: import('../services/onlineMusic/playbackFallback').SourceRelayChoice } | null;
    show: () => void; close: () => void; switchQuality: (quality: AudioQualityPreference) => void;
}>(set => ({
    open: false, switching: false, error: '', notice: '', request: null,
    show: () => set({ open: true, error: '', notice: '' }), close: () => set({ open: false }),
    switchQuality: quality => set({ request: { quality, id: Date.now() }, error: '', notice: '' }),
}));
