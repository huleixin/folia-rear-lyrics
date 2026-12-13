import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ANDROID_SETTINGS_CATALOG, LEGACY_CATEGORY_ALIASES, resolveCatalogCategory, getCategoryInlineScopes,
    type CatalogCapabilities } from '@/components/modal/settings/navigation/androidSettingsCatalog';
import { settingsRouteStack } from '@/services/settingsRouteStack';
import { resolveSettingsOverlayBacking } from '@/utils/nativeShellState';
import type { SettingsModalState, SettingsSubviewHistoryEntry } from '@/stores/useSettingsModalStore';

it('walks categories, scoped destinations, controls, shortcuts and search parents', () => {
    const caps: CatalogCapabilities = {rear:true,rearAwake:true,lyricsOutput:true,colorOs:true,localWatch:true,suiteChoice:true,bravais:true};
    const root = { initialTab:'options', initialSubview:null } as const;
    const search = { ...root, catalogPage:'search' };
    const key = (s: SettingsSubviewHistoryEntry) => resolveSettingsOverlayBacking({ ...s, isOpen:true }).pageTarget;
    const rows: string[][] = [];
    function visit(label: string, parents: SettingsSubviewHistoryEntry[], dest: SettingsSubviewHistoryEntry | string) {
        const base = parents.map(key);
        const target = typeof dest === 'string' ? dest : key(dest);
        if (typeof dest !== 'string') {
            const state: SettingsModalState = {...dest, isOpen:true, returnToIndex:true, subviewBackStack:parents};
            expect(settingsRouteStack(state, target)).toEqual([...base,target]);
            expect(resolveSettingsOverlayBacking(state,true).pageTarget).toBe(target);
        }
        rows.push([label,base.at(-1)!,target,String(base.length)]);
    }
    visit('搜索设置', [root], search);
    for (const [alias, canonical] of Object.entries(LEGACY_CATEGORY_ALIASES))
        expect(resolveCatalogCategory(alias)?.id).toBe(canonical);
    const categoryKeys = new Set<string>();
    for (const cat of ANDROID_SETTINGS_CATALOG) {
        const category = {...root, initialSubview:cat.primarySubview, catalogCategory:cat.id,
            catalogScopes:getCategoryInlineScopes(cat, caps)};
        categoryKeys.add(key(category));
        visit(cat.title[0], [root], category);
        visit(cat.title[0], [root,search], category);
        for (const entry of cat.entries.flatMap(e => [e,...(e.controls ?? [])])) {
            const t = entry.target;
            const name = typeof entry.label === 'string' ? entry.id : entry.label[0];
            const dest: SettingsSubviewHistoryEntry | string =
                'action' in t ? t.action === 'rear' ? {...root,rearPage:'control'}
                : t.action === 'rear-awake' ? {...root,rearPage:'advanced',catalogScopes:['rear-aod']}
                : ['sleep','quality','effects'].includes(t.action) ? 'panel:'+t.action
                : 'settings:native:'+(t.action === 'usb-audio' ? 'usbAudio' : t.action)
                : !t.standalone ? {...category,catalogFocusScope:t.scopes?.[0]}
                : {initialTab:t.subview === 'help' ? 'help':'options', initialSubview:t.subview==='help'?null:t.subview,
                    initialVisualizerSection:t.visualizer,catalogScopes:t.scopes,catalogFocusScope:t.scopes?.[0]};
            if (entry.search !== false) visit(name,[root,search],dest);
            if (['stage-editor','rear-entry','effects','accounts','sleep','entitlements'].includes(entry.id))
                visit(name,[root],dest);
            if ('action' in t || t.standalone) visit(name,[root,category],dest);
            else rows.push([name,key(category),'anchor:'+(t.scopes?.[0] ?? entry.id),'1']);
        }
    }
    expect(categoryKeys.size).toBe(ANDROID_SETTINGS_CATALOG.length);
    if (process.env.TY_ROUTE_EXPORT) writeFileSync(process.env.TY_ROUTE_EXPORT,
        JSON.stringify({ rows, aliases:LEGACY_CATEGORY_ALIASES }));
});
