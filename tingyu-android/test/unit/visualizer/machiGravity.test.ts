import { describe, expect, it, vi } from 'vitest';
import { MachiGravityFilter, subscribeMachiGravity } from '../../../src/components/visualizer/machi/engine/gravity';

const run = (filter: MachiGravityFilter, beta: number, gamma: number, angle = 0, start = 0) => {
    let result = { azimuth: 0, elevation: 0 };
    for (let i = 0; i < 30; i += 1) result = filter.update({ beta, gamma, angle, time: start + i * 40 });
    return result;
};

describe('Machi local gravity', () => {
    it('calibrates to actual grip, filters a dead zone and smoothly bounds both axes', () => {
        const f = new MachiGravityFilter();
        expect(run(f, 10, 2)).toEqual({ azimuth: 0, elevation: 0 });
        expect(run(f, 10.5, 2.5, 0, 1200)).toEqual({ azimuth: 0, elevation: 0 });
        const shifted = run(f, 30, -30, 0, 2400);
        expect(shifted.azimuth).toBeGreaterThan(5);
        expect(shifted.azimuth).toBeLessThanOrEqual(7);
        expect(shifted.elevation).toBeGreaterThan(2);
        expect(shifted.elevation).toBeLessThanOrEqual(4);
        expect(run(f, 10, 2, 0, 3600)).toEqual({ azimuth: 0, elevation: 0 });
    });
    it('uses independent front/rear calibration and mirrored rear horizontal tilt', () => {
        const front = new MachiGravityFilter(), rear = new MachiGravityFilter(true);
        run(front, 0, 0); run(rear, 15, 0);
        const a = run(front, 8, -20, 0, 1200), b = run(rear, 23, -20, 0, 1200);
        expect(a.azimuth).toBeGreaterThan(0);
        expect(b.azimuth).toBeLessThan(0);
        expect(b.azimuth).toBeGreaterThanOrEqual(-3.5);
        expect(Math.abs(b.elevation)).toBeLessThanOrEqual(2);
    });
    it('recalibrates after screen rotation, a flip, an explicit reset and stale delivery', () => {
        const f = new MachiGravityFilter();
        run(f, 0, 0); run(f, 9, 10, 0, 1200);
        expect(f.update({ beta: 9, gamma: 10, angle: 90, time: 2400 })).toEqual({ azimuth: 0, elevation: 0 });
        expect(f.update({ beta: 170, gamma: 10, angle: 90, time: 2440 })).toEqual({ azimuth: 0, elevation: 0 });
        expect(f.update({ beta: 160, gamma: 0, angle: 90, time: 8000 })).toEqual({ azimuth: 0, elevation: 0 });
        expect(f.reset()).toEqual({ azimuth: 0, elevation: 0 });
        expect(f.update({ beta: 10, gamma: 22, angle: 180, time: 8040 })).toEqual({ azimuth: 0, elevation: 0 });
    });
    it('scales even small movements immediately and restores strength without resetting calibration', () => {
        const f = new MachiGravityFilter();
        run(f, 0, 0);
        const full = run(f, 5, -5, 0, 1200);
        expect(full.azimuth).toBeGreaterThan(0);
        const half = f.setStrength(0.5);
        expect(half.azimuth).toBeCloseTo(full.azimuth * 0.5, 8);
        expect(half.elevation).toBeCloseTo(full.elevation * 0.5, 8);
        expect(f.setStrength(0)).toEqual({ azimuth: 0, elevation: 0 });
        const restored = f.setStrength(1);
        expect(restored).toEqual(full);
        expect(f.update({ beta: 5, gamma: -5, angle: 0, time: 2400 })).toEqual(full);
    });
    it('stays finite for upright and side-on grips, rejects invalid and out-of-order samples', () => {
        const f = new MachiGravityFilter();
        run(f, 0, 89);
        const tilted = run(f, 1, 80, 0, 1200);
        expect(Number.isFinite(tilted.azimuth) && Number.isFinite(tilted.elevation)).toBe(true);
        expect(f.update({ beta: NaN, gamma: 80, angle: 0, time: 2410 })).toEqual(tilted);
        expect(f.update({ beta: 1, gamma: 80, angle: 0, time: 1 })).toEqual(tilted);
        f.setStrength(0);
        expect(run(f, 1, 80, 0, 2400)).toEqual({ azimuth: 0, elevation: 0 });
    });
});

