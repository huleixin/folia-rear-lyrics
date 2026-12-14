import type { SongResult } from '../types';
import type { OnlineProviderId } from '../types/onlineMusic';
import type { PlaybackFailure } from '../types/playbackFailure';
import { getPlaybackSongKey } from '../utils/appPlaybackGuards';

// src/services/manualSourceOverride.ts
// Helpers for per-song manual audio source pinning, target serialization,
// track/version compatibility checks, and truthful user-facing notices.

export type ManualSourceChoice =
    | { kind: 'official'; id: OnlineProviderId }
    | { kind: 'script'; id: string };

export type ManualSourceTarget = ManualSourceChoice | { kind: 'auto' };

export interface ManualSourcePin {
    songKey: string;
    choice: ManualSourceChoice;
    label: string;
}

export type SwitchResumeResetReason = 'duration-mismatch' | 'version-mismatch' | 'past-end' | null;

export interface SwitchResumeDecision {
    resumeSec: number;
    resetReason: SwitchResumeResetReason;
}

const VERSION_TAG_GROUPS: ReadonlyArray<{ tag: string; pattern: RegExp }> = [
    { tag: 'live', pattern: /(?:^|[\s(（【\[-])(?:live|现场版?|演唱会|音乐节)(?:$|[\s)）】\]-])/i },
    { tag: 'cover', pattern: /(?:^|[\s(（【\[-])(?:cover|翻唱)(?:$|[\s)）】\]-])/i },
    { tag: 'remix', pattern: /(?:^|[\s(（【\[-])(?:remix|dj版?|混音|电音|mashup)(?:$|[\s)）】\]-])/i },
    { tag: 'instrumental', pattern: /(?:^|[\s(（【\[-])(?:instrumental|karaoke|伴奏|纯音乐|消音|off\s*vocal)(?:$|[\s)）】\]-])/i },
    { tag: 'acoustic', pattern: /(?:^|[\s(（【\[-])(?:acoustic|unplugged|不插电|木吉他版?)(?:$|[\s)）】\]-])/i },
    { tag: 'piano', pattern: /(?:^|[\s(（【\[-])(?:piano(?:\s*ver\.?)?|钢琴版?)(?:$|[\s)）】\]-])/i },
    { tag: 'tempo', pattern: /(?:^|[\s(（【\[-])(?:sped\s*up|nightcore|slowed(?:\s*(?:\+|&|and)\s*reverb)?)(?:$|[\s)）】\]-])/i },
];

export function extractVersionTags(songName: string | null | undefined): string[] {
    if (!songName) return [];
    const normalized = songName.trim();
    if (!normalized) return [];
    return VERSION_TAG_GROUPS
        .filter(group => group.pattern.test(normalized))
        .map(group => group.tag);
}

export function haveConflictingVersionTags(
    originalName: string | null | undefined,
    candidateName: string | null | undefined,
): boolean {
    if (!originalName || !candidateName) return false;
    const left = extractVersionTags(originalName);
    const right = extractVersionTags(candidateName);
    if (left.length === 0 && right.length === 0) return false;
    if (left.length !== right.length) return true;
    const rightSet = new Set(right);
    return left.some(tag => !rightSet.has(tag));
}

export function toSourceChoiceKey(target: ManualSourceTarget | null | undefined): string {
    if (!target || target.kind === 'auto') return 'auto';
    return `${target.kind}:${target.id}`;
}

export function parseSourceChoiceKey(rawKey: string | null | undefined): ManualSourceTarget | null {
    const key = rawKey?.trim() ?? '';
    if (!key || key === 'auto') return { kind: 'auto' };
    if (key.startsWith('official:')) {
        const id = key.slice('official:'.length).trim();
        return id ? { kind: 'official', id } : null;
    }
    if (key.startsWith('script:')) {
        const id = key.slice('script:'.length).trim();
        return id ? { kind: 'script', id } : null;
    }
    return null;
}

export function doesManualPinMatchSong(
    pin: ManualSourcePin | null | undefined,
    song: SongResult | null | undefined,
): boolean {
    if (!pin || !song) return false;
    return pin.songKey === getPlaybackSongKey(song);
}

