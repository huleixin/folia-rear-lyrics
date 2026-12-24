import { describe, expect, it } from 'vitest';
import { drawIronTime, selectIronLine } from '../../../src/components/visualizer/workshop/secondBatch/IronTime';
import { makeStageContext, NO_AUDIO, projectAudio, projectLyrics, sampleStageFrame, type StageContext } from '../../../src/components/visualizer/workshop/stageContext';
import type { StageSize } from '../../../src/components/visualizer/workshop/stageRuntime';

// Canvas contract recorder: verifies full-surface backdrop, safe-area clip,
// real lyric clock, deterministic effects, low-tier budget and balanced state.
function recordingCanvas(){
    const calls:{op:string;args:unknown[]}[]=[];
    let depth=0;
    const record=(op:string)=>(...args:unknown[])=>{calls.push({op,args});};
    const gradient={addColorStop:record('addColorStop')};
    const ctx={
        save(){depth++;record('save')();},
        restore(){depth--;record('restore')();},
        clearRect:record('clearRect'),fillRect:record('fillRect'),beginPath:record('beginPath'),
        createLinearGradient(...args:unknown[]){record('linear')(...args);return gradient;},
        createRadialGradient(...args:unknown[]){record('radial')(...args);return gradient;},
        rect:record('rect'),clip:record('clip'),ellipse:record('ellipse'),stroke:record('stroke'),
        moveTo:record('moveTo'),lineTo:record('lineTo'),fill:record('fill'),arc:record('arc'),closePath:record('closePath'),
        fillText:record('fillText'),strokeText:record('strokeText'),translate:record('translate'),
        scale:record('scale'),rotate:record('rotate'),
        measureText(text:string){return {width:text.length*8};},
    } as unknown as CanvasRenderingContext2D;
    return {ctx,calls,depth:()=>depth};
}
const lyrics=projectLyrics([
    {fullText:'火花',startTime:1,endTime:2,words:[{text:'火',startTime:1,endTime:1.4},{text:'花',startTime:1.4,endTime:2}],translation:'Sparks'},
    {fullText:'照亮前路',startTime:3,endTime:4,words:[],romanization:'zhao liang'},
]);
const area={left:241,top:86,width:454,height:258};
const size:StageSize={width:765,height:462,safeArea:area,orientation:'landscape'};
function context(p:Partial<Parameters<typeof makeStageContext>[0]>={}):StageContext{
    return makeStageContext({target:'rear',instance:'qa',title:'测试曲',artist:'测试',lyrics,fontFamily:'sans-serif',
        showText:true,showTranslation:true,transparent:false,staticMode:false,quality:'normal',
        theme:{primary:'#eeeeee',accent:'#f9ac8a',background:'#111111'},...p});
}
const settings={transparentBackground:false,lyricScale:100,intensity:100,sparkDensity:70,accentColor:'#E67B47'};
describe('IronTime canvas adaptation',()=>{
    it('keeps full-panel backdrop independent from lyrics and clips only artwork in the safe area',()=>{
        const c=context(), r=recordingCanvas();
        drawIronTime(r.ctx,c,sampleStageFrame(c,1.1,false,NO_AUDIO),size,settings,null);
        const fills=r.calls.filter(v=>v.op==='fillRect');
        expect(fills.length).toBe(3);
        expect(fills.every(x=>JSON.stringify(x.args)==='[0,0,765,462]')).toBe(true);
        const clip=r.calls.findIndex(v=>v.op==='clip');
        expect(clip).toBeGreaterThan(r.calls.map(v=>v.op).lastIndexOf('fillRect'));
        expect(r.calls.find(v=>v.op==='rect')?.args).toEqual([241,86,454,258]);
        expect(r.calls.filter(v=>v.op==='fillText').map(v=>v.args[0])).toContain('火');
        expect(r.depth()).toBe(0);
    });
    it('uses true line timing with a bounded pre-entry and tail, then metadata before next lyric',()=>{
        const c=context();
        expect(selectIronLine(lyrics,sampleStageFrame(c,0,false,NO_AUDIO))).toBe(-1);
        expect(selectIronLine(lyrics,sampleStageFrame(c,.7,false,NO_AUDIO))).toBe(0);
        expect(selectIronLine(lyrics,sampleStageFrame(c,2.2,false,NO_AUDIO))).toBe(0);
        expect(selectIronLine(lyrics,sampleStageFrame(c,2.4,false,NO_AUDIO))).toBe(-1);
        expect(selectIronLine(lyrics,sampleStageFrame(c,2.6,false,NO_AUDIO))).toBe(1);
        const r=recordingCanvas();drawIronTime(r.ctx,c,sampleStageFrame(c,0,false,NO_AUDIO),size,settings,null);
        expect(r.calls.filter(v=>v.op==='fillText').map(v=>v.args[0])).toEqual(['测试曲','测试']);
    });
    it('is deterministic for an exact timestamp after seek/pause without hidden state',()=>{
        const c=context(),r1=recordingCanvas(),r2=recordingCanvas();
        const f1=sampleStageFrame(c,1.45,false,NO_AUDIO);
        drawIronTime(r1.ctx,c,f1,size,settings,null);
        const f2=sampleStageFrame(c,1.45,true,NO_AUDIO,sampleStageFrame(c,3.7,false,NO_AUDIO));
        drawIronTime(r2.ctx,c,f2,size,settings,null);
        expect(r1.calls).toEqual(r2.calls);
    });
    it('transparent stage paints no opaque backdrop; hidden lyrics and static mode are honored',()=>{
        const c=context({transparent:true,showText:false}), r=recordingCanvas();
        drawIronTime(r.ctx,c,sampleStageFrame(c,1.1,false,NO_AUDIO),size,settings,null);
        expect(r.calls.filter(v=>v.op==='fillRect'||v.op==='fillText')).toHaveLength(0);
        const cs=context({transparent:true,staticMode:true}), rs=recordingCanvas();
        drawIronTime(rs.ctx,cs,sampleStageFrame(cs,1.1,false,NO_AUDIO),size,settings,null);
        expect(rs.calls.some(v=>v.op==='ellipse')).toBe(false);
        expect(rs.calls.some(v=>v.op==='strokeText')).toBe(true);
        expect(rs.depth()).toBe(0);
    });
    it('low-tier particles are bounded and the real audio signal modulates impact without fabricating it',()=>{
        // Simultaneous real timing for many glyphs tests aggregate burst budget.
        const dense=projectLyrics([{fullText:'abcdefghijklmnopqr',startTime:1,endTime:2,
            words:Array.from('abcdefghijklmnopqr').map(text=>({text,startTime:1,endTime:2}))}]);
        const c=context({lyrics:dense,quality:'low'}), r=recordingCanvas();
        const high={...settings,intensity:150,sparkDensity:100};
        const actual=projectAudio(true,.95,{bass:.9});
        const t=sampleStageFrame(c,1.12,false,actual);
        drawIronTime(r.ctx,c,t,size,high,null);
        expect(r.calls.filter(v=>v.op==='lineTo').length).toBeLessThanOrEqual(96);
        const ra=recordingCanvas();drawIronTime(ra.ctx,c,sampleStageFrame(c,1.12,false,NO_AUDIO),size,high,null);
        expect(r.calls).not.toEqual(ra.calls);
    });
    it('new song lyrics do not reuse the prior line geometry and absent audio remains ordinary',()=>{
        const c=context(), r=recordingCanvas();
        drawIronTime(r.ctx,c,sampleStageFrame(c,1.03,false,NO_AUDIO),size,settings,null);
        r.calls.length=0;
        const newer=context({instance:'next song',lyrics:projectLyrics([{fullText:'新曲',startTime:1,endTime:3,words:[]}])});
        drawIronTime(r.ctx,newer,sampleStageFrame(newer,1.10,false,NO_AUDIO),size,settings,null);
        expect(r.calls.filter(v=>v.op==='fillText').map(v=>v.args[0])).toEqual(['新','曲']);
        expect(r.depth()).toBe(0);
    });
});
