import {describe,it,expect} from 'vitest';
import {layoutHost,withHostMetrics} from '../../../src/components/visualizer/workshop/secondBatch/wordTideV2/host.mjs';
import {directorHost} from '../../../src/components/visualizer/workshop/secondBatch/wordTideV2/director.mjs';

describe('Word Tide scoped renderer host metrics',()=>{
    const original=()=>[layoutHost.measureText,layoutHost.lineHeight,layoutHost.wordStarts,directorHost.measureText,directorHost.lineHeight];
    const bind=(v:number)=>()=>{
        layoutHost.measureText=()=>v;layoutHost.lineHeight=()=>v;layoutHost.wordStarts=()=>[];
        directorHost.measureText=()=>v;directorHost.lineHeight=()=>v;
    };
    it('restores metrics after successful frame and early return',()=>{
        const initial=original();
        expect(withHostMetrics(directorHost,bind(7),()=>layoutHost.measureText('x',1))).toBe(7);
        expect(withHostMetrics(directorHost,bind(9),()=>undefined)).toBeUndefined();
        expect(original()).toEqual(initial);
    });
    it('does not retain failed renderer metrics',()=>{
        const initial=original();
        expect(()=>withHostMetrics(directorHost,bind(8),()=>{throw new Error('draw failed');})).toThrow('draw failed');
        expect(original()).toEqual(initial);
        expect(()=>withHostMetrics(directorHost,()=>{bind(5)();throw new Error('bind failed');},()=>{})).toThrow('bind failed');
        expect(original()).toEqual(initial);
    });
    it('restores the outer renderer if a synchronous nested renderer runs',()=>{
        const initial=original();
        withHostMetrics(directorHost,bind(4),()=>{
            withHostMetrics(directorHost,bind(8),()=>expect(directorHost.measureText('test',1)).toBe(8));
            expect(layoutHost.measureText('test',1)).toBe(4);
            expect(directorHost.measureText('test',1)).toBe(4);
        });
        expect(original()).toEqual(initial);
    });
});
