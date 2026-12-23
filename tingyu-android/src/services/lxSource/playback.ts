import type { SongResult } from '../../types';
import { OnlineProviderError, type AudioQualityFallbackReason, type AudioQualityPreference, type OmniAudioSource } from '../../types/onlineMusic';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { noteOnlinePlaybackOutcome } from '../../utils/onlinePlaybackDiagnostics';
import { useLxSourceStore } from '../../stores/useLxSourceStore';
import { isSpatialLxQuality, lxQualityAttempts, lxScriptRevision, resolveLxWireQuality, validateRemoteUrl, type LxQuality } from './contract';
import { prepareLxAudio } from './media';
import { enabledLxScripts } from './selection';
import type { LxScript } from './contract';
import { lxPlatformFor } from './selection';
import { matchLxCatalogSong } from './catalogMatch';
import { buildLxMusicInfo, recordingAttempts } from './musicInfo';
import { withLxRuntime, waitForLxReady, releaseIdleLxRuntime } from './session';
import { classifyLx, noteLx, redactLx, lxUserMessage } from './diagnostics';
import { playbackUrlIdentity } from '../onlineMusic/playbackFallback';
import { isQualityDowngraded } from '../onlineMusic/qualityCapabilities';
import { useDolbyCapabilitiesStore } from '../nativeDolbyCapabilities';

const LX_TO_PREFERENCE: Record<LxQuality, AudioQualityPreference> = {
    '128k': 'standard',
    '320k': 'high',
    flac: 'lossless',
    flac24bit: 'flac24bit',
    hires: 'hires',
    atmos: 'atmos',
    atmos_plus: 'atmos_plus',
    master: 'master',
    dolby: 'dolby',
    atmos_master: 'atmos_master',
    sky: 'sky',
    vivid: 'vivid',
    jyeffect: 'jyeffect',
};

