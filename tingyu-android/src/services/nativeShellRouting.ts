import { currentRouteSource } from './mobileRouteCursor';
import { settingsRouteStack } from './settingsRouteStack';
import { navigationDiagnosticsEnabled, navigationMark, navigationSurface } from './navigationTiming';
import { performanceSurface } from './performanceSurfaces';
import { NATIVE_FIRST, nativePages } from './nativePages';
import { newChromeGeneration } from './nativeChrome';
import { useAppViewStore } from '../stores/useAppViewStore';
import { useSettingsModalStore } from '../stores/useSettingsModalStore';
import { useSearchNavigationStore } from '../stores/useSearchNavigationStore';
import { useCollectionNavigationStore } from '../stores/useCollectionNavigationStore';
import { useMobileLibraryStore } from '../stores/useMobileLibraryStore';
import { nativeShellRoute, nativeShellWebOverlay, resolveSettingsOverlayBacking, isTabletSettingsDualPane } from '../utils/nativeShellState';
import { collectionKey } from '../library/core/model/collectionIdentity';
import { useMotionSettingsStore, readReducedMotion, resolveReducedMotion } from '../stores/useMotionSettingsStore';
import { useAndroidLayoutSettingsStore } from '../stores/useAndroidLayoutSettingsStore';
import {currentPrimaryRequest,setNativeShellPublisher,scheduleNativeShellRoute,flushNativeShellRoute} from './nativeShellCommit';
import {awaitPlayerScene,cancelPlayerSceneWait,canPublishNativeStage} from '../utils/nativeStageCommit';
import { usePlayerViewModeStore } from '../stores/usePlayerViewModeStore';
import { composeMinimalOwnsSurface } from './nativeMinimalPlayer';
import { installNativeMotionPreferences } from './nativeMotionPreferences';
import { dispatchSettingsSplitAction } from '../components/modal/settings/settingsSplitNavigation';

