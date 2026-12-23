import { describe, expect, it, vi } from 'vitest';
import { requestProviderLyrics, classifyLyricRequestFailure } from '@/services/onlineMusic/lyricRequests';
import { OnlineProviderError } from '@/types/onlineMusic';

// Covers the request state contract shared by foreground, restore and prefetch.
const empty = { lyrics: null, isPureMusic: false };

describe('lyric request isolation', () => {
    it('keeps a valid empty response separate from transport, parser, and cancellation errors', async () => {
        await expect(requestProviderLyrics('empty', 'a', async () => empty)).resolves.toEqual(empty);
        await expect(requestProviderLyrics('offline', 'a', async () => { throw new TypeError('offline'); })).resolves.toMatchObject({ failure: { kind: 'network' } });
        expect(classifyLyricRequestFailure(new SyntaxError('bad response'))).toEqual({ kind: 'invalid-response' });
        expect(classifyLyricRequestFailure(new OnlineProviderError('auth-required', 'expired'))).toEqual({ kind: 'auth' });
        expect(classifyLyricRequestFailure(new DOMException('cancelled', 'AbortError'))).toEqual({ kind: 'cancelled' });
    });

    it('shares in-flight work for one song but not different song identities', async () => {
        const start = vi.fn(async () => empty);
        const first = requestProviderLyrics('pending', 'a', start);
        expect(requestProviderLyrics('pending', 'a', start)).toBe(first);
        await Promise.all([first, requestProviderLyrics('pending', 'b', start)]);
        expect(start).toHaveBeenCalledTimes(2);
    });

    it('backs off 429 for the provider without blocking other lyric sources', async () => {
        const throttled = vi.fn(async () => { throw new OnlineProviderError('rate-limited', 'wait', undefined, undefined, 429, 3000); });
        await expect(requestProviderLyrics('limited', 'a', throttled)).resolves.toMatchObject({ failure: { kind: 'rate-limited', retryAfterMs: 3000 } });
        await expect(requestProviderLyrics('limited', 'b', throttled)).resolves.toMatchObject({ failure: { kind: 'rate-limited' } });
        await expect(requestProviderLyrics('alternative', 'a', async () => empty)).resolves.toEqual(empty);
        expect(throttled).toHaveBeenCalledTimes(1);
    });

    it('reserves capacity for other providers while one source has hung requests', async () => {
        const finish: ((value: typeof empty) => void)[] = [];
        const start = vi.fn(() => new Promise<typeof empty>(resolve => finish.push(resolve)));
        const jobs = Array.from({ length: 8 }, (_, i) => requestProviderLyrics('hung-provider', String(i), start));
        try {
            await expect(requestProviderLyrics('hung-provider', 'overflow', start)).resolves.toMatchObject({ failure: { kind: 'unavailable' } });
            await expect(requestProviderLyrics('free-provider', 'same-song', async () => empty)).resolves.toEqual(empty);
            expect(start).toHaveBeenCalledTimes(8);
        } finally {
            finish.forEach(resolve => resolve(empty));
            await Promise.all(jobs);
        }
    });

    it('sets a deadline, keeping one real request in flight even if the transport lags', async () => {
        vi.useFakeTimers();
        try {
            let finish!: (value: typeof empty) => void;
            const start = vi.fn(() => new Promise<typeof empty>(resolve => { finish = resolve; }));
            const first = requestProviderLyrics('hanging', 'a', start);
            await vi.advanceTimersByTimeAsync(6001);
            await expect(first).resolves.toMatchObject({ failure: { kind: 'timeout' } });
            await expect(requestProviderLyrics('hanging', 'a', start)).resolves.toMatchObject({ failure: { kind: 'timeout' } });
            expect(start).toHaveBeenCalledTimes(1);
            finish(empty);
        } finally {
            vi.useRealTimers();
        }
    });
});
