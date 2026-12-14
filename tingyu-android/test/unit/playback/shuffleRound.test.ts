// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
    decideRoundStep,
    isRoundQueue,
    queueFingerprint,
    queueOrderHash,
    shuffleForRound,
} from '../../../src/components/app/playback/shuffle/shuffleRound';
import {
    readShuffleRoundState,
    SHUFFLE_ROUND_STATE_KEY,
    writeShuffleRoundState,
} from '../../../src/components/app/playback/shuffle/shuffleRoundState';
import { shuffledCopy } from '../../../src/utils/shuffledCopy';

describe('shuffledCopy', () => {
    it('returns a shuffled copy without mutating the source array', () => {
        const input = ['a', 'b', 'c', 'd'];
        const out = shuffledCopy(input, () => 0);
        expect(input).toEqual(['a', 'b', 'c', 'd']);
        expect(out.sort()).toEqual(['a', 'b', 'c', 'd']);
    });
});

describe('shuffleRound', () => {
    const keyOf = (s: { id: string; available?: boolean }) => s.id;

    it('places unheard songs ahead of heard ones and restarts cleanly once full playable round completes', () => {
        const songs = [
            { id: '1', available: true },
            { id: '2', available: true },
            { id: '3', available: false },
            { id: '4', available: true },
        ];
        const first = shuffleForRound({
            songs,
            keyOf,
            pinnedIndex: 0,
            state: null,
            counts: s => s.available !== false,
            random: () => 0,
        });
        expect(first.queue[0].id).toBe('1');
        expect(first.state.played).toEqual(['1']);
        expect(first.newRound).toBe(false);

        const second = shuffleForRound({
            songs,
            keyOf,
            pinnedIndex: -1,
            state: { ...first.state, played: ['1', '2'] },
            counts: s => s.available !== false,
            random: () => 0,
        });
        expect(second.newRound).toBe(false);
        expect(second.queue.slice(0, 2).map(s => s.id)).toContain('4');

        // Unplayable '3' never blocks completing the round once playable 1,2,4 are heard.
        const third = shuffleForRound({
            songs,
            keyOf,
            pinnedIndex: 0,
            state: { ...first.state, played: ['1', '2', '4'] },
            counts: s => s.available !== false,
            random: () => 0,
        });
        expect(third.newRound).toBe(true);
        expect(third.state.played).toEqual(['1']);
    });

    it('never reshuffles infinitely when only the current song is playable', () => {
        const keys = ['a', 'b'];
        const state = {
            fingerprint: queueFingerprint(keys),
            orderHash: queueOrderHash(keys),
            played: ['a'],
        };
        expect(isRoundQueue(state, keys)).toBe(true);
        expect(decideRoundStep({
            state,
            keys,
            currentKey: 'a',
            countedKeys: ['a'],
            loopMode: 'all',
        })).toEqual({ kind: 'none' });

        expect(decideRoundStep({
            state: { ...state, played: ['a'] },
            keys,
            currentKey: 'b',
            countedKeys: ['a', 'b'],
            loopMode: 'all',
        })).toEqual({ kind: 'reshuffle' });
    });

    it('persists and reads shuffle round state safely', () => {
        localStorage.removeItem(SHUFFLE_ROUND_STATE_KEY);
        expect(readShuffleRoundState()).toBeNull();
        const saved = { fingerprint: 'fp', orderHash: 'oh', played: ['1', '2'] };
        writeShuffleRoundState(saved);
        expect(readShuffleRoundState()).toEqual(saved);
    });
});
