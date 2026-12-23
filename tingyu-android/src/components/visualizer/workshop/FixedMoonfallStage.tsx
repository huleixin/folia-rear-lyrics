/*! Moonfall / 月落星阶 © 2026 KaFuuChino2006 (Zilux2), Folium adapter furry-maimai-fork; TingYu host adaptation 2026-12-22. SPDX-License-Identifier: AGPL-3.0-only. Corresponding source and notices supplied with distribution. */
import React,{useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import type {VisualizerSharedProps} from '../definition';
import type {WorkshopFrameDriver} from './stageRuntime';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../utils/fontStacks';
import {getDevicePerformanceTier,getStageRenderScale,subscribeStageQuality} from '../../../utils/stageQualityRuntime';
import {loadImagePixels} from '../../../utils/colorExtractor';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../utils/stageSurfaceFrame';
import VisualizerBackgroundRenderer from '../backgrounds/VisualizerBackgroundRenderer';
import VisualizerSubtitleOverlay from '../VisualizerSubtitleOverlay';
import VisualizerHarmonyOverlay from '../VisualizerHarmonyOverlay';
import {useVisualizerRuntime} from '../runtime';
import {getLineRenderEndTime} from '../../../utils/lyrics/renderHints';
import {makeStageContext,projectLyrics,projectAudio,NO_AUDIO} from './stageContext';
import {StageRuntime,type StageSize} from './stageRuntime';
import {createMoonfallEngine,type MoonfallCover} from './MoonfallEngine.mjs';
import {resolveRearWorkshopCanvasLayout,resolveRearWorkshopContentForViewport,type RearWorkshopContent} from './rearWorkshopLayout';
import {moonfallOptions,projectMoonfallLines,coverColorsOfPixels} from './MoonfallHostAdapter.mjs';

type FixedProps=VisualizerSharedProps & {enabled:boolean;trackInstance:string;duration?:number;target:"front"|"rear";frameDriver?:WorkshopFrameDriver;surfaceRequest?:number;onSurfaceReady?:()=>void;onSurfaceError?:()=>void};
/** Actual pinned Folium/Zilux2 Canvas2D renderer; only audited compiled code, no downloaded script. */
const MODE="workshop-moonfall-fixed";
const FIXED_SETTINGS=Object.freeze({"transparentBackground":false,"quality":"1","camera":"0","travelDirection":"0","zoom":100,"tilt":0,"descent":60,"roll":0,"intro":"0","eccentricity":0,"sweep":45,"sway":0,"bank":0,"breath":0,"showLyrics":"1","arcSide":"0","font":"1","lyricColor":"0","fontSize":100,"letterGap":100,"inset":100,"arc":100,"slide":100,"entrance":780,"exit":840,"lyricWave":"1","highlight":80,"contrast":90,"spin":4,"rise":65,"width":100,"base":52,"waveDirection":"0","strength":95,"speed":100,"breadth":95,"spacing":105,"rail":"1","line":90,"threads":70,"runners":75,"runnerSpeed":85,"mainMoon":"1","satellites":"1","moonSize":75,"moonPhase":125,"lunarSpeed":80,"orbitRadius":100,"moonOrbit":45,"moonHalo":75,"smallMoons":"1","smallSize":100,"smallSpeed":90,"followCover":"1","palette":"0","decor":"1","constellation":"1","stars":75,"dust":55,"bloom":80,"sky":100,"ocean":"1","showEcho":"1","showAstrolabe":"1","echo":80,"astrolabe":75,"aurora":65,"sparks":75,"bass":65});
const FixedRenderer=React.memo(function MoonfallStage(props:FixedProps){
 const surface=useRef<HTMLDivElement>(null),frameHost=useRef<HTMLDivElement>(null),latest=useRef(props),runtime=useRef<StageRuntime|null>(null),ready=useRef<unknown>(null);
 latest.current=props;
 const lyrics=useMemo(()=>projectLyrics(props.lines),[props.lines]);
 const {activeLine,recentCompletedLine,nextLines}=useVisualizerRuntime({currentTime:props.currentTime,currentLineIndex:props.currentLineIndex,lines:props.lines,getLineEndTime:getLineRenderEndTime});
 const theme=props.theme;
 const context=useMemo(()=>makeStageContext({target:props.target,instance:props.trackInstance,title:props.songTitle,artist:props.songArtist,duration:props.duration,lyrics,
  fontFamily:resolveThemeFontStack(theme),fontWeight:resolveThemeFontWeight(theme,600),lyricsScale:props.lyricsFontScale,subtitleScale:props.subtitleFontScale,
  transparent:props.background?.transparent===true,showText:props.showText!==false,showTranslation:props.showSubtitleTranslation!==false&&!props.hideTranslationSubtitle,
  subtitleContentMode:props.subtitleContentMode,staticMode:props.staticMode===true,quality:getDevicePerformanceTier()==='low'?'low':'normal',
  theme:{primary:theme.primaryColor,accent:theme.accentColor,background:theme.backgroundColor}
 }),[props.target,props.trackInstance,props.songTitle,props.songArtist,props.duration,lyrics,theme,props.lyricsFontScale,props.subtitleFontScale,props.background?.transparent,props.showText,props.showSubtitleTranslation,props.hideTranslationSubtitle,props.subtitleContentMode,props.staticMode]);
 const lines=useMemo(()=>projectMoonfallLines(lyrics,(theme as {wordColors?:unknown}).wordColors),[lyrics,theme]);
 const options=useMemo(()=>moonfallOptions(FIXED_SETTINGS),[FIXED_SETTINGS]);
 const converted=useRef({lines,options,context});converted.current={lines,options,context};
 const cover=useRef<MoonfallCover|null>(null),coverEpoch=useRef(0),resizeCurrent=useRef<(()=>void)|null>(null);
 useEffect(()=>{
  const epoch=++coverEpoch.current;cover.current=null;runtime.current?.invalidate();
  const url=props.coverUrl;
  // The renderer never receives a URL from the package. Only the host's actual current-song cover
  // goes through TingYu's existing authorized image pipeline; quantization uses exact upstream logic.
  if(!options.followCover||!url||!props.enabled)return;
  void loadImagePixels(url,{silent:true}).then(pixels=>{
   if(epoch!==coverEpoch.current||!pixels)return;
   cover.current=coverColorsOfPixels(pixels);runtime.current?.invalidate();
  }).catch(()=>{});
  return ()=>{coverEpoch.current++;};
 },[props.coverUrl,props.trackInstance,options.followCover,props.enabled]);
 useLayoutEffect(()=>{
  const host=frameHost.current,outer=surface.current;
  if(!host||!outer)return;
  let disposed=false,cancelReady:(()=>void)|undefined;
  let engine:ReturnType<typeof createMoonfallEngine>;
  const enabled=()=>latest.current.enabled&&(latest.current.frameDriver?.visible()??!document.hidden);
  const maxDpr=()=>{
   const scale=Math.max(.5,Math.min(1,getStageRenderScale(MODE)));
   const low=getDevicePerformanceTier()==='low';
   return scale>=1&&!low?Infinity:Math.min(2,Math.max(1,window.devicePixelRatio||1))*scale*(low ? .66 : 1);
  };
  const rear=props.target==='rear';
  let reading:RearWorkshopContent|undefined;
  try{engine=createMoonfallEngine(host,{draft:{...converted.current.options},fontStack:converted.current.context.appearance.fontFamily,maxDpr,rearContent:rear?()=>reading:undefined});}
  catch{latest.current.onSurfaceError?.();return;}
  const canvas=engine.canvas;
  if(!canvas){engine.dispose();latest.current.onSurfaceError?.();return;}
  canvas.dataset.fixedStage=MODE;canvas.dataset.fixedVersion=String(1);
  // Front preserves original drag/zoom/reset. Rear is receive-only; don't interfere with system
  // camera/gesture controls, and don't add an independent touch bridge.
  canvas.style.pointerEvents=latest.current.target==='rear'?'none':'auto';
  let lastSpectrum=-Infinity,spectrumTrack=latest.current.trackInstance,appliedOptions='',appliedFont='',appliedLines=converted.current.lines;
  let staticLine=-2,staticLyrics=appliedLines;
  const driver=new StageRuntime(converted.current.context,{
   enabled,continuous:()=>true,schedule:latest.current.frameDriver?.schedule??requestVisualizerAnimationFrame,cancel:latest.current.frameDriver?.cancel??cancelVisualizerAnimationFrame,
   sample(){
    const p=latest.current;if(p.trackInstance!==spectrumTrack){spectrumTrack=p.trackInstance;lastSpectrum=-Infinity;}
    const available=!p.paused&&!p.staticMode&&performance.now()-lastSpectrum<1000&&(p.audioBands.spectrum?.get()?.length??0)>0;
    return {time:p.currentTime.get(),paused:p.paused===true,audio:available?projectAudio(true,p.audioPower.get(),{
     bass:p.audioBands.bass.get(),lowMid:p.audioBands.lowMid.get(),mid:p.audioBands.mid.get(),vocal:p.audioBands.vocal.get(),treble:p.audioBands.treble.get()
    }):NO_AUDIO};
   },
   onFrame(c,f,s){
    if(s.safeArea.width<1||s.safeArea.height<1)return;
    const p=latest.current,d=converted.current,optionsKey=JSON.stringify(d.options),font=c.appearance.fontFamily;
    if(optionsKey!==appliedOptions){engine.setSettings(d.options);appliedOptions=optionsKey;host.style.background=d.options.transparentBackground?'transparent':'#01041b';}
    if(font!==appliedFont){engine.setFont(font);appliedFont=font;}
    if(d.lines!==appliedLines){appliedLines=d.lines;staticLine=-2;}
    const selected=p.staticMode&&p.currentLineIndex>=0&&appliedLines[p.currentLineIndex]?p.currentLineIndex:-1;
    if(selected!==staticLine){staticLine=selected;staticLyrics=selected>=0?[appliedLines[selected]]:appliedLines;}
    const position=p.staticMode?(selected>=0?staticLyrics[0].timeMs+staticLyrics[0].durationMs-50:0):f.lyricTime*1000;
    const playing=!p.staticMode&&!f.paused;
    host.style.visibility=c.appearance.showText?'visible':'hidden';
    if(!c.appearance.showText)return;
    // f.lyricTime is the already-calibrated host clock. Never reapply the offset or invent audio.
    engine.update(position,playing,staticLyrics,0,p.staticMode?'':c.track.title,d.options.followCover?cover.current:null,
     playing&&f.audio.available?(f.audio.bands?.bass??f.audio.power??undefined):undefined,false);
    canvas.dataset.fixedLine=String(f.lineIndex);canvas.dataset.fixedWord=String(f.wordIndex);
    canvas.dataset.workshopProgress=f.wordProgress.toFixed(3);canvas.dataset.workshopAudio=f.audio.available?'available':'unavailable';
    canvas.dataset.fixedLyricTime=f.lyricTime.toFixed(3);
    // The original engine supports easing of camera manipulation even during pause.
    if(f.paused&&!p.staticMode&&engine.needsFrame())driver.invalidate();
    const notify=p.onSurfaceReady;
    if(notify&&ready.current!==notify&&canvas.width>0&&canvas.height>0){ready.current=notify;cancelReady?.();
     cancelReady=(latest.current.frameDriver?.afterCommit??afterStageDomCommit)(()=>{if(enabled()&&!disposed&&latest.current.onSurfaceReady===notify)notify();});
    }
   },
   onFailure(){latest.current.onSurfaceError?.();},
   onDispose(){cancelReady?.();engine.dispose();}
  });
  runtime.current=driver;ready.current=null;
  const invalidate=()=>driver.invalidate();
  const signalRelease=[props.currentTime,props.audioPower,props.audioBands.bass,props.audioBands.lowMid,props.audioBands.mid,props.audioBands.vocal,props.audioBands.treble].map(s=>s.on('change',invalidate));
  if(props.audioBands.spectrum)signalRelease.push(props.audioBands.spectrum.on('change',()=>{lastSpectrum=performance.now();invalidate();}));
  const resize=()=>{
   const w=Math.max(0,Math.min(4096,outer.clientWidth)),h=Math.max(0,Math.min(4096,outer.clientHeight)),raw=latest.current.rearSafeArea;
   const left=raw?Math.min(w,Math.max(0,raw.left)):0,top=raw?Math.min(h,Math.max(0,raw.top)):0;
   const width=raw?Math.min(w-left,Math.max(0,raw.width)):w,height=raw?Math.min(h-top,Math.max(0,raw.height)):h;
   const safeArea={left,top,width,height};
   const layout=rear?resolveRearWorkshopCanvasLayout(w,h,safeArea,'lsp'):undefined;
   const paint=layout?.paint??safeArea;
   reading=layout?.reading;
   host.style.left=paint.left+'px';host.style.top=paint.top+'px';
   host.style.width=paint.width+'px';host.style.height=paint.height+'px';
   const size:StageSize={width:paint.width,height:paint.height,safeArea,orientation:paint.width>=paint.height?'landscape':'portrait'};
   driver.resize(size);
  };
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(outer);
  const releaseQuality=subscribeStageQuality(resize),visibility=()=>driver.reconcile(),fonts=()=>{engine.invalidateFonts();invalidate();};
  window.addEventListener('resize',resize);document.addEventListener('visibilitychange',visibility);document.fonts?.addEventListener('loadingdone',fonts);
  const interaction=['pointerdown','pointermove','pointerup','pointercancel','wheel','dblclick'];
  interaction.forEach(event=>canvas.addEventListener(event,invalidate));
  resizeCurrent.current=resize;resize();
  return ()=>{disposed=true;runtime.current=null;resizeCurrent.current=null;observer?.disconnect();releaseQuality();signalRelease.forEach(fn=>fn());
   interaction.forEach(event=>canvas.removeEventListener(event,invalidate));window.removeEventListener('resize',resize);
   document.removeEventListener('visibilitychange',visibility);document.fonts?.removeEventListener('loadingdone',fonts);driver.dispose();};
 },[MODE,1,props.target,props.currentTime,props.audioPower,props.audioBands]);
 useLayoutEffect(()=>{runtime.current?.update(context);runtime.current?.reconcile();},[context,props.enabled,props.paused,FIXED_SETTINGS,props.surfaceRequest,props.onSurfaceReady,options,lines]);
 useEffect(()=>{resizeCurrent.current?.();runtime.current?.reconcile();},[props.rearSafeArea]);
 const safe=props.rearSafeArea;
 const subtitleSafe=safe?resolveRearWorkshopContentForViewport(safe,'lsp'):undefined;
 return <div ref={surface} data-fixed-stage-host={MODE} role="img" aria-label="月落星阶歌词舞台" style={{position:'absolute',inset:0,overflow:'hidden',opacity:props.visualizerOpacity??1}}>
  {options.transparentBackground===true && props.background?.transparent!==true && <div style={{position:'absolute',inset:0,pointerEvents:'none'}}>
    <VisualizerBackgroundRenderer config={props.background} theme={theme} isDaylight={props.isDaylight===true} coverUrl={props.coverUrl}
      audioPower={props.audioPower} audioBands={props.audioBands} seed={props.seed} staticMode={props.staticMode===true} paused={props.paused===true}/>
  </div>}
  <div ref={frameHost} style={{position:'absolute',inset:0,overflow:'hidden'}}/>
  <VisualizerSubtitleOverlay showText={props.showText!==false} activeLine={activeLine} recentCompletedLine={recentCompletedLine} nextLines={nextLines}
    theme={theme} subtitleTheme={props.subtitleTheme} translationFontSize="16px" upcomingFontSize="14px" subtitleFontScale={props.subtitleFontScale}
    isPlayerChromeHidden={props.isPlayerChromeHidden} subtitleOverlayOpacity={props.subtitleOverlayOpacity} subtitleOverlayBackground={props.subtitleOverlayBackground}
    subtitleUpcomingLyricsBlur={props.subtitleUpcomingLyricsBlur} hideTranslationSubtitle={props.hideTranslationSubtitle} showSubtitleTranslation={props.showSubtitleTranslation}
    subtitleContentMode={props.subtitleContentMode} subtitleOverlayLayout={props.subtitleOverlayLayout} rearSafeArea={subtitleSafe}/>
  <VisualizerHarmonyOverlay currentTime={props.currentTime} lines={props.lines} showText={props.showText!==false} theme={theme} subtitleTheme={props.subtitleTheme}
    isPlayerChromeHidden={props.isPlayerChromeHidden} hideTranslationSubtitle={props.hideTranslationSubtitle} showSubtitleTranslation={props.showSubtitleTranslation}
    subtitleContentMode={props.subtitleContentMode} showHarmonySubtitle={props.showHarmonySubtitle} harmonySubtitleBackground={props.harmonySubtitleBackground}
    subtitleFontScale={props.subtitleFontScale} rearSafeArea={subtitleSafe}/>
 </div>;
});

export default function FixedStage({onFixedReady,onFixedError,...props}:VisualizerSharedProps & {onFixedReady:()=>void;onFixedError:()=>void}){return <FixedRenderer {...props} onSurfaceReady={onFixedReady} onSurfaceError={onFixedError} target="rear" enabled={true} trackInstance={String(props.seed??props.songTitle??"no-track")}/>;}
