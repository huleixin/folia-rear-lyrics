import { afterEach, describe, expect, it, vi } from 'vitest';
import { StageMusicDrawing, StageMusicOnset, publishStageMusic, type StageMusicReceipt } from '../../../src/components/visualizer/stageMusicSignal';

afterEach(() => { publishStageMusic('front'); publishStageMusic('rear'); });

const receipt = { trackId: 'track', outputSessionId: 'session', epoch: 'epoch', stage: 'hanabi', generation: 17, rhythm: true } as const;
const pulse = (sequence: number): StageMusicReceipt => ({
    ...receipt, music: { sequence, rms: .5, low: 1, mid: .5, high: .2, transient: .8, shortEnergy: .6, longEnergy: .4 },
});

describe('stage music drawing signal', () => {
    it('smooths and emits only actual paint receipts, throttled and with exact stage identity', () => {
        const drawing = new StageMusicDrawing();
        const report = vi.fn();
        drawing.bind({ screen: 'front', receipt, report });
        publishStageMusic('front', pulse(1), 0);
        const first = drawing.read(false, 10)!;
        expect(first.transient).toBeGreaterThan(first.high);
        expect(first.low).toBeLessThan(1);
        expect(report).not.toHaveBeenCalled();
        drawing.applied('tune', { wrong: 1 }, 10);
        expect(report).not.toHaveBeenCalled();
        drawing.applied('hanabi', { sparkSpread: .6 }, 11);
        drawing.applied('hanabi', { sparkSpread: .8 }, 900);
        expect(report).toHaveBeenCalledOnce();
        expect(report).toHaveBeenCalledWith(expect.objectContaining({
            epoch: 'epoch', outputSessionId: 'session', generation: 17, style: 'hanabi', channels: { sparkSpread: .6 },
        }));
        expect(drawing.read(true, 12)).toBeUndefined();
        publishStageMusic('front');
    });
    it('rejects a prior occurrence and does not make repeated rear snapshots fresh', () => {
        const drawing = new StageMusicDrawing();
        drawing.bind({ screen: 'rear', receipt, report: vi.fn() });
        publishStageMusic('rear', { ...pulse(1), epoch: 'wrong' }, 0);
        expect(drawing.read(false, 5)).toBeUndefined();
        publishStageMusic('rear', pulse(2), 10);
        expect(drawing.read(false, 20)).toBeDefined();
        publishStageMusic('rear', pulse(2), 1800);
        publishStageMusic('rear', pulse(1), 1900);
        let value;
        for (let at = 1960; at < 4100; at += 80) value = drawing.read(false, at);
        expect(value).toBeUndefined();
        publishStageMusic('rear');
    });
    it('rejects malformed or unbound signal; rebinds without leaking either display’s music', () => {
        const drawing = new StageMusicDrawing();
        drawing.bind({ screen: 'front', receipt, report: vi.fn() });
        publishStageMusic('rear', pulse(50), 0);
        expect(drawing.read(false, 5)).toBeUndefined();
        const bad = pulse(51);
        publishStageMusic('front', { ...bad, music: { ...bad.music!, transient: Number.NaN } }, 5);
        expect(drawing.read(false, 10)).toBeUndefined();
        publishStageMusic('front', pulse(52), 15);
        expect(drawing.read(false, 20)).toBeDefined();
        drawing.bind();
        expect(drawing.read(false, 25)).toBeUndefined();
        publishStageMusic('front');
        publishStageMusic('rear');
    });
});

