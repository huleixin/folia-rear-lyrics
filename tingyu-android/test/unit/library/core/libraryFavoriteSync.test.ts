import { describe, expect, it, vi } from 'vitest';
import { DiscoveryRequestCache } from '@/services/discovery/requestCache';
import { LibraryFavoriteSync } from '@/library/core/services/libraryFavoriteSync';
import { OnlineProviderError } from '@/types/onlineMusic';
import type { SongResult } from '@/types';

// test/unit/library/core/libraryFavoriteSync.test.ts
const saved = [{ id: 1 }] as SongResult[];
const deferred = <T>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(done => { resolve = done; });
    return { promise, resolve };
};

describe('library favorites synchronization', () => {
    it('publishes the first page and keeps those rows when a later page fails', async () => {
        const sync = new LibraryFavoriteSync();
        const later = deferred<SongResult[]>();
        const first = sync.refresh({
            version: 'v', current: () => true, read: async () => undefined, failed: vi.fn(),
            request: async (_signal, _force, progress) => {
                progress(saved);
                await later.promise;
                throw new OnlineProviderError('network', 'offline');
            },
        });
        await vi.waitFor(() => expect(sync.get()).toMatchObject({ songs: saved, version: 'v' }));
        expect(sync.get().ready).toBeUndefined();
        later.resolve([]);
        await first;
        expect(sync.get()).toMatchObject({ songs: saved, issue: { kind: 'network' } });
    });

    it('keeps cached songs on a partial failure and only forces the selected retry', async () => {
        const selected = new LibraryFavoriteSync(), other = new LibraryFavoriteSync();
        const response = deferred<SongResult[]>();
        const request = vi.fn().mockRejectedValueOnce(new OnlineProviderError('network', 'offline')).mockReturnValue(response.promise);
        const input = { version: 'before', current: () => true, read: async () => saved, request, failed: vi.fn() };
        const healthy = vi.fn(async () => []);
        await Promise.all([selected.refresh(input), other.refresh({ ...input, request: healthy })]);
        expect(selected.get()).toMatchObject({ songs: saved, issue: { kind: 'network' }, retrying: false });
        expect(other.get()).toMatchObject({ songs: [], ready: true });
        await selected.refresh(input);
        expect(request).toHaveBeenCalledTimes(1);
        const retry = selected.refresh({ ...input, mode: 'manual' });
        expect(selected.get()).toMatchObject({ songs: saved, retrying: true });
        await selected.refresh({ ...input, mode: 'manual' });
        expect(request).toHaveBeenCalledTimes(2);
        expect(request.mock.calls[1][1]).toBe(true);
        response.resolve([]);
        await retry;
        expect(selected.get()).toMatchObject({ songs: [], issue: undefined, retrying: false });
        expect(healthy).toHaveBeenCalledOnce();
    });

    it('distinguishes unavailable access from an expired session and does not retry expired credentials', async () => {
        for (const auth of ['signed-out', 'expired'] as const) {
            const sync = new LibraryFavoriteSync();
            const request = vi.fn().mockRejectedValue(new OnlineProviderError('auth-required', 'status', 'qq', undefined, 401, undefined, { auth }));
            const input = { version: auth, current: () => true, read: async () => undefined, request, failed: vi.fn() };
            await sync.refresh(input);
            expect(sync.get().issue?.kind).toBe(auth === 'expired' ? 'login' : undefined);
            if (auth === 'expired') await sync.refresh({ ...input, mode: 'manual' });
            expect(request).toHaveBeenCalledOnce();
        }
    });

    it('does not accept results after an account or collection revision changes', async () => {
        const sync = new LibraryFavoriteSync(), stale = deferred<SongResult[]>();
        let latest = 'old';
        const options = { read: async () => undefined, failed: vi.fn() };
        const first = sync.refresh({ ...options, version: 'old', current: () => latest === 'old', request: () => stale.promise });
        await Promise.resolve();await Promise.resolve();
        latest = 'new';
        await sync.refresh({ ...options, version: 'new', current: () => latest === 'new', request: async () => [] });
        stale.resolve(saved);await first;
        expect(sync.get()).toMatchObject({ songs: [], version: 'new', issue: undefined });
    });

    it('releases the retry button at timeout without starting a second in-flight transport', async () => {
        vi.useFakeTimers();
        try {
            const sync = new LibraryFavoriteSync(), upstream = deferred<SongResult[]>();
            const cache = new DiscoveryRequestCache(1), transport = vi.fn(() => upstream.promise);
            const input = { version: 'v', current: () => true, read: async () => saved, failed: vi.fn(), timeout: 50,
                request: (signal: AbortSignal, force: boolean) => cache.read('qq', 1000, transport, signal, force) };
            const first = sync.refresh(input);
            await vi.advanceTimersByTimeAsync(50);await first;
            expect(sync.get()).toMatchObject({ songs: saved, issue: { kind: 'timeout' }, retrying: false });
            const second = sync.refresh({ ...input, mode: 'manual' });
            expect(sync.get().retrying).toBe(true);
            expect(transport).toHaveBeenCalledOnce();
            upstream.resolve([]);await second;
            expect(sync.get()).toMatchObject({ songs: [], issue: undefined, retrying: false });
        } finally { vi.useRealTimers(); }
    });
});
