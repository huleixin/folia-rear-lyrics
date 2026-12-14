import type { SettingsLayoutNode, SettingsLayoutStyle } from '../types/settingsLayout';
import type { NativeSettingsFlowNode } from '../types/nativeSettingsDocument';
import type { PageActions } from '../types/nativePages';
import { settingId, semanticControl, settingControlSelector } from './settingsSemanticControls';
import { bindSemanticPreview } from './settingsSemanticPreview';
import { absolutePageImage } from './nativePages';

// src/services/settingsPageLayout.ts
// Preserve each page's declared cards/rows/grids and text roles. Undeclared wrappers
// are transparent; they cannot invent a card or convert a choice grid into a list.
const excluded='script,style,[hidden],[data-native-decoration]';
export function captureSettingsPageLayout(source:HTMLElement,nodes:NativeSettingsFlowNode[],actions:PageActions,skip:Element[]=[],includeRoot=false,focusElement:Element|null=null,
    displayed=(element:Element)=>getComputedStyle(element).display!=='none',
    readControl=(element:HTMLElement)=>semanticControl(element,actions),
    bindPreview=(element:HTMLElement,id:string)=>bindSemanticPreview(element,id,actions),
    sharedIndex?:Map<string,NativeSettingsFlowNode>):SettingsLayoutNode {
    let sequence=0;
    const excludedSet=new Set(skip);
    const byId=sharedIndex??new Map<string,NativeSettingsFlowNode>();
    if(!sharedIndex)for(const node of nodes)if(!byId.has(node.id))byId.set(node.id,node);
    const append=(node:NativeSettingsFlowNode)=>{nodes.push(node);byId.set(node.id,node);return node;};
    const styleOf=(element:Element,token=element.getAttribute('data-settings-style')):SettingsLayoutStyle=>{
        if(!token)return {};
        try{return JSON.parse(token)}catch{return {}}
    };
    const addControl=(element:HTMLElement,style:SettingsLayoutStyle):SettingsLayoutNode=>{
        const node=byId.get(settingId(element))??append(readControl(element));
        const content=node.kind==='action'?childrenOf(element):undefined;
        const kind=element.getAttribute('data-settings-layout')??'row';
        const children=content?.length?[{id:`content:${node.id}`,kind:kind as SettingsLayoutNode['kind'],style:{gap:style.gap,align:style.align,center:style.center,stackBelow:style.stackBelow},children:content}]:undefined;
        const focused=focusElement!=null&&element===focusElement;
        return {id:focused?`focus:layout:${node.id}`:`layout:${node.id}`,kind:'control',ref:node.id,style,children,text:element.getAttribute('data-settings-swatch')??undefined};
    };
    const childrenOf=(element:Element):SettingsLayoutNode[]=>{
        const result:SettingsLayoutNode[]=[];let buffer='';
        const flush=()=>{const text=element.closest('pre,code')?buffer.trim():buffer.replace(/\s+/g,' ').trim();
            if(text)result.push({id:`copy:${++sequence}`,kind:'text',text});buffer='';};
        for(const child of element.childNodes){
            if(child instanceof Text)buffer+=child.data;
            else if(child instanceof Element){flush();result.push(...visit(child));}
        }
        flush();return result;
    };
    const visit=(element:Element):SettingsLayoutNode[]=>{
        if(excludedSet.has(element)||element.matches(excluded)||!displayed(element))return [];
        if(element instanceof HTMLElement&&element.classList.contains('pointer-events-none')&&/\bblur(?:-\[|-(?:sm|md|lg|xl|2xl|3xl)|\b)/.test(element.className))return [];
        if(element.matches('[data-settings-description],[data-settings-note]')&&element.closest('[data-settings-row]')?.querySelector('[data-native-standard]'))return [];
        const styleToken=element.getAttribute('data-settings-style'),style=styleOf(element,styleToken);
        if(element.hasAttribute('data-settings-list')&&style.padding)style.padding=[0,...style.padding.slice(1)];
        if(element instanceof SVGSVGElement){
            if(element.hasAttribute('data-settings-art'))return [{id:settingId(element),kind:'vector',style,svg:element.outerHTML}];
            const icon=[...element.classList].find(value=>value.startsWith('lucide-')&&!value.endsWith('-icon'))?.slice(7);
            return icon?[{id:settingId(element),kind:'icon',icon,style:{width:Number(element.getAttribute('width'))||16,height:Number(element.getAttribute('height'))||16,...style}}]:[];
        }
        if(!(element instanceof HTMLElement))return [];
        if(element.tagName==='BR')return [{id:settingId(element),kind:'break'}];
        if(element.matches('[data-native-live="true"],[data-ty-editor-stage]')){
            const id=settingId(element);
            if(!byId.has(id))append(element.dataset.tyEditorStage
                ? {id,kind:'preview',title:'',min:240,inputType:'editor-stage',value:element.dataset.tyEditorStage,
                    hint:element.dataset.tyEditorColor,detail:element.dataset.tyEditorScene}
                : element.dataset.previewDrag==='true'
                ? {id,kind:'preview',title:'',min:160,inputType:'preview-drag'}
                : {id,kind:'preview',title:'',min:style.preview==='offset'?132:240});
            if(element.dataset.nativeLive==='true')bindPreview(element,id);
            const controls=[...element.querySelectorAll<HTMLElement>(settingControlSelector)].map(control=>addControl(control,{width:40,height:40,...styleOf(control),overlay:control.getAttribute('data-settings-overlay')??'pause'}));
            // Preview controls keep their original overlay placement, declared independently
            // from Folia's live pixels. The native renderer owns the surrounding layout.
            return [{id,kind:'control',ref:id,style,children:controls}];
        }
        if(element.matches(settingControlSelector))return [addControl(element,style)];
        if(element instanceof HTMLImageElement){
            const id=settingId(element);
            if(!byId.has(id))append({id,kind:'image',title:element.alt,value:absolutePageImage(element.currentSrc||element.src)});
            return [{id,kind:'control',ref:id,style}];
        }
        if(element instanceof HTMLDetailsElement&&!element.open){const summary=element.querySelector('summary');return summary?visit(summary):[]}
        const children=childrenOf(element);
        if(element.tagName==='LI'&&element.parentElement?.hasAttribute('data-settings-list')){
            const id=settingId(element);
            const list=element.parentElement;
            return [{id,kind:'row',style:{...style,gap:6},children:[
                {id:`${id}:marker`,kind:'text',text:list.getAttribute('data-settings-list')==='ordered'?`${[...list.children].indexOf(element)+1}.`:'•'},
                {id:`${id}:copy`,kind:'column',style:{grow:true},children},
            ]}];
        }
        const swatch=element.getAttribute('data-settings-swatch');
        const focused=focusElement!=null&&element===focusElement;
        if(!children.length)return swatch||style.grow||typeof style.progress==='number'?[{id:settingId(element),kind:'spacer',style,text:swatch??''}]:[];
        // Explicit text/grow tokens on spans are part of the layout contract too.
        // Dropping them made muted versions turn into body text and right arrows
        // stick to their titles because the declared growing column disappeared.
        const kind=(element.getAttribute('data-settings-layout') as SettingsLayoutNode['kind']|null)??(focused||styleToken!==null?'column':null);
        if(!kind)return children;
        const id=settingId(element);
        return [{id:focused?`focus:${id}`:id,kind,style,children,text:swatch??undefined}];
    };
    // A suspended editor can still have an old, hidden page body in the
    // tree. Jumping straight to childrenOf() would bypass its hidden ancestor
    // and attach the previous preview underneath the incoming theme header.
    const body = [...source.querySelectorAll<HTMLElement>('[data-settings-page-body]')].find(candidate => {
        for (let node: HTMLElement | null = candidate; node && node !== source; node = node.parentElement) {
            if (excludedSet.has(node) || node.matches(excluded) || !displayed(node)) return false;
        }
        return true;
    }) ?? source;
    const children=includeRoot ? visit(source)
        : (body!==source?[...source.querySelectorAll('[data-settings-toolbar]')].flatMap(visit):[]).concat(childrenOf(body));
    return {id:`page:${settingId(source)}`,kind:'column',style:includeRoot ? undefined : {padding:[22,0,22,0],...styleOf(body)},children};
}
