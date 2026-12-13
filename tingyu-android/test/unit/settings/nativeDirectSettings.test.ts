// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from 'react';
import SettingsDialogHost from '@/components/app/dialogs/SettingsDialogHost';
import { getCategoryInlineScopes, resolveCatalogCategory } from '@/components/modal/settings/navigation/androidSettingsCatalog';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { supportsPlaybackFlow } from '@/components/modal/settings/PlaybackPreferences';
import { useAudioSettingsStore } from '@/stores/useAudioSettingsStore';
import { DirectSettings, supportsDirectSettings } from '@/components/modal/settings/DirectSettings';
import { useSettingsModalStore } from '@/stores/useSettingsModalStore';
import { useThemeSettingsStore } from '@/stores/useThemeSettingsStore';
import type { NativeSettingsFlow } from '@/types/nativeSettingsDocument';
import type { PageActions } from '@/types/nativePages';

const { publish, capture } = vi.hoisted(() => ({ publish: vi.fn(), capture: vi.fn() }));
vi.mock('@/hooks/useNativePage', () => ({ useNativePage: publish }));
vi.mock('@/services/nativePages', () => ({ NATIVE_FIRST: true }));
vi.mock('@/services/nativeSettingsSemantic', () => ({
    captureSemanticSettings: capture, settingsPortalSelector: '[data-portal]',
}));
vi.mock('react-i18next', async original => ({
    ...await original<typeof import('react-i18next')>(),
    useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: 'en' } }),
}));
vi.mock('@/services/nativeChrome', () => ({ chromeNative: {} }));
vi.mock('@/services/nativeShellCommit', () => ({ flushNativeShellRoute: vi.fn() }));

// Stop at the boundary of this integration. Force the fallback import to fail if touched,
// and reject every other renderer. Never fake a successful WebView or a stage ACK.
const guard = vi.hoisted(() => ({
    blocked: vi.fn(() => { throw new Error('Unexpected web/editor renderer'); }),
}));
vi.mock('@/components/app/dialogs/settingsModule', () => ({
    loadSettingsModule: guard.blocked, peekSettingsModule: () => undefined, scheduleSettingsWarmup: () => undefined,
}));
vi.mock('@/library/app/librarySuiteChoice', () => ({ useActiveLibrarySuiteId: () => 'mobile' }));
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => window.innerWidth >= 768 }));
vi.mock('@/components/modal/settings/MobileSettingsLanding', () => ({ default: guard.blocked }));
vi.mock('@/components/modal/settings/PlatformAccountsPage', () => ({ default: guard.blocked }));
vi.mock('@/components/modal/settings/DiscoverySettingsPage', () => ({ default: guard.blocked }));
vi.mock('@/components/modal/settings/SearchSettingsPage', () => ({ default: guard.blocked }));
vi.mock('@/components/modal/settings/LocalMusicScanSettingsPage', () => ({ default: guard.blocked }));
vi.mock('@/components/modal/settings/NativeSettingsLoading', () => ({ default: guard.blocked }));
vi.mock('@/components/modal/settings/LyricsStageSettingsPage', () => ({ default: guard.blocked }));
vi.mock('@/components/audio-tools/LxSourceDialog', () => ({ default: guard.blocked }));

const scopes = ['interfaceAppearance','dockStyle','playbackEntryView','graphicsMotion',
    'languageSettings','androidPhoneFit','mobilePlaybackHelp'];
const initial = useSettingsModalStore.getState();
const theme = useThemeSettingsStore.getState();
const audio = useAudioSettingsStore.getState();

afterEach(() => {
    useSettingsModalStore.setState(initial);
    useThemeSettingsStore.setState(theme);
    useAudioSettingsStore.setState(audio);
    vi.clearAllMocks();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
});

