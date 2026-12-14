import { describe, expect, it, vi } from 'vitest';
import { shownLoopMode, nextLoopMode } from '../../../src/utils/loopMode';
import { fmLookaheadWanted, topUpPersonalFm } from '../../../src/components/app/playback/start/personalFmLookahead';
import { checkAndSchedulePersonalFmReplenish, endPersonalFmPlaybackSession, ensurePersonalFmNextTracks } from '../../../src/services/onlineMusic/personalFmSession';
import { useAudioSettingsStore } from '../../../src/stores/useAudioSettingsStore';
import { usePlaybackStore } from '../../../src/stores/usePlaybackStore';
import type { SongResult } from '../../../src/types';

const makeSong = (id: string): SongResult => ({
    id,
    name: `Track ${id}`,
    artists: [{ id: 1, name: 'Artist' }],
    album: { id: 1, name: 'Album', coverUrl: '' },
    durationMs: 180000,
    sourceRef: { kind: 'online', providerId: 'netease', mediaId: id },
});

describe('loopMode in Personal FM', () => {
    it('masks loop-all as off in FM while preserving single-track loop and alternating off <-> one', () => {
        expect(shownLoopMode('all', true)).toBe('off');
        expect(shownLoopMode('one', true)).toBe('one');
        expect(shownLoopMode('all', false)).toBe('all');

        expect(nextLoopMode('off', true)).toBe('one');
        expect(nextLoopMode('all', true)).toBe('one');
        expect(nextLoopMode('one', true)).toBe('off');
    });

    it('cycles audioSettingsStore cleanly between order and one in Personal FM', () => {
        useAudioSettingsStore.getState().handleSetPlaybackMode('all');
        useAudioSettingsStore.getState().handleToggleLoopMode(true);
        expect(useAudioSettingsStore.getState().loopMode).toBe('one');
        useAudioSettingsStore.getState().handleToggleLoopMode(true);
        expect(useAudioSettingsStore.getState().loopMode).toBe('off');
    });
});

describe('personalFmLookahead', () => {
    it('requests replenishment when current track is within the tail threshold of FM queue', async () => {
        const songs = [makeSong('1'), makeSong('2'), makeSong('3')];
        expect(fmLookaheadWanted(false, songs, songs[2], 2)).toBe(false);
        expect(fmLookaheadWanted(true, songs, songs[1], 2)).toBe(true);

        usePlaybackStore.setState({ isFmMode: true, currentSong: songs[2], playQueue: songs });
        const mockReplenish = vi.fn(async () => [makeSong('4'), makeSong('5')]);
        const added = await topUpPersonalFm(songs[2], mockReplenish);
        expect(added).toBe(2);
        expect(mockReplenish).toHaveBeenCalledTimes(1);
    });
});


it('uses the same refill at the queue boundary and respects backoff after duplicate batches', async () => {
    endPersonalFmPlaybackSession();
    const queue = [makeSong('101')];
    const fetchBatch = vi.fn(async () => queue);
    const ctx = {
        isFmMode: true,
        currentSong: queue[0],
        playQueue: queue,
        setPlayQueue: vi.fn(),
        fetchBatch,
        wait: async () => {},
        readAccountKey: () => 'test-account',
    };
    try {
        const ahead = checkAndSchedulePersonalFmReplenish(ctx);
        const atEnd = ensurePersonalFmNextTracks(ctx);
        await expect(ahead).resolves.toEqual([]);
        await expect(atEnd).resolves.toEqual([]);
        expect(fetchBatch).toHaveBeenCalledTimes(2);
        await expect(ensurePersonalFmNextTracks(ctx)).resolves.toEqual([]);
        expect(fetchBatch).toHaveBeenCalledTimes(2);
        expect(ctx.setPlayQueue).not.toHaveBeenCalled();
    } finally {
        endPersonalFmPlaybackSession();
    }
});
