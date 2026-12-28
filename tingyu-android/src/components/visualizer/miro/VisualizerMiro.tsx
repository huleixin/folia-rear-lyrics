// SPDX-License-Identifier: AGPL-3.0-or-later
// Folia v0.8.6 VisualizerMiro adaptation (AGPL); mobile-safe Canvas2D, no font-stroke model.
import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { resolveThemeFontStack, resolveThemeFontWeight, resolveThemeTranslationFontStack } from '../../../utils/fontStacks';
import { resolveLyricSubtitleTracks, resolveSubtitleContentMode } from '../../../utils/lyrics/alternateText';
import { getRearSafeInset } from '../../../utils/visualizerSurface';
import { resolveStageRenderRatio } from '../../../utils/stageRenderBudget';
import { requestVisualizerAnimationFrame, cancelVisualizerAnimationFrame } from '../../../utils/visualizerFrameChannel';
import { getStagePowerPolicy } from '../../../utils/stagePowerPolicy';
import { useStageRenderScale } from '../../../hooks/useStageRenderQuality';
import { getRearQuality } from '../../../utils/stagePowerPolicy';
import type { VisualizerSharedProps } from '../definition';
import VisualizerShell from '../VisualizerShell';
import { normalizeMiroTuning } from './types';
import { miroPage, miroPageMotion, miroTiming, readableMiroText, swapMiroLine, miroLineAt } from './miroTiming';
import { drawMiroPaper, miroPalette } from './miroPaper';
import { drawMiroInk } from './miroInk';
import { drawMiroSnow } from './miroSnow';
import { useRearStageReadingArea } from '../RearStageReadingArea';

