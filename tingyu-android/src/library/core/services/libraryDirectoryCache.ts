import type { MediaId } from '../../../types/onlineMusic';
import type { LibraryPageState, LibraryResource } from './unifiedLibrary';

export type DirectoryEntry = { page?: LibraryPageState; refreshing: boolean; failed: boolean };
type SavedDirectory = { page: LibraryPageState; timestamp: number };
type ReadPage = (options: { offset?: number; refresh?: boolean }) => Promise<LibraryPageState>;
const TTL = 3 * 60_000;
const RETRY_AFTER = 30_000;
const keyForItem = (item: LibraryPageState['items'][number]) => JSON.stringify([item.type, String(item.id)]);
const successful = (page: LibraryPageState) => page.status === 'ready' || page.status === 'empty';

export const libraryDirectoryKey = (id: string, account: MediaId, resource: LibraryResource) => JSON.stringify([id, String(account), resource]);

export class LibraryDirectoryEntry {
    private state: DirectoryEntry = { refreshing: false, failed: false };
    private listeners = new Set<() => void>();
    private verified = 0;
    private lastFailure?: number;
    private loadedPages = 0;
    private diskRead = false;
    private job?: { identity: string; token: object; promise: Promise<void> };
    private scope?: string;
    constructor(private disk: { read(): Promise<SavedDirectory | undefined>; write(value: SavedDirectory, current: () => boolean): Promise<void> },
        private now = Date.now) {}
    get = () => this.state;
    subscribe = (listener: () => void) => {
        this.listeners.add(listener);
        return () => { this.listeners.delete(listener); };
    };
    private update(value: Partial<DirectoryEntry>) {
        const next = { ...this.state, ...value };
        if (next.page && this.state.page && JSON.stringify(next.page) === JSON.stringify(this.state.page)) next.page = this.state.page;
        if (next.page === this.state.page && next.refreshing === this.state.refreshing && next.failed === this.state.failed) return;
        this.state = next;
        this.listeners.forEach(callback => callback());
    }
    private run(identity: string, current: () => boolean, work: (valid: () => boolean) => Promise<void>) {
        if (!current()) return Promise.resolve();
        if (this.job?.identity === identity) return this.job.promise;
        const token = {};
        const valid = () => this.job?.token === token && current();
        const promise = Promise.resolve().then(async () => { if (valid()) await work(valid); }).catch(() => {
            if (!valid()) return;
            this.lastFailure = this.now();
            this.update({ failed: true });
        }).finally(() => {
            if (this.job?.token !== token) return;
            this.job = undefined;
            if (current()) this.update({ refreshing: false });
        });
        this.job = { identity, token, promise };
        return promise;
    }
    refresh(identity: string, current: () => boolean, read: ReadPage, reconnected = false) {
        return this.run(identity, current, async valid => {
            const newScope = this.scope !== undefined && this.scope !== identity;
            this.scope = identity;
            let hydrated = false;
            if (!this.diskRead && !this.state.page) {
                const saved = await this.disk.read().catch(() => undefined);
                if (!valid()) return;
                this.diskRead = true;
                if (saved && successful(saved.page)) {
                    hydrated = true;
                    this.verified = saved.timestamp;
                    this.loadedPages = 1;
                    this.update({ page: saved.page });
                }
            }
            const now = this.now();
            // A process-local collection edit may have preceded this entry's first disk read.
            if (!newScope && !hydrated && (this.lastFailure !== undefined && !reconnected && now - this.lastFailure < RETRY_AFTER
                || this.lastFailure === undefined && this.state.page && now >= this.verified && now - this.verified < TTL)) return;
            this.update({ refreshing: true });
            const first = await read({ refresh: newScope });
            if (!valid()) return;
            if (!successful(first)) {
                if (first.status === 'error') throw new Error('Directory refresh failed');
                return;
            }
            let page = first, depth = 1;
            // Keep the existing scroll extent when refreshing a directory the user has paged through.
            for (; depth < this.loadedPages && page.hasMore; depth++) {
                const next = await read({ offset: page.nextOffset, refresh: newScope });
                if (!valid()) return;
                if (!successful(next)) throw new Error('Directory refresh failed');
                page = appendPage(page, next);
            }
            this.loadedPages = depth;
            this.verified = this.now();
            this.lastFailure = undefined;
            this.update({ page, failed: false });
            // Only persist the first page: later pages are rebuilt on demand after a cold start.
            void this.disk.write({ page: first, timestamp: this.verified }, current).catch(() => {});
        });
    }
    more(identity: string, current: () => boolean, read: ReadPage) {
        if (this.job || this.scope !== identity || !this.state.page?.hasMore) return Promise.resolve();
        return this.run(identity, current, async valid => {
            const old = this.state.page!;
            const next = await read({ offset: old.nextOffset });
            if (!valid()) return;
            if (!successful(next)) throw new Error('Directory page failed');
            this.loadedPages++;
            this.lastFailure = undefined;
            this.update({ page: appendPage(old, next), failed: false });
        });
    }
}

function appendPage(old: LibraryPageState, next: LibraryPageState): LibraryPageState {
    const seen = new Set(old.items.map(keyForItem));
    const added = next.items.filter(item => !seen.has(keyForItem(item)));
    const items = [...old.items, ...added];
    return { ...next, items, status: items.length ? 'ready' : 'empty', hasMore: next.hasMore && added.length > 0 };
}
