import { useEffect, useState } from 'react';
import { retainSettingsCatalogActions } from '../settingsSplitNavigation';
import { useTranslation } from 'react-i18next';
import { useSettingsModalStore } from '../../../../stores/useSettingsModalStore';
import { useLocalLibraryAutoScanState } from '../../../../hooks/useLocalLibraryAutoScan';
import { hasLibrarySuiteChoice } from '../../../../library/registry';
import { useIsBravaisLibraryActive } from '../../../../library/app/bravaisLibraryActive';
import { nativeLyricsAvailable, openNativeLyricsSettings } from '../../../../services/nativeLyrics';
import { openNativeToolPage } from '../../../../services/nativeMinimalTools';
import { openNativeSleepTimer } from '../../../../services/nativePlayerSleep';
import { getColorOsLyricsSupport } from '../../../../platform/foliaColorOsLyrics';
import { setStatusMessage } from '../../../../stores/useStatusMessageStore';
import type { PageActions, PageItem, NativePageModel } from '../../../../types/nativePages';
import type { SettingsNavGroup } from './settingsNavModel';
import { settingsCatalogKey } from './settingsCatalogRoute';
import {
    ANDROID_SETTINGS_CATALOG,
    availableCatalogEntries,
    catalogCopy,
    catalogLabel,
    getCategoryInlineScopes,
    resolveCatalogCategory,
    searchAndroidSettings,
    type CatalogEntry,
    type Category,
} from './androidSettingsCatalog';

