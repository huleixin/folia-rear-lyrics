import { describe, expect, it } from 'vitest';
import { ANDROID_SETTINGS_CATALOG } from '@/components/modal/settings/navigation/androidSettingsCatalog';
import { lyricAnimationEditorDestination } from '@/components/modal/settings/navigation/settingsCatalogRoute';
import { performanceSurface, registeredPerformanceSurfaces } from '@/services/performanceSurfaces';
import { resolveSettingsOverlayBacking } from '@/utils/nativeShellState';

describe('Android performance routing', () => {
    it('registers all canonical settings category routes', () => {
        for (const {id} of ANDROID_SETTINGS_CATALOG) {
            const [surface, renderer] = performanceSurface({ route:'settings', target:'settings:catalog:' + id });
            expect(surface).toBe('settings-catalog-' + id);
            expect(renderer).toBe('compose-bridge');
            expect(registeredPerformanceSurfaces.has(surface)).toBe(true);
        }
    });

    it('attributes the lyrics settings and the live animation preview separately', () => {
        const root = performanceSurface({ route: 'settings', target: 'settings:document:lyrics-stage' });
        const target = resolveSettingsOverlayBacking({
            isOpen: true, initialTab: 'options', ...lyricAnimationEditorDestination,
        }).pageTarget;
        const animation = performanceSurface({ route: 'settings', target });
        expect(root).toEqual(['settings-catalog-lyrics-stage', 'compose-bridge']);
        expect(animation).toEqual(['settings-lyric-animation', 'mixed']);
        expect(registeredPerformanceSurfaces.has(animation[0])).toBe(true);
    });

    it('never exports merchant, user or collection IDs and honors WebView overlays', () => {
        const secret = 'should-not-export';
        const payload = encodeURIComponent(JSON.stringify([[secret], secret]));
        expect(performanceSurface({ route:'settings', target:'settings:document:options:audio:destination:' + payload + ':' }))
            .toEqual(['settings-section-audio', 'compose-bridge']);
        expect(performanceSurface({ route:'collection', collection:'album', target:secret }))
            .toEqual(['collection-album', 'compose-bridge']);
        expect(performanceSurface({route:'settings', accounts:true})).toEqual(['platform-accounts', 'compose-bridge']);
        expect(performanceSurface({route:'settings', accounts:true, qr:true})).toEqual(['platform-accounts-qr', 'compose-bridge']);
        expect(performanceSurface({route:'stage', stage:true})).toEqual(['player-stage', 'mixed']);
    });
});

it('attributes standalone preview shortcuts independently of their appearance backing section', () => {
    const route = {route:'settings',target:'settings:document:options:appearance:destination:%5B%5B%5D%2C%22%22%5D:'};
    expect(performanceSurface(route)).toEqual(['settings-section-appearance','compose-bridge']);
    expect(performanceSurface({...route,editor:'visualizer'})).toEqual(['settings-lyric-animation','mixed']);
    expect(performanceSurface({...route,editor:'themePark'})).toEqual(['settings-web-preview','mixed']);
});
