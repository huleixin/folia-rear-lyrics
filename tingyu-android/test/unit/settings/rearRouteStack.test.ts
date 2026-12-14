import { expect, it } from 'vitest';
import { rearPageKey } from '@/components/modal/settings/rearControlModel';
import { performanceSurface, registeredPerformanceSurfaces } from '@/services/performanceSurfaces';
import { settingsRouteStack } from '@/services/settingsRouteStack';
import { resolveSettingsOverlayBacking } from '@/utils/nativeShellState';

it('matches all eight real rear back actions and separates performance IDs', () => {
    const ids = new Set();
    for (const rearPage of ['control','guide','diagnostics','advanced','appearance','appearance-editor','appearance-theme','appearance-backup'] as const) {
        const state = { isOpen:true, initialTab:'options', returnToIndex:true, rearPage } as const;
        const target = resolveSettingsOverlayBacking(state).pageTarget;
        const parent = ['settings:index'];
        if (rearPage !== 'control') parent.push(rearPageKey('control'));
        if (rearPage.startsWith('appearance-')) parent.push(rearPageKey('appearance'));
        expect(settingsRouteStack(state, target)).toEqual([...parent, rearPageKey(rearPage)]);
        const [id] = performanceSurface({ route:'settings', target });
        expect(registeredPerformanceSurfaces.has(id)).toBe(true);
        expect(id).not.toBe('settings-other');
        ids.add(id);
        const search = { initialTab:'options', initialSubview:null, catalogPage:'search' } as const;
        expect(settingsRouteStack({ ...state, catalogScopes:['rearLyrics'], subviewBackStack:[search] }, target))
            .toEqual(['settings:catalog:search',target]);
    }
    expect(ids.size).toBe(8);
});