// src/services/lxSource/playback.ts
async function resolveScript(song:SongResult,quality:AudioQualityPreference,script:LxScript,deadline:number,budget:{remaining:number;initMs:number},taskId:string,
    isCurrent:()=>boolean,excludedUrls?:ReadonlySet<string>,exactQuality=false):Promise<OmniAudioSource|null>{
    const ref=getPlaybackSourceRef(song);
    if(ref.kind!=='online')return null;
    return withLxRuntime(async(active,state,assertRevision)=>{
        const current=()=>{assertRevision();if(!isCurrent())throw new DOMException('Playback changed','AbortError');};
        try{
            const declared=await waitForLxReady(active,Math.min(budget.initMs,deadline-Date.now()));current();
            useLxSourceStore.getState().updateScriptStatus(script.id,{state:'ready'});
            if(!Object.keys(declared).some(source=>source!=='local'))return null;
            const preferred=exactQuality ? lxPlatformFor(ref.providerId) : state.policy.preferredSource;
            if(preferred&&!declared[preferred])throw Error('所选音源不支持默认播放来源，请选择其他来源');
            const capabilities=preferred&&(exactQuality||!state.policy.autoSwitch)?{[preferred]:declared[preferred]}:declared;

            const excluded=new Set<string>();let lastError:unknown=Error('音源不支持此歌曲平台');
            const dolbyReport=useDolbyCapabilitiesStore.getState().report;
            const deviceBlocksSpatial=(exactQuality ? quality === 'dolby' : isSpatialLxQuality(quality))
                && dolbyReport!==null && dolbyReport.canPlayDolby===false;
            for(let platformAttempt=0;platformAttempt<5;platformAttempt++){
                if(Date.now()>=deadline)throw Error('音源取流超时');
                const candidate=await matchLxCatalogSong(song,capabilities,new Set(excluded),state.policy.priority,state.policy.preferredSource,deadline);current();
                const target=getPlaybackSourceRef(candidate),source=target.kind==='online'?lxPlatformFor(target.providerId):undefined;
                if(!source||excluded.has(source)||!capabilities[source])throw Error('所选音源不支持此歌曲平台');
                excluded.add(source);
                const musicInfo=buildLxMusicInfo(candidate,source,capabilities[source]);
                const types=recordingAttempts(lxQualityAttempts(quality,capabilities[source].qualitys,!exactQuality&&state.policy.autoDowngrade,{skipSpatial:deviceBlocksSpatial})
                    .filter(tier=>!exactQuality||LX_TO_PREFERENCE[tier]===quality),musicInfo._types,!exactQuality&&state.policy.autoDowngrade);
                if(!types.length){
                    lastError=Error(deviceBlocksSpatial&&!state.policy.autoDowngrade
                        ?'当前设备不支持空间音频解码，且已关闭自动降级'
                        :'音源不支持所选音质，请开启自动降级或选择其他音质');
                }
                for(const type of types){
                    const wireType=resolveLxWireQuality(capabilities[source],type);
                    for(let attempt=0;attempt<=state.policy.retries&&budget.remaining>0;attempt++){
                        budget.remaining--;current();
                        noteLx('musicUrl','resolve',`task=${taskId} platform=${source} preferred=${quality} requested=${wireType} declared=${Object.keys(musicInfo._types).join(',')}`);
                        try{
                            const remaining=deadline-Date.now();if(remaining<=0)throw Error('音源取流超时');
                            const value=await active.request({source,action:'musicUrl',info:{type:wireType,musicInfo}},remaining,taskId);
                            current();if(typeof value!=='string')throw Error('音源未返回有效播放地址');
                            const remote=validateRemoteUrl(value),url=await prepareLxAudio(remote,taskId);current();
                            if(excludedUrls?.has(playbackUrlIdentity(url))||excludedUrls?.has(playbackUrlIdentity(remote)))throw Error('音频地址已失效');
                            noteLx('resolved','resolve',`task=${taskId} source=${source} negotiated=${type} wire=${wireType} verified=false`);
                            noteOnlinePlaybackOutcome({stage:'resolve',outcome:'ok',providerId:ref.providerId,mediaId:ref.mediaId,quality,kind:`lx:${source}`});
                            const resolvedTier=LX_TO_PREFERENCE[type];
                            const downgraded=isQualityDowngraded(quality,resolvedTier);
                            const fallbackReason: AudioQualityFallbackReason | undefined = downgraded
                                ? (deviceBlocksSpatial && !isSpatialLxQuality(resolvedTier) ? 'device-unsupported' : 'unsupported')
                                : undefined;
                            return {
                                provenance:{scriptId:script.id,scriptName:script.name,scriptVersion:script.version,providerId:target.kind==='online'?target.providerId:ref.providerId,mediaId:target.kind==='online'?target.mediaId:ref.mediaId},
                                playbackCandidate: candidate,
                                url,fetchedAt:Date.now(),quality:resolvedTier,
                                requestedQuality: resolvedTier, requestedQualityCode: wireType,
                                // Record requested/declared script tier truthfully, while keeping qualityVerified=false until native decoding confirms it.
                                reportedQuality:resolvedTier,
                                returnedQualityLabel:`脚本声明 ${wireType}`,
                                qualityVerified:false,
                                ...(fallbackReason?{qualityFallbackReason:fallbackReason}:{}),
                            };
                        }catch(error){current();lastError=error;noteLx('attempt',classifyLx(error),error);if(active.isClosed||Date.now()>=deadline)throw error;
                            if(['security','dns','connection','timeout','authorization','throttle','service'].includes(classifyLx(error)))throw error;}
                    }
                }
                if(exactQuality||!state.policy.autoSwitch||budget.remaining<=0||Object.keys(capabilities).filter(s=>s!=='local').every(s=>excluded.has(s)))throw lastError;
                noteLx('fallback','switch',`excluded=${[...excluded].join(',')}`);
            }
            throw lastError;
        }catch(error){
            current();
            if((error as Error)?.name==='AbortError')throw error;
            noteLx('failed',classifyLx(error),error);
            const detail=redactLx(error);
            const cause=classifyLx(error);
            throw new OnlineProviderError(cause==='throttle'?'rate-limited':cause==='authorization'?'entitlement-required':
                cause==='timeout'?'timeout':cause==='connection'||cause==='dns'?'network':
                /(?:song not found|no such song|歌曲不存在|无此歌曲)/i.test(detail)?'not-playable':'unavailable',detail,ref.providerId,undefined,undefined,undefined,{userMessage:lxUserMessage(error),stage:'lx-resolve'});
        }
    },script);
}

