// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { dispatchSettingsSplitAction, retainSettingsCatalogActions } from '@/components/modal/settings/settingsSplitNavigation';
import { useSettingsModalStore } from '@/stores/useSettingsModalStore';

// Category switches must not grow the tertiary back stack or lose the search/entry route.
vi.mock('@/i18n/config', () => ({ default: { t: (key: string) => key }, readStoredAppLanguagePreference: () => 'system', applyAppLanguagePreference: vi.fn() }));
afterEach(() => { retainSettingsCatalogActions({}); useSettingsModalStore.getState().closeSettings(); });

it('replaces categories while retaining the original route and query, then returns from a nested editor', () => {
    const store = useSettingsModalStore;
    store.getState().openSettings('options');
    store.getState().setSettingsCatalogQuery('歌词');
    const origin = store.getState().settingsModalState.origin;
    retainSettingsCatalogActions({
        'catalog:open:playback': () => store.getState().pushSettingsDestination({ initialSubview: 'playback', catalogCategory: 'playback-queue' }),
        'catalog:open:appearance': () => store.getState().pushSettingsDestination({ initialSubview: 'appearance', catalogCategory: 'player-appearance' }),
    });
    for (let i = 0; i < 8; i++) {
        expect(dispatchSettingsSplitAction('catalog:open:playback')).toBe(true);
        expect(dispatchSettingsSplitAction('catalog:open:appearance')).toBe(true);
        expect(store.getState().settingsModalState).toMatchObject({ origin, catalogQuery: '歌词', initialSubview: 'appearance' });
        expect(store.getState().settingsModalState.subviewBackStack).toHaveLength(0);
    }
    store.getState().pushSettingsSubview('themePark');
    expect(store.getState().settingsModalState.subviewBackStack).toHaveLength(1);
    store.getState().returnSettingsToIndex();
    expect(store.getState().settingsModalState).toMatchObject({ initialSubview: 'appearance', catalogCategory: 'player-appearance', catalogQuery: '歌词', origin });
});

it('rejects an unregistered catalog action without changing the active settings', () => {
    useSettingsModalStore.getState().openSettingsFromIndex('playback');
    const before = useSettingsModalStore.getState();
    expect(dispatchSettingsSplitAction('catalog:unknown')).toBe(false);
    expect(useSettingsModalStore.getState()).toBe(before);
});
