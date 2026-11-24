import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StageControlVisibility, readStageSmartPreference } from '@/services/stageControlVisibility';

describe('stage control idle policy', () => {
    let manager: StageControlVisibility, hidden: boolean;
    beforeEach(() => { vi.useFakeTimers(); hidden = false; manager = new StageControlVisibility(v => { hidden = v; }); });
    afterEach(() => { manager.dispose(); expect(vi.getTimerCount()).toBe(0); vi.useRealTimers(); });
    const advance = (ms: number) => vi.advanceTimersByTime(ms);
    it('enters visible, hides at exactly five seconds and gives a tap the same clock', () => {
        manager.update(true, 'smart', true, false);
        advance(4999); expect(hidden).toBe(false); advance(1); expect(hidden).toBe(true);
        manager.tap(); expect(hidden).toBe(false); advance(4999); expect(hidden).toBe(false);
        advance(1); expect(hidden).toBe(true); manager.tap(); manager.tap(); expect(hidden).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
    });
    it('pins pause and failure, resumes a fresh clock and cancels obsolete timers', () => {
        manager.update(true, 'smart', true, false); advance(4000);
        manager.update(true, 'smart', false, false); manager.tap(); advance(9000); expect(hidden).toBe(false);
        manager.update(true, 'smart', true, false); advance(5000); expect(hidden).toBe(true);
        manager.update(true, 'smart', true, true); manager.tap(); advance(9000); expect(hidden).toBe(false);
        manager.update(true, 'smart', true, false); advance(5000); expect(hidden).toBe(true);
    });
    it('restarts for manual controls but preserves an automatic track change and viewport update', () => {
        manager.update(true, 'smart', true, false); advance(4000);
        manager.update(true, 'smart', true, false); advance(1000); expect(hidden).toBe(true);
        manager.update(true, 'smart', true, false); expect(hidden).toBe(true);
        manager.interact(); advance(4000); manager.interact(); expect(vi.getTimerCount()).toBe(1);
        advance(4999); expect(hidden).toBe(false); advance(1); expect(hidden).toBe(true);
    });
    it('holds seek and multiple panels until the last closes, then starts five seconds', () => {
        manager.update(true, 'smart', true, false); advance(5000); expect(hidden).toBe(true);
        manager.hold('seek', true); manager.hold('menu', true); advance(12000); expect(hidden).toBe(false);
        manager.hold('seek', false); advance(12000); expect(hidden).toBe(false); expect(vi.getTimerCount()).toBe(0);
        manager.hold('menu', false); advance(4000); manager.hold('menu', false); advance(1000); expect(hidden).toBe(true);
    });
    it('always visible cancels every timer, switches immediately and honors exit/re-entry', () => {
        manager.update(true, 'smart', true, false); advance(5000);
        manager.update(true, 'always', true, false); manager.tap(); advance(20000); expect(hidden).toBe(false);
        expect(vi.getTimerCount()).toBe(0); manager.update(true, 'smart', true, false); advance(4000);
        manager.update(false, 'smart', true, false); advance(9000); expect(hidden).toBe(false);
        manager.update(true, 'smart', true, false); advance(5000); expect(hidden).toBe(true);
    });
});

describe('existing preference migration', () => {
    it.each([
        [{}, true], [{folia_android_immersive_mode:'false',player_chrome_visibility_mode:'auto-hide'},false],
        [{folia_android_immersive_mode:'true',player_chrome_visibility_mode:'always-visible'},true],
        [{player_chrome_visibility_mode:'always-visible'},false], [{player_chrome_visibility_mode:'auto-hide'},true],
        [{player_chrome_visibility_mode:'always-hidden'},true], [{auto_hide_player_chrome:'false'},false],
    ] as [Record<string,string>,boolean][])('preserves explicit choices %j', (values, expected) => {
        const data = new Map(Object.entries(values));
        const storage = {getItem:(k:string) => data.get(k) ?? null, setItem:(k:string,v:string) => { data.set(k,v); }};
        expect(readStageSmartPreference(storage)).toBe(expected);
        expect(readStageSmartPreference(storage)).toBe(expected);
        expect(data.get('folia_android_immersive_mode')).toBe(String(expected));
        for (const [key,value] of Object.entries(values)) expect(data.get(key)).toBe(value);
    });
});
