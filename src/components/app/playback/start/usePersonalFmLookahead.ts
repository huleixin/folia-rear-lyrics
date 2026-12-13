import { useEffect, useRef } from 'react';
import { usePlaybackStore } from '../../../../stores/usePlaybackStore';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { fmLookaheadWanted, FM_LOOKAHEAD_TAIL_COUNT, topUpPersonalFm } from './personalFmLookahead';

// src/components/app/playback/start/usePersonalFmLookahead.ts
// Proactively replenishes the Personal FM queue once playback lands near the tail (last 2 tracks
// or within the session threshold), without waiting for handleNextTrack.

export function usePersonalFmLookahead(isNowPlayingStageActive: boolean) {
    const isFmMode = usePlaybackStore(state => state.isFmMode);
    const currentSong = usePlaybackStore(state => state.currentSong);
    const playQueue = usePlaybackStore(state => state.playQueue);
    const triedKeyRef = useRef<string | null>(null);
    const inFlightRef = useRef(false);

    useEffect(() => {
        if (isNowPlayingStageActive || inFlightRef.current || !currentSong) return;
        if (!fmLookaheadWanted(isFmMode, playQueue, currentSong, FM_LOOKAHEAD_TAIL_COUNT)) return;
        const songKey = getPlaybackSongKey(currentSong);
        if (triedKeyRef.current === songKey) return;
        triedKeyRef.current = songKey;
        inFlightRef.current = true;
        void topUpPersonalFm(currentSong).finally(() => { inFlightRef.current = false; });
    }, [currentSong, isFmMode, isNowPlayingStageActive, playQueue]);
}
