import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { SongResult } from '../types';
import { HomeRecommendationPool } from '../services/discovery/homeRecommendationPool';

// Native navigation can unmount this page. Keep a bounded cache scoped to its account and source.
const pools = new Map<string, HomeRecommendationPool>();
function poolFor(owner: string) {
    const existing = pools.get(owner);
    if (existing) return existing;
    const pool = new HomeRecommendationPool();
    pools.set(owner, pool);
    if (pools.size > 4) {
        const oldest = pools.keys().next().value!;
        pools.get(oldest)?.cancel();
        pools.delete(oldest);
    }
    return pool;
}

export function useHomeRecommendationPool(
    owner: string,
    active: boolean,
    candidates: SongResult[],
    rank: (songs: SongResult[]) => SongResult[],
    load: (round: number, signal: AbortSignal) => Promise<SongResult[]>,
    notice: (message: string) => void,
) {
    const pool = useMemo(() => poolFor(owner), [owner]);
    const shown = useSyncExternalStore(pool.subscribe, pool.snapshot);
    const current = useRef<HomeRecommendationPool | null>(null);

    useLayoutEffect(() => {
        current.current = active ? pool : null;
        return () => {
            current.current = null;
            pool.cancel();
        };
    }, [pool, active]);

    useLayoutEffect(() => {
        if (active) pool.update(candidates, rank);
    }, [pool, active, candidates, rank]);

    return {
        shown,
        async next() {
            if (current.current !== pool) return;
            const switched = await pool.next(load);
            if (!switched && current.current === pool) notice('暂时没有更多推荐');
        },
    };
}
