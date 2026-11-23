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
import type { DolbyCapabilityReport } from '../../../src/services/nativeDolbyCapabilities';
import { isDolbyFormat, isDolbyJocFormat } from '../../../src/utils/actualAudioFormat';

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

    it('distinguishes plain E-AC-3 compatible playback from true Atmos rendering', () => {
        const plainEac3 = { mime: 'audio/eac3', codecs: 'ec-3', sampleRate: 48000, channels: 6 };
        const jocEac3 = { mime: 'audio/eac3', codecs: 'ec+3', sampleRate: 48000, channels: 6 };
        expect(isDolbyFormat(plainEac3)).toBe(true);
        expect(isDolbyJocFormat(plainEac3)).toBe(false);
        expect(isDolbyJocFormat(jocEac3)).toBe(true);

        const compatReport: DolbyCapabilityReport = {
            renderMode: 'compatible-stereo',
            canPlayDolby: true,
            atmosRendering: false,
            summary: 'compatible',
            outputRoute: '内置扬声器',
            deviceAdvertisesEac3: false,
            deviceAdvertisesEac3Joc: false,
            deviceAdvertisesAc4: false,
            directEac3Supported: false,
            directJocSupported: false,
            directAc4Supported: false,
            spatializerAvailable: false,
            spatializerEnabled: false,
            spatializerCanSpatializeMultichannel: false,
            codecs: {
                ac3: { supported: true, hardware: false, software: true, decoders: [] },
                eac3: { supported: true, hardware: true, software: false, decoders: [] },
                eac3Joc: { supported: true, hardware: true, software: false, decoders: [] },
                ac4: { supported: false, hardware: false, software: false, decoders: [] },
            },
        };
        const atmosReport: DolbyCapabilityReport = {
            ...compatReport,
            renderMode: 'atmos-spatial',
            atmosRendering: true,
            outputRoute: '蓝牙音频设备',
            spatializerAvailable: true,
            spatializerEnabled: true,
            spatializerCanSpatializeMultichannel: true,
        };
        const unsupportedReport: DolbyCapabilityReport = {
            ...compatReport,
            renderMode: 'unsupported',
            canPlayDolby: false,
            atmosRendering: false,
        };

        const song = makeOnlineSong('qq', '004', { catalogAudioSpecs: ['dolby'] });
        expect(getPlatformQualityOptions(song, { dolbyReport: unsupportedReport }).find(o => o.id === 'dolby')?.availability).toBe('device-unsupported');
        expect(getPlatformQualityOptions(song, { dolbyReport: compatReport }).find(o => o.id === 'dolby')?.subtitle).toContain('非 Atmos 渲染');
        expect(getPlatformQualityOptions(song, { dolbyReport: atmosReport }).find(o => o.id === 'dolby')?.subtitle).toContain('Atmos 渲染');

        const url = 'https://stream.example.com/D00A004.mp4';
        const makeState = (format: typeof plainEac3) => ({
            native: {
                owner: 'native-main',
                nativeUrl: url,
                source: { songKey: 'online:qq:004', url, format },
            },
            cached: new Map(),
            resolutions: new Map([[url, { songKey: 'online:qq:004', providerId: 'qq', reportedQuality: 'dolby' as const }]]),
        });

        // Plain E-AC-3 must never claim full Atmos rendering even on an Atmos-capable device
        expect(playbackQualityDetails(song, url, 'dolby', makeState(plainEac3), atmosReport).shortLabel).toBe('杜比兼容');
        // JOC on compatible-stereo device must report compatible playback, not Atmos rendering
        expect(playbackQualityDetails(song, url, 'dolby', makeState(jocEac3), compatReport).shortLabel).toBe('杜比兼容');
        // JOC on Atmos-spatial device reports full Dolby Atmos
        expect(playbackQualityDetails(song, url, 'dolby', makeState(jocEac3), atmosReport).shortLabel).toBe('杜比全景声');
    });

    it('exposes only script-declared LX qualities and never marks unverified 16bit FLAC as Hi-Res', async () => {
        const { lxQualityAttempts } = await import('@/services/lxSource/contract');
        expect(lxQualityAttempts('master', ['128k', '320k', 'flac', 'flac24bit'])).toEqual([
            'flac24bit', 'flac', '320k', '128k',
        ]);

        const song = makeOnlineSong('qq', '005');
        const single = getPlatformQualityOptions(song, {
            lxCapabilities: { tx: { name: '测试源', qualitys: ['128k'] } },
        });
        expect(single.map(o => o.id)).toEqual(['standard']);

        const mp3Only = getPlatformQualityOptions(song, {
            lxCapabilities: { tx: { name: '测试源', qualitys: ['128k', '320k'] } },
        });
        expect(mp3Only.map(o => o.id)).toEqual(['standard', 'high']);

        const withFlac = getPlatformQualityOptions(song, {
            lxCapabilities: { tx: { name: '测试源', qualitys: ['128k', '320k', 'flac'] } },
        });
        expect(withFlac.map(o => o.id)).toEqual(['standard', 'high', 'lossless']);

        const with24Bit = getPlatformQualityOptions(song, {
            lxCapabilities: { tx: { name: '测试源', qualitys: ['128k', '320k', 'flac', 'flac24bit'] } },
        });
        expect(with24Bit.map(o => o.id)).toEqual(['standard', 'high', 'lossless', 'hires']);

        // When LX returns a 16bit/44.1kHz FLAC for flac24bit preference, it must NOT be labeled Hi-Res
        const url = 'https://lx.example.com/track.flac';
        const format16 = { mime: 'audio/flac', sampleRate: 44100, bitsPerSample: 16, channels: 2 };
        const details = playbackQualityDetails(song, url, 'hires', {
            native: { owner: 'native-main', nativeUrl: url, source: { songKey: 'online:qq:005', url, format: format16 } },
            cached: new Map(),
            resolutions: new Map([[url, { songKey: 'online:qq:005', providerId: 'qq' }]]),
        });
        expect(details.shortLabel).not.toBe('Hi-Res');
        expect(details.downgraded).toBe(true);
    });
});
