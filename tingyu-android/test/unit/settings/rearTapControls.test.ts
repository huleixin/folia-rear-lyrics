// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';
import RearLyricsPanel from '@/components/rear/RearLyricsPanel';

// test/unit/settings/rearTapControls.test.ts
const receiver=vi.hoisted(()=>({config:null as null|((config:any)=>void)}));
vi.mock('@/hooks/useStageActivity',()=>({useRearStageActive:()=>true}));
vi.mock('@/hooks/useRearLayoutEvidence',()=>({useRearLayoutEvidence:()=>{}}));
vi.mock('@/services/rearAodRuntime',()=>({useRearAod:()=>false}));
vi.mock('react-i18next',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('@/services/rearLyricsTransport',()=>({createRearLyricsTransport:(_clock:unknown,config:(config:any)=>void)=>{receiver.config=config;return{subscribe:()=>()=>{}};}}));
vi.mock('@/components/obs/ObsBrowserSourceApp',()=>({default:()=>React.createElement('div',null,React.createElement('div',{'data-machi-gesture':true},React.createElement('canvas')),React.createElement('div',{'data-machi-framing-panel':true},React.createElement('button')),React.createElement('button',{'data-machi-gear':true}),React.createElement('div',{'data-machi-framing-dismiss':true}))}));
it('never reveals disabled controls on entry or taps, hides immediately and restores timed reveal when enabled',async()=>{
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;vi.useFakeTimers();
    const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
    try{
        await act(async()=>root.render(React.createElement(RearLyricsPanel)));
        const bar=()=>host.querySelector<HTMLElement>('[data-testid="rear-progress"]')!;
        const config=(enabled:boolean)=>act(()=>receiver.config!({rearTapControls:enabled,theme:{primaryColor:'#fff'}}));
        const tap=()=>act(()=>host.querySelector('main')!.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true})));
        config(false);tap();expect(bar().hidden).toBe(true);expect(bar().getAttribute('aria-hidden')).toBe('true');
        config(true);expect(bar().hidden).toBe(false);expect(bar().getAttribute('aria-hidden')).toBe('true'); // enabling allows future taps, not an unsolicited reveal.
        await act(async()=>vi.advanceTimersByTime(2500));expect(bar().getAttribute('aria-hidden')).toBe('true');
        tap();expect(bar().getAttribute('aria-hidden')).toBe('false');
        config(false);tap();expect(bar().hidden).toBe(true);expect(bar().getAttribute('aria-hidden')).toBe('true');
    }finally{await act(async()=>root.unmount());host.remove();vi.useRealTimers();}
});


it('does not reveal on scene pointer-down or framing interaction; only an uncancelled scene tap reveals',async()=>{
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;vi.useFakeTimers();
    const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
    try{
        await act(async()=>root.render(React.createElement(RearLyricsPanel)));
        act(()=>receiver.config!({rearTapControls:true,visualizerMode:'machi',theme:{primaryColor:'#fff'}}));
        const bar=()=>host.querySelector<HTMLElement>('[data-testid="rear-progress"]')!;
        const scene=host.querySelector('canvas')!;
        const panel=host.querySelector('[data-machi-framing-panel] button')!;
        const gear=host.querySelector('[data-machi-gear]')!,dismiss=host.querySelector('[data-machi-framing-dismiss]')!;
        const input=(target:Element,type:string)=>act(()=>{target.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true}));});
        await act(async()=>vi.advanceTimersByTime(2500));
        expect(bar().getAttribute('aria-hidden')).toBe('true');
        input(scene,'pointerdown');input(scene,'pointermove');input(scene,'pointerup');
        expect(bar().getAttribute('aria-hidden')).toBe('true');
        input(gear,'pointerdown');input(gear,'click');
        input(panel,'pointerdown');input(panel,'click');
        input(dismiss,'pointerdown');input(dismiss,'click');
        expect(bar().getAttribute('aria-hidden')).toBe('true');
        scene.addEventListener('click', event => event.preventDefault(), {once:true});
        input(scene,'click');
        expect(bar().getAttribute('aria-hidden')).toBe('true');
        input(scene,'click');
        expect(bar().getAttribute('aria-hidden')).toBe('false');
    }finally{await act(async()=>root.unmount());host.remove();vi.useRealTimers();}
});
