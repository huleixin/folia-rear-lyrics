import type { SongResult } from '../types';
import type { PersonalFmRequestOptions } from '../types/onlineMusic';
import { getPlaybackSongKey } from './appPlaybackGuards';

// src/utils/fmQueue.ts
// 私人 FM 续歌时，新的一批里哪些能接到队列后面、场景/模式回溯及队列历史窗口裁剪。

export const FM_KEEP_HISTORY_TRACKS = 20;
export const FM_MAX_QUEUE_LENGTH = 120;

export const resolveFmReplenishOptions = (song: SongResult | null | undefined): PersonalFmRequestOptions | undefined => {
    const sourceRef = song?.sourceRef;
    if (sourceRef?.kind !== 'online') return undefined;
    const data = sourceRef.providerData as Record<string, unknown> | undefined;
    if (sourceRef.providerId === 'qishui') {
        const sceneId = data?.qishuiSceneId ?? data?.fmSceneId;
        if (typeof sceneId === 'string' && /^\d+$/.test(sceneId)) {
            return { mode: 'SCENE_RCMD', submode: sceneId };
        }
        const fmMode = typeof data?.fmMode === 'string' ? data.fmMode : '';
        if (fmMode && fmMode !== 'DEFAULT' && fmMode !== 'SCENE_RCMD') {
            return { mode: fmMode };
        }
        return undefined;
    }
    const fmMode = typeof data?.fmMode === 'string' ? data.fmMode : '';
    const fmSceneId = typeof data?.fmSceneId === 'string' ? data.fmSceneId : '';
    if (!fmMode || fmMode === 'DEFAULT') return undefined;
    return fmMode === 'SCENE_RCMD' && fmSceneId
        ? { mode: fmMode, submode: fmSceneId }
        : { mode: fmMode };
};

/**
 * 保持私人 FM 队列在合理窗口内：保留当前曲目之前最多 20 首已播历史，总队列不超过 120 首。
 */
export const applyFmQueueWindow = (
    queue: readonly SongResult[],
    currentSongKey: string,
    keepHistory: number = FM_KEEP_HISTORY_TRACKS,
    maxLength: number = FM_MAX_QUEUE_LENGTH,
): SongResult[] => {
    if (queue.length <= maxLength) return [...queue];
    const currentIndex = currentSongKey
        ? queue.findIndex(song => getPlaybackSongKey(song) === currentSongKey)
        : -1;
    let trimmed = [...queue];
    if (currentIndex > keepHistory) {
        trimmed = trimmed.slice(currentIndex - keepHistory);
    }
    if (trimmed.length > maxLength) {
        // 如果历史裁剪后仍超出上限，只裁剪队列最前方的多余已播项或末尾冗余超出项
        const newCurIdx = currentSongKey
            ? trimmed.findIndex(song => getPlaybackSongKey(song) === currentSongKey)
            : 0;
        if (newCurIdx > maxLength - 1) {
            trimmed = trimmed.slice(newCurIdx - Math.min(keepHistory, Math.floor(maxLength / 3)));
        }
        if (trimmed.length > maxLength) {
            trimmed = trimmed.slice(0, maxLength);
        }
    }
    return trimmed;
};

/**
 * 只留下队列里还没有、批内也不重复的歌。队列按歌曲键定位当前曲目，同一首歌出现两次会让「下一首」
 * 跳回前一次的位置；而 FM 每批都可能和之前重复（QQ 的猜你喜欢明说不保证每批是新歌）。
 */
export const freshFmSongs = (queue: readonly SongResult[], batch: readonly SongResult[]): SongResult[] => {
    const seen = new Set(queue.map(getPlaybackSongKey));
    return batch.filter(song => {
        const key = getPlaybackSongKey(song);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
};
