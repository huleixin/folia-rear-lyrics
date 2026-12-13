import React, {useEffect,useRef,useSyncExternalStore} from 'react';
import {readStandbyPart, standbyPlayback, standbyReport, standbyVisible} from './transport';
import {singleAnimation} from './standbyAnimation';

export type Wallpaper = {id:string;kind:'video'|'animation'|'photo';mime:string;duration:number;width:number;height:number;loop:boolean;x:number;y:number;zoom:number;revision?:string};
export const defaultWallpaper:Wallpaper={id:'default',kind:'video',mime:'video/mp4',duration:6000,width:900,height:600,x:.5,y:.5,zoom:1,loop:true};
let selected:Wallpaper|null=null, identity='';
const subscribers=new Set<()=>void>();
export function selectWallpaper(value:Wallpaper|null){
    const key=JSON.stringify(value);
    if(key===identity)return;
    identity=key;selected=value;for(const update of subscribers)update();
}
function subscribe(update:()=>void){subscribers.add(update);return ()=>{subscribers.delete(update);};}
export const useWallpaper=()=>useSyncExternalStore(subscribe,()=>selected);
type Surface={
    play:(url:string,kind:Wallpaper['kind'],failed:(reason:string)=>void)=>void;
    failMotion:(reason:string)=>void;
    hasVideoProgress:()=>boolean;
    setPlayback:(aod:boolean,running:boolean)=>void;
    destroy:()=>void;
};
type Part='poster'|'motion'|'fallback';

export function StandbyWallpaper({spec}:{spec:Wallpaper}){
    const root=useRef<HTMLDivElement>(null);
    useEffect(()=>{
        const host=root.current;
        if(!host)return;
        let cancelled=false, loading=false, started=false, fallback=false, failures=0;
        let videoStartedAt=0;
        let surface:Surface|undefined;
        const urls:string[]=[];
        const wanted=()=>!cancelled && standbyPlayback().running;
        const publishReady=(ready:boolean)=>{
            try {
                (window as any).maml?.putInt('webStandbyReady',Number(ready));
                (window as any).maml?.doAction('standbyState');
            } catch {}
        };
        async function source(part:Part){
            if(spec.id==='default' && part!=='fallback')return './standby/night-island.'+(part==='poster'?'jpg':'mp4');
            const raw=await readStandbyPart(spec.id,part,wanted,spec.revision);
            if(!wanted() || !raw)return null;
            const mime=part==='poster'?'image/jpeg':part==='fallback'?'image/webp':spec.mime;
            const animated=part==='fallback'||part==='motion'&&spec.kind==='animation';
            const body=animated&&!spec.loop?singleAnimation(raw,mime):raw;
            const url=URL.createObjectURL(new Blob([body],{type:mime}));
            urls.push(url);
            return url;
        }
        function failed(reason:string){
            const retryAsImage=spec.kind==='video' && !fallback;
            publishReady(false);
            standbyReport('decode-error',retryAsImage?'video':spec.kind,reason);
            if(retryAsImage){
                fallback=true;started=false;failures=0;
                syncPlayback();
            }
        }
        async function paint(){
            let part:Part='poster';
            try {
                if(!surface){
                    const poster=await source('poster');
                    if(!wanted() || !poster)return;
                    surface=new (window as any).StandbySurface(host,spec,poster,false,()=>{
                        standbyReport('first-frame',fallback?'fallback':spec.kind);
                        publishReady(true);
                        if (wanted()) standbyVisible(spec.revision);
                    },()=>{
                        if(spec.kind==='photo' && wanted()) {
                            publishReady(true);
                            standbyVisible(spec.revision);
                        }
                    }) as Surface;
                }
                if(spec.kind==='photo'){started=true;return;}
                part=fallback?'fallback':'motion';
                const clip=await source(part);
                if(!wanted() || !clip)return;
                started=true;
                if(!fallback && spec.kind==='video')videoStartedAt=performance.now();
                surface.play(clip,fallback?'animation':spec.kind,failed);
            }catch(error){
                if(wanted()){
                    failures++;
                    standbyReport('transfer-error',part,String((error as Error)?.message||'transfer').slice(0,80));
                }
            }finally{loading=false;}
        }
        function syncPlayback(){
            const {aod,running}=standbyPlayback();
            surface?.setPlayback(aod,running);
            if(running&&started&&!fallback&&videoStartedAt>0&&
                performance.now()-videoStartedAt>=5000&&!surface?.hasVideoProgress()){
                surface?.failMotion('no-frame-progress');
            }
            if(!cancelled&&running&&!loading&&!started&&failures<2){
                loading=true;
                void paint();
            }
        }
        // MAML may stop React commits at the power edge while JS can still retire its resources.
        const retire=()=>{
            if(cancelled)return;
            cancelled=true;
            publishReady(false);
            surface?.destroy();
            surface=undefined;
            urls.forEach(url=>URL.revokeObjectURL(url));
        };
        const detach=subscribe(()=>{if(selected!==spec)retire();});
        window.addEventListener('theme-standby-power',syncPlayback);
        syncPlayback();
        return ()=>{window.removeEventListener('theme-standby-power',syncPlayback);detach();retire();};
    },[spec]);
    return <div id="theme-standby" ref={root} style={{width:'100%',height:'100%'}}/>;
}
