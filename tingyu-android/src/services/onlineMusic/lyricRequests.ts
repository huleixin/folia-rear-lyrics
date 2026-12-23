import { OnlineProviderError, type ProviderLyricsResult, type LyricRequestFailure } from '../../types/onlineMusic';

// Bounded lyric-only transport sharing and backoff; errors never enter the lyric cache.
const TIMEOUT_MS = 6_000;
const MAX_CONCURRENT = 64;
const MAX_CONCURRENT_PER_PROVIDER = 8;
const active = new Map<string, Promise<ProviderLyricsResult>>();
const activeByProvider = new Map<string, number>();
const providerCooldown = new Map<string, { until: number; failure: LyricRequestFailure }>();
const songCooldown = new Map<string, { until: number; failure: LyricRequestFailure }>();

export function classifyLyricRequestFailure(error: unknown): LyricRequestFailure {
    const name = error && typeof error === 'object' && 'name' in error ? error.name : '';
    if (name === 'AbortError') return { kind: 'cancelled' };
    const providerError = error instanceof OnlineProviderError ? error : null;
    const status = providerError?.httpStatus;
    if (status === 429 || providerError?.code === 'rate-limited') {
        return { kind: 'rate-limited', retryAfterMs: providerError?.retryAfterMs };
    }
    if (status === 401 || status === 403 || providerError?.code === 'auth-required') return { kind: 'auth' };
    if (name === 'TimeoutError' || providerError?.code === 'timeout') return { kind: 'timeout' };
    if ((status && status >= 500) || providerError?.code === 'service-unavailable'
        || providerError?.code === 'network' || name === 'TypeError') return { kind: 'network' };
    if (name === 'SyntaxError' || providerError?.code === 'invalid-response') return { kind: 'invalid-response' };
    return { kind: 'unavailable' };
}

const failed = (failure: LyricRequestFailure): ProviderLyricsResult => ({ lyrics: null, isPureMusic: false, failure });

export function requestProviderLyrics(
    providerId: string,
    identity: string,
    start: () => Promise<ProviderLyricsResult>,
): Promise<ProviderLyricsResult> {
    const key = providerId + '/' + identity;
    const existing = active.get(key);
    if (existing) return existing;
    const providerActive = activeByProvider.get(providerId) ?? 0;
    if (active.size >= MAX_CONCURRENT || providerActive >= MAX_CONCURRENT_PER_PROVIDER) {
        return Promise.resolve(failed({ kind: 'unavailable' }));
    }
    const now = Date.now();
    const held = providerCooldown.get(providerId);
    if (held && held.until > now) return Promise.resolve(failed(held.failure));
    if (held) providerCooldown.delete(providerId);
    const last = songCooldown.get(key);
    if (last && last.until > now) return Promise.resolve(failed(last.failure));
    if (last) songCooldown.delete(key);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const transport = Promise.resolve().then(start).then(response =>
        response && typeof response.isPureMusic === 'boolean'
            ? response
            : failed({ kind: 'invalid-response' }));
    const deadline = new Promise<ProviderLyricsResult>(resolve => {
        timer = setTimeout(() => resolve(failed({ kind: 'timeout' })), TIMEOUT_MS);
    });
    const result = Promise.race([
        transport.catch(error => failed(classifyLyricRequestFailure(error))),
        deadline,
    ]).then(response => {
        if (timer !== undefined) clearTimeout(timer);
        const failure = response.failure;
        if (failure?.kind === 'rate-limited') {
            const wait = failure.retryAfterMs;
            const delay = typeof wait === 'number' && Number.isFinite(wait) ? Math.max(1_000, Math.min(60_000, wait)) : 8_000;
            const until = Date.now() + delay;
            if ((providerCooldown.get(providerId)?.until ?? 0) < until) providerCooldown.set(providerId, { until, failure });
        } else if (failure && failure.kind !== 'auth' && failure.kind !== 'cancelled') {
            if (songCooldown.size >= 256) {
                const oldest = songCooldown.keys().next().value;
                if (oldest !== undefined) songCooldown.delete(oldest);
            }
            songCooldown.set(key, { until: Date.now() + 2_500, failure });
        }
        return response;
    });
    active.set(key, result);
    activeByProvider.set(providerId, providerActive + 1);
    // Keep the entry until the underlying request finishes, so callers cannot pile up
    // real network requests when a provider ignores cancellation or misses the deadline.
    const release = () => {
        if (active.get(key) !== result) return;
        active.delete(key);
        const remaining = (activeByProvider.get(providerId) ?? 1) - 1;
        if (remaining > 0) activeByProvider.set(providerId, remaining);
        else activeByProvider.delete(providerId);
    };
    void transport.then(() => result.then(release), () => result.then(release));
    return result;
}
