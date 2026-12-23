// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { installMachiGestureOwnership } from '../../../src/components/visualizer/machi/engine/gesture';

function pointer(el:HTMLElement,type:string,x:number,y:number,id=1) {
    const event=new Event(type,{bubbles:true,cancelable:true});
    Object.defineProperties(event,{pointerId:{value:id},pointerType:{value:'touch'},clientX:{value:x},clientY:{value:y}});
    el.dispatchEvent(event);
}

describe('Machi viewport pointer ownership',()=>{
    it('claimed movement and release bubble to Three ownerDocument controls; taps still click',()=>{
        const host=document.createElement('div'), view=document.createElement('div');host.append(view);document.body.append(host);
        const release=installMachiGestureOwnership(view);
        const down=vi.fn(),move=vi.fn(),up=vi.fn(),click=vi.fn();
        host.addEventListener('pointerdown',down);
        host.addEventListener('click',click);
        // Three.js OrbitControls binds these to ownerDocument on pointerdown.
        document.addEventListener('pointermove',move); document.addEventListener('pointerup',up);
        try {
            pointer(view,'pointerdown',10,10);
            expect(down).not.toHaveBeenCalled();
            pointer(view,'pointermove',12,12);expect(move).not.toHaveBeenCalled();
            pointer(view,'pointermove',31,25);expect(move).toHaveBeenCalledTimes(1);
            pointer(view,'pointermove',50,40);expect(move).toHaveBeenCalledTimes(2);
            pointer(view,'pointerup',50,40);expect(up).toHaveBeenCalledTimes(1);
            view.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));expect(click).not.toHaveBeenCalled();
            pointer(view,'pointerdown',10,10);pointer(view,'pointerup',10,10);
            view.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));expect(click).toHaveBeenCalledTimes(1);
        } finally {
            release();document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);host.remove();
        }
    });

    it('holding the scene does not start a framing timer or call a camera action',()=>{
        vi.useFakeTimers();const view=document.createElement('div');document.body.append(view);
        const lost=vi.fn(), release=installMachiGestureOwnership(view,lost);
        try{pointer(view,'pointerdown',20,20);vi.advanceTimersByTime(1200);pointer(view,'pointerup',20,20);
            expect(lost).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);
        }finally{release();view.remove();vi.useRealTimers();}
    });

    it('second finger claims the sequence and allows document delivery for pinch',()=>{
        const view=document.createElement('div');document.body.append(view);const release=installMachiGestureOwnership(view);
        const move=vi.fn(),up=vi.fn();document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);
        try {
            pointer(view,'pointerdown',30,30,1);pointer(view,'pointerdown',45,30,2);
            pointer(view,'pointermove',29,30,1); pointer(view,'pointermove',47,30,2);
            expect(move).toHaveBeenCalledTimes(2);
            pointer(view,'pointerup',29,30,1);pointer(view,'pointerup',47,30,2);
            expect(up).toHaveBeenCalledTimes(2);
        } finally {release();document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);view.remove();}
    });
});