const cooldowns = new Map<string,{revision:string;until:number}>();
export async function resolveLxSource(song:SongResult,quality:AudioQualityPreference,scriptId?: string,
    isCurrent=()=>true,excludedUrls?:ReadonlySet<string>,exactQuality=false):Promise<OmniAudioSource|null>{
    const state=useLxSourceStore.getState();
    const scripts=scriptId ? state.scripts.filter(script=>state.extensionEnabled&&!script.disabled&&script.id===scriptId)
        : enabledLxScripts();
    const deadline=Date.now()+20000;
    const relayAttempts: NonNullable<OmniAudioSource['relayAttempts']>=[];
    let last:unknown;
    const taskId=crypto.randomUUID();
    noteLx('relay-start','resolve',`task=${taskId} applicable=${scripts.length}`);
    for(const [index,script] of scripts.entries()){
        if(!isCurrent()){
            noteLx('relay-cancel','stale',`task=${taskId}`);
            throw new DOMException('Playback changed','AbortError');
        }
        if(Date.now()>=deadline)break;
        if (Object.keys(script.capabilities).length===1&&script.capabilities.local) continue;
        const revision=lxScriptRevision(script);
        const cooldown=cooldowns.get(script.id);
        if(!scriptId&&cooldown?.revision===revision&&cooldown.until>Date.now())continue;
        const before=useLxSourceStore.getState().scriptStatus[script.id]?.state;
        if(before!=='ready')useLxSourceStore.getState().updateScriptStatus(script.id,{state:'initializing'});
        const attemptStarted=Date.now();
        noteLx('relay-attempt','resolve',`task=${taskId} script=${script.id}`);
        try {
            const source=await resolveScript(song,quality,script,index+1<scripts.length?Math.min(deadline,Date.now()+14000):deadline,
                {remaining:scripts.length>1?3:12,initMs:scripts.length>1?7000:15000},taskId,isCurrent,excludedUrls,exactQuality);
            if(source){
                noteLx('relay-success','resolve',`task=${taskId} script=${script.id} ms=${Date.now()-attemptStarted}`);
                cooldowns.delete(script.id);
                return relayAttempts.length ? {...source,relayAttempts:[...relayAttempts,{source:script.name,result:'已取得音频'}]} : source;
            }
        } catch(error) {
            if(!isCurrent()||(error as Error)?.name==='AbortError'){
                noteLx('relay-cancel','stale',`task=${taskId}`);
                throw new DOMException('Playback changed','AbortError');
            }
            last=error;
            const reason=classifyLx(error);
            const initialized=useLxSourceStore.getState().scriptStatus[script.id]?.state==='ready';
            const summary=reason==='security'?'网络安全限制':reason==='dns'?'DNS解析失败':reason==='connection'?'服务器连接失败':reason==='timeout'?'请求超时':!initialized?'初始化失败':reason==='invalid-url'?'音频地址不可用':'未能提供当前歌曲';
            relayAttempts.push({source:script.name,result:summary});
            noteLx('relay-failed',reason,`task=${taskId} script=${script.id} category=${reason} ms=${Date.now()-attemptStarted}`);
            releaseIdleLxRuntime(script.id);
            useLxSourceStore.getState().updateScriptStatus(script.id,{state:initialized?'ready':'failed',lastFailure:summary});
            if(!initialized){
                if(cooldowns.size>=32)cooldowns.delete(cooldowns.keys().next().value!);
                cooldowns.set(script.id,{revision,until:Date.now()+60_000});
            }
        }
    }
    noteLx('relay-end','resolve',`task=${taskId} result=unavailable attempts=${relayAttempts.length} deadlineReached=${Date.now()>=deadline}`);
    if(last)throw last;
    return null;
}
