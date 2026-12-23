import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import type { SongResult } from '../../../src/types';
import { BUILTIN_VISUALIZER_MODES } from '../../../src/types/visualizerModes';
import { chooseSmartStage, getStageFeatureWeights } from '../../../src/services/smartStageSelection';
import { SmartStagePlayback } from '../../../src/services/smartStageRuntime';
import type { StageProRules } from '../../../src/services/stageProPack';

const song = (id: string, name = 'Ordinary title', providerId = 'netease'): SongResult => ({
    id, name, album: { id: 'fixture-album', name: '' }, artists: [], durationMs: 180_000,
    sourceRef: { kind: 'online', providerId, mediaId: id },
});
const rules = JSON.parse(readFileSync(new URL('../../../stage-pro-resources/rules-v1.json', import.meta.url), 'utf8')) as StageProRules;
const fast = { bpm: 146, headDb: -9, lufs: null };
const slow = { bpm: 64, headDb: -26, lufs: null };

describe('smart-stage data pack and playback boundary', () => {
    it('classifies every registered built-in phone stage and does not admit arbitrary modes', () => {
        expect(Object.keys(rules.styles).sort()).toEqual([...BUILTIN_VISUALIZER_MODES].sort());
        const result = chooseSmartStage({ key: 'x', rules: { revision: 1, styles: { 'mod:local:ad': ['calm'] } },
            weights: { calm: 100 }, fallback: 'classic', previous: [] });
        expect(result).toEqual({ mode: 'classic', evidence: 'manual-fallback' });
    });

    it('uses available same-song tempo, loudness and explicit version names; uncertain inputs use the normal default', () => {
        const weights = (s: SongResult, audio = null as typeof fast | null) => getStageFeatureWeights(s, audio);
        expect(weights(song('a'))).toEqual({});
        expect(weights(song('a', 'Ambience'), { bpm: NaN, headDb: -9, lufs: null })).toEqual({});
        expect(weights(song('b'), slow).calm).toBeGreaterThan(4);
        expect(weights(song('c'), fast).dynamic).toBeGreaterThan(5);
        expect(weights(song('b', 'Dream (Acoustic)')).calm).toBe(4);
        expect(weights(song('c', 'Dance (Club Mix)')).rhythmic).toBe(4);
        expect(weights(song('d', 'Song (Wedding Version)')).romantic).toBe(4);
    });

    it('uses matching styles and avoids recently chosen styles if another strong match exists', () => {
        const choose = (key: string, previous: ('hanabi' | 'tempera')[]) => chooseSmartStage({
            key, rules: { revision: 1, styles: { hanabi: ['rhythmic', 'dynamic'], tempera: ['rhythmic', 'dynamic'], still: ['calm'] } },
            weights: { rhythmic: 6, dynamic: 6, calm: 1 }, fallback: 'still', previous,
        });
        expect(choose('1', ['hanabi']).mode).toBe('tempera');
        expect(choose('2', ['tempera']).mode).toBe('hanabi');
        expect(['tempera', 'hanabi']).toContain(choose('3', ['tempera', 'hanabi']).mode);
    });

    it('activates without switching the current song, prepares the next, and never recomputes for seeks or hydration', () => {
        const readProfile = vi.fn().mockReturnValue(fast);
        const emit = vi.fn();
        const a = song('1');
        const b = song('2');
        const c = song('3');
        const queue = [a, b, c];
        const controller = new SmartStagePlayback(rules, readProfile, emit);
        controller.update({ song: a, queue }, 'still', 'preserve');
        expect(emit).toHaveBeenLastCalledWith({ active: true, songKey: 'online:netease:1', mode: 'still' });
        expect(readProfile).toHaveBeenCalledTimes(1);
        expect(readProfile).toHaveBeenLastCalledWith(b);
        controller.update({ song: b, queue }, 'still');
        const picked = emit.mock.calls.at(-1)?.[0].mode;
        expect(rules.styles[picked]).toContain('rhythmic');
        expect(emit).toHaveBeenCalledTimes(2);
        expect(readProfile).toHaveBeenCalledTimes(2);
        expect(readProfile).toHaveBeenLastCalledWith(c);
        controller.update({ song: { ...b, name: 'Track 2 is hydrated', playbackSourceRevision: 'actual-bytes' }, queue }, 'still');
        expect(emit).toHaveBeenCalledTimes(2);
        expect(readProfile).toHaveBeenCalledTimes(2);
    });

    it('keeps fast native cutovers isolated including an A→B→A return and duplicate ID in another source', () => {
        const emit = vi.fn();
        const a = song('duplicate', 'Piano Version');
        const b = song('duplicate', 'Club Mix', 'qq');
        const controller = new SmartStagePlayback(rules, () => null, emit);
        controller.update({ song: null, queue: [] }, 'classic', 'restore');
        controller.update({ song: a, queue: [a, b] }, 'classic');
        const aMode = emit.mock.lastCall?.[0].mode;
        controller.update({ song: b, queue: [a, b] }, 'classic');
        const bMode = emit.mock.lastCall?.[0].mode;
        expect(bMode).not.toBe(aMode);
        expect(emit).toHaveBeenLastCalledWith({ active: true, songKey: 'online:qq:duplicate', mode: bMode });
        controller.update({ song: a, queue: [a, b] }, 'classic');
        expect(emit).toHaveBeenLastCalledWith({ active: true, songKey: 'online:netease:duplicate', mode: aMode });
    });

    it('manual mode takes immediate precedence, persists the track override and does not reuse invalid older pack memory', () => {
        const emit = vi.fn();
        const a = song('one', 'Club Mix');
        const b = song('two', 'Acoustic');
        const data = new Map<string, string>();
        const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
        const initial = new SmartStagePlayback(rules, () => fast, emit, storage);
        initial.update({ song: a, queue: [] }, 'classic');
        initial.manual('still');
        expect(emit.mock.lastCall?.[0].mode).toBe('still');
        initial.update({ song: b, queue: [] }, 'classic');
        initial.update({ song: a, queue: [] }, 'classic');
        expect(emit.mock.lastCall?.[0].mode).toBe('still');
        initial.flushMemory();
        const restored = new SmartStagePlayback(rules, () => fast, emit, storage);
        restored.update({ song: a, queue: [] }, 'classic', 'restore');
        expect(emit.mock.lastCall?.[0].mode).toBe('still');
        const enabledMidSong = new SmartStagePlayback(rules, () => fast, emit, storage);
        enabledMidSong.update({ song: a, queue: [] }, 'classic', 'preserve');
        expect(emit.mock.lastCall?.[0].mode).toBe('classic');
        enabledMidSong.update({ song: b, queue: [] }, 'classic');
        enabledMidSong.update({ song: a, queue: [] }, 'classic');
        expect(emit.mock.lastCall?.[0].mode).toBe('still');
        const upgraded = new SmartStagePlayback({ ...rules, revision: 2 }, () => fast, emit, storage);
        upgraded.update({ song: a, queue: [] }, 'classic');
        expect(emit.mock.lastCall?.[0].mode).not.toBe('still');
        upgraded.flushMemory();
    });

    it('does not pin a fallback if profile acquisition/timeouts leave no evidence on first play', () => {
        const emit = vi.fn();
        const a = song('one');
        const audio = vi.fn().mockReturnValue(null);
        const controller = new SmartStagePlayback(rules, audio, emit);
        controller.update({ song: a, queue: [] }, 'still');
        expect(emit.mock.lastCall?.[0].mode).toBe('still');
        controller.update({ song: null, queue: [] }, 'still');
        audio.mockReturnValue(fast);
        controller.update({ song: a, queue: [] }, 'still');
        expect(emit.mock.lastCall?.[0].mode).not.toBe('still');
    });
});
