import { scheduleUiWarmup } from '../../../services/uiWarmup';

// Resolve the settings form only. VisPlayground does not mount a scene on
// native phones. The editor document still starts after the MIUIX handoff.
const load = () => import('../../visualizer/VisPlayground');
let loaded: Awaited<ReturnType<typeof load>> | undefined;
export const peekStageForm = () => loaded?.default;
export async function loadStageForm() {
    return loaded ??= await load();
}
export const warmStageForm = () => scheduleUiWarmup(loadStageForm, 'settings');
