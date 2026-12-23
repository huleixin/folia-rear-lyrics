import React,{useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import type {WorkshopGeometryProps} from './WorkshopGeometryStage';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../utils/fontStacks';
import {getDevicePerformanceTier,getStageRenderScale,subscribeStageQuality} from '../../../utils/stageQualityRuntime';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../utils/stageSurfaceFrame';
import {resolveWordColor} from '../wordColoring';
import {makeStageContext,projectLyrics,NO_AUDIO,type SceneShiftRuntimeDescriptor} from './stageContext';
import {StageRuntime,type StageSize} from './stageRuntime';
import {createSceneShiftAdapter} from './SceneShiftRenderer.mjs';

export interface SceneShiftProps extends Omit<WorkshopGeometryProps,'descriptor'> {descriptor:SceneShiftRuntimeDescriptor}
const clip=(x:number,low:number,hi:number)=>Number.isFinite(x)?Math.max(low,Math.min(hi,x)):low;
export default React.memo(function SceneShiftStage(props:SceneShiftProps){
    const container=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null);
    const runtime=useRef<StageRuntime|null>(null),latest=useRef(props),resizeCurrent=useRef<(()=>void)|null>(null),painterRef=useRef<ReturnType<typeof createSceneShiftAdapter>|null>(null),ready=useRef<unknown>(null);
    latest.current=props;
    const lyrics=useMemo(()=>projectLyrics(props.lines),[props.lines]);
    const theme=props.theme;
    const context=useMemo(()=>makeStageContext({
        target:props.descriptor.target,instance:props.trackInstance,title:props.songTitle,artist:props.songArtist,duration:props.duration,lyrics,
        fontFamily:resolveThemeFontStack(theme),fontWeight:resolveThemeFontWeight(theme,800),
        lyricsScale:props.lyricsFontScale,subtitleScale:props.subtitleFontScale,transparent:props.background?.transparent===true,
        showText:props.showText!==false,showTranslation:props.showSubtitleTranslation!==false&&!props.hideTranslationSubtitle,
        subtitleContentMode:props.subtitleContentMode,staticMode:props.staticMode===true,quality:getDevicePerformanceTier()==='low'?'low':'normal',
        theme:{primary:theme.primaryColor,accent:theme.accentColor,background:theme.backgroundColor},
    }),[props.descriptor.target,props.trackInstance,props.songTitle,props.songArtist,props.duration,lyrics,theme,props.lyricsFontScale,props.subtitleFontScale,props.background?.transparent,props.showText,props.showSubtitleTranslation,props.hideTranslationSubtitle,props.subtitleContentMode,props.staticMode]);
    const wordColors=useMemo(()=>(theme.wordColors??[]).filter(e=>typeof e.word==='string'&&typeof e.color==='string'&&e.word.trim()&&e.color.trim()).slice(0,128),[theme.wordColors]);
    const wordsRef=useRef({key:'',resolve:null as ((text:string)=>string)|null});
    wordsRef.current=useMemo(()=>({key:JSON.stringify(wordColors),resolve:wordColors.length?(text:string)=>resolveWordColor(text,wordColors,'',{cjkMatchMode:'bidirectional-contains'}):null}),[wordColors]);
    const currentContext=useRef(context);currentContext.current=context;
    useLayoutEffect(()=>{
        const surface=canvas.current,host=container.current;if(!surface||!host)return;
        let disposed=false,cancelReady:(()=>void)|undefined;
        let painter:ReturnType<typeof createSceneShiftAdapter>;
        const enabled=()=>latest.current.enabled&&!document.hidden;
        const invalidate=()=>runtime.current?.invalidate();
        try{painter=createSceneShiftAdapter(surface,invalidate);painterRef.current=painter;}
        catch{latest.current.onSurfaceError?.();return;}
        const reduced=typeof window.matchMedia==='function'?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
        const driver=new StageRuntime(currentContext.current,{
            enabled,continuous:()=>false,schedule:requestVisualizerAnimationFrame,cancel:cancelVisualizerAnimationFrame,
            sample(){const p=latest.current;return {time:p.currentTime.get(),paused:p.paused===true,audio:NO_AUDIO};},
            onFrame(c,f,s){
                const p=latest.current,area=s.safeArea;
                if(area.width<=0||area.height<=0)return;
                const quality=getDevicePerformanceTier()==='low'?.66:1;
                const density=Math.max(.5,Math.min(2,(window.devicePixelRatio||1)*Math.max(.5,Math.min(1,getStageRenderScale(p.descriptor.id)))*quality,Math.sqrt(6000000/Math.max(1,area.width*area.height))));
                // Original Scene Shift timeline accepts negative values from positive lyric calibration.
                const raw=p.currentTime.get(),clock=Number.isFinite(raw)?clip(raw,-600,86400):f.lyricTime;
                painter.render({lyrics:c.lyrics,duration:c.track.duration,width:area.width,height:area.height,density,
                    accent:c.appearance.theme.accent,fontStack:c.appearance.fontFamily,fontWeight:c.appearance.fontWeight,
                    lyricsScale:c.appearance.lyricsScale,showText:c.appearance.showText,transparent:c.appearance.transparent,
                    locale:document.documentElement.lang||navigator.language||'en',
                    wordColorsKey:wordsRef.current.key,wordColorOf:wordsRef.current.resolve,settings:p.descriptor.settings,
                    time:clock,still:c.appearance.staticMode||Boolean(reduced?.matches),
                    staticLineIndex:p.staticMode&&p.isPreviewMode?Math.max(0,p.currentLineIndex):-1});
                surface.dataset.workshopLine=String(f.lineIndex);surface.dataset.workshopWord=String(f.wordIndex);
                surface.dataset.workshopProgress=f.wordProgress.toFixed(3);surface.dataset.workshopLyricTime=clock.toFixed(3);
                // The original uses lyric timing/scene rhythm rather than PCM; never invent audio input.
                surface.dataset.workshopAudio='unavailable';
                const notify=p.onSurfaceReady;if(notify&&ready.current!==notify){ready.current=notify;cancelReady?.();cancelReady=afterStageDomCommit(()=>{if(enabled()&&latest.current.onSurfaceReady===notify)notify();});}
            },
            onFailure(){latest.current.onSurfaceError?.();},
            onDispose(){cancelReady?.();painter.dispose();painterRef.current=null;},
        });
        runtime.current=driver;ready.current=null;
        const release=props.currentTime.on('change',invalidate);
        const resize=()=>{const w=clip(host.clientWidth,0,4096),h=clip(host.clientHeight,0,4096),raw=latest.current.rearSafeArea;
            const left=raw?clip(raw.left,0,w):0,top=raw?clip(raw.top,0,h):0;
            const safeArea={left,top,width:raw?clip(raw.width,0,w-left):w,height:raw?clip(raw.height,0,h-top):h};
            surface.style.left=left+'px';surface.style.top=top+'px';surface.style.maxWidth=safeArea.width+'px';surface.style.maxHeight=safeArea.height+'px';
            const s:StageSize={width:w,height:h,safeArea,orientation:w>=h?'landscape':'portrait'};driver.resize(s);};
        const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(host);
        const visibility=()=>driver.reconcile();
        const fonts=()=>{if(!disposed)painter.clearFonts();};
        window.addEventListener('resize',resize);document.addEventListener('visibilitychange',visibility);document.fonts?.addEventListener('loadingdone',fonts);reduced?.addEventListener?.('change',invalidate);
        void document.fonts?.ready.then(fonts);
        const quality=subscribeStageQuality(resize);resizeCurrent.current=resize;resize();
        return()=>{disposed=true;runtime.current=null;resizeCurrent.current=null;observer?.disconnect();window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);document.fonts?.removeEventListener('loadingdone',fonts);reduced?.removeEventListener?.('change',invalidate);quality();release();driver.dispose();};
    },[props.descriptor.id,props.descriptor.versionCode,props.currentTime]);
    // Same shared artwork prop as built-in player. Image is loaded by trusted host, not package data or upstream engine.
    // Only current track can commit a decoded image; reject unsupported schemes and oversized decoded images.
    useEffect(()=>{
        const painter=painterRef.current;if(!painter)return;
        painter.setHostCover(null);
        const url=props.coverUrl;if(!url||!props.enabled)return;
        let uri:URL;try{uri=new URL(url,location.href);}catch{return;}
        if(!['https:','http:','blob:','data:'].includes(uri.protocol)||uri.username||uri.password)return;
        if(uri.protocol==='http:'&&uri.origin!==location.origin)return;
        if(uri.protocol==='data:'&&!/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(url))return;
        let disposed=false;const img=new Image();img.crossOrigin='anonymous';img.decoding='async';
        img.onload=()=>{if(!disposed&&painterRef.current===painter&&img.naturalWidth>0&&img.naturalHeight>0&&img.naturalWidth*img.naturalHeight<=16_000_000)painter.setHostCover(img);};
        img.onerror=()=>{/* procedural original fallback remains */};img.src=uri.href;
        return()=>{disposed=true;img.onload=null;img.onerror=null;painter.setHostCover(null);};
    },[props.coverUrl,props.trackInstance,props.descriptor.id,props.descriptor.versionCode,props.enabled]);
    useLayoutEffect(()=>{runtime.current?.update(context);runtime.current?.reconcile();},[context,props.enabled,props.paused,props.descriptor,props.surfaceRequest,props.onSurfaceReady,wordColors]);
    useEffect(()=>{resizeCurrent.current?.();runtime.current?.reconcile();},[props.rearSafeArea]);
    return <div ref={container} style={{position:'absolute',inset:0,overflow:'hidden',pointerEvents:'none',opacity:props.visualizerOpacity??1}}><canvas ref={canvas} data-workshop-stage={props.descriptor.id} data-workshop-version={props.descriptor.versionCode} role="img" aria-label="换景歌词舞台" style={{position:'absolute',width:'100%',height:'100%',pointerEvents:'none'}}/></div>;
});
