// @vitest-environment jsdom
import { act, createElement as h, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useNativePage } from '@/hooks/useNativePage';
import { useAppViewStore } from '@/stores/useAppViewStore';

// test/unit/hooks/nativePage.test.ts
const bridge=vi.hoisted(()=>({update:vi.fn(),remove:vi.fn(),callback:null as null|((event:any)=>void),supported:true}));
vi.mock('@/services/nativePages',()=>({NATIVE_FIRST:true,canUseNativePages:async()=>bridge.supported,nativePages:{
    pageUpdate:bridge.update,pageRemove:bridge.remove,addListener:async(_name:string,callback:(e:any)=>void)=>{bridge.callback=callback;return{remove:async()=>{}}},
}}));
vi.mock('@/hooks/useNativePageImages',()=>({useNativePageImages:(model:any)=>model}));
vi.mock('@/services/nativeChrome',()=>({newChromeGeneration:()=>1}));
vi.mock('@/utils/stageActivity',()=>({isMainStageActive:()=>true,subscribeMainStageActivity:()=>()=>{}}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
let root:Root,host:HTMLDivElement;
const click=vi.fn();
function Probe({active=true,pageKey='home:test',id='home'}:{active?:boolean;pageKey?:string;id?:'home'|'search'}){
    const ref=useRef<HTMLDivElement>(null);
    const native=useNativePage(ref,id,active,{key:pageKey,title:'推荐',sections:[]},{open:click});
    return h('div',{ref},native?'native-owned':'legacy');
}
function Adapter({element}:{element:React.RefObject<HTMLElement|null>}){
    useNativePage(element,'home',true,{key:'home:adapter',title:'推荐',sections:[]},{});return null;
}
function ParentOwnedRef(){const ref=useRef<HTMLDivElement>(null);return h('div',{ref},h(Adapter,{element:ref}))}
function DocumentProbe({captured=false}:{captured?:boolean}){
    const ref=useRef<HTMLDivElement>(null);
    useNativePage(ref,'settings',true,{key:'settings:document:options:general',title:'界面设置',sections:[],
        document:captured?{paints:[],controls:[],areas:[],live:[]}:undefined},{});
    return h('div',{ref});
}
beforeEach(()=>{
    vi.clearAllMocks();bridge.supported=true;
    vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
    vi.spyOn(HTMLElement.prototype,'getBoundingClientRect').mockReturnValue({left:0,top:0,width:393,height:852,right:393,bottom:852,x:0,y:0,toJSON:()=>({})});
    bridge.update.mockImplementation(async frame=>({accepted:true,session:frame.session}));bridge.remove.mockResolvedValue(undefined);
    host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(()=>{act(()=>root.unmount());host.remove();vi.unstubAllGlobals();vi.restoreAllMocks()});
it('never mounts a legacy page while native data delivery is pending',async()=>{
    let reply=()=>{};bridge.update.mockImplementation(frame=>new Promise(resolve=>{reply=()=>resolve({accepted:true,session:frame.session})}));
    await act(async()=>root.render(h(Probe)));
    expect(host.textContent).toBe('native-owned');expect(host.firstElementChild?.getAttribute('data-native-page')).toBe('true');
    await act(async()=>reply());expect(host.textContent).toBe('native-owned');
});
it('publishes the initial page when its DOM ref belongs to an ancestor',async()=>{
    await act(async()=>root.render(h(ParentOwnedRef)));
    expect(bridge.update).toHaveBeenCalledTimes(1);
    expect(bridge.update.mock.calls[0][0].model.key).toBe('home:adapter');
});
it('does not switch to old UI on unsupported or rejected native packets',async()=>{
    bridge.supported=false;await act(async()=>root.render(h(Probe)));
    expect(host.textContent).toBe('native-owned');expect(bridge.update).not.toHaveBeenCalled();
});
it('checks page session and model identity before running native actions',async()=>{
    await act(async()=>root.render(h(Probe)));const frame=bridge.update.mock.calls.at(-1)![0];
    const event={id:'home',session:frame.session,key:frame.model.key,action:'open'};
    act(()=>bridge.callback?.({...event,session:'stale'}));act(()=>bridge.callback?.({...event,key:'stale'}));expect(click).not.toHaveBeenCalled();
    act(()=>bridge.callback?.(event));expect(click).toHaveBeenCalledTimes(1);
    await act(async()=>root.render(h(Probe,{pageKey:'library:local'})));
    act(()=>bridge.callback?.(event));expect(click).toHaveBeenCalledTimes(1);
});
it('keeps native pages owned while inactive without polling or legacy reappearance',async()=>{
    await act(async()=>root.render(h(Probe)));const count=bridge.update.mock.calls.length;
    await act(async()=>root.render(h(Probe)));expect(bridge.update).toHaveBeenCalledTimes(count);
    await act(async()=>root.render(h(Probe,{active:false})));
    expect(host.textContent).toBe('native-owned');expect(bridge.remove).toHaveBeenCalled();
});
it('never substitutes the settings index while a new document key is being captured',async()=>{
    document.documentElement.dataset.nativeNavigation='route:2';
    await act(async()=>root.render(h(DocumentProbe)));
    expect(bridge.update).not.toHaveBeenCalled();
    await act(async()=>root.render(h(DocumentProbe,{captured:true})));
    // New models are published on the next layout frame, not within React's commit.
    await act(async()=>{await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))});
    expect(bridge.update).toHaveBeenCalledTimes(1);
    expect(bridge.update.mock.calls[0][0].navigation).toBe('route:2');
    delete document.documentElement.dataset.nativeNavigation;
});
it('does not remeasure or resend unchanged models across repeated parent renders',async()=>{
    await act(async()=>root.render(h(Probe)));
    const measure=vi.mocked(HTMLElement.prototype.getBoundingClientRect),count=measure.mock.calls.length;
    const packets=bridge.update.mock.calls.length;
    const stringify=vi.spyOn(JSON,'stringify');
    for(let i=0;i<30;i++)await act(async()=>root.render(h(Probe)));
    expect(measure.mock.calls.length).toBe(count);expect(bridge.update.mock.calls.length).toBe(packets);expect(stringify).not.toHaveBeenCalled();
});
it('republishes the same document when the native route token changes',async()=>{
    await act(async()=>root.render(h(Probe)));const before=bridge.update.mock.calls.length;
    document.documentElement.dataset.nativeNavigation='route:new';
    document.dispatchEvent(new Event('tingyu-native-navigation'));
    await act(async()=>{await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))});
    expect(bridge.update.mock.calls.length).toBe(before+1);
    expect(bridge.update.mock.calls.at(-1)![0].navigation).toBe('route:new');
    delete document.documentElement.dataset.nativeNavigation;
});
it('coalesces route and DOM geometry invalidations into one measurement', async () => {
    await act(async () => root.render(h(Probe)));
    const measure = vi.mocked(HTMLElement.prototype.getBoundingClientRect);
    measure.mockClear();
    bridge.update.mockClear();
    await act(async () => {
        document.documentElement.dataset.nativeNavigation = 'route:coalesced';
        document.dispatchEvent(new Event('tingyu-native-navigation'));
        host.setAttribute('inert', '');
        await Promise.resolve();
        host.removeAttribute('inert');
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    });
    expect(measure).toHaveBeenCalledTimes(1);
    expect(bridge.update).toHaveBeenCalledTimes(1);
    expect(bridge.update.mock.calls[0][0]).toMatchObject({ enabled: true, navigation: 'route:coalesced' });
    delete document.documentElement.dataset.nativeNavigation;
});
it('keeps one search bridge over 20 player visits and does no covered layouts or page sends',async()=>{
    const view=useAppViewStore.getState().view;
    const measure=vi.mocked(HTMLElement.prototype.getBoundingClientRect);
    async function route(next:'home'|'player',token:string){
        await act(async()=>{
            useAppViewStore.setState({view:next});
            document.documentElement.dataset.nativeNavigation=token;
            document.dispatchEvent(new Event('tingyu-native-navigation'));
            await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
        });
    }
    try{
        useAppViewStore.setState({view:'home'});
        await act(async()=>root.render(h(Probe,{id:'search',pageKey:'search:qq'})));
        const session=bridge.update.mock.calls[0][0].session;
        const baselineMeasures=measure.mock.calls.length;
        for(let i=0;i<20;i++){
            const calls=bridge.update.mock.calls.length;
            const layouts=measure.mock.calls.length;
            await route('player',`stage:${i}`);
            expect(measure).toHaveBeenCalledTimes(layouts);
            expect(bridge.update).toHaveBeenCalledTimes(calls);
            await route('home',`search:${i}`);
            expect(bridge.update.mock.calls.at(-1)?.[0]).toMatchObject({session,navigation:`search:${i}`});
        }
        expect(measure).toHaveBeenCalledTimes(baselineMeasures+20);
        expect(bridge.update).toHaveBeenCalledTimes(21);
        expect(bridge.remove).not.toHaveBeenCalled();
    }finally{
        useAppViewStore.setState({view});
        delete document.documentElement.dataset.nativeNavigation;
    }
});
it('recovers a retained snapshot from a retired session without executing its action',async()=>{
    await act(async()=>root.render(h(Probe)));const refresh=vi.fn();
    document.addEventListener('tingyu-native-settings-refresh',refresh);
    act(()=>bridge.callback?.({id:'home',session:'retired',key:'old',action:'__refresh',text:'retired-session'}));
    await act(async()=>{await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))});
    expect(refresh).toHaveBeenCalledTimes(1);expect(click).not.toHaveBeenCalled();
    expect(bridge.update).toHaveBeenCalledTimes(2);
    document.removeEventListener('tingyu-native-settings-refresh',refresh);
});

