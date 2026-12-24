import React,{useLayoutEffect,useMemo,useRef} from 'react';
import type {WorkshopStageProps} from '../WorkshopStageRenderer';
import {mountForge} from './IronTimeOriginal.mjs';
import {makeStageContext,projectLyrics,NO_AUDIO,type SecondBatchRuntimeDescriptor,type StageFrame,type Scalar} from '../stageContext';
import {StageRuntime,type StageSize} from '../stageRuntime';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../../utils/fontStacks';
import {segmentLyricWords} from '../../../../utils/lyrics/wordSegmentation';
import {getDevicePerformanceTier,getStageRenderScale,subscribeStageQuality} from '../../../../utils/stageQualityRuntime';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../../utils/stageSurfaceFrame';
import {resolveRearWorkshopContentForViewport} from '../rearWorkshopLayout';
import {createSceneShiftPresentationTask} from '../sceneShiftPresentationTask';
import type {Line} from '../../../../types';

type Props=Omit<WorkshopStageProps,'descriptor'|'loadFont'|'verifyFont'>&{descriptor:SecondBatchRuntimeDescriptor;fixedMode?:string};
type Rect=StageSize['safeArea'];
const finite=(v:unknown,d:number,l:number,h:number)=>typeof v==='number'&&Number.isFinite(v)?Math.min(h,Math.max(l,v)):d;
const bool=(v:unknown,d:boolean)=>typeof v==='boolean'?v:d;
const legacyPalette=(v:unknown)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)&&Number.parseInt(v.slice(5,7),16)>Number.parseInt(v.slice(1,3),16)?'quench':'standard';

/** Exact upstream defaults. Map the five legacy v1 controls only when v2 values are absent. */
export function ironTimeSettings(s:Readonly<Record<string,Scalar>>,reduceMotion=false) {
    const strength=finite(s.intensity,100,0,150)/100;
    const density=finite(s.sparkDensity,70,0,100)/70;
    return {
        glow:finite(s.glow,Math.min(2,2*strength),0,2),peak:finite(s.peak,1,0,1),cool:finite(s.cool,.7,.5,2),
        density:finite(s.density,Math.min(3,2.1*density),0,3),gravity:finite(s.gravity,200,200,1000),
        speed:finite(s.speed,.5,.5,1.8),life:finite(s.life,2,.5,2),shake:finite(s.shake,Math.min(1,strength),0,1),
        shock:finite(s.shock,Math.min(1.5,1.5*strength),0,1.5),rhythm:finite(s.rhythm,1,0,1),asym:finite(s.asym,1,0,1),
        vig:finite(s.vig,.6,0,1),bloom:bool(s.bloom,true),bloomStrength:finite(s.bloomStrength,.75,0,1.5),
        ambient:bool(s.ambient,true),firstToss:bool(s.firstToss,true),vlift:finite(s.vlift,8,-10,20),
        fscale:finite(s.fscale,1,.6,1.6),fjitter:finite(s.fjitter,.22,0,.5),
        palette:s.palette==='standard'||s.palette==='whitehot'||s.palette==='quench'?s.palette:legacyPalette(s.accentColor),
        reduce:reduceMotion||bool(s.reduce,false),flashLimit:bool(s.flashLimit,false)
    };
}
const color=(v:unknown)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v:'#100d0b';
export function ironSafeArea(size:Pick<StageSize,'width'|'height'>,raw:Rect|undefined,rear:boolean,fixed:boolean):Rect{
    const w=size.width,h=size.height,left=raw?finite(raw.left,0,0,w):0,top=raw?finite(raw.top,0,0,h):0;
    const area={left,top,width:raw?finite(raw.width,w-left,0,w-left):w,height:raw?finite(raw.height,h-top,0,h-top):h};
    return rear&&area.width>0&&area.height>0?resolveRearWorkshopContentForViewport(area,fixed?'lsp':'app'):area;
}
function transparent(p:Props){return p.descriptor.settings.transparentBackground===true||p.descriptor.target!=='rear'&&p.background?.transparent===true;}

/** Reviewed source is statically linked, never loaded from resource packages. This adapter only
 * supplies the app's existing lyric clock, admitted lyric lines, theme, layout and finite controls.
 * IronTime's original impact energy is lyric/timing-derived rather than PCM-derived. */
