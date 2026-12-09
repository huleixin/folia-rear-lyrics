import { create } from 'zustand';
import type React from 'react';
import type { StatusMessage } from '../types';
import { chromeNative, PREHIDE_COMPOSE_CHROME } from '../services/nativeChrome';

function syncNativeStatusMessage(message: StatusMessage | null): void {
    if (!PREHIDE_COMPOSE_CHROME || typeof chromeNative?.statusMessage !== 'function') return;
    const text = message?.text?.trim() ?? '';
    void chromeNative.statusMessage(
        text
            ? {
                visible: true,
                type: message?.type ?? 'info',
                text,
                persistent: Boolean(message?.persistent || message?.sticky),
            }
            : { visible: false },
    ).catch(() => undefined);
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
    /** Accepts the updater form because callers reason about the previous toast (see
     *  usePlaybackQueueController, which clears only a persistent one). */
    setMessage: StatusSetter;
};

export const useStatusMessageStore = create<StatusMessageState>((set) => ({
    message: null,
    setMessage: (next) => set(state => {
        const message = typeof next === 'function'
            ? (next as (prev: StatusMessage | null) => StatusMessage | null)(state.message)
            : next;
        // Timed unavailable/unplayable prompts own the toast slot until their own skip/cancel callbacks clear them.
        if (state.message?.sticky && message === null) return state;
        if (state.message?.sticky && message && !message.sticky && message !== state.message) return state;
        return { message };
    }),
}));

/**
 * Module-level emitter for everything that is not a React component: stores, services, and the
 * hooks that used to receive `setStatusMsg` as a parameter. Its identity is stable, so it never
 * needs to appear in a dependency array.
 */
export const setStatusMessage: StatusSetter = (next) => {
    useStatusMessageStore.getState().setMessage(next);
    syncNativeStatusMessage(useStatusMessageStore.getState().message);
};

/** Explicitly dismisses the current toast, including a sticky countdown prompt when forced. */
export const clearStatusMessage = (force = false): void => {
    const current = useStatusMessageStore.getState().message;
    if (current?.sticky && !force) return;
    useStatusMessageStore.setState({ message: null });
    syncNativeStatusMessage(null);
};

/** Subscribe to the current toast. Only the component that renders it should call this. */
export const useStatusMessage = () => useStatusMessageStore(state => state.message);
