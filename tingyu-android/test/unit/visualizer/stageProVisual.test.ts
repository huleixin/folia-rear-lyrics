import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { DEFAULT_CADENZA_TUNING, DEFAULT_FUME_TUNING } from '../../../src/types';
import { getVisualizerRegistryEntry } from '../../../src/components/visualizer/registry';
import { applyVisualizerTuning } from '../../../src/components/visualizer/tuningRegistry';
import type { VisualizerSharedProps } from '../../../src/components/visualizer/definition';
import { applyStageProTuning, captureOrdinaryStageTuning, editableStageRules, showEffectiveOrdinaryTuning, stageProModulation } from '../../../src/components/visualizer/stageProVisual';

describe('Stage Pro live rendering parameters', () => {
    it('passes the override to the real renderer tuning adapter, without mutating other settings', () => {
        const cadenza = { ...DEFAULT_CADENZA_TUNING, widthRatio: .6 };
        const bundle = { cadenza, fume: DEFAULT_FUME_TUNING };
        const tuned = applyStageProTuning('cadenza', bundle, { motionAmount: .45, glowIntensity: 99, widthRatio: 99 });
        const renderer = getVisualizerRegistryEntry('cadenza');
        const props = applyVisualizerTuning('cadenza', {} as VisualizerSharedProps, tuned);
        const element = renderer.render(props) as ReactElement<VisualizerSharedProps>;
        expect(element.props.cadenzaTuning).toEqual({ ...cadenza, motionAmount: .45, glowIntensity: 1.5 });
        expect(applyStageProTuning('cadenza', bundle, {}, false)).toBe(bundle);
        expect(tuned?.fume).toBe(DEFAULT_FUME_TUNING);
        expect(cadenza.motionAmount).toBe(1);
    });

    it('never raises Pro work beyond the baseline on limited devices and does not touch unsupported options', () => {
        expect(applyStageProTuning('fume', {}, { glowIntensity: 2, cameraSpeed: Infinity }, true)?.fume)
            .toEqual(DEFAULT_FUME_TUNING);
        expect(stageProModulation('sonnet', { cameraScale: 5, textureResolution: 5 }, true)).toEqual({ cameraScale: 1 });
        expect(stageProModulation('sonnet', { cameraScale: 6, caScale: .3 })).toEqual({ cameraScale: 2, caScale: .3 });
        expect(stageProModulation('classic', { cameraScale: 1.5 })).toBeUndefined();
        const base = { fume: DEFAULT_FUME_TUNING };
        expect(applyStageProTuning('still', base, { cameraSpeed: 1.3 })).toBe(base);
    });

    it('applies late-added live controls to the correct stage with the original fallback', () => {
        const patch = { cameraIntensity: .5, glyphMotion: .3, lensBlur: .8 };
        const tune = applyStageProTuning('tempera', undefined, patch);
        expect(tune?.tempera).toEqual(expect.objectContaining({ cameraIntensity: .5, glyphMotion: .3 }));
        expect(tune?.tempera).not.toHaveProperty('lensBlur');
        expect(applyStageProTuning('hanabi', undefined, { bloom: .4 })?.hanabi?.bloom).toBe(.4);
        expect(applyStageProTuning('lumiere', undefined, { lightIntensity: .7 })?.lumiere?.lightIntensity).toBe(.7);
        expect(applyStageProTuning('metaphor', undefined, { halftone: .67 })?.metaphor?.halftone).toBe(.67);
        expect(applyStageProTuning('nebbia', undefined, { neon: .75 })?.nebbia?.neon).toBe(.75);
    });
    it('gives Hanabi one free control per parameter and preserves distinct glow and saved 1.9 values', () => {
        const ordinary = { bloom: 1.9, chorusBloom: 1.9, glow: .35 };
        expect(editableStageRules('hanabi')).toBeUndefined();
        expect(editableStageRules('still')).toBeUndefined();
        expect(editableStageRules('sonnet')).toHaveProperty('motionScale');
        expect(editableStageRules('cadenza')).toHaveProperty('glowIntensity');
        expect(showEffectiveOrdinaryTuning('hanabi',ordinary)).toBe(ordinary);
        expect(showEffectiveOrdinaryTuning('hanabi',ordinary,{ bloom: .6 })).toEqual({ ...ordinary,bloom:.6 });
        expect(showEffectiveOrdinaryTuning('hanabi',ordinary,{ bloom: null,chorusBloom: 1.6 })).toEqual({ ...ordinary,chorusBloom:1.6 });
        expect(captureOrdinaryStageTuning('hanabi',ordinary)).toEqual({ bloom:1.9,chorusBloom:1.9 });
        expect(applyStageProTuning('hanabi',undefined,{ bloom:1.9 })?.hanabi?.bloom).toBe(1.9);
        expect(ordinary.glow).toBe(.35);
    });

});
