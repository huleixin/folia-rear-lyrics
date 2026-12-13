import { getStoredString, setStoredString } from '../../../../stores/storagePrimitives';
import type { ShuffleRoundState } from './shuffleRound';

// src/components/app/playback/shuffle/shuffleRoundState.ts
// Persists the active non-repeating shuffle round across app restarts.

export const SHUFFLE_ROUND_STATE_KEY = 'folia_shuffle_round';

const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');

export const readShuffleRoundState = (): ShuffleRoundState | null => {
    try {
        const raw = getStoredString(SHUFFLE_ROUND_STATE_KEY, '');
        if (!raw) return null;
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== 'object' || parsed === null) return null;
        const { fingerprint, orderHash, played } = parsed as Record<string, unknown>;
        if (typeof fingerprint !== 'string' || typeof orderHash !== 'string' || !isStringArray(played)) return null;
        return { fingerprint, orderHash, played };
    } catch {
        return null;
    }
};

export const writeShuffleRoundState = (state: ShuffleRoundState): void => {
    try {
        setStoredString(SHUFFLE_ROUND_STATE_KEY, JSON.stringify(state));
    } catch (error) {
        console.warn('[ShuffleRound] Could not save the round', error);
    }
};
