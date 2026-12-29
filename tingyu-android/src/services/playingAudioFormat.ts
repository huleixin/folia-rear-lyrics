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
import { PlayerState, type SongResult } from '../types';
import type { AudioTrackFormat, NativeAudioSpec, NativePlaybackSource } from '../types/nativeAudio';
import type { AudioQualityFallbackReason, AudioQualityPreference, OmniAudioSource } from '../types/onlineMusic';
import { getPlaybackSongKey, getPlaybackSourceRef } from '../utils/appPlaybackGuards';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import { useLxSourceStore } from '../stores/useLxSourceStore';
import { useSourceRelaySettings } from '../stores/useSourceRelaySettings';
import { setStatusMessage } from '../stores/useStatusMessageStore';
import { noteOnlinePlaybackOutcome } from '../utils/onlinePlaybackDiagnostics';
import { accountActionEpoch } from './onlineMusic/accountActionScope';
import { diagnosticEvent } from './diagnostics/diagnosticLog';
import {isAudioQualityPreference} from './onlineMusic/qualityCapabilities';

// src/services/playingAudioFormat.ts
type SourceFormat = { songKey: string; url: string; format: AudioTrackFormat };
type NativeFormat = { owner: string; nativeUrl?: string; source: SourceFormat | null };
type Resolution = Pick<OmniAudioSource, 'reportedQuality' | 'returnedQualityLabel' | 'qualityVerified' | 'qualityFallbackReason' | 'relayAttempts' | 'provenance'> & {
    providerId?: string; cached?: boolean; songKey: string; originalProviderId?: string; originalMediaId?: string;
    actualMediaId?: string; relayed?: boolean;
    playbackCandidate?: SongResult;
    nativePlaybackUrl?: string;
    accountEpoch?: number;
    requestId?: number;
    manualQuality?: AudioQualityPreference;
    requestedQuality?: AudioQualityPreference;
};
type FormatState = {native: NativeFormat | null; cached: ReadonlyMap<string, SourceFormat>; resolutions: ReadonlyMap<string, Resolution>};
export const usePlayingAudioFormat = create<FormatState>(() => ({ native: null, cached: new Map(), resolutions: new Map() }));

