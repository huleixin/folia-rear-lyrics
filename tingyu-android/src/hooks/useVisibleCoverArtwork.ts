import {useEffect,useRef,useState} from 'react';
import type {SongResult} from '../types';
import {getPlaybackSongKey} from '../utils/appPlaybackGuards';
import {getSongCoverUrl} from '../services/onlineMusic/songMetadata';
import {coverForScene,describeCoverUrl,type CoverScene} from '../utils/coverUrl';
import {toSafeRemoteUrl} from '../utils/appPlaybackHelpers';
import {diagnosticEvent} from '../services/diagnostics/diagnosticLog';

type Dimensions={width:number;height:number};
const ready=new Map<string,Dimensions>(),inflight=new Map<string,Promise<Dimensions|null>>();
const queue:(()=>void)[]=[];
let activeLoads=0;
const pump=()=>{while(activeLoads<2&&queue.length){activeLoads++;queue.shift()!();}};
// Only visible high-detail consumers call this, not list, next-track or backdrop prefetch.
export const prepareVisibleCover=(url:string):Promise<Dimensions|null>=>{
    const hit=ready.get(url);if(hit){ready.delete(url);ready.set(url,hit);return Promise.resolve(hit);}
    const pending=inflight.get(url);if(pending)return pending;
    if(queue.length>=8||typeof Image==='undefined')return Promise.resolve(null);
    const task=new Promise<Dimensions|null>(resolve=>queue.push(()=>{
        const image=new Image();image.decoding='async';
        let settled=false;
        const finish=(result:Dimensions|null)=>{
            if(settled)return;settled=true;clearTimeout(timer);image.onload=image.onerror=null;
            if(!result)image.removeAttribute('src');
            if(result){ready.set(url,result);while(ready.size>24)ready.delete(ready.keys().next().value!);}
            activeLoads--;resolve(result);pump();
        };
        const timer=setTimeout(()=>finish(null),8000);
        image.onload=()=>finish(image.naturalWidth>0&&image.naturalHeight>0?{width:image.naturalWidth,height:image.naturalHeight}:null);
        image.onerror=()=>finish(null);image.src=url;
        if(image.complete&&image.naturalWidth>0)image.onload?.(new Event('load'));
    }));inflight.set(url,task);void task.finally(()=>{if(inflight.get(url)===task)inflight.delete(url)});pump();return task;
};
export function useVisibleCoverArtwork(fallback:string|null|undefined,song:SongResult|null|undefined,active:boolean,scene:CoverScene):string|null {
    const key=song?getPlaybackSongKey(song):'';
    const metadata=toSafeRemoteUrl(getSongCoverUrl(song))||'';
    const last=useRef<{key:string;fallback:string|null|undefined}>({key,fallback});
    const repeatingOtherSong=last.current.key!==key&&!!fallback&&last.current.fallback===fallback&&fallback!==metadata;
    // An asynchronous cached-cover store write from the preceding track is not a valid placeholder.
    const preview=(!repeatingOtherSong?fallback:null)||coverForScene(metadata,'home');
    const original=coverForScene(metadata||(!repeatingOtherSong?fallback:null),scene);
    if(!repeatingOtherSong)last.current={key,fallback};
    const provider=describeCoverUrl(metadata)?.provider;
    const canUpgrade=!!provider&&provider!=='other';
    const [result,setResult]=useState<{key:string;url:string}|null>(null);
    useEffect(()=>{
        if(!active||!key||!canUpgrade||!original||original===preview)return;
        let live=true;const started=performance.now(),cacheHit=ready.has(original);
        void prepareVisibleCover(original).then(dim=>{
            if(!live)return;
            diagnosticEvent('perf','info','cover-upgrade',{scene,cacheHit,width:dim?.width??0,height:dim?.height??0,
                upgraded:Boolean(dim),elapsedMs:Math.round(performance.now()-started)});
            if(dim)setResult({key,url:original});
        });
        return()=>{live=false};
    },[active,key,canUpgrade,original,preview,scene]);
    return active&&result?.key===key&&result.url===original?result.url:preview||null;
}