export function useAndroidSettingsCatalog(
    enabled: boolean,
    rear: boolean,
    rearAwake: boolean,
    legacyGroups: SettingsNavGroup[],
    rearCapable: boolean = rear,
) {
    const { t, i18n } = useTranslation();
    const locale = i18n.resolvedLanguage ?? i18n.language;
    const route = useSettingsModalStore(state => state.settingsModalState.catalogPage);
    const query = useSettingsModalStore(state => state.settingsModalState.catalogQuery ?? '');
    const [colorOs, setColorOs] = useState(false);
    const { supported: localWatch } = useLocalLibraryAutoScanState();
    const bravais = useIsBravaisLibraryActive();
    useEffect(() => {
        if (!enabled) return;
        let active = true;
        void getColorOsLyricsSupport().then(value => {
            if (active) setColorOs(value.supported);
        }).catch(() => {});
        return () => {
            active = false;
        };
    }, [enabled]);
    const actions: PageActions = {};
    useEffect(() => {
        if (enabled && !route) retainSettingsCatalogActions(actions);
    }, [enabled, route, actions]);
    if (!enabled) return { actions, model: null };
    const store = useSettingsModalStore.getState;
    const caps = { rear, rearAwake, colorOs, localWatch, bravais, suiteChoice: hasLibrarySuiteChoice(), lyricsOutput: nativeLyricsAvailable() };
    const copy = (zh: string, en: string) => catalogCopy([zh, en], locale);
    const prompt = copy('搜索设置、功能或关键词', 'Search settings, controls or keywords');

    const openCategory = (id: string, focusScope?: string) => {
        const category = resolveCatalogCategory(id);
        if (!category) return;
        store().pushSettingsDestination({
            initialTab: 'options',
            initialSubview: category.primarySubview,
            catalogPage: undefined,
            catalogCategory: category.id,
            catalogScopes: getCategoryInlineScopes(category, caps),
            catalogFocusScope: focusScope,
            catalogTitle: catalogCopy(category.title, locale),
        });
    };

    const openEntry = (entry: CatalogEntry, parentCategory?: Category) => {
        const target = entry.target;
        if ('subview' in target) {
            if (!target.standalone && parentCategory) {
                openCategory(parentCategory.id, target.scopes?.[0]);
                return;
            }
            store().pushSettingsDestination({
                initialTab: target.subview === 'help' ? 'help' : 'options',
                initialSubview: target.subview === 'help' ? null : target.subview,
                initialVisualizerSection: target.visualizer,
                catalogPage: undefined,
                catalogCategory: undefined,
                catalogScopes: target.scopes,
                catalogFocusScope: target.scopes?.[0],
                catalogTitle: catalogLabel(entry, t, locale),
            });
            return;
        }
        if (target.action === 'rear') store().pushSettingsDestination({ rearPage: 'control' });
        else if (target.action === 'rear-awake') store().pushSettingsDestination({ rearPage: 'advanced', catalogScopes: ['rear-aod'] });
        else if (target.action === 'desktop' || target.action === 'bluetooth') void openNativeLyricsSettings(target.action);
        else if (target.action === 'sleep') void openNativeSleepTimer();
        else if (target.action === 'usb-audio') void import('../../../../services/nativeChrome').then(m => m.chromeNative.openUsbAudioSettings());
        else if (target.action === 'effects' || target.action === 'quality') {
            void openNativeToolPage(target.action).then(handled => {
                if (!handled) setStatusMessage({ type: 'error', text: copy('音频工具暂不可用，请重试', 'Audio tools are unavailable. Try again.') });
            });
        }
    };

    const row = (id: string, title: string, subtitle: string, open: () => void): PageItem => {
        const action = `catalog:open:${id}`;
        actions[action] = open;
        return { id, title, subtitle, action };
    };
    const rowFor = (item: CatalogEntry, path = '', parentCategory?: Category) =>
        'action' in item.target && item.target.action === 'announcements'
            ? { id: item.id, title: catalogLabel(item, t, locale), subtitle: path, action: 'catalog:announcements' }
            : 'action' in item.target && item.target.action === 'usb-audio'
                ? { id: item.id, title: catalogLabel(item, t, locale), subtitle: path, action: 'catalog:usbAudio' }
                : row(item.id, catalogLabel(item, t, locale), path, () => openEntry(item, parentCategory));

    const model: NativePageModel = {
        key: settingsCatalogKey(route),
        title: t('ui.settingsNav', { defaultValue: copy('设置', 'Settings') }),
        leading: copy('返回', 'Back'),
        trailingLabel: copy('关闭', 'Close'),
        sections: [],
        bottomClearance: route ? 0 : 74,
    };
    const category = resolveCatalogCategory(route);
    if (route === 'search') {
        actions['catalog:query'] = event => store().setSettingsCatalogQuery((event.text ?? '').slice(0, 100));
        model.title = copy('搜索设置', 'Search settings');
        model.sections.push({ id: 'catalog-input', layout: 'input', placeholder: prompt, value: query, action: 'catalog:query' });
        const hits = searchAndroidSettings(query, locale, t, caps, legacyGroups);
        if (hits.length) {
            model.sections.push({
                id: 'catalog-results',
                layout: 'rows',
                items: hits.map(hit =>
                    hit.item
                        ? rowFor(hit.item, hit.breadcrumb, hit.category)
                        : row(hit.category.id, hit.title, catalogCopy(hit.category.description, locale), () => openCategory(hit.category.id)),
                ),
            });
        } else {
            model.sections.push({
                id: 'catalog-empty',
                layout: 'message',
                text: query.trim()
                    ? copy('没有匹配的设置，试试其他关键词。', 'No matching settings. Try a different keyword.')
                    : copy('例如：均衡器、歌词偏移、自动跳过', 'Try equalizer, lyric offset or auto-skip.'),
            });
        }
    } else if (category) {
        model.title = catalogCopy(category.title, locale);
        model.sections.push({
            id: 'catalog-category',
            layout: 'rows',
            items: availableCatalogEntries(category, caps).map(item => rowFor(item, '', category)),
        });
    } else {
        actions['catalog:search'] = () => {
            store().setSettingsCatalogQuery('');
            store().pushSettingsDestination({ catalogPage: 'search' });
        };
        const findAny = (id: string) =>
            ANDROID_SETTINGS_CATALOG.flatMap(cat => cat.entries.map(item => ({ cat, item }))).find(pair => pair.item.id === id);
        const shortcutFor = (id: string): PageItem[] => {
            const pair = findAny(id);
            return pair ? [rowFor(pair.item, '', pair.cat)] : [];
        };
        const shortcuts: PageItem[] = rearCapable
            ? [
                ...shortcutFor('stage-editor'),
                ...shortcutFor('rear-entry'),
                ...shortcutFor('accounts'),
                ...shortcutFor('sleep'),
            ]
            : [
                ...shortcutFor('stage-editor'),
                ...shortcutFor('effects'),
                ...shortcutFor('accounts'),
                ...shortcutFor('sleep'),
            ];
        model.sections.push({ id: 'catalog-search-entry', layout: 'input', placeholder: prompt, action: 'catalog:search' });
        model.sections.push({ id: 'catalog-shortcuts', title: copy('常用功能', 'Shortcuts'), layout: 'quickLinks', items: shortcuts });
        model.sections.push({
            id: 'catalog-categories',
            title: copy('全部设置', 'All settings'),
            layout: 'rows',
            items: ANDROID_SETTINGS_CATALOG.map(cat =>
                row(cat.id, catalogCopy(cat.title, locale), catalogCopy(cat.description, locale), () => openCategory(cat.id)),
            ),
        });
    }
    return { actions, model };
}
