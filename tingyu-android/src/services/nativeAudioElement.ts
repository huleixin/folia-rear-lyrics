import {bindOutputIdentity,publishOutputIdentity} from './playbackOutputIdentity';
import { notePlaybackTest,playbackTestUriInfo } from './playbackTestLog';
import { prepareNativeAudioSource, type NativeAudioSource } from './nativeAudioCache';
import type { NativeAudioOptions, NativeAudioPort, NativeAudioState, NativeQueueTrack, NativeQueueWindow } from '../types/nativeAudio';
import { claimNativeFormat, receiveNativeFormat, registerNativePlaybackSource, releaseNativeFormat } from './playingAudioFormat';
import { usePlaybackStore } from '../stores/usePlaybackStore';
import { getPlaybackSongKey } from '../utils/appPlaybackGuards';

// src/services/nativeAudioElement.ts
// Preserve the existing DOM media-event contract while Media3 owns fetching/decoding/output.

let blocked=false;
/** Latches out stale queued commands while the transport changes hands; only an explicit switch calls this. */
export function setNativeAudioCommandsBlocked(value:boolean){blocked=value;}
const elements=new WeakMap<HTMLMediaElement,{spectrum:Uint8Array;identity:()=>{sessionId:string;songKey:string;epoch:string};queue:(tracks:NativeQueueTrack[],window?:NativeQueueWindow)=>Promise<unknown>}>();
export const setNativeAudioQueue=(element:HTMLMediaElement,tracks:NativeQueueTrack[],window?:NativeQueueWindow)=>elements.get(element)?.queue(tracks,window);
export const nativeAudioIdentity=(element:HTMLMediaElement|null)=>element?elements.get(element)?.identity():undefined;
export const isNativeAudioElement=(element:HTMLMediaElement|null)=>!!element&&elements.has(element);
export const nativeAudioSpectrum=(element:HTMLMediaElement|null)=>element?elements.get(element)?.spectrum:null;
const abort=()=>new DOMException('Playback intent replaced','AbortError');
const adoptions=new Set<string>();
export const markNativeQueueAdoption=(key:string)=>{adoptions.clear();adoptions.add(key);};
export function attachNativeAudioElement(element:HTMLAudioElement,port:NativeAudioPort){
    const original=new Map<string,PropertyDescriptor|undefined>();
    const originalAttribute=element.getAttribute.bind(element);
    const bands={spectrum:new Uint8Array(1024)};
    let source='',track='',id='',sequence=0,lastIntent=0,position=0,duration=0,buffered=0,anchor=performance.now(),sourceAttempt:unknown;
    let paused=true,playing=false,ended=false,ready=0,volume=element.volume,muted=element.muted,disposed=false,metadata=false;
    let requestedPlaying=false,ownedId='',uncertainId='',ownedSequence=0,uncertainSequence=0;
    let lastEventRevision=-1,engineSession='',trackGeneration=-1,formatUri:string|undefined;
    const retiredSessions:string[]=[];
    let rate=1;
    let lastSample=-Infinity,seekTarget:number|null=null,seekUntil=0,announcedTrack='',refreshAnnouncement=false;
    let error:(MediaError & {nativeCode?:number})|null=null,options:NativeAudioOptions={fade:true,analysis:false,loop:false};
    let pending:{resolve:()=>void;reject:(error:unknown)=>void;timer:ReturnType<typeof setTimeout>}|null=null;
    let notifiedContinuationExhausted=false;
    const event=(name:string)=>{if(!disposed)element.dispatchEvent(new Event(name));};
    const time=()=>Math.max(0,Math.min(duration||Infinity,position+(playing&&!paused?(performance.now()-anchor)/1000*rate:0)));
    const rejectPending=(reason:unknown)=>{if(pending){clearTimeout(pending.timer);pending.reject(reason);pending=null;}};
    const onState=(value:NativeAudioState)=>{
        if(value.type==='dolby-capabilities-changed'){
            if(!disposed&&value.dolby)window.dispatchEvent(new CustomEvent('tingyu-dolby-capabilities',{detail:value.dolby}));
            return;
        }
        if(blocked||disposed||value.id!==id||(!value.external&&!value.endedBySleep&&value.type!=='decoder-offer'&&value.sequence<lastIntent))return;
        if(value.engineSessionId && value.engineSessionId!==engineSession){
            if(retiredSessions.includes(value.engineSessionId))return;
            if(engineSession)retiredSessions.push(engineSession);
            if(retiredSessions.length>4)retiredSessions.shift();
            engineSession=value.engineSessionId;lastEventRevision=-1;lastSample=-Infinity;
            receiveNativeFormat(id, track, source, undefined, null);formatUri=undefined;
        }
        if(value.eventRevision!==undefined){
            if(value.eventRevision<=lastEventRevision)return;
            lastEventRevision=value.eventRevision;
        }
        if(value.songKey===track&&value.trackGeneration!==undefined&&trackGeneration!==value.trackGeneration){trackGeneration=value.trackGeneration;publishOutputIdentity(element);}
        const reportsFormat = value.type==='audio-spec'||value.type==='state'||value.type==='snapshot'||value.type==='session-reuse'||value.type==='queue-transition'||value.type==='load';
        if (reportsFormat || value.errorCode || value.endedBySleep || (value.uri && formatUri !== value.uri)) {
            formatUri = value.uri || formatUri;
            const spec = value.songKey===track&&!value.errorCode&&!value.endedBySleep?value.audioSpec??null:null;
            receiveNativeFormat(id, track, source, formatUri, spec);
            const song=usePlaybackStore.getState().currentSong;
            if(value.playing&&value.playbackSource&&value.songKey===track&&song&&getPlaybackSongKey(song)===track){
                registerNativePlaybackSource(song,source,value.playbackSource,formatUri);
            }
        }
        if(value.type==='decoder-offer'&&!value.endedBySleep){
            // Only native can confirm that a queued fault still belongs to the audible track.
            if(value.decoderOffer!==undefined)void send('claim-compatibility',{songKey:value.songKey,offer:value.decoderOffer}).catch(()=>{});
            return;
        }
        // Native queue supervision runs on Media3's own callbacks, so these signals arrive even
        // when the UI is showing a stale track (the very case that used to starve the queue).
        // They are therefore handled before track reconciliation, and dispatched to a listener
        // that needs no React render to answer them.
        if(value.type==='queue-request'||value.type==='queue-wait'){
            window.dispatchEvent(new CustomEvent('tingyu-native-queue-request',{detail:value}));
            return;
        }
        // 原生说「这首歌我还没有时间轴」。这条事件以前**从来没有被转发过**：
        // useColorOsLyricFeed 里挂着的 tingyu-native-lyric-request 监听器因此永远不触发，
        // 后台换歌后歌词只能靠下一次 App 打开 —— 也就是"要重新打开才恢复"的那一半原因。
        if(value.type==='lyric-request'){
            window.dispatchEvent(new CustomEvent('tingyu-native-lyric-request',{detail:{songKey:value.songKey}}));
            return;
        }
        // Media3 may advance several prepared items while JS is asleep. Reconcile the
        // current native item without replaying or rewinding it when the UI catches up.
        if(value.songKey&&value.uri){
            const changed=value.songKey!==(announcedTrack||track);
            // B -> A can finish before React rebinds the element from A to B. Compare to
            // the last delivered key, not only the element key; the return must cancel B.
            const committedSong = refreshAnnouncement ? usePlaybackStore.getState().currentSong : null;
            const deliveredButNotShown = committedSong && getPlaybackSongKey(committedSong) !== value.songKey;
            if(changed||(refreshAnnouncement&&(value.songKey!==track||deliveredButNotShown))){
                announcedTrack=value.songKey;
                refreshAnnouncement=false;
                window.dispatchEvent(new CustomEvent('tingyu-native-queue-track',{detail:value}));
            }
            if(value.songKey!==track)return;
            // The song can still match after a whole shuffle cycle while JS slept.
            // Refresh just the history; do not reload its lyrics, cover or progress.
            if(value.historyKeys&&value.type==='snapshot'){
                window.dispatchEvent(new CustomEvent('tingyu-native-queue-history',{detail:value}));
            }
            refreshAnnouncement=false;
        }
        if(value.type!=='clock'&&!value.spectrum)notePlaybackTest('native-state',{type:value.type,status:value.status,playing:value.playing,paused:value.paused,position:value.position,error:value.message??''});
        if(value.spectrum){bands.spectrum.set(value.spectrum.length<=1024?value.spectrum:value.spectrum.slice(0,1024));return;}
        // 纯规格帧（onTracksChanged 触发）：规格已在上面入库，不再走媒体元素状态机。
        if(value.type==='audio-spec')return;
        const sampleAge=value.capturedAtMs===undefined?Infinity:Date.now()-value.capturedAtMs;
        const freshSample=sampleAge>=0&&sampleAge<=10000;
        if(freshSample&&value.capturedAtMs! < lastSample&&value.type!=='seeked')return;
        lastSample=freshSample?value.capturedAtMs!:-Infinity;
        const wasPlaying=playing,previousTime=time();
        // Native and WebView share the system wall clock; performance.now remains the
        // local monotonic clock between packets. Ignore missing/stale timestamps after
        // backgrounding or a wall-clock adjustment, and never advance stopped output.
        const deliveryMs=value.capturedAtMs===undefined?0:Date.now()-value.capturedAtMs;
        const deliverySec=value.playing&&!value.paused&&value.status===3&&deliveryMs>=0&&deliveryMs<=10000?deliveryMs/1000:0;
        const nextRate=Number.isFinite(value.playbackRate)&&value.playbackRate!>0?value.playbackRate!:1;
        let next=value.position+deliverySec*nextRate;
        // Old heartbeats must not undo a user seek or repeatedly recross a word boundary.
        if(seekTarget!==null){
            if(value.type==='seeked' || Math.abs(next-seekTarget)<.2 || performance.now()>seekUntil)seekTarget=null;
            else next=previousTime;
        } else if(wasPlaying&&!paused&&!value.paused&&value.type!=='seeked'
            && previousTime>next&&previousTime-next<.35)next=previousTime;
        rate=nextRate;position=next;duration=value.duration;buffered=value.buffered;anchor=performance.now();playing=value.playing;
        if(value.endedBySleep){
            const hadIntent=requestedPlaying||!paused;requestedPlaying=false;error=null;
            paused=true;playing=false;ended=false;rejectPending(new DOMException('Sleep timer stopped playback','SleepTimerExpiredError'));
            if(hadIntent)event('pause');event('timeupdate');return;
        }
        if(value.errorCode){
            const firstError=!error;
            error={code:value.errorCode>=2000&&value.errorCode<3000?2:3,message:`原生播放失败：${value.message??value.errorCode}`} as MediaError;
            error.nativeCode=value.errorCode;
            Object.assign(error,{nativeCompatibilityClaimed:value.compatibilityClaimed});
            paused=true;playing=false;ready=0;rejectPending(Error(error.message));if(firstError)event('error');return;
        }
        if(value.status===3){ready=4;if(!metadata){metadata=true;event('loadedmetadata');event('loadeddata');event('canplay');}}
        if(value.type==='seeked'){event('seeked');event('timeupdate');}
        if(value.status===4){
            if(value.awaitingNext||value.continuationUnavailable){
                // Native still owns this boundary. The normal ended handler would start a second JS advance.
                ended=false;playing=false;
                if(value.continuationUnavailable){
                    if(!paused){paused=true;event('pause');}
                    if(!notifiedContinuationExhausted){
                        notifiedContinuationExhausted=true;
                        window.dispatchEvent(new CustomEvent('tingyu-native-continuation-exhausted',{detail:{
                            skippedCount:value.continuationSkippedCount??0,
                            reason:value.continuationSkipReason??'',
                            providerId:value.continuationProvider??'',
                        }}));
                    }
                }
                else if(!value.paused){notifiedContinuationExhausted=false;paused=false;if(wasPlaying)event('waiting');}
                return;
            }
            const finished=!ended;ended=true;paused=true;playing=false;if(finished)event('ended');return;
        }
        if(value.playing&&!value.paused){
            notifiedContinuationExhausted=false;
            ended=false;
        }
        if(value.sequence>=lastIntent||value.external){
            if(value.external)requestedPlaying=!value.paused;
            const previous=paused;paused=value.paused;
            if(previous&&!paused)event('play');else if(!previous&&paused)event('pause');
        }
        if(playing&&!paused){const started=!wasPlaying||!!pending;if(pending){clearTimeout(pending.timer);pending.resolve();pending=null;}if(started)event('playing');}
        else if(!paused&&value.status===2)event('waiting');
        if(value.type==='clock')event('timeupdate');
    };
    let listener:{remove():Promise<void>}|undefined;
    const cacheLeases=new Set<NativeAudioSource>();
    let work=port.addListener('state',onState).then(value=>{listener=value;if(disposed)void value.remove();});
    const send=(action:string,data:Record<string,unknown>={})=>{
        const token=id,revision=++sequence;const started=performance.now();
        if(action!=='volume')notePlaybackTest('native-command',{action,sequence:revision,...(action==='prepare'?playbackTestUriInfo(String(data.uri??'')):{})});
        work=work.catch(()=>{}).then(async()=>{
            if(action!=='detach'&&(blocked||disposed||token!==id))throw abort();
            if(action==='play'&&paused)throw abort(); // A sleep pause/user pause can supersede a queued Play.
            let staged:NativeAudioSource|undefined;
            if(action==='prepare'){
                try { staged=await prepareNativeAudioSource(String(data.uri??''),()=>!disposed&&token===id); }
                catch(error){if(!disposed&&token===id&&String(data.uri).startsWith('blob:'))throw Object.assign(new Error('Native cache bridge unavailable'),{nativeCacheFailure:true,cause:error});throw error;}
                if(disposed||token!==id){await staged.release();throw abort();}
                cacheLeases.add(staged);
            }
            if(action==='detach'){
                const targets=[...new Set([uncertainId,ownedId].filter(Boolean))];let accepted=targets.length===0;
                for(const retiring of targets){
                    const ack=await port.command({action,id:retiring,sequence:Math.max(revision,(retiring===uncertainId?uncertainSequence:ownedSequence)+1)});
                    if(ack.accepted){accepted=true;break;}
                }
                if(!accepted)throw abort();ownedId='';uncertainId='';
                for(const lease of [...cacheLeases]){cacheLeases.delete(lease);await lease.release().catch(()=>{});}return;
            }
            if(action==='prepare'){uncertainId=token;uncertainSequence=revision;}
            const result=await port.command({action,id:token,sequence:revision,...data,...(staged?{uri:staged.uri}:{})});
            if(action!=='volume')notePlaybackTest('native-command-result',{action,accepted:result.accepted,elapsedMs:Math.round(performance.now()-started)});
            if(action==='prepare'){uncertainId='';if(result.accepted){ownedId=token;ownedSequence=revision;}}
            if(!result.accepted)throw abort();
            if(token===ownedId)ownedSequence=Math.max(ownedSequence,revision);
            if(action==='detach'||action==='prepare')for(const lease of [...cacheLeases])if(lease!==staged){cacheLeases.delete(lease);await lease.release().catch(()=>{});}
            if('state' in result&&result.state)onState(result.state as NativeAudioState);
        });
        void work.catch(error=>notePlaybackTest('native-command-failed',{action,error,elapsedMs:Math.round(performance.now()-started)}));
        return work;
    };
    bindOutputIdentity(element,()=>({sessionId:id,songKey:track,epoch:trackGeneration<0?"":`${track}#${trackGeneration}`}));
    elements.set(element,{...bands,identity:()=>({sessionId:id,songKey:track,epoch:trackGeneration<0?"":`${track}#${trackGeneration}`}),queue:(tracks,queueWindow)=>send('queue',{
        // The anchor names whose successors these are; without window metadata the element's own
        // track is the anchor, which is what a foreground call means.
        songKey:queueWindow?.anchor??track,tracks,
        continues:queueWindow?.continues??true,
        // Native only ends a session on an explicit `finished`; `unknown` keeps it waiting.
        verdict:queueWindow?.verdict??(queueWindow?.continues===false?'finished':'continues'),
        generation:queueWindow?.generation??0,invalidateResolved:queueWindow?.invalidateResolved===true,
        ...(queueWindow?.browserFallback ? { browserFallback: true } : {})})});
    /**
     * Becoming visible again is a new delivery epoch for track announcements.
     *
     * The dedupe below suppresses the duplicate `state` frames the engine emits for one
     * transition, but it used to suppress them for the whole session: a transition announced to a
     * renderer that was frozen or killed in that instant could never be announced again, so the
     * UI (and every lyric published from it) stayed on the previous song until the next boundary.
     * A new delivery epoch re-announces without forgetting which key was delivered before sleep.
     */
    const refresh=()=>{
        if(document.visibilityState!=='visible'||!id)return;
        refreshAnnouncement=true;
        void send('snapshot').catch(()=>{});
    };
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('pageshow',refresh);
    const set=(name:string,descriptor:PropertyDescriptor)=>{original.set(name,Object.getOwnPropertyDescriptor(element,name));Object.defineProperty(element,name,{configurable:true,...descriptor});};
    set('getAttribute',{value:(name:string)=>name.toLowerCase()==='src'?(source||null):originalAttribute(name)});
    set('src',{get:()=>source,set:(value:string)=>element.setAttribute('src',value)});set('currentSrc',{get:()=>source});set('duration',{get:()=>duration});set('paused',{get:()=>paused});
    set('ended',{get:()=>ended});set('error',{get:()=>error});set('readyState',{get:()=>ready});set('networkState',{get:()=>ready===4?1:2});
    set('buffered',{get:()=>({length:buffered>0?1:0,start:()=>0,end:()=>buffered})});
    set('currentTime',{get:time,set:(value:number)=>{seekTarget=Math.max(0,value);seekUntil=performance.now()+2000;position=seekTarget;anchor=performance.now();ended=false;event('seeking');void send('seek',{position:position*1000}).catch(()=>{});}});
    const updateVolume=()=>{if(id)void send('volume',{volume:muted?0:volume}).catch(()=>{});};
    set('volume',{get:()=>volume,set:(value:number)=>{const next=Math.max(0,Math.min(1,value));if(next===volume)return;volume=next;if(!muted)updateVolume();}});
    set('muted',{get:()=>muted,set:(value:boolean)=>{if(muted===value)return;muted=value;updateVolume();}});
    set('load',{value:()=>{}}); // setSource commits once; the audio bridge must not prepare it twice.
    set('pause',{value:()=>{
        requestedPlaying=false;
        const wasPaused=paused;position=time();anchor=performance.now();paused=true;playing=false;rejectPending(abort());
        lastIntent=sequence+1;if(id)void send('pause').catch(()=>{});if(!wasPaused)event('pause');
    }});
    set('play',{value:()=>{
        if(!source)return Promise.reject(new DOMException('No playback source','NotSupportedError'));
        requestedPlaying=true;
        if(playing&&!paused)return Promise.resolve();
        // Only a terminal ended event grants replay. Native refill, sleep and
        // an explicit seek leave ended false. Serialize seek before play on
        // this source so Media3 can leave STATE_ENDED and acknowledge output.
        if (ended) element.currentTime = 0;
        rejectPending(abort());error=null;paused=false;ended=false;lastIntent=sequence+1;event('play');
        const playId=id,playIntent=lastIntent;
        const failPlay=(reason:unknown)=>{
            if(id!==playId||lastIntent!==playIntent)return;
            position=time();anchor=performance.now();paused=true;playing=false;
            rejectPending(reason);lastIntent=sequence+1;void send('pause').catch(()=>{});event('pause');
        };
        const timeout=()=>{notePlaybackTest('native-play-timeout');failPlay(Error('原生播放器等待音频超时'));};
        // Staging a large offline Blob precedes Play; the decoder's 15s budget starts on command ACK.
        const result=new Promise<void>((resolve,reject)=>{pending={resolve,reject,timer:setTimeout(timeout,60000)};});
        void send('play').then(()=>{if(pending&&id===playId&&lastIntent===playIntent){clearTimeout(pending.timer);pending.timer=setTimeout(timeout,15000);}}).catch(failPlay);return result;
    }});
    return {
        setSource(uri:string,key:string,sourceMetadata:Record<string,unknown>={}){
            if(uri===source&&key===track&&sourceAttempt===sourceMetadata.playbackAttempt)return;
            sourceAttempt=sourceMetadata.playbackAttempt;
            if(!uri&&id)void send('detach').catch(()=>{});
            releaseNativeFormat(id);
            rejectPending(abort());source=uri;track=key;id=uri?crypto.randomUUID():'';sequence=0;lastIntent=0;lastEventRevision=-1;
            formatUri=undefined;trackGeneration=-1;announcedTrack='';refreshAnnouncement=false;publishOutputIdentity(element);
            if(id)claimNativeFormat(id);
            requestedPlaying=false;notifiedContinuationExhausted=false;
            position=0;duration=0;buffered=0;lastSample=-Infinity;seekTarget=null;anchor=performance.now();paused=true;playing=false;ended=false;error=null;ready=1;metadata=false;bands.spectrum.fill(0);
            event('loadstart');if(!uri)return;
            const preparing=id;
            const {playbackAttempt:_attempt,...nativeMetadata}=sourceMetadata;
            const allowSimultaneous = typeof localStorage !== 'undefined' && localStorage.getItem('folia_allow_simultaneous_playback') === 'true';
            void send('prepare',{...nativeMetadata,uri,songKey:key,adopt:adoptions.delete(key),volume:muted?0:volume,allowSimultaneous,...options}).catch(reason=>{
                if(disposed||preparing!==id)return;releaseNativeFormat(id);error=Object.assign({code:4,message:String(reason)} as MediaError,{nativeCacheFailure:(reason as {nativeCacheFailure?:boolean})?.nativeCacheFailure});rejectPending(reason);event('error');
            });
        },
        configure(next:NativeAudioOptions){options=next;if(id)void send('configure',next).catch(()=>{});},
        snapshot:()=>({position:time(),paused,source,track,volume,muted,requestedPlaying}),
        dispose(){
            if(disposed)return Promise.resolve();disposed=true;releaseNativeFormat(id);rejectPending(abort());elements.delete(element);bindOutputIdentity(element);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('pageshow',refresh);
            for(const [name,descriptor] of original){if(descriptor)Object.defineProperty(element,name,descriptor);else delete (element as unknown as Record<string,unknown>)[name];}
            element.volume=volume;element.muted=muted;
            const stop=(id||ownedId||uncertainId)?send('detach'):work.catch(()=>{});
            return stop.finally(()=>listener?.remove().catch(()=>{}));
        },
    };
}
