// SPDX-License-Identifier: AGPL-3.0-only
// Trusted host adapter for the bundled original 52Hz v1.0.1 renderer. No mod runtime.
import React,{useLayoutEffect,useMemo,useRef} from 'react';
import type {WorkshopStageProps} from '../WorkshopStageRenderer';
import {projectLyrics,type SecondBatchRuntimeDescriptor} from '../stageContext';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../../utils/fontStacks';
import {getDevicePerformanceTier,getStageRenderScale,subscribeStageQuality} from '../../../../utils/stageQualityRuntime';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../../utils/stageSurfaceFrame';
import {createSceneShiftPresentationTask} from '../sceneShiftPresentationTask';
import {resolveRearWorkshopContentForViewport} from '../rearWorkshopLayout';
import {mount52Hz} from './hz52Original/stage.mjs';

export type Hz52FidelityProps=Omit<WorkshopStageProps,'descriptor'|'loadFont'|'verifyFont'>&{descriptor:SecondBatchRuntimeDescriptor;fixedMode?:string};
const bounded=(n:number|undefined,lo:number,hi:number,fallback=lo)=>typeof n==='number'&&Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):fallback;
export function hz52LineAt(lines:readonly {startTime:number;endTime:number}[],time:number){
    let lo=0,hi=lines.length-1,last=-1;
    while(lo<=hi){const m=(lo+hi)>>1;if(lines[m].startTime<=time){last=m;lo=m+1;}else hi=m-1;}
    return last>=0&&time<=lines[last].endTime?last:-1;
}
export default React.memo(function Hz52FidelityStage(props:Hz52FidelityProps){
    const container=useRef<HTMLDivElement>(null),latest=useRef(props);latest.current=props;
    const engine=useRef<ReturnType<typeof mount52Hz>|null>(null),updates=useRef(new Set<()=>void>()),ready=useRef<unknown>(null);
    const fence=useRef({notify:props.onSurfaceReady,request:props.surfaceRequest});
    const lyrics=useMemo(()=>projectLyrics(props.lines).map(line=>({fullText:line.text,startTime:line.startTime,endTime:line.endTime,words:line.words})),[props.lines]);
    const transparent=props.descriptor.settings.transparentBackground===true||(props.descriptor.target==='front'&&props.background?.transparent===true);
    const reduced=useRef(false);
    useLayoutEffect(()=>{
        const host=container.current;if(!host)return;
        let disposed=false,failed=false,firstPaint=false,cancelReady:(()=>void)|undefined,lastAudio=-Infinity;
        const motion=typeof window.matchMedia==='function'?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
        reduced.current=motion?.matches===true;
        const task=props.descriptor.target==='front'&&!props.frameDriver?createSceneShiftPresentationTask():null;
        const enabled=()=>!disposed&&!failed&&latest.current.enabled&&(latest.current.frameDriver?.visible()??!document.hidden)&&host.clientWidth>0&&host.clientHeight>0;
        const liveTime=()=>bounded(latest.current.currentTime.get(),0,86400,0);
        let frozenReducedTime=liveTime();
        const time=()=>reduced.current?frozenReducedTime:liveTime();
        const staticMode=()=>latest.current.staticMode===true||reduced.current;
        const actualAudio=()=>!staticMode()&&!latest.current.paused&&performance.now()-lastAudio<1000&&(latest.current.audioBands.spectrum?.get()?.length??0)>0;
        const audio={getPower:()=>bounded(latest.current.audioPower.get(),0,1),getBands:()=>{
            const b=latest.current.audioBands;return {bass:bounded(b.bass.get(),0,1),lowMid:bounded(b.lowMid.get(),0,1),mid:bounded(b.mid.get(),0,1),vocal:bounded(b.vocal.get(),0,1),treble:bounded(b.treble.get(),0,1)};
        },getSpectrum:()=>latest.current.audioBands.spectrum?.get()??null};
        const folium={theme:{resolveFontStack:()=>resolveThemeFontStack(latest.current.theme),resolveFontWeight:()=>resolveThemeFontWeight(latest.current.theme,500)}};
        const ctx={lines:lyrics,song:{title:props.songTitle??'',artist:props.songArtist??''},currentTime:{get:time},getLineIndex:()=>hz52LineAt(lyrics,time()),
            get staticMode(){return staticMode();},get staticLineIndex(){const p=latest.current;return p.staticMode&&p.isPreviewMode?Math.max(0,Math.min(lyrics.length-1,p.currentLineIndex)):null;},
            get audio(){return actualAudio()?audio:null;},getSettings:()=>latest.current.descriptor.settings,getDisplay:()=>({lyricsFontScale:bounded(latest.current.lyricsFontScale,.3,3,1)}),
            getTheme:()=>({...latest.current.theme,isDaylight:latest.current.isDaylight===true}),subscribe:(callback:()=>void)=>{updates.current.add(callback);return()=>{updates.current.delete(callback);};}};
        const resolution=()=>{
            const p=latest.current,w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);
            return Math.max(.5,Math.min(2,(window.devicePixelRatio||1)*getStageRenderScale(p.descriptor.id)*(getDevicePerformanceTier()==='low'?.7:1),Math.sqrt(4_000_000/(w*h)),2048/w,2048/h));
        };
        const safeArea=(w:number,h:number)=>{
            const p=latest.current,raw=p.descriptor.target==='rear'?p.rearSafeArea:undefined;
            const left=bounded(raw?.left,0,w),top=bounded(raw?.top,0,h),area={left,top,width:bounded(raw?.width,0,w-left,w-left),height:bounded(raw?.height,0,h-top,h-top)};
            return p.descriptor.target==='rear'?resolveRearWorkshopContentForViewport(area,p.fixedMode?'lsp':'app'):area;
        };
        const lost=(ev:Event)=>{ev.preventDefault();fail();};
        let observedCanvas:HTMLCanvasElement|null=null;
        const fail=()=>{if(disposed||failed)return;failed=true;engine.current?.dispose();latest.current.onSurfaceError?.();};
        const instance=mount52Hz(folium,host,ctx,{
            enabled,wallTime:()=>performance.now(),paused:()=>latest.current.paused===true||staticMode(),resolution,safeArea,lowQuality:()=>getDevicePerformanceTier()==='low',showText:()=>latest.current.showText!==false,
            schedule:(cb:(time:number)=>void)=>latest.current.frameDriver?.schedule(cb)??(task&&(!firstPaint||latest.current.onSurfaceReady!==ready.current)?task.schedule(cb):requestVisualizerAnimationFrame(cb)),
            cancel:(n:number)=>{if(latest.current.frameDriver)latest.current.frameDriver.cancel(n);else if(!task?.cancel(n))cancelVisualizerAnimationFrame(n);},failed:fail,
            rendered:(canvas:HTMLCanvasElement)=>{
                if(!enabled())return;firstPaint=true;
                if(observedCanvas!==canvas){observedCanvas?.removeEventListener('webglcontextlost',lost);observedCanvas=canvas;canvas.addEventListener('webglcontextlost',lost);}
                const p=latest.current,t=time(),line=hz52LineAt(lyrics,t),words=lyrics[line]?.words??[];let word=-1,progress=0;
                for(let i=0;i<words.length;i++){if(words[i].startTime<=t){word=i;progress=bounded((t-words[i].startTime)/Math.max(.001,words[i].endTime-words[i].startTime),0,1);}}
                Object.assign(canvas.dataset,{workshopStage:p.descriptor.id,workshopVersion:String(p.descriptor.versionCode),fixedStage:p.fixedMode??'',fixedVersion:p.fixedMode?String(p.descriptor.versionCode):'',workshopLine:String(line),workshopWord:String(word),workshopProgress:progress.toFixed(3),workshopLyricTime:t.toFixed(3),workshopAudio:actualAudio()?'available':'unavailable',fixedLine:String(line),fixedWord:String(word),fixedLyricTime:t.toFixed(3),workshopRenderer:'52hz-original-pixi'});
                const notify=p.onSurfaceReady;if(notify&&ready.current!==notify){ready.current=notify;cancelReady?.();cancelReady=(p.frameDriver?.afterCommit??afterStageDomCommit)(()=>{
                    if(enabled()&&latest.current.onSurfaceReady===notify&&latest.current.trackInstance===props.trackInstance)notify();
                    else if(ready.current===notify){ready.current=null;engine.current?.invalidate();}
                });}
            }
        });
        engine.current=instance;ready.current=null;
        const invalidate=()=>instance.invalidate();
        const change=()=>{for(const cb of updates.current)cb();instance.reconcile();};
        const signals=[props.currentTime,props.audioPower,props.audioBands.bass,props.audioBands.lowMid,props.audioBands.mid,props.audioBands.vocal,props.audioBands.treble];
        const releases=signals.map(s=>s.on('change',invalidate));
        if(props.audioBands.spectrum)releases.push(props.audioBands.spectrum.on('change',()=>{lastAudio=performance.now();invalidate();}));
        const visibility=()=>instance.reconcile(),motionChanged=()=>{frozenReducedTime=liveTime();reduced.current=motion?.matches===true;change();};
        document.addEventListener('visibilitychange',visibility);window.addEventListener('resize',change);motion?.addEventListener?.('change',motionChanged);
        const fontLoaded=()=>{if(!disposed)instance.rebuild();};document.fonts?.addEventListener('loadingdone',fontLoaded);void document.fonts?.ready.then(fontLoaded);
        const quality=subscribeStageQuality(change);
        return()=>{disposed=true;cancelReady?.();task?.dispose();releases.forEach(f=>f());quality();document.removeEventListener('visibilitychange',visibility);window.removeEventListener('resize',change);motion?.removeEventListener?.('change',motionChanged);document.fonts?.removeEventListener('loadingdone',fontLoaded);observedCanvas?.removeEventListener('webglcontextlost',lost);instance.dispose();updates.current.clear();if(engine.current===instance)engine.current=null;};
    },[props.descriptor.id,props.descriptor.versionCode,props.trackInstance,props.currentTime,props.audioPower,props.audioBands,props.frameDriver,props.staticMode,lyrics]);
    useLayoutEffect(()=>{
        const rearm=fence.current.notify!==props.onSurfaceReady||fence.current.request!==props.surfaceRequest;fence.current={notify:props.onSurfaceReady,request:props.surfaceRequest};if(rearm)ready.current=null;
        for(const cb of updates.current)cb();engine.current?.reconcile(rearm);
    },[props.descriptor.settings,props.theme,props.isDaylight,props.rearSafeArea,props.lyricsFontScale,props.showText,props.enabled,props.paused,props.currentLineIndex,props.surfaceRequest,props.onSurfaceReady]);
    return <div ref={container} role="img" aria-label="52Hz" style={{position:'absolute',inset:0,overflow:'hidden',pointerEvents:'none',background:transparent?'transparent':props.theme.backgroundColor,opacity:props.visualizerOpacity??1}}/>;
});