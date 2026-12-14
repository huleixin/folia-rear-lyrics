// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {motionValue} from 'framer-motion';
import {expect,it,vi} from 'vitest';
import {usePreviewLineIndex} from '@/components/visualizer/usePreviewLineIndex';
import {VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS,findPreviewPlaceholderLineIndex,getPreviewPlaceholderStartOffset} from '@/components/visualizer/PreviewPlaceholder';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;

it('keeps full preview clock, avoids non-boundary React work, resets correctly for another preview', async()=>{
    const clock=motionValue(0);
    const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
    const rendered=vi.fn();
    const a=VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS.default,b=VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS.reserved;
    const Probe=({placeholder}:{placeholder:typeof a})=>{
        const index=usePreviewLineIndex(clock,placeholder,'classic');
        rendered(index);return React.createElement('div',{},index);
    };
    try {
        await act(async()=>root.render(React.createElement(Probe,{placeholder:a})));
        const current=getPreviewPlaceholderStartOffset('classic',a.loopDuration);
        await act(async()=>clock.set(current));
        rendered.mockClear();
        const nearby=Array.from({length:1000},(_,i)=>current+i*.0001).filter(x=>findPreviewPlaceholderLineIndex(a.lines,x)===findPreviewPlaceholderLineIndex(a.lines,current));
        const ticks=nearby.slice(1,101);
        expect(ticks.length).toBe(100);
        for(const t of ticks)await act(async()=>clock.set(t));
        expect(rendered).not.toHaveBeenCalled();
        const next=a.lines.map(x=>x.startTime+.01).find(x=>findPreviewPlaceholderLineIndex(a.lines,x)!==findPreviewPlaceholderLineIndex(a.lines,current))!;
        await act(async()=>clock.set(next));
        expect(Number(host.textContent)).toBe(findPreviewPlaceholderLineIndex(a.lines,next));
        expect(rendered).toHaveBeenCalledTimes(1);
        await act(async()=>root.render(React.createElement(Probe,{placeholder:b})));
        expect(Number(host.textContent)).toBe(findPreviewPlaceholderLineIndex(b.lines,getPreviewPlaceholderStartOffset('classic',b.loopDuration)));
    } finally {await act(async()=>root.unmount());host.remove()}
});
