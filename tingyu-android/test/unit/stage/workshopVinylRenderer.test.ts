import {describe,expect,it} from 'vitest';
import {drawVinyl,vinylLayout} from '../../../src/components/visualizer/workshop/secondBatch/Vinyl';
import {makeStageContext,projectLyrics,sampleStageFrame,NO_AUDIO} from '../../../src/components/visualizer/workshop/stageContext';
import type {StageSize} from '../../../src/components/visualizer/workshop/stageRuntime';

const settings={transparentBackground:false,lyricScale:100,discScale:100,speed:35,accentColor:'#C69B69'};
const layout=(w:number,h:number,left=0,top=0,right=0,bottom=0):StageSize=>({width:w,height:h,orientation:w>=h?'landscape':'portrait',safeArea:{left,top,width:w-left-right,height:h-top-bottom}});
const context=(target:'front'|'rear'='front',lyrics=true,showText=true,quality:'low'|'normal'='normal',theme={primary:'#ffffff',accent:'#C69B69',background:'#16151d'})=>makeStageContext({target,instance:'demo-track',title:'Local test song',artist:'Test artist',duration:100,lyrics:projectLyrics(lyrics?[{fullText:'本地测试歌词',startTime:2,endTime:8,words:[{text:'本地',startTime:2,endTime:4},{text:'测试歌词',startTime:4,endTime:8}],translation:'Fixture translation',romanization:'fixture'},{fullText:'下一句测试',startTime:8,endTime:12}]:[]),fontFamily:'sans-serif',transparent:false,showText,showTranslation:true,staticMode:false,quality,theme});
type Call={method:string,args:unknown[]};
function fakeCanvas(){
    const calls:Call[]=[];
    const gradient={addColorStop:()=>undefined};
    const values:Record<string,unknown>={};
    const proxy=new Proxy({} as CanvasRenderingContext2D,{
        get(_o,k){
            if(typeof k!=='string')return undefined;
            if(k in values)return values[k];
            if(k==='measureText')return (t:string)=>({width:Array.from(t).length*10});
            return (...args:unknown[])=>{calls.push({method:k,args});if(k==='createLinearGradient'||k==='createRadialGradient')return gradient;};
        },
        set(_o,k,v){values[String(k)]=v;return true;},
    });
    return {proxy,calls};
}
describe('VINYL independent host renderer',()=>{
    it.each([layout(360,780),layout(780,360),layout(765,462,250,80,12,85),layout(462,765,0,250,0,12),layout(230,200,60,50,2,15)])('bounds disc and lyrics to safe reading area %#',s=>{
        const l=vinylLayout(s,120)!;
        expect(l).toBeTruthy();
        expect(l.discX-l.radius).toBeGreaterThanOrEqual(s.safeArea.left);
        expect(l.discY-l.radius).toBeGreaterThanOrEqual(s.safeArea.top);
        expect(l.discX+l.radius).toBeLessThanOrEqual(s.safeArea.left+s.safeArea.width);
        expect(l.discY+l.radius).toBeLessThanOrEqual(s.safeArea.top+s.safeArea.height);
        expect(l.lyrics.left+l.lyrics.width).toBeLessThanOrEqual(s.safeArea.left+s.safeArea.width+.001);
        expect(l.lyrics.top+l.lyrics.height).toBeLessThanOrEqual(s.safeArea.top+s.safeArea.height+.001);
    });
    it('clears full-panel backdrop before lyric clipping and draws cover without other image input',()=>{
        const s=layout(765,462,250,80,12,85),c=context('rear'),f=sampleStageFrame(c,5,false,NO_AUDIO);
        const {proxy,calls}=fakeCanvas(); const cover={width:100,height:80} as CanvasImageSource;
        drawVinyl(proxy,c,f,s,settings,cover);
        const firstClip=calls.findIndex(x=>x.method==='clip');
        expect(calls.slice(0,firstClip).some(x=>x.method==='fillRect'&&x.args.join(',')==='0,0,765,462')).toBe(true);
        expect(calls.find(x=>x.method==='rect')?.args).toEqual([250,80,503,297]);
        expect(calls.filter(x=>x.method==='drawImage').map(x=>x.args[0])).toEqual([cover]);
        expect(calls.some(x=>x.method==='fillText'&&String(x.args[0]).includes('本地测试'))).toBe(true);
        expect(calls.filter(x=>x.method==='save').length).toBe(calls.filter(x=>x.method==='restore').length);
    });
    it('uses playback position for deterministic rotation, lifting the arm without moving the paused record',()=>{
        const s=layout(390,820),c=context(),playing=sampleStageFrame(c,5,false,NO_AUDIO),paused=sampleStageFrame(c,5,true,NO_AUDIO);
        const go=(f:typeof playing)=>{const v=fakeCanvas();drawVinyl(v.proxy,c,f,s,settings,null);return v.calls;};
        const a=go(playing),b=go(paused),seek=go(sampleStageFrame(c,85,false,NO_AUDIO));
        // Specular band, label rotation, then tone arm rotation.
        const rotations=(calls:Call[])=>calls.filter(x=>x.method==='rotate').map(x=>x.args[0]);
        expect(rotations(a)[1]).toBe(rotations(b)[1]);
        expect(rotations(a)[2]).not.toBe(rotations(b)[2]);
        expect(rotations(a)[1]).not.toBe(rotations(seek)[1]);
        expect(go(playing)).toEqual(a);
    });
    it('keeps transparent stage and low-tier groove count bounded',()=>{
        const s=layout(765,462,250,80,12,85),c=context('rear',true,true,'low'),f=sampleStageFrame(c,5,true,NO_AUDIO);
        const {proxy,calls}=fakeCanvas();drawVinyl(proxy,c,f,s,{...settings,transparentBackground:true},null);
        const firstClip=calls.findIndex(x=>x.method==='clip');
        expect(calls.slice(0,firstClip).some(x=>x.method==='fillRect')).toBe(false);
        expect(calls.filter(x=>x.method==='arc').length).toBeLessThan(40);
    });
    it('uses song metadata (not synthetic lyric) when no timing exists and preserves hide-text option',()=>{
        const s=layout(360,780);
        for(const shouldShow of [true,false]){
            const c=context('front',false,shouldShow),{proxy,calls}=fakeCanvas();
            drawVinyl(proxy,c,sampleStageFrame(c,0,true,NO_AUDIO),s,settings,{width:100,height:80} as CanvasImageSource);
            expect(calls.filter(x=>x.method==='fillText').some(x=>String(x.args[0]).includes('Local test song'))).toBe(shouldShow);
            expect(calls.filter(x=>x.method==='fillText').some(x=>String(x.args[0]).includes('本地测试'))).toBe(false);
        }
    });
});