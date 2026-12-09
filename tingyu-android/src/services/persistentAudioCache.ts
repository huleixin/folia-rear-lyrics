import type { SongResult } from '../types';
import type { AudioQualityFallbackReason, AudioQualityPreference, OmniAudioSource, ReportedAudioQuality } from '../types/onlineMusic';
import { isCapacitorAndroid } from '../platform/runtime';
import { getTingyuPlayback } from '../platform/tingyuPlayback';
import { getAudioCacheRoute, getPersistentAudioKey } from './onlineMusic/resourceKeys';
import { ALL_AUDIO_QUALITY_PREFERENCES, isAudioQualityPreference } from './onlineMusic/qualityCapabilities';
import type { AudioTrackFormat } from '../types/nativeAudio';
import { cleanFormat } from '../utils/actualAudioFormat';

// Persistent files stay native; no base64 or complete Blob crosses the bridge on replay.
export async function readPersistentAudio(song:SongResult,quality:AudioQualityPreference):Promise<{url:string;originalRecording:boolean;format?:AudioTrackFormat;providerId?:string;actualMediaId?:string;provenance?:OmniAudioSource['provenance'];reportedQuality?:ReportedAudioQuality;qualityFallbackReason?:AudioQualityFallbackReason}|null>{
    if(!isCapacitorAndroid())return null;
    const route=getAudioCacheRoute(),ref=song.sourceRef;
    try{
        const result=await getTingyuPlayback<{audioOffline(data:object):Promise<{url:string;info?:(Partial<AudioTrackFormat>&{actualSource?:string;audioFormat?:AudioTrackFormat;negotiatedQuality?:string;reportedQuality?:string;qualityFallbackReason?:string})}>}>().audioOffline({action:'lookup',key:getPersistentAudioKey(song,quality)});
        if(!result.url||route!==getAudioCacheRoute())return null;
        const actual=result.info?.actualSource??'';
        // The legacy fields were also produced by MediaExtractor before the completed file was committed.
        const info=result.info;
        const format=info?cleanFormat(info.audioFormat??{mime:info.mime??'',sampleRate:info.sampleRate,bitrate:info.bitrate}):null;
        let providerId: string | undefined;
        let mediaIdFromMeta: string | undefined;
        let reportedQuality: ReportedAudioQuality | undefined;
        let qualityFallbackReason: AudioQualityFallbackReason | undefined;
        let provenance: OmniAudioSource['provenance'];
        if (actual.startsWith('{')) {
            try {
                const parsed = JSON.parse(actual) as Record<string, unknown>;
                if (typeof parsed.providerId === 'string') providerId = parsed.providerId;
                if (typeof parsed.mediaId === 'string' || typeof parsed.mediaId === 'number') mediaIdFromMeta = String(parsed.mediaId);
                if(typeof parsed.scriptId==='string'&&parsed.scriptId&&providerId)provenance={
                    scriptId:parsed.scriptId,scriptName:typeof parsed.scriptName==='string'?parsed.scriptName:undefined,
                    scriptVersion:typeof parsed.scriptVersion==='string'?parsed.scriptVersion:'',providerId,mediaId:mediaIdFromMeta??'',
                };
                if (isAudioQualityPreference(parsed.reportedQuality)) reportedQuality = parsed.reportedQuality;
                if (typeof parsed.qualityFallbackReason === 'string') qualityFallbackReason = parsed.qualityFallbackReason as AudioQualityFallbackReason;
            } catch {/* Old metadata. */}
        } else providerId = actual.split(':', 1)[0];
        // A matched backup can have different mastering; never reuse the original recording's gain.
        const originalRecording=ref?.kind==='online'&&(
            actual===ref.providerId
            || actual===ref.providerId+':'+ref.mediaId
            || (providerId===ref.providerId && (!mediaIdFromMeta || mediaIdFromMeta===String(ref.mediaId)))
        );
        if (!reportedQuality && isAudioQualityPreference(info?.reportedQuality)) reportedQuality = info.reportedQuality;
        if (!reportedQuality && isAudioQualityPreference(info?.negotiatedQuality)) reportedQuality = info.negotiatedQuality;
        return {
            url:result.url,
            originalRecording,
            ...(format?{format}:{}),
            ...(providerId?{providerId}:{}),
            ...(mediaIdFromMeta?{actualMediaId:mediaIdFromMeta}:{}),
            ...(provenance?{provenance}:{}),
            ...(reportedQuality?{reportedQuality}:{}),
            ...(qualityFallbackReason?{qualityFallbackReason}:{}),
        };
    }catch{return null;}
}
export async function bindPersistentAudio(song:SongResult,quality:AudioQualityPreference,source:OmniAudioSource|null){
    if(!isCapacitorAndroid()||!source||source.qualityFallbackReason)return;
    const ref=song.sourceRef,p=source.provenance??source.backupSource;
    const baseMeta = p ? { ...p } : ref?.kind==='online' ? { providerId: ref.providerId, mediaId: ref.mediaId } : undefined;
    const actual = baseMeta ? JSON.stringify({
        ...baseMeta,
        ...(source.reportedQuality ? { reportedQuality: source.reportedQuality } : {}),
        ...(source.qualityFallbackReason ? { qualityFallbackReason: source.qualityFallbackReason } : {}),
    }) : '';
    try{await getTingyuPlayback<{audioOffline(data:object):Promise<void>}>().audioOffline({action:'bind',cacheRoute:getAudioCacheRoute(),key:getPersistentAudioKey(song,quality),url:source.url,durationMs:song.durationMs,actualSource:actual,negotiatedQuality:source.reportedQuality??source.quality??''});}catch{/* Disk errors never fail playback. */}
}

export function isPersistentAudioUrl(url:string):boolean {return /^http:\/\/127\.0\.0\.1:\d+\/offline-audio\//.test(url);}
export async function invalidatePersistentAudio(song:SongResult):Promise<void>{
    if(!isCapacitorAndroid())return;
    const native=getTingyuPlayback<{audioOffline(data:object):Promise<void>}>();
    await Promise.all(ALL_AUDIO_QUALITY_PREFERENCES.map(quality=>native.audioOffline({action:'invalidate',key:getPersistentAudioKey(song,quality)}).catch(()=>{})));
}
