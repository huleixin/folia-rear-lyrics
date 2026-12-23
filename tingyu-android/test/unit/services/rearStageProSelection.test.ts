import { describe, expect, it } from 'vitest';
import { bindRearStagePro } from '@/services/rearStageProSelection';
import type { ObsBrowserSourceConfig } from '@/types/obsBrowserSource';
import type { RearStageProSelection } from '@/types/rearStagePro';

describe('rear Stage Pro receipt', () => {
    const base = { activePlaybackContext: 'main', visualizerMode: 'fume', playbackSongKey: 'qq:FROZEN' } as ObsBrowserSourceConfig;
    const native = { engine: 'media3', songKey: 'qq:A', epoch: '3', outputSessionId: 'lease-2' };
    const pro: RearStageProSelection = { trackId: 'qq:A', stage: 'sonnet', epoch: '3', outputSessionId: 'lease-2', mode: 'smart' };

    it('can take a new native identity when the main config is frozen', () => {
        expect(bindRearStagePro(base, native, pro)).toEqual({ ...base, visualizerMode: 'sonnet', rearStageProSelection: { ...pro, baseStage: 'fume' } });
        expect(base.visualizerMode).toBe('fume');
    });

    it('keeps free stage when authority is absent, stale, or external', () => {
        expect(bindRearStagePro(base, { ...native, epoch: '1' }, pro)).toBe(base);
        expect(bindRearStagePro(base, { ...native, outputSessionId: 'lease-1' }, pro)).toBe(base);
        expect(bindRearStagePro(base, null, pro)).toBe(base);
        const external = { ...base, activePlaybackContext: 'stage' as const };
        expect(bindRearStagePro(external, native, pro)).toBe(external);
    });
});
