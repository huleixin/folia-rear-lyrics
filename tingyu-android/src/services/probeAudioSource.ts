import { getFoliaNative } from '../platform/foliaNative';
import type { AudioTrackFormat } from '../types/nativeAudio';

// src/services/probeAudioSource.ts
// Load metadata on a silent temporary element before replacing the live source.
export interface ProbeAudioResult {
    duration: number | null;
}

type NativeProbeResult = { format: AudioTrackFormat; duration: number | null }
    | { error: 'format' | 'request' | 'timeout' | 'cancelled' };

export function probeNativePlaybackSource(url: string): Promise<NativeProbeResult> {
    return getFoliaNative<{ probePlaybackSource(input: { url: string }): Promise<NativeProbeResult> }>()
        .probePlaybackSource({ url });
}

export function probeAudioSource(url: string, isCurrent: () => boolean): Promise<ProbeAudioResult> {
    if (typeof Audio === 'undefined') {
        return Promise.resolve({ duration: null });
    }
    return new Promise((resolve, reject) => {
        const audio = new Audio();
        const cleanup = () => { clearTimeout(timer); audio.onloadedmetadata = null; audio.onerror = null; audio.removeAttribute('src'); audio.load(); };
        const timer = setTimeout(() => { cleanup(); reject(new Error('Audio source timed out')); }, 12000);
        audio.preload = 'metadata';
        audio.onloadedmetadata = () => {
            const rawDuration = audio.duration;
            const duration = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : null;
            cleanup();
            if (isCurrent()) resolve({ duration });
            else reject(new Error('Stale quality switch'));
        };
        audio.onerror = () => { cleanup(); reject(new Error('Cannot decode requested quality')); };
        audio.src = url; audio.load();
    });
}
