import { create } from 'zustand';
import { audioCodecName, cleanFormat, describePlayingAudioFormat, resolvePlayingQualityLevel } from '../utils/actualAudioFormat';
import { QUALITY_LABELS } from '../stores/useAudioToolsStore';
import type { SongResult } from '../types';
import type { AudioTrackFormat, NativeAudioSpec } from '../types/nativeAudio';
import type { AudioQualityPreference, OmniAudioSource } from '../types/onlineMusic';
import { getPlaybackSongKey, getPlaybackSourceRef } from '../utils/appPlaybackGuards';

// src/services/playingAudioFormat.ts
type SourceFormat = { songKey: string; url: string; format: AudioTrackFormat };
type NativeFormat = { owner: string; nativeUrl?: string; source: SourceFormat | null };
type Resolution = Pick<OmniAudioSource, 'reportedQuality' | 'qualityFallbackReason'> & {providerId?: string; cached?: boolean; songKey: string;};
type FormatState = {native: NativeFormat | null; cached: ReadonlyMap<string, SourceFormat>; resolutions: ReadonlyMap<string, Resolution>};
export const usePlayingAudioFormat = create<FormatState>(() => ({ native: null, cached: new Map(), resolutions: new Map() }));

/** Keep response metadata associated with the normalized URL that supplied the audio. */
export function registerPlaybackResolution(song: SongResult, url: string, source?: OmniAudioSource | null, cached = false, cacheProvider?: string): void {
    const ref = getPlaybackSourceRef(song);
    const resolution: Resolution = {
        songKey: getPlaybackSongKey(song),
        providerId: cached ? cacheProvider : source?.backupSource?.providerId ?? source?.provenance?.providerId
            ?? (ref.kind === 'online' ? ref.providerId : undefined),
        cached,
        reportedQuality: source?.reportedQuality,
        qualityFallbackReason: source?.qualityFallbackReason,
    };
    usePlayingAudioFormat.setState(state => {
        if (JSON.stringify(state.resolutions.get(url)) === JSON.stringify(resolution)) return state;
        const resolutions = new Map(state.resolutions);
        resolutions.delete(url);
        resolutions.set(url, resolution);
        if (resolutions.size > 48) resolutions.delete(resolutions.keys().next().value!);
        return { resolutions };
    });
}

export function selectPlaybackResolution(song: SongResult | null | undefined, url: string | null | undefined,
    state = usePlayingAudioFormat.getState()): Resolution | undefined {
    if (!song || !url) return undefined;
    const resolution = state.resolutions.get(url);
    if (resolution?.songKey !== getPlaybackSongKey(song)) return undefined;
    // A native retry may replace the stream without changing the WebView's source string.
    if (!resolution.cached && state.native?.source?.url === url && state.native.nativeUrl && state.native.nativeUrl !== url) return undefined;
    return resolution;
}

export function claimNativeFormat(owner: string): void {
    usePlayingAudioFormat.setState({ native: { owner, source: null } });
}

export function releaseNativeFormat(owner: string): void {
    if (usePlayingAudioFormat.getState().native?.owner === owner) usePlayingAudioFormat.setState({ native: null });
}

export function receiveNativeFormat(owner: string, songKey: string, url: string, nativeUrl: string | undefined, spec: NativeAudioSpec | null): void {
    const current = usePlayingAudioFormat.getState().native;
    if (current?.owner !== owner) return;
    const format = spec?.confirmed && spec.sourceId === owner && spec.songKey === songKey ? cleanFormat(spec) : null;
    const source = format ? { songKey, url, format } : null;
    if (current.nativeUrl === nativeUrl && JSON.stringify(current.source) === JSON.stringify(source)) return;
    usePlayingAudioFormat.setState({ native: { owner, nativeUrl, source } });
}

export function registerCachedAudioFormat(song: SongResult, url: string, format: AudioTrackFormat | null): void {
    const songKey = getPlaybackSongKey(song);
    usePlayingAudioFormat.setState(state => {
        if (!format && state.cached.get(url)?.songKey !== songKey) return state;
        const cached = new Map(state.cached);
        cached.delete(url);
        if (format) cached.set(url, { songKey, url, format });
        if (cached.size > 24) cached.delete(cached.keys().next().value!);
        return { cached };
    });
}

