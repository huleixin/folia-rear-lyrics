import { BUILTIN_VISUALIZER_MODES, isBuiltinVisualizerMode } from '../../types/visualizerModes';
import type { VisualizerMode } from '../../types';

// These are the exact lazy modules used by the actual renderer; warming code never opens a canvas,
// subscribes to the player, creates GPU textures or paints a preview.
const modules = import.meta.glob('./*/Visualizer*.tsx');
const renderRuntime = {
    hanabi: () => import('./hanabi/createHanabiPixiRuntime'),
    lumiere: () => import('./lumiere/createLumierePixiRuntime'),
    machi: () => import('./machi/createMachiRuntime'),
    metaphor: () => import('./metaphor/createMetaphorRuntime'),
    sonnet: () => import('./sonnet/createSonnetPixiRuntime'),
    tempera: () => import('./tempera/createTemperaPixiRuntime'),
    tune: () => import('./tune/runtime'),
} as const;
const warming = new Map<VisualizerMode, Promise<void>>();
export const STAGE_SCENE_MODULES = BUILTIN_VISUALIZER_MODES;

export function warmStageSceneModule(mode: VisualizerMode): Promise<void> {
    if (!isBuiltinVisualizerMode(mode)) return Promise.reject(new Error('Unknown built-in stage'));
    const pending = warming.get(mode);
    if (pending) return pending;
    const suffix = mode === 'classic' ? '' : mode[0].toUpperCase() + mode.slice(1);
    const load = modules['./' + mode + '/Visualizer' + suffix + '.tsx'];
    if (!load) return Promise.reject(new Error('Missing built-in stage module'));
    const nested = Object.prototype.hasOwnProperty.call(renderRuntime, mode)
        ? renderRuntime[mode as keyof typeof renderRuntime] : undefined;
    const result = (async () => {
        // Same lazy modules used by the visible renderer. Request independent code chunks
        // together instead of waiting for the wrapper before requesting the Pixi runtime.
        if (nested) await Promise.all([load(), nested(), import('pixi.js')]);
        else await load();
    })().catch(error => {
        warming.delete(mode);
        throw error;
    });
    warming.set(mode, result);
    return result;
}
