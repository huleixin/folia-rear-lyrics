import { defineVisualizerTuning } from '../tuningRegistry';

// src/components/visualizer/metaphor/tuning.ts
export { normalizeMetaphorTuning } from './metaphorTuning';

export default defineVisualizerTuning({
    mode: 'metaphor',
    settingsKey: 'metaphorTuning',
    settingsSetterKey: 'handleSetMetaphorTuning',
    apply: (props, tuning) => ({ ...props, metaphorTuning: tuning }),
});
