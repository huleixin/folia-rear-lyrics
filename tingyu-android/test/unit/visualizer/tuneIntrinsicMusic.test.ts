import { describe, expect, it } from 'vitest';
import { Grid } from '../../../src/components/visualizer/tune/grid';
import { drawScene } from '../../../src/components/visualizer/tune/scenes';

describe('Tune intrinsic music lighting', () => {
    for (const scene of [0, 1, 2, 3]) {
        it(`lights existing scenery pixels without adding any in scene ${scene}`, () => {
            const baseline = new Grid(160, 106);
            const silent = new Grid(160, 106);
            const beat = new Grid(160, 106);
            const original = drawScene(baseline, scene, 8, 8);
            const reset = drawScene(silent, scene, 8, 8, undefined, null, 0);
            const pulsing = drawScene(beat, scene, 8, 8, undefined, null, .35);
            expect(reset).toEqual(original);
            expect(pulsing).toEqual(original);
            expect(silent.data).toEqual(baseline.data);

            let changedExistingCells = 0;
            for (let i = 0; i < baseline.data.length; i += 4) {
                // Atlas code and accent stay the same. Only ink light can respond.
                if (beat.data[i] !== baseline.data[i] || beat.data[i + 2] !== baseline.data[i + 2]) {
                    throw new Error(`Scenery structure changed at byte ${i}`);
                }
                if (beat.data[i + 1] !== baseline.data[i + 1]) changedExistingCells++;
            }
            expect(changedExistingCells).toBeGreaterThan(0);
            drawScene(beat, scene, 8, 8, undefined, null, 0);
            expect(beat.data).toEqual(baseline.data);
        });
    }
});
