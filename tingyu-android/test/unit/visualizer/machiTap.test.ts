import { describe, expect, it } from 'vitest';
import { beginMachiTap,finishMachiTap,moveMachiTap } from '../../../src/components/visualizer/machi/machiTap';
const pointer=(x=10,y=10,id=1,primary=true,button=0)=>({pointerId:id,isPrimary:primary,button,clientX:x,clientY:y});
describe('Machi rear gear and outside tap ownership',()=>{
    it('recognizes a first short touch without a later synthetic click',()=>{
        const tap=beginMachiTap(null,pointer(),100);
        expect(finishMachiTap(tap,pointer(13,11),230)).toBe(true);
        expect(finishMachiTap(null,pointer(13,11),231)).toBe(false);
    });
    it('rejects drag even after moving back to original spot, longpress and cancel',()=>{
        const tap=beginMachiTap(null,pointer(),100);
        moveMachiTap(tap,pointer(20));
        expect(finishMachiTap(tap,pointer(),150)).toBe(false);
        expect(finishMachiTap(beginMachiTap(null,pointer(),100),pointer(),650)).toBe(false);
        expect(finishMachiTap(null,pointer(),150)).toBe(false);
    });
    it('rejects multi-pointer and secondary presses',()=>{
        let tap=beginMachiTap(null,pointer(),100);
        tap=beginMachiTap(tap,pointer(10,10,2,false),110);
        expect(finishMachiTap(tap,pointer(),150)).toBe(false);
        expect(beginMachiTap(null,pointer(10,10,1,true,2),100)).toBeNull();
        expect(finishMachiTap(beginMachiTap(null,pointer(),100),pointer(10,10,2,false),150)).toBe(false);
    });
});