import { create } from 'zustand';
import { PLAYBACK_TEST_SESSION_ENGINE, type PlaybackTestEngine } from '../utils/playbackEngineTestBuild';

// src/stores/usePlaybackEngineTestStore.ts
export const PLAYBACK_TEST_STRICT_MEDIA3_KEY = 'tingyu_playback_strict_media3_v1';

/** Clears the retired strict-isolation flag from older builds so hidden state cannot block fallback. */
export function migrateLegacyStrictMedia3Flag(): boolean {
    try {
        if (typeof localStorage !== 'undefined' && localStorage.getItem(PLAYBACK_TEST_STRICT_MEDIA3_KEY) !== null) {
            localStorage.removeItem(PLAYBACK_TEST_STRICT_MEDIA3_KEY);
            return true;
        }
    } catch {}
    return false;
}

migrateLegacyStrictMedia3Flag();

export type ActualPlaybackEngine = 'web' | 'media3' | 'pending' | 'blocked';

export const usePlaybackEngineTestStore = create<{
    selected: PlaybackTestEngine;
    actual: ActualPlaybackEngine;
    reason: string;
    strictMedia3: boolean;
    select: (engine: PlaybackTestEngine) => void;
}>((set) => ({
    selected: PLAYBACK_TEST_SESSION_ENGINE,
    actual: 'web',
    reason: 'selected-stable',
    strictMedia3: false,
    select: selected => set({ selected }),
}));

export function setPlaybackTestActual(actual: ActualPlaybackEngine, reason: string) {
    const previous = usePlaybackEngineTestStore.getState();
    if (previous.actual !== actual || previous.reason !== reason) {
        usePlaybackEngineTestStore.setState({ actual, reason });
    }
}
