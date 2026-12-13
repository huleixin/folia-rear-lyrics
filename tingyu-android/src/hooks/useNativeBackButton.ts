import { useEffect, useRef } from 'react';
import { installNativeBackPolicy, hasNativeBackOverlay } from '../utils/nativeBackPolicy';
import { getModalBackDepth, runTopModalBack } from '../services/modalBackStack';
import { useAppViewStore } from '../stores/useAppViewStore';
import { useCollectionNavigationStore } from '../stores/useCollectionNavigationStore';
import { useMobileLibraryStore } from '../stores/useMobileLibraryStore';
import { usePlayerViewModeStore } from '../stores/usePlayerViewModeStore';
import { useSearchNavigationStore } from '../stores/useSearchNavigationStore';
import { useSettingsModalStore } from '../stores/useSettingsModalStore';

type NativeBackPlugin = {
    addListener: (
        eventName: string,
        listener: (event?: { eventId?: number; overlayOnly?: boolean }) => void,
    ) => Promise<{ remove: () => Promise<void> }> | { remove: () => Promise<void> };
    exitApp: () => Promise<unknown>;
    setBackHandlerState?: (state: { handledInWeb: boolean; overlayInWeb: boolean; revision: number }) => Promise<unknown>;
    moveTaskToBack?: () => Promise<unknown>;
    recordRuntimeDiagnostic?: (payload: {
        source: string;
        thread: string;
        type: string;
        message: string;
        stack: string;
    }) => Promise<unknown>;
};

const getPlugin = (): NativeBackPlugin | null => {
    if (typeof window === 'undefined') return null;
    const capacitor = (window as unknown as {
        Capacitor?: {
            getPlatform?: () => string;
            Plugins?: { FoliaNative?: NativeBackPlugin };
        };
    }).Capacitor;
    if (capacitor?.getPlatform?.() !== 'android') return null;
    const plugin = capacitor.Plugins?.FoliaNative;
    return plugin && typeof plugin.addListener === 'function' && typeof plugin.exitApp === 'function'
        ? plugin
        : null;
};

export type NativeBackOutcome = 'handled' | 'background' | 'exit';

/**
 * 返回键到底做什么。抽成纯函数是为了能直接测「无层可关时不再直接退出」这条策略。
 *
 * 有层消费：什么都不做（面板 / 设置子页 / 弹窗自己关掉）。
 * 没人消费：退到后台，让前台播放服务继续跑。以前这里直接 `exitApp()`，结束 Activity 会连带收掉
 * WebView 与播放服务，用户看到的就是「退出应用就自动暂停播放」。老桥没有 moveTaskToBack 时
 * 退回原来的退出行为，避免按返回键完全没反应。
 */
type NativeBackDispatch = 'modal' | 'overlay-gone' | 'escape' | 'overlay-blocked' | 'navigation' | 'unhandled';
/** Keep diagnostics bounded and categorical: neither route content nor account/track/query text. */
const backState = () => {
    const app=useAppViewStore.getState();
    const settings=useSettingsModalStore.getState().settingsModalState;
    const player=usePlayerViewModeStore.getState();
    const library=useMobileLibraryStore.getState();
    const count=(n:number)=>Math.min(999,Math.max(0,n));
    const view=app.view==='player'?'player':app.view==='lattice'?'lattice':'home';
    return {
        view,
        stage:view==='player'&&player.mode==='stage',
        detour:view==='player'&&Boolean(player.detour),
        panel:Boolean(app.isPanelOpen),
        settings:Boolean(settings.isOpen),
        settingsDepth:settings.isOpen?count(settings.subviewBackStack?.length??0):0,
        collectionDepth:count(useCollectionNavigationStore.getState().snapshot?.stack.length??0),
        search:Boolean(useSearchNavigationStore.getState().isSearchOpen),
        library:library.page==='library',
        local:Boolean(library.localMusicOpen),
        modalDepth:count(getModalBackDepth()),
        domOverlay:hasNativeBackOverlay(),
    };
};
type BackState = ReturnType<typeof backState>;
const recordBack = (plugin:Pick<NativeBackPlugin,'recordRuntimeDiagnostic'>,type:string,details:Record<string,unknown>) => {
    // Back must proceed even if the diagnostic bridge is missing or rejects.
    try {
        void plugin.recordRuntimeDiagnostic?.({source:'activity-lifecycle',thread:'webview',type,message:JSON.stringify(details),stack:''}).catch(()=>undefined);
    } catch { /* diagnostics are never the owner of navigation */ }
};

