// Bundled host adapter for AGPL-3.0 Scene Shift. No downloaded executable code.
// Renderer/scene source unchanged from pinned Folium port, see upstream notice.
import {createSceneEngine, staticTimeFor} from './upstream-scene-shift/engine.mjs';
import {optionsOf} from './upstream-scene-shift/settings.mjs';
import {translate,normalizeLocale} from './upstream-scene-shift/i18n.mjs';

export function createSceneShiftAdapter(canvas, onInvalidate=()=>{}) {
    const engine=createSceneEngine(canvas,{onNeedPaint:onInvalidate});
    let disposed=false;
    let lyricsRef, lines=[];
    return {
        render(input) {
            if(disposed)return;
            if(input.lyrics!==lyricsRef){
                lyricsRef=input.lyrics;
                lines=input.lyrics.map(line=>({fullText:line.text,startTime:line.startTime,endTime:line.endTime,
                    words:line.words,translation:line.translation,romanization:line.romanization}));
            }
            engine.setSize(input.width,input.height,input.density);
            engine.update({lines,duration:input.duration??0,theme:{accentColor:input.accent},
                fontStack:input.fontStack,fontWeight:input.fontWeight,
                display:{showText:input.showText,lyricsFontScale:input.lyricsScale},
                surface:{transparent:input.transparent},options:optionsOf(input.settings),
                stampText:translate('已刊',normalizeLocale(input.locale)),wordColorOf:input.wordColorOf,wordColorsKey:input.wordColorsKey});
            const time=input.staticLineIndex>=0?staticTimeFor(lines,input.staticLineIndex):input.time;
            engine.render(time,{still:input.still||input.staticLineIndex>=0});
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
