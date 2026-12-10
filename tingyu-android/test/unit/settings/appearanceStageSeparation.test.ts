import { describe, expect, it } from 'vitest';
import {
    ANDROID_SETTINGS_CATALOG,
    availableCatalogEntries,
    getCategoryInlineScopes,
} from '@/components/modal/settings/navigation/androidSettingsCatalog';

describe('Android appearance-interaction vs lyrics-stage separation', () => {
    const capabilities = {
        rear: true,
        rearAwake: true,
        lyricsOutput: true,
        colorOs: true,
        localWatch: true,
        suiteChoice: true,
        bravais: false,
    };

    const byId = (id: string) => ANDROID_SETTINGS_CATALOG.find(item => item.id === id)!;

    it('keeps global app theme, dock style, tap destination, and UI motion in appearance-interaction', () => {
        const appearance = byId('appearance-interaction');
        const scopes = getCategoryInlineScopes(appearance, capabilities);

        expect(scopes).toEqual([
            'interfaceAppearance',
            'dockStyle',
            'playbackEntryView',
            'graphicsMotion',
        ]);

        const entryIds = availableCatalogEntries(appearance, capabilities).map(entry => entry.id);
        expect(entryIds).toEqual(['interface-theme', 'dock-style', 'interface-layout', 'motion']);
    });

    it('groups all stage theme, AI, performance, display extension, and ColorOS settings cleanly in lyrics-stage', () => {
        const stage = byId('lyrics-stage');
        const scopes = getCategoryInlineScopes(stage, capabilities);

        expect(scopes).toEqual(expect.arrayContaining([
            'lyricsStageQuick',
            'stageBehaviorQuick',
            'lyrics',
            'mobilePlayerDisplay',
            'lyricsRenderer',
            'videoLayerSettings',
            'themePresets',
            'themeEditorQuick',
            'mobileAiProvider',
            'graphicsPerformance',
            'importExportTitle',
            'minimalLyricsKeepOnQuick',
            'rearLyricsQuick',
            'externalLyricsQuick',
            'colorOsLyrics',
        ]));

        // randomStyleRange lives inside lyricsStageQuick and must not also duplicate at top level.
        expect(scopes).not.toContain('randomStyleRange');

        const appearanceScopes = new Set(getCategoryInlineScopes(byId('appearance-interaction'), capabilities));
        for (const scope of scopes) {
            expect(appearanceScopes.has(scope)).toBe(false);
        }

        const entryIds = availableCatalogEntries(stage, capabilities).map(entry => entry.id);
        expect(entryIds).toEqual(expect.arrayContaining([
            'stage-quality',
            'theme-management',
            'theme-editor',
            'video-layer',
            'coloros',
        ]));
    });
});
