// @vitest-environment jsdom
import React, { act, createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { create } from 'zustand';
import SettingsDialogHost from '@/components/app/dialogs/SettingsDialogHost';
import { useSettingsModalStore } from '@/stores/useSettingsModalStore';
import type { SettingsModalState } from '@/stores/useSettingsModalStore';

// test/unit/settings/settingsDialogDestination.test.ts
const renders: Array<{ subview: string | null | undefined; editor: string; draft: string }> = [];
function EditorProbe(props: React.ComponentProps<typeof SettingsDialogHost>) {
    const [editor] = useState(props.initialSubview ?? 'none');
    const [draft, setDraft] = useState('fresh');
    renders.push({ subview: props.initialSubview, editor, draft });
    return h('button', { onClick: () => setDraft('edited') }, draft);
}
vi.mock('@/components/app/dialogs/settingsModule', () => ({
    loadSettingsModule: async () => ({ default: EditorProbe }),
    peekSettingsModule: () => ({ default: EditorProbe }),
    scheduleSettingsWarmup: () => {},
}));
vi.mock('@/stores/useSettingsModalStore', () => ({ useSettingsModalStore: create(() => ({
    settingsModalState: { isOpen: true, initialTab: 'options', initialSubview: 'playback', catalogScopes: ['queueSettings'] } as SettingsModalState,
})) }));
vi.mock('@/library/app/librarySuiteChoice', () => ({ useActiveLibrarySuiteId: () => 'mobile' }));
vi.mock('@/stores/useAndroidLayoutSettingsStore', () => ({ useAndroidLayoutSettingsStore: (select: (state: { phoneFitEnabled: boolean }) => unknown) => select({ phoneFitEnabled: true }) }));
vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }));
vi.mock('@/services/nativePages', () => ({ NATIVE_FIRST: true }));
vi.mock('@/components/modal/settings/settingsSplitNavigation', () => ({ useTabletSettingsDualPane: () => false }));
vi.mock('@/components/modal/settings/MobileSettingsLanding', () => ({ default: () => null }));
vi.mock('@/components/modal/settings/PlatformAccountsPage', () => ({ default: () => null }));
vi.mock('@/components/modal/settings/DiscoverySettingsPage', () => ({ default: () => null }));
vi.mock('@/components/modal/settings/SearchSettingsPage', () => ({ default: () => null }));
vi.mock('@/components/modal/settings/LocalMusicScanSettingsPage', () => ({ default: () => null }));
vi.mock('@/components/modal/settings/NativeSettingsLoading', () => ({ default: () => null }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let unmount: (() => void) | undefined;
afterEach(() => { act(() => unmount?.()); document.body.replaceChildren(); });

it('resets editors synchronously for destination changes and retains drafts for same-destination updates', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    unmount = () => root.unmount();
    let props = { initialTab: 'options', initialSubview: 'playback' } as React.ComponentProps<typeof SettingsDialogHost>;
    const render = () => act(() => root.render(h(SettingsDialogHost, props)));
    const changeScopes = (catalogScopes: string[], catalogFocusScope?: string) => act(() => {
        useSettingsModalStore.setState(state => ({ settingsModalState: { ...state.settingsModalState, catalogScopes, catalogFocusScope } }));
    });
    const edit = () => act(() => host.querySelector('button')!.click());
    render(); edit();
    // A new array, title, and query for the same destination must preserve its draft.
    changeScopes(['queueSettings']);
    act(() => useSettingsModalStore.setState(state => ({ settingsModalState: { ...state.settingsModalState, catalogTitle: 'translated', catalogQuery: 'queue' } })));
    render();
    expect(host.textContent).toBe('edited');
    changeScopes(['audioOutputSettings']);
    expect(host.textContent).toBe('fresh');
    edit(); changeScopes(['audioOutputSettings'], 'device');
    expect(host.textContent).toBe('fresh');
    props = { ...props, initialSubview: 'visualizer', initialVisualizerSection: 'background' };
    render();
    expect(renders.at(-1)).toMatchObject({ subview: 'visualizer', editor: 'visualizer', draft: 'fresh' });
    edit();
    props = { ...props, initialVisualizerSection: 'subtitle' };
    render();
    expect(host.textContent).toBe('fresh');
    props = { ...props, initialSubview: 'playback', initialVisualizerSection: null, initialAnchor: { id: 'queueSettings', seq: 1 } };
    const before = renders.length;
    render();
    expect(renders.slice(before).every(frame => frame.editor === 'playback')).toBe(true);
    edit();
    props = { ...props, initialAnchor: { id: 'queueSettings', seq: 2 } };
    render();
    expect(host.textContent).toBe('edited');
    props = { ...props, initialAnchor: { id: 'audioOutputSettings', seq: 3 } };
    render();
    expect(host.textContent).toBe('fresh');
});
