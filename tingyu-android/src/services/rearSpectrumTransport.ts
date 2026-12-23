import type { ObservableRearProTrack, RearStageProSelection } from '../types/rearStagePro';

// Only current Media3 output may animate the rear surface; the retained appearance is independent.
type PlayingTrack = ObservableRearProTrack & { playing?: boolean; buffering?: boolean; positionMs?: number; sentAtMs?: number };
type SpectrumRequest = {
    track?: PlayingTrack | null;
    selection?: RearStageProSelection | null;
    visible: boolean;
    lowPower: boolean;
    staticMode?: boolean;
    externalPlayback?: boolean;
};

export const rearSpectrumPollDelay = (aod: boolean, playing: boolean, liveSpectrum: boolean) =>
    aod ? (playing && liveSpectrum ? 250 : 1000) : playing ? 100 : 250;

/** Rear polls and canvas frames are independent; old/duplicate packets cannot renew a beat. */
export function createRearSpectrumReceiver(publish: (receipt: RearStageProSelection | null) => void) {
    let identity = '';
    let sequence = -1;
    let hasSignal = false;
    const clear = () => {
        if (hasSignal) publish(null);
        // Keep the watermark across pause, hide, disconnect and resubscribe.
        hasSignal = false;
    };
    const update = ({ track, selection, visible, lowPower, staticMode, externalPlayback }: SpectrumRequest) => {
        const audio = selection?.music;
        if (!visible || staticMode || externalPlayback || !track?.playing || track.buffering || track.engine !== 'media3'
            || !selection?.rhythm || selection.musicSupported === false || selection.stage === 'still'
            || !track.songKey || selection.trackId !== track.songKey || !track.epoch || selection.epoch !== track.epoch
            || !track.outputSessionId || selection.outputSessionId !== track.outputSessionId
            || !Number.isSafeInteger(selection.generation) || !audio || !Number.isSafeInteger(audio.sequence) || audio.sequence < 0) {
            clear();
            return;
        }
        const nextIdentity = JSON.stringify([selection.trackId, selection.epoch, selection.outputSessionId, selection.generation]);
        if (nextIdentity !== identity) {
            clear();
            identity = nextIdentity;
            sequence = -1;
        }
        if (audio.sequence <= sequence) return;
        sequence = audio.sequence;
        // Position is an estimate from native playback, not decoded-buffer PTS. Tolerate normal
        // scheduler/IPC delay, but never present a pre-seek hit or a stale cached envelope.
        const lateTolerance = lowPower ? 650 : 370;
        const trackPosition = track.positionMs;
        // Native snapshot and its app WebView share the device wall clock. Drift/backward
        // wall-clock adjustments cannot reduce the native monotonic age supplied by Android.
        const deliveredAgo = typeof track.sentAtMs === 'number' && Number.isFinite(track.sentAtMs)
            ? Math.max(0, Date.now() - track.sentAtMs) : 0;
        if (deliveredAgo > lateTolerance
            || (audio.ageMs !== undefined && (!Number.isFinite(audio.ageMs) || audio.ageMs < 0 || audio.ageMs + deliveredAgo > lateTolerance))
            || (audio.positionMs !== undefined && (!Number.isFinite(audio.positionMs)
                || typeof trackPosition === 'number' && Number.isFinite(trackPosition) &&
                    (trackPosition - audio.positionMs > lateTolerance || audio.positionMs - trackPosition > 220)))) {
            clear();
            return;
        }
        hasSignal = true;
        publish(selection);
    };
    return { update, clear };
}
