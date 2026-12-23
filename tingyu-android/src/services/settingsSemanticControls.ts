import type { NativeSettingsFlowNode, SettingsControl } from '../types/nativeSettingsDocument';
import type { PageActions } from '../types/nativePages';
import { bindSettingsControl } from './nativeSettingsActions';
import i18n from 'i18next';

// src/services/settingsSemanticControls.ts
// Translate form semantics, never browser coordinates, into the existing TySettings contract.
const ids = new WeakMap<Element, string>();
let sequence = 0;
export function settingId(element: Element) {
    let id = ids.get(element);
    if (!id) { id = `form:${++sequence}`; ids.set(element, id); }
    return id;
}
export const settingText = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
export const settingControlSelector = 'button,a[href],summary,input:not([type="hidden"]),textarea,select,[role="button"],[role="switch"],[role="checkbox"],[role="tab"],[role="option"],[data-native-ruler],[data-native-color],[data-native-order],[data-native-multi]';

const unlabeledContentSelector = `${settingControlSelector},svg,[data-native-live]`;
const preferredLabelSelector = '[class*="font-medium"],[class*="font-semibold"],h4';

/** Read the same copy as the historical clone/remove/query path, without cloning
 * potentially huge hidden settings subtrees. Skip the same descendants in document order. */
export function createSemanticLabelLookup(onWalk?:()=>void) {
    const cache = new WeakMap<HTMLElement,string>();
    return (parent:HTMLElement):string=>{
        const cached=cache.get(parent);if(cached!==undefined)return cached;
        onWalk?.();
        const all:string[]=[],preferred:string[]=[];
        let preferredFound=false;
        const visit=(node:Node,insidePreferred:boolean)=>{
            if(node instanceof Text){all.push(node.data);if(insidePreferred)preferred.push(node.data);return;}
            if(!(node instanceof Element)||node.matches(unlabeledContentSelector))return;
            const active=insidePreferred||(!preferredFound&&node.matches(preferredLabelSelector));
            if(active)preferredFound=true;
            for(const child of node.childNodes)visit(child,active);
        };
        for(const child of parent.childNodes)visit(child,false);
        const result=(preferredFound?preferred:all).join('').replace(/\s+/g,' ').trim();
        cache.set(parent,result);return result;
    };
}

/** Derive a label from accessible names and the nearest form row, without CSS or geometry. */
function labelFor(element: HTMLElement, fallbackLabel:ReturnType<typeof createSemanticLabelLookup>) {
    const explicit = element.getAttribute('aria-label') || element.getAttribute('title');
    if (explicit) return explicit;
    const labelled = element.getAttribute('aria-labelledby')?.split(/\s+/).map(id => settingText(document.getElementById(id))).filter(Boolean).join(' ');
    if (labelled) return labelled;
    if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) {
        const labels = [...(element.labels ?? [])].map(settingText).join(' ');
        if (labels) return labels;
    } else {
        const text = settingText(element);
        if (text) return text;
    }
    const row = element.closest('[data-settings-row]');
    if (row) return settingText(row.querySelector('[data-settings-title]'));
    let parent = element.parentElement;
    for (let depth = 0; parent && depth < 4; depth++, parent = parent.parentElement) {
        const text = fallbackLabel(parent);
        if (text) return text;
    }
    return element.getAttribute('placeholder') || element.querySelector('svg')?.getAttribute('class')?.replace(/.*lucide-([\w-]+).*/, '$1') || '…';
}

