import { checkAndSchedulePersonalFmReplenish, FM_REPLENISH_THRESHOLD } from '../../../../services/onlineMusic/personalFmSession';
import { setPlayQueue, usePlaybackStore } from '../../../../stores/usePlaybackStore';
import type { SongResult } from '../../../../types';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';

// src/components/app/playback/start/personalFmLookahead.ts
// Triggers Personal FM queue replenishment eagerly when playback jumps near the tail of the FM queue.

export const FM_LOOKAHEAD_TAIL_COUNT = 2;

export const fmLookaheadWanted = (
    isFmMode: boolean,
    queue: readonly SongResult[],
    currentSong: SongResult | null,
    threshold: number = FM_REPLENISH_THRESHOLD,
): boolean => {
    if (!isFmMode || !currentSong || queue.length === 0) return false;
    const key = getPlaybackSongKey(currentSong);
    const index = queue.findIndex(song => getPlaybackSongKey(song) === key);
    if (index < 0) return false;
    return queue.length - 1 - index <= threshold;
};

export const topUpPersonalFm = async (
    fromSong: SongResult,
    replenishFn = checkAndSchedulePersonalFmReplenish,
): Promise<number> => {
    const live = usePlaybackStore.getState();
    if (!live.isFmMode || !live.currentSong) return 0;
    const task = replenishFn({
        isFmMode: live.isFmMode,
        currentSong: fromSong,
        playQueue: live.playQueue,
        setPlayQueue,
        getLiveState: () => {
            const state = usePlaybackStore.getState();
            return {
                isFmMode: state.isFmMode,
                currentSong: state.currentSong,
                playQueue: state.playQueue,
            };
        },
    });
    if (!task) return 0;
    const added = await task;
    return added.length;
};
