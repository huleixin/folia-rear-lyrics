import { AdaptiveStageQuality } from './adaptiveStageQuality';
import { getStageAdaptiveScale, setStageAdaptiveScale } from './stageQualityRuntime';
import { getStagePowerPolicy } from './stagePowerPolicy';
import { requestVisualizerAnimationFrame, cancelVisualizerAnimationFrame, getVisualizerLowPower } from './visualizerFrameChannel';

// Components subscribe only to sparse quality decisions; samples never enter React state.
// A crossfade may briefly mount the same mode twice. Share its sampler until the last host leaves.
const monitors = new Map<string, { users: number; stop: () => void }>();
export function watchQuality(mode: string, frameRate: number | 'off') {
    let monitor = monitors.get(mode);
    if (!monitor) {
        const feedback = new AdaptiveStageQuality(getStageAdaptiveScale(mode));
        let frame = 0, disposed = false;
        const tick = (now: number) => {
            if (disposed) return;
            if (document.hidden || getVisualizerLowPower() || getStagePowerPolicy().mode !== 'NORMAL') feedback.resetWindow();
            else { const scale = feedback.sample(now, frameRate); if (scale !== null) setStageAdaptiveScale(mode, scale); }
            frame = requestVisualizerAnimationFrame(tick);
        };
        frame = requestVisualizerAnimationFrame(tick);
        monitor = { users: 0, stop: () => { disposed = true; cancelVisualizerAnimationFrame(frame); } };
        monitors.set(mode, monitor);
    }
    monitor.users++;
    return () => {
        if (--monitor.users === 0) { monitor.stop(); monitors.delete(mode); }
    };
}
