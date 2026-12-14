import { useLayoutEffect,useMemo,useState,type RefObject } from 'react';
import { isVisualOnlyStyleMutation } from '../utils/nativeSettingsMutations';
import { NATIVE_FIRST } from '../services/nativePages';
import { captureSemanticSettings, settingsPortalSelector } from '../services/nativeSettingsSemantic';
import { clearSemanticPreviews } from '../services/settingsSemanticPreview';
import { useNativePage } from './useNativePage';
import type { NativeSettingsDocument, NativeSettingsFlow } from '../types/nativeSettingsDocument';
import type { PageActions } from '../types/nativePages';
import { flushNativeShellRoute } from '../services/nativeShellCommit';
import { dispatchSettingsSplitAction } from '../components/modal/settings/settingsSplitNavigation';
import { useSettingsModalStore } from '../stores/useSettingsModalStore';
import { resolveSettingsOverlayBacking,isTabletSettingsDualPane } from '../utils/nativeShellState';
import { equalNativeData } from '../utils/nativePacketData';
import { navigationDetail, navigationDiagnosticsEnabled, recordPerformanceWork } from '../services/navigationTiming';

const baseActions: PageActions = {
    __splitSelect: event => { if (event?.text) dispatchSettingsSplitAction(event.text); },
    close: () => useSettingsModalStore.getState().closeSettings(),
};
const observedPortal = settingsPortalSelector + ',[data-folia-keyboard-window],[role="listbox"],[role="dialog"]';

function nodeListMatches(nodes: NodeList, selector: string): boolean {
    for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (node instanceof Element && (node.matches(selector) || node.querySelector(selector) !== null)) return true;
    }
    return false;
}

// src/hooks/useNativeSettingsDocument.ts
// Observe discrete form/layout edits only. Preview engine mutations never rebuild the form.
//
// 历史上的两条路径（原生化专项·第 22 轮）：
//   A. 有 flow：语义化设置页。DOM 只作为状态宿主挂载（content-visibility:hidden），
//      **完全不测量**、不产生 paints/controls —— 排版全部由 Compose 决定。
//   B. 无 flow：原来的逐元素测量显示列表，逐像素与改造前一致。
// 两条路径按分区切换，互不影响；hasFlow 变化会让 effect 重建，各自清理自己的标记。
// Current migration: path B now projects semantic form data as well. Historical measured
// display lists remain readable for old packets, but no settings route produces them.

/** 语义化页面的空文档：没有一张画框、没有一个测量控件，只有 flow。 */
function flowOnlyDocument(flow: NativeSettingsFlow): NativeSettingsDocument {
    return { paints: [], controls: [], areas: [], live: [], flow };
}

/**
 * @param flow 语义化设置页。传了就由 Compose 用原生控件排版，不再依赖 DOM 测量；
 *   不传则由共享适配器读取原表单语义，仍然由 Compose 排版，不再测量显示列表。
 * @param onFlowAction 语义化控件的动作回调，参数是该节点的 id 与值。
 * @param onFlowBack 原生顶栏/系统返回手势的返回动作。
 */
