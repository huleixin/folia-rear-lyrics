// @vitest-environment jsdom
import React, { act, createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { ANDROID_SETTINGS_CATALOG, availableCatalogEntries, getCategoryInlineScopes, resolveCatalogCategory, searchAndroidSettings } from '@/components/modal/settings/navigation/androidSettingsCatalog';
import { AndroidCategoryQuickAnchors } from '@/components/modal/settings/AndroidCategoryQuickAnchors';
import { useAndroidSettingsCatalog } from '@/components/modal/settings/navigation/useAndroidSettingsCatalog';
import { hasRearDisplayCapability } from '@/components/modal/settings/rearControlModel';
import { captureSemanticSettings } from '@/services/nativeSettingsSemantic';
import * as sleepService from '@/services/nativePlayerSleep';
import * as toolService from '@/services/nativeMinimalTools';
import { useAndroidLayoutSettingsStore } from '@/stores/useAndroidLayoutSettingsStore';
import { useSettingsModalStore } from '@/stores/useSettingsModalStore';
import { resolveSettingsOverlayBacking } from '@/utils/nativeShellState';

const labels: Record<string,string> = {
    'options.autoSkipUnplayable':'自动跳过无法播放的歌曲',
    'options.audioOutputSettings':'音频输出',
    'rearControl.keepAwake':'背屏常亮',
    'options.lyricsAutoRotate':'歌词界面自动旋转',
    'options.keepScreenOn':'歌词舞台屏幕常亮',
    'options.keepScreenOnDesc':'仅在歌词舞台显示时保持屏幕常亮。',
    'mobileSettings.immersiveTitle':'歌词舞台自动隐藏',
    'mobileSettings.immersiveDescription':'仅在歌词舞台闲置约3秒后隐藏控件和系统栏。',
    'options.minimalLyricsKeepOn':'极简歌词页常亮',
    'options.minimalLyricsKeepOnDesc':'仅在极简播放器歌词页停留时保持屏幕常亮。',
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

    it('leads with stage controls and adds hardware scopes only when supported', () => {
        const lyricsCat = ANDROID_SETTINGS_CATALOG.find(c => c.id === 'lyrics-stage')!;
        const minimalScopes = getCategoryInlineScopes(lyricsCat, {});
        expect(minimalScopes).not.toContain('rearLyricsQuick');
        expect(minimalScopes).not.toContain('colorOsLyrics');
        expect(minimalScopes).not.toContain('lyricsGroupSystem');
        expect(minimalScopes.slice(0, 2)).toEqual(['lyricsStageQuick', 'stageBehaviorQuick']);
        const supported = getCategoryInlineScopes(lyricsCat, { rear: true, lyricsOutput: true, colorOs: true });
        expect(supported.filter(scope => !minimalScopes.includes(scope))).toEqual([
            'rearLyricsQuick', 'externalLyricsQuick', 'lyricsGroupSystem', 'colorOsLyrics',
        ]);
        expect(supported.filter(scope => minimalScopes.includes(scope))).toEqual(minimalScopes);
    });

    it('splits system-support and about-updates cleanly with moved feedback/telemetry and stage behavior search hits', () => {
        const systemSupport = ANDROID_SETTINGS_CATALOG.find(c => c.id === 'system-support')!;
        const aboutUpdates = ANDROID_SETTINGS_CATALOG.find(c => c.id === 'about-updates')!;
        expect(systemSupport.inlineScopes).toEqual([
            'languageSettings',
            'androidPhoneFit',
            'mobilePlaybackHelp',
        ]);
        expect(aboutUpdates.inlineScopes).toEqual([
            'helpCurrentVersion',
            'helpUpdates',
            'helpReleaseNotes',
            'announcementsQuick',
            'helpAttribution',
            'helpDiagnostics',
            'performanceEntry',
            'helpAnonymousTelemetry',
            'helpVersion',
        ]);
        expect(find('系统与支持')).toContain('system-support');
        expect(find('关于与更新')).toContain('about-updates');
        expect(find('开源声明')).toContain('about');
        expect(find('匿名使用统计')).toContain('privacy');
        expect(find('诊断与反馈')).toContain('diagnostics');
        expect(find('公告中心')).toContain('announcements');
        const rotateHit = searchAndroidSettings('自动旋转', 'zh-CN', translate, {}, [])
            .find(hit => hit.item?.id === 'lyrics-auto-rotate');
        expect(rotateHit?.category.id).toBe('lyrics-stage');
        expect(rotateHit?.item?.target).toEqual({ subview: 'appearance', scopes: ['stageLyricsAutoRotateQuick'] });
        const stageKeepHits = searchAndroidSettings('歌词舞台屏幕常亮', 'zh-CN', translate, {}, []);
        expect(stageKeepHits.find(hit => hit.item?.id === 'keep-screen-on')?.category.id).toBe('lyrics-stage');
        expect(stageKeepHits.find(hit => hit.item?.id === 'keep-screen-on')?.item?.target).toEqual({ subview: 'appearance', scopes: ['stageKeepScreenOnQuick'] });
        const immersiveHits = searchAndroidSettings('歌词舞台自动隐藏', 'zh-CN', translate, {}, []);
        expect(immersiveHits.find(hit => hit.item?.id === 'immersive')?.category.id).toBe('lyrics-stage');
        expect(immersiveHits.find(hit => hit.item?.id === 'immersive')?.item?.target).toEqual({ subview: 'appearance', scopes: ['stageImmersiveQuick'] });
        const telemetryHits = searchAndroidSettings('匿名使用统计', 'zh-CN', translate, {}, []);
        expect(telemetryHits.find(hit => hit.item?.id === 'privacy')?.category.id).toBe('about-updates');
        expect(telemetryHits.find(hit => hit.item?.id === 'privacy')?.item?.target).toEqual({ subview: 'help', scopes: ['helpAnonymousTelemetry'] });
        const diagHits = searchAndroidSettings('问题反馈', 'zh-CN', translate, {}, []);
        expect(diagHits.find(hit => hit.item?.id === 'diagnostics')?.category.id).toBe('about-updates');
        expect(diagHits.find(hit => hit.item?.id === 'diagnostics')?.item?.target).toEqual({ subview: 'help', scopes: ['helpDiagnostics'] });
        const videoHits = searchAndroidSettings('视频层', 'zh-CN', translate, {}, []);
        expect(videoHits[0]?.category.id).toBe('lyrics-stage');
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
        expect(find('USB')).toEqual(['usb-audio', 'entitlements']);
        expect(find('Bit-Perfect')).toEqual(['usb-audio']);
        expect(find('当前播放声卡')).toEqual([]);
        expect(find('setSinkId')).toEqual([]);
        expect(find('歌词偏移')).toContain('lyric-offset');
        expect(find('冰川')).toContain('interface-theme');
        expect(find('归屿')).toContain('dock-style');
        expect(find('导航与播放器样式')).toContain('dock-style');
        expect(find('底栏样式')).toContain('dock-style');
        expect(find('极简歌词常亮')).toContain('minimal-lyrics-keep-on');
        expect(find('nothing-matches-123')).toEqual([]);
    });

    it('keeps hidden, unsupported and reserved entries out of search', () => {
        expect(find('洛雪')).toEqual([]);
        expect(find('卡密')).toEqual(['entitlements']);
        expect(find('背屏常亮',{rear:true})).toEqual([]);
        expect(find('背屏常亮',{rear:true,rearAwake:true})).toContain('rear-awake');
        expect(find('ColorOS')).toEqual([]);
        expect(find('ColorOS',{colorOs:true})).toContain('coloros');
    });

    it('finds the original style editor for Pro controls with no extra Pro settings route', () => {
        for (const query of ['舞台 Pro', '频谱联动', '节奏联动', '高级调节', 'stage pro']) {
            const match = searchAndroidSettings(query, 'zh-CN', translate, {}, []).find(hit => hit.item?.id === 'stage-editor');
            expect(match?.category.id).toBe('lyrics-stage');
            expect(match?.item?.target).toEqual({ subview: 'visualizer', visualizer:'visualizer', standalone:true });
        }
        expect(find('舞台 Pro')).not.toContain('stage-pro');
    });

    it('finds stage resource management under Lyrics & Stage instead of the membership page', () => {
        const hit = searchAndroidSettings('舞台资源', 'zh-CN', translate, {}, []).find(hit => hit.item?.id === 'stage-resources');
        expect(hit?.category.id).toBe('lyrics-stage');
        expect(hit?.item?.target).toEqual({ subview: 'appearance', scopes: ['stageResourcesQuick'] });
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

    it('pushes accounts above the category or search result and restores it on back', () => {
        const store = useSettingsModalStore.getState();
        store.openSettings('options');
        store.pushSettingsDestination({initialSubview:'general', catalogCategory:'sources-library', catalogScopes:['accountsQuick']});
        const category = resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState);
        store.pushSettingsDestination({initialSubview:'accounts'});
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toBe('settings:document:accounts');
        store.returnSettingsToIndex();
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState)).toEqual(category);
        expect(useSettingsModalStore.getState().settingsModalState.catalogCategory).toBe('sources-library');
        store.pushSettingsDestination({catalogPage:'search'});
        store.setSettingsCatalogQuery('account');
        store.pushSettingsDestination({initialSubview:'accounts'});
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toBe('settings:document:accounts');
        store.returnSettingsToIndex();
        expect(useSettingsModalStore.getState().settingsModalState).toMatchObject({catalogPage:'search',catalogQuery:'account'});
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

    it('keeps the stage behavior switches independent and opens announcements', async () => {
        const previousRotation = useAndroidLayoutSettingsStore.getState().lyricsAutoRotate;
        const storedRotation = localStorage.getItem('tingyu.lyrics.autoRotate');
        useAndroidLayoutSettingsStore.setState({
            lyricsAutoRotate: true,
            keepScreenOnEnabled: false,
            immersiveModeEnabled: false,
            minimalLyricsKeepOnEnabled: false,
        });
        const openAnnouncementCenter = vi.fn().mockResolvedValue({ opened: true });
        const getAnnouncementSummary = vi.fn().mockResolvedValue({ unreadCount: 2, totalCount: 5 });
        const win = window as unknown as {
            Capacitor?: { getPlatform?: () => string; Plugins?: Record<string, unknown> };
        };
        const prevCapacitor = win.Capacitor;
        win.Capacitor = {
            getPlatform: () => 'android',
            Plugins: { FoliaNative: { openAnnouncementCenter, getAnnouncementSummary } },
        };

        const host = document.createElement('div');
        document.body.append(host);
        const root = createRoot(host);
        try {
            await act(async () => {
                root.render(h(AndroidCategoryQuickAnchors, {
                    isDaylight: true,
                    settingsCardClass: 'bg-white',
                    toggleOffBackgroundClass: 'bg-zinc-200',
                    onOpenThemePark: () => {},
                }));
            });

            const anchors = [...host.querySelectorAll<HTMLElement>('[data-settings-anchor]')].map(el => el.dataset.settingsAnchor);
            expect(anchors.indexOf('stageBehaviorQuick')).toBeGreaterThan(-1);
            expect(anchors.indexOf('minimalLyricsKeepOnQuick')).toBeGreaterThan(anchors.indexOf('stageBehaviorQuick'));

            const stageKeepSwitch = host.querySelector<HTMLButtonElement>('[data-settings-anchor="stageKeepScreenOnQuick"] [role="switch"]')!;
            const stageControlsSelect = host.querySelector<HTMLButtonElement>('[data-settings-anchor="stageImmersiveQuick"] [role="combobox"]')!;
            const minimalKeepSwitch = host.querySelector<HTMLButtonElement>('[data-settings-anchor="minimalLyricsKeepOnQuick"] [role="switch"]')!;
            const turn = captureSemanticSettings(host, 'options:appearance', '歌词与舞台', ['stageLyricsAutoRotateQuick']);
            expect(turn.document.flow.nodes).toEqual([expect.objectContaining({ kind: 'switch', value: '1' })]);
            const [rotate] = turn.document.flow.nodes;
            vi.stubGlobal('PointerEvent', MouseEvent);
            try {
                act(() => { turn.actions[`set:${rotate.id}`]({ text: 'false', value: 0 }); });
            } finally {
                vi.unstubAllGlobals();
            }
            expect(useAndroidLayoutSettingsStore.getState().lyricsAutoRotate).toBe(false);
            expect(localStorage.getItem('tingyu.lyrics.autoRotate')).toBe('false');
            expect(useAndroidLayoutSettingsStore.getState().keepScreenOnEnabled).toBe(false);

            act(() => { stageKeepSwitch.click(); });
            expect(useAndroidLayoutSettingsStore.getState().keepScreenOnEnabled).toBe(true);
            expect(useAndroidLayoutSettingsStore.getState().immersiveModeEnabled).toBe(false);
            expect(useAndroidLayoutSettingsStore.getState().minimalLyricsKeepOnEnabled).toBe(false);

            act(() => { stageControlsSelect.click(); });
            const options = [...document.querySelectorAll<HTMLButtonElement>('[role="option"]')];
            expect(options).toHaveLength(2);
            act(() => { options[0].click(); });
            expect(useAndroidLayoutSettingsStore.getState().immersiveModeEnabled).toBe(true);
            expect(useAndroidLayoutSettingsStore.getState().minimalLyricsKeepOnEnabled).toBe(false);

            act(() => { minimalKeepSwitch.click(); });
            expect(useAndroidLayoutSettingsStore.getState().minimalLyricsKeepOnEnabled).toBe(true);

            const annButton = host.querySelector<HTMLButtonElement>('[data-settings-anchor="announcementsQuick"] button')!;
            await act(async () => { annButton.click(); });
            expect(openAnnouncementCenter).toHaveBeenCalledOnce();
        } finally {
            act(() => { root.unmount(); });
            host.remove();
            win.Capacitor = prevCapacitor;
            useAndroidLayoutSettingsStore.setState({ lyricsAutoRotate: previousRotation });
            if (storedRotation === null) localStorage.removeItem('tingyu.lyrics.autoRotate');
            else localStorage.setItem('tingyu.lyrics.autoRotate', storedRotation);
        }
    });
});
