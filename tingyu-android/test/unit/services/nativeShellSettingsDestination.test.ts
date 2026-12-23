// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { installNativeShellRouting } from '@/services/nativeShellRouting';
import { flushNativeShellRoute } from '@/services/nativeShellCommit';
import { resolveSettingsOverlayBacking } from '@/utils/nativeShellState';
import type { SettingsModalState } from '@/stores/useSettingsModalStore';

// test/unit/services/nativeShellSettingsDestination.test.ts
const bridge = vi.hoisted(() => ({
    shell: vi.fn().mockResolvedValue(undefined),
    settings: { isSubSettingsViewOpen: true, settingsModalState: {
        isOpen: true, initialTab: 'options', initialSubview: 'playback', catalogScopes: ['queueSettings'],
    } as SettingsModalState },
}));
vi.mock('@/services/nativePages', () => ({ NATIVE_FIRST: true, nativePages: {
    shell: bridge.shell, addListener: vi.fn().mockResolvedValue({ remove: vi.fn() }),
} }));
vi.mock('@/services/nativeChrome', () => ({ newChromeGeneration: () => 77 }));
vi.mock('@/services/nativeMotionPreferences', () => ({ installNativeMotionPreferences: async () => {} }));
vi.mock('@/services/nativeMinimalPlayer', () => ({ composeMinimalOwnsSurface: () => true }));
vi.mock('@/services/navigationTiming', () => ({
    navigationMark: () => {}, navigationSurface: () => {}, navigationDiagnosticsEnabled: () => false,
}));
vi.mock('@/components/modal/settings/settingsSplitNavigation', () => ({ dispatchSettingsSplitAction: () => false }));
vi.mock('@/stores/useSettingsModalStore', () => ({ useSettingsModalStore: {
    getState: () => bridge.settings, subscribe: () => () => {},
} }));
vi.mock('@/stores/useAppViewStore', () => ({ useAppViewStore: {
    getState: () => ({ view: 'home', isPanelOpen: false }), subscribe: () => () => {},
} }));
vi.mock('@/stores/useSearchNavigationStore', () => ({ useSearchNavigationStore: {
    getState: () => ({ isSearchOpen: false }), subscribe: () => () => {},
} }));
vi.mock('@/stores/useCollectionNavigationStore', () => ({ useCollectionNavigationStore: {
    getState: () => ({}), subscribe: () => () => {},
} }));
vi.mock('@/stores/useMobileLibraryStore', () => ({ useMobileLibraryStore: {
    getState: () => ({ page: 'home' }), subscribe: () => () => {},
} }));
vi.mock('@/stores/useMotionSettingsStore', () => ({ useMotionSettingsStore: { subscribe: () => () => {} }, readReducedMotion: () => false }));
vi.mock('@/stores/useAndroidLayoutSettingsStore', () => ({ useAndroidLayoutSettingsStore: {
    getState: () => ({ minimalLyricsKeepOnEnabled: false }), subscribe: () => () => {},
} }));
vi.mock('@/stores/usePlayerViewModeStore', () => ({ usePlayerViewModeStore: {
    getState: () => ({ mode: 'minimal', detour: false, page: 'cover' }), subscribe: () => () => {},
}, isStageSurface: () => false }));

const observers: MutationObserver[] = [];
afterEach(() => { observers.forEach(observer => observer.disconnect()); vi.unstubAllGlobals(); document.body.replaceChildren(); });

it('publishes one navigation per exact destination, ignoring stale document flags throughout return', async () => {
    const Observer = globalThis.MutationObserver;
    vi.stubGlobal('MutationObserver', class extends Observer {
        constructor(callback: MutationCallback) { super(callback); observers.push(this); }
    });
    const queue = { ...bridge.settings.settingsModalState };
    const queueTarget = resolveSettingsOverlayBacking(queue).pageTarget;
    const audio = { ...queue, catalogScopes: ['audioOutputSettings', 'replayGainSettings'] };
    const audioTarget = resolveSettingsOverlayBacking(audio).pageTarget;
    const root = document.createElement('div');
    root.dataset.nativeDocumentRoot = 'true';
    root.dataset.nativeSettingsKey = `${queueTarget}editor:true:false:false:false:false:false:false:true`;
    document.body.append(root);
    installNativeShellRouting();
    const perf=document.createElement('div');perf.dataset.nativePerfCheck='true';perf.dataset.foliaKeyboardWindow='true';document.body.append(perf);
    flushNativeShellRoute();expect(bridge.shell.mock.lastCall?.[0].webOverlay).toBe(true);
    perf.remove();flushNativeShellRoute();expect(bridge.shell.mock.lastCall?.[0].webOverlay).toBe(false);
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({ pageTarget: queueTarget, entryKey: queueTarget, navigation: '77:1' });

    bridge.settings.settingsModalState = audio;
    flushNativeShellRoute();
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({ pageTarget: audioTarget, entryKey: audioTarget, navigation: '77:2' });
    const audioCalls = bridge.shell.mock.calls.length;
    root.dataset.nativeSettingsKey = `${audioTarget}editor:true:false:false:false:false:false:false:true`;
    flushNativeShellRoute();
    root.dataset.nativeSettingsKey = `${audioTarget}editor:false:false:false:false:false:false:false:false`;
    flushNativeShellRoute();
    await Promise.resolve();
    expect(bridge.shell).toHaveBeenCalledTimes(audioCalls);
    expect(document.documentElement.dataset.nativeNavigation).toBe('77:2');

    // Return publishes before the previous subtree cleans up or its editor flags reset.
    bridge.settings.settingsModalState = queue;
    flushNativeShellRoute();
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({ pageTarget: queueTarget, entryKey: queueTarget, navigation: '77:3' });
    const returnCalls = bridge.shell.mock.calls.length;
    for (const flags of ['true:false:false:false:false:false:false:true', 'false:false:false:false:false:false:false:false']) {
        root.dataset.nativeSettingsKey = `${queueTarget}editor:${flags}`;
        flushNativeShellRoute();
    }
    await Promise.resolve();
    expect(bridge.shell).toHaveBeenCalledTimes(returnCalls);
    expect(document.documentElement.dataset.nativeNavigation).toBe('77:3');

    bridge.settings.settingsModalState = { ...queue, catalogFocusScope: 'autoSkipUnplayable' };
    flushNativeShellRoute();
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({ navigation: '77:4', entryKey: resolveSettingsOverlayBacking(bridge.settings.settingsModalState).pageTarget });
});