function sameCodec(a: AudioTrackFormat, b: AudioTrackFormat): boolean {
    const normalized = (mime: string) => mime.replace(/^audio\/x-/, 'audio/').replace(/^audio\/mp3$/, 'audio/mpeg');
    return normalized(a.mime) === normalized(b.mime);
}

export function selectPlayingAudioFormat(song: SongResult | null | undefined, url: string | null | undefined,
    state = usePlayingAudioFormat.getState()): AudioTrackFormat | null {
    if (!song || !url) return null;
    const key = getPlaybackSongKey(song);
    const matches = (entry: SourceFormat | null | undefined) => entry?.songKey === key && entry.url === url ? entry.format : null;
    const native = matches(state.native?.source);
    const fallback = matches(state.cached.get(url)) ?? (getPlaybackSourceRef(song).kind === 'local' ? song.fileAudioFormat : null) ?? null;
    if (!native || !fallback) return native ?? fallback;
    if (!sameCodec(native, fallback) || (native.sampleRate && fallback.sampleRate && native.sampleRate !== fallback.sampleRate)) return native;
    return { ...native, container: native.container || fallback.container, sampleRate: native.sampleRate ?? fallback.sampleRate,
        channels: native.channels ?? fallback.channels, bitrate: native.bitrate ?? fallback.bitrate,
        bitsPerSample: native.bitsPerSample ?? fallback.bitsPerSample };
}

const tierRank = {standard: 0, high: 1, lossless: 2, hires: 3, master: 4};
const reasonText = {unsupported: '当前接口未提供该档位', entitlement: '平台明确返回权限限制',
    'request-failed': '较高档位请求失败', unconfirmed: '原因未确认'};

export function playbackQualityDetails(song: SongResult | null | undefined, url: string | null | undefined,
    preferred: AudioQualityPreference, state = usePlayingAudioFormat.getState()) {
    const format = selectPlayingAudioFormat(song, url, state);
    const resolution = selectPlaybackResolution(song, url, state);
    const quality = resolvePlayingQualityLevel(format);
    const native = state.native;
    const verifiedMaster = !!url && resolution?.reportedQuality === 'master' && !!native && native.source?.url === url
        && native.nativeUrl === url && quality?.level === 'hires';
    const level = verifiedMaster ? 'master' : quality?.level;
    const ref = song ? getPlaybackSourceRef(song) : null;
    const providerId = resolution?.providerId ?? (ref?.kind === 'online' ? ref.providerId : undefined);
    const incompleteHiResProof = preferred === 'hires' && level === 'flac'
        && !(format?.sampleRate && format.sampleRate <= 48000)
        && !(format?.bitsPerSample && format.bitsPerSample < 24);
    const actualTier = level === 'flac' ? 'lossless' : level === 'hq' ? 'high'
        : level === 'spatial' || (level === 'standard' && !format?.bitrate) ? undefined : level;
    const lower = ref?.kind === 'online' && !incompleteHiResProof
        && (actualTier ? tierRank[actualTier] < tierRank[preferred] : level === 'standard' && tierRank[preferred] >= tierRank.lossless);
    const status = lower
        ? `已降级 · ${resolution?.cached ? '使用已缓存音频' : reasonText[resolution?.qualityFallbackReason ?? 'unconfirmed']}`
        : incompleteHiResProof && ref?.kind === 'online' ? '音轨规格不足，无法确认是否降级'
        : format ? resolution?.cached ? '已确认 · 缓存播放' : '已确认源音轨' : '实际音质未确认';
    return {
        level,
        shortLabel: verifiedMaster ? '超清母带' : level === 'hires' ? 'Hi-Res' : audioCodecName(format),
        actual: describePlayingAudioFormat(format),
        specs: format ? [
            audioCodecName(format),
            format.sampleRate ? `${format.sampleRate / 1000} kHz` : '',
            format.bitsPerSample ? `${format.bitsPerSample} bit` : '',
            format.channels ? `${format.channels} 声道` : '',
            format.bitrate ? `${Math.round(format.bitrate / 1000)} kbps` : '',
        ].filter(Boolean).join(' · ') : '',
        format,
        providerId,
        providerConfirmed: !!resolution?.providerId,
        status,
        reportedQuality: resolution?.reportedQuality,
        reportedLabel: resolution?.reportedQuality === 'master' ? '超清母带'
            : resolution?.reportedQuality ? QUALITY_LABELS[resolution.reportedQuality] : '',
    };
}
