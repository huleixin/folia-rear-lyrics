// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { VisualizerSharedProps } from '../../../src/components/visualizer/definition';
import { DEFAULT_HANABI_TUNING } from '../../../src/components/visualizer/hanabi/types';
import { rearStageLines, rearStagePresentation } from '../../../src/utils/rearStagePresentation';
import { DEFAULT_LUMIERE_TUNING, DEFAULT_TEMPERA_TUNING } from '../../../src/types';
import { resolveSceneResolution } from '../../../src/utils/stageRenderBudget';

const text = '海🌙岸';
const line = { fullText: text, startTime: 2, endTime: 5, words: [{ text, startTime: 2, endTime: 5 }] };
const props = {
    lyricsFontScale: 1.5, hanabiTuning: { ...DEFAULT_HANABI_TUNING, renderQuality: 'low', ambient: .8 },
    lumiereTuning: { ...DEFAULT_LUMIERE_TUNING, renderQuality: 'low' },
    temperaTuning: { ...DEFAULT_TEMPERA_TUNING, postProcessTextureCompression: true },
} as VisualizerSharedProps;

describe('rear stage presentation', () => {
    it('preserves authored timing and safely animates untimed graphemes only on supported stages', () => {
        const lines = [line];
        expect(rearStageLines('hanabi', lines, true)).toBe(lines);
        expect(rearStageLines('hanabi', lines)).toBe(lines);
        expect(rearStageLines('monet', lines, false)).toBe(lines);
        expect(rearStageLines('hanabi', lines, false)[0].words.map(w => [w.text, w.startTime, w.endTime]))
            .toEqual([['海', 2, 3], ['🌙', 3, 4], ['岸', 4, 5]]);
        const timed = { ...line, words: [{ ...line.words[0], startTime: 2.2 }] };
        expect(rearStageLines('hanabi', [timed], false)[0]).toBe(timed);
        expect(line.words).toHaveLength(1);
    });
    it('retains reading scale at every quality and never rewrites stored settings', () => {
        for (const quality of ['auto', 'eco', 'max'] as const)
            expect(rearStagePresentation('sonnet', props, quality).lyricsFontScale).toBeCloseTo(1.5 * 1.16);
        expect(rearStagePresentation('hanabi', props, 'max').hanabiTuning).toMatchObject({ renderQuality: 'full', ambient: .8 });
        expect(rearStagePresentation('lumiere', props, 'max').lumiereTuning?.renderQuality).toBe('full');
        expect(rearStagePresentation('tempera', props, 'max').temperaTuning?.postProcessTextureCompression).toBe(false);
        expect(props.hanabiTuning?.renderQuality).toBe('low');
        expect(rearStagePresentation('lumiere', {} as VisualizerSharedProps, 'auto', .75).lumiereTuning?.renderQuality).toBe('balanced');
    });
    it('uses native density for the composited scene on a dense rear panel', () => {
        document.documentElement.dataset.foliaSurface = 'rear-lyrics-panel';
        try { expect(resolveSceneResolution(455, 285, .75, 'tempera')).toBe(window.devicePixelRatio); }
        finally { delete document.documentElement.dataset.foliaSurface; }
    });
});
