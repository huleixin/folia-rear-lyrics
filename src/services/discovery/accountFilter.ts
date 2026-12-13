import type { SongResult } from '../../types';
import type { OnlineProviderAccountState } from '../../stores/useOnlineProviderAccountStore';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { getSongAvailability, isSongUnavailable } from '../onlineMusic/songAvailability';

/**
 * 判断音源是否“明确已知未登录”。
 *
 * 规则：
 * - 只有当音源需要账号且账号状态已水合完成 (`hydration === 'ready'`) 且明确为 `'anonymous'` 时，才视为已知未登录并过滤；
 * - 若状态为 `'unknown'`、`'loading'` 或 `'error'`（如网络失败导致登录态不可靠），不悄悄删掉曲目，保留给播放阶段兜底。
 */
export function isProviderAccountKnownUnauthenticated(
    providerId: string,
    accounts: Record<string, OnlineProviderAccountState | undefined> | undefined,
    requiresAccount: boolean,
): boolean {
    if (!requiresAccount) return false;
    const account = accounts?.[providerId];
    if (!account) return false;
    return account.hydration === 'ready' && account.status === 'anonymous';
}

/** 判断曲目是否属于已知未登录的在线音源。 */
export function isSongFromKnownUnauthenticatedProvider(
    song: SongResult,
    accounts: Record<string, OnlineProviderAccountState | undefined> | undefined,
    requiresAccountOf: (providerId: string) => boolean,
): boolean {
    const source = getPlaybackSourceRef(song);
    if (source.kind !== 'online') return false;
    return isProviderAccountKnownUnauthenticated(source.providerId, accounts, requiresAccountOf(source.providerId));
}

/** 静态信息已明确不可播或受限的曲目，不应放在推荐列表第一位。 */
export function isSongKnownStaticallyUnplayable(song: SongResult): boolean {
    const availability = getSongAvailability(song);
    return availability.state === 'unavailable' || availability.reason === 'restricted';
}

/**
 * 过滤掉已知下架曲目（若存在其他候选），并确保推荐列表第一位不是静态不可播/受限曲目，
 * 同时尽量保持其余曲目的原有排序。
 */
export function ensurePlayableDiscoveryLead(songs: SongResult[]): SongResult[] {
    if (!songs.length) return songs;
    const withoutUnavailable = songs.filter(song => !isSongUnavailable(song));
    const pool = withoutUnavailable.length > 0 ? withoutUnavailable : songs;
    const leadIndex = pool.findIndex(song => !isSongKnownStaticallyUnplayable(song));
    if (leadIndex <= 0) return pool;
    const lead = pool[leadIndex];
    return [lead, ...pool.slice(0, leadIndex), ...pool.slice(leadIndex + 1)];
}
