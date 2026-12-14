// @vitest-environment jsdom
import { it, expect } from 'vitest';
import { configureRearQuality, getStageRenderScale, rearBackgroundScale, setStageAdaptiveScale } from '../../../src/utils/stageQualityRuntime';
import { getStagePowerPolicy, setStagePowerMode } from '../../../src/utils/stagePowerPolicy';

it('keeps glyph canvases native and restores full effects after a low tier or AOD session', () => {
    configureRearQuality({rearQuality:'auto',rearPerformanceTier:'low'});
    expect(rearBackgroundScale('background')).toBe(.75);
    setStageAdaptiveScale('fume', .5);
    expect(rearBackgroundScale('background')).toBe(.5);
    expect(getStageRenderScale('fume')).toBe(1);
    setStagePowerMode('AOD');
    expect(getStagePowerPolicy().fps).toBe(15);
    configureRearQuality({rearQuality:'max',rearPerformanceTier:'low'});
    setStageAdaptiveScale('hanabi', .5);
    expect(getStagePowerPolicy()).toMatchObject({fps:30,scale:1,effects:1});
    expect(getStageRenderScale('hanabi')).toBe(1);
    configureRearQuality({rearQuality:'eco'});
    expect(getStagePowerPolicy().fps).toBe(10);
    expect(getStageRenderScale('fume')).toBe(1);
    setStagePowerMode('DEEP_SLEEP');
    expect(getStagePowerPolicy().fps).toBe(0);
});
