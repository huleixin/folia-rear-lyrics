import { usePlaybackStore } from '../../stores/usePlaybackStore';
import type { ObservedMedia } from '../mediaShim';

// src/services/hifi/hifiMediaShim.ts
// Supplies a read-only HTMLMediaElement stand-in for observers (scrobbling, listening reports,
// Media Session) when an external companion player (e.g. Apple Music) owns playback.

export type { ObservedMedia } from '../mediaShim';

let otherRouteMedia: (() => ObservedMedia | null) | null = null;

/** Register the shim exposed when the external route owns playback. */
export const setExternalRouteMedia = (reader: (() => ObservedMedia | null) | null) => {
    otherRouteMedia = reader;
};

/** Returns the observed media element for the current playback route. */
export const getObservedMedia = (fallback: HTMLAudioElement | null): ObservedMedia | null => {
    if (usePlaybackStore.getState().playbackRoute === 'external') {
        return otherRouteMedia?.() ?? null;
    }
    return fallback;
};