export function semanticControl(element: HTMLElement, actions: PageActions, fallbackLabel=createSemanticLabelLookup()): NativeSettingsFlowNode {
    const id = settingId(element), input = element as HTMLInputElement;
    const isInput = element.matches('input,textarea,select');
    const type = input.type;
    const color = element.hasAttribute('data-native-color') || type === 'color';
    const reorder = element.hasAttribute('data-native-order');
    const multi = element.hasAttribute('data-native-multi');
    const ruler = element.hasAttribute('data-native-ruler');
    const select = element.hasAttribute('data-native-select') || element instanceof HTMLSelectElement;
    const toggle = element.matches('[role="switch"],[role="checkbox"],input[type="checkbox"],input[type="radio"]')
        || (element.hasAttribute('aria-pressed') && !settingText(element) && element.classList.contains('w-12'));
    const kind: NativeSettingsFlowNode['kind'] = multi ? 'multiSelect' : reorder ? 'reorder' : color ? 'color' : select ? 'select' : ruler || type === 'range' ? 'slider'
        : toggle ? element.matches('[role="checkbox"],input[type="checkbox"],input[type="radio"]') ? 'checkbox' : 'switch' : isInput && !['file', 'button', 'submit'].includes(type) ? 'input' : 'action';
    const value = multi ? element.getAttribute('data-native-multi') ?? '[]' : color ? element.getAttribute('data-native-color') ?? input.value
        : select ? element.getAttribute('data-native-value') ?? input.value
        : ruler ? element.getAttribute('aria-valuenow') ?? '0'
        : toggle ? element.getAttribute('aria-checked') === 'mixed' ? 'mixed' : (isInput ? input.checked : element.getAttribute('aria-checked') === 'true' || element.getAttribute('aria-pressed') === 'true') ? '1' : '0'
        : isInput ? input.value : '';
    const number = (v: string | null | undefined, fallback: number) => v && Number.isFinite(Number(v)) ? Number(v) : fallback;
    let options: NativeSettingsFlowNode['options'];
    if (select) {
        if (element instanceof HTMLSelectElement) options = [...element.options].map(option => ({ value: option.value, label: option.label, disabled: option.disabled }));
        else { try { options = JSON.parse(element.getAttribute('data-native-options') ?? '[]'); } catch { options = []; } }
    }
    const disabled = element.matches(':disabled,[aria-disabled="true"]') || Boolean(element.closest('[inert],[data-settings-disabled="true"]'));
    const row = element.closest('[data-settings-row]');
    const node: NativeSettingsFlowNode = {
        id, kind, title: labelFor(element,fallbackLabel), value, disabled, options,
        hint: row ? [...row.querySelectorAll('[data-settings-description],[data-settings-note]')].map(settingText).filter(Boolean).join('\n') : undefined,
        min: number(ruler ? element.getAttribute('aria-valuemin') : input.min, 0),
        max: number(ruler ? element.getAttribute('aria-valuemax') : input.max, 100),
        step: number(input.step, ruler ? 1 : 0), unit: ruler ? ' ms' : '',
        placeholder: element.getAttribute('placeholder') ?? '', multiline: element instanceof HTMLTextAreaElement,
        inputType: element.hasAttribute('data-stage-setting-row') ?
            (element.hasAttribute('aria-expanded') ? (element.getAttribute('aria-expanded') === 'true' ? 'stage-row-expanded' : 'stage-row-collapsed') : 'stage-row') :
            element.dataset.nativeOrderInline === 'true' ? 'inline-order' : element.dataset.nativeOrderSummary === 'true' ? 'summary-order' : element.hasAttribute('data-native-standard') ? 'standard' : element.matches('[aria-pressed],[role="option"],[role="radio"]') ? 'choice' : type || 'text', immediate: kind === 'input',
        confirmLabel: String(i18n.t('ui.confirm', { defaultValue: '确定' })),
        detail: element.getAttribute('aria-pressed') === 'true' || element.getAttribute('aria-selected') === 'true' || element.matches('[role="radio"][aria-checked="true"]') ? '✓' : undefined,
    };
    if (color) node.options = ['hue', 'saturation', 'brightness'].map(value => ({ value, label: String(i18n.t(`nativeSettings.${value}`, { defaultValue: value })) }));
    if (color&&element.getAttribute('data-native-visible-hue')==='true') node.detail='visible-hue';
    if (multi) { try { node.options = JSON.parse(element.getAttribute('data-native-options') ?? '[]'); } catch { node.options = []; } }
    if (reorder) {
        try {
            const order = JSON.parse(element.getAttribute('data-native-order') ?? '[]');
            const labels = JSON.parse(element.getAttribute('data-native-order-labels') ?? '{}') as Record<string, string>;
            const subtitles = JSON.parse(element.getAttribute('data-native-order-subtitles') ?? '{}') as Record<string, string>;
            node.options = Array.isArray(order) ? order.map(value => ({ value: String(value), label: labels[String(value)] ?? `.${value}`, subtitle: subtitles[String(value)] })) : [];
        } catch { node.options = []; }
        node.detail = element.getAttribute('data-native-order-default') ?? '';
        node.placeholder = String(i18n.t('nativeSettings.moveUp')); node.confirmLabel = String(i18n.t('nativeSettings.moveDown'));
    }
    // Keep native SAF, validation, React controlled inputs and asynchronous actions on their
    // original handlers. The adapter only normalizes native event names and scalar payloads.
    const control: SettingsControl = { id, kind: select ? 'select' : ruler ? 'ruler' : kind === 'slider' ? 'range' : kind === 'input' ? 'text' : 'click',
        label: node.title, disabled, value, x: 0, y: 0, w: 0, h: 0 };
    bindSettingsControl(element, control, actions);
    if (select) actions[`open:${id}`] = () => { if (!disabled && element.isConnected) element.click(); };
    const invoke = actions[id];
    if (kind === 'input') {
        actions[`focus:${id}`] = event => invoke?.({ value: event.value ? 3 : 4 });
        actions[`enter:${id}`] = () => invoke?.({ value: 5 });
    }
    const prefix = kind === 'switch' || kind === 'checkbox' || kind === 'select' ? 'set' : kind === 'slider' ? 'slide' : kind === 'input' ? 'submit' : 'act';
    actions[`${prefix}:${id}`] = event => {
        if (disabled || !element.isConnected) return;
        if (select && !node.options?.some(option => option.value === event.text && !option.disabled)) return;
        if (kind === 'slider' && (!Number.isFinite(event.value) || event.value! < node.min! || event.value! > node.max!)) return;
        if (multi) { try { element.dispatchEvent(new CustomEvent('tingyu-native-multi', {detail:JSON.parse(event.text ?? '[]')})); } catch {} }
        else if (reorder) { try { element.dispatchEvent(new CustomEvent('tingyu-native-order', { detail: JSON.parse(event.text ?? '[]') })); } catch { /* Invalid order packets never reach the store. */ } }
        else if (color && element.hasAttribute('data-native-color')) element.dispatchEvent(new CustomEvent('tingyu-native-color', { detail: event.text }));
        else if (color) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            setter?.call(element, event.text ?? ''); element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
            if (kind === 'slider' && !ruler) element.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            invoke?.({ text: kind === 'slider' ? String(event.value) : event.text, value: kind === 'slider' ? 2 : event.value });
        }
    };
    return node;
}
