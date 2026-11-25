import React from 'react';
import { defineVisualizer } from '../definition';
import { DEFAULT_METAPHOR_TUNING } from './types';

const VisualizerMetaphor = React.lazy(() => import('./VisualizerMetaphor'));
const MetaphorSettingsPanel = React.lazy(() => import('./MetaphorSettingsPanel'));

// src/components/visualizer/metaphor/entry.tsx
// Registers 隐喻 (Metaphor): ink metaballs, halftone grain, and hard-cut lyric composition.
export default defineVisualizer({
    mode: 'metaphor',
    order: 29.5,
    labelKey: 'ui.visualizerMetaphor',
    labelFallback: '隐喻',
    previewSeed: 'metaphor',
    previewStartOffset: 0,
    tuningKind: 'metaphor',
    usesWordSegmentation: true,
    render: props => <VisualizerMetaphor {...props} metaphorTuning={props.metaphorTuning} />,
    renderSettingsPanel: props => (
        <React.Suspense fallback={null}>
            <MetaphorSettingsPanel {...props} />
        </React.Suspense>
    ),
    resetSettings: ({ resetMetaphorTuning, setDraftMetaphorTuning }) => {
        setDraftMetaphorTuning?.(DEFAULT_METAPHOR_TUNING);
        if (resetMetaphorTuning) resetMetaphorTuning();
        else void import('../../../stores/useVisualizerSettingsStore').then(module => module.useVisualizerSettingsStore.getState().handleResetMetaphorTuning());
    },
});
