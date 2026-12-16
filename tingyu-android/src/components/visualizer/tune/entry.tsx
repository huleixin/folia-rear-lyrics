import React from 'react';
import { defineVisualizer } from '../definition';
import { DEFAULT_TUNE_TUNING } from './types';

// One Pixi stage survives track changes so the old scenery can dissolve into the new one.
const VisualizerTune = React.lazy(() => import('./VisualizerTune'));
const TuneSettingsPanel = React.lazy(() => import('./TuneSettingsPanel'));

export default defineVisualizer({
    mode: 'tune',
    // 排在所有样式最前面（商籁是 10）；只是展示顺序，默认样式仍是 DEFAULT_VISUALIZER_MODE（classic）
    order: 5,
    labelKey: 'ui.visualizerTune',
    labelFallback: '调谐',
    previewSeed: 'tune',
    previewStartOffset: 0,
    tuningKind: 'tune',
    render: props => <VisualizerTune {...props} tuneTuning={props.tuneTuning} />,
    renderSettingsPanel: props => (
        <React.Suspense fallback={null}>
            <TuneSettingsPanel {...props} />
        </React.Suspense>
    ),
    resetSettings: ({ resetTuneTuning, setDraftTuneTuning }) => {
        setDraftTuneTuning?.(DEFAULT_TUNE_TUNING);
        if (resetTuneTuning) {
            resetTuneTuning();
        } else {
            void import('../../../stores/useVisualizerSettingsStore').then(
                module => module.useVisualizerSettingsStore.getState().handleResetTuneTuning(),
            );
        }
    },
});
