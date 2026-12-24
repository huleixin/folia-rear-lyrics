
import React,{useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import type {VisualizerSharedProps} from '../../definition';
import type {WorkshopStageProps} from '../WorkshopStageRenderer';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../../utils/fontStacks';
import {getDevicePerformanceTier,getStageRenderScale,subscribeStageQuality} from '../../../../utils/stageQualityRuntime';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../../utils/stageSurfaceFrame';
import {makeStageContext,projectLyrics,projectAudio,NO_AUDIO,type SecondBatchRuntimeDescriptor,type SecondBatchId,type SecondBatchRenderer,type Scalar} from '../stageContext';
import {StageRuntime,type StageSize} from '../stageRuntime';
import {resolveRearWorkshopContentForViewport} from '../rearWorkshopLayout';
import {createSceneShiftPresentationTask} from '../sceneShiftPresentationTask';
import {secondBatchSchema} from '../../../../../shared/workshopSecondBatch.mjs';
import {drawHz52} from './Hz52';
import {drawIronTime} from './IronTime';
import {drawWordTide} from './WordTide';
import {drawVinyl} from './Vinyl';
import {drawVinylFidelity,vinylFidelityNeedsFrame} from './VinylFidelity';
const Hz52Fidelity=React.lazy(()=>import('./Hz52FidelityStage'));
const IronTimeFidelity=React.lazy(()=>import('./IronTimeRenderer'));
const WordTideFidelity=React.lazy(()=>import('./WordTideFidelityStage'));

const DRAWERS={ 'hz52-canvas-v1':drawHz52,'iron-time-canvas-v1':drawIronTime,'word-tide-canvas-v1':drawWordTide,'vinyl-canvas-v1':drawVinyl };
const names:Record<SecondBatchId,string>={'ext:tingyu.hz52':'52Hz','ext:tingyu.iron-time':'IronTime','ext:tingyu.word-tide':'字潮','ext:tingyu.vinyl':'黑胶唱片'};
const finiteBound=(n:number,lo:number,hi:number)=>Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):lo;
type Props=Omit<WorkshopStageProps,'descriptor'|'loadFont'|'verifyFont'>&{descriptor:SecondBatchRuntimeDescriptor;fixedMode?:string};

export function fixedDescriptor(id:SecondBatchId,version:1|2=1):SecondBatchRuntimeDescriptor {
    const schema=secondBatchSchema(id,version);if(!schema)throw new Error("fixed_stage_schema");
    const settings=Object.freeze(Object.fromEntries(schema.settings.map(s=>[s.id,s.default])) as Record<string,Scalar>);
    return Object.freeze({id,versionCode:version,generation:0,target:'rear',scope:'manual',songIdentity:null,
        stage:Object.freeze({renderer:schema.renderer as SecondBatchRenderer}),settings});
}

/** Trusted statically bundled Canvas code only. All time and audio originate from the host;
 * data packs merely select one reviewed renderer and finite tuning schema. */
