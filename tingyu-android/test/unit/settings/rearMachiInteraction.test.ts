// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { rearMachiInteractionAllowed, isRearMachiGestureTarget, isRearMachiPanelTarget } from '@/components/rear/rearMachiInteraction';

const live = { rearTransport: true, connected: true, stageActive: true, preparing: false, aod: false, mode: 'machi', displayMode: 'machi' };

describe('rear Machi input ownership', () => {
    it('only accepts current, connected, live rear renderer', () => {
        expect(rearMachiInteractionAllowed(live)).toBe(true);
        for (const change of [
            { rearTransport: false }, { connected: false }, { stageActive: false },
            { preparing: true }, { aod: true }, { mode: 'nebbia' }, { displayMode: 'still' },
        ]) expect(rearMachiInteractionAllowed({ ...live, ...change })).toBe(false);
    });
    it('identifies nested scene/control targets without confusing the playback bar', () => {
        const root = document.createElement('main');
        root.innerHTML = '<div data-machi-gesture><canvas></canvas></div><section data-machi-framing-panel><button></button></section><button data-machi-gear><svg></svg></button><div data-machi-framing-dismiss></div><div data-testid="rear-progress"><button></button></div>';
        const canvas = root.querySelector('canvas');
        const panel = root.querySelector('section button');
        const playback = root.querySelector('[data-testid="rear-progress"] button');
        expect(isRearMachiGestureTarget(canvas)).toBe(true);
        expect(isRearMachiPanelTarget(panel)).toBe(true);
        expect(isRearMachiGestureTarget(panel)).toBe(false);
        expect(isRearMachiGestureTarget(playback)).toBe(false);
        expect(isRearMachiPanelTarget(playback)).toBe(false);
        expect(isRearMachiPanelTarget(root.querySelector('[data-machi-gear] svg'))).toBe(true);
        expect(isRearMachiPanelTarget(root.querySelector('[data-machi-framing-dismiss]'))).toBe(true);
        expect(isRearMachiGestureTarget(null)).toBe(false);
    });
});
