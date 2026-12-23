import { create } from 'zustand';
import { PlayerState, type SongResult } from '../../types';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { getPlaybackSongKey } from '../../utils/appPlaybackGuards';
import { useDiscoveryPreferences } from './preferences';
import { groupMusicSources } from '../musicIdentity';
import { isSongKnownStaticallyUnplayable } from './accountFilter';
import { mixRoaming, type RoamingMode } from './ranking';

export const ROAM_INITIAL_TARGET = 20;
export const ROAM_REPLENISH_THRESHOLD = 8;
export const ROAM_REPLENISH_BATCH_MIN = 10;
export const ROAM_REPLENISH_BATCH_TARGET = 15;
export const ROAM_REPLENISH_BATCH_MAX = 20;
export const ROAM_MAX_QUEUE_LENGTH = 120;
export const ROAM_KEEP_HISTORY_TRACKS = 20;

export type RoamingStatus = 'idle' | 'active' | 'replenishing' | 'error' | 'exhausted';
export type DiscoverySessionKind = 'roaming' | 'heart';

export interface DiscoveryRoamingState {
    active: boolean;
    mode: RoamingMode;
    status: RoamingStatus;
    kind?: DiscoverySessionKind;
    providerScope?: string;
    exhausted: boolean;
    remainingUpcoming: number;
    notice: string;
}

export type RoamingFetchMore = (context: {
    mode: RoamingMode;
    seenKeys: ReadonlySet<string>;
    round: number;
    signal: AbortSignal;
}) => Promise<SongResult[]>;

export interface StartDiscoveryRoamingOptions {
    kind?: DiscoverySessionKind;
    mode?: RoamingMode;
    fetchMore?: RoamingFetchMore;
    seed?: string;
    providerScope?: string;
}

const DEFAULT_STATE: DiscoveryRoamingState = {
    active: false,
    mode: 'balanced',
    status: 'idle',
    kind: undefined,
    providerScope: undefined,
    exhausted: false,
    remainingUpcoming: 0,
    notice: '',
};

export const useDiscoveryRoaming = create<DiscoveryRoamingState>(() => ({ ...DEFAULT_STATE }));

let stop: (() => void) | undefined;
let saved: SongResult[] = [];
let owned = new Set<string>();
let seenKeys = new Set<string>();
let failedKeys = new Set<string>();
let remainingPool: SongResult[] = [];
let activeFetchMore: RoamingFetchMore | undefined;
let activeAppend: ((songs: SongResult[]) => void) | undefined;
let activeSeed = '';
let sessionGeneration = 0;
let replenishRound = 0;
let appending = false;
let fetchTask: Promise<void> | undefined;
let request: AbortController | undefined;
let emptyRounds = 0;
let played: SongResult[] = [];
const recentlyPlayed = new Map<string, { song: SongResult; at: number }>();

function rememberPlayed(song: SongResult) {
    const key = getPlaybackSongKey(song);
    if (played.length && getPlaybackSongKey(played.at(-1)!) === key) return;
    played.push(song);
    if (played.length > 600) played.shift();
    recentlyPlayed.delete(key);
    recentlyPlayed.set(key, { song, at: Date.now() });
    while (recentlyPlayed.size > 80) recentlyPlayed.delete(recentlyPlayed.keys().next().value!);
}

function cancelRefill() {
    request?.abort();
    request = undefined;
    fetchTask = undefined;
    emptyRounds = 0;
}

export function isDiscoveryRoamingActive() {
    return useDiscoveryRoaming.getState().active;
}

export function isRoamingSessionForScope(state: DiscoveryRoamingState, providerScope?: string) {
    return state.active && state.kind === 'roaming' && state.providerScope === providerScope;
}

let nextRetryAt = 0;
let consecutiveErrors = 0;

function isBlockedOrFailed(song: SongResult): boolean {
    const key = getPlaybackSongKey(song);
    if (failedKeys.has(key) || isSongKnownStaticallyUnplayable(song)) return true;
    const prefs = useDiscoveryPreferences.getState().values;
    return Boolean(prefs[key]?.blocked);
}

