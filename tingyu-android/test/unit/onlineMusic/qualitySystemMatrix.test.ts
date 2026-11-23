import { describe, expect, it } from 'vitest';
import type { SongResult } from '../../../src/types';
import {
    getPlatformQualityOptions,
    getQualityLabelForProvider,
    isQualityDowngraded,
    resolvePlatformTargetQuality,
} from '../../../src/services/onlineMusic/qualityCapabilities';
import { getSongResourceCacheKey } from '../../../src/services/onlineMusic/resourceKeys';
import { playbackQualityDetails } from '../../../src/services/playingAudioFormat';
import { resolveStoredAudioQuality } from '../../../src/stores/useAudioSettingsStore';

const makeOnlineSong = (
    providerId: string,
    mediaId: string,
    extra: Partial<SongResult> = {},
): SongResult => ({
    id: mediaId,
    name: 'Test Track',
    artists: [{ id: 'a1', name: 'Test Artist' }],
    album: { id: 'al1', name: 'Test Album' },
    durationMs: 210_000,
    sourceRef: {
        kind: 'online',
        providerId,
        mediaId,
    },
    ...extra,
});

describe('Cross-provider audio quality capability matrix', () => {
    it('discovers authentic platform capabilities per provider', () => {
        const qqSong = makeOnlineSong('qq', '001', { catalogAudioSpecs: ['hires', 'dolby'] });
        const qqOpts = getPlatformQualityOptions(qqSong, { hasAccount: true });
        expect(qqOpts.map(o => o.id)).toEqual(['standard', 'high', 'lossless', 'hires', 'master', 'atmos_master', 'dolby']);
        expect(qqOpts.find(o => o.id === 'hires')?.selectable).toBe(true);
        expect(qqOpts.find(o => o.id === 'master')?.label).toBe('臻品母带');

        const neteaseSong = makeOnlineSong('netease', '100', { catalogAudioSpecs: ['master', 'jyeffect', 'sky'] });
        const neOpts = getPlatformQualityOptions(neteaseSong, { hasAccount: true });
        expect(neOpts.map(o => o.id)).toEqual(['standard', 'high', 'lossless', 'hires', 'jyeffect', 'master', 'sky', 'vivid', 'dolby']);
        expect(neOpts.find(o => o.id === 'master')?.label).toBe('超清母带');

        const kugouSong = makeOnlineSong('kugou', 'abc');
        const kgOpts = getPlatformQualityOptions(kugouSong, { hasAccount: true });
        expect(kgOpts.find(o => o.id === 'master')?.availability).toBe('api-unsupported');
        expect(kgOpts.find(o => o.id === 'master')?.selectable).toBe(false);
        expect(kgOpts.find(o => o.id === 'sky')?.label).toBe('蝰蛇全景声');

        const qishuiSong = makeOnlineSong('qishui', 'qs1');
        expect(getPlatformQualityOptions(qishuiSong).map(o => o.id)).toEqual(['standard', 'high', 'lossless', 'hires']);

        const bodianSong = makeOnlineSong('bodian', 'bd1');
        const bdOpts = getPlatformQualityOptions(bodianSong);
        expect(bdOpts.find(o => o.id === 'lossless')?.selectable).toBe(true);
        expect(bdOpts.find(o => o.id === 'hires')?.availability).toBe('api-unsupported');
        expect(bdOpts.find(o => o.id === 'hires')?.selectable).toBe(false);
    });

    it('maps global preferences across providers without mutating user preference', () => {
        expect(resolvePlatformTargetQuality('bodian', 'hires')).toBe('lossless');
        expect(resolvePlatformTargetQuality('qishui', 'master')).toBe('hires');
        expect(resolvePlatformTargetQuality('qq', 'jyeffect')).toBe('hires');
        expect(resolvePlatformTargetQuality('qq', 'sky')).toBe('atmos_master');
        expect(resolvePlatformTargetQuality('netease', 'atmos_master')).toBe('vivid');
        expect(resolvePlatformTargetQuality('kugou', 'dolby')).toBe('sky');
    });

    it('persists and restores extended quality preferences', () => {
        expect(resolveStoredAudioQuality('master')).toBe('master');
        expect(resolveStoredAudioQuality('jyeffect')).toBe('jyeffect');
        expect(resolveStoredAudioQuality('sky')).toBe('sky');
        expect(resolveStoredAudioQuality('dolby')).toBe('dolby');
        expect(resolveStoredAudioQuality('invalid-value')).toBe('high');
    });

    it('isolates audio resource cache keys by quality even without LX script', () => {
        const song = makeOnlineSong('qq', '002');
        const losslessKey = getSongResourceCacheKey('audio', song, 'lossless');
        const hiresKey = getSongResourceCacheKey('audio', song, 'hires');
        const masterKey = getSongResourceCacheKey('audio', song, 'master');
        expect(losslessKey).not.toBe(hiresKey);
        expect(hiresKey).not.toBe(masterKey);
    });

    it('detects downgrades accurately across linear and spatial dimensions', () => {
        expect(isQualityDowngraded('hires', 'lossless')).toBe(true);
        expect(isQualityDowngraded('lossless', 'lossless')).toBe(false);
        expect(isQualityDowngraded('master', 'hires')).toBe(true);
        expect(isQualityDowngraded('dolby', 'lossless')).toBe(true);
        expect(isQualityDowngraded('dolby', 'dolby')).toBe(false);
    });

    it('reports matching lossless vs downgraded Hi-Res accurately in playbackQualityDetails', () => {
        const song = makeOnlineSong('qq', '003');
        const url = 'https://stream.example.com/F000003.flac';
        const state = {
            native: {
                owner: 'native-main',
                nativeUrl: url,
                source: {
                    songKey: 'online:qq:003',
                    url,
                    format: { mime: 'audio/flac', sampleRate: 44100, bitsPerSample: 16, channels: 2 },
                },
            },
            cached: new Map(),
            resolutions: new Map([
                [url, {
                    songKey: 'online:qq:003',
                    providerId: 'qq',
                    cached: false,
                    reportedQuality: 'lossless' as const,
                    qualityFallbackReason: 'entitlement' as const,
                }],
            ]),
        };

        const losslessDetails = playbackQualityDetails(song, url, 'lossless', state);
        expect(losslessDetails.downgraded).toBe(false);
        expect(losslessDetails.status).toContain('已达到');

        const hiresDetails = playbackQualityDetails(song, url, 'hires', state);
        expect(hiresDetails.downgraded).toBe(true);
        expect(hiresDetails.status).toContain('未达到首选');
        expect(hiresDetails.status).toContain('权限');
        expect(getQualityLabelForProvider('lossless', 'qq')).toBe('SQ 无损');
    });
});
