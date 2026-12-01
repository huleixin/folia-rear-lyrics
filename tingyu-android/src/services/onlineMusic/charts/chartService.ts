import type { ChartPlatformId, UnifiedPlatformChartsSnapshot } from '../../../types/charts';
import { OnlineProviderError } from '../../../types/onlineMusic';
import { omni } from '../omni';
import { describeChartError, fetchChartsForPlatform } from './adapters';
import { getChartPlatformDescriptor } from './platforms';

const CHARTS_CACHE_TTL_MS = 10 * 60_000;

interface CacheEntry {
    at: number;
    snapshot: UnifiedPlatformChartsSnapshot;
}

const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<UnifiedPlatformChartsSnapshot>>();

function accountScopeFor(platformId: ChartPlatformId): string {
    const providerId = getChartPlatformDescriptor(platformId).providerId;
    const summary = omni.getProviderSummaries().find(item => item.providerId === providerId);
    return `${platformId}:${summary?.user?.id ?? 'guest'}:${summary?.status ?? 'unknown'}`;
}

function abortError(): Error {
    return typeof DOMException !== 'undefined'
        ? new DOMException('Aborted', 'AbortError')
        : Object.assign(new Error('Aborted'), { name: 'AbortError' });
}

function withAbortSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
    if (!signal) return promise;
    if (signal.aborted) return Promise.reject(abortError());
    return new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(abortError());
        signal.addEventListener('abort', onAbort, { once: true });
        promise.then(
            value => { signal.removeEventListener('abort', onAbort); resolve(value); },
            error => { signal.removeEventListener('abort', onAbort); reject(error); },
        );
    });
}

export function getCachedPlatformCharts(platformId: ChartPlatformId): UnifiedPlatformChartsSnapshot | null {
    const entry = cache.get(accountScopeFor(platformId));
    return entry ? { ...entry.snapshot, fromCache: true } : null;
}

export function invalidatePlatformChartsCache(platformId?: ChartPlatformId): void {
    if (!platformId) {
        cache.clear();
        pending.clear();
        return;
    }
    const prefix = `${platformId}:`;
    for (const key of cache.keys()) {
        if (key.startsWith(prefix)) cache.delete(key);
    }
    for (const key of pending.keys()) {
        if (key.startsWith(prefix)) pending.delete(key);
    }
}

export async function loadPlatformCharts(
    platformId: ChartPlatformId,
    options: { refresh?: boolean; signal?: AbortSignal } = {},
): Promise<UnifiedPlatformChartsSnapshot> {
    const descriptor = getChartPlatformDescriptor(platformId);
    const scope = accountScopeFor(platformId);
    const existing = cache.get(scope);

    if (!options.refresh && existing && Date.now() - existing.at < CHARTS_CACHE_TTL_MS) {
        if (options.signal?.aborted) throw abortError();
        return { ...existing.snapshot, fromCache: true };
    }

    let task = pending.get(scope);
    if (!task) {
        task = (async () => {
            try {
                const outcome = await fetchChartsForPlatform(platformId);
                const snapshot: UnifiedPlatformChartsSnapshot = {
                    platformId,
                    platformLabel: descriptor.label,
                    providerId: descriptor.providerId,
                    status: outcome.status,
                    charts: outcome.charts,
                    fetchedAt: Date.now(),
                    fromCache: false,
                    ...(outcome.unsupportedReason ? { unsupportedReason: outcome.unsupportedReason, errorCode: 'unsupported' as const } : {}),
                };
                if (outcome.status === 'ready') {
                    cache.set(scope, { at: snapshot.fetchedAt!, snapshot });
                } else if (outcome.status === 'empty') {
                    cache.delete(scope);
                }
                return snapshot;
            } catch (error) {
                const { errorCode, errorMessage } = describeChartError(platformId, error);
                if (existing?.snapshot.charts.length) {
                    return {
                        ...existing.snapshot,
                        status: 'stale',
                        fromCache: true,
                        errorCode,
                        errorMessage: `${errorMessage}（当前显示缓存榜单）`,
                    };
                }
                if (error instanceof OnlineProviderError && error.code === 'unsupported') {
                    return {
                        platformId,
                        platformLabel: descriptor.label,
                        providerId: descriptor.providerId,
                        status: 'unsupported',
                        charts: [],
                        errorCode: 'unsupported',
                        unsupportedReason: errorMessage,
                    };
                }
                return {
                    platformId,
                    platformLabel: descriptor.label,
                    providerId: descriptor.providerId,
                    status: errorCode === 'auth-required' ? 'auth-required' : 'error',
                    charts: [],
                    errorCode,
                    errorMessage,
                };
            } finally {
                if (pending.get(scope) === task) {
                    pending.delete(scope);
                }
            }
        })();
        pending.set(scope, task);
    }

    return withAbortSignal(task, options.signal);
}