/** Keep response metadata associated with the normalized URL that supplied the audio. */
export function registerPlaybackResolution(song: SongResult, url: string, source?: OmniAudioSource | null, cached = false, cacheProvider?: string, nativePlaybackUrl?: string,
    qualityRequest?: { id?: number; manualQuality?: AudioQualityPreference; requestedQuality?: AudioQualityPreference }): void {
    const ref = getPlaybackSourceRef(song);
    const providerId=cached ? cacheProvider : source?.backupSource?.providerId ?? source?.provenance?.providerId
        ?? (ref.kind === 'online' ? ref.providerId : undefined);
    const resolution: Resolution = {
        songKey: getPlaybackSongKey(song),
        providerId,
        accountEpoch:providerId&&!cached&&!source?.provenance?accountActionEpoch(providerId):undefined,
        originalProviderId: ref.kind === 'online' ? ref.providerId : undefined,
        originalMediaId: String(ref.mediaId),
        actualMediaId: String(source?.provenance?.mediaId ?? source?.backupSource?.mediaId ?? ref.mediaId),
        provenance: source?.provenance,
        playbackCandidate: source?.playbackCandidate,
        nativePlaybackUrl,
        relayed: !!source?.backupSource || !!source?.relayAttempts?.length || (!!source?.provenance && ref.kind === 'online' && ref.providerId !== source.provenance.providerId),
        relayAttempts: source?.relayAttempts,
        cached,
        reportedQuality: source?.reportedQuality,
        returnedQualityLabel: source?.returnedQualityLabel,
        qualityVerified: source?.qualityVerified,
        qualityFallbackReason: source?.qualityFallbackReason,
        requestId: qualityRequest?.id,
        manualQuality: qualityRequest?.manualQuality,
        ...(qualityRequest?.requestedQuality ? {requestedQuality:qualityRequest.requestedQuality} : {}),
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

let latestPlayed: { songKey: string; url: string; sessionId: number } | undefined;
let sourceSession = 0;
let announcedSession = 0;
let tracedRequest: number | undefined;
usePlaybackStore.subscribe((next, previous) => {
    const songKey = next.currentSong && getPlaybackSongKey(next.currentSong);
    if (!songKey || !next.audioSrc || next.audioSrc !== previous.audioSrc || next.currentSong !== previous.currentSong && songKey !== latestPlayed?.songKey) {
        latestPlayed = undefined;
    }
    if (songKey && next.audioSrc && next.playerState === PlayerState.PLAYING && !latestPlayed) {
        latestPlayed = { songKey, url: next.audioSrc, sessionId: ++sourceSession };
        queueMicrotask(announcePlaybackSource);
    }
});
usePlayingAudioFormat.subscribe((next,previous)=>{
    if(next.resolutions!==previous.resolutions)queueMicrotask(announcePlaybackSource);
});

function announcePlaybackSource() {
    const state=usePlaybackStore.getState();
    const source=confirmedPlaybackSource(state.currentSong,state.audioSrc);
    if (source?.requestId && tracedRequest !== source.requestId) {
        const format = selectPlayingAudioFormat(state.currentSong, state.audioSrc);
        if (format) {
            tracedRequest = source.requestId;
            diagnosticEvent('audio', 'info', 'quality-switch-playing', {
                requestId: source.requestId, providerId: source.providerId, mediaId: source.actualMediaId,
                mime: format.mime, sampleRate: format.sampleRate, bits: format.bitsPerSample, channels: format.channels,
            });
        }
    }
    if(!source?.providerId||announcedSession===source.sessionId)return;
    announcedSession=source.sessionId;
    if(source.scriptId)useLxSourceStore.getState().updateScriptStatus(source.scriptId,{state:'ready',lastSuccess:Date.now()});
    noteOnlinePlaybackOutcome({stage:'media',outcome:'ok',providerId:source.providerId,mediaId:source.actualMediaId,
        kind:source.relayed?'source-relay-played':'source-played'});
    const name=source.scriptName || source.scriptId;
    const policy=useSourceRelaySettings.getState();
    if(source.relayed&&policy.notify&&policy.enabled){
        void import('./onlineMusic/omni').then(({omni})=>{
            if(latestPlayed?.sessionId===source.sessionId)setStatusMessage(previous=>previous?.persistent||previous?.sticky
                ? previous : {type:'info',text:`已接力至${name || omni.getProviderLabel(source.providerId!)}`});
        }).catch(()=>{});
    }
}

export function registerNativePlaybackSource(song: SongResult, url: string, actual: NativePlaybackSource | undefined, nativePlaybackUrl = url) {
    if(!actual?.id)return;
    const original=getPlaybackSourceRef(song);
    if(original.kind!=='online')return;
    const [kind,platform,scriptId]=actual.id.split(':',3);
    const catalog: Record<string,string>={wy:'netease',tx:'qq',kg:'kugou',kw:'kuwo',mg:'migu'};
    const providerId=kind==='lx'?(catalog[platform]??`lx-${platform}`):actual.id;
    const mediaId=actual.mediaId || (providerId===original.providerId ? original.mediaId : '');
    const previous = selectPlaybackResolution(song, url);
    if (previous?.providerId === providerId && previous.actualMediaId === String(mediaId)
        && previous.provenance?.scriptId === scriptId
        && (!previous.nativePlaybackUrl || previous.nativePlaybackUrl === nativePlaybackUrl)) {
        if (previous.nativePlaybackUrl !== nativePlaybackUrl) {
            usePlayingAudioFormat.setState(state => ({
                resolutions: new Map(state.resolutions).set(url, { ...previous, nativePlaybackUrl }),
            }));
        }
        return;
    }
    const source: OmniAudioSource = {url,quality:'standard',fetchedAt:Date.now(),
        ...(providerId === 'qq' && actual.reportedQuality ? {
            reportedQuality: actual.reportedQuality,
            qualityVerified: true,
            qualityFallbackReason: actual.qualityFallbackReason || undefined,
        } : {}),
        ...(scriptId ? {provenance:{scriptId,scriptVersion:'',providerId,mediaId}} :
            providerId!==original.providerId || String(mediaId)!==String(original.mediaId) ? {backupSource:{providerId,mediaId}} : {}),
    };
    if(latestPlayed?.url===url&&latestPlayed.songKey===getPlaybackSongKey(song)
        && usePlayingAudioFormat.getState().resolutions.get(url)?.nativePlaybackUrl!==nativePlaybackUrl){
        latestPlayed={...latestPlayed,sessionId:++sourceSession};
    }
    registerPlaybackResolution(song,url,source,false,undefined,nativePlaybackUrl,{
        requestedQuality:isAudioQualityPreference(actual.requestedQuality)?actual.requestedQuality:previous?.requestedQuality,
        manualQuality:previous?.manualQuality, id:previous?.requestId,
    });
}

export function confirmedPlaybackSource(song: SongResult | null | undefined, url: string | null | undefined,
    state = usePlayingAudioFormat.getState()) {
    const resolution = selectPlaybackResolution(song, url, state);
    if (!resolution?.providerId || !latestPlayed || latestPlayed.url !== url || latestPlayed.songKey !== resolution.songKey) return undefined;
    const scriptId = resolution.provenance?.scriptId;
    const scriptName = resolution.provenance?.scriptName
        || (scriptId ? useLxSourceStore.getState().scripts.find(script => script.id === scriptId)?.name : undefined);
    return { ...resolution, scriptId, scriptName, sessionId: latestPlayed.sessionId, confirmation: 'playing' as const };
}

export function playbackSourceLabel(source: ReturnType<typeof confirmedPlaybackSource>, providerLabel: (id: string) => string) {
    if (!source?.providerId) return '';
    const label = source.scriptId ? `洛雪 · ${source.scriptName || source.scriptId}` : providerLabel(source.providerId);
    return label ? `${source.relayed ? '⇄ ' : ''}${label}` : '';
}

export function selectPlaybackResolution(song: SongResult | null | undefined, url: string | null | undefined,
    state = usePlayingAudioFormat.getState()): Resolution | undefined {
    if (!song || !url) return undefined;
    const resolution = state.resolutions.get(url);
    if (resolution?.songKey !== getPlaybackSongKey(song)) return undefined;
    // A native retry may replace the stream without changing the WebView's source string.
    if (!resolution.cached && state.native?.source?.url === url && state.native.nativeUrl && state.native.nativeUrl !== (resolution.nativePlaybackUrl ?? url)) return undefined;
    return resolution;
}

export function prefetchedPlaybackAuthorizationValid(song: SongResult, url: string) {
    const resolution=usePlayingAudioFormat.getState().resolutions.get(url);
    if(resolution?.songKey!==getPlaybackSongKey(song))return true;
    if(resolution.relayed&&!useSourceRelaySettings.getState().enabled)return false;
    if(resolution.relayed&&!resolution.provenance&&!useSourceRelaySettings.getState().official)return false;
    return !resolution.providerId||resolution.accountEpoch===undefined||resolution.accountEpoch===accountActionEpoch(resolution.providerId);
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
    if (source) queueMicrotask(announcePlaybackSource);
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

export const qualityFailureText: Record<AudioQualityFallbackReason, string> = {
    'unsupported': '本曲暂无该音轨',
    'entitlement': '当前账号无该音质权限',
    'device-unsupported': '当前设备不支持该格式解码',
    'request-failed': '目标档请求失败',
    'session-required': '请登录对应平台并完成播放授权',
    'session-expired': '平台会话已过期，请重新登录',
    'integration-unsupported': '当前接入暂不支持',
    'different-tier': '平台返回了其他音轨',
    'format-mismatch': '源音轨规格与目标档不符',
    'decode-failed': 'Android 无法解码目标音轨',
    'cached': '使用已缓存的较低音质音频',
    'unconfirmed': '平台未返回可确认的目标音轨',
};

export function sourceMatchesRequestedQuality(
    target: AudioQualityPreference, reported: AudioQualityPreference | undefined, format: AudioTrackFormat,
): boolean {
    const level = resolvePlayingQualityLevel(format)?.level;
    switch (target) {
        case 'dolby': return isDolbyFormat(format) && format.mime !== 'audio/ac3';
        case 'master': return reported === target && level === 'hires';
        case 'qq_premium': return reported === target && (level === 'flac' || level === 'hires');
        case 'hires': return level === 'hires';
        case 'flac24bit': return (level === 'flac' || level === 'hires') && (format.bitsPerSample ?? 0) >= 24;
        case 'lossless': return level === 'flac' || level === 'hires';
        case 'high': return level === 'hq' || (reported === target && level === 'standard' && !format.bitrate);
        case 'standard': return level === 'standard' || (reported === target && level === 'hq');
        case 'atmos_master':
        case 'sky':
        case 'atmos':
        case 'atmos_plus':
            return reported === target && (isDolbyFormat(format) || (format.channels ?? 0) > 2);
        case 'vivid': return reported === target && !!level;
        case 'jyeffect': return reported === target && (level === 'flac' || level === 'hires');
    }
}

export function playbackQualityDetails(song: SongResult | null | undefined, url: string | null | undefined,
    preferred: AudioQualityPreference, state = usePlayingAudioFormat.getState(),
    dolbyReport: DolbyCapabilityReport | null = useDolbyCapabilitiesStore.getState().report) {
    const format = selectPlayingAudioFormat(song, url, state);
    const resolution = selectPlaybackResolution(song, url, state);
    const quality = resolvePlayingQualityLevel(format);
    const native = state.native;
    const ref = song ? getPlaybackSourceRef(song) : null;
    const providerId = resolution?.providerId ?? (ref?.kind === 'online' ? ref.providerId : undefined);
    const effectiveTarget = ref?.kind === 'online' && resolution?.manualQuality !== preferred
        ? resolvePlatformTargetQuality(providerId, preferred)
        : preferred;

    const reportedQuality = resolution?.reportedQuality;
    const isExternalLx = !!resolution?.provenance?.scriptId;
    const isUnverifiedReport = isExternalLx || resolution?.qualityVerified === false;
    const verifiedNativeStream = !!url && !!native && native.source?.url === url && native.nativeUrl === url;
    const verifiedMaster = !isUnverifiedReport && verifiedNativeStream && reportedQuality === 'master' && quality?.level === 'hires';
    const verifiedSignature = verifiedNativeStream && !!format && !!reportedQuality && !resolution?.provenance?.scriptId
        && ['jyeffect', 'qq_premium', 'atmos_master', 'atmos', 'atmos_plus', 'sky', 'vivid', 'dolby'].includes(reportedQuality)
        && sourceMatchesRequestedQuality(reportedQuality, reportedQuality, format);

    const level = verifiedMaster ? 'master' : quality?.level;
    const has24Bit = !!format?.bitsPerSample && format.bitsPerSample >= 24;
    const incompleteHiResProof = (effectiveTarget === 'hires' || effectiveTarget === 'master' || effectiveTarget === 'flac24bit')
        && level === 'flac'
        && !(format?.sampleRate && format.sampleRate <= 48000)
        && !(format?.bitsPerSample && format.bitsPerSample < 24);
    const actualTier: AudioQualityPreference | undefined =
        verifiedMaster ? 'master'
        : verifiedSignature ? reportedQuality
        : level === 'flac' ? (has24Bit ? 'flac24bit' : 'lossless')
        : level === 'hq' ? 'high'
        : level === 'spatial' ? (reportedQuality === 'atmos_plus' ? 'atmos_plus' : reportedQuality === 'atmos' ? 'atmos' : 'dolby')
        : level === 'standard' && !format?.bitrate ? undefined
        : level === 'hires' ? 'hires'
        : level === 'standard' ? 'standard'
        : undefined;

    const externalMasterProvenHiRes = isExternalLx && effectiveTarget === 'master' && reportedQuality === 'master' && level === 'hires';
    const exactFormatMismatch = !!format && reportedQuality === effectiveTarget && ['dolby', 'qq_premium', 'atmos_master', 'atmos', 'atmos_plus', 'sky', 'vivid', 'jyeffect'].includes(effectiveTarget)
        && !sourceMatchesRequestedQuality(effectiveTarget, reportedQuality, format);
    const tierForCompare = actualTier;
    const lower = ref?.kind === 'online' && !incompleteHiResProof && !externalMasterProvenHiRes && (
        exactFormatMismatch || isQualityDowngraded(effectiveTarget, tierForCompare)
        || (!verifiedSignature && level === 'standard' && isQualityDowngraded(effectiveTarget, 'standard'))
    );
    const reportedDowngraded = ref?.kind === 'online' && !format && !!reportedQuality && isQualityDowngraded(effectiveTarget, reportedQuality);

    const preferredLabel = getQualityLabelForProvider(effectiveTarget, providerId);
    const rawReportedLabel = reportedQuality ? getQualityLabelForProvider(reportedQuality, providerId) : '';
    const reportedLabel = rawReportedLabel
        ? (isUnverifiedReport ? `${rawReportedLabel}（接口标注）` : rawReportedLabel)
        : (resolution?.returnedQualityLabel ?? '');

    const isDolbyTrack = isDolbyFormat(format);
    const isJocOrAc4 = isDolbyJocFormat(format);
    const atmosRouteSupported = isJocOrAc4 && dolbyReport?.atmosRendering === true;

    const status = ref?.kind === 'local'
        ? (format ? '本地原文件解码' : '本地文件')
        : (lower || reportedDowngraded)
            ? `未达到首选 · ${format && reportedQuality === 'dolby' && !isDolbyTrack
                ? '返回的音轨未检测到杜比编码'
                : resolution?.cached
                    ? '使用已缓存音频' : qualityFailureText[resolution?.qualityFallbackReason ?? (format ? 'different-tier' : 'unconfirmed')]}`
            : externalMasterProvenHiRes
                ? '已实测 Hi-Res · 来源声明母带（外部音源未认证）'
            : isDolbyTrack
                ? (atmosRouteSupported
                    ? `杜比音轨 · 当前输出支持 Atmos（${dolbyReport?.outputRoute || '空间路径'}）`
                    : isJocOrAc4
                        ? `杜比兼容立体声播放（${dolbyReport?.outputRoute || '当前输出路径'}不支持完整 Atmos 渲染）`
                        : '普通 E-AC-3 兼容播放（非完整 Atmos 渲染）')
            : incompleteHiResProof && ref?.kind === 'online'
                ? '音轨规格不足，无法确认是否达到 Hi-Res'
                : format
                    ? (isExternalLx
                        ? `已按实际音轨显示${resolution?.cached ? ' · 缓存播放' : ''}`
                        : `已按实际音轨显示${resolution?.cached ? ' · 缓存播放' : ''}`)
                    : '实际音质未确认';

    const shortLabel = isDolbyTrack
        ? (isJocOrAc4 ? '杜比全景声音轨' : '杜比兼容')
        : verifiedMaster || verifiedSignature
        ? getQualityLabelForProvider(reportedQuality!, providerId)
        : level === 'hires'
            ? 'Hi-Res'
            : audioCodecName(format);

    return {
        level,
        shortLabel,
        preferredTier: effectiveTarget,
        preferredLabel,
        actual: describePlayingAudioFormat(format),
        specs: format ? [
            audioCodecName(format),
            format.sampleRate ? `${format.sampleRate / 1000} kHz` : '',
            format.bitsPerSample ? `${format.bitsPerSample} bit` : '',
            format.channels ? `${format.channels} 声道` : '',
            format.bitrate ? `${Math.round(format.bitrate / 1000)} kbps` : '',
        ].filter(Boolean).join(' · ') : '',
        outputRoute: format ? dolbyReport?.outputRoute ?? '' : '',
        format,
        providerId,
        providerConfirmed: !!resolution?.providerId,
        status,
        downgraded: lower || reportedDowngraded,
        reportedQuality,
        reportedLabel,
    };
}
