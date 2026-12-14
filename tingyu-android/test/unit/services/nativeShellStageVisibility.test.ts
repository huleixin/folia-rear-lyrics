// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { useAppViewStore } from '@/stores/useAppViewStore';
import { usePlayerViewModeStore } from '@/stores/usePlayerViewModeStore';
import { installNativeShellRouting } from '@/services/nativeShellRouting';
import { flushNativeShellRoute } from '@/services/nativeShellCommit';
import { nativeShellWebOverlay } from '@/utils/nativeShellState';

// test/unit/services/nativeShellStageVisibility.test.ts
const bridge=vi.hoisted(()=>({shell:vi.fn(),settings:{isSubSettingsViewOpen:false,settingsModalState:{isOpen:false,initialTab:'options',initialSubview:''}}}));
const observers:MutationObserver[]=[];
afterEach(()=>{observers.forEach(observer=>observer.disconnect());vi.unstubAllGlobals()});
vi.mock('@/services/nativePages',()=>({NATIVE_FIRST:true,nativePages:{shell:bridge.shell,addListener:async()=>({remove:async()=>{}})}}));
vi.mock('@/services/nativeMotionPreferences',()=>({installNativeMotionPreferences:async()=>{}}));
vi.mock('@/services/nativeChrome',()=>({newChromeGeneration:()=>77}));
vi.mock('@/services/nativeMinimalPlayer',()=>({composeMinimalOwnsSurface:()=>true}));
vi.mock('@/services/navigationTiming',()=>({
    navigationMark:()=>{}, navigationSurface:()=>{}, navigationDiagnosticsEnabled:()=>false,
}));
vi.mock('@/stores/useSettingsModalStore',()=>({useSettingsModalStore:{getState:()=>bridge.settings,subscribe:()=>()=>{}}}));
vi.mock('@/stores/useSearchNavigationStore',()=>({useSearchNavigationStore:{getState:()=>({isSearchOpen:false}),subscribe:()=>()=>{}}}));
vi.mock('@/stores/useCollectionNavigationStore',()=>({useCollectionNavigationStore:{getState:()=>({}),subscribe:()=>()=>{}}}));
vi.mock('@/stores/useMobileLibraryStore',()=>({useMobileLibraryStore:{getState:()=>({page:'home'}),subscribe:()=>()=>{}}}));
vi.mock('@/stores/useMotionSettingsStore',()=>({useMotionSettingsStore:{subscribe:()=>()=>{}},readReducedMotion:()=>false}));
vi.mock('@/stores/useAndroidLayoutSettingsStore',()=>({useAndroidLayoutSettingsStore:{getState:()=>({minimalLyricsKeepOnEnabled:false}),subscribe:()=>()=>{}}}));
vi.mock('@/components/modal/settings/navigation/settingsLastSection',()=>({resolveInitialSettingsSection:({initialSubview}:{initialSubview:string})=>initialSubview}));
vi.mock('@/components/modal/settings/rearControlModel',()=>({rearPageKey:(key:string)=>key}));

