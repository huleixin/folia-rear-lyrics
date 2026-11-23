// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ANDROID_SETTINGS_CATALOG, availableCatalogEntries, getCategoryInlineScopes, resolveCatalogCategory, searchAndroidSettings } from '@/components/modal/settings/navigation/androidSettingsCatalog';
import { useAndroidSettingsCatalog } from '@/components/modal/settings/navigation/useAndroidSettingsCatalog';
import { hasRearDisplayCapability } from '@/components/modal/settings/rearControlModel';
import { captureSemanticSettings } from '@/services/nativeSettingsSemantic';
import * as sleepService from '@/services/nativePlayerSleep';
import * as toolService from '@/services/nativeMinimalTools';
import { useSettingsModalStore } from '@/stores/useSettingsModalStore';
import { resolveSettingsOverlayBacking } from '@/utils/nativeShellState';

const labels: Record<string,string> = {
    'options.autoSkipUnplayable':'自动跳过无法播放的歌曲',
    'options.audioOutputSettings':'音频输出',
    'rearControl.keepAwake':'背屏常亮',
    'options.minimalLyricsKeepOn':'极简歌词页屏幕常亮',
};
const translate = (key:string) => labels[key] ?? key;
const find = (query:string, capabilities = {}) =>
    searchAndroidSettings(query,'zh-CN',translate,capabilities,[]).map(hit=>hit.item?.id ?? hit.category.id);

