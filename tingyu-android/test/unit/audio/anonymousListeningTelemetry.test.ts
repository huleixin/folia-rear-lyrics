import { describe, expect, it } from 'vitest';
import { CompatListeningAccumulator } from '../../../src/utils/anonymousListeningTelemetry';

describe('CompatListeningAccumulator', () => {
    it('does not record anything when actual engine is media3 or pending (zero double counting)', () => {
        const acc = new CompatListeningAccumulator();
        acc.startTrack('online:netease:1', 200);

        let now = 1_000_000;
        for (let t = 0; t <= 45; t++) {
            const delta = acc.handleProgress(t, now + t * 1000, 'media3', true);
            expect(delta).toBeNull();
        }
        expect(acc.settle()).toBeNull();
    });

    it('excludes pauses, buffering, seeks, and sub-30s skips, and counts validPlay once per session', () => {
        const acc = new CompatListeningAccumulator();
        acc.startTrack('online:qq:42', 240);

        let now = 2_000_000;
        let totalSec = 0;
        let totalPlays = 0;
        const applyDelta = (d: { deltaSeconds: number; deltaValidPlays: number } | null) => {
            if (!d) return;
            totalSec += d.deltaSeconds;
            totalPlays += d.deltaValidPlays;
        };

        // 15 seconds real play (below 30s)
        for (let t = 0; t <= 15; t++) {
            applyDelta(acc.handleProgress(t, now, 'web', true));
            now += 1000;
        }
        expect(totalSec).toBe(0);
        expect(totalPlays).toBe(0);

        // User pauses for 30s -> no increment
        applyDelta(acc.onPauseOrNonCompat());
        now += 30_000;
        expect(acc.handleProgress(15, now, 'web', false)).toBeNull();

        // User seeks forward to 180s -> seek jump MUST NOT credit 165s!
        applyDelta(acc.handleProgress(180, now, 'web', true));
        expect(totalPlays).toBe(0);

        // Plays 16s continuously from 180s -> 196s => total real play = 15 + 16 = 31s >= 30s!
        for (let t = 181; t <= 196; t++) {
            now += 1000;
            applyDelta(acc.handleProgress(t, now, 'web', true));
        }
        expect(totalPlays).toBe(1);

        // Continuing same song 196s -> 225s does NOT count a 2nd valid play
        for (let t = 197; t <= 225; t++) {
            now += 1000;
            applyDelta(acc.handleProgress(t, now, 'web', true));
        }
        applyDelta(acc.settle());
        expect(totalPlays).toBe(1);
        expect(totalSec).toBe(60);

        // Switching to a second song and skipping after 18s credits 0 seconds and 0 plays
        acc.startTrack('online:qq:99', 200);
        for (let t = 0; t <= 18; t++) {
            now += 1000;
            applyDelta(acc.handleProgress(t, now, 'web', true));
        }
        applyDelta(acc.settle());
        expect(totalPlays).toBe(1);
        expect(totalSec).toBe(60);
    });

    it('bounds dual-deck automix ticks to wall clock and allows loop-one restart to earn a new valid play', () => {
        const acc = new CompatListeningAccumulator();
        acc.startTrack('local:77', 180);

        let now = 5_000_000;
        let totalSec = 0;
        let totalPlays = 0;
        const collect = (d: { deltaSeconds: number; deltaValidPlays: number } | null) => {
            if (!d) return;
            totalSec += d.deltaSeconds;
            totalPlays += d.deltaValidPlays;
        };

        // First loop: 40s elapsed real time (duplicate deck tick 5ms later at t+0.005s cannot double-count)
        for (let t = 0; t <= 40; t++) {
            now += 1000;
            collect(acc.handleProgress(t, now, 'web', true));
            collect(acc.handleProgress(t + 0.005, now + 5, 'web', true));
        }
        expect(totalPlays).toBe(1);

        // Loop wraps to start (0.5s <= 2s): settles round 1 and starts round 2
        now += 1000;
        collect(acc.handleProgress(0.5, now, 'web', true));
        for (let t = 1; t <= 32; t++) {
            now += 1000;
            collect(acc.handleProgress(t + 0.5, now, 'web', true));
        }
        collect(acc.settle());
        expect(totalPlays).toBe(2);
        expect(totalSec).toBeGreaterThanOrEqual(70);
        expect(totalSec).toBeLessThanOrEqual(82);
    });

    it('stops immediately and clears state when user turns off anonymous telemetry', () => {
        const acc = new CompatListeningAccumulator();
        acc.startTrack('local:1', 200);
        let now = 9_000_000;
        for (let t = 0; t <= 20; t++) {
            now += 1000;
            acc.handleProgress(t, now, 'web', true);
        }
        acc.setEnabled(false);
        expect(acc.handleProgress(25, now + 5000, 'web', true)).toBeNull();
        expect(acc.settle()).toBeNull();
    });
});
