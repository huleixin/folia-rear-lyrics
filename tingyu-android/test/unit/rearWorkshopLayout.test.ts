import {describe,expect,it} from 'vitest';
import {resolveRearWorkshopCanvasLayout,resolveRearWorkshopContent,resolveRearWorkshopContentForViewport} from '../../src/components/visualizer/workshop/rearWorkshopLayout';

describe('rear Workshop reading geometry',()=>{
    for (const [w,h] of [[526,462],[347,212],[230,200],[462,526],[600,210],[120,180],[1,1]]) {
        it(`stays within camera-safe ${w}x${h}, with clock and controls clearance`,()=>{
            const r=resolveRearWorkshopContent(w,h);
            expect(r.left).toBeGreaterThan(0);expect(r.right).toBeLessThan(w);
            expect(r.top).toBeCloseTo(h*.19);expect(r.bottom).toBeCloseTo(h*.79);
            expect(r.width).toBeGreaterThan(0);expect(r.height).toBeGreaterThan(0);
            expect(r.centerX).toBeCloseTo(w/2);expect(r.centerY).toBeCloseTo(h*.49);
        });
    }
    it('does not reserve a second system clock band for app-owned Shizuku or theme reading boxes',()=>{
        const native=resolveRearWorkshopContent(526,462,'app'),lsp=resolveRearWorkshopContent(526,462,'lsp');
        expect(native.top).toBeCloseTo(462*.07);expect(native.bottom).toBe(lsp.bottom);expect(native.height).toBeGreaterThan(lsp.height);
    });
    it('offsets the reading box once inside the full-panel paint viewport',()=>{
        const cameraSafe={left:250,top:11,width:503,height:440};
        const local=resolveRearWorkshopContent(cameraSafe.width,cameraSafe.height,'lsp');
        const absolute=resolveRearWorkshopContentForViewport(cameraSafe,'lsp');
        expect(absolute.left).toBeCloseTo(cameraSafe.left+local.left);
        expect(absolute.right).toBeLessThan(cameraSafe.left+cameraSafe.width);
        expect(absolute.centerX).toBeCloseTo(501.5);expect(absolute.width).toBe(local.width);
        expect(absolute.top).toBeGreaterThan(cameraSafe.top);expect(absolute.bottom).toBeLessThan(cameraSafe.top+cameraSafe.height);
    });
    it('never emits NaN for a transient invalid viewport',()=>{
        expect(Object.values(resolveRearWorkshopContent(NaN,Infinity)).every(Number.isFinite)).toBe(true);
    });
    it.each(['lsp','app'] as const)('keeps the canvas full size and normalizes lyrics against the panel for %s', host=>{
        const safe={left:250,top:11,width:503,height:440};
        const {paint,reading,normalizedReading}=resolveRearWorkshopCanvasLayout(760,462,safe,host);
        expect(paint).toEqual({left:0,top:0,width:760,height:462});
        expect(reading).toEqual(resolveRearWorkshopContentForViewport(safe,host));
        expect(normalizedReading!.left*paint.width).toBeGreaterThan(safe.left);
        expect((normalizedReading!.left+normalizedReading!.width)*paint.width).toBeCloseTo(reading!.right);
        expect((normalizedReading!.top+normalizedReading!.height)*paint.height).toBeCloseTo(reading!.bottom);
    });
    it('does not produce lyric coordinates before the camera-safe area is usable',()=>{
        const layout=resolveRearWorkshopCanvasLayout(760,462,{left:760,top:0,width:0,height:462},'app');
        expect(layout.paint.width).toBe(760);
        expect(layout.reading).toBeUndefined();
        expect(layout.normalizedReading).toBeUndefined();
    });
});
