import { afterEach, describe, expect, it, vi } from 'vitest';
import { omni } from '../../../src/services/onlineMusic/omni';
import { getPlatformQualityOptions } from '../../../src/services/onlineMusic/qualityCapabilities';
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

    it('declares honest MusicKit adaptive quality and marks DSP tiers unsupported', () => {
        const song = makeAppleMusicSong();
        const options = getPlatformQualityOptions(song);
        const standard = options.find(opt => opt.id === 'standard');
        const lossless = options.find(opt => opt.id === 'lossless');
        expect(standard?.selectable).toBe(true);
        expect(lossless?.selectable).toBe(false);
        expect(lossless?.availability).toBe('api-unsupported');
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
