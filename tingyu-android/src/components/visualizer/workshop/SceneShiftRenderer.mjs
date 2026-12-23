// Bundled host adapter for AGPL-3.0 Scene Shift. No downloaded executable code.
// Source-level rear typography adaptation to the pinned Folium renderer; see upstream notice.
import {createSceneEngine, staticTimeFor} from './upstream-scene-shift/engine.mjs';
import {optionsOf} from './upstream-scene-shift/settings.mjs';
import {translate,normalizeLocale} from './upstream-scene-shift/i18n.mjs';

export function createSceneShiftAdapter(canvas, onInvalidate=()=>{}, host={}) {
    const engine=createSceneEngine(canvas,{onNeedPaint:onInvalidate,composited:host.composited===true});
    if(!engine.ctx)throw new Error("scene-shift-canvas-context");
    // A lost Canvas2D context silently ignores draws. Do not certify a blank buffer as rendered.
    const requireLiveContext=()=>{if(engine.ctx.isContextLost?.()){const error=new Error('scene-shift-context-lost');error.name='CanvasContextLost';throw error;}};
    let disposed=false;
    let lyricsRef, lines=[],planRef,firstAt=null;
    return {
        render(input) {
            if(disposed||!Number.isFinite(input.width)||!Number.isFinite(input.height)||input.width<2||input.height<2)return null;
            requireLiveContext();
            if(input.lyrics!==lyricsRef){
                lyricsRef=input.lyrics;
                lines=input.lyrics.map(line=>({fullText:line.text,startTime:line.startTime,endTime:line.endTime,
                    words:line.words,translation:line.translation,romanization:line.romanization}));
            }
            engine.setSize(input.width,input.height,input.density);
            const options=optionsOf(input.settings);
            // Workshop paper is the stage's own design, not the generic player background.
            // Explicit stage transparency retains exactly the original behavior. Only a real
            // rear static/overlay surface may require the host's transparency as well.
            const hostTransparent=input.hostOverlay===true&&input.transparent===true;
            engine.update({lines,duration:input.duration??0,theme:{accentColor:input.accent},
                fontStack:input.fontStack,fontWeight:input.fontWeight,
                display:{showText:input.showText,lyricsFontScale:input.lyricsScale},
                surface:{transparent:hostTransparent,rearReading:input.rearReading,rearClip:input.rearClip},options,
                stampText:translate('已刊',normalizeLocale(input.locale)),wordColorOf:input.wordColorOf,wordColorsKey:input.wordColorsKey});
            const time=input.staticLineIndex>=0?staticTimeFor(lines,input.staticLineIndex):input.time;
            if(!engine.plan?.secs?.length||!engine.options||engine.W<2||engine.H<2||!engine.ctx)return null;
            engine.render(time,{still:input.still||input.staticLineIndex>=0});
            requireLiveContext();
            // Report only a real completed render. A bridge shot before the first actual
            // lyric is distinct from lyrics; no synthetic line or pre-advanced clock.
            if(planRef!==engine.plan){
                planRef=engine.plan;firstAt=null;
                for(const section of engine.plan.secs){const at=section.first?.at;if(Number.isFinite(at)&&(firstAt===null||at<firstAt))firstAt=at;}
            }
            let phase=firstAt===null?'no-lyrics':time<firstAt?'prelude':'lyrics';
            if(engine.transparent&&!input.rearReading&&phase==='lyrics'){
                // On a real instrumental gap the transparent canvas would otherwise show
                // only the host backdrop. Leave room for the nearby lyric transitions.
                let low=0,high=lines.length;
                while(low<high){
                    const mid=(low+high)>>>1;
                    if(lines[mid].startTime<=time)low=mid+1;
                    else high=mid;
                }
                const previous=lines[low-1],next=lines[low];
                if(previous&&time>previous.endTime+1.5&&(!next||time<next.startTime-1))phase='interlude';
            }
            return {phase,transparent:engine.transparent===true,firstLyricTime:firstAt,sections:engine.plan.secs.length};
        },
        // Trusted host loads already-selected current song artwork and hands over its decoded image.
        // Never accept an image path, URL, HTML or code from a stage resource package.
        setHostCover(image) {if(!disposed){engine.cover=image||null;onInvalidate();}},
        clearFonts(){if(!disposed){engine.textCache.clear();engine.clearLayouts();onInvalidate();}},
        dispose(){if(disposed)return;disposed=true;engine.setCover(null);engine.cover=null;
            engine.textCache.clear();engine.clearLayouts();engine.plan=null;engine.lines=[];engine.hooks={};
            canvas.width=0;canvas.height=0;},
    };
}
