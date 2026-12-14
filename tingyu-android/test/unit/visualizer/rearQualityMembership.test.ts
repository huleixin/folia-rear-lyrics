// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { buildRearControlPage } from '../../../src/components/modal/settings/rearControlModel';
import { configureRearQuality, setStageAdaptiveScale } from '../../../src/utils/stageQualityRuntime';
import { resolveStageRenderRatio } from '../../../src/utils/stageRenderBudget';
import { getRearQuality } from '../../../src/utils/stagePowerPolicy';

describe('rear manual quality entitlement', () => {
    it('keeps the selection on Auto, with two clickable locked tiers despite a stored max', () => {
        const state = { quality: 'max' as const, available: true, snapshot: null, busy: false, failed: false, actionFailed: false };
        const section = buildRearControlPage('control', state, key => key).sections.find(s => s.id === 'quality');
        expect(section?.items?.map(({ title, selected, locked, disabled }) => [title, selected, locked, disabled]))
            .toEqual([['自动', true, false, false], ['原画', false, true, false], ['省电', false, true, false]]);
    });
    it('caps the actual Fume surface for free accounts, including stale max snapshots', () => {
        const density = window.devicePixelRatio;
        try {
            configureRearQuality({ rearQuality: 'max', rearQualityLimited: true, rearPerformanceTier: 'high' });
            expect(getRearQuality()).toBe('auto');
            expect(resolveStageRenderRatio(density, 2, 'fume')).toBe(density * .75);
            setStageAdaptiveScale('fume', .5);
            expect(resolveStageRenderRatio(density, 2, 'fume')).toBe(density * .5);
            configureRearQuality({ rearQuality: 'max', rearQualityLimited: false, rearPerformanceTier: 'low' });
            setStageAdaptiveScale('fume', .5);
            expect(resolveStageRenderRatio(density, 2, 'fume')).toBe(density);
        } finally {
            configureRearQuality({ rearQuality: 'auto', rearQualityLimited: false, rearPerformanceTier: 'high' });
        }
    });
});
