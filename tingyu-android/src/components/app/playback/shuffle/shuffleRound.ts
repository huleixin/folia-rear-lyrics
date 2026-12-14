import { shuffledCopy } from '../../../../utils/shuffledCopy';

// src/components/app/playback/shuffle/shuffleRound.ts
// Non-repeating shuffle round algorithm (pure functions). When shuffleRoundNoRepeat is enabled,
// shuffling a queue or collection puts unheard tracks ahead of tracks already heard in this round.

export type ShuffleRoundState = {
    fingerprint: string;
    orderHash: string;
    played: string[];
};

const FNV_OFFSET = 0x811c9dc5;
const fnv = (hash: number, key: string): number => {
    let next = hash;
    for (let index = 0; index < key.length; index += 1) next = Math.imul(next ^ key.charCodeAt(index), 0x01000193);
    return Math.imul(next ^ 0xff, 0x01000193);
};
const hashKeys = (keys: readonly string[]): string => `${keys.length}:${(keys.reduce(fnv, FNV_OFFSET) >>> 0).toString(16)}`;

export const queueFingerprint = (keys: readonly string[]): string => hashKeys([...keys].sort());

export const queueOrderHash = (keys: readonly string[]): string => hashKeys(keys);

export const isRoundQueue = (state: ShuffleRoundState | null, keys: readonly string[]): state is ShuffleRoundState => (
    state !== null && state.orderHash === queueOrderHash(keys)
);

export const shuffleForRound = <T>({
    songs,
    keyOf,
    pinnedIndex,
    state,
    counts = () => true,
    random = Math.random,
}: {
    songs: readonly T[];
    keyOf: (song: T) => string;
    pinnedIndex: number;
    state: ShuffleRoundState | null;
    counts?: (song: T) => boolean;
    random?: () => number;
}): { queue: T[]; state: ShuffleRoundState; newRound: boolean } => {
    const keys = songs.map(keyOf);
    const fingerprint = queueFingerprint(keys);
    const pinned = pinnedIndex >= 0 && pinnedIndex < songs.length ? songs[pinnedIndex] : null;
    const pinnedKey = pinned === null ? null : keys[pinnedIndex];
    const played = new Set(state?.fingerprint === fingerprint ? state.played : []);
    if (pinnedKey !== null) played.add(pinnedKey);
    const rest = songs.filter((_, index) => index !== pinnedIndex);

    const counted = songs.filter(counts).map(keyOf);
    const newRound = counted.length > 0 && counted.every(key => played.has(key));
    let ordered: T[];
    if (newRound) {
        played.clear();
        if (pinnedKey !== null) played.add(pinnedKey);
        ordered = shuffledCopy(rest, random);
    } else {
        const fresh = rest.filter(song => !played.has(keyOf(song)));
        const heard = rest.filter(song => played.has(keyOf(song)));
        ordered = [...shuffledCopy(fresh, random), ...shuffledCopy(heard, random)];
    }
    const queue = pinned === null ? ordered : [pinned, ...ordered];
    return {
        queue,
        state: { fingerprint, orderHash: queueOrderHash(queue.map(keyOf)), played: keys.filter(key => played.has(key)) },
        newRound,
    };
};

export const decideRoundStep = ({
    state,
    keys,
    currentKey,
    countedKeys,
    loopMode,
}: {
    state: ShuffleRoundState | null;
    keys: readonly string[];
    currentKey: string;
    countedKeys: readonly string[];
    loopMode: 'off' | 'all' | 'one';
}): { kind: 'none' } | { kind: 'write'; state: ShuffleRoundState } | { kind: 'reshuffle' } => {
    if (!isRoundQueue(state, keys) || !keys.includes(currentKey)) return { kind: 'none' };
    const played = state.played.includes(currentKey) ? state.played : [...state.played, currentKey];
    const heard = new Set(played);
    const complete = countedKeys.length > 0 && countedKeys.every(key => heard.has(key));
    // Never infinitely reshuffle when only the current track is playable.
    const othersCounted = countedKeys.some(key => key !== currentKey);
    if (complete && loopMode === 'all' && othersCounted) return { kind: 'reshuffle' };
    return played === state.played ? { kind: 'none' } : { kind: 'write', state: { ...state, played } };
};
