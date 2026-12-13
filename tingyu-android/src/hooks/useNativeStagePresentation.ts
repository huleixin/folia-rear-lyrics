import { navigationMark } from '../services/navigationTiming';
import { useLayoutEffect, useRef, useState } from 'react';
import { PREHIDE_COMPOSE_CHROME } from '../services/nativeChrome';
import { setVisualizerRenderingSuspended } from '../utils/visualizerFrameChannel';

// src/hooks/useNativeStagePresentation.ts
// Paint the retained native destination before retiring the hidden stage's GPU resources.
const REVISIT_MS = 4000;
export function useNativeStagePresentation<T>(visible: boolean, active: boolean, model: T,
    cover?: 'minimal' | 'settings') {
    const [retained, setRetained] = useState(visible);
    const lastModel = useRef<T | null>(null);
    const coveredAt = useRef<number | null>(null);
    // A speculative render must not replace a committed scene. The model also
    // holds the old ready callback so covered updates cannot start a new handshake.
    useLayoutEffect(() => {
        if (PREHIDE_COMPOSE_CHROME) lastModel.current = active && (visible || retained)
            ? (visible ? model : lastModel.current) : null;
    }, [active, visible, retained, model]);
    useLayoutEffect(() => {
        if (!PREHIDE_COMPOSE_CHROME) return;
        if (visible || !active) {
            if (visible && active && (coveredAt.current !== null || !retained)) {
                navigationMark(coveredAt.current !== null && retained ? 'stage:resume' : 'stage:activate');
            }
            coveredAt.current = null;
            setRetained(visible && active); setVisualizerRenderingSuspended(false); return;
        }
        if (!retained) return;
        let suspended = false;
        let idle = 0, timer = 0, first = 0, second = 0, retiring = false;
        // A route request is not a drawn native page. Keep the renderer (including a
        // minimal-player detour) until the shell acknowledgement changes nativeRoute.
        const retireAfterCommit = () => {
            // Minimal and classic share nativeRoute=stage. The minimal surface
            // has already acknowledged the end of its sheet before this branch.
            if (retiring || (cover !== 'minimal' && document.documentElement.dataset.nativeRoute === 'stage')) return;
            retiring = true;
            if (cover) {
                coveredAt.current ??= performance.now();
                // Reuse at most the last scene. The graphics channel pauses both
                // animation queues and Pixi tickers. Audio and the lyric clock keep running.
                navigationMark(cover === 'minimal' ? 'stage:suspend-minimal' : 'stage:suspend-settings');
                suspended = true;
                setVisualizerRenderingSuspended(true);
                timer = window.setTimeout(() => setRetained(false),
                    Math.max(0, REVISIT_MS - (performance.now() - coveredAt.current)));
                return;
            }
            first = requestAnimationFrame(() => { second = requestAnimationFrame(() => {
                const retire = () => setRetained(false);
                if (window.requestIdleCallback) idle = window.requestIdleCallback(retire, { timeout: 160 });
                else timer = window.setTimeout(retire, 32);
            }); });
        };
        const observer = new MutationObserver(retireAfterCommit);
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-native-route'] });
        retireAfterCommit();
        return () => {
            observer.disconnect();
            cancelAnimationFrame(first); cancelAnimationFrame(second); clearTimeout(timer);
            if (idle) window.cancelIdleCallback(idle);
            if (suspended) setVisualizerRenderingSuspended(false);
        };
    }, [visible, active, retained, cover]);
    useLayoutEffect(() => {
        if (PREHIDE_COMPOSE_CHROME && !visible && !retained) setVisualizerRenderingSuspended(false);
    }, [visible, retained]);
    return { mounted: active && (visible || retained), model: visible || !PREHIDE_COMPOSE_CHROME ? model : lastModel.current ?? model };
}
