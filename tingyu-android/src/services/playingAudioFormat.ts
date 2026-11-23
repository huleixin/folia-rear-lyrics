import { create } from 'zustand';
import {
    audioCodecName,
    cleanFormat,
    describePlayingAudioFormat,
    isDolbyFormat,
    isDolbyJocFormat,
    resolvePlayingQualityLevel,
} from '../utils/actualAudioFormat';
import { useDolbyCapabilitiesStore, type DolbyCapabilityReport } from './nativeDolbyCapabilities';
import {
    getQualityLabelForProvider,
    isQualityDowngraded,
    resolvePlatformTargetQuality,
} from './onlineMusic/qualityCapabilities';
import type { SongResult } from '../types';
import type { AudioTrackFormat, NativeAudioSpec } from '../types/nativeAudio';
import type { AudioQualityFallbackReason, AudioQualityPreference, OmniAudioSource } from '../types/onlineMusic';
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

const reasonText: Record<AudioQualityFallbackReason, string> = {
    'unsupported': '当前歌曲或接口未提供该档位',
    'entitlement': '当前账号无对应权限',
    'device-unsupported': '当前设备不支持该格式解码',
    'request-failed': '高音质请求失败',
    'cached': '使用已缓存的较低音质音频',
    'unconfirmed': '平台返回了较低档位',
};

export function playbackQualityDetails(song: SongResult | null | undefined, url: string | null | undefined,
    preferred: AudioQualityPreference, state = usePlayingAudioFormat.getState(),
    dolbyReport: DolbyCapabilityReport | null = useDolbyCapabilitiesStore.getState().report) {
    const format = selectPlayingAudioFormat(song, url, state);
    const resolution = selectPlaybackResolution(song, url, state);
    const quality = resolvePlayingQualityLevel(format);
    const native = state.native;
    const ref = song ? getPlaybackSourceRef(song) : null;
    const providerId = resolution?.providerId ?? (ref?.kind === 'online' ? ref.providerId : undefined);
    const effectiveTarget = ref?.kind === 'online' ? resolvePlatformTargetQuality(providerId, preferred) : preferred;

    const reportedQuality = resolution?.reportedQuality;
    const verifiedNativeStream = !!url && !!native && native.source?.url === url && native.nativeUrl === url;
    const verifiedMaster = verifiedNativeStream && reportedQuality === 'master' && quality?.level === 'hires';
    const verifiedSignature = verifiedNativeStream && (
        reportedQuality === 'jyeffect' || reportedQuality === 'atmos_master'
        || reportedQuality === 'sky' || reportedQuality === 'vivid' || reportedQuality === 'dolby'
    );

    const level = verifiedMaster ? 'master' : quality?.level;
    const incompleteHiResProof = effectiveTarget === 'hires' && level === 'flac'
        && !(format?.sampleRate && format.sampleRate <= 48000)
        && !(format?.bitsPerSample && format.bitsPerSample < 24);
    const actualTier: AudioQualityPreference | undefined =
        verifiedMaster ? 'master'
        : verifiedSignature ? reportedQuality
        : level === 'flac' ? 'lossless'
        : level === 'hq' ? 'high'
        : level === 'spatial' ? 'dolby'
        : level === 'standard' && !format?.bitrate ? undefined
        : level === 'hires' ? 'hires'
        : level === 'standard' ? 'standard'
        : undefined;

    const tierForCompare = actualTier ?? (reportedQuality && !incompleteHiResProof ? reportedQuality : undefined);
    const lower = ref?.kind === 'online' && !incompleteHiResProof && (
        isQualityDowngraded(effectiveTarget, tierForCompare)
        || (level === 'standard' && isQualityDowngraded(effectiveTarget, 'standard'))
    );
    const reportedDowngraded = ref?.kind === 'online' && !!reportedQuality && isQualityDowngraded(effectiveTarget, reportedQuality);

    const preferredLabel = getQualityLabelForProvider(preferred, providerId);
    const reportedLabel = reportedQuality ? getQualityLabelForProvider(reportedQuality, providerId) : '';

    const isDolbyTrack = isDolbyFormat(format);
    const isJocOrAc4 = isDolbyJocFormat(format);
    const fullAtmosActive = isJocOrAc4 && dolbyReport?.atmosRendering === true;

    const status = ref?.kind === 'local'
        ? (format ? '本地原文件解码' : '本地文件')
        : (lower || reportedDowngraded)
            ? `未达到首选 · ${resolution?.cached && !resolution?.qualityFallbackReason ? '使用已缓存音频' : reasonText[resolution?.qualityFallbackReason ?? 'unconfirmed']}`
            : isDolbyTrack
                ? (fullAtmosActive
                    ? `杜比全景声渲染已启用（${dolbyReport?.outputRoute || '空间路径'}）`
                    : isJocOrAc4
                        ? `杜比兼容立体声播放（${dolbyReport?.outputRoute || '当前输出路径'}不支持完整 Atmos 渲染）`
                        : '普通 E-AC-3 兼容播放（非完整 Atmos 渲染）')
            : incompleteHiResProof && ref?.kind === 'online'
                ? '音轨规格不足，无法确认是否达到 Hi-Res'
                : format
                    ? (resolution?.cached ? `已达到${reportedLabel || '当前音质'} · 缓存播放` : `已达到${reportedLabel || preferredLabel}`)
                    : '实际音质未确认';

    const shortLabel = isDolbyTrack
        ? (fullAtmosActive ? '杜比全景声' : '杜比兼容')
        : verifiedMaster || verifiedSignature
        ? getQualityLabelForProvider(reportedQuality!, providerId)
        : level === 'hires'
            ? 'Hi-Res'
            : audioCodecName(format);

    return {
        level,
        shortLabel,
        preferredLabel,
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
        downgraded: lower || reportedDowngraded,
        reportedQuality,
        reportedLabel,
    };
}
