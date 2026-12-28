import {describe,it,expect} from 'vitest';
import {DEFAULT_MIRO_TUNING,normalizeMiroTuning,mergeMiroTuning} from '../../../src/components/visualizer/miro/types';
import {miroLineAt,miroPage,miroPageMotion,miroTiming,swapMiroLine} from '../../../src/components/visualizer/miro/miroTiming';
import type {Line} from '../../../src/types';
const line:Line={fullText:'月亮照进窗',startTime:1,endTime:5,words:[],translation:'Moonlight on glass'};
describe('Miro constrained paper tuning and lyric timeline',()=>{
    it('normalizes malformed tuning, prevents incompatible paper settings and supports toggles',()=>{
        expect(normalizeMiroTuning(null)).toEqual(DEFAULT_MIRO_TUNING);
        expect(normalizeMiroTuning({snowNight:true,transparent:true,themeColorMix:3})).toMatchObject({snowNight:false,transparent:true,themeColorMix:1});
        expect(mergeMiroTuning({transparent:true},{snowNight:true})).toMatchObject({snowNight:true,transparent:false});
        expect(mergeMiroTuning({snowNight:true},{transparent:true}).snowNight).toBe(false);
    });
    it('writes across the timed line, leaves deliberate interludes empty, and supports seek back',()=>{
        const letters=miroTiming(line,5.2);
        expect(letters.map(x=>x.char).join('')).toBe(line.fullText);
        expect(letters.every(x=>Number.isFinite(x.duration)&&x.duration>0&&x.startTime>=line.startTime&&x.startTime+x.duration<=5.2)).toBe(true);
        const next={...line,startTime:5.3,endTime:8},later={...line,startTime:12,endTime:15};
        expect(miroLineAt([line,next,later],5.15)).toBe(0);
        expect(miroLineAt([line,next,later],6)).toBe(1);
        expect(miroLineAt([line,next,later],9)).toBe(-1);
        expect(miroLineAt([line,next,later],2)).toBe(0);
        expect(miroPageMotion(miroPage(line,5.2),3).opacity).toBeCloseTo(1);
    });
    it('swaps translated lines without corrupting original or timing absent translations',()=>{
        const swapped=swapMiroLine(line);
        expect(swapped.fullText).toBe('Moonlight on glass');
        expect(swapped.translation).toBe(line.fullText);
        expect(line.fullText).toBe('月亮照进窗');
        expect(swapMiroLine({...line,translation:'//'}).fullText).toBe(line.fullText);
    });
});