export default React.memo(function IronTimeRenderer(props:Props){
    const root=useRef<HTMLDivElement>(null),host=useRef<HTMLDivElement>(null),metadata=useRef<HTMLDivElement>(null),latest=useRef(props);
    latest.current=props;
    const projected=useMemo(()=>projectLyrics(props.lines),[props.lines]);
    const lines=useMemo(()=>projected.map((l,i)=>({
        fullText:l.text,startTime:l.startTime,endTime:l.endTime,words:l.words.map(w=>({text:w.text,startTime:w.startTime,endTime:w.endTime})),
        wordSegments:props.lines[i]?.fullText===l.text?props.lines[i]?.wordSegments:undefined,
        autoWordSegments:props.lines[i]?.fullText===l.text?props.lines[i]?.autoWordSegments:undefined,
    })),[projected,props.lines]);
    const context=useMemo(()=>makeStageContext({
        target:props.descriptor.target,instance:props.trackInstance,title:props.songTitle,artist:props.songArtist,duration:props.duration,lyrics:projected,
        fontFamily:resolveThemeFontStack(props.theme),fontWeight:resolveThemeFontWeight(props.theme,700),
        lyricsScale:props.lyricsFontScale,subtitleScale:props.subtitleFontScale,transparent:transparent(props),
        showText:props.showText!==false,showTranslation:false,staticMode:props.staticMode===true,
        quality:getDevicePerformanceTier()==='low'?'low':'normal',
        theme:{primary:props.theme.primaryColor,accent:props.theme.accentColor,background:props.theme.backgroundColor}
    }),[props.descriptor.target,props.trackInstance,props.songTitle,props.songArtist,props.duration,projected,props.theme,props.lyricsFontScale,props.subtitleFontScale,props.descriptor.settings.transparentBackground,props.background?.transparent,props.showText,props.staticMode]);
    const current=useRef({context,lines});current.current={context,lines};
    const runtime=useRef<StageRuntime|null>(null),requestResize=useRef<(()=>void)|null>(null);
    useLayoutEffect(()=>{
        const surface=root.current,container=host.current;if(!surface||!container)return;
        const mq=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
        let frame:StageFrame|null=null,size:StageSize|null=null,disposeOriginal:(()=>void)|undefined,originalFrame:(()=>void)|undefined;
        let originalChange:(()=>void)|undefined,originalResize:(()=>void)|undefined;
        let seenTrack='',seenTime=NaN,needsChange=true,painted=false,cancelReady:(()=>void)|undefined;
        let readyToken:unknown=undefined,readyRequest:number|undefined=undefined;
        let canvas:HTMLCanvasElement|null=null,fx:CanvasRenderingContext2D|null=null,contextLost=false;
        const task=props.descriptor.target==='front'&&!props.frameDriver?createSceneShiftPresentationTask():null;
        const enabled=()=>latest.current.enabled&&(latest.current.frameDriver?.visible()??!document.hidden);
        const lost=(ev:Event)=>{ev.preventDefault();contextLost=true;latest.current.onSurfaceError?.();};
        const drop=()=>{
            canvas?.removeEventListener('contextlost',lost);
            disposeOriginal?.();disposeOriginal=undefined;originalFrame=undefined;originalResize=undefined;originalChange=undefined;
            canvas=null;fx=null;painted=false;
        };
        const mount=()=>{
            drop();seenTrack=current.current.context.track.instance;contextLost=false;
            // Only fixed local functions are exposed, not the Folium/plugin runtime.
            const adapter={
                lyrics:{segmentWords:(line:Pick<Line,'fullText'|'wordSegments'|'autoWordSegments'>)=>segmentLyricWords(line).map(s=>({...s,index:Array.from(line.fullText.slice(0,s.index)).length}))},
                theme:{resolveFontStack:()=>resolveThemeFontStack(latest.current.theme),resolveFontWeight:(_theme:unknown,fallback:number)=>resolveThemeFontWeight(latest.current.theme,fallback)},
            };
            const bridge={
                get lines(){return current.current.lines;},get seed(){return String(latest.current.seed??latest.current.trackInstance);},
                get staticMode(){return latest.current.staticMode===true||mq?.matches===true;},
                get staticLineIndex(){const n=latest.current.currentLineIndex;return Number.isInteger(n)&&n>=0&&n<current.current.lines.length?n:frame?.lineIndex??-1;},
                getLineIndex:()=>frame?.lineIndex??-1,isPaused:()=>frame?.paused??true,
                lyricTime:{get:()=>frame?.lyricTime??0},
                getTheme:()=>latest.current.theme,
                getSettings:()=>ironTimeSettings(latest.current.descriptor.settings,mq?.matches===true),
                getDisplay:()=>({lyricsFontScale:(latest.current.lyricsFontScale??1)*finite(latest.current.descriptor.settings.lyricScale,100,70,140)/100,showText:latest.current.showText!==false}),
                getSurface:()=>{
                    const w=size?.width??surface.clientWidth,h=size?.height??surface.clientHeight;
                    const limit=Math.min(2,(window.devicePixelRatio||1)*getStageRenderScale(latest.current.descriptor.id)*(getDevicePerformanceTier()==='low'?.7:1),Math.sqrt(4_000_000/Math.max(1,w*h)),2048/Math.max(1,w),2048/Math.max(1,h));
                    return {transparent:transparent(latest.current),backdropColor:color(latest.current.theme.backgroundColor),safeArea:size?.safeArea,dprLimit:Math.max(.5,limit)};
                },
                onFrame:(fn:()=>void)=>{originalFrame=fn;return()=>{if(originalFrame===fn)originalFrame=undefined;};},
                onChange:(fn:()=>void)=>{originalChange=fn;return()=>{if(originalChange===fn)originalChange=undefined;};},
                onResize:(fn:()=>void)=>{originalResize=fn;return()=>{if(originalResize===fn)originalResize=undefined;};},
            };
            disposeOriginal=mountForge(adapter,container,bridge);
            canvas=container.querySelector('canvas[data-iron-effects]');
            fx=canvas?.getContext('2d')??null;
            if(!canvas||!fx)throw new Error('iron-time-surface');
            canvas.addEventListener('contextlost',lost);
            canvas.dataset.workshopStage=latest.current.descriptor.id;canvas.dataset.workshopVersion=String(latest.current.descriptor.versionCode);
            if(latest.current.fixedMode){canvas.dataset.fixedStage=latest.current.fixedMode;canvas.dataset.fixedVersion=String(latest.current.descriptor.versionCode);}
            canvas.setAttribute('aria-hidden','true');
            needsChange=false;
        };
        const stage=new StageRuntime(current.current.context,{
            enabled,continuous:()=>true,
            schedule:props.frameDriver?.schedule??(cb=>!painted||readyToken!==latest.current.onSurfaceReady?task?task.schedule(cb):requestVisualizerAnimationFrame(cb):requestVisualizerAnimationFrame(cb)),
            cancel:props.frameDriver?.cancel??(n=>{if(!task?.cancel(n))cancelVisualizerAnimationFrame(n);}),
            sample:()=>({time:latest.current.currentTime.get(),paused:latest.current.paused===true||mq?.matches===true,audio:NO_AUDIO}),
            onFrame(c,f,s){
                if(contextLost)throw new Error('iron-time-context-lost');
                if(s.safeArea.width<=0||s.safeArea.height<=0)return;
                frame=f;size=s;
                if(!disposeOriginal||seenTrack!==c.track.instance||(!f.paused&&Number.isFinite(seenTime)&&(f.lyricTime<seenTime-.02||f.lyricTime-seenTime>.45)))mount();
                seenTime=f.lyricTime;
                if(needsChange){originalChange?.();needsChange=false;}
                originalFrame?.();
                if(!canvas||!fx||!canvas.width||!canvas.height)return;
                // Preserve upstream transparent effect layer; on an opaque workshop, fill the actual
                // full raster behind particles. DOM vignette and artwork keep the original layering.
                if(!transparent(latest.current)){
                    fx.save();fx.setTransform(1,0,0,1,0,0);fx.globalCompositeOperation='destination-over';fx.fillStyle=color(latest.current.theme.backgroundColor);fx.fillRect(0,0,canvas.width,canvas.height);fx.restore();
                }
                canvas.dataset.workshopLine=String(f.lineIndex);canvas.dataset.workshopWord=String(f.wordIndex);
                canvas.dataset.workshopProgress=f.wordProgress.toFixed(3);canvas.dataset.workshopLyricTime=f.lyricTime.toFixed(3);
                canvas.dataset.workshopAudio='unavailable'; // Original renderer consumes lyric timing, not PCM.
                canvas.dataset.fixedLine=String(f.lineIndex);canvas.dataset.fixedWord=String(f.wordIndex);canvas.dataset.fixedLyricTime=f.lyricTime.toFixed(3);
                painted=true;
                const p=latest.current,notify=p.onSurfaceReady;
                if(notify&&(readyToken!==notify||readyRequest!==p.surfaceRequest)){
                    readyToken=notify;readyRequest=p.surfaceRequest;cancelReady?.();const instance=c.track.instance,request=p.surfaceRequest;
                    cancelReady=(p.frameDriver?.afterCommit??afterStageDomCommit)(()=>{
                        if(enabled()&&latest.current.onSurfaceReady===notify&&latest.current.surfaceRequest===request&&current.current.context.track.instance===instance&&canvas?.isConnected)notify();
                        else if(readyToken===notify){readyToken=undefined;stage.reconcile(true);}
                    });
                }
            },
            onResize(s){size=s;try{originalResize?.();}catch{latest.current.onSurfaceError?.();drop();}},
            onChange(){needsChange=true;},
            onFailure(){latest.current.onSurfaceError?.();drop();},
            onDispose(){cancelReady?.();task?.dispose();drop();},
        });
        runtime.current=stage;
        const resize=()=>{
            const w=finite(surface.clientWidth,0,0,4096),h=finite(surface.clientHeight,0,0,4096),p=latest.current;
            if(!w||!h){stage.resize({width:0,height:0,safeArea:{left:0,top:0,width:0,height:0},orientation:'portrait'});return;}
            const safeArea=ironSafeArea({width:w,height:h},p.rearSafeArea,p.descriptor.target==='rear',!!p.fixedMode);
            if(metadata.current)Object.assign(metadata.current.style,{left:safeArea.left+'px',top:safeArea.top+'px',width:safeArea.width+'px',height:safeArea.height+'px',right:'auto',bottom:'auto'});
            stage.resize({width:w,height:h,safeArea,orientation:w>=h?'landscape':'portrait'});
        };
        requestResize.current=resize;
        const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(surface);
        const release=props.currentTime.on('change',()=>stage.invalidate());
        const onVisibility=()=>stage.reconcile(true),onMotion=()=>{needsChange=true;stage.reconcile(true);};
        document.addEventListener('visibilitychange',onVisibility);window.addEventListener('resize',resize);
        document.fonts?.addEventListener('loadingdone',onMotion);mq?.addEventListener?.('change',onMotion);
        const quality=subscribeStageQuality(resize);resize();
        return()=>{runtime.current=null;requestResize.current=null;observer?.disconnect();release();quality();
            document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('resize',resize);
            document.fonts?.removeEventListener('loadingdone',onMotion);mq?.removeEventListener?.('change',onMotion);stage.dispose();};
    },[props.descriptor.id,props.descriptor.versionCode,props.currentTime,props.frameDriver]);
    const fence=useRef({notify:props.onSurfaceReady,request:props.surfaceRequest});
    useLayoutEffect(()=>{
        const rearm=fence.current.notify!==props.onSurfaceReady||fence.current.request!==props.surfaceRequest;
        fence.current={notify:props.onSurfaceReady,request:props.surfaceRequest};
        runtime.current?.update(context,rearm);runtime.current?.reconcile(rearm);
    },[context,props.descriptor.settings,props.enabled,props.paused,props.surfaceRequest,props.onSurfaceReady]);
    useLayoutEffect(()=>{requestResize.current?.();},[props.rearSafeArea,props.descriptor.settings.transparentBackground,props.background?.transparent,lines.length]);
    return <div ref={root} aria-label="IronTime" role="img" style={{position:'absolute',inset:0,pointerEvents:'none',overflow:'hidden',opacity:props.visualizerOpacity??1}}>
        <div ref={host} style={{position:'absolute',inset:0}}/>
        {!lines.length&&props.showText!==false&&<div ref={metadata} style={{position:'absolute',inset:0,boxSizing:'border-box',padding:'8%',display:'grid',placeContent:'center',textAlign:'center',overflowWrap:'anywhere',fontFamily:resolveThemeFontStack(props.theme),color:props.theme.primaryColor,fontSize:'clamp(14px,4vw,25px)'}}>{props.songTitle||''}<small>{props.songArtist||''}</small></div>}
    </div>;
});
