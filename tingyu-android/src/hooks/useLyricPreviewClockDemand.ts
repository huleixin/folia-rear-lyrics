import { useEffect, useSyncExternalStore } from 'react';

// Only the visible timing-calibration preview needs a precise JS clock under native settings.
// Separate from player frame demand so neither FFT/audio analysis nor hidden stages get enabled.
let leases = 0;
const listeners = new Set<() => void>();
export const lyricPreviewClockDemand = () => leases > 0;
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
const publish = () => { for (const listener of listeners) listener(); };
export function acquireLyricPreviewClock() {
    if (++leases === 1) publish();
    let released = false;
    return () => {
        if (released) return;
        released = true;
        if (--leases === 0) publish();
    };
}
export const useLyricPreviewClockDemand = () => useSyncExternalStore(subscribe, lyricPreviewClockDemand, () => false);
export const useLyricPreviewClock = (active: boolean) => useEffect(() => {
    if (active) return acquireLyricPreviewClock();
}, [active]);
