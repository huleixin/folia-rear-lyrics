import { create } from 'zustand';
import type { SongResult } from '../../types';
import {
    getPlaybackSongKey,
    getPlaybackSourceRef,
    resolveNavidromePlaybackCarrier,
} from '../../utils/appPlaybackGuards';

type OptimisticFavoriteEntry = {
    liked: boolean;
    version: number;
};

type OptimisticFavoriteState = {
    overrides: Record<string, OptimisticFavoriteEntry>;
};

export const useOptimisticFavoriteStore = create<OptimisticFavoriteState>(() => ({
    overrides: {},
}));

let nextVersion = 0;
const inFlightChains = new Map<string, Promise<unknown>>();

/** Produces a stable cross-surface key so Search, Lyrics, Player, and Collection share one optimistic slot. */
export function getFavoriteTrackKey(song: SongResult | null | undefined): string {
    if (!song) return '';
    const source = getPlaybackSourceRef(song);
    if (source.kind === 'online') {
        return `online:${source.providerId}:${String(source.mediaId)}`;
    }
    if (source.kind === 'navidrome') {
        const carrier = resolveNavidromePlaybackCarrier(song);
        return `navidrome:${carrier?.navidromeData.id ?? String(source.mediaId)}`;
    }
    if (source.kind === 'local') {
        return `local:${String(source.mediaId)}`;
    }
    return getPlaybackSongKey(song);
}

/** Immediately records user-intended favorite state before awaiting network/storage mutations. */
export function beginOptimisticFavorite(key: string, liked: boolean): number {
    if (!key) return 0;
    const version = ++nextVersion;
    useOptimisticFavoriteStore.setState(state => ({
        overrides: {
            ...state.overrides,
            [key]: { liked, version },
        },
    }));
    return version;
}

/** Releases the optimistic override only if no newer tap has superseded this request token. */
export function finishOptimisticFavorite(key: string, version: number): boolean {
    if (!key || !version) return false;
    const current = useOptimisticFavoriteStore.getState().overrides[key];
    if (!current || current.version !== version) return false;
    useOptimisticFavoriteStore.setState(state => {
        if (state.overrides[key]?.version !== version) return state;
        const next = { ...state.overrides };
        delete next[key];
        return { overrides: next };
    });
    return true;
}

export function isLatestOptimisticFavorite(key: string, version: number): boolean {
    if (!key || !version) return false;
    return useOptimisticFavoriteStore.getState().overrides[key]?.version === version;
}

export function getOptimisticFavoriteOverride(
    song: SongResult | null | undefined,
    overrides: Record<string, OptimisticFavoriteEntry> = useOptimisticFavoriteStore.getState().overrides,
): boolean | undefined {
    const key = getFavoriteTrackKey(song);
    if (!key) return undefined;
    return overrides[key]?.liked;
}

export function resolveOptimisticFavorite(
    song: SongResult | null | undefined,
    baseLiked: boolean,
    overrides?: Record<string, OptimisticFavoriteEntry>,
): boolean {
    const override = getOptimisticFavoriteOverride(song, overrides);
    return override !== undefined ? override : baseLiked;
}

/** Serializes rapid double-taps per song key so concurrent backend requests never race out of order. */
export function runSerializedFavoriteMutation<T>(key: string, task: () => Promise<T>): Promise<T> {
    if (!key) return task();
    const prev = inFlightChains.get(key) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(() => task());
    const tracked = next.catch(() => undefined);
    inFlightChains.set(key, tracked);
    void tracked.finally(() => {
        if (inFlightChains.get(key) === tracked) {
            inFlightChains.delete(key);
        }
    });
    return next;
}

export function resetOptimisticFavoritesForTests(): void {
    nextVersion = 0;
    inFlightChains.clear();
    useOptimisticFavoriteStore.setState({ overrides: {} });
}