it('never publishes new controls before their native action listener is registered',async()=>{
    const updates=bridge.update.mock.calls.length;
    bridge.update.mockImplementation(async frame=>{
        expect(bridge.callback).toBeTypeOf('function');
        bridge.callback?.({id:'home',session:frame.session,key:frame.model.key,action:'open'});
        return {accepted:true,session:frame.session};
    });
    bridge.callback=null;
    await act(async()=>root.render(h(Probe)));
    expect(bridge.update.mock.calls.length).toBeGreaterThan(updates);
    expect(click).toHaveBeenCalled();
});

it('recovers a transient listener failure while retaining native ownership',async()=>{
    const {nativePages}=await import('@/services/nativePages');
    vi.spyOn(nativePages,'addListener').mockRejectedValueOnce(new Error('temporary bridge failure'));
    await act(async()=>root.render(h(Probe)));
    expect(bridge.update).not.toHaveBeenCalled();expect(host.firstElementChild?.getAttribute('data-native-page')).toBe('true');
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,350))});
    expect(bridge.update).toHaveBeenCalledTimes(1);
    const frame=bridge.update.mock.calls[0][0];
    act(()=>bridge.callback?.({id:'home',session:frame.session,key:frame.model.key,action:'open'}));expect(click).toHaveBeenCalled();
});
