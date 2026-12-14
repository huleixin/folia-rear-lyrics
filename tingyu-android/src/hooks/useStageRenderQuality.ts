import { useEffect, useSyncExternalStore } from 'react';
import { useVisualizerSettingsStore } from '../stores/useVisualizerSettingsStore';
import { getRearQuality } from '../utils/stagePowerPolicy';
import {getVisualizerLowPower, subscribeVisualizerLowPower} from '../utils/visualizerFrameChannel';
import { watchQuality } from '../utils/stageQualityMonitor';
import { getStageAntialias, getStageRenderScale, isRearQualitySurface, subscribeStageQuality } from '../utils/stageQualityRuntime';

export const useStageAntialias = (mode: string, fallback: boolean) => useSyncExternalStore(subscribeStageQuality, () => getStageAntialias(mode, fallback), () => fallback);
export const useStageRenderScale = (mode: string) => useSyncExternalStore(subscribeStageQuality, () => getStageRenderScale(mode), () => 1);
export function useStageQualityMonitor(mode: string, preview = false, inactive = false) {
    const settings = useVisualizerSettingsStore(state => state.stageRenderSettings);
    const frameRate = useVisualizerSettingsStore(state => state.visualizerFrameRate);
    const rearProfile = useSyncExternalStore(subscribeStageQuality, getRearQuality, () => null);
    const aod = useSyncExternalStore(subscribeVisualizerLowPower, getVisualizerLowPower, () => false);
    useEffect(() => {
        if (aod || mode === 'machi' || preview || inactive || (isRearQualitySurface() ? rearProfile !== 'auto' : settings.preset !== 'auto')) return;
        const override = settings.modes[mode]?.scale;
        if (!isRearQualitySurface() && override && override !== 'global') return;
        return watchQuality(mode, frameRate);
    }, [mode, preview, inactive, settings, frameRate, rearProfile, aod]);
}
