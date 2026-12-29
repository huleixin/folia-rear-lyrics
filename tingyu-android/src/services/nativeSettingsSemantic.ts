import type { NativeSettingsDocument, NativeSettingsFlow, NativeSettingsFlowNode } from '../types/nativeSettingsDocument';
import type { PageActions } from '../types/nativePages';
import { semanticControl, settingControlSelector, settingId, settingText, createSemanticLabelLookup } from './settingsSemanticControls';
import { bindSemanticPreview } from './settingsSemanticPreview';
import { absolutePageImage } from './nativePages';
import { captureSettingsPageLayout } from './settingsPageLayout';
import { scopedSettingsPageStyle } from '../types/settingsLayout';

// src/services/nativeSettingsSemantic.ts
// Shared settings state hosts expose semantic forms; Compose owns every row, scroll and modal.
// No getBoundingClientRect, Range, computed font, paint list or browser scroll offset is exported.
const excluded = 'script,style,svg,[hidden],[aria-hidden="true"],[data-native-decoration],input[type="hidden"]';
export const settingsPortalSelector = '[data-folia-themed-dialog],[role="dialog"][aria-modal="true"],[role="menu"]';
const navigationButton = (element: Element) => element.matches('button') && Boolean(element.querySelector('svg.lucide-chevron-left,svg.lucide-arrow-left,svg.lucide-x'));

