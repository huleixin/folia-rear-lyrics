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
import { normalizeQqSong } from '../../../src/services/onlineMusic/qqNormalize';
import { playbackQualityOptions } from '../../../src/services/audioTools/playbackQualityOptions';
import { qualityRecording, recordQualityOutcome } from '../../../src/services/audioTools/qualityAvailability';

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
    it('reports downgrade when QQ claims Dolby but Media3 reads a FLAC track', () => {
        const song = makeOnlineSong('qq', 'dolby-flac');
        const url = 'https://stream.example.com/D00A.mp4';
        const songKey = 'online:qq:dolby-flac';
        const details = playbackQualityDetails(song, url, 'dolby', {
            native: { owner: 'native-main', nativeUrl: url, source: {
                songKey, url, format: { mime: 'audio/flac', sampleRate: 48000, bitsPerSample: 16, channels: 2 },
            } },
            cached: new Map(),
            resolutions: new Map([[url, { songKey, providerId: 'qq', reportedQuality: 'dolby', qualityVerified: true }]]),
        });
        expect(details.downgraded).toBe(true);
        expect(details.shortLabel).toBe('FLAC');
        expect(details.status).toContain('未检测到杜比编码');
    });

    it('keeps QQ explicit zero through catalog normalization and distinguishes missing Hi-Res evidence', () => {
        const raw = { mid: 'qq-test', id: 123, name: 'Test track', file: { size_flac: 1200, size_hires: 0 } };
        const selected = normalizeQqSong(normalizeQqSong(raw));
        expect(getPlatformQualityOptions(selected).find(option => option.id === 'hires')).toMatchObject({ availability: 'song-unsupported', selectable: false });
        const incomplete = normalizeQqSong({ ...raw, file: { size_flac: 1200 } });
        expect(getPlatformQualityOptions(incomplete).find(option => option.id === 'hires')).toMatchObject({ availability: 'unverified', selectable: true });
    });

    it('uses only the confirmed track and source and never inherits Hi-Res from the original catalog', () => {
        const original = makeOnlineSong('netease', 'original', { catalogAudioSpecs: ['hires'] });
        const qqTrack = normalizeQqSong({ mid: 'actual-qq', name: 'Test track', file: { size_flac: 1200, size_hires: 0 } });
        const confirmed = { songKey: 'online:netease:original', providerId: 'qq',
            originalProviderId: 'netease', actualMediaId: 'actual-qq', sessionId: 1, confirmation: 'playing' as const,
            scriptId: undefined, scriptName: undefined };
        const sq = { mime: 'audio/flac', bitsPerSample: 16, sampleRate: 44100 };
        const hiRes = { ...sq, bitsPerSample: 24, sampleRate: 96000 };
        const options = (format: typeof sq, candidate?: SongResult) => playbackQualityOptions(
            original, { ...confirmed, playbackCandidate: candidate }, format, null, null,
        );
        expect(options(sq).find(option => option.id === 'hires')).toMatchObject({ availability: 'unverified', selectable: true });
        expect(options(sq, qqTrack).find(option => option.id === 'hires')).toMatchObject({ availability: 'song-unsupported', selectable: false });
        expect(options(hiRes).find(option => option.id === 'hires')?.availability).toBe('available');
    });

    it('discovers authentic platform capabilities per provider', () => {
        const qqSong = makeOnlineSong('qq', '001', { catalogAudioSpecs: ['hires', 'dolby'] });
        const qqOpts = getPlatformQualityOptions(qqSong, { hasAccount: true });
        expect(qqOpts.map(o => o.id)).toEqual(['standard', 'high', 'qq_nac', 'lossless', 'hires', 'master', 'qq_premium', 'qq_atmos3', 'atmos_master', 'dolby']);
        expect(qqOpts.find(o => o.id === 'hires')?.selectable).toBe(true);
        expect(qqOpts.find(o => o.id === 'master')).toMatchObject({label:'臻品母带 4.0', availability:'unverified', selectable:true});
        expect(qqOpts.find(o => o.id === 'atmos_master')).toMatchObject({label:'臻品全景声 5.1', availability:'unverified', selectable:true});
        expect(qqOpts.find(o => o.id === 'qq_atmos3')).toMatchObject({ integrationBlock: 'unknown-request', selectable:false });
        expect(qqOpts.find(o => o.id === 'qq_premium')).toMatchObject({availability:'unverified', selectable:true});
        expect(qqOpts.find(o => o.id === 'qq_nac')).toMatchObject({availability:'api-unsupported', selectable:false});
        const picker = playbackQualityOptions(makeOnlineSong('qq', 'first-open'), undefined, null, null, null);
        expect(picker.map(o => o.id)).toEqual(['standard', 'high', 'lossless', 'hires', 'master', 'qq_premium', 'atmos_master', 'dolby']);
        expect(picker.find(o => o.id === 'master')).toMatchObject({ selectable: true, availabilityText: '' });

        const neteaseSong = makeOnlineSong('netease', '100', { catalogAudioSpecs: ['master', 'jyeffect', 'sky'] });
        const neOpts = getPlatformQualityOptions(neteaseSong, { hasAccount: true });
        expect(neOpts.map(o => o.id)).toEqual(['standard', 'high', 'lossless', 'hires', 'jyeffect', 'master', 'sky', 'vivid', 'dolby']);
        expect(neOpts.find(o => o.id === 'master')?.label).toBe('超清母带');

        const kugouSong = makeOnlineSong('kugou', 'abc');
        const kgOpts = getPlatformQualityOptions(kugouSong, { hasAccount: true });
        expect(kgOpts.find(o => o.id === 'master')?.availability).toBe('api-unsupported');
        expect(kgOpts.find(o => o.id === 'master')?.selectable).toBe(false);
        expect(kgOpts.find(o => o.id === 'sky')?.label).toBe('蝰蛇全景声');
        expect(playbackQualityOptions(kugouSong, undefined, null, null, null).some(o => o.id === 'master')).toBe(false);

        const qishuiSong = makeOnlineSong('qishui', 'qs1');
        expect(getPlatformQualityOptions(qishuiSong).map(o => o.id)).toEqual(['standard', 'high', 'lossless', 'hires', 'atmos']);

        const bodianSong = makeOnlineSong('bodian', 'bd1');
        const bdOpts = getPlatformQualityOptions(bodianSong);
        expect(bdOpts.find(o => o.id === 'lossless')?.selectable).toBe(true);
        expect(bdOpts.find(o => o.id === 'hires')).toBeUndefined();
    });

    it('keeps an explicit refusal on the exact account and track without leaking it to another source', () => {
        const qq = makeOnlineSong('qq', '001');
        recordQualityOutcome(qualityRecording(qq)!, 'master', 'entitlement');
        const live = playbackQualityOptions(qq, undefined, null, null, null);
        expect(live.find(option => option.id === 'master')).toMatchObject({ availability:'entitlement-required', selectable:true });
        const other = playbackQualityOptions(makeOnlineSong('qq', 'other'), undefined, null, null, null);
        expect(other.find(option => option.id === 'master')?.availability).toBe('unverified');
    });

    it('maps global preferences across providers without mutating user preference', () => {
        expect(resolvePlatformTargetQuality('bodian', 'hires')).toBe('lossless');
        expect(resolvePlatformTargetQuality('qishui', 'master')).toBe('hires');
        expect(resolvePlatformTargetQuality('qq', 'jyeffect')).toBe('hires');
        expect(resolvePlatformTargetQuality('qq', 'sky')).toBe('atmos_master');
        expect(resolvePlatformTargetQuality('netease', 'atmos_master')).toBe('vivid');
        expect(resolvePlatformTargetQuality('kugou', 'dolby')).toBe('sky');
    });

    it('keeps a successful manual Qishui spatial tier in the playback details', () => {
        const song = makeOnlineSong('qishui', 'qs1');
        const url = 'https://stream.example.com/spatial.m4a';
        const songKey = 'online:qishui:qs1';
        const resolution = { songKey, providerId: 'qishui', reportedQuality: 'atmos' as const };
        const state = {
            native: { owner: 'native-main', nativeUrl: url, source: {
                songKey, url, format: { mime: 'audio/mp4a-latm', sampleRate: 48000, channels: 6 },
            } },
            cached: new Map(),
            resolutions: new Map([[url, { ...resolution, manualQuality: 'atmos' as const }]]),
        };
        const manual = playbackQualityDetails(song, url, 'atmos', state);
        expect(manual).toMatchObject({ preferredTier: 'atmos', downgraded: false });
        const automatic = playbackQualityDetails(song, url, 'atmos', {
            ...state, resolutions: new Map([[url, resolution]]),
        });
        expect(automatic.preferredTier).toBe('hires');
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
        expect(losslessDetails.status).toContain('已按实际音轨显示');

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
        expect(playbackQualityDetails(song, url, 'dolby', makeState(jocEac3), compatReport).shortLabel).toBe('杜比全景声音轨');
        // JOC on Atmos-spatial device reports full Dolby Atmos
        expect(playbackQualityDetails(song, url, 'dolby', makeState(jocEac3), atmosReport).status).toContain('当前输出支持 Atmos');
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
        expect(with24Bit.map(o => o.id)).toEqual(['standard', 'high', 'lossless', 'flac24bit']);

        const extended8Tier = getPlatformQualityOptions(song, {
            lxCapabilities: {
                tx: { name: '扩展源', qualitys: ['128k', '320k', 'flac', 'flac24bit', 'hires', 'atmos', 'atmos_plus', 'master'] },
                kw: { name: '酷我', qualitys: ['128k'] },
            },
            lxAutoSwitch: true,
        });
        expect(extended8Tier.map(o => o.id)).toEqual([
            'standard', 'high', 'lossless', 'flac24bit', 'hires', 'master', 'atmos', 'atmos_plus',
        ]);
        expect(extended8Tier.find(o => o.id === 'master')?.availability).toBe('unverified');
        expect(extended8Tier.find(o => o.id === 'atmos_plus')?.availability).toBe('unverified');

        // Platform isolation: TX song with only standard TX capabilities must not leak KW's extended master/atmos
        const isolatedTx = getPlatformQualityOptions(song, {
            lxCapabilities: {
                tx: { name: 'QQ', qualitys: ['128k', '320k'] },
                kw: { name: '酷我', qualitys: ['128k', 'master', 'atmos_plus'] },
            },
            lxAutoSwitch: true,
        });
        expect(isolatedTx.map(o => o.id)).toEqual(['standard', 'high']);

        // A missing Dolby decoder is not evidence against a script's other spatial formats.
        const blockedSpatial = getPlatformQualityOptions(song, {
            lxCapabilities: {
                tx: { name: '扩展源', qualitys: ['128k', 'flac', 'atmos', 'atmos_plus', 'dolby'] },
            },
            dolbyReport: {
                renderMode: 'unsupported',
                canPlayDolby: false,
                atmosRendering: false,
                summary: 'unsupported',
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
                    ac3: { supported: false, hardware: false, software: false, decoders: [] },
                    eac3: { supported: false, hardware: false, software: false, decoders: [] },
                    eac3Joc: { supported: false, hardware: false, software: false, decoders: [] },
                    ac4: { supported: false, hardware: false, software: false, decoders: [] },
                },
            },
        });
        expect(blockedSpatial.find(o => o.id === 'dolby')?.availability).toBe('device-unsupported');
        expect(blockedSpatial.find(o => o.id === 'atmos_plus')?.selectable).toBe(true);

        // When LX returns a 16bit/44.1kHz FLAC for flac24bit/hires/master preference, it must NEVER claim Hi-Res or Master
        const url = 'https://lx.example.com/track.flac';
        const lxProvenance = { scriptId: 'ext-1', scriptName: '扩展源', scriptVersion: '1.0', providerId: 'lx-tx', mediaId: '005' };
        const format16 = { mime: 'audio/flac', sampleRate: 44100, bitsPerSample: 16, channels: 2 };
        const details16 = playbackQualityDetails(makeOnlineSong('lx-tx', '005'), url, 'master', {
            native: { owner: 'native-main', nativeUrl: url, source: { songKey: 'online:lx-tx:005', url, format: format16 } },
            cached: new Map(),
            resolutions: new Map([[url, { songKey: 'online:lx-tx:005', providerId: 'lx-tx', reportedQuality: 'master', qualityVerified: false, provenance: lxProvenance }]]),
        });
        expect(details16.shortLabel).toBe('FLAC');
        expect(details16.downgraded).toBe(true);

        // External LX master delivering 24bit/96kHz FLAC displays measured Hi-Res, never fake certified Master
        const format24_96 = { mime: 'audio/flac', sampleRate: 96000, bitsPerSample: 24, channels: 2 };
        const details24_96 = playbackQualityDetails(makeOnlineSong('lx-tx', '005'), url, 'master', {
            native: { owner: 'native-main', nativeUrl: url, source: { songKey: 'online:lx-tx:005', url, format: format24_96 } },
            cached: new Map(),
            resolutions: new Map([[url, { songKey: 'online:lx-tx:005', providerId: 'lx-tx', reportedQuality: 'master', qualityVerified: false, provenance: lxProvenance }]]),
        });
        expect(details24_96.shortLabel).toBe('Hi-Res');
        expect(details24_96.status).toContain('未认证');

        // Unconfirmed stream before native probe stays honest
        const detailsPending = playbackQualityDetails(makeOnlineSong('lx-tx', '005'), url, 'atmos_plus', {
            native: null,
            cached: new Map(),
            resolutions: new Map([[url, { songKey: 'online:lx-tx:005', providerId: 'lx-tx', reportedQuality: 'atmos_plus', qualityVerified: false, provenance: lxProvenance }]]),
        });
        expect(detailsPending.shortLabel).toBe('');
        expect(detailsPending.status).toBe('实际音质未确认');
    });
});