it('re-arms dense Hanabi bursts from consecutive real impulses while the visible tail stays high', () => {
    const drawing = new StageMusicDrawing();
    const onset = new StageMusicOnset(.68);
    drawing.bind({ screen: 'rear', receipt, report: vi.fn() });
    const push = (sequence: number, transient: number, at: number) => {
        const packet = pulse(sequence);
        publishStageMusic('rear', { ...packet, music: { ...packet.music!, transient } }, at);
        return drawing.read(false, at)!;
    };
    expect(onset.step(0, push(1, .8, 0).impulse)).toBe(true);
    expect(onset.step(.35, push(2, .8, 350).impulse)).toBe(false);
    expect(onset.step(.39, push(3, .025, 390).impulse)).toBe(false);
    expect(drawing.read(false, 391)?.transient).toBeGreaterThan(.12);
    expect(onset.step(.84, push(4, .8, 840).impulse)).toBe(true);
    expect(onset.step(.99, push(5, .8, 990).impulse)).toBe(false);
    publishStageMusic('rear');
});
it('cannot turn a frozen or expired sample into a fresh impulse', () => {
    const drawing = new StageMusicDrawing();
    drawing.bind({ screen: 'front', receipt, report: vi.fn() });
    publishStageMusic('front', pulse(1), 0);
    expect(drawing.read(false, 100)?.impulse).toBe(.8);
    expect(drawing.read(false, 900)?.impulse).toBe(0);
    expect(drawing.read(true, 901)).toBeUndefined();
    drawing.bind();
    expect(drawing.read(false, 903)).toBeUndefined();
    publishStageMusic('front');
});

it('smooths the shared segment intensity, constraining rear effects without changing audio onset', () => {
    const front = new StageMusicDrawing(), rear = new StageMusicDrawing();
    front.bind({ screen: 'front', receipt, report: vi.fn() });
    rear.bind({ screen: 'rear', receipt, limited: true, report: vi.fn() });
    const peak = pulse(10);
    const phrase = { ...peak, music: { ...peak.music!, phase: 'high' as const, intensity: 1.2 } };
    publishStageMusic('front', phrase, 100);
    publishStageMusic('rear', phrase, 100);
    for (let t = 100; t < 600; t += 50) {
        if (t === 400) {
            const next = { ...phrase, music: { ...phrase.music, sequence: 11 } };
            publishStageMusic('front', next, t);
            publishStageMusic('rear', next, t);
        }
        front.read(false, t); rear.read(false, t);
    }
    const f = front.read(false, 600)!;
    const r = rear.read(false, 600)!;
    expect(f.phase).toBe('high');
    expect(f.intensity).toBeGreaterThan(.6);
    expect(f.intensity).toBeLessThan(1);
    expect(r.intensity).toBeCloseTo(f.intensity * .63);
    expect(r.impulse).toBe(f.impulse);
    const release = { ...peak, music: { ...peak.music!, sequence: 12, phase: 'release' as const, intensity: 0 } };
    const prior = f.intensity;
    publishStageMusic('front', release, 601);
    const falling = front.read(false, 690)!;
    expect(falling.phase).toBe('release');
    expect(falling.intensity).toBeLessThan(prior);
    expect(falling.intensity).toBeGreaterThan(0);
    expect(front.read(true, 700)).toBeUndefined();
    publishStageMusic('front');
    publishStageMusic('rear');
});

it('tolerates old host samples without claiming a segment and rejects invalid extensions safely', () => {
    const drawing = new StageMusicDrawing();
    drawing.bind({ screen: 'front', receipt, report: vi.fn() });
    publishStageMusic('front', pulse(1), 0);
    const legacy = drawing.read(false, 1)!;
    expect(legacy.phase).toBeUndefined();
    expect(legacy.intensity).toBeGreaterThan(0);
    const invalid = pulse(2);
    publishStageMusic('front', { ...invalid, music: { ...invalid.music!, phase: 'bad' as never, intensity: Number.NaN } }, 1);
    const bands = drawing.read(false, 50)!;
    expect(bands.phase).toBeUndefined();
    expect(Number.isFinite(bands.intensity)).toBe(true);
    publishStageMusic('front');
});

