import { defineVisualizerTuning } from '../tuningRegistry';

export * from './types';

export default defineVisualizerTuning({
    mode: 'tune',
    settingsKey: 'tuneTuning',
    settingsSetterKey: 'handleSetTuneTuning',
    apply: (props, tuning) => ({ ...props, tuneTuning: tuning }),
});