function dedupeFilterCandidates(songs: SongResult[], exclude: ReadonlySet<string> = new Set()): SongResult[] {
    const map = new Map<string, SongResult>();
    for (const song of songs) {
        const key = getPlaybackSongKey(song);
        if (!key || exclude.has(key) || isBlockedOrFailed(song) || map.has(key)) continue;
        map.set(key, song);
    }
    const prior = [...played, ...remainingPool.filter(song => exclude.has(getPlaybackSongKey(song))),
        ...usePlaybackStore.getState().playQueue.filter(song => exclude.has(getPlaybackSongKey(song)))];
    const priorKeys = new Set(prior.map(getPlaybackSongKey));
    return groupMusicSources([...map.values(), ...prior]).flatMap(group =>
        group.sources.some(song => priorKeys.has(getPlaybackSongKey(song))) ? [] : group.sources.slice(0, 1));
}

function trimPlayedHistoryIfNeeded(state: ReturnType<typeof usePlaybackStore.getState>, currentIndex: number) {
    if (state.playQueue.length <= ROAM_MAX_QUEUE_LENGTH || currentIndex <= ROAM_KEEP_HISTORY_TRACKS) return;
    const dropCount = currentIndex - ROAM_KEEP_HISTORY_TRACKS;
    if (dropCount <= 0) return;
    const trimmed = state.playQueue.slice(dropCount);
    appending = true;
    try {
        state.setPlayQueue(trimmed);
    } finally {
        appending = false;
    }
}

function takeBatchFromPool(present: Set<string>, targetCount: number): SongResult[] {
    const batch: SongResult[] = [];
    while (remainingPool.length && batch.length < targetCount) {
        const song = remainingPool.shift()!;
        const key = getPlaybackSongKey(song);
        if (!present.has(key) && !isBlockedOrFailed(song)) {
            present.add(key);
            owned.add(key);
            seenKeys.add(key);
            batch.push(song);
        }
    }
    return batch;
}

function commitAppendBatch(batch: SongResult[]) {
    if (!batch.length) return;
    appending = true;
    try {
        if (activeAppend) {
            activeAppend(batch);
        } else {
            const state = usePlaybackStore.getState();
            const present = new Set(state.playQueue.map(getPlaybackSongKey));
            const filtered = batch.filter(song => !present.has(getPlaybackSongKey(song)));
            if (filtered.length) state.setPlayQueue([...state.playQueue, ...filtered]);
        }
    } finally {
        appending = false;
    }
    const after = usePlaybackStore.getState();
    const curKey = after.currentSong ? getPlaybackSongKey(after.currentSong) : '';
    const idx = curKey ? after.playQueue.findIndex(s => getPlaybackSongKey(s) === curKey) : -1;
    if (idx >= 0) {
        trimPlayedHistoryIfNeeded(after, idx);
    }
    const finalState = usePlaybackStore.getState();
    const finalIdx = curKey ? finalState.playQueue.findIndex(s => getPlaybackSongKey(s) === curKey) : -1;
    const upcoming = finalIdx >= 0 ? Math.max(0, finalState.playQueue.length - 1 - finalIdx) : finalState.playQueue.length;
    useDiscoveryRoaming.setState({
        status: 'active',
        exhausted: false,
        remainingUpcoming: upcoming,
        notice: '',
    });
}

function triggerAsyncFetchAndReplenish(generation: number): Promise<void> | undefined {
    if (fetchTask) return fetchTask;
    if (!activeFetchMore || emptyRounds >= 3 || consecutiveErrors >= 3) return;
    if (Date.now() < nextRetryAt) return;
    const controller = new AbortController();
    request = controller;
    const load = activeFetchMore;
    const task = Promise.resolve().then(() => runFetch(generation, controller.signal, load));
    fetchTask = task;
    void task.finally(() => {
        if (fetchTask === task) {
            fetchTask = undefined;
            request = undefined;
        }
    });
    return task;
}

