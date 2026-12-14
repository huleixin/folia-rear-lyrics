import { describe, expect, it } from 'vitest';
import { shareStageValues } from '../../../src/components/visualizer/editorStageConfig';

describe('editor scene updates', () => {
    it('reuses all unchanged props without mutating previous state', () => {
        const old = {theme:{font:'sans'}, layers:[{color:'#abc'}], scale:1};
        expect(shareStageValues(old,structuredClone(old))).toBe(old);
        const next = shareStageValues(old,{theme:{font:'serif'},layers:[{color:'#abc'}],scale:1.3});
        expect(next.layers).toBe(old.layers);
        expect(next.theme.font).toBe('serif');
        expect(old.theme.font).toBe('sans');
        expect(old.scale).toBe(1);
    });
    it('applies deleted fields and replacement arrays', () => {
        const old = {theme:{font:'serif'}, images:['art']};
        const next = shareStageValues<object>(old,{theme:{},images:[]});
        expect(next).toEqual({theme:{},images:[]});
    });
});
