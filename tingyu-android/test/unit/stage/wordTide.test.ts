import { describe, expect, it } from 'vitest';
import { drawWordTide, splitWordTideLine } from '@/components/visualizer/workshop/secondBatch/WordTide';
import { makeStageContext, NO_AUDIO, projectAudio, sampleStageFrame, type ProjectedLine } from '@/components/visualizer/workshop/stageContext';
import type { StageSize } from '@/components/visualizer/workshop/stageRuntime';

const line: ProjectedLine = {
    text: '落下 的星 星河！',
    startTime: 1, endTime: 5,
    words: [{text:'落下',startTime:1,endTime:2},{text:'的星',startTime:2,endTime:3},{text:'星河',startTime:3,endTime:5}],
    translation: 'Fictional test phrase', romanization: 'test romanization',
};
const area: StageSize = {width:765,height:462,safeArea:{left:239,top:88,width:500,height:275},orientation:'landscape'};
function context(lines: readonly ProjectedLine[] = [line], options: { showText?:boolean; transparent?:boolean; instance?:string;} = {}) {
    return makeStageContext({target:'rear',instance:options.instance ?? 'fixture',title:'Synthetic Test',artist:'Test Artist',
        lyrics:lines,fontFamily:'sans-serif',fontWeight:650,lyricsScale:1,subtitleScale:1,
        transparent:options.transparent ?? false,showText:options.showText ?? true,showTranslation:true,subtitleContentMode:'both',
        staticMode:false,quality:'low',theme:{primary:'#EEEEEE',accent:'#88BBDD',background:'#101018'}});
}
function painter(){
    const calls: unknown[][] = [];
    const c = {font:'650 20px sans-serif', fillStyle:'', strokeStyle:'', globalAlpha:1, save:()=>calls.push(['save']),
        restore:()=>calls.push(['restore']), clearRect:(...a:number[])=>calls.push(['clear',...a]),
        createRadialGradient:()=>({addColorStop:()=>{}}), fillRect:(...a:number[])=>calls.push(['fillRect',...a]),
        beginPath:()=>calls.push(['path']), rect:(...a:number[])=>calls.push(['rect',...a]),
        clip:()=>calls.push(['clip']), translate:(...a:number[])=>calls.push(['translate',...a]),
        rotate:(...a:number[])=>calls.push(['rotate',...a]), moveTo:(...a:number[])=>calls.push(['moveTo',...a]),
        lineTo:(...a:number[])=>calls.push(['lineTo',...a]), stroke:()=>calls.push(['stroke']),
        ellipse:(...a:number[])=>calls.push(['ellipse',...a]),
        measureText:(t:string)=>({width:Array.from(t).length*Number(c.font.match(/([\d.]+)px/)?.[1]||20)*.5}),
        fillText:(...a:[string,number,number,number?])=>calls.push(['text',...a,c.fillStyle,c.globalAlpha]),
    };
    return {ctx:c as unknown as CanvasRenderingContext2D,calls};
}

describe('Word Tide independent renderer',()=>{
    it('retains the display sentence exactly and does not fabricate timing for spaces/punctuation',()=>{
        const parts=splitWordTideLine(line);
        expect(parts.map(x=>x.text).join('')).toBe(line.text);
        expect(parts.map(x=>x.word)).toEqual([0,-1,1,-1,2,-1]);
        const noTimes={...line,words:[]};
        expect(splitWordTideLine(noTimes)).toEqual([{text:line.text,word:-1,from:0,to:1}]);
        const mismatched={...line,words:[{text:'other',startTime:1,endTime:2}]};
        expect(splitWordTideLine(mismatched)).toEqual([{text:line.text,word:-1,from:0,to:1}]);
    });
    it('paints the whole rear backdrop, clips text to safe bounds, and uses actual active-word clip',()=>{
        const c=context(),p=painter(),f=sampleStageFrame(c,2.5,false,NO_AUDIO);
        drawWordTide(p.ctx,c,f,area,{},null);
        expect(p.calls).toContainEqual(['fillRect',0,0,765,462]);
        expect(p.calls).toContainEqual(['rect',239,88,500,275]);
        const texts=p.calls.filter(x=>x[0]==='text').map(x=>x[1]);
        expect(texts).toContain('的星');
        expect(texts).toContain(line.translation);
        expect(texts).toContain(line.romanization);
        expect(p.calls.filter(x=>x[0]==='clip').length).toBeGreaterThan(1);
    });
    it('transparent mode leaves the full background unfilled and disabled lyrics draw no text',()=>{
        const p=painter(),c=context();
        drawWordTide(p.ctx,c,sampleStageFrame(c,2.5,false,NO_AUDIO),area,{transparentBackground:true,intensity:0},null);
        expect(p.calls).not.toContainEqual(['fillRect',0,0,765,462]);
        expect(p.calls.some(x=>x[0]==='text')).toBe(true);
        const hidden=painter(), hc=context([line],{showText:false});
        drawWordTide(hidden.ctx,hc,sampleStageFrame(hc,2.5,false,NO_AUDIO),area,{},null);
        expect(hidden.calls.some(x=>x[0]==='text')).toBe(false);
    });
    it('uses genuine track metadata when no line exists and avoids stale text during gaps',()=>{
        const p=painter(),c=context();
        drawWordTide(p.ctx,c,sampleStageFrame(c,.2,false,NO_AUDIO),area,{},null);
        const texts=p.calls.filter(x=>x[0]==='text').map(x=>x[1]);
        expect(texts).toEqual(['Synthetic Test','Test Artist']);
    });
    it('identical pause/seek frame is deterministic and an actual clock change changes word clipping',()=>{
        const c=context(),p=painter(),q=painter(),f=sampleStageFrame(c,2.5,true,NO_AUDIO);
        drawWordTide(p.ctx,c,f,area,{},null);
        drawWordTide(q.ctx,c,f,area,{},null);
        expect(q.calls).toEqual(p.calls);
        const r=painter(); drawWordTide(r.ctx,c,sampleStageFrame(c,2.8,true,NO_AUDIO),area,{},null);
        expect(r.calls.filter(x=>x[0]==='rect')).not.toEqual(p.calls.filter(x=>x[0]==='rect'));
        const tuned=painter();drawWordTide(tuned.ctx,c,sampleStageFrame(c,2.5,false,projectAudio(true,.8,{})),area,{layout:'kinetic'},null);
        expect(tuned.calls.some(x=>x[0]==='text')).toBe(true);
    });
    it('wraps very long grapheme-rich un-timed lyrics without dropping visible content on narrow layouts',()=>{
        const long={...line,text:('雨🌙á ').repeat(35),words:[],translation:'',romanization:''};
        const c=context([long]),p=painter();
        drawWordTide(p.ctx,c,sampleStageFrame(c,3,false,NO_AUDIO),{width:180,height:235,safeArea:{left:10,top:10,width:160,height:215},orientation:'portrait'}, {}, null);
        expect(p.calls.filter(x=>x[0]==='text').map(x=>x[1]).join('')).toBe(long.text);
    });
});
