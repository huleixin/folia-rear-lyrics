/** Reviewed local AGPL Word Tide renderer; no Folium runtime, remote scripts or imported LUT tables. */
import React,{useLayoutEffect,useMemo,useRef} from 'react';
import type {WorkshopStageProps} from '../WorkshopStageRenderer';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../../utils/fontStacks';
import {getDevicePerformanceTier,getStageRenderScale,subscribeStageQuality} from '../../../../utils/stageQualityRuntime';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../../utils/stageSurfaceFrame';
import {createSceneShiftPresentationTask} from '../sceneShiftPresentationTask';
import {resolveRearWorkshopContentForViewport} from '../rearWorkshopLayout';
import {makeStageContext,projectLyrics,projectAudio,NO_AUDIO,type SecondBatchRuntimeDescriptor,type StageFrame,type StageContext} from '../stageContext';
import {StageRuntime,type StageSize} from '../stageRuntime';
import {mountZichao} from './wordTideV2/stage.mjs';

type Props=Omit<WorkshopStageProps,'descriptor'> & {descriptor:SecondBatchRuntimeDescriptor;fixedMode?:string};
const limit=(n:number,min:number,max:number)=>Number.isFinite(n)?Math.min(max,Math.max(min,n)):min;
const toLines=(context:StageContext)=>context.lyrics.map(line=>({fullText:line.text,startTime:line.startTime,endTime:line.endTime,words:line.words.map(w=>({...w})),translation:context.appearance.subtitleContentMode==='romanization'?line.romanization:context.appearance.subtitleContentMode==='both'?[line.translation,line.romanization].filter(Boolean).join('\n'):context.appearance.subtitleContentMode==='none'?'':line.translation,agentId:''}));
const WordTideFidelityStage=React.memo(function WordTideFidelityStage(props:Props){
    const outer=useRef<HTMLDivElement|null>(null),content=useRef<HTMLDivElement|null>(null);
    const latest=useRef(props);latest.current=props;
    const runtime=useRef<StageRuntime|null>(null),resizeRef=useRef<(()=>void)|null>(null),ready=useRef<unknown>(null);
    const fence=useRef({notify:props.onSurfaceReady,request:props.surfaceRequest});
    const lyrics=useMemo(()=>projectLyrics(props.lines),[props.lines]);
    const theme=props.theme;
    const context=useMemo(()=>makeStageContext({target:props.descriptor.target,instance:props.trackInstance,title:props.songTitle,artist:props.songArtist,duration:props.duration,lyrics,
        fontFamily:resolveThemeFontStack(theme),fontWeight:resolveThemeFontWeight(theme,700),lyricsScale:props.lyricsFontScale,subtitleScale:props.subtitleFontScale,
        transparent:props.descriptor.settings.transparentBackground===true,showText:props.showText!==false,showTranslation:props.showSubtitleTranslation!==false&&!props.hideTranslationSubtitle,
        subtitleContentMode:props.subtitleContentMode,staticMode:props.staticMode===true,quality:getDevicePerformanceTier()==='low'?'low':'normal',
        theme:{primary:theme.primaryColor,accent:theme.accentColor,background:theme.backgroundColor}}),[props.descriptor.target,props.trackInstance,props.songTitle,props.songArtist,props.duration,lyrics,theme,props.lyricsFontScale,props.subtitleFontScale,props.descriptor.settings.transparentBackground,props.showText,props.showSubtitleTranslation,props.hideTranslationSubtitle,props.subtitleContentMode,props.staticMode]);
    const current=useRef(context);current.current=context;
    useLayoutEffect(()=>{
        const root=outer.current,stage=content.current;if(!root||!stage)return;
        const task=props.descriptor.target==='front'&&!props.frameDriver?createSceneShiftPresentationTask():null;
        let firstPaint=false,cancelReady:(()=>void)|undefined,lastSpectrum=-Infinity,spectrumTrack=latest.current.trackInstance;
        let draw:(timestamp:number)=>void=()=>{},onResize:()=>void=()=>{},onChange:()=>void=()=>{},density=1;
        let currentFrame:StageFrame|undefined,cachedLyrics=current.current.lyrics;
        const reduced=typeof window.matchMedia==='function'?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
        const enabled=()=>latest.current.enabled&&(latest.current.frameDriver?.visible()??!document.hidden);
        let mapped=toLines(current.current), mappedMode=current.current.appearance.subtitleContentMode;
        const stageHost={
            get lines(){const c=current.current;if(c.lyrics!==cachedLyrics||c.appearance.subtitleContentMode!==mappedMode){cachedLyrics=c.lyrics;mappedMode=c.appearance.subtitleContentMode;mapped=toLines(c);}return mapped;},
            get song(){const t=current.current.track;return {id:t.instance,title:t.title,artist:t.artist,album:latest.current.songAlbum??''};},
            getSettings:()=>({...latest.current.descriptor.settings, ...(reduced?.matches||current.current.appearance.staticMode?{camera:0,drift:0,texture:0,defocus:0,bounce:0}:{}),__fontWeight:current.current.appearance.fontWeight,__hostLyricScale:current.current.appearance.lyricsScale}),
            getTheme:()=>({accentColor:current.current.appearance.theme.accent,secondaryColor:latest.current.subtitleTheme?.accentColor??current.current.appearance.theme.accent,backgroundColor:current.current.appearance.theme.background,primaryColor:current.current.appearance.theme.primary,isDaylight:latest.current.isDaylight===true}),
            getDuration:()=>current.current.track.duration??0,
            getDisplay:()=>({showText:current.current.appearance.showText,showSubtitleTranslation:current.current.appearance.showTranslation&&current.current.appearance.subtitleContentMode!=='none'}),
            getDensity:()=>density,getDiscontinuity:()=>currentFrame?.discontinuity===true,
            lyricTime:{get:()=>currentFrame?.lyricTime??0},audio:{getPower:()=>currentFrame?.audio.power??0},
            onFrame:(fn:(timestamp:number)=>void)=>{draw=fn;return()=>{draw=()=>{}};},
            onResize:(fn:()=>void)=>{onResize=fn;return()=>{onResize=()=>{}};},
            onChange:(fn:()=>void)=>{onChange=fn;return()=>{onChange=()=>{}};},
        };
        let dispose:()=>void;
        try{dispose=mountZichao(stage,stageHost,{theme:{resolveFontStack:()=>current.current.appearance.fontFamily,resolveFontWeight:()=>current.current.appearance.fontWeight}});}catch{task?.dispose();latest.current.onSurfaceError?.();return;}
        const surface=stage.querySelector<HTMLCanvasElement>('.zc-post');if(!surface){dispose();task?.dispose();latest.current.onSurfaceError?.();return;}
        surface.dataset.workshopStage=props.descriptor.id;surface.dataset.workshopVersion=String(props.descriptor.versionCode);
        if(props.fixedMode){surface.dataset.fixedStage=props.fixedMode;surface.dataset.fixedVersion=String(props.descriptor.versionCode);}
        const lost=(event:Event)=>{event.preventDefault();latest.current.onSurfaceError?.();};surface.addEventListener('webglcontextlost',lost);
        let lastDrawAt=-Infinity;
        const driver=new StageRuntime(current.current,{
            enabled,continuous:()=>false,
            schedule:props.frameDriver?.schedule??(cb=>!firstPaint||!!latest.current.onSurfaceReady&&latest.current.onSurfaceReady!==ready.current?task?task.schedule(cb):requestVisualizerAnimationFrame(cb):requestVisualizerAnimationFrame(cb)),
            cancel:props.frameDriver?.cancel??(n=>{if(!task?.cancel(n))cancelVisualizerAnimationFrame(n);}),
            sample(){const p=latest.current;if(spectrumTrack!==p.trackInstance){spectrumTrack=p.trackInstance;lastSpectrum=-Infinity;}
                const available=!p.paused&&!p.staticMode&&!reduced?.matches&&performance.now()-lastSpectrum<1000&&(p.audioBands.spectrum?.get()?.length??0)>0;
                return {time:p.currentTime.get(),paused:p.paused===true||!!reduced?.matches,audio:available?projectAudio(true,p.audioPower.get(),{}):NO_AUDIO};},
            onFrame(c,f,s){if(!s.safeArea.width||!s.safeArea.height)return;currentFrame=f;
                // The upstream camera springs are stepped by the host lyric clock; paused/static redraws do not create a second timer.
                const timestamp=f.lyricTime*1000;
                if(f.discontinuity||timestamp!==lastDrawAt||!firstPaint||latest.current.onSurfaceReady!==ready.current){draw(timestamp);lastDrawAt=timestamp;}
                else draw(timestamp); // settings / fonts / existing pause invalidation can change appearance at one time.
                firstPaint=true;
                surface.dataset.workshopLine=String(f.lineIndex);surface.dataset.workshopWord=String(f.wordIndex);surface.dataset.workshopProgress=f.wordProgress.toFixed(3);surface.dataset.workshopLyricTime=f.lyricTime.toFixed(3);
                surface.dataset.workshopAudio=f.audio.available?'available':'unavailable';surface.dataset.fixedLine=String(f.lineIndex);surface.dataset.fixedWord=String(f.wordIndex);surface.dataset.fixedLyricTime=f.lyricTime.toFixed(3);
                const notify=latest.current.onSurfaceReady;if(notify&&ready.current!==notify){ready.current=notify;cancelReady?.();const owner=c.track.instance;cancelReady=(latest.current.frameDriver?.afterCommit??afterStageDomCommit)(()=>{if(enabled()&&latest.current.onSurfaceReady===notify&&current.current.track.instance===owner)notify();else if(ready.current===notify){ready.current=null;runtime.current?.invalidate();}});}
            },onFailure(){latest.current.onSurfaceError?.();},onDispose(){cancelReady?.();task?.dispose();surface.removeEventListener('webglcontextlost',lost);dispose();}
        });
        runtime.current=driver;ready.current=null;
        const invalidate=()=>driver.invalidate();
        const signals=[props.currentTime,props.audioPower];const release=signals.map(s=>s.on('change',invalidate));
        if(props.audioBands.spectrum)release.push(props.audioBands.spectrum.on('change',()=>{spectrumTrack=latest.current.trackInstance;lastSpectrum=performance.now();invalidate();}));
        const resize=()=>{const w=limit(root.clientWidth,0,4096),h=limit(root.clientHeight,0,4096),raw=latest.current.rearSafeArea;
            if(!w||!h){driver.resize({width:0,height:0,safeArea:{left:0,top:0,width:0,height:0},orientation:'portrait'});return;}
            const left=raw?limit(raw.left,0,w):0,top=raw?limit(raw.top,0,h):0;
            const area={left,top,width:raw?limit(raw.width,0,w-left):w,height:raw?limit(raw.height,0,h-top):h};
            const safeArea=current.current.target==='rear'&&area.width>0&&area.height>0?resolveRearWorkshopContentForViewport(area,latest.current.fixedMode?'lsp':'app'):area;
            const size:StageSize={width:w,height:h,safeArea,orientation:w>=h?'landscape':'portrait'};
            const q=getDevicePerformanceTier()==='low'?.7:1;
            density=Math.max(.5,Math.min(2,(window.devicePixelRatio||1)*getStageRenderScale(latest.current.descriptor.id)*q,Math.sqrt(2_500_000/Math.max(1,safeArea.width*safeArea.height)),2048/Math.max(1,safeArea.width),2048/Math.max(1,safeArea.height)));
            const dimensions={left:`${safeArea.left}px`,top:`${safeArea.top}px`,width:`${safeArea.width}px`,height:`${safeArea.height}px`};
            const changed=Object.entries(dimensions).some(([k,v])=>stage.style.getPropertyValue(k)!==v)||surface.width!==Math.round(safeArea.width*density);
            Object.assign(stage.style,dimensions);if(changed&&safeArea.width>0&&safeArea.height>0)onResize();driver.resize(size);
        };
        resizeRef.current=resize;
        const observation=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observation?.observe(root);
        const visibility=()=>driver.reconcile(true);window.addEventListener('resize',resize);document.addEventListener('visibilitychange',visibility);
        document.fonts?.addEventListener('loadingdone',invalidate);reduced?.addEventListener?.('change',invalidate);void document.fonts?.ready.then(invalidate);
        const quality=subscribeStageQuality(resize);resize();
        return()=>{runtime.current=null;resizeRef.current=null;observation?.disconnect();window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);document.fonts?.removeEventListener('loadingdone',invalidate);reduced?.removeEventListener?.('change',invalidate);quality();release.forEach(fn=>fn());driver.dispose();};
    },[props.descriptor.id,props.descriptor.versionCode,props.currentTime,props.audioPower,props.audioBands,props.frameDriver]);
    useLayoutEffect(()=>{const rearm=fence.current.notify!==props.onSurfaceReady||fence.current.request!==props.surfaceRequest;fence.current={notify:props.onSurfaceReady,request:props.surfaceRequest};if(rearm)ready.current=null;runtime.current?.update(context,rearm);runtime.current?.reconcile(rearm);},[context,props.descriptor,props.enabled,props.paused,props.surfaceRequest,props.onSurfaceReady]);
    useLayoutEffect(()=>{resizeRef.current?.();runtime.current?.reconcile();},[props.rearSafeArea]);
    // The Folium source leaves background to the host. Keep normal front host backdrop; provide a complete, restrained theme backdrop on rear if the stage is not explicitly transparent.
    const background=context.target==='rear'&&!context.appearance.transparent?`radial-gradient(ellipse at 55% 45%, ${context.appearance.theme.accent}66, ${context.appearance.theme.background} 80%), ${context.appearance.theme.background}`:'transparent';
    return <div ref={outer} role="img" aria-label="字潮" style={{position:'absolute',inset:0,overflow:'hidden',pointerEvents:'none',background,opacity:props.visualizerOpacity??1}}><div ref={content} style={{position:'absolute',overflow:'hidden',pointerEvents:'none',width:'100%',height:'100%'}}/></div>;
});
export default WordTideFidelityStage;