describe('Android settings catalogue', () => {
    it('has eight stable categories with flattened inline scopes and unique visible destinations', () => {
        expect(ANDROID_SETTINGS_CATALOG.map(category=>category.id)).toEqual([
            'playback-queue','audio','lyrics-stage','appearance-interaction','sources-library','storage-sync','system-support','about-updates',
        ]);
        const ids = ANDROID_SETTINGS_CATALOG.flatMap(category=>category.entries.flatMap(entry=>[entry.id,...(entry.controls?.map(control=>control.id)??[])]));
        expect(new Set(ids).size).toBe(ids.length);
        expect(ANDROID_SETTINGS_CATALOG.every(category=>availableCatalogEntries(category,{}).length>0)).toBe(true);
        expect(ANDROID_SETTINGS_CATALOG.every(category=>getCategoryInlineScopes(category,{}).length>0)).toBe(true);
        expect(resolveCatalogCategory('system-about')?.id).toBe('system-support');
    });

    it('orders lyrics-stage into four prioritized sections and gates hardware scopes properly', () => {
        const lyricsCat = ANDROID_SETTINGS_CATALOG.find(c => c.id === 'lyrics-stage')!;
        const minimalScopes = getCategoryInlineScopes(lyricsCat, {});
        expect(minimalScopes).not.toContain('rearLyricsQuick');
        expect(minimalScopes).not.toContain('colorOsLyrics');
        expect(minimalScopes).not.toContain('lyricsGroupSystem');
        expect(minimalScopes).toEqual([
            'lyricsGroupDisplay',
            'lyricsRenderer',
            'mobilePlayerDisplay',
            'lyricsGroupBasics',
            'lyrics',
            'lyricsGroupStageMinimal',
            'lyricsStageQuick',
            'randomStyleRange',
            'videoLayerSettings',
            'minimalLyricsKeepOnQuick',
        ]);

        expect(getCategoryInlineScopes(lyricsCat, { rear: true, lyricsOutput: true, colorOs: true })).toEqual([
            'lyricsGroupDisplay',
            'rearLyricsQuick',
            'externalLyricsQuick',
            'lyricsRenderer',
            'mobilePlayerDisplay',
            'lyricsGroupBasics',
            'lyrics',
            'lyricsGroupStageMinimal',
            'lyricsStageQuick',
            'randomStyleRange',
            'videoLayerSettings',
            'minimalLyricsKeepOnQuick',
            'lyricsGroupSystem',
            'colorOsLyrics',
        ]);
    });

    it('splits system-support and about-updates cleanly with all retained controls and search hits', () => {
        const systemSupport = ANDROID_SETTINGS_CATALOG.find(c => c.id === 'system-support')!;
        const aboutUpdates = ANDROID_SETTINGS_CATALOG.find(c => c.id === 'about-updates')!;
        expect(systemSupport.inlineScopes).toEqual([
            'languageSettings',
            'androidPhoneFit',
            'globalKeepScreenOn',
            'androidImmersive',
            'helpDiagnostics',
            'helpAnonymousTelemetry',
            'mobilePlaybackHelp',
        ]);
        expect(aboutUpdates.inlineScopes).toEqual([
            'helpCurrentVersion',
            'helpUpdates',
            'helpReleaseNotes',
            'announcementsQuick',
            'helpAttribution',
            'helpVersion',
        ]);
        expect(find('系统与支持')).toContain('system-support');
        expect(find('关于与更新')).toContain('about-updates');
        expect(find('开源声明')).toContain('about');
        expect(find('匿名使用统计')).toContain('privacy');
        expect(find('诊断与反馈')).toContain('diagnostics');
        expect(find('公告中心')).toContain('announcements');
    });

    it('opens flattened playback category directly from openPlaybackCatalog', () => {
        const store = useSettingsModalStore.getState();
        store.openPlaybackCatalog();
        const state = useSettingsModalStore.getState().settingsModalState;
        expect(state.catalogCategory).toBe('playback-queue');
        expect(state.initialSubview).toBe('playback');
        expect(state.catalogScopes).toEqual(expect.arrayContaining(['playbackStartup', 'queueSettings', 'transitionSettings', 'sleepTimerQuick']));
        expect(resolveSettingsOverlayBacking(state).pageTarget).toContain('settings:document:options:playback:');
        store.closeSettings();
    });

    it('finds categories and real controls by Chinese, aliases and pinyin', () => {
        expect(find('播放与队列')).toContain('playback-queue');
        expect(find('自动跳过')).toContain('queue-auto-skip');
        expect(find('EQ')).toContain('effects');
        expect(find('junhengqi')).toContain('effects');
        expect(find('USB')).toEqual(['output']);
        expect(find('歌词偏移')).toContain('lyric-offset');
        expect(find('冰川')).toContain('interface-theme');
        expect(find('极简歌词常亮')).toContain('minimal-lyrics-keep-on');
        expect(find('nothing-matches-123')).toEqual([]);
    });

    it('keeps hidden, unsupported and reserved entries out of search', () => {
        expect(find('洛雪')).toEqual([]);
        expect(find('卡密')).toEqual([]);
        expect(find('背屏常亮',{rear:true})).toEqual([]);
        expect(find('背屏常亮',{rear:true,rearAwake:true})).toContain('rear-awake');
        expect(find('ColorOS')).toEqual([]);
        expect(find('ColorOS',{colorOs:true})).toContain('coloros');
    });

    it('returns from a focused category control to the same search query and then to the index', () => {
        const store = useSettingsModalStore.getState();
        store.openSettings('options');
        store.pushSettingsDestination({catalogPage:'search'});
        store.setSettingsCatalogQuery('自动跳过');
        store.pushSettingsDestination({
            initialSubview:'playback',
            catalogCategory:'playback-queue',
            catalogScopes:['playbackStartup','queueSettings'],
            catalogFocusScope:'autoSkipUnplayable',
        });
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toContain('settings:document:options:playback:');
        store.returnSettingsToIndex();
        expect(useSettingsModalStore.getState().settingsModalState).toMatchObject({catalogPage:'search',catalogQuery:'自动跳过'});
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toBe('settings:catalog:search');
        store.returnSettingsToIndex();
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toBe('settings:index');
        store.closeSettings();
    });

    it('routes an account opened from catalogue search or category page to its existing native document', () => {
        const store = useSettingsModalStore.getState();
        store.openSettings('options');
        store.pushSettingsDestination({initialSubview:'general', catalogCategory:'sources-library', catalogScopes:['accountsQuick']});
        store.pushSettingsDestination({initialSubview:'accounts'});
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toBe('settings:document:accounts');
        store.returnSettingsToIndex();
        expect(useSettingsModalStore.getState().settingsModalState.catalogCategory).toBe('sources-library');
        store.closeSettings();
    });

    it('projects only the selected real controls, marks focus targets for highlighting, and invokes original persistence handlers', () => {
        const root = document.createElement('main');
        root.innerHTML = '<section data-settings-anchor="queue"><div data-settings-anchor="autoSkipUnplayable" data-settings-layout="row"><button role="switch" aria-checked="false" aria-label="Auto skip">Skip</button></div></section><section data-settings-anchor="other"><button>Other</button></section>';
        document.body.append(root);
        const change = vi.fn(() => localStorage.setItem('settings-fixture-autoskip','true'));
        root.querySelector('button')?.addEventListener('click', change);
        const snapshot = captureSemanticSettings(root, 'options:playback', 'Playback', ['queue'], 'Auto skip', 'autoSkipUnplayable');
        const nodes = snapshot.document.flow.nodes;
        expect(snapshot.document.flow.title).toBe('Auto skip');
        expect(nodes.map(node=>node.title)).toEqual(['Auto skip']);
        expect(JSON.stringify(snapshot.document.flow.layout)).toContain('"focus:');
        vi.stubGlobal('PointerEvent', MouseEvent);
        try { snapshot.actions[`set:${nodes[0].id}`]({text:'true',value:1}); }
        finally { vi.unstubAllGlobals(); }
        expect(change).toHaveBeenCalledOnce();
        expect(localStorage.getItem('settings-fixture-autoskip')).toBe('true');
        root.remove();
        localStorage.removeItem('settings-fixture-autoskip');
    });

    it('adapts 2x2 home shortcuts to rear-display capability without misclassifying unknown, disabled, or ColorOS states', () => {
        expect(hasRearDisplayCapability(null)).toBe(false);
        expect(hasRearDisplayCapability({ rearHardwareSupported: false, rearDisplayId: -1 })).toBe(false);
        expect(hasRearDisplayCapability({ rearHardwareSupported: true, enabled: false, active: false })).toBe(true);

        const sleepSpy = vi.spyOn(sleepService, 'openNativeSleepTimer').mockResolvedValue(true);
        const toolSpy = vi.spyOn(toolService, 'openNativeToolPage').mockResolvedValue(true);
        const store = useSettingsModalStore.getState();
        store.openSettings('options');
        const captured: { current: ReturnType<typeof useAndroidSettingsCatalog> | null } = { current: null };
        let rearCapableProp = false;
        const Probe = () => {
            captured.current = useAndroidSettingsCatalog(true, rearCapableProp, false, [], rearCapableProp);
            return null;
        };
        const host = document.createElement('div');
        const root = createRoot(host);

        // Non-rear / pending capability -> Plan B (Lyric stage, Equalizer & effects, Accounts, Sleep)
        act(() => { root.render(h(Probe)); });
        let shortcutsSection = captured.current?.model?.sections.find(section => section.id === 'catalog-shortcuts');
        expect(shortcutsSection?.layout).toBe('quickLinks');
        expect(shortcutsSection?.items?.map(item => item.id)).toEqual([
            'stage-editor',
            'effects',
            'accounts',
            'sleep',
        ]);
        expect(shortcutsSection?.items?.map(item => item.id)).not.toContain('shortcut-playback');
        expect(captured.current?.model?.sections.find(section => section.id === 'catalog-categories')?.items?.length).toBe(8);

        act(() => { captured.current?.actions['catalog:open:effects']?.({}); });
        expect(toolSpy).toHaveBeenCalledWith('effects');

        // Rear-capable device (including when rear lyrics toggle is turned off) -> Plan A
        rearCapableProp = true;
        act(() => { root.render(h(Probe)); });
        shortcutsSection = captured.current?.model?.sections.find(section => section.id === 'catalog-shortcuts');
        expect(shortcutsSection?.items?.map(item => item.id)).toEqual([
            'stage-editor',
            'rear-entry',
            'accounts',
            'sleep',
        ]);

        act(() => { captured.current?.actions['catalog:open:accounts']?.({}); });
        expect(useSettingsModalStore.getState().settingsModalState.initialSubview).toBe('accounts');
        act(() => { store.returnSettingsToIndex(); });

        act(() => { captured.current?.actions['catalog:open:sleep']?.({}); });
        expect(sleepSpy).toHaveBeenCalledOnce();

        act(() => { captured.current?.actions['catalog:open:rear-entry']?.({}); });
        expect(useSettingsModalStore.getState().settingsModalState.rearPage).toBe('control');

        act(() => { root.unmount(); });
        sleepSpy.mockRestore();
        toolSpy.mockRestore();
        store.closeSettings();
    });
});