export const applyNativeBackPress = (
    plugin: Pick<NativeBackPlugin, 'exitApp' | 'moveTaskToBack' | 'recordRuntimeDiagnostic'>,
    handled: boolean,
    trace?: { eventId: number; overlayOnly: boolean; dispatch: NativeBackDispatch; before: BackState; after: BackState },
): NativeBackOutcome => {
    if (handled) {
        recordBack(plugin,'back-handled',{...trace,result:'handled'});
        return 'handled';
    }

    const canMoveToBackground = typeof plugin.moveTaskToBack === 'function';
    recordBack(plugin,'back-to-background',{...trace,result:canMoveToBackground?'background':'exit'});
    const action = canMoveToBackground ? plugin.moveTaskToBack!() : plugin.exitApp();
    void action.catch(() => undefined);
    return canMoveToBackground ? 'background' : 'exit';
};

/**
 * Routes the Android hardware Back through the same keyboard handling the app already uses for
 * Escape. Dialogs and nested settings views close themselves there; when no layer consumes the
 * event the app moves to the background instead of exiting, so playback keeps running.
 */
const dispatchNativeBackDetailed = (navigateBack?: () => boolean, overlayOnly = false): NativeBackDispatch => {
    // 最上层的模态弹窗优先消费返回：它自己就是"这一层页面的返回目标"。
    // 不先问它的话，合成的 Escape 会被底层设置页的 keydown 处理器抢走（68599/68600）。
    if (runTopModalBack()) return 'modal';
    const blocking = hasNativeBackOverlay();
    // Native already assigned this commit to a Web overlay. If it closed before
    // the bridge delivered Back, do not send Escape to the underlying stage.
    if (overlayOnly && !blocking) return 'overlay-gone';
    const event = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
    // Dispatch from the DOM so document-capture dialogs also receive the event.
    const target = document.activeElement?.isConnected ? document.activeElement : document.body;
    const consumed = !target.dispatchEvent(event) || event.defaultPrevented;
    return consumed?'escape':blocking?'overlay-blocked':navigateBack?.()?'navigation':'unhandled';
};

export const dispatchNativeBack=(navigateBack?:()=>boolean,overlayOnly=false):boolean=>
    dispatchNativeBackDetailed(navigateBack,overlayOnly)!=='unhandled';

export const useNativeBackButton = (navigateBack?: () => boolean, canNavigateBack?: () => boolean): void => {
    const navigateRef = useRef(navigateBack);
    navigateRef.current = navigateBack;
    const canNavigateRef = useRef(canNavigateBack);
    canNavigateRef.current = canNavigateBack;
    useEffect(() => {
        const plugin = getPlugin();
        if (!plugin) return;

        const removePolicy = canNavigateRef.current
            ? installNativeBackPolicy(plugin, () => canNavigateRef.current?.() ?? true) : () => {};
        let disposed = false;
        let lastEventId=0;
        let listenerHandle: { remove: () => Promise<void> } | { remove: () => void } | null = null;
        const registered = plugin.addListener('backButton', event => {
            if (disposed) return;
            // Use the existing ID contract for correlation and dedup. Unknown/legacy ID is zero.
            const eventId=Number.isSafeInteger(event?.eventId)&&Number(event?.eventId)>0?Number(event?.eventId):0;
            const overlayOnly=event?.overlayOnly===true;
            if(eventId&&eventId<=lastEventId){
                recordBack(plugin,'back-web-duplicate',{eventId,lastEventId,overlayOnly,result:'duplicate'});
                return;
            }
            if(eventId)lastEventId=eventId;
            const before=backState();
            recordBack(plugin,'back-web-received',{eventId,overlayOnly,before});
            const dispatch=dispatchNativeBackDetailed(()=>navigateRef.current?.()??false,overlayOnly);
            applyNativeBackPress(plugin,dispatch!=='unhandled',{eventId,overlayOnly,dispatch,before,after:backState()});
        });

        Promise.resolve(registered)
            .then(handle => {
                if (disposed) {
                    void handle.remove();
                    return;
                }
                listenerHandle = handle;
            })
            .catch(() => undefined);

        return () => {
            disposed = true;
            removePolicy();
            if (listenerHandle) void listenerHandle.remove();
        };
    }, []);
};
