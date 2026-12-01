import { boundedLibraryResources, LibrarySnapshotResource } from '../../library/core/services/librarySnapshot';
import type { DiscoveryResult } from './service';

// Keep rendered recommendation data outside the page lifetime, within its account/day scope.
type Reader = (publish: (result: DiscoveryResult) => DiscoveryResult, force: boolean) => Promise<void>;
export type DiscoveryFeedResult = DiscoveryResult & { refreshFailed?: boolean };
const empty: DiscoveryFeedResult[] = [];
const idle = { results: empty, busy: true };
const itemKey = (item: DiscoveryResult) => item.providerId + ':' + item.kind;

export class DiscoveryFeedSnapshot {
    private state = new LibrarySnapshotResource<typeof idle>();
    private freshUntil = 0;
    private pending?: Promise<void>;
    private forced = false;
    private queuedForce?: Promise<void>;
    get = () => this.state.get().data ?? idle;
    subscribe = this.state.subscribe;

    /** Serve the last complete feed while updating; only cold reads publish each section as it arrives. */
    load(read: Reader, current: () => boolean, force = false): Promise<void> {
        if (!current()) return Promise.resolve();
        if (this.pending) {
            if (force && !this.forced) {
                return this.queuedForce ??= this.pending.then(() => {
                    this.queuedForce = undefined;
                    return this.load(read, current, true);
                });
            }
            return this.pending;
        }
        if (!force && Date.now() < this.freshUntil) return Promise.resolve();

        const before = this.get();
        const cold = before.busy && before.results.length === 0;
        const previous = new Map(before.results.map(result => [itemKey(result), result]));
        const next = new Map<string, DiscoveryFeedResult>();
        const publish = (result: DiscoveryResult) => {
            if (!current()) throw new DOMException('Discovery scope changed', 'AbortError');
            const key = itemKey(result);
            const prior = previous.get(key);
            const retained = result.status === 'error' && (prior?.status === 'ready' || prior?.status === 'empty');
            const merged = retained ? prior.refreshFailed ? prior : { ...prior, refreshFailed: true }
                : prior && !prior.refreshFailed && !prior.songs.length && !prior.collections.length
                    && !result.songs.length && !result.collections.length && prior.status === result.status ? prior : result;
            next.set(key, merged);
            if (cold) this.state.publish({ results: [...next.values()], busy: true });
            return merged;
        };

        this.forced = force;
        if (force && !before.busy) this.state.publish({ ...before, busy: true });
        const finish = (items: DiscoveryFeedResult[], ttl: number) => {
            if (!current()) return;
            this.freshUntil = Date.now() + ttl;
            const unchanged = items.length === before.results.length && items.every((item, index) => item === before.results[index]);
            if (!unchanged || this.get().busy) this.state.publish({ results: unchanged ? before.results : items, busy: false });
        };
        const task = Promise.resolve().then(() => read(publish, force)).then(() => {
            const items = [...next.values()];
            const retryable = items.some(item => item.status === 'error' || item.status === 'loading' || item.refreshFailed);
            finish(items, retryable ? 30_000 : items.every(item => item.kind === 'daily') ? 6 * 3600_000 : 15 * 60_000);
        }, () => finish(before.results, 0)).finally(() => { this.pending = undefined; });
        this.pending = task;
        return task;
    }
}

export const discoveryFeedSnapshots = boundedLibraryResources(8, () => new DiscoveryFeedSnapshot());
