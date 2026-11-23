import type { AudioTrackFormat } from '../types/nativeAudio';

// src/utils/actualAudioFormat.ts
export type QualityLevel = 'standard' | 'hq' | 'flac' | 'hires' | 'master' | 'spatial';

export function cleanFormat(value: AudioTrackFormat): AudioTrackFormat | null {
    if (typeof value.mime !== 'string' || !/^audio\/[a-z0-9.+-]+$/i.test(value.mime)) return null;
    const positiveInteger = (field?: number) => Number.isFinite(field) && field! > 0 ? Math.round(field!) : undefined;
    return { mime: value.mime.toLowerCase(), codecs: typeof value.codecs === 'string' ? value.codecs.slice(0, 80) : undefined,
        container: typeof value.container === 'string' ? value.container.slice(0, 45) : undefined,
        sampleRate: positiveInteger(value.sampleRate), channels: positiveInteger(value.channels),
        bitrate: positiveInteger(value.bitrate), bitsPerSample: positiveInteger(value.bitsPerSample) };
}

/** Convert file-header parser output. MIME and names inferred at import cannot substitute for a codec. */
export function fileAudioFormat(file: { codec?: string; container?: string; sampleRate?: number; channels?: number; bitrate?: number; bitDepth?: number }): AudioTrackFormat | null {
    const codec = file.codec?.trim() ?? '';
    const container = file.container?.trim() ?? '';
    const mime = /^FLAC$/i.test(codec) ? 'audio/flac'
        : /\bALAC\b|Apple Lossless/i.test(codec) ? 'audio/alac'
        : /^(?:PCM|IEEE_FLOAT)(?:\b|_)/i.test(codec) ? 'audio/raw'
        : /Monkey.s Audio|^APE$/i.test(codec) ? 'audio/ape'
        : /\bAAC\b|^MPEG-4\/AAC/i.test(codec) ? 'audio/mp4a-latm'
        : /\bMP3\b|layer\s*(?:3|III)\b/i.test(codec) ? 'audio/mpeg'
        : /\bOpus\b/i.test(codec) ? 'audio/opus'
        : /\bVorbis\b/i.test(codec) ? 'audio/vorbis'
        : /\bDSD\b/i.test(codec) ? 'audio/dsd' : '';
    return cleanFormat({ mime, container, sampleRate: file.sampleRate, channels: file.channels, bitrate: file.bitrate, bitsPerSample: file.bitDepth });
}

const LOSSLESS: Record<string, string> = {
    'audio/flac': 'FLAC', 'audio/ape': 'APE', 'audio/alac': 'ALAC',
    'audio/dsf': 'DSD', 'audio/dsd': 'DSD',
};
const KNOWN_CODECS: Record<string, string> = {
    'audio/mpeg': 'MP3', 'audio/mp3': 'MP3', 'audio/mp4a-latm': 'AAC', 'audio/aac': 'AAC',
    'audio/opus': 'Opus', 'audio/vorbis': 'Vorbis', 'audio/ac3': 'AC-3',
    'audio/eac3': 'E-AC-3', 'audio/ac4': 'AC-4', 'audio/raw': 'PCM',
    'audio/mpeg-l2': 'MP2',
};

export function isDolbyJocFormat(format?: AudioTrackFormat | null): boolean {
    if (!format) return false;
    const mime = format.mime.toLowerCase().replace(/^audio\/x-/, 'audio/');
    if (mime === 'audio/eac3-joc' || mime === 'audio/ac4') return true;
    return mime === 'audio/eac3' && /ec\+3|joc/i.test(format.codecs ?? '');
}

export function isDolbyFormat(format?: AudioTrackFormat | null): boolean {
    if (!format) return false;
    const mime = format.mime.toLowerCase().replace(/^audio\/x-/, 'audio/');
    return mime === 'audio/ac3' || mime === 'audio/eac3' || mime === 'audio/eac3-joc' || mime === 'audio/ac4';
}

export function audioCodecName(format?: AudioTrackFormat | null): string {
    if (!format) return '';
    const mime = format.mime.toLowerCase().replace(/^audio\/x-/, 'audio/');
    if (mime === 'audio/raw' && /^(?:wave|wav|riff\/wave)$/i.test(format.container ?? '')) return 'WAV';
    if (isDolbyJocFormat(format)) return mime === 'audio/ac4' ? 'AC-4' : 'E-AC-3 JOC';
    return LOSSLESS[mime] ?? KNOWN_CODECS[mime] ?? '';
}

export function resolvePlayingQualityLevel(format?: AudioTrackFormat | null): { level: QualityLevel; labelOverride: string } | null {
    if (!format) return null;
    const mime = format.mime.toLowerCase().replace(/^audio\/x-/, 'audio/');
    const rate = format.sampleRate;
    const bits = format.bitsPerSample;
    const bitrate = format.bitrate;
    const wavPcm = mime === 'audio/raw' && /^(?:wave|wav|riff\/wave)$/i.test(format.container ?? '');
    const lossless = wavPcm ? 'WAV' : LOSSLESS[mime];
    const rateLabel = rate && rate > 0 ? `${rate / 1000}kHz` : '';
    if (lossless) {
        const resolution = [bits && bits > 0 ? `${bits}bit` : '', rateLabel].filter(Boolean).join('/');
        const hiRes = lossless !== 'DSD' && (bits ?? 0) >= 24 && (rate ?? 0) > 48000;
        return { level: hiRes ? 'hires' : 'flac', labelOverride: `${hiRes ? 'Hi-Res' : lossless} · ${resolution || '无损'}` };
    }
    if (isDolbyJocFormat(format)) return { level: 'spatial', labelOverride: `${audioCodecName(format)} (Atmos)` };
    if (isDolbyFormat(format)) return { level: 'spatial', labelOverride: `${audioCodecName(format)} (兼容)` };
    const codec = KNOWN_CODECS[mime];
    if (!codec) return null;
    const label = bitrate && bitrate > 0 ? `${codec} ${Math.round(bitrate / 1000)}kbps` : codec;
    return { level: bitrate && bitrate >= 320000 && mime !== 'audio/raw' ? 'hq' : 'standard', labelOverride: label };
}

export function describePlayingAudioFormat(format?: AudioTrackFormat | null): string {
    const quality = resolvePlayingQualityLevel(format);
    if (!quality) return '未知';
    return format?.channels ? `${quality.labelOverride} · ${format.channels} 声道` : quality.labelOverride;
}