it('publishes the real stage for both entries and keeps route ownership until the latest native draw reply',async()=>{
    const Observer=globalThis.MutationObserver;
    vi.stubGlobal('MutationObserver',class extends Observer {
        constructor(callback:MutationCallback){super(callback);observers.push(this)}
    });
    const replies:Array<(result?:{committed?:boolean;superseded?:boolean})=>void>=[];
    bridge.shell.mockImplementation(()=>new Promise<{committed?:boolean;superseded?:boolean}|undefined>(resolve=>replies.push(resolve)));
    document.body.innerHTML='<main data-folia-app-shell data-folia-player-view="true" data-folia-player-presentation="minimal"></main>';
    useAppViewStore.setState({view:'player'});
    usePlayerViewModeStore.getState().setMode('minimal');
    installNativeShellRouting();
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({route:'stage',playerPresentation:'minimal',stageVisible:false,stageDisplayActive:false});
    usePlayerViewModeStore.getState().openStage();flushNativeShellRoute();
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({stageVisible:false,stageDisplayActive:false});
    usePlayerViewModeStore.getState().stageSurfaceReady(usePlayerViewModeStore.getState().stageTransitionId);flushNativeShellRoute();
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({route:'stage',playerPresentation:'minimal',stageVisible:true,stageDisplayActive:true});
    usePlayerViewModeStore.getState().endStageTransition();flushNativeShellRoute();
    expect(usePlayerViewModeStore.getState().mode).toBe('minimal');
    for(const section of ['appearance','playback']) {
        bridge.settings.settingsModalState={isOpen:true,initialTab:'options',initialSubview:section};
        flushNativeShellRoute();
        expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({route:'settings',stageVisible:true,stageDisplayActive:false});
        expect(document.documentElement.dataset.nativeRoute).toBe('stage');
    }
    replies.at(-2)!();await Promise.resolve();
    expect(document.documentElement.dataset.nativeRoute).toBe('stage');
    replies.at(-1)!({committed:false,superseded:true});await Promise.resolve();
    expect(document.documentElement.dataset.nativeRoute).toBe('stage');
    bridge.settings.settingsModalState={isOpen:true,initialTab:'options',initialSubview:'general'};
    flushNativeShellRoute();
    replies.at(-1)!({committed:true});await Promise.resolve();
    expect(document.documentElement.dataset.nativeRoute).toBe('settings');
    bridge.settings.settingsModalState.isOpen=false;
    usePlayerViewModeStore.getState().setMode('stage');flushNativeShellRoute();
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({route:'stage',playerPresentation:'stage',stageVisible:true,stageDisplayActive:true});
    usePlayerViewModeStore.getState().setMode('minimal');flushNativeShellRoute();
    usePlayerViewModeStore.getState().openStage();flushNativeShellRoute();
    usePlayerViewModeStore.getState().stageSurfaceReady(usePlayerViewModeStore.getState().stageTransitionId);flushNativeShellRoute();
    usePlayerViewModeStore.getState().closeStage();flushNativeShellRoute();
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({stageVisible:true,stageDisplayActive:false});
    usePlayerViewModeStore.getState().endStageTransition();flushNativeShellRoute();
    expect(bridge.shell.mock.lastCall?.[0].stageVisible).toBe(false);

    useAppViewStore.setState({ view: 'home' });
    const sheet = document.body.appendChild(document.createElement('div'));
    sheet.dataset.foliaKeyboardWindow = 'true';
    sheet.dataset.nativeChromeOverlay = 'sheet';
    flushNativeShellRoute();
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({ route: 'home', webOverlay: true, webSheetOverlay: true });
    sheet.dataset.closing = 'true';
    const calls = bridge.shell.mock.calls.length;
    flushNativeShellRoute();
    expect(bridge.shell).toHaveBeenCalledTimes(calls);
    sheet.remove();
    flushNativeShellRoute();
    expect(bridge.shell.mock.lastCall?.[0]).toMatchObject({ route: 'home', webOverlay: false, webSheetOverlay: false });
    await Promise.resolve();
    await Promise.resolve();
    const query = vi.spyOn(document, 'querySelectorAll');
    const routeQueries = () => query.mock.calls.filter(([selector])=>selector.includes('data-folia-keyboard-window'));
    for (let i=0; i<8; i++) {
        useAppViewStore.setState({isHomeFullyHidden:i%2===0});
        await Promise.resolve();
    }
    expect(routeQueries()).toHaveLength(0);
    useAppViewStore.setState({isPanelOpen:!useAppViewStore.getState().isPanelOpen});
    await Promise.resolve();
    expect(routeQueries()).toHaveLength(1);
    query.mockRestore();
});
it('keeps a closing web sheet classified until removal, with full-screen overlays taking precedence', () => {
    const sheet = document.createElement('div');
    sheet.dataset.nativeChromeOverlay = 'sheet';
    sheet.dataset.closing = 'true';
    const ignored = document.createElement('div');
    ignored.dataset.nativePage = 'true';
    const fullScreen = document.createElement('div');
    expect(nativeShellWebOverlay([ignored, sheet])).toBe('sheet');
    expect(nativeShellWebOverlay([sheet, fullScreen])).toBe('blocking');
    expect(nativeShellWebOverlay([ignored])).toBe('none');
});
