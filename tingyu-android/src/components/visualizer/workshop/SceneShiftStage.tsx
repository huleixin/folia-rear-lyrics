import React,{useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import type {WorkshopGeometryProps} from './WorkshopGeometryStage';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../utils/fontStacks';
import {getDevicePerformanceTier,getStageRenderScale,subscribeStageQuality} from '../../../utils/stageQualityRuntime';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../utils/stageSurfaceFrame';
import {resolveWordColor} from '../wordColoring';
import {resolveRearWorkshopContentForViewport} from './rearWorkshopLayout';
import {makeStageContext,projectLyrics,NO_AUDIO,type SceneShiftRuntimeDescriptor} from './stageContext';
import {StageRuntime,type StageSize} from './stageRuntime';
import {createSceneShiftAdapter} from './SceneShiftRenderer.mjs';
import {createSceneShiftPresentationTask} from './sceneShiftPresentationTask';
import {diagnosticEvent} from '../../../services/diagnostics/diagnosticLog';

export interface SceneShiftProps extends Omit<WorkshopGeometryProps,'descriptor'> {descriptor:SceneShiftRuntimeDescriptor}
const clip=(x:number,low:number,hi:number)=>Number.isFinite(x)?Math.max(low,Math.min(hi,x)):low;
const fingerprint=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return h.toString(16);};
const frameHost=(p:SceneShiftProps,host:HTMLElement)=>{
    const raw=document.documentElement.dataset.nativeRoute;
    const nativeRoute=raw==='player'||raw==='stage'||raw==='settings'?raw:'unknown';
    const css=getComputedStyle(host), bounds=host.getBoundingClientRect();
    const preview=location.pathname==='/editor-stage.html';
    return {host:preview?'settings-preview':p.descriptor.target==='rear'?'rear':'player',preview,
        scope:p.descriptor.scope,documentVisible:!document.hidden,hostEnabled:p.enabled,nativeRoute,
        cssWidth:Math.round(bounds.width),cssHeight:Math.round(bounds.height),
        cssVisible:bounds.width>0&&bounds.height>0&&css.visibility==='visible'&&css.display!=='none',
        effectiveOpacity:clip(Number(css.opacity),0,1),showText:p.showText!==false};
};
const failureCode=(error:unknown)=>error instanceof Error&&/^[a-zA-Z][a-zA-Z0-9_.-]{0,60}$/.test(error.name)?error.name:'renderer-error';
export default React.memo(function SceneShiftStage(props:SceneShiftProps){
    const container=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),placeholder=useRef<HTMLDivElement>(null);
    const runtime=useRef<StageRuntime|null>(null),latest=useRef(props),resizeCurrent=useRef<(()=>void)|null>(null),painterRef=useRef<ReturnType<typeof createSceneShiftAdapter>|null>(null),ready=useRef<unknown>(null);
    latest.current=props;
    const presentationFence=useRef({notify:props.onSurfaceReady,request:props.surfaceRequest});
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
        let disposed=false,cancelReady:(()=>void)|undefined,lastPhase="";
        let painter:ReturnType<typeof createSceneShiftAdapter>;
        const enabled=()=>latest.current.enabled&&(latest.current.frameDriver?.visible()??!document.hidden);
        const invalidate=()=>runtime.current?.invalidate();
        try{painter=createSceneShiftAdapter(surface,invalidate,{composited:props.descriptor.target==='front'});painterRef.current=painter;}
        catch(error){diagnosticEvent('ui','error','workshop-scene-shift-failed',{id:props.descriptor.id,version:props.descriptor.versionCode,target:props.descriptor.target,phase:'init',...frameHost(props,host),errorType:failureCode(error)});latest.current.onSurfaceError?.();return;}
        const reduced=typeof window.matchMedia==='function'?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
        let firstPaint=false,contextLost=false;
        const presentationTask=props.descriptor.target==='front'&&!latest.current.frameDriver?createSceneShiftPresentationTask():null;
        presentationFence.current={notify:props.onSurfaceReady,request:props.surfaceRequest};
        const driver=new StageRuntime(currentContext.current,{
            enabled,continuous:()=>false,
            schedule:latest.current.frameDriver?.schedule??(callback=>{
                // First/new readiness paint must not depend on a possibly
                // discarded RAF. Draw one actual task; ongoing animation still
                // uses the graphics queue and its regular frame-rate budget.
                const notify=latest.current.onSurfaceReady;
                if(presentationTask&&(!firstPaint||notify&&ready.current!==notify))
                    return presentationTask.schedule(callback);
                return requestVisualizerAnimationFrame(callback);
            }),
            cancel:latest.current.frameDriver?.cancel??(handle=>{
                if(!presentationTask?.cancel(handle))cancelVisualizerAnimationFrame(handle);
            }),
            sample(){const p=latest.current;return {time:p.currentTime.get(),paused:p.paused===true,audio:NO_AUDIO};},
            onFrame(c,f,s){
                if(contextLost){const error=new Error('scene-shift-context-lost');error.name='CanvasContextLost';throw error;}
                const p=latest.current,area=s.safeArea;
                if(area.width<=0||area.height<=0)return;
                // Rear paper/scene uses the full physical panel; only lyrics use the camera-safe rect.
                const rear=c.target==='rear',paintW=rear?s.width:area.width,paintH=rear?s.height:area.height;
                const quality=getDevicePerformanceTier()==='low'?.66:1;
                const density=Math.max(.5,Math.min(2,(window.devicePixelRatio||1)*Math.max(.5,Math.min(1,getStageRenderScale(p.descriptor.id)))*quality,Math.sqrt(6000000/Math.max(1,paintW*paintH))));
                // Original Scene Shift timeline accepts negative values from positive lyric calibration.
                const raw=p.currentTime.get(),clock=Number.isFinite(raw)?clip(raw,-600,86400):f.lyricTime;
                const receipt=painter.render({lyrics:c.lyrics,duration:c.track.duration,width:paintW,height:paintH,density,
                    accent:c.appearance.theme.accent,fontStack:c.appearance.fontFamily,fontWeight:c.appearance.fontWeight,
                    lyricsScale:c.appearance.lyricsScale,showText:c.appearance.showText,transparent:c.appearance.transparent,hostOverlay:c.target==='rear'&&c.appearance.staticMode,
                    rearReading:rear?resolveRearWorkshopContentForViewport(area,'app'):undefined,rearClip:rear?area:undefined,
                    locale:document.documentElement.lang||navigator.language||'en',
                    wordColorsKey:wordsRef.current.key,wordColorOf:wordsRef.current.resolve,settings:p.descriptor.settings,
                    time:clock,still:c.appearance.staticMode||Boolean(reduced?.matches),
                    staticLineIndex:p.staticMode&&p.isPreviewMode?Math.max(0,p.currentLineIndex):-1});
                if(!receipt)return; // zero-size or unavailable engine is not a first frame
                firstPaint=true;
                const phase=(receipt.transparent?'transparent-':'paper-')+receipt.phase;
                // In explicitly transparent mode, the prelude/no-lyrics frame may otherwise
                // contain only tiny paper marks. Real track metadata gives a truthful waiting
                // state without fabricating lyrics, changing timeline, or forcing a paper fill.
                const showMetadata=receipt.transparent&&receipt.phase!=='lyrics'&&c.appearance.showText;
                const meta=placeholder.current;
                const metadataKey=showMetadata?c.track.title+'\n'+c.track.artist+'\n'+receipt.phase:'';
                if(meta&&meta.dataset.key!==metadataKey){
                    meta.dataset.key=metadataKey; meta.style.display=showMetadata?'grid':'none';
                    if(showMetadata){const [title,artist,status]=Array.from(meta.children);title.textContent=c.track.title||'当前歌曲';artist.textContent=c.track.artist;status.textContent=receipt.phase==='prelude'?'前奏':receipt.phase==='interlude'?'间奏':'暂无可显示歌词';}
                }
                surface.dataset.workshopPhase=phase;
                const phaseKey=fingerprint(c.track.instance)+':'+phase+':'+c.lyrics.length;
                if(phaseKey!==lastPhase){lastPhase=phaseKey;diagnosticEvent('ui','info','workshop-scene-shift-frame',{id:p.descriptor.id,version:p.descriptor.versionCode,target:p.descriptor.target,phase,width:surface.width,height:surface.height,lineCount:c.lyrics.length,firstLineStartMs:receipt.firstLyricTime===null?undefined:Math.round(clip(receipt.firstLyricTime,0,86400)*1000),positionMs:Math.round(clip(clock,0,86400)*1000),sections:receipt.sections,hostTransparent:c.appearance.transparent,stageTransparent:receipt.transparent,...frameHost(p,host)});}
                surface.dataset.workshopLine=String(f.lineIndex);surface.dataset.workshopWord=String(f.wordIndex);
                surface.dataset.workshopProgress=f.wordProgress.toFixed(3);surface.dataset.workshopLyricTime=clock.toFixed(3);
                // The original uses lyric timing/scene rhythm rather than PCM; never invent audio input.
                surface.dataset.workshopAudio='unavailable';
                const notify=p.onSurfaceReady;if(notify&&ready.current!==notify){
                    ready.current=notify;cancelReady?.();const track=c.track.instance;
                    cancelReady=(latest.current.frameDriver?.afterCommit??afterStageDomCommit)(()=>{
                        if(enabled()&&latest.current.onSurfaceReady===notify&&currentContext.current.track.instance===track)notify();
                        else if(ready.current===notify){ready.current=null;runtime.current?.invalidate();}
                    });
                }
            },
            onFailure(error){const p=latest.current;diagnosticEvent('ui','error','workshop-scene-shift-failed',{id:p.descriptor.id,version:p.descriptor.versionCode,target:p.descriptor.target,phase:'render',width:surface.width,height:surface.height,...frameHost(p,host),errorType:failureCode(error)});p.onSurfaceError?.();},
            onDispose(){cancelReady?.();presentationTask?.dispose();painter.dispose();painterRef.current=null;},
        });
        runtime.current=driver;ready.current=null;
        const release=props.currentTime.on('change',invalidate);
        const resize=()=>{const w=clip(host.clientWidth,0,4096),h=clip(host.clientHeight,0,4096),raw=latest.current.rearSafeArea;
            const left=raw?clip(raw.left,0,w):0,top=raw?clip(raw.top,0,h):0;
            const safeArea={left,top,width:raw?clip(raw.width,0,w-left):w,height:raw?clip(raw.height,0,h-top):h};
            const rear=latest.current.descriptor.target==='rear';
            surface.style.left=(rear?0:left)+'px';surface.style.top=(rear?0:top)+'px';surface.style.maxWidth=(rear?w:safeArea.width)+'px';surface.style.maxHeight=(rear?h:safeArea.height)+'px';
            const meta=placeholder.current;if(meta){meta.style.left=left+'px';meta.style.top=top+'px';meta.style.width=safeArea.width+'px';meta.style.height=safeArea.height+'px';}
            const s:StageSize={width:w,height:h,safeArea,orientation:w>=h?'landscape':'portrait'};driver.resize(s);};
        const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(host);
        const visibility=()=>driver.reconcile();
        // Even a paused song needs to invalidate if WebView loses its backing store.
        const contextLostEvent=()=>{contextLost=true;invalidate();};
        const contextRestoredEvent=()=>{contextLost=false;painter.clearFonts();invalidate();};
        surface.addEventListener('contextlost',contextLostEvent);surface.addEventListener('contextrestored',contextRestoredEvent);
        const fonts=()=>{if(!disposed)painter.clearFonts();};
        window.addEventListener('resize',resize);document.addEventListener('visibilitychange',visibility);document.fonts?.addEventListener('loadingdone',fonts);reduced?.addEventListener?.('change',invalidate);
        void document.fonts?.ready.then(fonts);
        const quality=subscribeStageQuality(resize);resizeCurrent.current=resize;resize();
        return()=>{disposed=true;runtime.current=null;resizeCurrent.current=null;observer?.disconnect();surface.removeEventListener('contextlost',contextLostEvent);surface.removeEventListener('contextrestored',contextRestoredEvent);window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);document.fonts?.removeEventListener('loadingdone',fonts);reduced?.removeEventListener?.('change',invalidate);quality();release();driver.dispose();};
    },[props.descriptor.id,props.descriptor.versionCode,props.currentTime]);
    // Clear the previous song artwork before the next layout/frame. The passive image load below
    // still owns decoding and guards late completion against its exact renderer/track.
    useLayoutEffect(()=>{painterRef.current?.setHostCover(null);},[props.trackInstance]);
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
    useLayoutEffect(()=>{
        const previous=presentationFence.current;
        const rearm=props.descriptor.target==='front'&&!props.frameDriver&&
            (previous.notify!==props.onSurfaceReady||previous.request!==props.surfaceRequest);
        presentationFence.current={notify:props.onSurfaceReady,request:props.surfaceRequest};
        runtime.current?.update(context,rearm);runtime.current?.reconcile();
    },[context,props.enabled,props.paused,props.descriptor,props.surfaceRequest,props.onSurfaceReady,wordColors]);
    useEffect(()=>{resizeCurrent.current?.();runtime.current?.reconcile();},[props.rearSafeArea]);
    return <div ref={container} style={{position:'absolute',inset:0,overflow:'hidden',pointerEvents:'none',opacity:props.visualizerOpacity??1}}><canvas ref={canvas} data-workshop-stage={props.descriptor.id} data-workshop-version={props.descriptor.versionCode} role="img" aria-label="换景歌词舞台" style={{position:'absolute',width:'100%',height:'100%',pointerEvents:'none'}}/><div ref={placeholder} data-workshop-placeholder style={{display:'none',position:'absolute',inset:0,pointerEvents:'none',placeContent:'center',textAlign:'center',padding:'12%',gap:8,color:theme.primaryColor,textShadow:'0 1px 5px rgba(0,0,0,.65)',fontFamily:resolveThemeFontStack(theme)}}><div style={{fontSize:'clamp(18px,5vw,36px)',fontWeight:600,overflowWrap:'anywhere'}}/><div style={{fontSize:'clamp(13px,3vw,20px)',opacity:.8,overflowWrap:'anywhere'}}/><div style={{fontSize:'clamp(11px,2.5vw,16px)',opacity:.65}}/></div></div>;
});
