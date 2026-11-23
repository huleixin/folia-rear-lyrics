// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { ANDROID_SETTINGS_CATALOG, availableCatalogEntries, searchAndroidSettings } from '@/components/modal/settings/navigation/androidSettingsCatalog';
import { captureSemanticSettings } from '@/services/nativeSettingsSemantic';
import { useSettingsModalStore } from '@/stores/useSettingsModalStore';
import { resolveSettingsOverlayBacking } from '@/utils/nativeShellState';

const labels: Record<string,string> = {
    'options.autoSkipUnplayable':'自动跳过无法播放的歌曲',
    'options.audioOutputSettings':'音频输出',
    'rearControl.keepAwake':'背屏常亮',
};
const translate = (key:string) => labels[key] ?? key;
const find = (query:string, capabilities = {}) =>
    searchAndroidSettings(query,'zh-CN',translate,capabilities,[]).map(hit=>hit.item?.id ?? hit.category.id);

describe('Android settings catalogue', () => {
    it('has seven stable categories and unique visible destinations', () => {
        expect(ANDROID_SETTINGS_CATALOG.map(category=>category.id)).toEqual([
            'playback-queue','audio','lyrics-stage','appearance-interaction','sources-library','storage-sync','system-about',
        ]);
        const ids = ANDROID_SETTINGS_CATALOG.flatMap(category=>category.entries.flatMap(entry=>[entry.id,...(entry.controls?.map(control=>control.id)??[])]));
        expect(new Set(ids).size).toBe(ids.length);
        expect(ANDROID_SETTINGS_CATALOG.every(category=>availableCatalogEntries(category,{}).length>0)).toBe(true);
    });

    it('finds categories and real controls by Chinese, aliases and pinyin', () => {
        expect(find('播放与队列')).toContain('playback-queue');
        expect(find('自动跳过')).toContain('queue-auto-skip');
        expect(find('EQ')).toContain('effects');
        expect(find('junhengqi')).toContain('effects');
        expect(find('USB')).toEqual(['output']);
        expect(find('歌词偏移')).toContain('lyric-offset');
        expect(find('冰川')).toContain('interface-theme');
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

    it('returns from a scoped control to the same search query and then to the index', () => {
        const store = useSettingsModalStore.getState();
        store.openSettings('options');
        store.pushSettingsDestination({catalogPage:'search'});
        store.setSettingsCatalogQuery('自动跳过');
        store.pushSettingsDestination({initialSubview:'playback',catalogScopes:['autoSkipUnplayable']});
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toContain('settings:document:options:playback:');
        store.returnSettingsToIndex();
        expect(useSettingsModalStore.getState().settingsModalState).toMatchObject({catalogPage:'search',catalogQuery:'自动跳过'});
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toBe('settings:catalog:search');
        store.returnSettingsToIndex();
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toBe('settings:index');
        store.closeSettings();
    });

    it('routes an account opened from catalogue search to its existing native document', () => {
        const store = useSettingsModalStore.getState();
        store.openSettings('options');
        store.pushSettingsDestination({catalogPage:'search'});
        store.pushSettingsDestination({initialSubview:'accounts'});
        expect(resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState).pageTarget).toBe('settings:document:accounts');
        store.closeSettings();
    });

    it('projects only the selected real control and invokes its original persistence handler', () => {
        const root = document.createElement('main');
        root.innerHTML = '<section data-settings-anchor="queue"><button role="switch" aria-checked="false" aria-label="Auto skip">Skip</button></section><section data-settings-anchor="other"><button>Other</button></section>';
        document.body.append(root);
        const change = vi.fn(() => localStorage.setItem('settings-fixture-autoskip','true'));
        root.querySelector('button')?.addEventListener('click', change);
        const snapshot = captureSemanticSettings(root, 'options:playback', 'Playback', ['queue'], 'Auto skip');
        const nodes = snapshot.document.flow.nodes;
        expect(snapshot.document.flow.title).toBe('Auto skip');
        expect(nodes.map(node=>node.title)).toEqual(['Auto skip']);
        vi.stubGlobal('PointerEvent', MouseEvent);
        try { snapshot.actions[`set:${nodes[0].id}`]({text:'true',value:1}); }
        finally { vi.unstubAllGlobals(); }
        expect(change).toHaveBeenCalledOnce();
        expect(localStorage.getItem('settings-fixture-autoskip')).toBe('true');
        root.remove();
        localStorage.removeItem('settings-fixture-autoskip');
    });
});