export function useNativeSettingsDocument(root:RefObject<HTMLElement|null>,enabled:boolean,key:string,title:string,
    flow?:NativeSettingsFlow|null,
    onFlowAction?:(nodeId:string,event:{text?:string;value?:number})=>void,
    onFlowBack?:()=>void,
    scopes?: readonly string[],
    catalogTitle?: string,
    focusScope?: string){
    const [snapshot,setSnapshot]=useState<{key:string;document:NativeSettingsDocument;actions:PageActions}>();
    const hasFlow=Boolean(flow);
    useLayoutEffect(()=>{
        const element=root.current;if(!NATIVE_FIRST||!enabled||!element)return;
        if(element.dataset.nativePage!=='true')element.dataset.nativePage='true';
        if(hasFlow){
            // 语义化页：DOM 不参与排版，也不该留下"文档根"标记（否则 CSS 会把它保持在
            // 可测量/可绘制状态，等于白留一棵可见的旧页面在原生页后面）。
            delete element.dataset.nativeDocumentRoot;
            delete element.dataset.nativeSemanticRoot;
            delete element.dataset.nativeSettingsKey;
            delete window.document.documentElement.dataset.nativeSettingsDocument;
            delete window.document.documentElement.dataset.nativeSettingsSemantic;
            flushNativeShellRoute();
            return;
        }
        element.dataset.nativeDocumentRoot='true';
        element.dataset.nativeSemanticRoot='true';
        element.dataset.nativeSettingsKey=`settings:document:${key}`;
        flushNativeShellRoute();
        window.document.documentElement.dataset.nativeSettingsDocument='true';
        window.document.documentElement.dataset.nativeSettingsSemantic='true';
        let timer=0,disposed=false,last:typeof snapshot;
        const routedDocument=key.includes(':destination:');
        const capture=()=>{
            timer=0;if(disposed||!element.isConnected)return;
            // The store destination moves before React retires the previous
            // editor. Never walk or publish a pending retired form.
            if(routedDocument){
                const target=resolveSettingsOverlayBacking(useSettingsModalStore.getState().settingsModalState,isTabletSettingsDualPane()).pageTarget;
                if(!target||!(`settings:document:${key}`).startsWith(target))return;
            }
            const started=navigationDiagnosticsEnabled()?performance.now():undefined;
            const current=captureSemanticSettings(element,key,title,scopes,catalogTitle,focusScope);
            const captured=started===undefined?undefined:performance.now();
            if (started!==undefined&&captured!==undefined) recordPerformanceWork('settings-semantic-capture',captured-started);
            const unchanged=last!==undefined&&equalNativeData(last.document,current.document);
            if(unchanged&&last){
                // A display match must still replace every handler in the published map.
                for(const id of Object.keys(last.actions))delete last.actions[id];
                Object.assign(last.actions,current.actions,baseActions);
            }else{
                last={key,document:current.document,actions:{...current.actions,...baseActions}};
                setSnapshot(last);
            }
            if(started!==undefined&&captured!==undefined)navigationDetail('settings:semantic-capture',{
                captureMs:captured-started,compareMs:performance.now()-captured,unchanged,nodes:current.document.flow.nodes.length,
            });
        };
        const schedule=()=>{if(!timer)timer=window.setTimeout(capture,48)};
        const mutation=new MutationObserver(records=>{if(records.some(record=>{
            const target=record.target instanceof Element?record.target:record.target.parentElement;
            // The observer may receive identical class/ownership values from
            // React and preview binding. Such writes do not change the model.
            if(record.type==='attributes'&&record.oldValue===target?.getAttribute(record.attributeName??''))return false;
            if(record.attributeName==='data-ty-editor-stage'||record.attributeName==='data-native-live')return true;
            // Reject preview animation traffic before parsing inline styles or walking portals.
            if(target?.closest('[data-native-live]'))return record.type==='attributes'
                && Boolean(target.closest('button,input,select,textarea'))
                && ['aria-label','aria-checked','aria-pressed','disabled'].includes(record.attributeName??'');
            if(target?.hasAttribute('data-native-live-carrier')&&record.type==='attributes'&&record.attributeName==='style')return false;
            return !(record.type==='attributes'&&record.attributeName==='style'&&isVisualOnlyStyleMutation(record.oldValue,target?.getAttribute('style')??null));
        }))schedule()});
        const formObservation:MutationObserverInit={subtree:true,childList:true,characterData:true,attributes:true,attributeOldValue:true,
            attributeFilter:['data-ty-editor-stage','data-native-live','class','style','hidden','aria-hidden','value','checked','disabled','aria-label','aria-checked','aria-pressed','aria-selected','aria-expanded','open','data-native-value','data-native-options','data-native-color','data-native-order','data-native-multi','data-native-order-labels','data-native-order-subtitles','data-settings-style','data-settings-layout','data-settings-disabled','data-settings-swatch','aria-valuenow','aria-valuemin','aria-valuemax','title','aria-labelledby','aria-disabled','src','alt','placeholder','min','max','step']};
        const observeForms=()=>{
            mutation.disconnect();
            mutation.observe(element,formObservation);
            window.document.querySelectorAll<HTMLElement>(observedPortal).forEach(portal=>{
                if(!element.contains(portal)&&!portal.contains(element))mutation.observe(portal,formObservation);
            });
        };
        observeForms();
        // Portals mount outside the form. Discover structural changes without collecting
        // attribute and text mutations from the player and every other WebView surface.
        const portalMounts=new MutationObserver(records=>{
            if(!records.some(record=>!element.contains(record.target)&&(nodeListMatches(record.addedNodes,observedPortal)||nodeListMatches(record.removedNodes,observedPortal))))return;
            observeForms();schedule();
        });
        portalMounts.observe(window.document.body,{subtree:true,childList:true});
        element.addEventListener('input',schedule);element.addEventListener('change',schedule);
        window.document.addEventListener('tingyu-native-form-scroll',schedule);
        window.document.addEventListener('tingyu-native-settings-refresh',schedule);
        window.document.addEventListener('tingyu-interface-appearance',schedule);
        const loaded=(event:Event)=>{const target=event.target;if(target instanceof Element&&!target.closest('[data-native-live]')&&(element.contains(target)||target.closest('[data-native-settings-portal]')))schedule()};
        window.addEventListener('resize',schedule);window.document.addEventListener('load',loaded,true);
        if (window.document.fonts && window.document.fonts.status !== 'loaded') {
            window.document.fonts.ready.then(()=>{if(!disposed)schedule()});
        }
        // Route packets are already committed by the layout effect. Defer only
        // actual SettingsModal semantic destinations by one cancellable task,
        // not a frame delay, so their hidden form walk cannot block the commit.
        if(routedDocument)timer=window.setTimeout(capture,0);else capture();
        return()=>{disposed=true;clearTimeout(timer);mutation.disconnect();portalMounts.disconnect();clearSemanticPreviews();
            element.removeEventListener('input',schedule);element.removeEventListener('change',schedule);
            window.document.removeEventListener('tingyu-native-form-scroll',schedule);
            window.document.removeEventListener('tingyu-native-settings-refresh',schedule);
            window.document.removeEventListener('tingyu-interface-appearance',schedule);
            window.removeEventListener('resize',schedule);window.document.removeEventListener('load',loaded,true);
            delete window.document.documentElement.dataset.nativeSettingsDocument;
            delete window.document.documentElement.dataset.nativeSettingsSemantic;
            delete element.dataset.nativeDocumentRoot;
            delete element.dataset.nativeSemanticRoot;
            delete element.dataset.nativeSettingsKey;
            window.document.querySelectorAll<HTMLElement>('[data-native-live-carrier]').forEach(carrier=>delete carrier.dataset.nativeLiveCarrier);
            window.document.querySelectorAll<HTMLElement>('[data-native-settings-portal]').forEach(portal=>{delete portal.dataset.nativeSettingsPortal;delete portal.dataset.nativePage});
        };
    },[root,enabled,key,title,hasFlow,scopes,catalogTitle,focusScope]);
    const flowHandlers:PageActions={};
    if(flow&&onFlowAction){
        // 语义化控件的动作名（与 Kotlin 侧 TySettingEvent 一一对应）。控件只报 id，
        // 具体写哪个 store 由调用方在 onFlowAction 里决定 —— 设置业务仍然只有一份。
        for(const node of flow.nodes){
            const name=node.action||node.id;
            const prefix=node.kind==='switch'||node.kind==='checkbox'||node.kind==='select'||node.kind==='source'?'set'
                :node.kind==='slider'?'slide':node.kind==='input'?'submit':'act';
            flowHandlers[`${prefix}:${name}`]=event=>onFlowAction(node.id,event);
            if(node.kind==='source')flowHandlers[`act:${name}`]=event=>onFlowAction(node.id,event);
        }
        // 页面级返回：原生顶栏的左箭头与系统返回手势都发这一个动作。
        if(onFlowBack)flowHandlers.back=()=>onFlowBack();
    }
    const handlers:PageActions=flow?{...flowHandlers,...baseActions}:(snapshot?.key===key?snapshot.actions:baseActions);
    // 显式模型与表单投影模型都只有 flow；后者使用当前页面的 snapshot。
    const document=useMemo(()=>flow?flowOnlyDocument(flow):(snapshot?.key===key?snapshot.document:undefined),[flow,snapshot,key]);
    const model=useMemo(()=>document?{key:`settings:document:${key}`,title,sections:[],document}:null,[key,title,document]);
    useNativePage(flow && NATIVE_FIRST ? null : root,'settings',NATIVE_FIRST&&enabled,model,handlers);
}
