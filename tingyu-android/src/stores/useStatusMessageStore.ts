import { create } from 'zustand';
import type React from 'react';
import type { StatusMessage } from '../types';
import { chromeNative, PREHIDE_COMPOSE_CHROME } from '../services/nativeChrome';

// Only plain messages can be represented by the native capsule. Keep the
// original object (including action callbacks) available for a failed delivery.
function acceptsCapsule(message: StatusMessage | null): boolean {
    return !!(message?.text.trim() && PREHIDE_COMPOSE_CHROME &&
        typeof chromeNative?.statusMessage === 'function' &&
        !message.sticky && !message.persistent && !message.onAction && !message.onCancel &&
        !message.actionLabel && !message.cancelLabel);
}

// At most one layout query per message. Canvas-only stages use a conservative
// reading band in Compose. Never observe word progress or send animation frames.
function readingBand() {
    if (typeof document === 'undefined' || !document.querySelector('[data-testid="mobile-stage-chrome"]')) return {};
    const node = document.querySelector('[data-testid="player-visual-surface"] :is([data-lyric-phase="active"],[data-claddagh-current])');
    const rect = node?.getBoundingClientRect();
    if (!rect?.height || !window.innerHeight) return {};
    return { lyricTop: rect.top / window.innerHeight, lyricBottom: rect.bottom / window.innerHeight };
}

// src/stores/useStatusMessageStore.ts
// The app's single toast/status channel.
//
// This used to be a round trip: App.tsx owned `statusMsg` as React state, handed `setStatusMsg`
// down to ~20 hooks, and separately registered it into useSettingsUiStore as `statusSetter` so
// that store's 61 `notify()` calls could reach it. Every emitter therefore had to be given the
// setter as a parameter. Owning it here lets any emitter — React or not — import one stable
// function instead, so the setter stops travelling through props and dependency arrays.

export type StatusSetter = React.Dispatch<React.SetStateAction<StatusMessage | null>>;

type StatusMessageState = {
    message: StatusMessage | null;
    owner: 'web' | 'native';
    event: number;
    /** Accepts the updater form because callers reason about the previous toast (see
     *  usePlaybackQueueController, which clears only a persistent one). */
    setMessage: StatusSetter;
};

export const useStatusMessageStore = create<StatusMessageState>((set) => ({
    message: null,
    owner: 'web',
    event: 0,
    setMessage: (next) => set(state => {
        const message = typeof next === 'function'
            ? (next as (prev: StatusMessage | null) => StatusMessage | null)(state.message)
            : next;
        // Timed unavailable/unplayable prompts own the toast slot until their own skip/cancel callbacks clear them.
        if (state.message?.sticky && message === null) return state;
        if (state.message?.sticky && message && !message.sticky && message !== state.message) return state;
        if (state.message === message) return state;
        return { message, event: state.event + 1, owner: acceptsCapsule(message) ? 'native' : 'web' };
    }),
}));

// Decide ownership before React can mount the web live region. A rejected
// delivery cannot revive a replaced message, even when the same object is reused.
useStatusMessageStore.subscribe((state, previous) => {
    if (state.event === previous.event) return;
    if (state.owner !== 'native' || !state.message) {
        if (previous.owner === 'native') void chromeNative.statusMessage({ visible: false }).catch(() => undefined);
        return;
    }
    const { message, event } = state;
    const fallback = () => useStatusMessageStore.setState(current =>
        current.event === event ? { owner: 'web' } : current);
    try {
        void chromeNative.statusMessage({
            visible: true, text: message.text.trim(), type: message.type,
            favorite: message.feedback === 'favorite', durationMs: message.durationMs,
            ...readingBand(),
        }).catch(fallback);
    } catch { fallback(); }
});

export const setStatusMessage: StatusSetter = next => useStatusMessageStore.getState().setMessage(next);

/** Explicitly dismisses the current toast, including a sticky countdown prompt when forced. */
export const clearStatusMessage = (force = false): void => {
    const current = useStatusMessageStore.getState().message;
    if (current?.sticky && !force) return;
    if (current) useStatusMessageStore.setState(state => ({ message: null, event: state.event + 1, owner: 'web' }));
};

/** Subscribe to the current toast. Only the component that renders it should call this. */
export const useStatusMessage = () => useStatusMessageStore(state => state.message);

export const useWebStatusMessage = () => useStatusMessageStore(state => state.owner === 'web' ? state.message : null);
