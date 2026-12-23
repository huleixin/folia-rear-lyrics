import { describe, expect, it, vi } from 'vitest';
import { createRearSpectrumReceiver, rearSpectrumPollDelay } from '@/services/rearSpectrumTransport';
import type { RearStageProSelection } from '@/types/rearStagePro';

// The transport must never turn retained/reordered packets into fresh visible beats.
const track = { engine: 'media3', songKey: 'song-a', epoch: 'track-1', outputSessionId: 'speaker', playing: true, positionMs: 2000 };
const receipt = (sequence: number, overrides: Partial<RearStageProSelection> = {}): RearStageProSelection => ({
    trackId: track.songKey, epoch: track.epoch, outputSessionId: track.outputSessionId, generation: 1,
    stage: 'hanabi', rhythm: true, musicSupported: true, spectrumStrength: 'balanced',
    music: { sequence, positionMs: 1990, ageMs: 10, rms: .6, low: .7, mid: .4, high: .3, transient: .5, shortEnergy: .4, longEnergy: .5 },
    ...overrides,
});
describe('rear spectrum playback guard', () => {
    it('forwards only fresh, matching media3 samples without touching the selected intensity', () => {
        const publish = vi.fn(), gate = createRearSpectrumReceiver(publish);
        gate.update({ track, selection: receipt(1), visible: true, lowPower: false });
        gate.update({ track, selection: receipt(1), visible: true, lowPower: false });
        gate.update({ track, selection: receipt(0), visible: true, lowPower: false });
        gate.update({ track, selection: receipt(2, { spectrumStrength: 'strong' }), visible: true, lowPower: false });
        expect(publish.mock.calls.map(([value]) => [value.music.sequence, value.spectrumStrength])).toEqual([[1, 'balanced'], [2, 'strong']]);
    });

    it('discards delayed PCM on hidden-to-visible, pause, disconnect and disallowed contexts', () => {
        const publish = vi.fn(), gate = createRearSpectrumReceiver(publish);
        const base = { track, selection: receipt(2), visible: true, lowPower: false };
        gate.update(base);
        gate.update({ ...base, visible: false });
        gate.update(base);
        expect(publish.mock.calls).toEqual([[base.selection], [null]]);
        gate.update({ ...base, selection: receipt(3) });
        gate.update({ ...base, track: { ...track, playing: false } });
        gate.update({ ...base, selection: receipt(3) });
        gate.update({ ...base, selection: receipt(4) });
        gate.clear();
        gate.update({ ...base, selection: receipt(4) });
        expect(publish.mock.calls.map(([value]) => value?.music.sequence ?? null)).toEqual([2, null, 3, null, 4, null]);
        for (const denied of [{ staticMode: true }, { externalPlayback: true },
            { selection: receipt(5, { stage: 'still' }) }, { selection: receipt(5, { rhythm: false }) },
            { selection: receipt(5, { musicSupported: false }) }, { track: { ...track, engine: 'compatible' } }]) {
            gate.update({ ...base, selection: receipt(5), ...denied });
        }
        expect(publish).toHaveBeenCalledTimes(6);
    });

    it('drops samples from a prior seek, track or output while allowing real all-zero audio', () => {
        const publish = vi.fn(), gate = createRearSpectrumReceiver(publish);
        const base = { track, selection: receipt(3), visible: true, lowPower: false };
        gate.update(base);
        const sought = { ...base, track: { ...track, positionMs: 1100 }, selection: receipt(4) };
        gate.update(sought);
        expect(publish).toHaveBeenLastCalledWith(null);
        const newTrack = { ...track, songKey: 'song-b', epoch: 'track-2', outputSessionId: 'bt' };
        gate.update({ ...base, track: newTrack });
        expect(publish).toHaveBeenCalledTimes(2);
        const current = receipt(1, { trackId: 'song-b', epoch: 'track-2', outputSessionId: 'bt', generation: 2,
            music: { positionMs: 2000, sequence: 1, ageMs: 20, rms: 0, low: 0, mid: 0, high: 0, transient: 0, shortEnergy: 0, longEnergy: 0 } });
        gate.update({ ...base, track: newTrack, selection: current });
        expect(publish).toHaveBeenLastCalledWith(current);
    });

    it('uses faster but bounded foreground AOD polls only when live spectrum is needed', () => {
        expect(rearSpectrumPollDelay(true, true, true)).toBe(250);
        expect(rearSpectrumPollDelay(true, true, false)).toBe(1000);
        expect(rearSpectrumPollDelay(true, false, true)).toBe(1000);
        expect(rearSpectrumPollDelay(false, true, true)).toBe(100);
        const publish = vi.fn(), gate = createRearSpectrumReceiver(publish);
        const playing = { track, visible: true, lowPower: true };
        const audio = receipt(1).music!;
        gate.update({ ...playing, selection: receipt(1, { music: { ...audio, ageMs: 670 } }) });
        expect(publish).not.toHaveBeenCalled();
        gate.update({ ...playing, selection: receipt(2, { music: { ...audio, sequence: 2, ageMs: 450 } }) });
        expect(publish).toHaveBeenCalledTimes(1);
        gate.update({ ...playing, track: { ...track, sentAtMs: Date.now() - 1500 }, selection: receipt(3) });
        expect(publish).toHaveBeenLastCalledWith(null);
    });
});
