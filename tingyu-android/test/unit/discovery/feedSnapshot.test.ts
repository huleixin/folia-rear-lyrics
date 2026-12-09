import { describe, expect, it, vi } from 'vitest';
import { DiscoveryFeedSnapshot } from '../../../src/services/discovery/feedSnapshot';
import type { DiscoveryResult } from '../../../src/services/discovery/service';

// Use a real successful empty section, which must not be treated as uninitialized.
const section = (status: DiscoveryResult['status'], id = 'p'): DiscoveryResult => ({
    providerId: id, kind: 'collections', status, songs: [], collections: [],
});
type Reader = Parameters<DiscoveryFeedSnapshot['load']>[0];

describe('discovery feed between page mounts', () => {
    it('coalesces a cold load and reuses the completed snapshot on return', async () => {
        const feed = new DiscoveryFeedSnapshot();
        const read = vi.fn<Reader>(async publish => { publish(section('empty')); });
        const one = feed.load(read, () => true);
        expect(feed.load(read, () => true)).toBe(one);
        await one;
        const completed = feed.get();
        await feed.load(read, () => true);
        expect(feed.get()).toBe(completed);
        expect(completed).toMatchObject({ busy: false, results: [{ status: 'empty' }] });
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('retains successful sections through a failed real refresh, then accepts an actual empty result', async () => {
        const feed = new DiscoveryFeedSnapshot();
        const ready: DiscoveryResult = {
            ...section('ready'), collections: [{ id: 'mix', name: 'mix', type: 'playlist', providerId: 'p' }],
        };
        await feed.load(async publish => { publish(ready); }, () => true);
        await feed.load(async (publish, force) => {
            expect(force).toBe(true);
            expect(feed.get()).toEqual({ busy: true, results: [ready] });
            publish(section('error'));
        }, () => true, true);
        expect(feed.get()).toEqual({ busy: false, results: [{ ...ready, refreshFailed: true }] });
        await feed.load(async publish => { publish(section('empty')); }, () => true, true);
        expect(feed.get()).toEqual({ busy: false, results: [section('empty')] });
    });

    it('does not publish a response from an account that changed while loading', async () => {
        const feed = new DiscoveryFeedSnapshot();
        let valid = true;
        await feed.load(async publish => {
            valid = false;
            publish(section('empty', 'previous-account'));
        }, () => valid);
        expect(feed.get().results).toEqual([]);
    });
});
