import { describe, expect, it, beforeEach } from 'vitest';
import { resolveSettingsOverlayBacking, nativeShellRoute } from '../../src/utils/nativeShellState';
import { useSettingsModalStore } from '../../src/stores/useSettingsModalStore';

describe('resolveSettingsOverlayBacking & nested settings back stack', () => {
    beforeEach(() => {
        useSettingsModalStore.setState({
            isSubSettingsViewOpen: false,
            settingsModalState: {
                isOpen: false,
                initialTab: 'help',
                initialSubview: null,
                initialVisualizerSection: null,
                initialAnchor: null,
            },
        });
    });

    it('owns accounts and restores the exact discovery parent', () => {
        const store = useSettingsModalStore.getState();
        store.openSettingsFromIndex('discovery');
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState)).toEqual({
            settingsOwnsRoute: true,
            settingsIndex: false,
            pageTarget: 'settings:document:discovery',
        });

        // 从推荐设置进入音乐平台账号
        store.pushSettingsSubview('accounts');
        const accountsState = useSettingsModalStore.getState().settingsModalState;
        const backing = resolveSettingsOverlayBacking(accountsState);
        expect(backing).toEqual({
            settingsOwnsRoute: true,
            settingsIndex: false,
            pageTarget: 'settings:document:accounts',
        });
        expect(backing.pageTarget).not.toContain('appearance');

        // 点击/侧滑返回后回到推荐设置，再返回回到设置首页
        store.returnSettingsToIndex();
        expect(useSettingsModalStore.getState().settingsModalState.initialSubview).toBe('discovery');
        store.returnSettingsToIndex();
        expect(useSettingsModalStore.getState().settingsModalState.initialSubview).toBeNull();
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toBe('settings:index');
    });

    it('uses the same native accounts route from the index', () => {
        const store = useSettingsModalStore.getState();
        store.openSettingsFromIndex('accounts');
        const backing = resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState);
        expect(backing).toEqual({
            settingsOwnsRoute: true,
            settingsIndex: false,
            pageTarget: 'settings:document:accounts',
        });
    });

    it('opens the native route directly from library and keeps its tab', () => {
        const store = useSettingsModalStore.getState();
        store.openSettings('options', 'accounts');
        const backing = resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState);
        expect(backing.settingsOwnsRoute).toBe(true);

        const shell = nativeShellRoute({
            settingsOpen: backing.settingsOwnsRoute,
            settingsIndex: backing.settingsIndex,
            searchOpen: false,
            collectionOpen: false,
            view: 'home',
            libraryPage: 'library',
        });
        expect(shell).toEqual({ route: 'settings', selectedTab: 1 });
    });

    it('returns directly from integration subview back to discovery without passing through appearance', () => {
        const store = useSettingsModalStore.getState();
        store.openSettingsFromIndex('discovery');
        store.pushSettingsSubview('integration');
        expect(useSettingsModalStore.getState().settingsModalState.initialSubview).toBe('integration');

        store.returnSettingsToIndex();
        expect(useSettingsModalStore.getState().settingsModalState.initialSubview).toBe('discovery');
    });
});