// src/services/nativeShellRouting.ts
// The native shell owns its UI from process start; JS only supplies destinations and data.
let installed=false;
export function installNativeShellRouting() {
    if(!NATIVE_FIRST||installed)return;installed=true;
    document.documentElement.dataset.nativeShellRouting='true';
    void installNativeMotionPreferences().catch(error => console.warn('[NativeShell] Motion preference unavailable', error));
    void nativePages.addListener('pageAction', event => {
        if (event.id !== 'settings') return;
        if (event.action === '__splitSelect' && event.text) {
            if (dispatchSettingsSplitAction(event.text)) {
                flushNativeShellRoute();
            }
        }
    }).catch(error => console.warn('[NativeShell] Settings split listener unavailable', error));
    const generation=newChromeGeneration();let revision=0,last='',lastRoute='',navigationRevision=0;
    let stageCovered = false;
    let lastStageVisible = false;
    let readyVisit: object | undefined;
    const publish=()=>{
        const preparingAt = navigationDiagnosticsEnabled() ? performance.now() : undefined;
        const view=useAppViewStore.getState(),settingsState=useSettingsModalStore.getState(),settings=settingsState.settingsModalState;
        const stack=useCollectionNavigationStore.getState().snapshot?.stack;
        const mobileLib=useMobileLibraryStore.getState();
        const hasStack=!!stack?.length;
        const localMusicSubpage=!hasStack&&mobileLib.localMusicOpen;
        const search=useSearchNavigationStore.getState().isSearchOpen,collection=hasStack||localMusicSubpage;
        const dualPane = isTabletSettingsDualPane();
        const settingsBacking=resolveSettingsOverlayBacking(settings, dualPane);
        const index=settingsBacking.settingsIndex;
        const settingsRoot=settingsBacking.settingsOwnsRoute&&!settingsState.isSubSettingsViewOpen;
        const {route,selectedTab}=nativeShellRoute({settingsOpen:settingsBacking.settingsOwnsRoute,settingsIndex:index,searchOpen:search,
            collectionOpen:collection,view:view.view,libraryPage:mobileLib.page});
        if(route==='stage'&&!canPublishNativeStage(route,document.querySelector('[data-folia-app-shell]'),composeMinimalOwnsSurface()))return;
        // Ownership follows the route, not a document flag removed during React cleanup.
        // Settings portals are captured into the same native document.
        // 设置弹窗本体不计入（第 12 轮）：关闭后退场动画还会把标记留在 DOM 上一两百毫秒，
        // 不排除的话路由会先发一帧 webOverlay=true 的 stage，极简页/舞台要多黑一拍才回来。
        const accountsQrOpen = settings.isOpen && settings.initialSubview === 'accounts' && accountQrActive;
        const perfCheckOpen = Boolean(settings.isOpen && document.querySelector('[data-native-perf-check="true"]'));
        const overlay = settings.isOpen
            ? (perfCheckOpen ? 'blocking' : 'none')
            : nativeShellWebOverlay([...document.querySelectorAll<HTMLElement>('[data-folia-keyboard-window="true"]')]
                .filter(node=>!node.closest('[data-folia-settings-overlay]')));
        const webOverlay = overlay !== 'none';
        const webSheetOverlay = overlay === 'sheet';
        const pageTarget=route==='settings'?settingsBacking.pageTarget:
            route==='collection'?(hasStack?`collection:${stack?.at(-1)?.type==='artist'?'artist:':''}${collectionKey(stack?.at(-1))}`:'collection:local-music'):'';
        // Navigation follows the exact store destination, even while React replaces an old editor.
        const entryKey=pageTarget;
        const editor=settings.isOpen ? settings.initialSubview : null;
        const settingsStack=route==='settings' && !dualPane ? settingsRouteStack(settings,pageTarget) : undefined;
        const reducedMotion=readReducedMotion('uiMicroMotion');
        const playerView=usePlayerViewModeStore.getState();
        const playerPresentation=playerView.mode;
        // Preference stays minimal during a temporary stage visit. Publish the actual surface separately.
        const stageVisible=playerView.mode==='stage'||playerView.stageReady&&(playerView.detour||playerView.stageTransition==='to-minimal');
        const returning = route === 'stage' && stageVisible && stageCovered && settings.origin?.view === 'player';
        const restoreEditor = () => {
            if (useSettingsModalStore.getState().settingsModalState !== settings ||
                useAppViewStore.getState().view !== 'player') return;
            document.documentElement.dataset.nativeRoute = 'settings';
            useSettingsModalStore.setState({ settingsModalState: {...settings, isOpen:true}, isSubSettingsViewOpen:true });
            void nativePages.statusMessage({visible:true,type:'error',text:'舞台尚未就绪，请再次返回重试'}).catch(() => {});
        };
        if (returning && readyVisit !== settings) {
            // Restore CSS and resume the real renderer beneath the opaque native page.
            // A committed preview or an unmounted lazy placeholder cannot authorize a pop.
            document.documentElement.dataset.nativeRoute = 'stage';
            awaitPlayerScene(settings, ok => {
                if (useSettingsModalStore.getState().settingsModalState !== settings) return;
                if (!ok) { restoreEditor(); return; }
                readyVisit = settings;
                flushNativeShellRoute();
            });
            return;
        }
        cancelPlayerSceneWait();
        if (route === 'settings') stageCovered ||= lastStageVisible;
        else stageCovered = false;
        lastStageVisible = route === 'stage' && stageVisible;
        const stageDisplayActive=route==='stage'&&stageVisible&&playerView.stageTransition!=='to-minimal'&&!webOverlay&&!view.isPanelOpen;
        // 集合详情（非歌手）按页面层级判定：route==='collection' 即栈内有集合页。
        // 歌手页维持自身产品规则（全隐藏，与 WebView data-artist-detail 一致）。
        const collectionDetail=route==='collection';
        const historyState=currentRouteSource().state as {playerSession?:string;collection?:{origin?:string}|null}|null;
        const playerSession=historyState?.playerSession??'';
        const collectionOrigin=historyState?.collection?.origin??'';
        const routeKey=JSON.stringify({route,selectedTab,pageTarget,entryKey,settingsRoot,settingsStack,playerSession});
        if(routeKey!==lastRoute){lastRoute=routeKey;document.documentElement.dataset.nativeNavigation=`${generation}:${++navigationRevision}`;document.dispatchEvent(new Event('tingyu-native-navigation'));}
        const navigation=document.documentElement.dataset.nativeNavigation??'';
        const minimalPage=playerView.page;
        // 「极简歌词页常亮」的开关值随 shell 包下发；页面状态由宿主自己判断。
        const {lyricsAutoRotate,minimalLyricsKeepOnEnabled:minimalLyricsKeepOn}=useAndroidLayoutSettingsStore.getState();
        const primaryRequest = currentPrimaryRequest();
        const key=JSON.stringify({route,webOverlay,webSheetOverlay,editor,accountsQrOpen,perfCheckOpen,selectedTab,pageTarget,entryKey,settingsRoot,settingsStack,reducedMotion,collectionDetail,collectionOrigin,playerSession,playerPresentation,stageVisible,stageDisplayActive,minimalPage,minimalLyricsKeepOn,lyricsAutoRotate});if(key===last && !primaryRequest)return;last=key;
        navigationMark('route-publish');
        const sent=++revision;
        const [performanceId,performanceRenderer] = performanceSurface({
            route, tab:selectedTab, target:pageTarget, collection:localMusicSubpage?'local':stack?.at(-1)?.type,
            stage:stageVisible, accounts:settings.isOpen&&settings.initialSubview==='accounts', qr:accountsQrOpen,
            perfCheck:perfCheckOpen, editor, overlay,
        });
        navigationSurface(performanceId);
        const leavingStage=document.documentElement.dataset.nativeRoute==='stage'&&route!=='stage';
        if(!leavingStage)document.documentElement.dataset.nativeRoute=route;
        const bridgeStarted = navigationDiagnosticsEnabled() ? performance.timeOrigin + performance.now() : undefined;
        const preparationMs = preparingAt === undefined ? undefined : performance.now() - preparingAt;
        const packet = {primaryRequest,generation,revision:sent,route,webOverlay,webSheetOverlay,selectedTab,pageTarget,entryKey,settingsRoot,settingsStack,reducedMotion,navigation,collectionDetail,collectionOrigin,playerSession,playerPresentation,stageVisible,stageDisplayActive,minimalPage,minimalLyricsKeepOn,lyricsAutoRotate,performanceId,performanceRenderer};
        void nativePages.shell(bridgeStarted === undefined ? packet : {...packet, performanceTrace:true}).then(trace=>{
            const ack=trace||undefined;
            if (returning && sent === revision && ack?.committed === false && !ack.superseded) restoreEditor();
            const superseded=sent!==revision||ack?.superseded===true||ack?.committed===false;
            if(bridgeStarted!==undefined)navigationMark('shell-bridge-round-trip',bridgeStarted,undefined,{
                correlationId:`${generation}:${sent}`, surface:performanceId, renderer:performanceRenderer, trace, preparationMs,
                superseded,
            });
            // Old native implementations returned no disposition. Keep that
            // compatibility, but a retired/uncommitted acknowledgement cannot
            // move the Web ownership marker to its abandoned destination.
            if(!superseded)document.documentElement.dataset.nativeRoute=route;
        }).catch(error=>console.warn('[NativeShell] Route update failed',error));
    };
    setNativeShellPublisher(publish);
    useAppViewStore.subscribe((state, previous) => {
        if (state.view !== previous.view || state.isPanelOpen !== previous.isPanelOpen) scheduleNativeShellRoute();
    });
    useSettingsModalStore.subscribe((state, previous) => {
        if (state.settingsModalState !== previous.settingsModalState
            || state.isSubSettingsViewOpen !== previous.isSubSettingsViewOpen) scheduleNativeShellRoute();
    });
    useCollectionNavigationStore.subscribe((state, previous) => {
        if (state.snapshot !== previous.snapshot) scheduleNativeShellRoute();
    });
    useMobileLibraryStore.subscribe((state, previous) => {
        if (state.page !== previous.page || state.localMusicOpen !== previous.localMusicOpen) scheduleNativeShellRoute();
    });
    useMotionSettingsStore.subscribe((state, previous) => {
        if (resolveReducedMotion(state,'uiMicroMotion') !== resolveReducedMotion(previous,'uiMicroMotion')) scheduleNativeShellRoute();
    });
    usePlayerViewModeStore.subscribe((state, previous) => {
        if (state.mode !== previous.mode || state.page !== previous.page || state.detour !== previous.detour
            || state.stageReady !== previous.stageReady || state.stageTransition !== previous.stageTransition) scheduleNativeShellRoute();
    });
    useAndroidLayoutSettingsStore.subscribe((state, previous) => {
        if (state.lyricsAutoRotate !== previous.lyricsAutoRotate
            || state.minimalLyricsKeepOnEnabled !== previous.minimalLyricsKeepOnEnabled) scheduleNativeShellRoute();
    });
    useSearchNavigationStore.subscribe((state, previous) => {
        if (state.isSearchOpen !== previous.isSearchOpen) scheduleNativeShellRoute();
    });
    const observer=new MutationObserver(records=>{if(records.some(record=>record.type==='attributes'
        ? record.target instanceof Element&&record.oldValue!==record.target.getAttribute(record.attributeName??'')
        : [...record.addedNodes,...record.removedNodes].some(node=>node instanceof Element&&
        (node.matches('[data-folia-keyboard-window]')||node.querySelector('[data-folia-keyboard-window]')))))scheduleNativeShellRoute()});
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeOldValue:true,attributeFilter:['data-folia-keyboard-window','data-native-page','data-native-chrome-overlay']});
    window.addEventListener('resize', scheduleNativeShellRoute);
    publish();
}

let accountQrActive = false;
export function setAccountQrActive(active: boolean) {
    if (accountQrActive === active) return;
    accountQrActive = active;
    scheduleNativeShellRoute();
}