describe('Machi orientation listener lifecycle', () => {
    it('shares a document listener, recalibrates on rotation, recovers from loss, and disposes it', () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        const orientation = Object.assign(new EventTarget(), { angle: 0 });
        const w = Object.assign(new EventTarget(), { screen: { orientation }, setTimeout, clearTimeout });
        const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
        vi.stubGlobal('window', w); vi.stubGlobal('document', doc);
        const add = vi.spyOn(w, 'addEventListener'), remove = vi.spyOn(w, 'removeEventListener');
        const a = vi.fn(), b = vi.fn(), available = vi.fn();
        const send = (beta: number | null, gamma: number | null) => {
            vi.advanceTimersByTime(41);
            w.dispatchEvent(Object.assign(new Event('deviceorientation'), { beta, gamma }));
        };
        try {
            const front = subscribeMachiGravity({ onOffset: a, onAvailable: available });
            expect(available).not.toHaveBeenCalled();
            vi.advanceTimersByTime(5001);
            expect(available.mock.calls).toEqual([[false]]);
            const rear = subscribeMachiGravity({ rear: true, onOffset: b });
            expect(add.mock.calls.filter(([name]) => name === 'deviceorientation')).toHaveLength(1);
            send(0, 0);
            for (let i=0; i<8; ++i) send(10, -10);
            expect(a.mock.calls.at(-1)?.[0].azimuth).toBeGreaterThan(0);
            expect(b.mock.calls.at(-1)?.[0].azimuth).toBeLessThan(0);
            const fullOffset = a.mock.calls.at(-1)?.[0];
            front.setStrength(0.5);
            expect(a.mock.calls.at(-1)?.[0].azimuth).toBeCloseTo(fullOffset.azimuth * 0.5, 8);
            front.setStrength(1);
            expect(a.mock.calls.at(-1)?.[0]).toEqual(fullOffset);
            const beforeStrength = a.mock.calls.length;
            front.setStrength(1);
            expect(a.mock.calls.length).toBe(beforeStrength);
            for (let i=0; i<400; ++i) send(10+5*Math.sin(i/20), -10+6*Math.cos(i/23));
            expect(available.mock.calls).toEqual([[false], [true]]);
            expect(vi.getTimerCount()).toBe(1);
            orientation.angle = 90;
            orientation.dispatchEvent(new Event('change'));
            expect(a.mock.calls.at(-1)?.[0]).toEqual({ azimuth: 0, elevation: 0 });
            send(10, -10);
            for (let i=0; i<8; ++i) send(20, -30);
            expect(a.mock.calls.at(-1)?.[0]).not.toEqual({ azimuth: 0, elevation: 0 });
            vi.advanceTimersByTime(1500);
            expect(a.mock.calls.at(-1)?.[0]).not.toEqual({ azimuth: 0, elevation: 0 });
            vi.advanceTimersByTime(4000);
            expect(available.mock.calls).toEqual([[false], [true], [false]]);
            expect(a.mock.calls.at(-1)?.[0]).toEqual({ azimuth: 0, elevation: 0 });
            front.dispose();
            expect(remove.mock.calls.filter(([name]) => name === 'deviceorientation')).toHaveLength(0);
            a.mockClear();
            send(0, 0); send(10, 10);
            expect(a).not.toHaveBeenCalled();
            doc.visibilityState = 'hidden';
            doc.dispatchEvent(new Event('visibilitychange'));
            const before = b.mock.calls.length;
            send(25, 25);
            expect(b.mock.calls.length).toBe(before);
            rear.dispose();
            expect(remove.mock.calls.filter(([name]) => name === 'deviceorientation')).toHaveLength(1);
            expect(vi.getTimerCount()).toBe(0);
        } finally {
            vi.unstubAllGlobals();
            vi.useRealTimers();
        }
    });
});
