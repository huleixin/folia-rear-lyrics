import { afterEach, describe, expect, it, vi } from 'vitest';
import { omni } from '../../../src/services/onlineMusic/omni';
import { playbackQualityOptions } from '../../../src/services/audioTools/playbackQualityOptions';
import { openNativeToolPage } from '../../../src/services/nativeMinimalTools';
import { usePlaybackStore } from '../../../src/stores/usePlaybackStore';
import type { UnifiedSong } from '../../../src/types';

// @vitest-environment jsdom

const makeAppleMusicSong = (catalogId = '123456'): UnifiedSong => ({
    id: catalogId,
    name: 'Test Track',
    artists: [{ id: '1', name: 'Test Artist' }],
    album: { id: '2', name: 'Test Album', coverUrl: '' },
    durationMs: 210_000,
    sourceRef: {
        kind: 'online',
        providerId: 'appleMusic',
        mediaId: catalogId,
        providerData: { resourceType: 'songs', catalogId },
    },
});

describe('TingYu Apple Music integration guards', () => {
    afterEach(() => {
        usePlaybackStore.getState().setPlaybackRoute('web');
        vi.unstubAllGlobals();
    });

    it('routes Apple Music playback externally without exposing URL playback', () => {
        const song = makeAppleMusicSong();
        expect(omni.canPlayExternally(song)).toBe(true);
        expect(omni.canPlaySong(song)).toBe(true);
        expect(omni.getProviderCapabilities('appleMusic').playback).toBe(false);
        expect(omni.getProviderCapabilities('appleMusic').externalPlayback).toBe(true);
    });

    it('offers fixed MusicKit stream information and takes selectable quality from the confirmed relay', () => {
        const song = makeAppleMusicSong();
        expect(playbackQualityOptions(song, undefined, null, null, null)).toEqual([]);
        const relay = { songKey: 'online:appleMusic:123456', providerId: 'qq', actualMediaId: 'QQ-MID' };
        expect(playbackQualityOptions(song, relay, null, null, null).find(option => option.id === 'master'))
            .toMatchObject({ label: '臻品母带 4.0', selectable: true });
    });

    it('blocks opening native Compose EQ effects while external Apple Music route owns playback', async () => {
        usePlaybackStore.getState().setPlaybackRoute('external');
        await expect(openNativeToolPage('effects')).resolves.toBe(false);
    });

    it('opens native window login for Apple Music through the unified login session flow', async () => {
        const request = vi.fn(async () => ({ ok: true, data: null }));
        vi.stubGlobal('window', {
            electron: { platform: 'darwin', appleMusicRequest: request },
        });
        expect(omni.usesLoginWindow('appleMusic')).toBe(true);
        const started = await omni.createQrLogin('appleMusic');
        expect(started.key).toMatch(/^apple-/);
        expect(started.imageUrl).toBe('');
        expect(request).toHaveBeenCalledWith('showWindow', {});
    });
});
