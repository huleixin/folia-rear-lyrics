import React,{useEffect,useLayoutEffect,useMemo,useRef} from 'react';
import type {VisualizerSharedProps} from '../definition';
import {resolveThemeFontStack,resolveThemeFontWeight} from '../../../utils/fontStacks';
import {getDevicePerformanceTier,getStageRenderScale,subscribeStageQuality} from '../../../utils/stageQualityRuntime';
import {requestVisualizerAnimationFrame,cancelVisualizerAnimationFrame} from '../../../utils/visualizerFrameChannel';
import {afterStageDomCommit} from '../../../utils/stageSurfaceFrame';
import {makeStageContext,projectLyrics,projectAudio,NO_AUDIO,type GeometryRuntimeDescriptor,type StageContext,type StageFrame,type ProjectedLine} from './stageContext';
import {drawDeclarativeScene} from './drawDeclarativeScene';
import {StageRuntime,type StageSize} from './stageRuntime';

import type {WorkshopFrameDriver} from './stageRuntime';

export interface WorkshopGeometryProps extends VisualizerSharedProps {
    descriptor:GeometryRuntimeDescriptor;
    enabled:boolean;
    trackInstance:string;
    duration?:number;
    frameDriver?:WorkshopFrameDriver;
    surfaceRequest?:number;
    onSurfaceReady?:()=>void;
    onSurfaceError?:()=>void;
}
type Part={text:string;word:number};
type Piece=Part&{left:number;width:number;row:number};
const partsFor=(line:ProjectedLine):Part[]=>{
    if(!line.words.length)return [{text:line.text,word:-1}];
    const parts:Part[]=[];let at=0;
    for(let i=0;i<line.words.length;i++){
        const word=line.words[i];
        const position=line.text.indexOf(word.text,at);
        if(position===-1)continue;
        if(position>at)parts.push({text:line.text.slice(at,position),word:-1});
        parts.push({text:word.text,word:i});at=position+word.text.length;
    }
    if(at<line.text.length)parts.push({text:line.text.slice(at),word:-1});
    return parts.length?parts:[{text:line.text,word:-1}];
};
class LayoutCache {
    private line:ProjectedLine|null=null;
    private width=0; private font=''; private identity='';
    private pieces:Piece[]=[];
    private widths:number[]=[];
    get(ctx:CanvasRenderingContext2D,line:ProjectedLine,maxWidth:number,font:string,identity:string){
        if(line===this.line&&maxWidth===this.width&&font===this.font&&identity===this.identity)return {pieces:this.pieces,widths:this.widths};
        this.line=line;this.width=maxWidth;this.font=font;this.identity=identity;this.pieces=[];this.widths=[];
        const parts=partsFor(line);let row=0,left=0;
        // Wrap bounded safe text; preserve timing membership for each wrapped part.
        for(const part of parts){
            const width=ctx.measureText(part.text).width;
            const units=width>maxWidth?Array.from(part.text):[part.text];
            for(let i=0;i<units.length&&row<3;i++){
                const value=units[i], w=ctx.measureText(value).width;
                if(left+w>maxWidth&&left>0){this.widths[row]=left;row++;left=0;}
                if(row>=3)break;
                this.pieces.push({...part,text:value,left,width:w,row});left+=w;
            }
            if(row>=3)break;
        }
        if(row<3)this.widths[row]=left;
        return {pieces:this.pieces,widths:this.widths};
    }
}
function drawStage(canvas:HTMLCanvasElement,ctx:CanvasRenderingContext2D,context:StageContext,frame:StageFrame,size:StageSize,descriptor:GeometryRuntimeDescriptor,cache:LayoutCache){
    const area=size.safeArea, w=area.width,h=area.height;
    if(w<=0||h<=0)return;
    const {stage,settings}=descriptor;
    ctx.clearRect(0,0,size.width,size.height);
    if(stage.renderer==='lyrics-scene-v1')drawDeclarativeScene(ctx,context,frame,size,stage,settings);
    else if(!context.appearance.transparent){ctx.fillStyle=stage.backgroundColor;ctx.fillRect(0,0,size.width,size.height);}
    ctx.save();ctx.beginPath();ctx.rect(area.left,area.top,w,h);ctx.clip();
    ctx.translate(area.left,area.top);
    if(stage.renderer==='lyrics-geometry-v1'){
    const pulse=settings.audioReactive&&frame.audio.available&&!frame.paused&&!context.appearance.staticMode?(frame.audio.bands?.bass??0):0;
    const radius=Math.min(w,h)*(.12+.04*pulse)*settings.scale;
    ctx.save();ctx.translate(w*.5,h*.32);ctx.fillStyle=stage.accentColor;ctx.globalAlpha=.35+.30*pulse;
    ctx.beginPath();
    if(settings.shape==='circle')ctx.arc(0,0,radius,0,Math.PI*2);
    else if(settings.shape==='square')ctx.rect(-radius,-radius,radius*2,radius*2);
    else {ctx.moveTo(0,-radius);ctx.lineTo(radius,0);ctx.lineTo(0,radius);ctx.lineTo(-radius,0);ctx.closePath();}
    ctx.fill();ctx.restore();
    }
    if(context.appearance.showText&&settings.showLyrics){
        const line=context.lyrics[frame.lineIndex];const appearance=context.appearance;
        const text=line?.text||context.track.title||'',fontSize=Math.min(82,Math.max(12,Math.min(w*.065,h*.12)*appearance.lyricsScale));
        const font=appearance.fontWeight+' '+fontSize+'px '+appearance.fontFamily;
        ctx.font=font;ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle=stage.color;
        if(line){
            const {pieces,widths}=cache.get(ctx,line,w*.86,font,context.track.instance);
            for(const part of pieces){
                const x=(w-(widths[part.row]??w*.86))/2+part.left,y=h*.63+part.row*fontSize*1.17;
                ctx.fillStyle=stage.color;ctx.fillText(part.text,x,y);
                const progress=part.word<0?0:part.word<frame.wordIndex?1:part.word===frame.wordIndex?frame.wordProgress:0;
                if(progress>0){
                    ctx.save();ctx.beginPath();ctx.rect(x,y-fontSize,part.width*progress,fontSize*2);ctx.clip();ctx.fillStyle=stage.accentColor;
                    ctx.fillText(part.text,x,y);ctx.restore();
                }
            }
            if(appearance.showTranslation){
                const mode=appearance.subtitleContentMode;
                const captions=mode==='both'?[line.translation,line.romanization].filter(Boolean):mode==='none'?[]:mode==='romanization'?[line.romanization].filter(Boolean):[line.translation].filter(Boolean);
                const subtitleSize=Math.max(11,fontSize*.54*appearance.subtitleScale),captionSpacing=subtitleSize*1.25;
                const firstY=Math.min(h*.92-(captions.length-1)*captionSpacing,h*.63+Math.max(1,widths.length)*fontSize*1.2);
                ctx.font='400 '+subtitleSize+'px '+appearance.fontFamily;ctx.textAlign='center';ctx.fillStyle=stage.color;ctx.globalAlpha=.8;
                captions.forEach((caption,index)=>ctx.fillText(caption,w/2,firstY+index*captionSpacing,w*.87));
            }
        }else{
            ctx.textAlign='center';ctx.fillText(text,w/2,h*.65,w*.86);
            if(context.track.artist){ctx.font='400 '+Math.max(11,fontSize*.55)+'px '+appearance.fontFamily;ctx.globalAlpha=.8;ctx.fillText(context.track.artist,w/2,h*.75,w*.86);}
        }
    }
    ctx.restore();
    // Test/diagnostic fields contain timing indices and stage identity only, no account or media URL.
    canvas.dataset.workshopLine=String(frame.lineIndex);canvas.dataset.workshopWord=String(frame.wordIndex);
    canvas.dataset.workshopProgress=frame.wordProgress.toFixed(2);canvas.dataset.workshopAudio=frame.audio.available?'available':'unavailable';
}
export default React.memo(function WorkshopGeometryStage(props:WorkshopGeometryProps){
    const canvas=useRef<HTMLCanvasElement>(null),runtime=useRef<StageRuntime|null>(null),latest=useRef(props),ready=useRef<unknown>(null);
    latest.current=props;
    const lyrics=useMemo(()=>projectLyrics(props.lines),[props.lines]);
    const theme=props.theme;
    const context=useMemo(()=>makeStageContext({
        target:props.descriptor.target,instance:props.trackInstance,title:props.songTitle,artist:props.songArtist,duration:props.duration,lyrics,
        fontFamily:resolveThemeFontStack(theme),fontWeight:resolveThemeFontWeight(theme,600),
        lyricsScale:props.lyricsFontScale,subtitleScale:props.subtitleFontScale,transparent:props.background?.transparent===true,
        showText:props.showText!==false,showTranslation:props.showSubtitleTranslation!==false&&!props.hideTranslationSubtitle,subtitleContentMode:props.subtitleContentMode,
        staticMode:props.staticMode===true,quality:getDevicePerformanceTier()==='low'?'low':'normal',
        theme:{primary:theme.primaryColor,accent:theme.accentColor,background:theme.backgroundColor},
    }),[props.descriptor.target,props.trackInstance,props.songTitle,props.songArtist,props.duration,lyrics,theme,props.lyricsFontScale,props.subtitleFontScale,props.background?.transparent,props.showText,props.showSubtitleTranslation,props.hideTranslationSubtitle,props.subtitleContentMode,props.staticMode]);
    useLayoutEffect(()=>{
        const surface=canvas.current;if(!surface)return;
        const painter=surface.getContext('2d');
        if(!painter){latest.current.onSurfaceError?.();return;}
        let lastSpectrum=-Infinity, spectrumTrack=latest.current.trackInstance, cancelReady:(()=>void)|undefined;
        const cache=new LayoutCache();
        const enabled=()=>latest.current.enabled&&!document.hidden;
        const driver=new StageRuntime(context,{
            enabled,continuous:()=>false, // real host clock/audio changes request frames; no independent perpetual loop
            schedule:requestVisualizerAnimationFrame,cancel:cancelVisualizerAnimationFrame,
            sample(){
                const p=latest.current;
                if(p.trackInstance!==spectrumTrack){spectrumTrack=p.trackInstance;lastSpectrum=-Infinity;}
                const available=!p.paused&&!p.staticMode&&performance.now()-lastSpectrum<1000&&(p.audioBands.spectrum?.get()?.length??0)>0;
                return {time:p.currentTime.get(),paused:p.paused===true,audio:available?projectAudio(true,p.audioPower.get(),{
                    bass:p.audioBands.bass.get(),lowMid:p.audioBands.lowMid.get(),mid:p.audioBands.mid.get(),vocal:p.audioBands.vocal.get(),treble:p.audioBands.treble.get(),
                }):NO_AUDIO};
            },
            onFrame(c,f,s){
                drawStage(surface,painter,c,f,s,latest.current.descriptor,cache);
                const notify=latest.current.onSurfaceReady;
                if(notify&&ready.current!==notify){ready.current=notify;cancelReady?.();cancelReady=afterStageDomCommit(()=>{if(enabled()&&latest.current.onSurfaceReady===notify)notify();});}
            },
            onFailure(){latest.current.onSurfaceError?.();},
            onDispose(){cancelReady?.();surface.width=0;surface.height=0;},
        });
        runtime.current=driver;ready.current=null;
        const invalidate=()=>driver.invalidate();
        const sampleSpectrum=()=>{if(latest.current.trackInstance!==spectrumTrack)spectrumTrack=latest.current.trackInstance;lastSpectrum=performance.now();invalidate();};
        const signals=[props.currentTime,props.audioPower,props.audioBands.bass,props.audioBands.lowMid,props.audioBands.mid,props.audioBands.vocal,props.audioBands.treble];
        const release=signals.map(signal=>signal.on('change',invalidate));
        if(props.audioBands.spectrum)release.push(props.audioBands.spectrum.on('change',sampleSpectrum));
        const resize=()=>{
            const w=Math.max(0,Math.min(4096,surface.clientWidth)),h=Math.max(0,Math.min(4096,surface.clientHeight));
            const density=Math.min(2,window.devicePixelRatio||1)*Math.max(.5,Math.min(1,getStageRenderScale(latest.current.descriptor.id)));
            const bw=Math.min(2048,Math.max(1,Math.round(w*density))),bh=Math.min(2048,Math.max(1,Math.round(h*density)));
            if(surface.width!==bw||surface.height!==bh){surface.width=bw;surface.height=bh;}
            painter.setTransform(bw/Math.max(1,w),0,0,bh/Math.max(1,h),0,0);
            const raw=latest.current.rearSafeArea;
            const left=raw?Math.min(w,Math.max(0,raw.left)):0,top=raw?Math.min(h,Math.max(0,raw.top)):0;
            const size:StageSize={width:w,height:h,safeArea:{left,top,width:raw?Math.min(w-left,Math.max(0,raw.width)):w,height:raw?Math.min(h-top,Math.max(0,raw.height)):h},orientation:w>=h?'landscape':'portrait'};
            driver.resize(size);
        };
        const obs=typeof ResizeObserver==='function'?new ResizeObserver(resize):null;obs?.observe(surface);
        const visibility=()=>driver.reconcile();
        window.addEventListener('resize',resize);document.addEventListener('visibilitychange',visibility);
        const releaseQuality=subscribeStageQuality(resize);
        resize();
        return()=>{
            runtime.current=null;obs?.disconnect();window.removeEventListener('resize',resize);
            document.removeEventListener('visibilitychange',visibility);releaseQuality();release.forEach(fn=>fn());driver.dispose();
        };
    // The instance is keyed by verified id/version; settings, song, layout and pause update in place.
    },[props.descriptor.id,props.descriptor.versionCode,props.currentTime,props.audioPower,props.audioBands]);
    useLayoutEffect(()=>{runtime.current?.update(context);runtime.current?.reconcile();},[context,props.enabled,props.paused,props.descriptor,props.surfaceRequest,props.onSurfaceReady]);
    useEffect(()=>{runtime.current?.reconcile();},[props.rearSafeArea]);
    return <canvas ref={canvas} data-workshop-stage={props.descriptor.id} data-workshop-version={props.descriptor.versionCode}
        role="img" aria-label="Stage Workshop lyric geometry" style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none',opacity:props.visualizerOpacity??1}} />;
});