import { defineVisualizerTuning } from '../tuningRegistry';
import { normalizeMiroTuning } from './types';
export * from './types';
export default defineVisualizerTuning({
    mode: 'miro',
    settingsKey: 'miroTuning',
    settingsSetterKey: 'handleSetMiroTuning',
    apply: (props, tuning) => ({ ...props, miroTuning: normalizeMiroTuning(tuning) }),
});
