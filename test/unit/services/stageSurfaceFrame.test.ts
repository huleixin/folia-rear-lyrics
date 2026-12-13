import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rewriteVisualizerFrames, frameScopeKind } from '../../../dev/build/visualizerFrameScopePlugin.mjs';

// test/unit/services/stageSurfaceFrame.test.ts
describe('stage startup UI scheduling',()=>{
    it('does not let the production graphics rewrite put readiness behind a paused renderer',()=>{
        const lifecycle='src/components/visualizer/StageRenderLifecycle.tsx';
        expect(frameScopeKind(resolve(lifecycle))).toBe('visualizer');
        expect(rewriteVisualizerFrames('requestAnimationFrame(() => {})',resolve(lifecycle))).not.toBeNull();
        expect(rewriteVisualizerFrames(readFileSync(lifecycle,'utf8'),resolve(lifecycle))).toBeNull();
        expect(frameScopeKind('/workspace/src/utils/stageSurfaceFrame.ts')).toBeNull();
        expect(readFileSync('src/utils/stageSurfaceFrame.ts','utf8')).toContain('requestAnimationFrame(ready)');
    });
});
