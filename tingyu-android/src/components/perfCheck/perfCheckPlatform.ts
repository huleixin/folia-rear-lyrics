import { isAndroidNativeRuntime } from '../../utils/platform';
import { readAndroidDisplayFrameRateInfo } from '../../services/androidDisplayFrameRate';
import { useVisualizerSettingsStore } from '../../stores/useVisualizerSettingsStore';
import type { PerfCheckProcessMemory, PerfCheckSettings } from './perfCheckTypes';

// src/components/perfCheck/perfCheckPlatform.ts
// Bridges device performance check to TingYu's stageRenderSettings & visualizerFrameRate stores,
// and reads real native display refresh rate when running inside Android WebView.

export const readPerfCheckMetrics = async (): Promise<PerfCheckProcessMemory | null> => {
    const info = await readAndroidDisplayFrameRateInfo();
    if (!info || !Number.isFinite(info.refreshRate) || (info.refreshRate ?? 0) <= 0) {
        return null;
    }
    return {
        totalMb: 0,
        byType: {},
        processes: 1,
        refreshHz: info.refreshRate!,
    };
};

export const readCurrentPerfCheckSettings = (): PerfCheckSettings => {
    const state = useVisualizerSettingsStore.getState();
    return {
        frameRate: state.visualizerFrameRate,
        scale: state.stageRenderSettings.quality.scale,
        antialias: state.stageRenderSettings.quality.antialias,
    };
};

/** Applies the user-selected PerfCheck recommendation into persistent settings ONLY when explicitly clicked. */
export const applyPerfCheckChoice = async (settings: PerfCheckSettings): Promise<boolean> => {
    const store = useVisualizerSettingsStore.getState();
    store.handleSetVisualizerFrameRate(settings.frameRate);
    store.handleSetStageRenderSettings({
        ...store.stageRenderSettings,
        preset: 'custom',
        quality: {
            scale: settings.scale,
            antialias: settings.antialias,
        },
    });
    return true;
};

export const isEmbeddedPerfCheck = (): boolean => isAndroidNativeRuntime() || typeof window !== 'undefined';