const CanvasSecondBatchStage=React.memo(function CanvasSecondBatchStage(props:Props) {
    const canvas=useRef<HTMLCanvasElement>(null),runtime=useRef<StageRuntime|null>(null),latest=useRef(props);
    const ready=useRef<unknown>(null),cover=useRef<CanvasImageSource|null>(null),resizeCurrent=useRef<(()=>void)|null>(null);
    const fence=useRef({notify:props.onSurfaceReady,request:props.surfaceRequest});
    latest.current=props;
    const lyricLines=useMemo(()=>projectLyrics(props.lines),[props.lines]);
    const theme=props.theme;
    const context=useMemo(()=>makeStageContext({
        target:props.descriptor.target,instance:props.trackInstance,title:props.songTitle,artist:props.songArtist,duration:props.duration,lyrics:lyricLines,
        fontFamily:resolveThemeFontStack(theme),fontWeight:resolveThemeFontWeight(theme,700),lyricsScale:props.lyricsFontScale,subtitleScale:props.subtitleFontScale,
        // The rear host can supply a transparent composition layer even when a
        // downloaded stage owns its backdrop. Preserve explicit per-stage transparency,
        // never inherit a host blend flag as a default empty camera-side background.
        transparent:props.descriptor.target==='rear'?props.descriptor.settings.transparentBackground===true:props.background?.transparent===true,showText:props.showText!==false,showTranslation:props.showSubtitleTranslation!==false&&!props.hideTranslationSubtitle,
        subtitleContentMode:props.subtitleContentMode,staticMode:props.staticMode===true,quality:getDevicePerformanceTier()==='low'?'low':'normal',
        theme:{primary:theme.primaryColor,accent:theme.accentColor,background:theme.backgroundColor}
    }),[props.descriptor.target,props.trackInstance,props.songTitle,props.songArtist,props.duration,lyricLines,theme,props.lyricsFontScale,props.subtitleFontScale,props.background?.transparent,props.descriptor.settings.transparentBackground,props.showText,props.showSubtitleTranslation,props.hideTranslationSubtitle,props.subtitleContentMode,props.staticMode]);
    const current=useRef(context);current.current=context;
    useLayoutEffect(()=>{
        const surface=canvas.current;if(!surface)return;
        const painter=surface.getContext('2d',{alpha:true,desynchronized:false});
        if(!painter){latest.current.onSurfaceError?.();return;}
        const task=props.descriptor.target==='front'&&!props.frameDriver?createSceneShiftPresentationTask():null;
        let firstPaint=false,contextLost=false,cancelReady:(()=>void)|undefined,lastSpectrum=-Infinity,spectrumTrack=latest.current.trackInstance;
        const reduced=typeof window.matchMedia==='function'?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
        const enabled=()=>latest.current.enabled&&(latest.current.frameDriver?.visible()??!document.hidden);
        const driver=new StageRuntime(current.current,{
            enabled,continuous:()=>false,
            needsPausedFrame:()=>latest.current.descriptor.id==="ext:tingyu.vinyl"&&latest.current.descriptor.versionCode===2&&vinylFidelityNeedsFrame(painter),
            schedule:props.frameDriver?.schedule??(cb=>!firstPaint||!!latest.current.onSurfaceReady&&latest.current.onSurfaceReady!==ready.current?task?task.schedule(cb):requestVisualizerAnimationFrame(cb):requestVisualizerAnimationFrame(cb)),
            cancel:props.frameDriver?.cancel??(n=>{if(!task?.cancel(n))cancelVisualizerAnimationFrame(n);}),
            sample(){
                const p=latest.current;
                if(p.trackInstance!==spectrumTrack){spectrumTrack=p.trackInstance;lastSpectrum=-Infinity;}
                const available=!p.paused&&!p.staticMode&&!reduced?.matches&&performance.now()-lastSpectrum<1000&&(p.audioBands.spectrum?.get()?.length??0)>0;
                return {time:p.currentTime.get(),paused:p.paused===true||!!reduced?.matches,audio:available?projectAudio(true,p.audioPower.get(),{
                    bass:p.audioBands.bass.get(),lowMid:p.audioBands.lowMid.get(),mid:p.audioBands.mid.get(),vocal:p.audioBands.vocal.get(),treble:p.audioBands.treble.get()
                }):NO_AUDIO};
            },
            onFrame(c,f,s){
                if(contextLost)throw new Error('workshop-canvas-context-lost');
                if(s.safeArea.width<=0||s.safeArea.height<=0)return;
                const p=latest.current;
                const draw=p.descriptor.id==="ext:tingyu.vinyl"&&p.descriptor.versionCode===2?drawVinylFidelity:DRAWERS[p.descriptor.stage.renderer];if(!draw)throw new Error('workshop-renderer');
                painter.setTransform(surface.width/s.width,0,0,surface.height/s.height,0,0);
                painter.save();try{painter.clearRect(0,0,s.width,s.height);draw(painter,reduced?.matches&&!c.appearance.staticMode?{...c,appearance:{...c.appearance,staticMode:true}}:c,f,s,p.descriptor.settings,cover.current);}finally{painter.restore();}
                firstPaint=true;
                surface.dataset.workshopLine=String(f.lineIndex);surface.dataset.workshopWord=String(f.wordIndex);
                surface.dataset.workshopProgress=f.wordProgress.toFixed(3);surface.dataset.workshopLyricTime=f.lyricTime.toFixed(3);
                surface.dataset.workshopAudio=f.audio.available?'available':'unavailable';
                surface.dataset.fixedLine=String(f.lineIndex);surface.dataset.fixedWord=String(f.wordIndex);surface.dataset.fixedLyricTime=f.lyricTime.toFixed(3);
                const notify=p.onSurfaceReady;if(notify&&ready.current!==notify){
                    ready.current=notify;cancelReady?.();const owner=c.track.instance;
                    cancelReady=(p.frameDriver?.afterCommit??afterStageDomCommit)(()=>{
                        if(enabled()&&latest.current.onSurfaceReady===notify&&current.current.track.instance===owner)notify();
                        else if(ready.current===notify){ready.current=null;runtime.current?.invalidate();}
                    });
                }
            },
            onFailure(){latest.current.onSurfaceError?.();},
            onDispose(){cancelReady?.();task?.dispose();surface.width=0;surface.height=0;}
        });
        runtime.current=driver;ready.current=null;
        const invalidate=()=>driver.invalidate();
        const signals=[props.currentTime,props.audioPower,props.audioBands.bass,props.audioBands.lowMid,props.audioBands.mid,props.audioBands.vocal,props.audioBands.treble];
        const release=signals.map(s=>s.on('change',invalidate));
        if(props.audioBands.spectrum)release.push(props.audioBands.spectrum.on('change',()=>{
            spectrumTrack=latest.current.trackInstance;lastSpectrum=performance.now();invalidate();
        }));
        const resize=()=>{
            const w=finiteBound(surface.clientWidth,0,4096),h=finiteBound(surface.clientHeight,0,4096);
            if(!w||!h){driver.resize({width:0,height:0,safeArea:{left:0,top:0,width:0,height:0},orientation:'portrait'});return;}
            const density=Math.max(.5,Math.min(2,(window.devicePixelRatio||1)*getStageRenderScale(latest.current.descriptor.id)*(getDevicePerformanceTier()==='low'?.7:1),
                Math.sqrt(4_000_000/(w*h)),2048/w,2048/h));
            const bw=Math.max(1,Math.round(w*density)),bh=Math.max(1,Math.round(h*density));
            if(surface.width!==bw||surface.height!==bh){surface.width=bw;surface.height=bh;}
            const raw=latest.current.rearSafeArea;
            const left=raw?finiteBound(raw.left,0,w):0,top=raw?finiteBound(raw.top,0,h):0;
            const area={left,top,width:raw?finiteBound(raw.width,0,w-left):w,height:raw?finiteBound(raw.height,0,h-top):h};
            // Backdrop remains full canvas; only content uses camera and host controls safe area.
            const safeArea=latest.current.descriptor.target==='rear'&&area.width>0&&area.height>0
                ?resolveRearWorkshopContentForViewport(area,latest.current.fixedMode?'lsp':'app'):area;
            const size:StageSize={width:w,height:h,safeArea,orientation:w>=h?'landscape':'portrait'};driver.resize(size);
        };
        resizeCurrent.current=resize;
        const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(surface);
        const visibility=()=>driver.reconcile(true);
        const lost=(ev:Event)=>{contextLost=true;ev.preventDefault();latest.current.onSurfaceError?.();};
        surface.addEventListener('contextlost',lost);
        window.addEventListener('resize',resize);document.addEventListener('visibilitychange',visibility);
        document.fonts?.addEventListener('loadingdone',invalidate);reduced?.addEventListener?.('change',invalidate);
        void document.fonts?.ready.then(invalidate);
        const quality=subscribeStageQuality(resize);resize();
        return()=>{runtime.current=null;resizeCurrent.current=null;observer?.disconnect();surface.removeEventListener('contextlost',lost);
            window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);document.fonts?.removeEventListener('loadingdone',invalidate);
            reduced?.removeEventListener?.('change',invalidate);quality();release.forEach(fn=>fn());driver.dispose();};
    },[props.descriptor.id,props.descriptor.versionCode,props.currentTime,props.audioPower,props.audioBands,props.frameDriver]);
    // Image belongs to exact current track; never keep stale cover on a new selected track.
    useLayoutEffect(()=>{cover.current=null;runtime.current?.invalidate();},[props.trackInstance,props.coverUrl,props.enabled]);
    useEffect(()=>{
        if(props.descriptor.id!=='ext:tingyu.vinyl'||!props.enabled||!props.coverUrl)return;
        const raw=props.coverUrl;let uri:URL;try{uri=new URL(raw,location.href);}catch{return;}
        if(uri.username||uri.password||!['https:','http:','blob:','data:'].includes(uri.protocol)||uri.protocol==='http:'&&uri.origin!==location.origin||
            uri.protocol==='data:'&&!/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i.test(raw))return;
        let disposed=false;const instance=props.trackInstance,img=new Image();
        img.crossOrigin='anonymous';img.decoding='async';
        img.onload=()=>{if(!disposed&&latest.current.trackInstance===instance&&latest.current.coverUrl===raw&&img.naturalWidth>0&&img.naturalHeight>0&&img.naturalWidth*img.naturalHeight<=16_000_000){cover.current=img;runtime.current?.invalidate();}};
        img.onerror=()=>{/* honest procedural disc-center fallback */};img.src=uri.href;
        return()=>{disposed=true;img.onload=null;img.onerror=null;cover.current=null;};
    },[props.coverUrl,props.trackInstance,props.descriptor.id,props.enabled]);
    useLayoutEffect(()=>{
        const rearm=fence.current.notify!==props.onSurfaceReady||fence.current.request!==props.surfaceRequest;
        fence.current={notify:props.onSurfaceReady,request:props.surfaceRequest};if(rearm)ready.current=null;
        runtime.current?.update(context,rearm);runtime.current?.reconcile(rearm);
    },[context,props.descriptor,props.enabled,props.paused,props.surfaceRequest,props.onSurfaceReady]);
    useLayoutEffect(()=>{resizeCurrent.current?.();runtime.current?.reconcile();},[props.rearSafeArea]);
    return <canvas ref={canvas} data-workshop-stage={props.descriptor.id} data-workshop-version={props.descriptor.versionCode}
      data-fixed-stage={props.fixedMode} data-fixed-version={props.fixedMode?props.descriptor.versionCode:undefined}
      role="img" aria-label={names[props.descriptor.id]} style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none',opacity:props.visualizerOpacity??1}}/>;
});
export default function SecondBatchStage(props:Props){
    if(props.descriptor.versionCode===2){
        if(props.descriptor.id==="ext:tingyu.hz52")return <Hz52Fidelity {...props}/>;
        if(props.descriptor.id==="ext:tingyu.iron-time")return <IronTimeFidelity {...props}/>;
        if(props.descriptor.id==="ext:tingyu.word-tide")return <WordTideFidelity {...props}/>;
    }
    return <CanvasSecondBatchStage {...props}/>;
}

export function FixedSecondBatch({id,mode,onFixedReady,onFixedError,...props}:VisualizerSharedProps&{id:SecondBatchId;mode:string;onFixedReady:()=>void;onFixedError:()=>void}) {
    const descriptor=useMemo(()=>fixedDescriptor(id,mode.includes("-v2-")?2:1),[id,mode]);
    return <SecondBatchStage {...props} descriptor={descriptor} fixedMode={mode} enabled={true} trackInstance={String(props.seed??props.songTitle??'no-track')} onSurfaceReady={onFixedReady} onSurfaceError={onFixedError}/>;
}
