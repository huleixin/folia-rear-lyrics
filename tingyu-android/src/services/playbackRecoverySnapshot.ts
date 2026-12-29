import { isCapacitorAndroid } from '../platform/runtime';
import { getTingyuPlayback } from '../platform/tingyuPlayback';
import { getPlaybackSongKey, isStagePlaybackSong, normalizePlaybackSongSource } from '../utils/appPlaybackGuards';
import type { SongResult } from '../types';

// src/services/playbackRecoverySnapshot.ts
export interface QueueSnapshot {
    v: 1; capturedAt?:number; queue: Array<{songKey:string;song:SongResult}>; order:string[];
    loopMode?:'off'|'all'|'one'; currentKey:string; positionMs:number; mode:'off'|'all'|'one'|'shuffle'; origin:unknown; cleared:boolean;
}
export interface RecoveryReply {
    status:string; revision:number; snapshot?:QueueSnapshot;
    live?:{songKey:string;uri:string;position:number;paused:boolean;duration:number};
    liveTrack?:Record<string,unknown>; liveMode?:string; liveLoopAll?:boolean;
    paged?:{total:number;epoch:number};
}
interface RecoveryPage extends Pick<RecoveryReply,'live'|'liveTrack'|'liveMode'|'liveLoopAll'> {
    epoch:number; total:number; offset:number;
    rows:QueueSnapshot['queue']; order:string[];
}
type RecoveryPageWrite =
    | {action:'begin';header:Omit<QueueSnapshot,'queue'|'order'>;total:number;revision:number}
    | {action:'append';token:string;offset:number;rows:QueueSnapshot['queue'];order:string[]}
    | {action:'commit'|'abort';token:string};
interface Bridge {
    readPlaybackRecovery(o?:{paged:boolean}):Promise<RecoveryReply>;
    readPlaybackRecoveryPage(o:{epoch:number;offset:number}):Promise<RecoveryPage>;
    savePlaybackRecovery(o:{snapshot:QueueSnapshot;revision:number}):Promise<{revision:number}>;
    savePlaybackRecoveryPage(o:RecoveryPageWrite):Promise<{revision:number;token?:string}>;
    checkpointPlaybackRecovery(o:{songKey:string;positionMs:number;mode:string}):Promise<void>;
}
let ready=false,revision=0;
let baseline:{queue:SongResult[];key:string;mode:string}|null=null;
let serial:Promise<unknown>=Promise.resolve();
let savedSignature='',request=0;
let restoredOrigin:{keys:Set<string>;origin:unknown}|null=null;
export const recoveryOrigin=(key:string):unknown=>restoredOrigin?.keys.has(key)?restoredOrigin.origin:null;
export const recoveryReady=()=>!isCapacitorAndroid()||ready;
export const finishRecovery=(reply:RecoveryReply)=>{revision=reply.revision;ready=true;
    restoredOrigin=reply.snapshot?{keys:new Set(reply.snapshot.queue.map(row=>row.songKey)),origin:reply.snapshot.origin}:null;
    if(typeof window!=='undefined')window.dispatchEvent(new Event('tingyu-playback-recovery-ready'));};
export const holdLiveQueue=(queue:SongResult[],key:string,mode:string)=>{baseline={queue,key,mode};};
export const keepLiveQueue=(queue:SongResult[],key:string,mode:string)=>{
    if(!baseline)return false;
    if(baseline.queue===queue&&baseline.key===key&&baseline.mode===mode)return true;
    baseline=null;return false;
};
// Bound the size of each JS/native message, not the number of logical tracks. The
// native store still enforces its total byte budget, and a partial transfer can
// never become the visible queue or replace the last good on-disk snapshot.
const PAGE_BYTES = 240 * 1024;
const SMALL_SNAPSHOT_BYTES = 128 * 1024;
const PAGE_ROWS = 128;
const utf8Bytes=(text:string)=>new TextEncoder().encode(text).length;

const readCompleteSnapshot=async(native:Bridge):Promise<RecoveryReply>=>{
    const reply=await native.readPlaybackRecovery({paged:true});
    if(!reply?.paged||!reply.snapshot||(reply.status==='stopped'&&!reply.live))return reply;
    const {total,epoch}=reply.paged;
    if(!Number.isSafeInteger(total)||total<0)throw Error('Invalid recovery page count');
    const rows:QueueSnapshot['queue']=[],order:string[]=[];
    let live:Pick<RecoveryReply,'live'|'liveTrack'|'liveMode'|'liveLoopAll'>=reply;
    while(rows.length<total){
        const page=await native.readPlaybackRecoveryPage({epoch,offset:rows.length});
        if(page.epoch!==epoch||page.total!==total||page.offset!==rows.length
            ||!Array.isArray(page.rows)||!Array.isArray(page.order)||!page.rows.length
            ||page.rows.length!==page.order.length||rows.length+page.rows.length>total)
            throw Error('Recovery page changed during read');
        rows.push(...page.rows);order.push(...page.order);
        // Playback may advance while the pages are being transported; prefer
        // the latest native song/clock rather than the initial header's cursor.
        live=page;
    }
    return {...reply,live:live.live,liveTrack:live.liveTrack,liveMode:live.liveMode,liveLoopAll:live.liveLoopAll,
        snapshot:{...reply.snapshot,queue:rows,order}};
};
export const readPlaybackRecovery=async():Promise<RecoveryReply|null>=>{
    if(!isCapacitorAndroid())return null;
    const native=getTingyuPlayback<Bridge>();
    try{return await readCompleteSnapshot(native);}
    catch{return await readCompleteSnapshot(native);} // one restart if an atomic save/order change invalidated pages
};

