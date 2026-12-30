import { subscribeMainStageActivity } from './stageActivity';
import { requestVisualizerAnimationFrame, cancelVisualizerAnimationFrame } from './visualizerFrameChannel';

// src/utils/playbackWorkScheduler.ts
// Keep precise visible motion on RAF; hidden clocks read the real media element on a sparse timer.
export function playbackWorkPolicy(android: boolean, visible: boolean, playerVisible: boolean, rearAwake: boolean, playing = true, lyricPreview = false) {
    const animate = !android || (playing && visible && playerVisible);
    const delay = android && !playing ? null : rearAwake ? 100 : visible ? 250 : 1000;
    const clockOnly = android && playing && visible && lyricPreview && !animate;
    return { animate: animate || clockOnly, sampleAudio: animate || (playing && rearAwake), delay, ...(clockOnly ? { clockOnly: true as const } : {}) };
}

const clockChanges = ['seeking', 'seeked', 'loadedmetadata', 'emptied'] as const;

export function startPlaybackWorkScheduler(update: (sampleAudio: boolean) => void,
    policy: () => ReturnType<typeof playbackWorkPolicy>, frameRef: { current: number }) {
    let stopped = false, timer = 0, lastAudioAt = -Infinity;
    let nativeClockFrame = false;
    const cancel = () => {
        if (nativeClockFrame) window.cancelAnimationFrame(frameRef.current); else cancelVisualizerAnimationFrame(frameRef.current);
        frameRef.current = 0; clearTimeout(timer); timer = 0;
    };
    const tick = () => {
        if (stopped) return;
        frameRef.current = 0; timer = 0;
        const current = policy();
        const now = performance.now();
        // A calibration lease never increases the rear-only sampling rate.
        const sample = current.sampleAudio && (!current.animate || now - lastAudioAt >= (current.clockOnly ? 100 : 1000 / 30) - 1);
        if (sample) lastAudioAt = now;
        update(sample);
        if (stopped) return;
        nativeClockFrame = current.clockOnly === true;
        if (nativeClockFrame) frameRef.current = window.requestAnimationFrame(tick);
        else if (current.animate) frameRef.current = requestVisualizerAnimationFrame(tick);
        else if (current.delay !== null) timer = window.setTimeout(tick, current.delay);
    };
    const refresh = () => { cancel(); tick(); };
    const refreshStoppedClock = (event: Event) => {
        if (event.target instanceof HTMLMediaElement && policy().delay === null) refresh();
    };
    // Native media events and DOM media events both reach this capture listener.
    clockChanges.forEach(event => document.addEventListener(event, refreshStoppedClock, true));
    const unsubscribe = subscribeMainStageActivity(refresh);
    tick();
    return () => {
        stopped = true; cancel(); unsubscribe();
        clockChanges.forEach(event => document.removeEventListener(event, refreshStoppedClock, true));
    };
}
