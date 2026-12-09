import { rearPageKey } from '../components/modal/settings/rearControlModel';
import { resolveInitialSettingsSection } from '../components/modal/settings/navigation/settingsLastSection';
import type { SettingsModalState } from '../stores/useSettingsModalStore';
import { explicitLyricsSettingsKey, settingsAccountsParent, settingsCatalogKey, settingsDocumentDestinationKey, settingsDocumentScopes } from '../components/modal/settings/navigation/settingsCatalogRoute';

// src/utils/nativeShellState.ts
export function isTabletSettingsDualPane(): boolean {
    if (typeof window === 'undefined') return false;
    const width = window.innerWidth || 0;
    const height = window.innerHeight || 0;
    const contentWidth = width >= 840 ? width - 104 : width;
    return contentWidth >= 680 && height >= 420;
}

export function resolveSettingsOverlayBacking(settings: SettingsModalState, dualPane = false): {
    settingsOwnsRoute: boolean;
    settingsIndex: boolean;
    pageTarget: string;
} {
    if (!settings.isOpen) {
        return { settingsOwnsRoute: false, settingsIndex: false, pageTarget: '' };
    }
    if (settings.initialSubview === 'lxSources') return {settingsOwnsRoute:true, settingsIndex:false, pageTarget:'settings:document:lxSources'};
    if (settings.catalogPage) {
        return { settingsOwnsRoute: true, settingsIndex: false, pageTarget: settingsCatalogKey(settings.catalogPage) };
    }

    // 「音乐平台账号」在手机端或无设置上下文时为 WebView 覆盖层：底板保持来源页；
    // 平板分栏（dualPane=true）下在右侧设置容器内以原生详情页直接呈现。
    if (settings.initialSubview === 'accounts') {
        const stack = settings.subviewBackStack ?? [];
        const parent = settingsAccountsParent(settings);
        if (parent) return resolveSettingsOverlayBacking({...settings, ...parent, isOpen:true, subviewBackStack:stack.slice(0,-1)}, dualPane);
        return settings.returnToIndex ? {settingsOwnsRoute:true,settingsIndex:true,pageTarget:'settings:index'}
            : {settingsOwnsRoute:false,settingsIndex:false,pageTarget:''};
    }

    const lyricsSettings = explicitLyricsSettingsKey(settings);
    if (lyricsSettings) return { settingsOwnsRoute: true, settingsIndex: false, pageTarget: `settings:document:${lyricsSettings}` };
    const index = settings.initialTab === 'options'
        && !settings.initialSubview
        && !settings.initialAnchor
        && !settings.initialVisualizerSection;
    if (index) {
        return {
            settingsOwnsRoute: true,
            settingsIndex: true,
            pageTarget: rearPageKey(settings.rearPage ?? 'index'),
        };
    }
    if (settings.initialSubview === 'discovery' || settings.initialSubview === 'search' || settings.initialSubview === 'localMusicScan') {
        return {
            settingsOwnsRoute: true,
            settingsIndex: false,
            pageTarget: `settings:document:${settings.initialSubview}`,
        };
    }
    const sec = resolveInitialSettingsSection({
        initialSubview: settings.initialSubview ?? null,
        hasInitialAnchor: !!settings.initialAnchor,
        isElectron: false,
    });
    return {
        settingsOwnsRoute: true,
        settingsIndex: false,
        pageTarget: `settings:document:${settingsDocumentDestinationKey(settings.initialTab, sec,
            settingsDocumentScopes(settings.catalogScopes, settings.initialAnchor, true), settings.catalogFocusScope)}`,
    };
}

export function nativeShellRoute(state: {
    settingsOpen:boolean; settingsIndex:boolean; searchOpen:boolean; collectionOpen:boolean;
    view:string; libraryPage:string;
}) {
    return {
        route:state.settingsOpen?'settings'
            :state.view==='player'?'stage':state.searchOpen&&!state.collectionOpen?'search':state.collectionOpen?'collection'
                :state.view==='home'?'home':'web',
        selectedTab:state.libraryPage==='library'?1:0,
    };
}
export function nativeShellWebOverlay(nodes: Iterable<HTMLElement>): 'none' | 'sheet' | 'blocking' {
    let overlay: 'none' | 'sheet' = 'none';
    for (const node of nodes) {
        if (node.dataset.nativePage === 'true' || node.querySelector('[data-native-page="true"]') ||
            node.dataset.nativeChromeOverlay === 'nonblocking') continue;
        if (node.dataset.nativeChromeOverlay !== 'sheet') return 'blocking';
        overlay = 'sheet';
    }
    return overlay;
}

export function nativeShellHasWebOverlay(nodes: Iterable<HTMLElement>) {
    return nativeShellWebOverlay(nodes) !== 'none';
}