const VisualizerMiro: React.FC<VisualizerSharedProps> = props => {
    const { currentTime, lines: original, theme, subtitleTheme = theme, audioPower, audioBands,
        showText = true, isDaylight = false, lyricsFontScale = 1, subtitleFontScale = 1, hideTranslationSubtitle,
        subtitleContentMode, showSubtitleTranslation, songTitle, songArtist, staticMode, backgroundStaticMode, paused, isPreviewMode } = props;
    const { transparent: hidePaper, swapTranslation, keywordColors, themeColorMix, snowNight } = normalizeMiroTuning(props.miroTuning);
    const transparent = hidePaper || Boolean(props.background?.transparent);
    const snow = snowNight && !transparent;
    const lines = useMemo(() => swapTranslation ? original.map((item, i) => swapMiroLine(item, original[i + 1]?.startTime)) : original, [original, swapTranslation]);
    const ref = useRef<HTMLCanvasElement>(null);
    const backgroundRef=useRef<HTMLCanvasElement>(null);
    const paperTheme = useMemo(() => theme.fontFamily?.trim() ? theme : { ...theme, fontStyle: 'serif' as const, fontFamily: snow ? 'KaiTi' : 'SimSun' }, [theme, snow]);
    const weight = resolveThemeFontWeight(paperTheme, 400);
    const scale = useStageRenderScale('miro');
    const safe = useRearStageReadingArea(props.rearSafeArea ?? getRearSafeInset() ?? undefined);
    useLayoutEffect(() => {
        const canvas = ref.current, ctx = canvas?.getContext('2d'), backdrop=backgroundRef.current, backgroundCtx=backdrop?.getContext('2d');
        if (!canvas || !ctx || !backdrop || !backgroundCtx) return;
        const family=resolveThemeFontStack(paperTheme), subFamily=subtitleTheme.fontFamily?resolveThemeTranslationFontStack(subtitleTheme):'Georgia, serif';
        const mode=resolveSubtitleContentMode(subtitleContentMode, showSubtitleTranslation), subWeight=resolveThemeFontWeight(subtitleTheme,400);
        const palette=miroPalette(paperTheme,subtitleTheme,isDaylight,themeColorMix), color=snow?'#fff9ee':palette.ink;
        const frozen=staticMode||backgroundStaticMode;
        let viewW=0,viewH=0,width=0,height=0,left=0,top=0,margin=0,frame=0;
        let page: ReturnType<typeof preparePage> | null=null;
        let lastTime=NaN, lastPaperTime=NaN;
        function preparePage(index:number){
            const line=lines[index], next=lines[index+1]?.startTime??Infinity;
            const timeline=miroTiming(line,next,keywordColors?paperTheme.wordColors:undefined);
            const tracks=resolveLyricSubtitleTracks(line,hideTranslationSubtitle?'none':mode,readableMiroText);
            ctx!.font=`${weight} 100px ${family}`;
            const advances=timeline.map(g=>ctx!.measureText(g.char).width/100+.065);
            const total=advances.reduce((sum,v)=>sum+v,0);
            const desired=Math.max(1,Math.min(height*.23,height*(snow ? .108 : .136)*lyricsFontScale));
            // Long mobile/rear lines are wrapped in a bounded number of rows, instead of the
            // desktop's narrow single line becoming unreadable. Preserve timing and centered paper.
            const rowCount=Math.max(1,Math.min(4,Math.ceil(total*desired/Math.max(1,width*.8))));
            const rows:number[][]=Array.from({length:rowCount},()=>[]);
            let row=0,rowUnits=0;
            const target=Math.max(1,total/rowCount);
            timeline.forEach((_,i)=>{
                if(row<rowCount-1&&rows[row].length&&rowUnits+advances[i]>target&&Math.abs(rowUnits-target)<Math.abs(rowUnits+advances[i]-target)){row++;rowUnits=0;}
                rows[row].push(i);rowUnits+=advances[i];
            });
            const actualRows=rows.filter(indices=>indices.length>0),units=actualRows.map(indices=>indices.reduce((sum,i)=>sum+advances[i],0));
            const fontPx=Math.max(1,Math.min(desired,width*.80/Math.max(1,...units),height*.50/Math.max(1,actualRows.length*1.20)));
            const glyphs=actualRows.flatMap((indices,ri)=>{
                let x=-units[ri]*fontPx/2;const y=(ri-(actualRows.length-1)/2)*fontPx*1.20;
                return indices.map(i=>{const placed={...timeline[i],x,y,width:advances[i]*fontPx};x+=placed.width;return placed;});
            });
            return {index,timing:miroPage(line,next),tracks,fontPx,glyphs,rows:actualRows.length};
        }
        function draw(){
            if(!width||!height||!ctx||!canvas)return;
            const time=currentTime.get(), t=Number.isFinite(time)?Math.max(0,time):0;
            // Song position remains the only clock. Draw from absolute position after seeks and resume.
            if(t===lastTime)return;
            lastTime=t;
            // Separate full-panel paper and the alpha ink layer. Throttle only decorative paper;
            // never skip lyric time updates. Backward seeking always repaints immediately.
            const policy=getStagePowerPolicy(),paperTime=frozen?74:t;
            if(backgroundCtx&&backdrop&&(Number.isNaN(lastPaperTime)||Math.abs(paperTime-lastPaperTime)>=1/Math.max(1,policy.backgroundFps)||paperTime<lastPaperTime)){
                lastPaperTime=paperTime;
                backgroundCtx.save();backgroundCtx.setTransform(backdrop.width/1600,0,0,backdrop.height/900,0,0);
                if(snow)drawMiroSnow(backgroundCtx,paperTime,frozen?0:audioPower.get()/255,policy.effects);
                else if(transparent)backgroundCtx.clearRect(0,0,1600,900);
                else drawMiroPaper(backgroundCtx,paperTime,frozen?0:audioPower.get(),isDaylight,255,palette);
                backgroundCtx.restore();
            }
            ctx.clearRect(0,0,canvas.width,canvas.height);
            if(!showText)return;
            const index=miroLineAt(lines,t);
            if(page?.index!==index)page=index<0?null:preparePage(index);
            const motion=page&&miroPageMotion(page.timing,t,Boolean(staticMode));
            ctx.save();
            ctx.setTransform(canvas.width/viewW,0,0,canvas.height/viewH,0,0);
            // Only text is confined to the supplied safe area. Paint above always uses full panel.
            ctx.translate(left,top);ctx.beginPath();ctx.rect(0,0,width,height);ctx.clip();
            ctx.textBaseline='middle';ctx.fillStyle=color;ctx.textAlign='left';
            const small=Math.max(6,Math.min(width/85,height/46));
            if(snow){
                ctx.textAlign='center';ctx.font=`italic ${subWeight} ${small*1.55}px Georgia, serif`;
                ctx.fillText(songTitle||'',width/2,height*.936,width*.8);
                ctx.textAlign='left';
            }else{
                ctx.font=`500 ${small}px sans-serif`;
                ctx.fillText('TINGYU  /  MIRO',margin,height*.076,width*.38);
                ctx.textAlign='right';ctx.fillText(songTitle||'',width-margin,height*.076,width*.48);
                ctx.globalAlpha=.2;ctx.fillRect(margin,height*.122,width-margin*2,1);ctx.globalAlpha=1;
                ctx.textAlign='left';ctx.font=`italic ${small*1.3}px Georgia, serif`;
                ctx.fillText(String(Math.max(0,index+1)).padStart(2,'0'),margin,height*.92,width*.14);
                ctx.fillRect(margin+small*4,height*.92,small*4,1);
                ctx.font=`${small*1.15}px sans-serif`;ctx.fillText(songArtist||'',margin+small*10,height*.92,Math.max(1,width*.64));
            }
            if(page&&motion&&motion.opacity>0){
                const {tracks,glyphs,fontPx,rows}=page;
                ctx.translate(width/2,height*((tracks.length?(snow ? .45 : .475):.5)+motion.lift/900));ctx.scale(motion.zoom,motion.zoom);
                ctx.font=`${weight} ${fontPx}px ${family}`;
                for(const glyph of glyphs){
                    if(t<glyph.startTime)continue;
                    const progress=Math.min(1,(t-glyph.startTime)/glyph.duration);
                    ctx.fillStyle=glyph.color??color;ctx.globalAlpha=motion.opacity;
                    drawMiroInk(ctx,glyph.char,glyph.x,glyph.y,fontPx,glyph.width,progress);
                }
                if(tracks.length){
                    ctx.globalAlpha=motion.opacity;ctx.fillStyle=snow?'#ffdda6':palette.caption;ctx.textAlign='center';
                    const size=Math.min(height*.07,small*(snow?2.1:1.85)*subtitleFontScale);
                    ctx.font=`italic ${subWeight} ${size}px ${subFamily}`;
                    tracks.forEach(({text},i)=>ctx.fillText(text,0,Math.max(fontPx*(.85+(rows-1)*.60),height*(snow ? .165 : .15))+i*size*1.25,width*.82));
                }
            }
            ctx.restore();
        }
        function layout(){
            if(!canvas)return;
            viewW=canvas.clientWidth;viewH=canvas.clientHeight;
            if(!viewW||!viewH)return;
            left=Math.max(0,Math.min(viewW-1,safe?.left??0));top=Math.max(0,Math.min(viewH-1,safe?.top??0));
            width=Math.max(1,Math.min(viewW-left,safe?.width??viewW));height=Math.max(1,Math.min(viewH-top,safe?.height??viewH));margin=width*.054;
            const nativeRear=getRearQuality()==='max'&&safe;
            const ratio=nativeRear?window.devicePixelRatio||1:resolveStageRenderRatio(Math.min(2,window.devicePixelRatio||1),2,'miro');
            const pixels=Math.min(ratio,Math.sqrt(6_000_000/Math.max(1,viewW*viewH)));
            canvas.width=Math.max(1,Math.round(viewW*pixels));canvas.height=Math.max(1,Math.round(viewH*pixels));
            // Paper is smooth, low-detail radial color and lines; its pixel budget is independent
            // of native text glyph raster density. Max rear mode still paints the full resolution.
            const paperRatio=nativeRear?pixels:Math.min(pixels,1.4);
            backdrop!.width=Math.max(1,Math.round(viewW*paperRatio));backdrop!.height=Math.max(1,Math.round(viewH*paperRatio));
            page=null;lastTime=NaN;lastPaperTime=NaN;draw();
            canvas.dataset.miroReady='true';
        }
        function schedule(){if(!frame)frame=requestVisualizerAnimationFrame(()=>{frame=0;draw();});}
        const observer=new ResizeObserver(layout);observer.observe(canvas);
        document.fonts?.addEventListener('loadingdone',layout);
        layout();
        const stop=(showText||(!transparent&&!frozen))?currentTime.on('change',()=>{if(paused||staticMode)draw();else schedule();}):undefined;
        return ()=>{stop?.();if(frame)cancelVisualizerAnimationFrame(frame);observer.disconnect();document.fonts?.removeEventListener('loadingdone',layout);delete canvas.dataset.miroReady;};
    },[currentTime,lines,snow,transparent,keywordColors,themeColorMix,paperTheme,subtitleTheme,weight,showSubtitleTranslation,audioPower,isDaylight,showText,
        lyricsFontScale,subtitleFontScale,hideTranslationSubtitle,subtitleContentMode,songTitle,songArtist,staticMode,backgroundStaticMode,paused,scale,
        safe?.left,safe?.top,safe?.width,safe?.height]);
    return <VisualizerShell theme={theme} audioPower={audioPower} audioBands={audioBands} sharedProps={props} renderBackground={transparent}>
        <canvas ref={backgroundRef} aria-hidden="true" data-miro-paper="true" className="pointer-events-none absolute inset-0 h-full w-full" />
        <canvas ref={ref} aria-hidden="true" data-miro-stage="true" className="pointer-events-none absolute inset-0 h-full w-full" />
    </VisualizerShell>;
};
export default VisualizerMiro;
