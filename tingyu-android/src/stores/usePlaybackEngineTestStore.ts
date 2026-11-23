import { create } from 'zustand';
import { PLAYBACK_TEST_SESSION_ENGINE, type PlaybackTestEngine } from '../utils/playbackEngineTestBuild';

// src/stores/usePlaybackEngineTestStore.ts
export const PLAYBACK_TEST_STRICT_MEDIA3_KEY = 'tingyu_playback_strict_media3_v1';

export function readStoredStrictMedia3(): boolean {
    try { return typeof localStorage !== 'undefined' && localStorage.getItem(PLAYBACK_TEST_STRICT_MEDIA3_KEY) === 'true'; }
    catch { return false; }
}

export type ActualPlaybackEngine = 'web' | 'media3' | 'pending' | 'blocked';

export const usePlaybackEngineTestStore = create<{
    selected: PlaybackTestEngine;
    actual: ActualPlaybackEngine;
    reason: string;
    strictMedia3: boolean;
    select: (engine: PlaybackTestEngine) => void;
    setStrictMedia3: (enabled: boolean) => void;
}>((set) => ({
    selected: PLAYBACK_TEST_SESSION_ENGINE,
    actual: 'web',
    reason: 'selected-stable',
    strictMedia3: readStoredStrictMedia3(),
    select: selected => set({ selected }),
    setStrictMedia3: strictMedia3 => {
        try { localStorage.setItem(PLAYBACK_TEST_STRICT_MEDIA3_KEY, String(strictMedia3)); } catch {}
        set({ strictMedia3 });
    },
}));

export function setPlaybackTestActual(actual: ActualPlaybackEngine, reason: string) {
    const previous = usePlaybackEngineTestStore.getState();
    if (previous.actual !== actual || previous.reason !== reason) {
        usePlaybackEngineTestStore.setState({ actual, reason });
    }
}
