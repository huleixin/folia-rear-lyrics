// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import MobileLibraryStage from '@/library/suites/mobile/MobileLibraryStage';
import { useAppNavigation } from '@/hooks/useAppNavigation';
import { useCollectionNavigationStore } from '@/stores/useCollectionNavigationStore';
import { useSearchNavigationStore } from '@/stores/useSearchNavigationStore';
import { useAppViewStore } from '@/stores/useAppViewStore';
import { useSettingsModalStore } from '@/stores/useSettingsModalStore';
import { useMobileLibraryStore } from '@/stores/useMobileLibraryStore';
import { installNativeShellRouting } from '@/services/nativeShellRouting';
import { flushNativeShellRoute } from '@/services/nativeShellCommit';

// test/unit/navigation/mobilePrimaryCommit.test.ts
const chrome = vi.hoisted(() => {
    const entries = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
        getItem: (key: string) => entries.get(key) ?? null,
        setItem: (key: string, value: string) => entries.set(key, String(value)),
        removeItem: (key: string) => entries.delete(key), clear: () => entries.clear(),
    } });
    return { shell: vi.fn().mockResolvedValue(undefined), navigate: null as null | ((index: number) => void) };
});
vi.mock('@/hooks/useComposeChrome', () => ({ useComposeChrome: (_ref: unknown, _role: unknown, _active: unknown, _model: unknown, actions: any) => {
    chrome.navigate = actions.navigate; return true;
} }));
vi.mock('@/hooks/useNativeGlassNav', () => ({ useNativeGlassNav: () => false }));
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => true }));
vi.mock('@/hooks/useMobileGlass', () => ({ useMobileGlass: () => {} }));
vi.mock('@/hooks/useReducedMotionFor', () => ({ useReducedMotionFor: () => true }));
vi.mock('@/library/suites/mobile/useMobileFooterMotion', () => ({ useMobileFooterMotion: () => {} }));
vi.mock('@/library/suites/mobile/MobileMiniPlayer', () => ({ default: () => null }));

vi.mock('@/services/nativePages', () => ({ NATIVE_FIRST: true, nativePages: {
    shell: chrome.shell, addListener: async () => ({ remove() {} }),
} }));
vi.mock('@/services/nativeChrome', () => ({ PREHIDE_COMPOSE_CHROME:true, COMPOSE_CHROME:true, newChromeGeneration: () => 77 }));
vi.mock('@/services/nativeMotionPreferences', () => ({ installNativeMotionPreferences: async () => {} }));
vi.mock('@/services/nativeMinimalPlayer', () => ({ composeMinimalOwnsSurface: () => true }));
vi.mock('@/components/modal/settings/settingsSplitNavigation', () => ({ dispatchSettingsSplitAction: () => false }));

it('publishes only the explicit destination across settings, nested returns, search and rapid tab changes', async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const root = createRoot(document.createElement('div'));
    let nav: ReturnType<typeof useAppNavigation>;
    function Harness() {
        nav = useAppNavigation();
        return React.createElement(MobileLibraryStage, {
            isInteractive: true, theme: {} as any, isDaylight: false,
            navigation: { depth: 0, activeType: null, origin: 'home', trail: [] },
            reportPlayerOcclusion() {}, reportPlayerBackdrop() {}, onBackToPlayer() {}, onTogglePlayback() {},
            onCloseSearch: nav.closeSearchView, onLibraryHome: () => nav.popCollectionTo(0),
            onNavigateHome: nav.navigateToHome,
            onSearchCommitted: (query, sourceTab) => nav.navigateToSearch({ query, sourceTab: sourceTab as any }),
        });
    }
    const tap = (tab:number) => chrome.navigate!(tab);
    const sequence = () => chrome.shell.mock.calls.map(([p]) => p.route === 'home' ? p.selectedTab : p.route);
    const settings = useSettingsModalStore.getState();
    try {
        await act(async () => root.render(React.createElement(Harness)));
        installNativeShellRouting();
        for (const from of [1,0]) for (const depth of [1,0,2]) for (const to of [1-from,from,2]) {
            await act(async () => tap(from));
            await act(async () => tap(3));
            if (depth) {
                await act(async () => settings.pushSettingsDestination({rearPage:'control'}));
                if (depth===2) await act(async () => settings.pushSettingsDestination({rearPage:'guide'}));
                await act(async () => settings.returnSettingsToIndex());
            }
            expect(useMobileLibraryStore.getState().page).toBe(from?'library':'home');
            expect(useSettingsModalStore.getState().settingsModalState.isOpen).toBe(true);
            chrome.shell.mockClear();
            await act(async () => tap(to));
            expect.soft(sequence(), JSON.stringify({from,depth,to})).toEqual([to===2?'search':to]);
        }
        await act(async () => tap(3));
        chrome.shell.mockClear();
        act(() => settings.closeSettings());
        expect(sequence()).toEqual(['search']);
        await act(async () => tap(3));
        chrome.shell.mockClear();
        await act(async () => {tap(1);tap(0);tap(2);tap(1);});
        expect(sequence()).toEqual([1,0,'search',1]);
        await act(async () => {
            nav!.navigateToCollection({source:'online',providerId:'qq',type:'playlist',id:'qa',name:'QA'} as any,'home');
        });
        await act(async () => tap(3));
        chrome.shell.mockClear();
        await act(async () => tap(0));
        expect(sequence()).toEqual([0]);
        expect(useCollectionNavigationStore.getState().snapshot).toBeNull();
        flushNativeShellRoute();
        expect(sequence()).toEqual([0]);
    } finally {
        await act(async () => root.unmount());
    }
});
