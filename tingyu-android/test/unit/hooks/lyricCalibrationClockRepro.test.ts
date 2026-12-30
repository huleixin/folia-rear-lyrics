// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { it, expect, vi } from 'vitest';
import { motionValue } from 'framer-motion';
import { playerNeedsFrameClock } from '@/hooks/usePlayerFrameDemand';
import { lyricPreviewClockDemand } from '@/hooks/useLyricPreviewClockDemand';
import { playbackWorkPolicy, startPlaybackWorkScheduler } from '@/utils/playbackWorkScheduler';
import Preview from '@/components/modal/settings/GlobalLyricOffsetPreview';
import type { LyricData } from '@/types';

// Exercise production demand decision, timing scheduler and preview consumer. Remove animation from mock
// to measure only the age of the real lyric clock, not the expected line-transition easing.
vi.mock('@/utils/platform', async importOriginal => ({ ...(await importOriginal<typeof import('@/utils/platform')>()), isAndroidNativeRuntime: () => true }));
vi.mock('@/stores/useAppViewStore', () => ({ useAppViewStore: { getState: () => ({ view: 'player' }) } }));
vi.mock('@/stores/useSettingsModalStore', () => ({ useSettingsModalStore: { getState: () => ({ settingsModalState: { isOpen: true } }) } }));
vi.mock('@/stores/usePlayerViewModeStore', () => ({ usePlayerViewModeStore: { getState: () => ({mode:'minimal',detour:false, stageTransition:'idle'}) } }));
vi.mock('@/services/nativeMinimalPlayer', () => ({ composeMinimalOwnsSurface: () => true, subscribeComposeMinimalOwnership: () => () => {} }));
vi.mock('react-i18next', async importOriginal => ({ ...(await importOriginal<typeof import('react-i18next')>()), useTranslation: () => ({ t: (k:string) => k }) }));
vi.mock('framer-motion', async importOriginal => {
    const actual = await importOriginal<typeof import('framer-motion')>();
    const React = await import('react');
    const node = (tag:string) => ({ children, initial:_initial, animate:_animate, exit:_exit, transition:_transition, ...props }:any) => React.createElement(tag,props,children);
    return { ...actual, motion: {div:node('div'),p:node('p')}, AnimatePresence: ({ children }:React.PropsWithChildren) => React.createElement(React.Fragment,null,children) };
});

it('a visible calibration cue must reflect current playback within 50ms even with settings open', () => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const raf = (cb:FrameRequestCallback) => window.setTimeout(() => cb(performance.now()),16);
    vi.stubGlobal('requestAnimationFrame',raf); vi.stubGlobal('cancelAnimationFrame',clearTimeout);
    const host=document.createElement('div'); document.body.append(host); const root=createRoot(host);
    const signal=motionValue(0); const now=Date.now();
    const lyrics:LyricData={ lines:[{startTime:0,endTime:1.001,fullText:'TEST-A',words:[]},{startTime:1.001,endTime:2.501,fullText:'TEST-B',words:[]}] };
    let stop:()=>void=()=>undefined;
    let rootMounted=true;
    const work=vi.fn((_sampleAudio:boolean)=>signal.set((Date.now()-now)/1000));
    const policy=()=>playbackWorkPolicy(true,true,playerNeedsFrameClock(),false,true,lyricPreviewClockDemand());
    try {
        act(()=>root.render(React.createElement(Preview,{lyrics,lyricCurrentTime:signal,draftDeltaMs:0,isDaylight:false})));
        expect(lyricPreviewClockDemand()).toBe(true);
        stop=startPlaybackWorkScheduler(work,policy,{current:0});
        act(()=>vi.advanceTimersByTime(1050));
        const displayedTime=signal.get();
        const displayedCue=host.querySelector('span[data-start]')?.textContent;
        // Captures the baseline symptom with no visual-motion easing in the measurement.
        console.info(`at=1050ms previewClock=${displayedTime*1000}ms currentCue=${displayedCue}`);
        expect(displayedCue).toBe('TEST-B');
        expect(1050-displayedTime*1000).toBeLessThanOrEqual(16);
        expect(work.mock.calls.every(([sample])=>sample===false)).toBe(true);
        // Exit preview -> the visualizer hook restarts its scheduler just as when the live lease changes.
        stop(); act(()=>root.unmount()); rootMounted=false;
        expect(lyricPreviewClockDemand()).toBe(false);
        work.mockClear();
        stop=startPlaybackWorkScheduler(work,policy,{current:0});
        vi.advanceTimersByTime(1000);
        expect(work).toHaveBeenCalledTimes(5);
        expect(work.mock.calls.every(([sample])=>sample===false)).toBe(true);
    } finally {
        stop(); if(rootMounted)act(()=>root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals();
    }
});
