import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fnMusicCoverUrl, fnMusicLogin } from '@/services/onlineMusic/fnmusic/fnmusicTransport';
import { fnmusicProvider, normalizeFnMusicSong } from '@/services/onlineMusic/fnmusic/fnmusicProvider';
import { getSizedCoverUrl, getOriginalCoverUrl } from '@/utils/coverUrl';

// test/unit/fnmusic/fnmusicProvider.test.ts

const bridgeRequest = vi.fn();

beforeEach(() => {
    bridgeRequest.mockReset().mockResolvedValue({ ok: true, data: null });
    vi.stubGlobal('window', { electron: { fnmusicRequest: bridgeRequest } });
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('fnMusicCoverUrl', () => {
    it('builds a stable folia-fnmusic:// cover address from coverId only, without base or token', () => {
        const url = fnMusicCoverUrl('cover-123', 300);
        expect(url).toBe('folia-fnmusic://cover?coverId=cover-123&size=300');
        expect(url).not.toMatch(/base=/);
        expect(url).not.toMatch(/token=/);
        expect(url).not.toMatch(/127\.0\.0\.1/);
    });

    it('rewrites stale loopback proxy origins and folia-fnmusic URLs onto the active proxy origin', () => {
        vi.stubGlobal('window', {
            foliaFnMusicRequest: bridgeRequest,
            __foliaFnMusicOrigin: 'http://127.0.0.1:45555/toknew',
        });
        expect(fnMusicCoverUrl('cover-1', 300)).toBe('http://127.0.0.1:45555/toknew/cover?coverId=cover-1&size=300');
        expect(getSizedCoverUrl('http://127.0.0.1:12345/tokold/cover?coverId=cover-1&size=600', 256))
            .toBe('http://127.0.0.1:45555/toknew/cover?coverId=cover-1&size=256');
        expect(getOriginalCoverUrl('folia-fnmusic://cover?coverId=cover-1&size=300'))
            .toBe('http://127.0.0.1:45555/toknew/cover?coverId=cover-1&size=300');
    });

    it('returns an empty string when there is no coverId', () => {
        expect(fnMusicCoverUrl('')).toBe('');
        expect(fnMusicCoverUrl(undefined as unknown as string)).toBe('');
    });
});

describe('fnMusicLogin', () => {
    it('sends the login operation without a device id and returns only user metadata', async () => {
        bridgeRequest.mockResolvedValue({ ok: true, data: { user: { guid: 'u1', name: 'Tester' } } });
        const result = await fnMusicLogin({ base: 'http://192.168.1.10:5666', username: 'alice', password: 'secret' });
        expect(bridgeRequest).toHaveBeenCalledWith('login', expect.objectContaining({
            base: 'http://192.168.1.10:5666',
            username: 'alice',
            password: 'secret',
        }));
        expect(bridgeRequest.mock.calls[0][1]).not.toHaveProperty('deviceId');
        expect(result.user).toEqual({ guid: 'u1', name: 'Tester' });
        expect(bridgeRequest.mock.calls[0][1]).not.toHaveProperty('token');
    });
});

describe('fnmusicProvider account', () => {
    const status = (extra: Record<string, unknown>) => ({
        ok: true,
        data: { available: true, configured: true, authenticated: true, base: 'http://192.168.1.10:5666', username: 'admin', userId: null, nickname: null, ...extra },
    });

    it('reads the account as the NAS user guid and nickname saved at sign-in', async () => {
        bridgeRequest.mockResolvedValue(status({ userId: 'user-guid-1', nickname: 'Alice' }));
        await expect(fnmusicProvider.auth!.getLoginStatus!()).resolves.toEqual({ id: 'user-guid-1', nickname: 'Alice' });
        expect(bridgeRequest).toHaveBeenCalledWith('getStatus', {});
    });

    it('without a guid, the same sign-in name on two servers is two accounts', async () => {
        bridgeRequest.mockResolvedValueOnce(status({}));
        const first = await fnmusicProvider.auth!.getLoginStatus!();
        bridgeRequest.mockResolvedValueOnce(status({ base: 'https://nas.example.com:5667' }));
        const second = await fnmusicProvider.auth!.getLoginStatus!();
        expect(first).toEqual({ id: 'admin@192.168.1.10:5666', nickname: 'admin' });
        expect(second?.id).toBe('admin@nas.example.com:5667');
    });

    it('is signed out when the bridge holds no token', async () => {
        bridgeRequest.mockResolvedValue(status({ authenticated: false }));
        await expect(fnmusicProvider.auth!.getLoginStatus!()).resolves.toBeNull();
    });
});

describe('fnmusicProvider playback', () => {
    it('lists one quality level and asks the bridge for the original file without a quality', async () => {
        expect(fnmusicProvider.playback!.audioQualityLevels).toEqual(['standard']);
        bridgeRequest.mockResolvedValue({ ok: true, data: { url: 'folia-fnmusic://stream?guid=track-1' } });
        const source = await fnmusicProvider.playback!.getAudioSource(normalizeFnMusicSong({ guid: 'track-1' }), 'standard');
        expect(source?.url).toBe('folia-fnmusic://stream?guid=track-1');
        expect(bridgeRequest).toHaveBeenCalledWith('stream', { trackId: 'track-1' });
    });
});

describe('fnmusicProvider availability', () => {
    it('is available when desktop or android bridge exists', () => {
        expect(fnmusicProvider.getAvailability!()).toEqual({ configured: true });
        vi.stubGlobal('window', { foliaFnMusicRequest: bridgeRequest });
        expect(fnmusicProvider.getAvailability!()).toEqual({ configured: true });
    });

    it('is unavailable on web without a bridge', () => {
        vi.stubGlobal('window', {});
        expect(fnmusicProvider.getAvailability!()).toEqual({ configured: false, reason: 'runtime-unavailable' });
    });
});

describe('normalizeFnMusicSong', () => {
    it('normalizes the web adapter fields and keeps coverId in providerData', () => {
        const song = normalizeFnMusicSong({
            guid: 'track-1',
            title: 'Title',
            artists: [{ guid: 'a1', name: 'Artist' }],
            album: { guid: 'al1', name: 'Album' },
            coverId: 'cover-1',
            duration: 210,
        });
        expect(song.id).toBe('track-1');
        expect(song.name).toBe('Title');
        expect(song.artists[0].name).toBe('Artist');
        expect(song.album.name).toBe('Album');
        expect(song.album.coverUrl).toMatch(/^folia-fnmusic:\/\/cover\?coverId=cover-1&size=/);
        if (song.sourceRef.kind === 'online') {
            expect(song.sourceRef.providerData?.coverId).toBe('cover-1');
        } else {
            throw new Error('expected an online source');
        }
    });

    it('falls back gracefully when name fields are missing', () => {
        const song = normalizeFnMusicSong({ guid: 'track-2' });
        expect(song.name).toBe('');
        expect(song.album.coverUrl).toBe('');
    });
});
