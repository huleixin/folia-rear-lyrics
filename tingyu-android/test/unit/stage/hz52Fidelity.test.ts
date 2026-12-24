import {describe,it,expect} from 'vitest';
import {buildCharTimings} from '../../../src/components/visualizer/workshop/secondBatch/hz52Original/charTimings.mjs';
import {createBeatDetector} from '../../../src/components/visualizer/workshop/secondBatch/hz52Original/beatDetector.mjs';
import {pithOutline} from '../../../src/components/visualizer/workshop/secondBatch/hz52Original/pithShape.mjs';
import {computeDistanceField} from '../../../src/components/visualizer/workshop/secondBatch/hz52Original/distanceField.mjs';

describe('52Hz source-faithful original engine',()=>{
    it('uses original character-by-character timings, including spaces and word spans',()=>{
        const line={fullText:'海 岸光',startTime:1,endTime:5,words:[{text:'海',startTime:1,endTime:2},{text:'岸光',startTime:3,endTime:5}]};
        expect(buildCharTimings(line)).toEqual([{start:1,end:2},null,{start:3,end:4},{start:4,end:5}]);
        const fallback=buildCharTimings({...line,words:[{text:'不匹配',startTime:3,endTime:4}]});
        expect(fallback).toEqual([{start:3,end:3+1/3},null,{start:3+1/3,end:3+2/3},{start:3+2/3,end:4}]);
        const malformed=buildCharTimings({...line,words:[{text:'岸',startTime:3,endTime:4}]});
        expect(malformed[0]?.start).toBe(1);
        expect(malformed[3]?.end).toBeCloseTo(4.4);
    });
    it('retains actual low-frequency analyzer onset and original minimum beat gap',()=>{
        const detector=createBeatDetector();let level=0;
        const audio={getBands:()=>({bass:level,lowMid:level}),getSpectrum:()=>Uint8Array.from({length:32},(_,i)=>i>=1&&i<=12?Math.round(level*255):0)};
        expect(detector.step(audio,0,.016,1)).toBe(true); // original faint baseline line
        level=1;expect(detector.step(audio,.05,.05,1)).toBe(false);
        level=0;detector.step(audio,.4,.35,1);level=1;
        expect(detector.step(audio,.45,.05,1)).toBe(true);
        detector.reset();level=0;expect(detector.step(audio,0,.016,1)).toBe(true);
    });
    it('retains stable seeded instrumental pith and exact nonempty distance field',()=>{
        const a=pithOutline(42,412,732),b=pithOutline(42,412,732);expect(a).toEqual(b);expect(a).not.toEqual(pithOutline(43,412,732));
        expect(a).toHaveLength(120);expect(a.every(([x,y]:number[])=>x>=0&&x<=412&&y>=0&&y<=732)).toBe(true);
        // Single fully-opaque central field cell creates a deterministic Euclidean field.
        const mask=Uint8Array.from({length:25},(_,i)=>i===12?255:0);const field=computeDistanceField(mask,5,5);
        expect(field[12]).toBe(0);expect(field[0]).toBeCloseTo(Math.sqrt(8));
    });
});