import { getPlaybackSongKey } from './appPlaybackGuards';
import { resolvePlaybackSongArtist, resolvePlaybackSongCoverUrl } from './playbackSongMeta';
import type { SongResult, StageLoopMode } from '../types';
import { isDiscoveryRoamingActive } from '../services/discovery/roaming';
import { shufflePlayback } from '../services/shufflePlayback';
// src/utils/playbackNeighbors.ts

export const queueIndexOfKey = (queue: SongResult[], songKey: string | null): number => (
    songKey === null ? -1 : queue.findIndex(song => getPlaybackSongKey(song) === songKey)
);

export const queueIndexOf = (queue: SongResult[], song: SongResult | null | undefined): number => (
    song ? queueIndexOfKey(queue, getPlaybackSongKey(song)) : -1
);

export const nextQueueIndex = (queueLength: number, currentIndex: number, loopMode: StageLoopMode): number => {
    if (queueLength <= 0) return -1;
    if (currentIndex < 0) return 0;
    if (currentIndex < queueLength - 1) return currentIndex + 1;
    return loopMode === 'all' ? 0 : -1;
};

export const prevQueueIndex = (queueLength: number, currentIndex: number, loopMode: StageLoopMode): number => {
    if (currentIndex > 0) return currentIndex - 1;
    return loopMode === 'all' ? queueLength - 1 : -1;
};

export const queueLoopMode = (loopMode: StageLoopMode, isFmMode: boolean): StageLoopMode => (
    isFmMode ? 'off' : loopMode
);

export const hasTrackAfter = (queueLength: number, currentIndex: number, loopMode: StageLoopMode): boolean => (
    (currentIndex >= 0 && currentIndex < queueLength - 1) || (loopMode === 'all' && queueLength > 1)
);

export const nextPlayableQueueIndex = <T>(
    queue: T[],
    currentIndex: number,
    loopMode: StageLoopMode,
    isPlayable: (song: T) => boolean,
): number => {
    let index = currentIndex;
    for (let step = 0; step < queue.length; step++) {
        index = nextQueueIndex(queue.length, index, loopMode);
        if (index < 0) return -1;
        if (isPlayable(queue[index])) return index;
    }
    return -1;
};

export const nextPlayableQueueSong = <T>(
    queue: T[],
    currentIndex: number,
    loopMode: StageLoopMode,
    isPlayable: (song: T) => boolean,
): T | null => {
    if (currentIndex < 0) return null;
    let index = currentIndex;
    for (let step = 1; step < queue.length; step += 1) {
        index = nextQueueIndex(queue.length, index, loopMode);
        if (index < 0) return null;
        if (isPlayable(queue[index])) return queue[index];
    }
    return null;
};

export type PlaybackNeighbor = {
    /** 该方向是否可以跳转 */
    canGo: boolean;
    /** 目标曲目标识；与快照里的 trackKey 同一套规则，便于遥控窗口把预读的面和切歌后的面认成同一个 */
    key: string | null;
    /** 目标曲目标题；可跳但目标未知时为 null */
    title: string | null;
    /** 目标曲目艺术家；用于遥控窗口提前渲染下一首 */
    artist: string | null;
    /** 目标曲目封面；用于遥控窗口提前预热图片与取色 */
    coverUrl: string | null;
};

export type PlaybackNeighbors = {
    prev: PlaybackNeighbor;
    next: PlaybackNeighbor;
};

// 每次现造，不共享实例：调用方拿到的是普通对象，写一下就会污染后续所有结果
const unknownNeighbor = (): PlaybackNeighbor => ({ canGo: true, key: null, title: null, artist: null, coverUrl: null });
const blockedNeighbor = (): PlaybackNeighbor => ({ canGo: false, key: null, title: null, artist: null, coverUrl: null });

type ResolvePlaybackNeighborsParams = {
    playQueue: SongResult[];
    currentSong: SongResult | null;
    loopMode: 'off' | 'all' | 'one';
    isFmMode: boolean;
    isStageActive: boolean;
    /**
     * 是否连艺术家与封面一起解析。这两项要走 provider 元数据（注册表查找 + 新建元数据对象），
     * 只有需要预读下一首的遥控窗口用得上；浮动播放条只读 canGo 与 title，默认不付这份开销。
     */
    withMetadata?: boolean;
};

/**
 * 按 usePlaybackQueueController 中 handlePrevTrack / handleNextTrack 的同一套下标规则，
 * 推导上一首/下一首能否跳转，以及目标曲目的标题、艺术家与封面。
 * FM 模式停在队列最后一首时，跳转会现拉新曲目，此时 canGo 为 true 但目标信息未知。
 */
export const resolvePlaybackNeighbors = ({
    playQueue,
    currentSong,
    loopMode,
    isFmMode,
    isStageActive,
    withMetadata = false,
}: ResolvePlaybackNeighborsParams): PlaybackNeighbors => {
    // 舞台播放时两个 handler 都会直接 return，这里必须同步禁用，否则箭头点了没反应
    if (isStageActive || !currentSong || playQueue.length === 0) {
        return { prev: blockedNeighbor(), next: blockedNeighbor() };
    }

    const currentKey = getPlaybackSongKey(currentSong);
    const currentIndex = playQueue.findIndex(song => getPlaybackSongKey(song) === currentKey);
    const lastIndex = playQueue.length - 1;

    const neighborAt = (index: number): PlaybackNeighbor => {
        const song = playQueue[index] ?? null;
        return {
            canGo: true,
            key: song ? getPlaybackSongKey(song) : null,
            title: song?.name ?? null,
            artist: withMetadata ? resolvePlaybackSongArtist(song) : null,
            coverUrl: withMetadata ? resolvePlaybackSongCoverUrl(song) : null,
        };
    };

    let prevIndex = -1;
    if (!isFmMode && !isDiscoveryRoamingActive() && shufflePlayback.active()) {
        const previous = shufflePlayback.previous(playQueue, currentSong);
        const next = shufflePlayback.next(playQueue, currentSong);
        return {
            prev: previous ? neighborAt(playQueue.indexOf(previous)) : blockedNeighbor(),
            next: next ? neighborAt(playQueue.indexOf(next)) : blockedNeighbor(),
        };
    }
    if (currentIndex > 0) {
        prevIndex = currentIndex - 1;
    } else if (loopMode === 'all') {
        prevIndex = lastIndex;
    }

    let nextIndex = -1;
    if (currentIndex >= 0 && currentIndex < lastIndex) {
        nextIndex = currentIndex + 1;
    } else if (currentIndex < 0) {
        nextIndex = 0;
    } else if (loopMode === 'all') {
        nextIndex = 0;
    }

    // FM 走到队列末尾时会追加新曲目再跳，标题此刻无法预知
    const fmWillFetch = isFmMode && currentIndex === lastIndex;

    return {
        prev: prevIndex >= 0 ? neighborAt(prevIndex) : blockedNeighbor(),
        next: fmWillFetch
            ? unknownNeighbor()
            : nextIndex >= 0
                ? neighborAt(nextIndex)
                : blockedNeighbor(),
    };
};
