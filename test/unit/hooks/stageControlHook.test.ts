// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useStageControlVisibility, stageControlActivity, stageControlHold } from '@/hooks/useStageControlVisibility';
import { useImmersiveChromeStore } from '@/stores/useImmersiveChromeStore';
vi.mock('@/services/nativeChrome', () => ({ PREHIDE_COMPOSE_CHROME:false, chromeNative:{}, hasBlockingChromeWindow:() => false }));
(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT = true;
const bars = vi.fn();
let root: Root, host: HTMLElement;
const hidden = () => useImmersiveChromeStore.getState().immersiveChromeHidden;
function Probe({playing=true,paused=false,preparing=false,smart=true,active=true,blocked=false}: {playing?:boolean;paused?:boolean;preparing?:boolean;smart?:boolean;active?:boolean;blocked?:boolean}) {
    useStageControlVisibility({enabled:true,active,smart,playing,paused,preparing,blocked,onSystemBarsVisible:bars});
    return h('div',{'data-testid':'player-visual-surface'},h('span',null,'stage'),h('button',null,'lyric action'));
}
beforeEach(() => { vi.useFakeTimers(); bars.mockClear(); host=document.createElement('div'); document.body.append(host); root=createRoot(host); useImmersiveChromeStore.setState({immersiveChromeHidden:false}); });
afterEach(() => { act(() => root.unmount()); host.remove(); expect(vi.getTimerCount()).toBe(0); vi.useRealTimers(); });
describe('stage integration without a renderer dependency', () => {
    it('keeps the deadline and hidden state across preparing/IDLE, but honors pause during loading', () => {
        act(() => root.render(h(Probe,{}))); act(() => vi.advanceTimersByTime(4000));
        act(() => root.render(h(Probe,{playing:false,preparing:true}))); act(() => vi.advanceTimersByTime(1000));
        expect(hidden()).toBe(true); act(() => root.render(h(Probe,{}))); expect(hidden()).toBe(true);
        act(() => root.render(h(Probe,{playing:false,paused:true,preparing:true})));
        act(() => vi.advanceTimersByTime(10000)); expect(hidden()).toBe(false);
        act(() => root.render(h(Probe,{}))); act(() => vi.advanceTimersByTime(5000)); expect(hidden()).toBe(true);
    });
    it('single taps toggle, double clicks and controls do not toggle the stage', () => {
        act(() => root.render(h(Probe,{})));
        const stage=host.querySelector('span')!;
        const click=(node:Element,detail=1) => act(() => node.dispatchEvent(new MouseEvent('click',{bubbles:true,detail})));
        click(stage); act(() => vi.advanceTimersByTime(200)); expect(hidden()).toBe(true);
        click(stage); act(() => vi.advanceTimersByTime(200)); expect(hidden()).toBe(false);
        click(stage); click(stage,2); act(() => vi.advanceTimersByTime(200)); expect(hidden()).toBe(false);
        click(host.querySelector('button')!); act(() => vi.advanceTimersByTime(200)); expect(hidden()).toBe(false);
        act(() => vi.advanceTimersByTime(4600)); expect(hidden()).toBe(true);
    });
    it('suspends native seek and panels, releases a web drag outside the control, resets activity', () => {
        act(() => root.render(h(Probe,{})));
        act(() => window.dispatchEvent(new CustomEvent('tingyu-native-chrome-interaction',{detail:{held:true}})));
        act(() => vi.advanceTimersByTime(7000)); expect(hidden()).toBe(false);
        act(() => window.dispatchEvent(new CustomEvent('tingyu-native-chrome-interaction',{detail:{held:false}})));
        act(() => root.render(h(Probe,{blocked:true}))); act(() => vi.advanceTimersByTime(7000)); expect(hidden()).toBe(false);
        act(() => root.render(h(Probe,{}))); act(() => stageControlHold('web-controls',true));
        act(() => vi.advanceTimersByTime(7000)); expect(hidden()).toBe(false);
        act(() => window.dispatchEvent(new Event('pointerup'))); act(() => vi.advanceTimersByTime(5000)); expect(hidden()).toBe(true);
        act(() => stageControlActivity()); expect(hidden()).toBe(false); act(() => vi.advanceTimersByTime(5000)); expect(hidden()).toBe(true);
    });
    it('outside dismissal does not also toggle after the menu exit removes its DOM', () => {
        act(() => root.render(h(Probe,{})));
        const chrome=document.createElement('div'); chrome.dataset.testid='mobile-stage-chrome';
        chrome.innerHTML='<div role="menu"></div>'; document.body.append(chrome);
        act(() => stageControlHold('stage-menu',true));
        act(() => vi.advanceTimersByTime(7000));
        const stage=host.querySelector('span')!;
        act(() => stage.dispatchEvent(new MouseEvent('pointerdown',{bubbles:true})));
        chrome.remove(); act(() => stageControlHold('stage-menu',false));
        act(() => stage.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1})));
        act(() => vi.advanceTimersByTime(4999)); expect(hidden()).toBe(false);
        act(() => vi.advanceTimersByTime(1)); expect(hidden()).toBe(true);
    });
    it('mode changes immediately and leaving cancels delayed clicks and hide work', () => {
        act(() => root.render(h(Probe,{}))); act(() => vi.advanceTimersByTime(5000)); expect(hidden()).toBe(true);
        act(() => root.render(h(Probe,{smart:false}))); act(() => vi.advanceTimersByTime(9000)); expect(hidden()).toBe(false);
        act(() => root.render(h(Probe,{}))); act(() => root.render(h(Probe,{active:false})));
        act(() => vi.advanceTimersByTime(9000)); expect(vi.getTimerCount()).toBe(0); expect(bars).toHaveBeenLastCalledWith(true);
    });
});
