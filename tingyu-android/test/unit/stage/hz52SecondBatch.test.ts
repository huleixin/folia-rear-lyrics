import { describe, expect, it } from 'vitest';
import { hz52Distance, hz52GlyphTiming } from '../../../src/components/visualizer/workshop/secondBatch/Hz52';

describe('52Hz contour and real timing',()=>{
    it('uses true outward glyph distances, including diagonal steps',()=>{
        const alpha=new Uint8Array(25);alpha[12]=255;
        const d=hz52Distance(alpha,5,5);
        expect(d[12]).toBe(0);
        expect(d[13]).toBe(1);
        expect(d[7]).toBe(1);
        expect(d[6]).toBeCloseTo(Math.SQRT2,5);
        expect(d[0]).toBeCloseTo(2*Math.SQRT2,5);
    });
    it('does not invent a source for an empty contour',()=>{
        const d=hz52Distance(new Uint8Array(30),6,5);
        expect(Array.from(d).every(x=>x===11)).toBe(true);
    });
    it('preserves CJK, repeated words, spacing and punctuation using sequential offsets',()=>{
        const text='月 月，moon moon！';
        const words=[{text:'月',startTime:1,endTime:2},{text:'月',startTime:2,endTime:3},{text:'moon',startTime:3,endTime:4},{text:'moon',startTime:4,endTime:5}];
        const out=hz52GlyphTiming({text,words,startTime:1,endTime:5,translation:'',romanization:''});
        expect(out.map(v=>v.text).join('')).toBe(text);
        expect(out.filter(v=>v.text==='月').map(v=>v.word)).toEqual([0,1]);
        expect(out.filter(v=>v.text==='m').map(v=>v.word)).toEqual([2,3]);
        expect(out.find(v=>v.text===' ')?.word).toBe(-1);
        expect(out.find(v=>v.text==='，')?.word).toBe(-1);
        expect(out.find(v=>v.text==='n'&&v.word===2)?.charEnd).toBe(1);
    });
    it('keeps untimed native lines untimed instead of synthesizing word timings',()=>{
        const line={text:'静谧 🌊',words:[],startTime:1,endTime:4,translation:'',romanization:''};
        const out=hz52GlyphTiming(line);
        expect(out.map(v=>v.text).join('')).toBe(line.text);
        expect(out.every(v=>v.word===-1)).toBe(true);
    });
});
