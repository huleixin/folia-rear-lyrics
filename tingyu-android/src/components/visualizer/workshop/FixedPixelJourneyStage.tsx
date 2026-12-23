/** Trusted host adapter for Pixel Journey. AGPL-3.0; original engine, no remote executable. */
import React,{useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import type {VisualizerSharedProps} from '../definition';
import type {WorkshopFrameDriver} from './stageRuntime';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../utils/fontStacks';
import {getDevicePerformanceTier,subscribeStageQuality} from '../../../utils/stageQualityRuntime';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../utils/stageSurfaceFrame';
import {makeStageContext,projectLyrics,projectAudio,NO_AUDIO} from './stageContext';
import {StageRuntime,type StageSize} from './stageRuntime';
import {resolveRearWorkshopCanvasLayout} from './rearWorkshopLayout';
import {projectPixelSong,pixelOptionsFor} from './PixelJourneyAdapter.mjs';
import type {PixelEngine} from './PixelJourneyEngine.mjs';

type FixedProps=VisualizerSharedProps & {enabled:boolean;trackInstance:string;duration?:number;target:"front"|"rear";frameDriver?:WorkshopFrameDriver;surfaceRequest?:number;onSurfaceReady?:()=>void;onSurfaceError?:()=>void};
const MODE="workshop-pixel-journey-fixed";
const FIXED_SETTINGS=Object.freeze({"transparentBackground":false,"scenes":0,"acts":0,"speed":100,"motion":100,"fox":1,"size":100,"translation":1,"sparks":100,"scan":0,"contrast":15,"interval":24,"magic":1,"detail":1,"camera":0,"depth":100});
const FixedRenderer=React.memo(function PixelJourneyStage(props:FixedProps){
    const host=useRef<HTMLDivElement>(null),runtime=useRef<StageRuntime|null>(null),latest=useRef(props),ready=useRef<unknown>(null);
    latest.current=props;
    const lyrics=useMemo(()=>projectLyrics(props.lines),[props.lines]);
    const theme=props.theme, staticIndex=props.staticMode&&Number.isInteger(props.currentLineIndex)?props.currentLineIndex:-1;
    const context=useMemo(()=>makeStageContext({
        target:props.target,instance:props.trackInstance,title:props.songTitle,artist:props.songArtist,duration:props.duration,lyrics,
        fontFamily:resolveThemeFontStack(theme),fontWeight:resolveThemeFontWeight(theme,600),lyricsScale:props.lyricsFontScale,subtitleScale:props.subtitleFontScale,
        transparent:props.background?.transparent===true,showText:props.showText!==false,showTranslation:props.showSubtitleTranslation!==false&&!props.hideTranslationSubtitle,
        subtitleContentMode:props.subtitleContentMode,staticMode:props.staticMode===true,quality:getDevicePerformanceTier()==='low'?'low':'normal',
        theme:{primary:theme.primaryColor,accent:theme.accentColor,background:theme.backgroundColor},
    }),[props.target,props.trackInstance,props.songTitle,props.songArtist,props.duration,lyrics,theme,props.lyricsFontScale,props.subtitleFontScale,props.background?.transparent,props.showText,props.showSubtitleTranslation,props.hideTranslationSubtitle,props.subtitleContentMode,props.staticMode]);
    const colors=useMemo(()=>(theme.wordColors??[]).slice(0,128).filter(x=>typeof x?.word==='string'&&typeof x?.color==='string').map(x=>({word:x.word.slice(0,128),color:x.color.slice(0,16)})),[theme.wordColors]);
    const song=useMemo(()=>projectPixelSong(context,props.songAlbum,colors,staticIndex),[context.track.instance,context.track.title,context.track.artist,context.track.duration,lyrics,context.appearance.showTranslation,context.appearance.subtitleContentMode,props.songAlbum,colors,staticIndex]);
    const songRef=useRef(song),contextRef=useRef(context),resizeRef=useRef<(()=>void)|null>(null);
    songRef.current=song;contextRef.current=context;
    useLayoutEffect(()=>{
        const surface=host.current;if(!surface)return;
        let disposed=false,engine:PixelEngine|null=null,cleanup=()=>{},cancelReady:(()=>void)|undefined;
        const enabled=()=>latest.current.enabled&&(latest.current.frameDriver?.visible()??!document.hidden);
        const init=async()=>{
            // The engine is bundled app code, never loaded from a package or arbitrary URL.
            const {createPixelEngine}=await import('./PixelJourneyEngine.mjs');
            if(disposed)return;
            engine=createPixelEngine(surface);
            const canvas=engine.canvas;
            canvas.style.imageRendering='pixelated';
            canvas.dataset.fixedStage=MODE;canvas.dataset.fixedVersion=String(1);
            canvas.setAttribute('role','img');canvas.removeAttribute('aria-hidden');canvas.setAttribute('aria-label','像素旅途舞台');
            let lastSpectrum=-Infinity,spectrumTrack=latest.current.trackInstance,lastTime=NaN,lastKey='',force=true;
            const reducedQuery=window.matchMedia?.('(prefers-reduced-motion: reduce)');
            let rearFit:ReturnType<typeof resolveRearWorkshopCanvasLayout>['normalizedReading'];
            const driver=new StageRuntime(contextRef.current,{
                enabled,continuous:()=>false,schedule:latest.current.frameDriver?.schedule??requestVisualizerAnimationFrame,cancel:latest.current.frameDriver?.cancel??cancelVisualizerAnimationFrame,
                sample(){
                    const p=latest.current;
                    if(p.trackInstance!==spectrumTrack){spectrumTrack=p.trackInstance;lastSpectrum=-Infinity;}
                    const available=!p.paused&&!p.staticMode&&performance.now()-lastSpectrum<1000&&(p.audioBands.spectrum?.get()?.length??0)>0;
                    return {time:p.currentTime.get(),paused:p.paused===true,audio:available?projectAudio(true,p.audioPower.get(),{
                        bass:p.audioBands.bass.get(),lowMid:p.audioBands.lowMid.get(),mid:p.audioBands.mid.get(),vocal:p.audioBands.vocal.get(),treble:p.audioBands.treble.get()
                    }):NO_AUDIO};
                },
                onFrame(c,f,s){
                    if(!engine||s.safeArea.width<1||s.safeArea.height<1)return;
                    const p=latest.current;
                    const opts=pixelOptionsFor(FIXED_SETTINGS,c);
                    const {transparent,...options}=opts;
                    const activeSong=songRef.current,staticLine=c.appearance.staticMode?activeSong.lines[0]:undefined;
                    const ms=staticLine?staticLine.timeMs+Math.min(staticLine.durationMs*.62,4200):Math.max(0,f.lyricTime*1000);
                    const quiet=c.appearance.staticMode||reducedQuery?.matches===true;
                    // Keep upstream paused rendering frozen at its real lyric clock, not at time zero.
                    const pulse=quiet||f.paused?0:f.audio.available?(f.audio.power??0):0;
                    const key=JSON.stringify([options,transparent,c.appearance.fontFamily,c.appearance.showText,quiet,p.surfaceRequest]);
                    if(!force&&!f.discontinuity&&lastTime===ms&&lastKey===key)return;
                    force=false;lastTime=ms;lastKey=key;
                    if(c.appearance.showText){
                        engine.setFont(c.appearance.fontFamily);
                        engine.draw(activeSong,ms,options,pulse,quiet,transparent,rearFit);
                    }
                    canvas.style.visibility=c.appearance.showText?'visible':'hidden';
                    canvas.dataset.fixedLine=String(f.lineIndex);canvas.dataset.fixedWord=String(f.wordIndex);
                    canvas.dataset.workshopProgress=f.wordProgress.toFixed(3);canvas.dataset.workshopAudio=f.audio.available?'available':'unavailable';
                    canvas.dataset.fixedLyricTime=f.lyricTime.toFixed(3);
                    const notify=p.onSurfaceReady;
                    if(notify&&ready.current!==notify){ready.current=notify;cancelReady?.();cancelReady=(latest.current.frameDriver?.afterCommit??afterStageDomCommit)(()=>{if(enabled()&&latest.current.onSurfaceReady===notify)notify();});}
                },
                onChange(){force=true;},
                onResize(s){
                    if(!engine)return;
                    const layout=latest.current.target==='rear'
                        ? resolveRearWorkshopCanvasLayout(s.width,s.height,s.safeArea,'lsp') : undefined;
                    const paint=layout?.paint??s.safeArea;
                    rearFit=layout?.normalizedReading;
                    canvas.style.position='absolute';canvas.style.left=paint.left+'px';canvas.style.top=paint.top+'px';
                    canvas.style.width=paint.width+'px';canvas.style.height=paint.height+'px';
                    engine.resize(paint.width,paint.height);force=true;
                },
                onFailure(){latest.current.onSurfaceError?.();},
                onDispose(){cancelReady?.();engine?.dispose();engine=null;}
            });
            runtime.current=driver;ready.current=null;
            const invalidate=()=>driver.invalidate();
            const signals=[props.currentTime,props.audioPower,props.audioBands.bass,props.audioBands.lowMid,props.audioBands.mid,props.audioBands.vocal,props.audioBands.treble];
            const release=signals.map(signal=>signal.on('change',invalidate));
            if(props.audioBands.spectrum)release.push(props.audioBands.spectrum.on('change',()=>{if(latest.current.trackInstance!==spectrumTrack)spectrumTrack=latest.current.trackInstance;lastSpectrum=performance.now();invalidate();}));
            const resize=()=>{
                const w=Math.max(0,Math.min(4096,surface.clientWidth)),h=Math.max(0,Math.min(4096,surface.clientHeight));
                const raw=latest.current.rearSafeArea;
                const left=raw?Math.min(w,Math.max(0,raw.left)):0,top=raw?Math.min(h,Math.max(0,raw.top)):0;
                const size:StageSize={width:w,height:h,safeArea:{left,top,width:raw?Math.min(w-left,Math.max(0,raw.width)):w,height:raw?Math.min(h-top,Math.max(0,raw.height)):h},orientation:w>=h?'landscape':'portrait'};
                driver.resize(size);
            };
            const observer=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;observer?.observe(surface);
            const visibility=()=>driver.reconcile(), reduced=()=>{force=true;invalidate();};
            window.addEventListener('resize',resize);document.addEventListener('visibilitychange',visibility);
            reducedQuery?.addEventListener?.('change',reduced);
            const quality=subscribeStageQuality(resize);
            resizeRef.current=resize;
            cleanup=()=>{runtime.current=null;resizeRef.current=null;observer?.disconnect();window.removeEventListener('resize',resize);document.removeEventListener('visibilitychange',visibility);reducedQuery?.removeEventListener?.('change',reduced);quality();release.forEach(fn=>fn());driver.dispose();};
            resize();
        };
        void init().catch(()=>{if(!disposed){cleanup();engine?.dispose();engine=null;latest.current.onSurfaceError?.();}});
        return ()=>{disposed=true;cleanup();cancelReady?.();engine?.dispose();};
    },[MODE,1,props.currentTime,props.audioPower,props.audioBands]);
    useLayoutEffect(()=>{runtime.current?.update(context);runtime.current?.reconcile();},[context,song,props.enabled,props.paused,FIXED_SETTINGS,props.surfaceRequest,props.onSurfaceReady]);
    useEffect(()=>{resizeRef.current?.();},[props.rearSafeArea]);
    return <div ref={host} style={{position:'absolute',inset:0,overflow:'hidden',pointerEvents:'none',opacity:props.visualizerOpacity??1}}/>;
});

export default function FixedStage({onFixedReady,onFixedError,...props}:VisualizerSharedProps & {onFixedReady:()=>void;onFixedError:()=>void}){return <FixedRenderer {...props} onSurfaceReady={onFixedReady} onSurfaceError={onFixedError} target="rear" enabled={true} trackInstance={String(props.seed??props.songTitle??"no-track")}/>;}
