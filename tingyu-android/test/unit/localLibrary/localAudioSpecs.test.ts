import { describe, expect, it } from 'vitest';
import { buildUnifiedLocalSong, deriveLocalAudioSpecs } from '../../../src/services/playbackAdapters';
import { catalogBadgePageFields } from '../../../src/utils/catalogAudioLabels';
import type { LocalSong } from '../../../src/types';

const song = (patch: Partial<LocalSong> = {}): LocalSong => ({
    id: 's1', fileName: 'a.flac', filePath: 'Music/a.flac', duration: 200000,
    fileSize: 8000000, mimeType: 'audio/flac', addedAt: 1, title: 'a', titleOrigin: 'import',
    importedMetadata: { title: 'a', titleSource: 'filename', artistNames: ['x'], albumName: 'y' },
    hasManualLyricSelection: false, noAutoMatch: false, ...patch,
});

describe('local source format evidence', () => {
    it('labels a verified file consistently in its playback object and native song row', () => {
        const localSong = song({ codec: 'FLAC', sampleRate: 44100, bitDepth: 16, channels: 2 });
        const track = buildUnifiedLocalSong({ localSong, matchedSong: null, coverUrl: null, preferOnlineMetadata: false });
        expect(track.fileAudioFormat).toMatchObject({ mime: 'audio/flac', sampleRate: 44100, channels: 2, bitsPerSample: 16 });
        expect(catalogBadgePageFields(track, key => key, true)).toMatchObject({
            audioSpecs: ['lossless'], audioFormatLabel: 'FLAC · 16bit/44.1kHz',
        });
        expect(deriveLocalAudioSpecs(song({ codec: 'PCM', container: 'WAVE', sampleRate: 96000, bitDepth: 24 }))).toEqual(['hires']);
    });

    it('requires both high-resolution dimensions and a verified lossless codec', () => {
        expect(deriveLocalAudioSpecs(song({ codec: 'ALAC', sampleRate: 96000, bitDepth: 24 }))).toEqual(['hires']);
        for (const patch of [
            { sampleRate: 44100, bitDepth: 24 }, { sampleRate: 48000, bitDepth: 24 }, { sampleRate: 96000, bitDepth: 16 },
            { sampleRate: 96000 }, { bitDepth: 24 }, { sampleRate: Infinity, bitDepth: 24 }, { sampleRate: 96000, bitDepth: NaN },
        ]) expect(deriveLocalAudioSpecs(song({ codec: 'FLAC', ...patch }))).toEqual(['lossless']);
        expect(deriveLocalAudioSpecs(song({ codec: 'AAC', sampleRate: 96000, bitDepth: 24 }))).toBeUndefined();
    });

    it('never substitutes a filename, import MIME, size estimate or catalog availability for file evidence', () => {
        expect(deriveLocalAudioSpecs(song({ lossless: true, sampleRate: 96000, bitDepth: 24 }))).toBeUndefined();
        expect(deriveLocalAudioSpecs(song({ codec: 'ADPCM', mimeType: 'audio/wav', bitDepth: 24 }))).toBeUndefined();
        expect(deriveLocalAudioSpecs(song({ codec: 'MP3', bitrate: 320000 }))).toEqual(['high']);
        expect(deriveLocalAudioSpecs(song({ codec: 'MP3', bitrate: 319999 }))).toBeUndefined();
        expect(deriveLocalAudioSpecs(song({ codec: 'MP3' }))).toBeUndefined();
        const advertised = { catalogAudioSpecs: ['lossless'] as ['lossless'], fileAudioFormat: { mime: 'audio/unknown' } };
        expect(catalogBadgePageFields(advertised, key => key).audioFormatLabel).toBeUndefined();
    });
});