async function runFetch(generation: number, signal: AbortSignal, load: RoamingFetchMore) {
    if (signal.aborted) return;
    const { mode, kind } = useDiscoveryRoaming.getState();
    useDiscoveryRoaming.setState({ status: 'replenishing', notice: kind === 'heart' ? '正在补充推荐歌曲…' : '正在补充漫游歌曲…' });
    try {
        replenishRound += 1;
        const fetched = await load({
            mode,
            seenKeys: new Set(seenKeys),
            round: replenishRound - 1,
            signal,
        });
        if (generation !== sessionGeneration || !useDiscoveryRoaming.getState().active) return;

        consecutiveErrors = 0;
        nextRetryAt = 0;

        const state = usePlaybackStore.getState();
        const present = new Set(state.playQueue.map(getPlaybackSongKey));
        const exclude = new Set([...present, ...seenKeys]);
        const freshUnique = dedupeFilterCandidates(fetched, exclude);

        if (freshUnique.length) {
            emptyRounds = 0;
            const prefs = useDiscoveryPreferences.getState().values;
            const mixed = mixRoaming(
                freshUnique,
                prefs,
                mode,
                `${activeSeed || new Date().toLocaleDateString('sv-SE')}:r${replenishRound}`,
                Math.max(freshUnique.length, ROAM_REPLENISH_BATCH_MAX),
            );
            mixed.forEach(song => {
                const key = getPlaybackSongKey(song);
                owned.add(key);
                seenKeys.add(key);
            });
            remainingPool.push(...mixed);
        }

        const batch = takeBatchFromPool(present, ROAM_REPLENISH_BATCH_TARGET);
        if (batch.length) {
            commitAppendBatch(batch);
            return;
        }

        if (!remainingPool.length) {
            emptyRounds += 1;
            nextRetryAt = Date.now() + 8_000;
            useDiscoveryRoaming.setState({
                status: 'exhausted',
                exhausted: true,
                notice: '当前来源暂无新的推荐歌曲',
            });
        } else {
            useDiscoveryRoaming.setState({ status: 'active', exhausted: false, notice: '' });
        }
    } catch {
        if (generation !== sessionGeneration || !useDiscoveryRoaming.getState().active) return;
        consecutiveErrors += 1;
        const backoffMs = Math.min(60_000, 10_000 * Math.pow(2, Math.min(3, consecutiveErrors - 1)));
        nextRetryAt = Date.now() + backoffMs;
        useDiscoveryRoaming.setState({
            status: 'error',
            notice: '暂时无法获取推荐歌曲，请稍后重试',
        });
    }
}

function evaluateQueueAndReplenish(forceCheck = false) {
    const roamState = useDiscoveryRoaming.getState();
    if (!roamState.active || appending) return;
    const state = usePlaybackStore.getState();
    if (!state.currentSong) return;

    const key = getPlaybackSongKey(state.currentSong);
    if (!owned.has(key)) {
        endDiscoveryRoaming(false);
        return;
    }

    const index = state.playQueue.findIndex(song => getPlaybackSongKey(song) === key);
    if (index < 0) return;

    if (state.playerState === PlayerState.PLAYING) rememberPlayed(state.currentSong);
    const remainingUpcoming = Math.max(0, state.playQueue.length - 1 - index);
    if (roamState.remainingUpcoming !== remainingUpcoming) {
        useDiscoveryRoaming.setState({ remainingUpcoming });
    }

    if (remainingUpcoming > ROAM_REPLENISH_THRESHOLD) {
        if (roamState.exhausted) {
            useDiscoveryRoaming.setState({ exhausted: false, status: 'active', notice: '' });
        }
        return;
    }

    // Only a genuine advance / playback or explicit wake-up check may replenish.
    if (!forceCheck && state.playerState !== PlayerState.PLAYING) return;

    const present = new Set(state.playQueue.map(getPlaybackSongKey));
    const batch = takeBatchFromPool(present, ROAM_REPLENISH_BATCH_TARGET);
    if (batch.length) {
        commitAppendBatch(batch);
        // Proactively top up candidate pool in background if it's getting low
        if (remainingPool.length < ROAM_REPLENISH_BATCH_MIN && activeFetchMore && !fetchTask) {
            void triggerAsyncFetchAndReplenish(sessionGeneration);
        }
        return;
    }

    if (activeFetchMore) {
        void triggerAsyncFetchAndReplenish(sessionGeneration);
    } else if (!remainingPool.length) {
        useDiscoveryRoaming.setState({
            status: 'exhausted',
            exhausted: true,
            notice: roamState.kind === 'heart' ? '当前曲库暂无新的推荐歌曲' : '当前曲库已全部漫游完毕',
        });
    }
}

