import React,{useLayoutEffect,useMemo,useRef} from 'react';
import type {WorkshopStageProps} from '../WorkshopStageRenderer';
import {projectLyrics,makeStageContext,projectAudio,NO_AUDIO,type StageFrame,type ThirdBatchRuntimeDescriptor} from '../stageContext';
import {StageRuntime,type StageSize} from '../stageRuntime';
import {resolveRearWorkshopContentForViewport} from '../rearWorkshopLayout';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../../utils/fontStacks';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../../utils/stageSurfaceFrame';
import {getDevicePerformanceTier,getStageRenderScale,subscribeStageQuality} from '../../../../utils/stageQualityRuntime';
import VisualizerBackgroundRenderer from '../../backgrounds/VisualizerBackgroundRenderer';
import {thirdBatchBackdrop} from './backdropPolicy';
import {createReviewedHost,type ReviewedEntry} from './hostBridge';
import {loadReviewedStage,type ThirdBatchId} from './loaders';
import {THIRD_BATCH_METADATA,THIRD_BATCH_SCHEMAS} from '../../../../../shared/workshopThirdBatch.mjs';
// Original engines run in independent closures and consume the one authoritative host clock.
type Props=Omit<WorkshopStageProps,'descriptor'|'loadFont'|'verifyFont'>&{descriptor:ThirdBatchRuntimeDescriptor;fixedMode?:string};
const finite=(v:number,lo:number,hi:number)=>Number.isFinite(v)?Math.min(hi,Math.max(lo,v)):lo;
const backdrop=(p:Props)=>thirdBatchBackdrop(p.descriptor.id,p.descriptor.target,p.descriptor.settings.transparentBackground===true,p.background);
const transparent=(p:Props)=>backdrop(p).transparent;
export default React.memo(function ThirdBatchStage(props:Props){
 const root=useRef<HTMLDivElement>(null),host=useRef<HTMLDivElement>(null),empty=useRef<HTMLDivElement>(null),latest=useRef(props);
 const runtime=useRef<StageRuntime|null>(null),resizeNow=useRef<(()=>void)|null>(null),clearChangedTrack=useRef<(()=>void)|null>(null);
 latest.current=props;
 const projected=useMemo(()=>projectLyrics(props.lines),[props.lines]);
 const lyricDocument=useMemo(()=>JSON.stringify(projected),[projected]);
 const lines=useMemo(()=>projected.map((line,index)=>({...props.lines.find(l=>l.fullText===line.text&&l.startTime===line.startTime),
  fullText:line.text,startTime:line.startTime,endTime:line.endTime,words:line.words,translation:line.translation,romanization:line.romanization,id:String(index)})),[projected,props.lines]);
 const context=useMemo(()=>makeStageContext({target:props.descriptor.target,instance:props.trackInstance,title:props.songTitle,artist:props.songArtist,duration:props.duration,
  lyrics:projected,fontFamily:resolveThemeFontStack(props.theme),fontWeight:resolveThemeFontWeight(props.theme,600),lyricsScale:props.lyricsFontScale,subtitleScale:props.subtitleFontScale,
  transparent:transparent(props),showText:props.showText!==false,showTranslation:props.showSubtitleTranslation!==false,staticMode:props.staticMode===true,
  quality:getDevicePerformanceTier()==='low'?'low':'normal',theme:{primary:props.theme.primaryColor,accent:props.theme.accentColor,background:props.theme.backgroundColor}}),
  [props.descriptor.target,props.trackInstance,props.songTitle,props.songArtist,props.duration,projected,props.theme,props.lyricsFontScale,props.subtitleFontScale,props.staticMode,props.showText,props.showSubtitleTranslation,props.descriptor.settings.transparentBackground,props.background?.transparent,props.background?.mode]);
 const current=useRef({context,lines,lyricDocument});current.current={context,lines,lyricDocument};
 useLayoutEffect(()=>{
  const surface=root.current,container=host.current;if(!surface||!container)return;
  let dead=false,entry:ReviewedEntry|undefined,disposePainter:(()=>void)|undefined,frame:StageFrame|undefined,size:StageSize|undefined;
  let activate:Awaited<ReturnType<typeof loadReviewedStage>>|undefined,mountedTrack='',mountedDocument='',dirty=true,pendingMount=false;
  let readyCallback:unknown,readyRequest:number|undefined,cancelReady:(()=>void)|undefined;
  const events={frame:new Set<(n:number)=>void>(),time:new Set<(n:number)=>void>(),resize:new Set<(s:any)=>void>(),change:new Set<()=>void>()};
  const subscribe=<T,>(set:Set<T>,fn:T)=>{set.add(fn);return()=>{set.delete(fn);};};
  const mq=typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)'):null;
  const enabled=()=>!dead&&latest.current.enabled&&(latest.current.frameDriver?.visible()??!document.hidden);
  const drop=()=>{disposePainter?.();disposePainter=undefined;container.replaceChildren();for(const set of Object.values(events))set.clear();};
  const display=()=>({...latest.current,lyricsFontScale:latest.current.lyricsFontScale??1,showText:latest.current.showText!==false,
   showSubtitleTranslation:latest.current.showSubtitleTranslation!==false,subtitleContentMode:latest.current.subtitleContentMode??'translation'});
  const surfaceInfo=()=>{
   const w=size?.width??surface.clientWidth,h=size?.height??surface.clientHeight;
   const dpr=Math.min(2,(window.devicePixelRatio||1)*getStageRenderScale(latest.current.descriptor.id),Math.sqrt(3_000_000/Math.max(1,w*h)),2048/Math.max(1,w,h));
   return {target:latest.current.descriptor.target,transparent:transparent(latest.current),hostBackground:true,dprLimit:Math.max(.5,dpr),safeArea:size?.safeArea,backdropColor:latest.current.theme.backgroundColor};
  };
  // Cinerama uses theme identity to invalidate its compiled layers. Repeated getter calls
  // and equal native snapshots must keep the same object, including throughout a crossfade.
  let themeSource:Props['theme']|undefined,themeKey='',themeValue:any;
  const theme=()=>{
   const source=latest.current.theme;
   if(source!==themeSource){
    themeSource=source;const font=resolveThemeFontStack(source),weight=resolveThemeFontWeight(source,600);
    const key=JSON.stringify([source,font,weight]);
    if(!themeValue||key!==themeKey){themeKey=key;themeValue={...source,fontFamily:font,fontFamilyStack:[font],fontWeight:weight};}
   }
   return themeValue;
  };
  const transitions=new WeakMap<Animation,number>();
  const cinerama=props.descriptor.id==='ext:tingyu.cinerama';
  const bridge={
   get lyricDocumentKey(){return current.current.lyricDocument;},get lines(){return current.current.lines;},get song(){return{id:latest.current.trackInstance,title:latest.current.songTitle,artist:latest.current.songArtist,album:''};},
   get seed(){return String(latest.current.seed??latest.current.trackInstance);},get staticMode(){return latest.current.staticMode===true||mq?.matches===true;},
   get staticLineIndex(){return frame?.lineIndex??latest.current.currentLineIndex;},isPreview:props.staticMode===true,
   lyricTime:{get:()=>frame?.lyricTime??latest.current.currentTime.get()},getLineIndex:()=>frame?.lineIndex??-1,isPaused:()=>frame?.paused??true,
   getDuration:()=>latest.current.duration??0,getCoverUrl:()=>latest.current.coverUrl??null,getTheme:theme,getDisplay:display,getSurface:surfaceInfo,
   getSettings:()=>{const s={...latest.current.descriptor.settings};if(transparent(latest.current)&&'showCover' in s)s.showCover=false;return s;},
   audio:{getPower:()=>frame?.audio.power??0,getBands:()=>frame?.audio.bands??{bass:0,lowMid:0,mid:0,vocal:0,treble:0}},
   every:(ms:number,fn:()=>void)=>{let last=-Infinity;const step=(now:number)=>{if(now<last||now-last>=ms){last=now;fn();}};return subscribe(events.frame,step);},
   onFrame:(fn:(n:number)=>void)=>subscribe(events.frame,fn),onLyricTime:(fn:(n:number)=>void)=>subscribe(events.time,fn),
   onResize:(fn:(s:any)=>void)=>{const off=subscribe(events.resize,fn);if(size)fn({width:size.width,height:size.height});return off;},
   requestFrame:()=>stage.reconcile(true),onChange:(fn:()=>void)=>subscribe(events.change,fn),
  };
  const mount=()=>{
   if(!activate||!frame||!enabled())return;drop();mountedTrack=current.current.context.track.instance;mountedDocument=current.current.lyricDocument;
   entry=undefined;activate(createReviewedHost(e=>{entry=e;},()=>latest.current.theme));const painter=entry as ReviewedEntry|undefined;if(!painter)throw Error('workshop_renderer_missing');
   const mountPoint=document.createElement('div');mountPoint.style.cssText='position:absolute;inset:0;overflow:hidden;';container.appendChild(mountPoint);
   const result=painter.mount(mountPoint,bridge);if(typeof result==='function')disposePainter=result;
   dirty=true;
  };
  // Never show a frame left by another track while the asynchronous frame
  // driver is awaiting its first sample. Same-track revisions use the live
  // Cinerama program and preserve its mounted surface.
  clearChangedTrack.current=()=>{if(cinerama&&disposePainter&&mountedTrack!==current.current.context.track.instance){cancelReady?.();drop();mountedTrack='';readyCallback=undefined;readyRequest=undefined;}};
  const stage=new StageRuntime(current.current.context,{
   enabled,continuous:()=>true,schedule:props.frameDriver?.schedule??requestVisualizerAnimationFrame,cancel:props.frameDriver?.cancel??cancelVisualizerAnimationFrame,
   sample:()=>({time:latest.current.currentTime.get(),paused:latest.current.paused===true||mq?.matches===true,
    audio:THIRD_BATCH_METADATA[latest.current.descriptor.id].audioReactive&&!latest.current.paused&&!latest.current.staticMode&&(latest.current.audioBands.spectrum?.get()?.length??0)>0?projectAudio(true,latest.current.audioPower.get(),{bass:latest.current.audioBands.bass.get(),lowMid:latest.current.audioBands.lowMid.get(),mid:latest.current.audioBands.mid.get(),vocal:latest.current.audioBands.vocal.get(),treble:latest.current.audioBands.treble.get()}):NO_AUDIO}),
   onFrame(c,f,s){
    frame=f;size=s;if(!activate)return;
    // Original engines compile the lyric document at mount. Late downloads, corrections
    // and translations must refresh that snapshot; equal clock/config updates must not.
    if(!disposePainter||mountedTrack!==c.track.instance||!cinerama&&(mountedDocument!==current.current.lyricDocument||f.discontinuity&&f.lyricTime>0&&mountedTrack.length>0))mount();
    if(dirty){for(const fn of events.change)fn();dirty=false;}
    for(const fn of events.time)fn(f.lyricTime);for(const fn of events.frame)fn(f.lyricTime*1000);
    // CSS entrances/transitions share the lyric clock, including paused and seeked frames.
    const line=c.lyrics[f.lineIndex];const age=Math.max(0,(f.lyricTime-(line?.startTime??f.lyricTime))*1000);
    container.getBoundingClientRect();
    for(const animation of container.getAnimations({subtree:true})){
     animation.pause();
     if('transitionProperty' in animation){
      // Root opacity transitions are not line entrances. Resetting them to zero on
      // every lyric boundary hides the entire Huayu stage again.
      let origin=transitions.get(animation);
      if(origin===undefined){const end=Number(animation.effect?.getComputedTiming().endTime)||0;origin=f.lyricTime*1000-Math.min(age,end);transitions.set(animation,origin);}
      animation.currentTime=Math.max(0,f.lyricTime*1000-origin);
     }else animation.currentTime=age;
    }
    const p=latest.current,painted=container.querySelector('canvas') as HTMLCanvasElement|null;
    // DOM engines also paint backgrounds when lyrics are absent or text is disabled.
    // Require an actual engine root with layout, rather than the adapter's mount point.
    const domPainted=Array.from(container.firstElementChild?.children??[]).some(node=>{const box=node.getBoundingClientRect();return box.width>0&&box.height>0;});
    const fallback=p.descriptor.id==='ext:tingyu.cocteau-dreams'?container.querySelector<HTMLElement>('[data-workshop-cocteau-fallback]'):null;
    let valid=painted?painted.width>0&&painted.height>0&&(p.descriptor.id!=='ext:tingyu.cocteau-dreams'||painted.dataset.rendererPainted==='true'||!!fallback&&domPainted):domPainted;
    if(valid&&painted&&p.descriptor.id==='ext:tingyu.huayu'&&p.showText!==false&&readyCallback!==p.onSurfaceReady){
     const pixels=painted.getContext('2d')?.getImageData(0,0,painted.width,painted.height).data;
     valid=!!pixels?.some((alpha,index)=>index%16===3&&alpha>0);
    }
    if(!valid)return;
    const evidence=fallback??painted??container;evidence.dataset.workshopStage=p.descriptor.id;evidence.dataset.workshopVersion=String(p.descriptor.versionCode);evidence.dataset.workshopLine=String(f.lineIndex);evidence.dataset.workshopWord=String(f.wordIndex);evidence.dataset.workshopLyricTime=f.lyricTime.toFixed(3);
    if(p.fixedMode){evidence.dataset.fixedStage=p.fixedMode;evidence.dataset.fixedLine=String(f.lineIndex);evidence.dataset.fixedWord=String(f.wordIndex);evidence.dataset.fixedLyricTime=f.lyricTime.toFixed(3);}
    if(p.onSurfaceReady&&(readyCallback!==p.onSurfaceReady||readyRequest!==p.surfaceRequest)){
     readyCallback=p.onSurfaceReady;readyRequest=p.surfaceRequest;cancelReady?.();const notify=p.onSurfaceReady,request=p.surfaceRequest,instance=c.track.instance;
     cancelReady=(p.frameDriver?.afterCommit??afterStageDomCommit)(()=>{if(enabled()&&latest.current.onSurfaceReady===notify&&latest.current.surfaceRequest===request&&current.current.context.track.instance===instance&&evidence.isConnected)notify();});
    }
   },
   onResize(s){size=s;const safe=s.safeArea;const box={left:safe.left+'px',top:safe.top+'px',width:safe.width+'px',height:safe.height+'px'};Object.assign(container.style,{left:'0px',top:'0px',width:s.width+'px',height:s.height+'px'});if(empty.current)Object.assign(empty.current.style,box);container.dataset.workshopDprLimit=String(surfaceInfo().dprLimit);for(const fn of events.resize)fn({width:s.width,height:s.height});},
   onChange(){dirty=true;},onFailure(error){surface.dataset.workshopError=error instanceof Error?error.message:'renderer_failed';latest.current.onSurfaceError?.();drop();},onDispose(){cancelReady?.();drop();},
  });
  runtime.current=stage;
  const resize=()=>{
   const w=finite(surface.clientWidth,0,4096),h=finite(surface.clientHeight,0,4096),p=latest.current;
   const raw=p.rearSafeArea??{left:0,top:0,width:w,height:h};
   const safe=p.descriptor.target==='rear'?resolveRearWorkshopContentForViewport(raw,p.fixedMode?'lsp':'app'):raw;
   stage.resize({width:w,height:h,safeArea:safe,orientation:w>=h?'landscape':'portrait'});
  };
  resizeNow.current=resize;
  const observer=new ResizeObserver(resize);observer.observe(surface);
  // Some original Canvas engines clear their bitmap in a deferred ResizeObserver. Repaint once
  // after a real raster-size change, without running an idle animation loop while paused.
  const rasterObserver=new MutationObserver(records=>{if(records.some(r=>r.oldValue!==(r.target as Element).getAttribute(r.attributeName!))){dirty=true;stage.invalidate();}});
  rasterObserver.observe(container,{subtree:true,attributes:true,attributeFilter:['width','height'],attributeOldValue:true});
  const offTime=props.currentTime.on('change',()=>stage.invalidate());
  const visibility=()=>stage.reconcile(true),font=()=>{dirty=true;stage.reconcile(true);};
  document.addEventListener('visibilitychange',visibility);document.fonts?.addEventListener('loadingdone',font);mq?.addEventListener('change',font);
  const quality=subscribeStageQuality(resize);resize();
  pendingMount=true;void loadReviewedStage(props.descriptor.id).then(fn=>{if(!dead){activate=fn;pendingMount=false;stage.reconcile(true);}}).catch(()=>{if(!dead)latest.current.onSurfaceError?.();});
  void pendingMount;
  return()=>{dead=true;runtime.current=null;resizeNow.current=null;clearChangedTrack.current=null;observer.disconnect();rasterObserver.disconnect();offTime();quality();document.removeEventListener('visibilitychange',visibility);document.fonts?.removeEventListener('loadingdone',font);mq?.removeEventListener('change',font);stage.dispose();};
 },[props.descriptor.id,props.descriptor.versionCode,props.currentTime,props.frameDriver]);
 useLayoutEffect(()=>{clearChangedTrack.current?.();runtime.current?.update(context,true);runtime.current?.reconcile(true);},[context,props.descriptor.settings,props.paused,props.enabled,props.onSurfaceReady,props.surfaceRequest]);
 useLayoutEffect(()=>{resizeNow.current?.();},[props.rearSafeArea,lines.length]);
 const background=backdrop(props);
 return <div ref={root} role="img" aria-label={THIRD_BATCH_METADATA[props.descriptor.id].name} data-workshop-third={props.descriptor.id} style={{position:'absolute',inset:0,overflow:'hidden',pointerEvents:'none',opacity:props.visualizerOpacity??1,background:background.transparentRoot?'transparent':props.theme.backgroundColor}}>
  {background.render&&<div data-workshop-independent-background style={{position:'absolute',inset:0,pointerEvents:'none'}}>
   <VisualizerBackgroundRenderer config={props.background} theme={props.theme} isDaylight={props.isDaylight===true} coverUrl={props.coverUrl}
    audioPower={props.audioPower} audioBands={props.audioBands} seed={props.seed} staticMode={props.backgroundStaticMode===true||props.staticMode===true||!props.enabled} paused={props.paused===true||!props.enabled}/>
  </div>}
  <div ref={host} style={{position:'absolute',overflow:'hidden',pointerEvents:'none'}}/>
  {!lines.length&&props.showText!==false&&<div ref={empty} data-workshop-empty style={{position:'absolute',padding:'15%',boxSizing:'border-box',display:'grid',placeContent:'center',textAlign:'center',fontFamily:resolveThemeFontStack(props.theme),fontWeight:resolveThemeFontWeight(props.theme,600),color:props.theme.primaryColor}}>{props.songTitle}<small>{props.songArtist}</small></div>}
 </div>;
});
export function fixedThirdDescriptor(id:ThirdBatchId):ThirdBatchRuntimeDescriptor {
 const schema=THIRD_BATCH_SCHEMAS[id];return Object.freeze({id,versionCode:1,generation:0,target:'rear',scope:'manual',songIdentity:null,stage:Object.freeze({renderer:schema.renderer}),settings:Object.freeze(Object.fromEntries(schema.settings.map(s=>[s.id,s.default])))});
}
