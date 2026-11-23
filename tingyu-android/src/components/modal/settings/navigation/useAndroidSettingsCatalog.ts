import { useEffect, useState } from 'react';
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
import { ANDROID_SETTINGS_CATALOG, availableCatalogEntries, catalogCopy, catalogLabel, searchAndroidSettings, type CatalogEntry } from './androidSettingsCatalog';

export function useAndroidSettingsCatalog(enabled: boolean, rear: boolean, rearAwake: boolean, legacyGroups: SettingsNavGroup[]) {
    const {t, i18n} = useTranslation();
    const locale = i18n.resolvedLanguage ?? i18n.language;
    const route = useSettingsModalStore(state => state.settingsModalState.catalogPage);
    const query = useSettingsModalStore(state => state.settingsModalState.catalogQuery ?? '');
    const [colorOs, setColorOs] = useState(false);
    const {supported:localWatch} = useLocalLibraryAutoScanState();
    const bravais = useIsBravaisLibraryActive();
    useEffect(() => {
        if (!enabled) return;
        let active = true;
        void getColorOsLyricsSupport().then(value => { if (active) setColorOs(value.supported); }).catch(() => {});
        return () => {active = false;};
    }, [enabled]);
    const actions: PageActions = {};
    if (!enabled) return { actions, model: null };
    const store = useSettingsModalStore.getState;
    const caps = { rear, rearAwake, colorOs, localWatch, bravais, suiteChoice: hasLibrarySuiteChoice(), lyricsOutput: nativeLyricsAvailable() };
    const copy = (zh: string, en: string) => catalogCopy([zh,en], locale);
    const prompt = copy('搜索设置、功能或关键词','Search settings, controls or keywords');
    const openCategory = (id: string) => store().pushSettingsDestination({ catalogPage: id });
    const openEntry = (entry: CatalogEntry) => {
        const target = entry.target;
        if ('subview' in target) {
            store().pushSettingsDestination({
                initialTab: target.subview === 'help' ? 'help' : 'options',
                initialSubview: target.subview === 'help' ? null : target.subview,
                initialVisualizerSection: target.visualizer,
                catalogScopes: target.scopes,
                catalogTitle: catalogLabel(entry, t, locale),
            });
            return;
        }
        if (target.action === 'rear') store().pushSettingsDestination({ rearPage:'control' });
        else if (target.action === 'rear-awake') store().pushSettingsDestination({ rearPage:'advanced',catalogScopes:['rear-aod'] });
        else if (target.action === 'desktop' || target.action === 'bluetooth') void openNativeLyricsSettings(target.action);
        else if (target.action === 'sleep') void openNativeSleepTimer();
        else if (target.action === 'effects' || target.action === 'quality') {
            void openNativeToolPage(target.action).then(handled => {
                if (!handled) setStatusMessage({type:'error',text:copy('音频工具暂不可用，请重试','Audio tools are unavailable. Try again.')});
            });
        }
    };
    const row = (id: string, title: string, subtitle: string, open: () => void): PageItem => {
        const action = `catalog:open:${id}`;
        actions[action] = open;
        return {id, title, subtitle, action};
    };
    const rowFor = (item: CatalogEntry, path = '') => 'action' in item.target && item.target.action === 'announcements'
        ? { id: item.id, title: catalogLabel(item,t,locale), subtitle:path,action:'catalog:announcements' }
        : row(item.id,catalogLabel(item,t,locale),path,()=>openEntry(item));
    const model: NativePageModel = {key:settingsCatalogKey(route),title:t('ui.settingsNav',{defaultValue:copy('设置','Settings')}),
        leading:copy('返回','Back'),trailingLabel:copy('关闭','Close'),sections:[],bottomClearance:route ? 0 : 74};
    const category = ANDROID_SETTINGS_CATALOG.find(item => item.id === route);
    if (route === 'search') {
        actions['catalog:query'] = event => store().setSettingsCatalogQuery((event.text ?? '').slice(0, 100));
        model.title = copy('搜索设置','Search settings');
        model.sections.push({id:'catalog-input',layout:'input',placeholder:prompt,value:query,action:'catalog:query'});
        const hits = searchAndroidSettings(query, locale, t, caps, legacyGroups);
        if (hits.length) {
            model.sections.push({id:'catalog-results',layout:'rows',items:hits.map(hit => hit.item
                ? rowFor(hit.item,hit.breadcrumb)
                : row(hit.category.id,hit.title,'',()=>openCategory(hit.category.id)))});
        } else {
            model.sections.push({id:'catalog-empty',layout:'message',text:query.trim()
                ? copy('没有匹配的设置，试试其他关键词。','No matching settings. Try a different keyword.')
                : copy('例如：均衡器、歌词偏移、自动跳过','Try equalizer, lyric offset or auto-skip.')});
        }
    } else if (category) {
        model.title = catalogCopy(category.title, locale);
        model.sections.push({id:'catalog-category',layout:'rows',items:availableCatalogEntries(category,caps).map(item=>rowFor(item))});
    } else {
        actions['catalog:search'] = () => {
            store().setSettingsCatalogQuery('');
            store().pushSettingsDestination({catalogPage:'search'});
        };
        const find = (id: string) => ANDROID_SETTINGS_CATALOG.flatMap(category => availableCatalogEntries(category,caps)).find(item => item.id === id);
        const shortcuts = [find('effects'),find('stage-editor')].flatMap(item => item ? [rowFor(item)] : []);
        shortcuts.push(row('shortcut-playback',copy('播放设置','Playback settings'),'',()=>openCategory('playback-queue')));
        model.sections.push({id:'catalog-search-entry',layout:'input',placeholder:prompt,action:'catalog:search'});
        model.sections.push({id:'catalog-shortcuts',title:copy('常用功能','Shortcuts'),layout:'rows',items:shortcuts});
        const rearEntry = find('rear-entry');
        if (rearEntry) model.sections.push({id:'catalog-rear',layout:'rows',items:[rowFor(rearEntry)]});
        model.sections.push({id:'catalog-categories',title:copy('全部设置','All settings'),layout:'rows',items:ANDROID_SETTINGS_CATALOG.map(category =>
            row(category.id,catalogCopy(category.title,locale),catalogCopy(category.description,locale),()=>openCategory(category.id)))});
    }
    return { actions, model };
}