/** Uses the existing queue writer and playback entry; never owns a second transport. */
export function startDiscoveryRoaming(
    candidates: SongResult[],
    play: (song: SongResult, queue: SongResult[]) => void,
    append?: (songs: SongResult[]) => void,
    options: StartDiscoveryRoamingOptions = {},
) {
    played = [];
    failedKeys.clear();
    const recent = [...recentlyPlayed.values()].filter(item => Date.now() - item.at < 6 * 3600_000).map(item => item.song);
    const recentKeys = new Set(recent.map(getPlaybackSongKey));
    const eligible = candidates.filter(song => !isBlockedOrFailed(song));
    const eligibleKeys = new Set(eligible.map(getPlaybackSongKey));
    const unique = groupMusicSources([...eligible, ...recent])
        .flatMap(group => {
            const song = group.sources.find(song => eligibleKeys.has(getPlaybackSongKey(song)));
            return song ? [{ song, recent: group.sources.some(item => recentKeys.has(getPlaybackSongKey(item))) }] : [];
        })
        .sort((a, b) => Number(a.recent) - Number(b.recent))
        .map(item => item.song);
    if (!unique.length) return;

    if (!useDiscoveryRoaming.getState().active) {
        saved = usePlaybackStore.getState().playQueue;
    }
    stop?.();
    sessionGeneration += 1;
    replenishRound = 0;
    cancelRefill();
    nextRetryAt = 0;
    consecutiveErrors = 0;

    const mode: RoamingMode = options.mode ?? 'balanced';
    activeFetchMore = options.fetchMore;
    activeAppend = append;
    activeSeed = options.seed ?? new Date().toLocaleDateString('sv-SE');

    const initial = unique.slice(0, ROAM_INITIAL_TARGET);
    remainingPool = unique.slice(ROAM_INITIAL_TARGET);
    owned = new Set(unique.map(getPlaybackSongKey));
    seenKeys = new Set(initial.map(getPlaybackSongKey));

    useDiscoveryRoaming.setState({
        active: true,
        kind: options.kind ?? 'roaming',
        providerScope: options.providerScope,
        mode,
        status: 'active',
        exhausted: false,
        remainingUpcoming: Math.max(0, initial.length - 1),
        notice: '',
    });

    const queuedBeforeStart = usePlaybackStore.getState().playQueue;
    play(initial[0], initial);

    const onWakeOrTrack = () => evaluateQueueAndReplenish(true);
    const onVisibility = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
            evaluateQueueAndReplenish(true);
        }
    };
    const unsubscribeStore = usePlaybackStore.subscribe((state, prev) => {
        if (state.isFmMode && !prev.isFmMode) { endDiscoveryRoaming(false); return; }
        if (state.playQueue === queuedBeforeStart && state.currentSong && !owned.has(getPlaybackSongKey(state.currentSong))) return;
        if (state.currentSong !== prev.currentSong || state.playQueue !== prev.playQueue || state.playerState !== prev.playerState) {
            evaluateQueueAndReplenish(false);
        }
    });
    if (typeof window !== 'undefined') {
        window.addEventListener('tingyu-native-queue-track', onWakeOrTrack);
    }
    if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', onVisibility);
    }

    stop = () => {
        unsubscribeStore();
        if (typeof window !== 'undefined') {
            window.removeEventListener('tingyu-native-queue-track', onWakeOrTrack);
        }
        if (typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', onVisibility);
        }
    };

    if (usePlaybackStore.getState().playQueue !== queuedBeforeStart) evaluateQueueAndReplenish();
}

