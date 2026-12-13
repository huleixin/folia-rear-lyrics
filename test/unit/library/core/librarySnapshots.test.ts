import { describe, expect, it, vi } from 'vitest';
import { LibrarySnapshotResource } from '../../../../src/library/core/services/librarySnapshot';
import { LibraryDirectoryEntry, libraryDirectoryKey } from '../../../../src/library/core/services/libraryDirectoryCache';
import { calendarOverviewWindow, summarizeOverview } from '../../../../src/library/core/model/footprintOverview';
import type { LibraryPageState } from '../../../../src/library/core/services/unifiedLibrary';
import type { ListeningSessionRecord } from '../../../../src/types/listeningStatistics';

// Regression checks for page remounts, offline refreshes, and date boundaries.
const defer = <T>() => { let resolve!: (value: T) => void;
    return { promise: new Promise<T>(done => { resolve = done; }), resolve: (value: T) => resolve(value) }; };
const page = (id?: string, hasMore = false, nextOffset = 1): LibraryPageState => ({ providerId: 'qq', resource: 'playlists',
    status: id ? 'ready' : 'empty', items: id ? [{ providerId: 'qq', type: 'playlist', id, name: id }] : [], hasMore, nextOffset });

describe('shared Library snapshots', () => {
    it('merges concurrent reads and presents a known empty list immediately on remount and after a refresh failure', async () => {
        const resource = new LibrarySnapshotResource<string[]>();
        const read = vi.fn(async () => []);
        const unsub = resource.subscribe(vi.fn());
        await Promise.all([resource.refresh(read, 'offline'), resource.refresh(read, 'offline')]);
        unsub();
        const before = resource.get();
        await resource.refresh(read, 'offline');
        expect(resource.get()).toBe(before);
        expect(read).toHaveBeenCalledTimes(1);
        resource.invalidate();
        await resource.refresh(async () => { throw Error(); }, 'offline');
        expect(resource.get()).toEqual({ data: [], loading: false, error: 'offline' });
    });

    it('discards a stale partial and final result and runs a refresh queued by invalidation', async () => {
        const resource = new LibrarySnapshotResource<string>();
        const request = defer<string>();
        const old = resource.refresh(async publish => {
            const value = await request.promise; publish(value); return value;
        }, 'error');
        resource.invalidate(true);
        void resource.refresh(async () => 'current', 'error');
        request.resolve('stale');
        await old;
        await vi.waitFor(() => expect(resource.get()).toEqual({ data: 'current', loading: false, error: '' }));
    });

    it('hydrates an account directory offline, preserves empty data, and retries on reconnect', async () => {
        const saved = page();
        const disk = { read: vi.fn(async () => ({ page: saved, timestamp: 1 })), write: vi.fn(async () => {}) };
        const entry = new LibraryDirectoryEntry(disk, () => 400_000);
        const online = vi.fn(async () => page('new'));
        await entry.refresh('a', () => true, async () => ({ ...page(), status: 'error' }));
        expect(entry.get()).toEqual({ page: saved, refreshing: false, failed: true });
        await entry.refresh('a', () => true, online);
        expect(online).not.toHaveBeenCalled();
        await entry.refresh('a', () => true, online, true);
        expect(entry.get().page?.items[0].id).toBe('new');
        expect(disk.read).toHaveBeenCalledTimes(1);
        expect(libraryDirectoryKey('qq', 'Alice', 'playlists')).not.toBe(libraryDirectoryKey('qq', 'Bob', 'playlists'));
    });

    it('shows a fresh disk page immediately but revalidates a change made before the first Library visit', async () => {
        const saved = page('before-edit');
        const latest = defer<LibraryPageState>();
        const read = vi.fn(() => latest.promise);
        const entry = new LibraryDirectoryEntry({ read: async () => ({ page: saved, timestamp: 999 }), write: async () => {} }, () => 1_000);
        const request = entry.refresh('after-edit', () => true, read);
        await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(1));
        expect(entry.get().page).toBe(saved);
        latest.resolve(page('after-edit'));
        await request;
        await entry.refresh('after-edit', () => true, read);
        expect(entry.get().page?.items[0].id).toBe('after-edit');
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('discards in-flight pagination after an account or collection change and retains the loaded scroll extent', async () => {
        const disk = { read: async () => undefined, write: vi.fn(async () => {}) };
        const entry = new LibraryDirectoryEntry(disk);
        let epoch = 'a';
        await entry.refresh('a', () => epoch === 'a', async () => page('1', true));
        const stale = defer<LibraryPageState>();
        const pending = entry.more('a', () => epoch === 'a', () => stale.promise);
        await Promise.resolve();
        epoch = 'b';
        await entry.refresh('b', () => epoch === 'b', async () => page('2', true));
        stale.resolve(page('stale'));
        await pending;
        await entry.more('b', () => epoch === 'b', async () => page('3', false, 2));
        epoch = 'c';
        await entry.refresh('c', () => epoch === 'c', async ({ offset }) => offset ? page('5', false, 2) : page('4', true));
        expect(entry.get().page?.items.map(item => item.id)).toEqual(['4', '5']);
        expect(disk.write.mock.calls.length).toBe(3);
    });

    it('counts only the overlap after midnight and month rollover, with a real zero for an empty ledger', () => {
        const midnight = new Date(2026, 11, 1).getTime();
        const before = calendarOverviewWindow(midnight - 1), after = calendarOverviewWindow(midnight + 60_000);
        const crossing = { songKey: 'a', startedAt: midnight - 60_000, endedAt: midnight + 60_000, seconds: 120 } as ListeningSessionRecord;
        const previous = { songKey: 'b', startedAt: midnight - 120_000, endedAt: midnight - 60_000, seconds: 60 } as ListeningSessionRecord;
        expect(before.key).not.toBe(after.key);
        expect(summarizeOverview([crossing, previous], after)).toEqual({ todaySeconds: 60, todaySongs: 1, monthSeconds: 60 });
        expect(summarizeOverview([crossing, previous], before)).toEqual({ todaySeconds: 120, todaySongs: 2, monthSeconds: 120 });
        expect(summarizeOverview([], after)).toEqual({ todaySeconds: 0, todaySongs: 0, monthSeconds: 0 });
    });
});