describe('Android direct settings publication', () => {
    it.each([
        ['playback-queue', 390], ['playback-queue', 1024],
        ['appearance-interaction', 390], ['system-support', 390],
        ['appearance-interaction', 1024], ['system-support', 1024],
    ] as const)('routes %s at %i dp without loading the mixed editor', (category, width) => {
        vi.stubEnv('VITE_NATIVE_UI_AUDIT','1');
        vi.stubGlobal('innerWidth', width);
        vi.stubGlobal('innerHeight', 800);
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const el = document.createElement('div');
        const root = createRoot(el);
        const definition = resolveCatalogCategory(category)!;
        const groups = getCategoryInlineScopes(definition, {});
        const home = vi.fn();
        const close = vi.fn();
        const route = { isOpen: true, initialTab: 'options', initialSubview: definition.primarySubview,
            catalogCategory: category, catalogScopes: groups, returnToIndex: true } as const;
        useSettingsModalStore.setState({ settingsModalState: route, returnSettingsToIndex: home });
        const props = { initialTab: route.initialTab, initialSubview: route.initialSubview,
            onClose: close } as unknown as ComponentProps<typeof SettingsDialogHost>;
        try {
            act(() => root.render(createElement(SettingsDialogHost, props)));
            const [anchor, kind, enabled, model, actions] = publish.mock.lastCall!;
            expect([anchor, kind, enabled]).toEqual([null, 'settings', true]);
            expect(model.document.flow.nodes.map((node: {id:string}) => node.id))
                .toEqual(expect.arrayContaining(groups.map(scope => 'anchor:' + scope)));
            expect(el.childNodes).toHaveLength(0);
            expect(guard.blocked).not.toHaveBeenCalled();
            expect(capture).not.toHaveBeenCalled();
            act(() => actions.back({}));
            // A single-pane category pops to the index, an unstacked split pane closes.
            expect(home).toHaveBeenCalledTimes(width === 390 ? 1 : 0);
            expect(close).toHaveBeenCalledTimes(width === 390 ? 0 : 1);
        } finally {
            act(() => root.unmount());
        }
    });

    it('keeps all queue actions on the native flow and validates provider and engine boundaries', () => {
        expect(supportsPlaybackFlow(['queueSettings','lyrics'])).toBe(false);
        expect(supportsPlaybackFlow(['sourceRelay'])).toBe(true);
        expect(supportsPlaybackFlow(['sourceRelay','playbackStartup'])).toBe(false);
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const el = document.createElement('div');
        const root = createRoot(el);
        const change = vi.fn();
        useAudioSettingsStore.setState({queueAddBehavior:'append',handleSetQueueAddBehavior:change});
        useSettingsModalStore.setState({settingsModalState:{isOpen:true, initialTab:'options',
            initialSubview:'playback', catalogScopes:['queueSettings'],catalogFocusScope:'queueAddition'}});
        const props = {initialTab:'options',initialSubview:'playback',onClose:vi.fn()} as unknown as ComponentProps<typeof SettingsDialogHost>;
        try {
            act(()=>root.render(createElement(SettingsDialogHost,props)));
            const [anchor,,,model,actions]=publish.mock.lastCall!;
            expect(anchor).toBeNull();
            expect(model.document.flow.subtitle).toBe('anchor:queueSettings');
            expect(actions['act:applyEngine']).toBeUndefined();
            for (const text of ['append','unknown','next']) actions['set:queueAddition']({text});
            expect(change.mock.calls).toEqual([['next']]);
            expect(el.childNodes).toHaveLength(0);
            expect(capture).not.toHaveBeenCalled();
        } finally { act(()=>root.unmount()); }
    });

    it('rejects legacy settings in strict diagnostic builds before loading their module',()=>{
        vi.stubEnv('VITE_NATIVE_UI_AUDIT','1');
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const el = document.createElement('div');
        const root = createRoot(el);
        useSettingsModalStore.setState({settingsModalState:{isOpen:true,initialTab:'options',initialSubview:'graphics',
            catalogScopes:['graphicsPerformance']}});
        const props={initialTab:'options',initialSubview:'graphics',onClose:vi.fn()} as unknown as ComponentProps<typeof SettingsDialogHost>;
        try {
            expect(()=>act(()=>root.render(createElement(SettingsDialogHost,props)))).toThrow(/native-ui-audit.*graphics/);
            expect(guard.blocked).not.toHaveBeenCalled();
            expect(capture).not.toHaveBeenCalled();
        } finally {act(()=>root.unmount());}
    });

    it('never discards unknown siblings or accepts an empty route', () => {
        expect(supportsDirectSettings(scopes)).toBe(true);
        expect(supportsDirectSettings([])).toBe(false);
        expect(supportsDirectSettings([...scopes, 'lyricsRenderer'])).toBe(false);
    });

    it('publishes without a DOM anchor or semantic capture and dispatches a valid change exactly once', () => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const el = document.createElement('div');
        const root = createRoot(el);
        const onChange = vi.fn();
        const measure = vi.spyOn(Element.prototype, 'getBoundingClientRect');
        useThemeSettingsStore.setState({ interfaceAppearance: 'system', setInterfaceAppearance: onChange });
        useSettingsModalStore.setState({ settingsModalState: { isOpen: true, initialTab: 'options',
            initialSubview: 'appearance', catalogScopes: [...scopes], catalogFocusScope: 'dockStyle' } });
        try {
            act(() => root.render(createElement(DirectSettings, { scopes, onClose: vi.fn() })));
            const [anchor, kind, enabled, model, actions] = publish.mock.lastCall!;
            expect([anchor, kind, enabled]).toEqual([null, 'settings', true]);
            const flow: NativeSettingsFlow = model.document.flow;
            expect(flow.subtitle).toBe('anchor:dockStyle');
            const material=flow.nodes.find(n=>n.id==='islandStyle')!;
            expect(material.inputType).toBe('cards');
            expect(material.options?.map(o=>o.value)).toEqual(['liquid_glass','hyper_os','harmony_os']);
            expect(flow.nodes.indexOf(material)).toBe(flow.nodes.findIndex(n=>n.id==='dock')+1);
            expect(flow.nodes.map(n => n.id)).toEqual(expect.arrayContaining(scopes.map(s => 'anchor:' + s)));
            const select = (actions as PageActions)['set:appearance'];
            for (const text of ['system','invalid','dark']) select({ text, value: 0 });
            expect(onChange.mock.calls).toEqual([['dark']]);
            expect(el.childNodes).toHaveLength(0);
            expect(capture).not.toHaveBeenCalled();
            expect(measure).not.toHaveBeenCalled();
        } finally {
            act(() => root.unmount());
        }
    });
});
