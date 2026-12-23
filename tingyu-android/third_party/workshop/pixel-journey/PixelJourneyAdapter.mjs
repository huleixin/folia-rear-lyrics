/*! Pixel Journey engine adapter based on upstream client.mjs, AGPL-3.0; trusted host data only. */
import {keywordColorRanges} from './PixelJourneyWordColors.mjs';
export function projectPixelSong(context,album,colors,staticIndex=-1){
    const caption=context.appearance.showTranslation ? context.appearance.subtitleContentMode : 'none';
    const source=staticIndex>=0 ? (context.lyrics[staticIndex]?[context.lyrics[staticIndex]]:[]) : context.lyrics;
    const lines=source.map(line=>{
        let pendingSpace=false;
        const words=[];
        for(const word of line.words){
            const raw=word.text, text=raw.trim();
            if(!text){if(raw.length)pendingSpace=true;continue;}
            const startMs=Math.max(0,word.startTime*1000), endMs=Math.max(startMs+1,word.endTime*1000);
            words.push({text,startMs,endMs,spaceBefore:pendingSpace||/^\s/.test(raw)});
            pendingSpace=/\s+$/u.test(raw);
        }
        const start=Math.max(0,line.startTime)*1000;
        let end=Math.max(start+20,line.endTime*1000);
        if(staticIndex>=0&&words.length)end=Math.max(start+20,Math.min(end,words[words.length-1].endMs));
        const text=line.text.trim(), translation=caption==='none'?'':caption==='romanization'?line.romanization:line.translation;
        return {timeMs:start,durationMs:end-start,text,translation,words,keywordRanges:keywordColorRanges(text,colors)};
    });
    const durationMs=staticIndex>=0&&lines.length?lines[0].timeMs+lines[0].durationMs:Math.max(0,Math.round((context.track.duration??0)*1000));
    return {trackKey:context.track.instance,title:context.track.title,artist:context.track.artist,album:album??'',lyricOffsetMs:0,durationMs,lines};
}
export function pixelOptionsFor(settings,context){
    const {transparentBackground,...o}=settings;
    return {...o,size:Math.max(65,Math.min(140,Math.round(o.size*context.appearance.lyricsScale))),
        translation:context.appearance.showTranslation?o.translation:0,
        transparent:transparentBackground||(context.target!=='rear'&&context.appearance.transparent)};
}