it('does not replay the impulse already present when a mounted renderer was frozen', () => {
    const drawing = new StageMusicDrawing(), onset = new StageMusicOnset(.68);
    drawing.bind({ screen: 'front', receipt, report: vi.fn() });
    publishStageMusic('front', pulse(12), 0);
    expect(drawing.read(true, 100)).toBeUndefined();
    publishStageMusic('front', pulse(12), 105);
    expect(drawing.read(false, 106)).toBeUndefined();
    publishStageMusic('front', pulse(13), 111);
    expect(drawing.read(false, 112)?.impulse).toBe(.8);
    onset.reset(true);
    expect(onset.step(0, .8)).toBe(false);
    expect(onset.step(.15, .03)).toBe(false);
    expect(onset.step(.3, .8)).toBe(true);
    publishStageMusic('front');
});

it('applies strength independently without turning a setting change into a new pulse', () => {
    const front = new StageMusicDrawing(), rear = new StageMusicDrawing();
    front.bind({ screen: 'front', receipt, report: vi.fn() });
    rear.bind({ screen: 'rear', receipt, report: vi.fn() });
    const sample = pulse(16);
    publishStageMusic('front', { ...sample, spectrumStrength: 'soft' }, 100);
    publishStageMusic('rear', { ...sample, spectrumStrength: 'strong' }, 100);
    expect(rear.read(false, 101)!.mid).toBeGreaterThan(front.read(false, 101)!.mid * 2);
    publishStageMusic('front', { ...sample, spectrumStrength: 'strong' }, 500);
    expect(front.read(false, 540)?.impulse).toBe(0);
});
it('rejects transport-stale samples, but valid silence is not a failed source', () => {
    const drawing = new StageMusicDrawing();
    drawing.bind({ screen: 'front', receipt, report: vi.fn() });
    const sample = pulse(15);
    publishStageMusic('front', { ...sample, music: { ...sample.music!, ageMs: 450 } }, 100);
    expect(drawing.read(false, 101)).toBeUndefined();
    publishStageMusic('front', { ...sample, music: { sequence: 16, ageMs: 213, positionMs: 12000,
        rms: 0, low: 0, mid: 0, high: 0, transient: 0, shortEnergy: 0, longEnergy: 0 } }, 200);
    expect(drawing.read(false, 201)?.low).toBe(0);
    expect(drawing.read(false, 201)?.impulse).toBe(0);
});

it('rejects signal from the other side of a seek using the uncalibrated playback clock', () => {
    let position = 14_000;
    const drawing = new StageMusicDrawing();
    drawing.bind({ screen: 'front', receipt, mediaPositionMs: () => position, report: vi.fn() });
    const sample = pulse(31);
    publishStageMusic('front', { ...sample, music: { ...sample.music!, positionMs: 14_035 } }, 100);
    expect(drawing.read(false, 110)?.impulse).toBe(.8);
    position = 78_000;
    expect(drawing.read(false, 125)).toBeUndefined();
    position = 14_000;
    expect(drawing.read(false, 130)).toBeUndefined(); // clock settles; do not replay the old beat
    position = 78_000;
    publishStageMusic('front', { ...sample, music: { ...sample.music!, sequence: 32, positionMs: 78_035 } }, 140);
    expect(drawing.read(false, 145)?.impulse).toBe(.8);
});


it('resets an active envelope instantly on removal or a newer track identity', () => {
    const drawing = new StageMusicDrawing();
    drawing.bind({ screen: 'front', receipt, report: vi.fn() });
    publishStageMusic('front', pulse(40), 100);
    expect(drawing.read(false, 110)?.low).toBeGreaterThan(0);
    publishStageMusic('front');
    expect(drawing.read(false, 120)).toBeUndefined();
    publishStageMusic('front', pulse(41), 130);
    expect(drawing.read(false, 135)?.impulse).toBe(.8);
    publishStageMusic('front', { ...pulse(42), epoch: 'next-track' }, 140);
    expect(drawing.read(false, 145)).toBeUndefined();
});
