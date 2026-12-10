export type LibrarySnapshot<T> = { data: T | undefined; loading: boolean; error: string };
// Retain successful empty values as well as non-empty values.
const idle: LibrarySnapshot<never> = { data: undefined, loading: false, error: '' };

/** Shared data lifetime, independent of the React or Compose page. */
export class LibrarySnapshotResource<T> {
    private snapshot: LibrarySnapshot<T> = idle;
    private listeners = new Set<() => void>();
    private generation = 0;
    private pending?: Promise<void>;
    private queued?: () => Promise<void>;
    private pendingGeneration = -1;
    private fresh = false;
    constructor(private equal: (a: T, b: T) => boolean = Object.is) {}
    get = () => this.snapshot;
    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };
    private update(data: T | undefined, loading: boolean, error = '') {
        const previous = this.snapshot;
        if (data !== undefined && previous.data !== undefined && this.equal(data, previous.data)) data = previous.data;
        if (data === previous.data && loading === previous.loading && error === previous.error) return;
        this.snapshot = { data, loading, error };
        this.listeners.forEach(listener => listener());
    }
    invalidate(clear = false) {
        this.generation++;
        this.fresh = false;
        if (clear) this.update(undefined, false);
    }
    begin() { if (this.snapshot.data === undefined) this.update(undefined, true); }
    publish(data: T) { this.update(data, false); }
    fail(error: string) { this.update(this.snapshot.data, false, error); }
    refresh(load: (publish: (data: T) => void) => Promise<T>, error: string, current = () => true): Promise<void> {
        if (this.pending) {
            if (this.pendingGeneration !== this.generation) this.queued = () => this.refresh(load, error, current);
            return this.pending;
        }
        if (this.fresh) return Promise.resolve();
        const generation = this.generation;
        const valid = () => this.generation === generation && current();
        this.pendingGeneration = generation;
        this.begin();
        const pending = Promise.resolve().then(() => load(data => {
            if (valid()) this.update(data, false);
        })).then(data => {
            if (!valid()) return;
            this.fresh = true;
            this.update(data, false);
        }, reason => {
            if (!valid()) return;
            this.update(this.snapshot.data, false, reason instanceof LibraryRefreshError ? reason.message : error);
        }).finally(() => {
            this.pending = undefined;
            const queued = this.queued;
            this.queued = undefined;
            if (queued) void queued();
        });
        this.pending = pending;
        return pending;
    }
}

export class LibraryRefreshError extends Error {}

export function boundedLibraryResources<K, V>(limit: number, create: (key: K) => V) {
    const entries = new Map<K, V>();
    return {
        get(key: K) {
            const value = entries.get(key) ?? create(key);
            entries.delete(key);
            entries.set(key, value);
            if (entries.size > limit) entries.delete(entries.keys().next().value!);
            return value;
        },
        values: () => entries.values(),
    };
}
