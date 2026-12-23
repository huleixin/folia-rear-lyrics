import React,{useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import type {VisualizerSharedProps} from '../definition';
import fontUrl from './sweet-fixed-font.woff2?url';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../utils/fontStacks';
import {getDevicePerformanceTier,getStageRenderScale,subscribeStageQuality} from '../../../utils/stageQualityRuntime';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../utils/stageSurfaceFrame';
import {resolveRearWorkshopContentForViewport} from './rearWorkshopLayout';
import {makeStageContext,projectLyrics,projectAudio,NO_AUDIO} from './stageContext';
import {StageRuntime,type StageSize} from './stageRuntime';
import {createSweetRenderer,type SweetSettings} from './SweetLyricsRenderer.mjs';

type FixedProps=VisualizerSharedProps & {enabled:boolean;trackInstance:string;target:'front'|'rear';duration?:number;surfaceRequest?:number;onSurfaceReady?:()=>void;onSurfaceError?:()=>void};
type FontAsset={sha256:string;size:number};
let instanceCount=0;
const MODE='workshop-sweet-lyrics-fixed';
const ASSET=Object.freeze({sha256:'325bce3f530ffcccdfe672b5a9aede2cd9554b67a0867b93d5bf99278f96f3b4',size:1119336});
const FIXED_SETTINGS=Object.freeze({heartCount:8,density:1.2,stageLight:'on',textScale:1,bounce:.75,decor:'on',nextLine:'on'} as const);
const number=(x:unknown,min:number,max:number,step:number,fallback:number)=>
    typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max&&
    Math.abs((x-min)/step-Math.round((x-min)/step))<1e-6?x:fallback;
export function sweetSettings(input:unknown):SweetSettings {
    const p=input&&typeof input==='object'?input as Record<string,unknown>:{};
    return {
        heartCount:number(p.heartCount,6,12,1,8),
        density:number(p.density,.3,2.5,.1,1.2),
        stageLight:p.stageLight==='off'?'off':'on',
        textScale:number(p.textScale,.7,1.6,.05,1),
        bounce:number(p.bounce,0,1,.05,.75),
        decor:p.decor==='off'?'off':'on',
        nextLine:p.nextLine==='off'?'off':'on',
    };
}
async function verifyFontBytes(buffer:ArrayBuffer,asset:FontAsset):Promise<boolean>{
    if(buffer.byteLength!==asset.size)return false;
    const data=new Uint8Array(buffer);
    if(data[0]!==0x77||data[1]!==0x4f||data[2]!==0x46||data[3]!==0x32)return false;
    // Native already checks exact signed bytes; JS additionally rejects corrupted transfer.
    if(!globalThis.crypto?.subtle)return false;
    const digest=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',buffer));
    return [...digest].map(x=>x.toString(16).padStart(2,'0')).join('')===asset.sha256;
}
const FixedRenderer=React.memo(function FixedSweetLyricsStage(props:FixedProps){
    const canvas=useRef<HTMLCanvasElement>(null),runtime=useRef<StageRuntime|null>(null),latest=useRef(props),ready=useRef<unknown>(null);
    latest.current=props;
    const lyrics=useMemo(()=>projectLyrics(props.lines),[props.lines]);
    const theme=props.theme;
    const context=useMemo(()=>makeStageContext({
        target:props.target,instance:props.trackInstance,title:props.songTitle,artist:props.songArtist,duration:props.duration,lyrics,
        fontFamily:resolveThemeFontStack(theme),fontWeight:resolveThemeFontWeight(theme,600),
        lyricsScale:props.lyricsFontScale,subtitleScale:props.subtitleFontScale,transparent:props.background?.transparent===true,
        showText:props.showText!==false,showTranslation:props.showSubtitleTranslation!==false&&!props.hideTranslationSubtitle,
        subtitleContentMode:props.subtitleContentMode,staticMode:props.staticMode===true,quality:getDevicePerformanceTier()==='low'?'low':'normal',
        theme:{primary:theme.primaryColor,accent:theme.accentColor,background:theme.backgroundColor},
    }),[props.target,props.trackInstance,props.songTitle,props.songArtist,props.duration,lyrics,theme,props.lyricsFontScale,props.subtitleFontScale,props.background?.transparent,props.showText,props.showSubtitleTranslation,props.hideTranslationSubtitle,props.subtitleContentMode,props.staticMode]);
    const resizeCurrent=useRef<(()=>void)|null>(null);
    const currentContext=useRef(context);currentContext.current=context;
    const asset=ASSET;
    const assetSha=asset?.sha256??'';
    useLayoutEffect(()=>{
        const surface=canvas.current;
        if(!surface){latest.current.onSurfaceError?.();return;}
        let disposed=false;
        let face:FontFace|null=null;
        let painter:ReturnType<typeof createSweetRenderer>|null=null;
        let releaseRuntime=()=>{};
        let cancelReady:(()=>void)|undefined;
        const fontName='TingyuSweet_'+(++instanceCount);
        const enabled=()=>latest.current.enabled&&!document.hidden;
        const abort=new AbortController();
        const init=async()=>{
            // Ordinary local asset transport only. The native verified selection gate (outside this
            // isolated ordinary renderer) must own actual availability. No package/remote URL.
            const url=new URL(fontUrl,window.location.href);if(url.origin!==window.location.origin||url.protocol!=='https:'||url.username||url.password)throw Error('sweet_font_origin');
            const response=await fetch(url.href,{signal:abort.signal,redirect:'error',credentials:'omit'});
            if(!response.ok)throw Error('sweet_font_fetch');
            const bytes=await response.arrayBuffer();
            if(disposed)return;
            if(!bytes||bytes.byteLength!==asset.size||!(await verifyFontBytes(bytes,asset)))throw Error('sweet_font_integrity');
            if(disposed)return;
            if(typeof FontFace!=='function'||!document.fonts)throw Error('sweet_font_unsupported');
            const localFace=new FontFace(fontName,bytes);
            await localFace.load();
            if(disposed)return;
            document.fonts.add(localFace);face=localFace;
            painter=createSweetRenderer(surface,()=>document.createElement('canvas'));
            let lastSpectrum=-Infinity, spectrumTrack=latest.current.trackInstance;
            const driver=new StageRuntime(currentContext.current,{
                enabled,continuous:()=>false,
                schedule:requestVisualizerAnimationFrame,cancel:cancelVisualizerAnimationFrame,
                sample(){
                    const p=latest.current;
                    if(p.trackInstance!==spectrumTrack){spectrumTrack=p.trackInstance;lastSpectrum=-Infinity;}
                    const available=!p.paused&&!p.staticMode&&performance.now()-lastSpectrum<1000&&(p.audioBands.spectrum?.get()?.length??0)>0;
                    return {time:p.currentTime.get(),paused:p.paused===true,audio:available?projectAudio(true,p.audioPower.get(),{
                        bass:p.audioBands.bass.get(),lowMid:p.audioBands.lowMid.get(),mid:p.audioBands.mid.get(),vocal:p.audioBands.vocal.get(),treble:p.audioBands.treble.get()
                    }):NO_AUDIO};
                },
                onFrame(c,f,s){
                    // Read current host quality at render, including quality policy changes while mounted.
                    const realQuality=getDevicePerformanceTier()==='low'?'low':'normal';
                    const qualityContext=c.appearance.quality===realQuality?c:{...c,appearance:{...c.appearance,quality:realQuality as 'low'|'normal'}};
                    painter?.render(qualityContext,f,s,{fontName,settings:sweetSettings(FIXED_SETTINGS),rearReading:c.target==='rear'?resolveRearWorkshopContentForViewport(s.safeArea,'lsp'):undefined});
                    surface.dataset.fixedLine=String(f.lineIndex);
                    surface.dataset.fixedWord=String(f.wordIndex);
                    surface.dataset.fixedProgress=f.wordProgress.toFixed(3);
                    surface.dataset.fixedAudio=f.audio.available?'available':'unavailable';
                    surface.dataset.fixedLyricTime=f.lyricTime.toFixed(3);
                    const notify=latest.current.onSurfaceReady;
                    if(notify&&ready.current!==notify){ready.current=notify;cancelReady?.();cancelReady=afterStageDomCommit(()=>{if(enabled()&&latest.current.onSurfaceReady===notify)notify();});}
                },
                onFailure(){latest.current.onSurfaceError?.();},
                onDispose(){cancelReady?.();painter?.dispose();surface.width=0;surface.height=0;}
            });
            runtime.current=driver;ready.current=null;
            const invalidate=()=>driver.invalidate();
            const sampleSpectrum=()=>{if(latest.current.trackInstance!==spectrumTrack)spectrumTrack=latest.current.trackInstance;lastSpectrum=performance.now();invalidate();};
            const signals=[props.currentTime,props.audioPower,props.audioBands.bass,props.audioBands.lowMid,props.audioBands.mid,props.audioBands.vocal,props.audioBands.treble];
            const release=signals.map(signal=>signal.on('change',invalidate));
            if(props.audioBands.spectrum)release.push(props.audioBands.spectrum.on('change',sampleSpectrum));
            const resize=()=>{
                const w=Math.max(0,Math.min(4096,surface.clientWidth)),h=Math.max(0,Math.min(4096,surface.clientHeight));
                const quality=getDevicePerformanceTier()==='low' ? .66 : 1;
                const density=Math.min(2,window.devicePixelRatio||1)*Math.max(.5,Math.min(1,getStageRenderScale(MODE)))*quality;
                const bw=Math.min(2048,Math.max(1,Math.round(w*density))),bh=Math.min(2048,Math.max(1,Math.round(h*density)));
                if(surface.width!==bw||surface.height!==bh){surface.width=bw;surface.height=bh;}
                const raw=latest.current.rearSafeArea;
                const left=raw?Math.min(w,Math.max(0,raw.left)):0,top=raw?Math.min(h,Math.max(0,raw.top)):0;
                const size:StageSize={width:w,height:h,safeArea:{left,top,width:raw?Math.min(w-left,Math.max(0,raw.width)):w,height:raw?Math.min(h-top,Math.max(0,raw.height)):h},orientation:w>=h?'landscape':'portrait'};
                driver.resize(size);
            };
            const obs=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;obs?.observe(surface);
            const visibility=()=>driver.reconcile();
            window.addEventListener('resize',resize);document.addEventListener('visibilitychange',visibility);
            const releaseQuality=subscribeStageQuality(resize);
            resizeCurrent.current=resize;
            releaseRuntime=()=>{runtime.current=null;resizeCurrent.current=null;obs?.disconnect();window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);releaseQuality();release.forEach(fn=>fn());driver.dispose();};
            resize();
        };
        void init().catch(()=>{if(!disposed){releaseRuntime();painter?.dispose();if(face){document.fonts.delete(face);face=null;}latest.current.onSurfaceError?.();}});
        return ()=>{disposed=true;abort.abort();releaseRuntime();cancelReady?.();painter?.dispose();if(face) document.fonts.delete(face);};
        // Each mounted fixed renderer owns its verified local font and runtime; data changes update in place.
    },[assetSha,props.currentTime,props.audioPower,props.audioBands]);
    useLayoutEffect(()=>{runtime.current?.update(context);runtime.current?.reconcile();},[context,props.enabled,props.paused,props.surfaceRequest,props.onSurfaceReady]);
    useEffect(()=>{resizeCurrent.current?.();runtime.current?.reconcile();},[props.rearSafeArea]);
    return <canvas ref={canvas} data-fixed-stage={MODE}
        role="img" aria-label="甜甜歌词舞台" style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none',opacity:props.visualizerOpacity??1}}/>;
});

/** Isolated POC renderer only. No native authority is created here; actual selection is external. */
export default function FixedSweetStage({onFixedReady,onFixedError,...props}:VisualizerSharedProps & {onFixedReady:()=>void;onFixedError:()=>void}){
    return <FixedRenderer {...props} onSurfaceReady={onFixedReady} onSurfaceError={onFixedError} target="rear" enabled={true}
        trackInstance={String(props.seed??props.songTitle??'no-track')}/>;
}
