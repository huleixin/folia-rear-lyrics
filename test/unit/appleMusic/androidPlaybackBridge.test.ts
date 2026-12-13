import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// test/unit/appleMusic/androidPlaybackBridge.test.ts
const asset = readFileSync(new URL('../../../android/app/src/main/assets/appleMusicBridge.js', import.meta.url), 'utf8');

function companion() {
    let nextId = 0;
    const reload = vi.fn();
    const player = {
        api: { v3: { music: vi.fn() } },
        isAuthorized: true,
        isPlaying: false,
        previewOnly: false,
        storefrontId: 'us',
        playbackState: 2,
        currentPlaybackTime: 0,
        nowPlayingItem: { id: '' },
        setQueue: vi.fn(async ({ song }: { song: string }) => {
            player.currentPlaybackTime = 0;
            player.nowPlayingItem = { id: song };
        }),
        play: vi.fn(async () => { player.isPlaying = true; }),
        pause: vi.fn(async () => { player.isPlaying = false; }),
        seekToTime: vi.fn(async (seconds: number) => { player.currentPlaybackTime = seconds; }),
    };
    const page = {
        __foliaCompanionHost: 'android',
        __foliaAccountStorefront: 'us',
        MusicKit: { getInstance: () => player },
        location: { reload },
        __foliaAppleMusicBuild: undefined as undefined | ((message: unknown) => string),
    };
    const context = createContext({
        window: page, Date, URL, setTimeout, clearTimeout, navigator: {},
        console: { log: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });
    runInContext(asset, context);
    const request = (operation: string, params = {}) =>
        runInContext(page.__foliaAppleMusicBuild!({ id: String(++nextId), operation, params }), context);
    return { player, reload, request };
}

describe('Android Apple Music bridge startup', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('requires two advancing samples for the queued song, including after restoring or resuming', async () => {
        const { player, request } = companion();
        expect(await request('playSong', { catalogId: '123', startSec: 30 })).toMatchObject({ ok: true, data: { isPlaying: false } });
        expect(await request('playbackStatus')).toMatchObject({ data: { isPlaying: false, starting: true, positionMs: 30000 } });
        expect(player.seekToTime).toHaveBeenCalledWith(30);
        await vi.advanceTimersByTimeAsync(500);
        player.currentPlaybackTime = 30.5;
        expect(await request('playbackStatus')).toMatchObject({ data: { isPlaying: true, catalogId: '123', positionMs: 30500 } });
        await request('pause');
        expect(await request('playbackStatus')).toMatchObject({ data: { isPlaying: false, positionMs: 30500 } });
        await request('resume');
        expect(await request('playbackStatus')).toMatchObject({ data: { isPlaying: false, starting: true } });
        await vi.advanceTimersByTimeAsync(500);
        player.currentPlaybackTime = 31;
        expect(await request('playbackStatus')).toMatchObject({ data: { isPlaying: true } });
    });

    it('times out a stationary clock without carrying an ended state into the new track', async () => {
        const { player, request } = companion();
        await request('playSong', { catalogId: '123' });
        player.playbackState = 5;
        expect(await request('playbackStatus')).toMatchObject({ data: { starting: true, isPlaying: false, state: null } });
        await vi.advanceTimersByTimeAsync(18000);
        expect(await request('playbackStatus')).toMatchObject({ data: {
            isPlaying: false, positionMs: 0, state: null, playError: { mediaId: '123', reason: 'NO_AUDIO_START' },
        } });
    });

    it('reports the player refusal for the requested item', async () => {
        const { player, request } = companion();
        player.play.mockRejectedValueOnce(new Error('MKError NOT_AUTHORIZED'));
        await request('playSong', { catalogId: '123' });
        await vi.advanceTimersByTimeAsync(0);
        expect(await request('playbackStatus')).toMatchObject({ data: {
            isPlaying: false, playError: { mediaId: '123', reason: 'NOT_AUTHORIZED' },
        } });
    });

    it('drops superseded queued plays and reloads if a mutation hangs', async () => {
        const { player, request, reload } = companion();
        const first = request('playSong', { catalogId: '123' });
        const second = request('playSong', { catalogId: '456' });
        expect(await first).toMatchObject({ ok: false, error: 'stale-request' });
        expect(await second).toMatchObject({ ok: true });
        expect(player.setQueue).toHaveBeenCalledTimes(1);
        expect(player.nowPlayingItem.id).toBe('456');
        player.setQueue.mockImplementationOnce(() => new Promise(() => {}));
        const hung = request('playSong', { catalogId: '789' });
        await vi.advanceTimersByTimeAsync(18001);
        expect(await hung).toMatchObject({ ok: false, error: 'timeout' });
        expect(reload).toHaveBeenCalledOnce();
    });
});