/**
 * Switch roaming mode directly without exiting roaming or interrupting the current song.
 * Replaces upcoming unplayed tracks with the newly mixed batch for the target mode.
 */
export function switchRoamingMode(mode: RoamingMode, extraCandidates: SongResult[] = [], providerScope?: string): boolean {
    if (!isRoamingSessionForScope(useDiscoveryRoaming.getState(), providerScope)) return false;

    const state = usePlaybackStore.getState();
    const currentSong = state.currentSong;
    if (!currentSong) return false;

    sessionGeneration += 1;
    cancelRefill();
    nextRetryAt = 0;
    consecutiveErrors = 0;

    const currentKey = getPlaybackSongKey(currentSong);
    const currentIndex = state.playQueue.findIndex(song => getPlaybackSongKey(song) === currentKey);
    const historyAndCurrent = currentIndex >= 0 ? state.playQueue.slice(0, currentIndex + 1) : [currentSong];
    const oldUpcoming = currentIndex >= 0 ? state.playQueue.slice(currentIndex + 1) : [];
    const historyKeys = new Set([...historyAndCurrent, ...played].map(getPlaybackSongKey));

    const combinedPool = dedupeFilterCandidates(
        [...oldUpcoming, ...remainingPool, ...extraCandidates],
        historyKeys,
    );
    const prefs = useDiscoveryPreferences.getState().values;
    const mixed = mixRoaming(
        combinedPool,
        prefs,
        mode,
        `${activeSeed || new Date().toLocaleDateString('sv-SE')}:mode:${mode}:${sessionGeneration}`,
        Math.max(combinedPool.length, ROAM_INITIAL_TARGET),
    );

    const nextUpcoming = mixed.slice(0, ROAM_INITIAL_TARGET);
    remainingPool = mixed.slice(ROAM_INITIAL_TARGET);

    owned = new Set([
        ...historyAndCurrent.map(getPlaybackSongKey),
        ...mixed.map(getPlaybackSongKey),
    ]);
    nextUpcoming.forEach(song => seenKeys.add(getPlaybackSongKey(song)));

    appending = true;
    try {
        state.setPlayQueue([...historyAndCurrent, ...nextUpcoming]);
    } finally {
        appending = false;
    }

    useDiscoveryRoaming.setState({
        active: true,
        mode,
        status: 'active',
        exhausted: false,
        remainingUpcoming: nextUpcoming.length,
        notice: '',
    });

    if (nextUpcoming.length <= ROAM_REPLENISH_THRESHOLD && activeFetchMore) {
        void triggerAsyncFetchAndReplenish(sessionGeneration);
    }
    return true;
}

export async function ensureDiscoveryRoamingNext(retry = false) {
    if (!isDiscoveryRoamingActive()) return;
    if (retry && !fetchTask) {
        emptyRounds = 0;
        consecutiveErrors = 0;
        nextRetryAt = 0;
    }
    evaluateQueueAndReplenish(true);
    await fetchTask;
}

export function markRoamingSongFailed(song: SongResult) {
    const key = getPlaybackSongKey(song);
    if (key) failedKeys.add(key);
}

export function endDiscoveryRoaming(restore = true) {
    sessionGeneration += 1;
    cancelRefill();
    stop?.();
    stop = undefined;
    if (restore && useDiscoveryRoaming.getState().active) {
        const state = usePlaybackStore.getState();
        const current = state.currentSong;
        state.setPlayQueue(
            current
                ? [current, ...saved.filter(song => getPlaybackSongKey(song) !== getPlaybackSongKey(current))]
                : saved,
        );
    }
    useDiscoveryRoaming.setState({ ...DEFAULT_STATE });
    owned.clear();
    seenKeys.clear();
    failedKeys.clear();
    played = [];
    remainingPool = [];
    activeFetchMore = undefined;
    activeAppend = undefined;
    saved = [];
    nextRetryAt = 0;
    consecutiveErrors = 0;
}
