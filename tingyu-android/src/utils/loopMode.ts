import type { StageLoopMode } from '../types';

// src/utils/loopMode.ts
// Loop mode display and cycling helpers, keeping Personal FM single-track loop active while masking queue-wrap loop-all.

/**
 * In Personal FM, loop-all has no queue head to wrap back to so it displays as off;
 * loop-one works identically across web audio and native Media3 playback.
 */
export const shownLoopMode = (loopMode: StageLoopMode, isFmMode: boolean): StageLoopMode => (
    isFmMode && loopMode === 'all' ? 'off' : loopMode
);

export const nextLoopMode = (loopMode: StageLoopMode, isFmMode: boolean): StageLoopMode => {
    const shown = shownLoopMode(loopMode, isFmMode);
    if (shown === 'off') return isFmMode ? 'one' : 'all';
    return shown === 'all' ? 'one' : 'off';
};
