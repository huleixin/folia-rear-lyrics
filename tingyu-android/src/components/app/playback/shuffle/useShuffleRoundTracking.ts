import { useEffect, useRef } from 'react';
import type { SongResult } from '../../../../types';
import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { useAudioSettingsStore } from '../../../../stores/useAudioSettingsStore';
import { isSongUnavailable } from '../../../../services/onlineMusic/songAvailability';
import { decideRoundStep, queueOrderHash, shuffleForRound } from './shuffleRound';
import { readShuffleRoundState, writeShuffleRoundState } from './shuffleRoundState';

// src/components/app/playback/shuffle/useShuffleRoundTracking.ts
// Connects non-repeating shuffle rounds to queue shuffling and track advance.

const isQueueSongPlayable = (song: SongResult): boolean => !isSongUnavailable(song);

export const shuffleQueueInRounds = (queue: readonly SongResult[], currentSong: SongResult | null): SongResult[] => {
    const currentKey = currentSong ? getPlaybackSongKey(currentSong) : null;
    const pinnedIndex = currentKey === null ? -1 : queue.findIndex(song => getPlaybackSongKey(song) === currentKey);
    const shuffled = shuffleForRound({
        songs: queue,
        keyOf: getPlaybackSongKey,
        pinnedIndex,
        state: readShuffleRoundState(),
        counts: isQueueSongPlayable,
    });
    writeShuffleRoundState(shuffled.state);
    return shuffled.queue;
};

export const useShuffleRoundTracking = ({
    currentSong,
    playQueue,
    isFmMode,
    isStageActive,
    reshuffle,
}: {
    currentSong: SongResult | null;
    playQueue: SongResult[];
    isFmMode: boolean;
    isStageActive: boolean;
    reshuffle: (nextQueue: SongResult[], currentSong: SongResult) => void;
}) => {
    const reshuffleRef = useRef(reshuffle);
    useEffect(() => {
        reshuffleRef.current = reshuffle;
    });
    const reshuffledRef = useRef<{ orderHash: string; currentKey: string } | null>(null);

    useEffect(() => {
        const { shuffleRoundNoRepeat, loopMode } = useAudioSettingsStore.getState();
        if (!shuffleRoundNoRepeat || !currentSong || isFmMode || isStageActive) return;
        const state = readShuffleRoundState();
        const currentKey = getPlaybackSongKey(currentSong);
        const step = decideRoundStep({
            state,
            keys: playQueue.map(getPlaybackSongKey),
            currentKey,
            countedKeys: playQueue.filter(isQueueSongPlayable).map(getPlaybackSongKey),
            loopMode,
        });
        if (step.kind === 'write') {
            writeShuffleRoundState(step.state);
        } else if (step.kind === 'reshuffle') {
            const last = reshuffledRef.current;
            if (state !== null && last !== null && last.orderHash === state.orderHash && last.currentKey === currentKey) {
                console.warn('[ShuffleRound] Round finished again on the queue just reshuffled; not reshuffling it again');
                return;
            }
            const nextQueue = shuffleQueueInRounds(playQueue, currentSong);
            reshuffledRef.current = { orderHash: queueOrderHash(nextQueue.map(getPlaybackSongKey)), currentKey };
            console.info('[ShuffleRound] Round finished under list loop; reshuffled', playQueue.length, 'songs');
            reshuffleRef.current(nextQueue, currentSong);
        }
    }, [currentSong, isFmMode, isStageActive, playQueue]);
};
