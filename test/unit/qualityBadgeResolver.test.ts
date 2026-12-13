import { describe, expect, it } from 'vitest';
import { resolveCatalogQualityLevel, resolvePlayingQualityLevel } from '../../src/components/app/overlays/minimal-stage/qualityBadgeSpecs';
import { describePlayingAudioFormat, fileAudioFormat } from '../../src/utils/actualAudioFormat';
import { claimNativeFormat, playbackQualityDetails, receiveNativeFormat, registerCachedAudioFormat, registerPlaybackResolution, releaseNativeFormat, selectPlayingAudioFormat } from '../../src/services/playingAudioFormat';
import type { SongResult } from '../../src/types';

// test/unit/qualityBadgeResolver.test.ts
const track = (id: string): SongResult => ({ id, name: id, artists: [], album: { id: 0, name: '' }, durationMs: 1 });

describe('identified playback formats', () => {
    it.each([
        [{mime:'audio/mpeg',bitrate:320000}, 'hq', 'MP3 320kbps'],
        [{mime:'audio/mp4a-latm',bitrate:128000}, 'standard', 'AAC 128kbps'],
        [{mime:'audio/flac',bitsPerSample:16,sampleRate:44100}, 'flac', 'FLAC · 16bit/44.1kHz'],
        [{mime:'audio/flac',bitsPerSample:24,sampleRate:96000}, 'hires', 'Hi-Res · 24bit/96kHz'],
        [{mime:'audio/flac',sampleRate:96000}, 'flac', 'FLAC · 96kHz'],
        [{mime:'audio/dsd',sampleRate:2822400}, 'flac', 'DSD · 2822.4kHz'],
        [{mime:'audio/eac3'}, 'spatial', 'E-AC-3 (兼容)'],
        [{mime:'audio/raw'}, 'standard', 'PCM'],
    ] as const)('renders source evidence %j', (format,level,labelOverride) => {
        expect(resolvePlayingQualityLevel(format)).toEqual({level,labelOverride});
    });

    it('shows unknown when a format is missing and only uses PCM/WAV with header data', () => {
        expect(describePlayingAudioFormat()).toBe('未知');
        expect(resolvePlayingQualityLevel({mime:'audio/mp4'})).toBeNull();
        expect(fileAudioFormat({container:'WAVE',bitDepth:24,sampleRate:96000})).toBeNull();
        expect(fileAudioFormat({codec:'ADPCM',container:'WAVE'})).toBeNull();
        const wav=fileAudioFormat({codec:'PCM',container:'WAVE',bitDepth:16,sampleRate:44100,channels:2});
        expect(describePlayingAudioFormat(wav)).toBe('WAV · 16bit/44.1kHz · 2 声道');
    });

    it('separates a reported tier, an ordinary FLAC stream and a verifiable provider master', () => {
        const song = track('tier-proof');
        const url = 'https://audio.example/verified';
        const key = 'online:netease:tier-proof';
        const spec = {sourceId:'tier-owner',songKey:key,confirmed:true,mime:'audio/flac',sampleRate:44100,bitsPerSample:16,channels:2};
        claimNativeFormat('tier-owner');
        try {
            registerPlaybackResolution(song,url,{url,quality:'hires',reportedQuality:'hires',fetchedAt:1});
            receiveNativeFormat('tier-owner',key,url,url,spec);
            expect(playbackQualityDetails(song,url,'hires')).toMatchObject({
                shortLabel:'FLAC', actual:'FLAC · 16bit/44.1kHz · 2 声道', reportedLabel:'Hi-Res',
                status:'未达到首选 · 平台返回了其他音轨',
            });
            registerPlaybackResolution(song,url,{url,quality:'hires',reportedQuality:'master',fetchedAt:1});
            expect(playbackQualityDetails(song,url,'hires').shortLabel).toBe('FLAC');
            receiveNativeFormat('tier-owner',key,url,url,{...spec,sampleRate:96000,bitsPerSample:24});
            expect(playbackQualityDetails(song,url,'hires').shortLabel).toBe('超清母带');
            receiveNativeFormat('tier-owner',key,url,'https://audio.example/replaced',spec);
            expect(playbackQualityDetails(song,url,'hires').shortLabel).toBe('FLAC');
            registerPlaybackResolution(song,url,null,true);
            expect(playbackQualityDetails(song,url,'hires').status).toBe('未达到首选 · 使用已缓存音频');
        }finally{
            releaseNativeFormat('tier-owner');
        }
    });

    it('binds cached and selected formats to this URL, this song and the active output owner', () => {
        const first=track('one'), second=track('two');
        const key='online:netease:one';
        const url='https://localhost/offline/link';
        const flac={mime:'audio/flac',sampleRate:44100,bitsPerSample:16};
        registerCachedAudioFormat(first,url,flac);
        expect(resolvePlayingQualityLevel(selectPlayingAudioFormat(first,url))?.level).toBe('flac');
        expect(selectPlayingAudioFormat(second,url)).toBeNull();
        expect(selectPlayingAudioFormat(first,'https://other/stream.flac')).toBeNull();
        claimNativeFormat('old');
        claimNativeFormat('current');
        const lossy={sourceId:'current',songKey:key,confirmed:true,mime:'audio/mpeg',bitrate:128000};
        receiveNativeFormat('old',key,url,'old',{...flac,sourceId:'old',songKey:key,confirmed:true});
        receiveNativeFormat('current',key,url,'live',lossy);
        expect(describePlayingAudioFormat(selectPlayingAudioFormat(first,url))).toBe('MP3 128kbps');
        releaseNativeFormat('old');
        expect(describePlayingAudioFormat(selectPlayingAudioFormat(first,url))).toBe('MP3 128kbps');
        releaseNativeFormat('current');
        registerCachedAudioFormat(first,url,null);
        expect(selectPlayingAudioFormat(first,url)).toBeNull();
    });
});

describe('resolveCatalogQualityLevel（列表：目录已确认提供的版本）', () => {
    it('high 映射 HQ，而不是标准音质', () => {
        expect(resolveCatalogQualityLevel(['high'])).toBe('hq');
    });

    it('hires 映射 Hi-Res，lossless 映射无损类', () => {
        expect(resolveCatalogQualityLevel(['hires'])).toBe('hires');
        expect(resolveCatalogQualityLevel(['lossless'])).toBe('flac');
    });

    it('dolby 映射空间音频；dts 不属于六枚中的任何一枚', () => {
        expect(resolveCatalogQualityLevel(['dolby'])).toBe('spatial');
        expect(resolveCatalogQualityLevel(['dts'])).toBeNull();
    });

    it('master 只有目录真的提供时才显示（数据类型已有入口，解析器无字段则永不触发）', () => {
        expect(resolveCatalogQualityLevel(['master' as never])).toBe('master');
        // 现有平台解析器（qq/netease/kugou）都不产出 master，所以运行时自然不显示。
    });
});