/** Capture the active editor and modal, retaining the original callbacks and current values. */
export function captureSemanticSettings(root: HTMLElement, key: string, fallbackTitle: string,
    scopes?: readonly string[], catalogTitle?: string, focusScope?: string) {
    const actions: PageActions = {};
    const fallbackLabel=createSemanticLabelLookup();
    // Collect all style reads first, then bind each live slot exactly once.
    const previews=new Map<HTMLElement,string>();
    const bindPreview=(element:HTMLElement,id:string)=>{previews.set(element,id);};
    const display = new WeakMap<Element, boolean>();
    const displayed = (element: Element) => {
        let result = display.get(element);
        if (result === undefined) {
            result = getComputedStyle(element).display !== 'none';
            display.set(element, result);
        }
        return result;
    };
    const visible = (element: HTMLElement) => !element.matches('[hidden],[aria-hidden="true"]') && displayed(element);
    const editors = [...root.querySelectorAll<HTMLElement>('[data-native-settings-editor], [data-front-stage-settings]')].filter(visible);
    const active = editors.at(-1) ?? root;
    const portals = [...document.querySelectorAll<HTMLElement>(settingsPortalSelector)]
        .filter(node => node !== root && node !== active && !node.contains(active) && visible(node)
            && !node.matches('[data-folia-settings-panel]') && !node.parentElement?.closest('[data-folia-themed-dialog]'));
    const modal = portals.at(-1);
    const anchors = active === root && scopes?.length ? [...root.querySelectorAll<HTMLElement>('[data-settings-anchor]')] : [];
    const scopeRoots = scopes?.flatMap(scope => {
        const element = anchors.find(node => node.dataset.settingsAnchor === scope && visible(node));
        return element ? [element] : [];
    }) ?? [];
    const focusElement = focusScope && active === root
        ? anchors.find(node => node.dataset.settingsAnchor === focusScope && visible(node))
            ?? root.querySelector<HTMLElement>(`[data-settings-anchor="${focusScope}"]`)
        : null;
    const read = (source: HTMLElement, modalPage = false): NativeSettingsFlow => {
        const nodes: NativeSettingsFlowNode[] = [];
        // Reuse controls within a capture only; a new capture always binds live handlers.
        const controls = new WeakMap<HTMLElement, NativeSettingsFlowNode>();
        const readControl = (element: HTMLElement) => {
            let node = controls.get(element);
            if (!node) { node = semanticControl(element, actions,fallbackLabel); controls.set(element, node); }
            return node;
        };
        const header = source.querySelector<HTMLElement>('[data-native-settings-header],header');
        const titleNode = header?.querySelector('h1,h2,[data-settings-page-title]') ?? source.querySelector('h1,h2');
        const scoped = !modalPage && scopeRoots.length > 0;
        const title = scoped && catalogTitle ? catalogTitle : settingText(titleNode) || source.getAttribute('aria-label') || fallbackTitle;
        const back = header?.querySelector<HTMLElement>('button') ?? [...source.querySelectorAll<HTMLElement>('button')].find(navigationButton);
        const backAction = modalPage ? 'dismiss' : 'back';
        if (back && navigationButton(back)) { const node = readControl(back); actions[backAction] = actions[`act:${node.id}`]; }
        const visit = (element: HTMLElement) => {
            if (element.matches(excluded) || !visible(element) || element === modal && element !== source || (element !== source && element.matches('[data-folia-themed-dialog]'))) return;
            if (element === titleNode || element === back && navigationButton(element)) return;
            if (element instanceof HTMLLabelElement && element.control?.matches('input[type="checkbox"],input[type="radio"]')) {
                nodes.push(readControl(element.control as HTMLElement));
                element.querySelectorAll<HTMLElement>(settingControlSelector).forEach(control => { if (control !== element.control) nodes.push(readControl(control)); });
                return;
            }
            if (element.matches('[data-native-live="true"],[data-ty-editor-stage]')) {
                const id = settingId(element);
                if (element.dataset.nativeLive==='true') bindPreview(element, id);
                nodes.push({ id, kind: 'preview', title: '', min: element.hasAttribute('data-folia-stage-preview') ? 240 : 160,
                    ...(element.dataset.tyEditorStage ? {inputType:'editor-stage',value:element.dataset.tyEditorStage,
                    hint:element.dataset.tyEditorColor,detail:element.dataset.tyEditorScene} :
                        element.dataset.previewDrag === 'true' && { inputType: 'preview-drag' }) });
                // Preview pixels remain Folia; pause, section hotspots and any form controls
                // inside its old chrome are native rows too, never a second WebView UI.
                element.querySelectorAll<HTMLElement>(settingControlSelector).forEach(control => {
                    if (visible(control) && !control.closest(excluded)) nodes.push(readControl(control));
                }); return;
            }
            if (element.matches(settingControlSelector) || element instanceof HTMLLabelElement && element.control?.matches('input[type="file"],input[type="checkbox"],input[type="radio"]')) {
                // File inputs are reached through their visible label/button and the existing SAF bridge.
                if (element.matches('input[type="file"]') && (element.hidden || !displayed(element))) return;
                nodes.push(readControl(element)); return;
            }
            if (element instanceof HTMLImageElement) {
                nodes.push({ id: settingId(element), kind: 'image', title: element.alt, value: absolutePageImage(element.currentSrc || element.src) }); return;
            }
            if (element.hasAttribute('data-settings-title')) return; // Carried by its form control.
            if (element.matches('h1,h2,h3,h4')) {
                const controls = element.querySelectorAll<HTMLElement>(settingControlSelector);
                let heading: Element = element;
                if (controls.length) {
                    heading = element.cloneNode(true) as Element;
                    heading.querySelectorAll(settingControlSelector).forEach(node => node.remove());
                }
                const title = settingText(heading);
                if (title) nodes.push({ id: settingId(element), kind: 'group', title });
                controls.forEach(control => nodes.push(readControl(control))); return;
            }
            if (element.matches('[data-settings-description],[data-settings-note]')) return; // The native form row carries its hint.
            const summary = element instanceof HTMLDetailsElement && !element.open ? element.querySelector('summary') : null;
            if (summary) { visit(summary); return; }
            for (const child of element.childNodes) {
                if (child instanceof HTMLElement) visit(child);
                else if (child instanceof Text && child.data.trim()) nodes.push({ id: `${settingId(element)}:text:${nodes.length}`, kind: 'note', title: child.data.trim() });
            }
        };
        if (scoped) scopeRoots.forEach(visit);
        else visit(source);
        const headerActions=header?[...header.querySelectorAll<HTMLElement>(settingControlSelector)].filter(control=>control!==back&&!control.closest('[data-settings-toolbar]')).map(control=>{
            const node=readControl(control);node.icon=[...(control.querySelector('svg')?.classList??[])].find(name=>name.startsWith('lucide-')&&!name.endsWith('-icon'))?.slice(7);
            const existing=nodes.find(item=>item.id===node.id);if(existing)existing.icon=node.icon;else nodes.push(node);return node.id;
        }):[];
        const excludedLayout = [...excludedSetForLayout(source,header,titleNode),...(modal?[modal]:[]),...(back&&navigationButton(back)?[back]:[])];
        const layoutIndex=new Map<string,NativeSettingsFlowNode>();
        for(const node of nodes)if(!layoutIndex.has(node.id))layoutIndex.set(node.id,node);
        const layout = scoped
            ? { id: `catalog:${key}`, kind: 'column' as const, style: scopedSettingsPageStyle, children: scopeRoots.map(scope => captureSettingsPageLayout(scope,nodes,actions,excludedLayout,true,focusElement,displayed,readControl,bindPreview,layoutIndex)) }
            : captureSettingsPageLayout(source,nodes,actions,excludedLayout,false,focusElement,displayed,readControl,bindPreview,layoutIndex);
        if(modalPage)layout.style={gap:layout.style?.gap,padding:[0,0,0,0]};
        const qualityModal = modalPage && source.dataset.foliaThemedDialogKind?.startsWith('streaming-quality:')
            ? `:${encodeURIComponent(source.dataset.foliaThemedDialogKind)}` : '';
        return { key: `settings-flow:${key}${modalPage ? ':modal' : ''}${qualityModal}`, title, nodes, layout, headerActions, backPreview:source.dataset.nativeInternalBack!=='true' };
    };
    const flow = read(active);
    if(modal)flow.modal=read(modal,true);
    if(modal){if(modal.dataset.nativeSettingsPortal!=='true')modal.dataset.nativeSettingsPortal='true';if(modal.dataset.nativePage!=='true')modal.dataset.nativePage='true';}
    previews.forEach((id,element)=>bindSemanticPreview(element,id,actions));
    if (!actions.back) actions.back = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    if (!actions.dismiss) actions.dismiss = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return { document: { paints: [], controls: [], areas: [], live: [], flow } satisfies NativeSettingsDocument, actions };
}

function excludedSetForLayout(source:HTMLElement,header:Element|null,title:Element|null):Element[]{
    return [header,title,...source.querySelectorAll('[data-native-decoration]')].filter((node):node is Element=>node!==null);
}