export function resolveManualSwitchResumeTime({
    requestedResumeSec,
    originalSong,
    playbackCandidate,
    decodedDurationSec,
}: {
    requestedResumeSec: number;
    originalSong: SongResult;
    playbackCandidate?: SongResult;
    decodedDurationSec?: number | null;
}): SwitchResumeDecision {
    const safeRequested = Number.isFinite(requestedResumeSec) && requestedResumeSec > 0
        ? requestedResumeSec
        : 0;
    const origSec = originalSong.durationMs && originalSong.durationMs > 0
        ? originalSong.durationMs / 1000
        : 0;
    const decodedSec = decodedDurationSec && Number.isFinite(decodedDurationSec) && decodedDurationSec > 0
        ? decodedDurationSec
        : 0;
    const candidateSec = playbackCandidate?.durationMs && playbackCandidate.durationMs > 0
        ? playbackCandidate.durationMs / 1000
        : 0;
    const targetSec = decodedSec > 0 ? decodedSec : candidateSec;

    if (playbackCandidate?.name && haveConflictingVersionTags(originalSong.name, playbackCandidate.name)) {
        return { resumeSec: 0, resetReason: 'version-mismatch' };
    }

    if (origSec > 0 && targetSec > 0) {
        const toleranceSec = Math.max(8, origSec * 0.08);
        if (Math.abs(targetSec - origSec) > toleranceSec) {
            return { resumeSec: 0, resetReason: 'duration-mismatch' };
        }
    }

    if (safeRequested <= 0) {
        return { resumeSec: 0, resetReason: null };
    }

    if (targetSec > 0 && safeRequested >= Math.max(0, targetSec - 1)) {
        return { resumeSec: 0, resetReason: 'past-end' };
    }

    return { resumeSec: safeRequested, resetReason: null };
}

export function formatManualSourceError(targetLabel: string, failure?: PlaybackFailure | null): string {
    const name = targetLabel.trim() || '目标音源';
    const suffix = '，继续播放当前音源';
    if (!failure) {
        return `无法切换至「${name}」：暂未获取到可播音频流${suffix}`;
    }
    switch (failure.reason) {
        case 'not-signed-in':
        case 'session-expired':
            return `无法切换至「${name}」：需要先登录对应平台账号${suffix}`;
        case 'membership-required':
        case 'purchase-required':
        case 'entitlement-required':
            return `无法切换至「${name}」：目标音源受会员或版权权限限制${suffix}`;
        case 'preview-only':
            return `无法切换至「${name}」：目标音源仅提供试听片段${suffix}`;
        case 'region-restricted':
            return `无法切换至「${name}」：目标音源存在地区版权限制${suffix}`;
        case 'taken-down':
            return `无法切换至「${name}」：未在目标平台匹配到可播的同版本歌曲${suffix}`;
        case 'network':
        case 'timeout':
        case 'service-unavailable':
        case 'rate-limited':
            return `无法切换至「${name}」：目标音源服务或网络暂不可用${suffix}`;
        default: {
            const detail = failure.displayMessage?.trim() || failure.message?.trim();
            if (detail && !detail.includes('AbortError')) {
                return `无法切换至「${name}」：${detail}${suffix}`;
            }
            return `无法切换至「${name}」：未匹配到可播音频流${suffix}`;
        }
    }
}

export function formatManualSwitchNotice({
    isAuto,
    actualSourceLabel,
    downgradedText,
    resetReason,
}: {
    isAuto: boolean;
    actualSourceLabel: string;
    downgradedText?: string | null;
    resetReason?: SwitchResumeResetReason;
}): string {
    const parts: string[] = [];
    if (isAuto) {
        parts.push(actualSourceLabel ? `已恢复当前歌曲自动选源（${actualSourceLabel}）` : '已恢复当前歌曲自动选源');
    } else if (downgradedText) {
        parts.push(downgradedText);
    } else if (actualSourceLabel) {
        parts.push(`已切换至「${actualSourceLabel}」`);
    }
    if (resetReason === 'version-mismatch' || resetReason === 'duration-mismatch') {
        parts.push('目标音源时长或版本与原曲存在差异，已从头开始播放');
    } else if (resetReason === 'past-end') {
        parts.push('当前进度超出目标音源时长，已从头开始播放');
    }
    return parts.join('；');
}