/** Keep identity and stable metadata; exclude transport URLs, credentials and bloated payloads to prevent Capacitor bridge OOM. */
export const sanitizeRecoverySong=(song:SongResult):SongResult=>{
    song=normalizePlaybackSongSource(song);
    const fields=['id','name','artists','artist','album','durationMs','sourceRef','localRef','isLocal','isNavidrome','qqMid','hash','sourceType','t'];
    const clean=(value:unknown, depth=0):unknown=>{
        if(depth>4)return undefined;
        if(Array.isArray(value))return value.slice(0,20).map(item=>clean(item,depth+1)).filter(v=>v!==undefined);
        if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key])=>
            !/^(url|uri|audioSrc|audioUrl|streamUrl|playUrl|playbackUrl|downloadUrl|cookie|token|password|authorization|lyrics|rawLyric|translationLyric|matchedLyrics|lrc|onlineLyricsState|catalogAudioSpecs|catalogAccess|privilege|ar|al|mv|fee)$/i.test(key)
        ).map(([key,v])=>[key,clean(v,depth+1)]).filter(([,v])=>v!==undefined));
        return value;
    };
    return clean(Object.fromEntries(fields.filter(key=>key in song).map(key=>[key,(song as unknown as Record<string,unknown>)[key]]))) as SongResult;
};
export const createQueueSnapshot=(song:SongResult|null,queue:SongResult[],mode:QueueSnapshot['mode'],order:string[],positionMs=0,origin:unknown=null,loopMode:'off'|'all'|'one'=mode==='shuffle'?'all':mode):QueueSnapshot=>{
    const seen=new Set<string>();
    const allRows=queue.filter(item=>!isStagePlaybackSong(item)).flatMap(item=>{
        const key=getPlaybackSongKey(item);if(!key||seen.has(key))return[];seen.add(key);
        return[{songKey:key,song:sanitizeRecoverySong(item)}];
    });
    const currentKey=song?getPlaybackSongKey(song):'';
    const cleared=allRows.length===0||!song;
    if(!cleared&&!seen.has(currentKey)){allRows.unshift({songKey:currentKey,song:sanitizeRecoverySong(song!)});seen.add(currentKey);}
    const ordered=[...new Set([...order,...allRows.map(row=>row.songKey)])].filter(key=>seen.has(key));
    return{v:1,loopMode,queue:cleared?[]:allRows,order:cleared?[]:ordered,currentKey:cleared?'':currentKey,
        positionMs:Number.isFinite(positionMs)?Math.max(0,Math.round(positionMs)):0,mode,origin,cleared};
};
const saveCompleteSnapshot=async(native:Bridge,snapshot:QueueSnapshot,expected:number,isCurrent:()=>boolean)=>{
    if(snapshot.queue.length<=PAGE_ROWS&&utf8Bytes(JSON.stringify(snapshot))<=SMALL_SNAPSHOT_BYTES)
        return native.savePlaybackRecovery({snapshot,revision:expected});
    const {queue,order,...header}=snapshot;
    const begin=await native.savePlaybackRecoveryPage({action:'begin',header,total:queue.length,revision:expected});
    const token=begin.token;
    if(!token)throw Error('Recovery transfer unavailable');
    try{
        for(let offset=0;offset<queue.length;){
            if(!isCurrent())return null;
            const start=offset;
            let bytes=0;
            while(offset<queue.length&&offset-start<PAGE_ROWS){
                const size=utf8Bytes(JSON.stringify(queue[offset]))+utf8Bytes(JSON.stringify(order[offset]))+8;
                if(size>PAGE_BYTES)throw Error('Recovery track metadata exceeds bridge budget');
                if(offset>start&&bytes+size>PAGE_BYTES)break;
                bytes+=size;offset++;
            }
            await native.savePlaybackRecoveryPage({action:'append',token,offset:start,
                rows:queue.slice(start,offset),order:order.slice(start,offset)});
        }
        if(!isCurrent())return null;
        return await native.savePlaybackRecoveryPage({action:'commit',token});
    }finally{
        // Also covers a newer user intent, a failed append or a failed commit.
        await native.savePlaybackRecoveryPage({action:'abort',token}).catch(()=>{});
    }
};
export const saveRecoverySnapshot=(snapshot:QueueSnapshot):Promise<unknown>=>{
    if(!isCapacitorAndroid()||!ready)return Promise.resolve();
    // No position in this signature: clock checkpoints never serialize the full queue.
    const signature=JSON.stringify({...snapshot,positionMs:0,capturedAt:0}),ticket=++request;
    serial=serial.catch(()=>{}).then(async()=>{
        if(ticket!==request||signature===savedSignature)return;
        const native=getTingyuPlayback<Bridge>();
        try{const result=await saveCompleteSnapshot(native,{...snapshot,capturedAt:Date.now()},revision,()=>ticket===request);
            if(result){revision=result.revision;savedSignature=signature;}}
        catch{const current=await native.readPlaybackRecovery({paged:true});revision=current.revision;throw Error('Queue save rejected; retained last valid native session');}
    });
    return serial;
};
export const checkpointRecovery=(songKey:string,positionMs:number,mode:string):Promise<void>=>{
    if(!recoveryReady()||!isCapacitorAndroid())return Promise.resolve();
    const ticket=request;
    // Browser-compatible playback may advance during a large staged save.
    // Its cursor belongs to that committed queue (never to an older revision).
    return serial.catch(()=>{}).then(()=>{
        if(ticket!==request)return;
        return getTingyuPlayback<Bridge>().checkpointPlaybackRecovery({songKey,positionMs,mode});
    });
};
