import { describe, expect, it } from 'vitest';
import { lyricAnimationEditorDestination, settingsCatalogKey, settingsDocumentDestinationKey, settingsDocumentScopes, settingsLandingDestination } from '@/components/modal/settings/navigation/settingsCatalogRoute';
import { getCategoryInlineScopes, resolveCatalogCategory } from '@/components/modal/settings/navigation/androidSettingsCatalog';
import { settingsRouteStack } from '@/services/settingsRouteStack';
import { resolveSettingsOverlayBacking } from '@/utils/nativeShellState';
import type { SettingsModalState } from '@/stores/useSettingsModalStore';

// test/unit/settings/settingsCatalogRoute.test.ts
const playback = { isOpen: true, initialTab: 'options', initialSubview: 'playback' } as const;
const target = (state: SettingsModalState) => resolveSettingsOverlayBacking(state).pageTarget;

describe('exact settings document destinations', () => {
    it('opens the existing stage workbench on the animation tab and returns to the native lyric category', () => {
        const category = { ...playback, initialSubview: 'appearance', catalogCategory: 'lyrics-stage' } as const;
        const editor = { ...playback, ...lyricAnimationEditorDestination, returnToIndex: true, subviewBackStack: [category] };
        expect(target(category)).toBe('settings:document:lyrics-stage');
        expect(target({ ...category, catalogFocusScope: 'lyricsRenderer' })).toBe(target(category));
        expect(editor.initialSubview).toBe('visualizer');
        expect(editor.initialVisualizerSection).toBe('visualizer');
        expect(target(editor)).toMatch(/^settings:document:options:/);
        expect(target(editor.subviewBackStack[0])).toBe(target(category));
        expect(target({ ...playback, initialSubview: 'visualizer', initialVisualizerSection: 'visualizer' })).toMatch(/^settings:document:options:/);
    });
    it('publishes the same catalog destination as the shell when accounts covers search or index', () => {
        const index = { initialTab: 'options', initialSubview: null } as const;
        for (const parent of [index, { ...index, catalogPage: 'search' }]) {
            const overlay = { ...playback, initialSubview: 'accounts', subviewBackStack: [index, parent] } as const;
            const state = { ...overlay, subviewBackStack: [...overlay.subviewBackStack] };
            expect(settingsLandingDestination(state)).toBe(parent);
            expect(settingsRouteStack(state, target(state)).slice(-2)).toEqual([
                settingsCatalogKey(settingsLandingDestination(state).catalogPage), 'settings:document:accounts',
            ]);
        }
    });
    it('separates the real playback-queue and audio categories sharing the playback section', () => {
        const destinations = ['playback-queue', 'audio'].map(category => ({
            ...playback,
            catalogCategory: category,
            catalogScopes: getCategoryInlineScopes(resolveCatalogCategory(category)!, {}),
        }));
        expect(destinations[0].catalogScopes.length).toBeGreaterThan(0);
        expect(destinations[1].catalogScopes.length).toBeGreaterThan(0);
        const [queue, audio] = destinations.map(target);
        expect(queue).not.toBe(audio);
        expect(`${queue}editor:false:false:false:false:false:false:false:false`.startsWith(audio)).toBe(false);
        for (const state of destinations) {
            const prefix = settingsDocumentDestinationKey('options', 'playback', state.catalogScopes);
            expect(target(state)).toBe(`settings:document:${prefix}`);
        }
    });

    it('uses one real parent-child route for streaming quality, with no route pushed by its choice sheets', () => {
        const index = { isOpen: true, initialTab: 'options', initialSubview: null } as const;
        const audio = { ...playback, catalogCategory: 'audio', catalogScopes: getCategoryInlineScopes(resolveCatalogCategory('audio')!, {}), returnToIndex: true, subviewBackStack: [index] };
        const chooser = { ...playback, catalogScopes: ['streamingQualityProfiles'], returnToIndex: true, subviewBackStack: [index, audio] };
        const parentStack = settingsRouteStack(audio, target(audio));
        expect(parentStack).toEqual([target(index), target(audio)]);
        expect(target(chooser)).not.toBe(target(audio));
        expect(settingsRouteStack(chooser, target(chooser))).toEqual([...parentStack, target(chooser)]);
        expect(resolveSettingsOverlayBacking(chooser, true).pageTarget).toBe(target(chooser));
        // Popping the chooser returns to exactly the former parent (including its catalog scope).
        expect(settingsRouteStack(audio, target(audio))).toEqual(parentStack);
    });

    it('encodes scopes and focus without delimiter collisions and keeps editor flags after the destination', () => {
        const prefix = settingsDocumentDestinationKey('options', 'playback', ['a.b', 'c:editor:true'], 'focus:一');
        const payload = prefix.split(':destination:')[1].slice(0, -1);
        expect(JSON.parse(decodeURIComponent(payload))).toEqual([['a.b', 'c:editor:true'], 'focus:一']);
        expect(prefix).not.toBe(settingsDocumentDestinationKey('options', 'playback', ['a', 'b.c:editor:true'], 'focus:一'));
        expect(prefix).not.toBe(settingsDocumentDestinationKey('options', 'playback', ['a.b', 'c:editor:true'], 'other'));
        expect(`${prefix}editor:true:false:false:false:false:false:false:true`.split(':editor:')[1].split(':'))
            .toEqual(['true', 'false', 'false', 'false', 'false', 'false', 'false', 'true']);
        expect(settingsDocumentDestinationKey('options', 'playback')).toBe(settingsDocumentDestinationKey('options', 'playback', []));
    });

    it('uses the same anchor-derived scopes in shell and document, without treating repeat-scroll seq as navigation', () => {
        const initialAnchor = { id: 'queueSettings', seq: 1 } as const;
        const scopes = settingsDocumentScopes(undefined, initialAnchor, true);
        expect(scopes).toEqual(['queueSettings']);
        const anchored = { ...playback, initialAnchor };
        expect(target(anchored)).toBe(`settings:document:${settingsDocumentDestinationKey('options', 'playback', scopes)}`);
        expect(target({ ...anchored, initialAnchor: { ...initialAnchor, seq: 2 } })).toBe(target(anchored));
        expect(settingsDocumentScopes(undefined, initialAnchor, false)).toBeUndefined();
        expect(settingsDocumentScopes(['audioOutputSettings'], initialAnchor, true)).toEqual(['audioOutputSettings']);
    });

    it('retains a scoped parent under phone accounts and preserves dedicated route cases', () => {
        const parent = { ...playback, catalogScopes: ['queueSettings'], catalogFocusScope: 'autoSkipUnplayable' };
        const state = { ...playback, initialSubview: 'accounts' as const, subviewBackStack: [parent] };
        expect(settingsRouteStack(state, target(state))).toEqual([target(parent), 'settings:document:accounts']);
        for (const initialSubview of ['discovery', 'search', 'localMusicScan'] as const) {
            expect(target({ ...playback, initialSubview })).toBe(`settings:document:${initialSubview}`);
        }
        expect(target({ ...playback, catalogPage: 'search' })).toBe('settings:catalog:search');
        expect(target({ ...playback, initialSubview: null })).toBe('settings:index');
        expect(resolveSettingsOverlayBacking({ ...playback, initialSubview: 'accounts' }).settingsOwnsRoute).toBe(true);
        expect(target({ ...playback, initialSubview: 'accounts', subviewBackStack: [{ ...parent, catalogCategory: 'playback-queue' }] }))
            .toBe('settings:document:accounts');
        expect(resolveSettingsOverlayBacking({ ...playback, initialSubview: 'accounts', subviewBackStack: [parent] }, true).pageTarget)
            .toBe('settings:document:accounts');
    });
});
