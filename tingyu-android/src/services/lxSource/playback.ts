import type { SongResult } from '../../types';
import { OnlineProviderError, type AudioQualityPreference, type OmniAudioSource } from '../../types/onlineMusic';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { noteOnlinePlaybackOutcome } from '../../utils/onlinePlaybackDiagnostics';
import { useLxSourceStore } from '../../stores/useLxSourceStore';
import { lxQualityAttempts, lxScriptRevision, LX_QUALITIES, validateRemoteUrl } from './contract';
import { prepareLxAudio } from './media';
import { enabledLxScripts } from './selection';
import type { LxScript } from './contract';
import { lxPlatformFor } from './selection';
import { matchLxCatalogSong } from './catalogMatch';
import { buildLxMusicInfo } from './musicInfo';
import { withLxRuntime, waitForLxReady, releaseIdleLxRuntime } from './session';
import { classifyLx, noteLx, redactLx, lxUserMessage } from './diagnostics';
import { playbackUrlIdentity } from '../onlineMusic/playbackFallback';

// src/services/lxSource/playback.ts
async function resolveScript(song:SongResult,quality:AudioQualityPreference,script:LxScript,deadline:number,budget:{remaining:number},
    isCurrent:()=>boolean,excludedUrls?:ReadonlySet<string>):Promise<OmniAudioSource|null>{
    const ref=getPlaybackSourceRef(song);
    if(ref.kind!=='online')return null;
    return withLxRuntime(async(active,state,assertRevision)=>{
        const current=()=>{assertRevision();if(!isCurrent())throw new DOMException('Playback changed','AbortError');};
        try{
            const declared=await waitForLxReady(active,Math.min(15000,deadline-Date.now()));current();
            useLxSourceStore.getState().updateScriptStatus(script.id,{state:'ready'});
            if(!Object.keys(declared).some(source=>source!=='local'))return null;
            const preferred=state.policy.preferredSource;
            if(preferred&&!declared[preferred])throw Error('所选音源不支持默认播放来源，请选择其他来源');
            const capabilities=preferred&&!state.policy.autoSwitch?{[preferred]:declared[preferred]}:declared;

            const excluded=new Set<string>();let lastError:unknown=Error('音源不支持此歌曲平台');
            for(let platformAttempt=0;platformAttempt<5;platformAttempt++){
                if(Date.now()>=deadline)throw Error('音源取流超时');
                const candidate=await matchLxCatalogSong(song,capabilities,new Set(excluded),state.policy.priority,state.policy.preferredSource,deadline);current();
                const target=getPlaybackSourceRef(candidate),source=target.kind==='online'?lxPlatformFor(target.providerId):undefined;
                if(!source||excluded.has(source)||!capabilities[source])throw Error('所选音源不支持此歌曲平台');
                excluded.add(source);
                const types=lxQualityAttempts(quality,capabilities[source].qualitys,state.policy.autoDowngrade);
                if(!types.length)lastError=Error('音源不支持所选音质，请开启自动降级或选择其他音质');
                for(const type of types){
                    for(let attempt=0;attempt<=state.policy.retries&&budget.remaining>0;attempt++){
                        budget.remaining--;current();
                        try{
                            const remaining=deadline-Date.now();if(remaining<=0)throw Error('音源取流超时');
                            const value=await active.request({source,action:'musicUrl',info:{type,musicInfo:buildLxMusicInfo(candidate,source,capabilities[source])}},Math.min(15000,remaining));
                            current();if(typeof value!=='string')throw Error('音源未返回有效播放地址');
                            const remote=validateRemoteUrl(value),url=await prepareLxAudio(remote);current();
                            if(excludedUrls?.has(playbackUrlIdentity(url))||excludedUrls?.has(playbackUrlIdentity(remote)))throw Error('音频地址已失效');
                            noteLx('resolved','resolve',`source=${source} negotiated=${type} verified=false`);
                            noteOnlinePlaybackOutcome({stage:'resolve',outcome:'ok',providerId:ref.providerId,mediaId:ref.mediaId,quality,kind:`lx:${source}`});
                            const resolvedTier=(['standard','high','lossless','hires'] as const)[LX_QUALITIES.indexOf(type)];
                            const requestedTier=(['standard','high','lossless','hires'] as const)[Math.min(3,Math.max(0,['standard','high','lossless','hires'].indexOf(quality)<0?3:['standard','high','lossless','hires'].indexOf(quality)))];
                            const downgraded=LX_QUALITIES.indexOf(type)<['standard','high','lossless','hires'].indexOf(requestedTier);
                            return {
                                provenance:{scriptId:script.id,scriptName:script.name,scriptVersion:script.version,providerId:target.kind==='online'?target.providerId:ref.providerId,mediaId:target.kind==='online'?target.mediaId:ref.mediaId},
                                playbackCandidate: candidate,
                                url,fetchedAt:Date.now(),quality:resolvedTier,
                                // flac24bit 只是请求档位，未经过原生音轨解码确认前不直接标为已确认的 Hi-Res
                                reportedQuality:resolvedTier==='hires'?undefined:resolvedTier,
                                qualityVerified:false,
                                ...(downgraded?{qualityFallbackReason:'unsupported' as const}:{}),
                            };
                        }catch(error){current();lastError=error;noteLx('attempt',classifyLx(error),error);if(active.isClosed)throw error;}
                    }
                }
                if(!state.policy.autoSwitch||budget.remaining<=0||Object.keys(capabilities).filter(s=>s!=='local').every(s=>excluded.has(s)))throw lastError;
                noteLx('fallback','switch',`excluded=${[...excluded].join(',')}`);
            }
            throw lastError;
        }catch(error){
            if((error as Error)?.name==='AbortError')throw error;
            noteLx('failed',classifyLx(error),error);
            const detail=redactLx(error);
            throw new OnlineProviderError('unavailable',detail,ref.providerId,undefined,undefined,undefined,{userMessage:lxUserMessage(error)});
        }
    },script);
}

const cooldowns = new Map<string,{revision:string;until:number}>();
export async function resolveLxSource(song:SongResult,quality:AudioQualityPreference,scriptId?: string,
    isCurrent=()=>true,excludedUrls?:ReadonlySet<string>):Promise<OmniAudioSource|null>{
    const state=useLxSourceStore.getState();
    const scripts=scriptId ? state.scripts.filter(script=>state.extensionEnabled&&!script.disabled&&script.id===scriptId)
        : enabledLxScripts();
    const deadline=Date.now()+20000;
    const relayAttempts: NonNullable<OmniAudioSource['relayAttempts']>=[];
    let last:unknown;
    const taskId=crypto.randomUUID();
    noteLx('relay-start','resolve',`task=${taskId} applicable=${scripts.length}`);
    for(const script of scripts){
        if(!isCurrent())throw new DOMException('Playback changed','AbortError');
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
            const source=await resolveScript(song,quality,script,scripts.length>1?Math.min(deadline,Date.now()+7000):deadline,
                {remaining:scripts.length>1?3:12},isCurrent,excludedUrls);
            if(source){
                noteLx('relay-success','resolve',`task=${taskId} script=${script.id} ms=${Date.now()-attemptStarted}`);
                cooldowns.delete(script.id);
                return relayAttempts.length ? {...source,relayAttempts:[...relayAttempts,{source:script.name,result:'已取得音频'}]} : source;
            }
        } catch(error) {
            if((error as Error)?.name==='AbortError')throw error;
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
