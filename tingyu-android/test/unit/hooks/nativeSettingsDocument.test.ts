// @vitest-environment jsdom
import {act,createElement as h,useRef} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {useNativeSettingsDocument} from '@/hooks/useNativeSettingsDocument';
import {useSettingsModalStore} from '@/stores/useSettingsModalStore';
import {resolveSettingsOverlayBacking,isTabletSettingsDualPane} from '@/utils/nativeShellState';

// test/unit/hooks/nativeSettingsDocument.test.ts
const state=vi.hoisted(()=>({capture:vi.fn(),models:[] as any[]}));
vi.mock('@/services/nativePages',()=>({NATIVE_FIRST:true}));
vi.mock('@/hooks/useNativePage',()=>({useNativePage:(_ref:any,_id:any,_enabled:any,model:any,actions:any)=>{state.models.push({model,actions});}}));
vi.mock('@/services/nativeSettingsSemantic',()=>({captureSemanticSettings:state.capture,settingsPortalSelector:'[role="dialog"]'}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
let root:Root,host:HTMLDivElement;
function Probe({pageKey='options:playback'}:{pageKey?:string}){
 const ref=useRef<HTMLDivElement>(null);useNativeSettingsDocument(ref,true,pageKey,'Settings');
 return h('div',{ref},h('div',{'data-native-live':'true'},h('span',null,'live')),h('button',null,'setting'));
}
it('routes compact discovery sources, sliders and ordering to their existing handlers',async()=>{
 const handle=vi.fn(),back=vi.fn();
 function DiscoveryProbe(){
  const ref=useRef<HTMLDivElement>(null);
  useNativeSettingsDocument(ref,true,'discovery','推荐设置',{key:'discovery',title:'推荐设置',nodes:[
   {id:'source:qq',kind:'source',title:'QQ音乐',value:'1'},
   {id:'exploration',kind:'slider',title:'探索程度',value:'20'},
   {id:'modules',kind:'moduleOrder',title:'模块排序',value:'[]'}
  ]},handle,back);
  return h('div',{ref});
 }
 await act(async()=>root.render(h(DiscoveryProbe)));
 const {model,actions}=state.models.at(-1);
 expect(model.key).toBe('settings:document:discovery');
 expect(state.capture).not.toHaveBeenCalled();
 actions['set:source:qq']({text:'0'});
 actions['act:source:qq']({text:'weight:2'});
 actions['slide:exploration']({value:73});
 actions['act:modules']({text:'toggle:radars'});
 actions.back({});
 expect(handle.mock.calls).toEqual([
  ['source:qq',{text:'0'}],['source:qq',{text:'weight:2'}],
  ['exploration',{value:73}],['modules',{text:'toggle:radars'}]
 ]);
 expect(back).toHaveBeenCalledOnce();
});
beforeEach(()=>{
 vi.useFakeTimers();vi.clearAllMocks();state.models=[];
 vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}});
 Object.defineProperty(document,'fonts',{configurable:true,value:{ready:new Promise(()=>{})}});
 state.capture.mockImplementation(()=>({document:{flow:{key:'qa',title:String(state.capture.mock.calls.length),nodes:[],layout:{id:'body',kind:'column',children:[]}},paints:[],controls:[],areas:[],live:[]},actions:{open:vi.fn()}}));
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(()=>{act(()=>root.unmount());host.remove();vi.useRealTimers();vi.unstubAllGlobals();});
it('ignores preview animation mutations and coalesces discrete form edits',async()=>{
 await act(async()=>root.render(h(Probe)));expect(state.capture).toHaveBeenCalledTimes(1);
 await act(async()=>{const live=host.querySelector('span')!;for(let i=0;i<500;i++){live.style.transform=`translateX(${i}px)`;live.textContent=String(i);}});
 await act(async()=>vi.advanceTimersByTimeAsync(100));expect(state.capture).toHaveBeenCalledTimes(1);
 await act(async()=>{const button=host.querySelector('button')!;for(let i=0;i<100;i++)button.textContent=String(i);});
 await act(async()=>vi.advanceTimersByTimeAsync(48));expect(state.capture).toHaveBeenCalledTimes(2);
});
it('publishes document identity and handlers together and refreshes retired controls',async()=>{
 await act(async()=>root.render(h(Probe)));const before=state.models.at(-1);
 await act(async()=>root.render(h(Probe,{pageKey:'options:visualizer'})));
 const after=state.models.at(-1);expect(after.model.key).toBe('settings:document:options:visualizer');
 expect(after.actions).not.toBe(before.actions);expect(after.model.document.flow.title).toBe('2');
 expect(host.firstElementChild?.getAttribute('data-native-settings-key')).toBe(after.model.key);
 document.dispatchEvent(new Event('tingyu-native-settings-refresh'));
 await act(async()=>vi.advanceTimersByTimeAsync(48));expect(state.capture).toHaveBeenCalledTimes(3);
 await act(async()=>root.unmount());
 expect(document.documentElement.dataset.nativeSettingsDocument).toBeUndefined();
});
it('keeps a matching document and replaces the action handlers',async()=>{
 const first=vi.fn(),second=vi.fn();
 const document={flow:{key:'qa',title:'Same',nodes:[]},paints:[],controls:[],areas:[],live:[]};
 state.capture.mockReturnValueOnce({document,actions:{open:first}})
  .mockReturnValueOnce({document:{...document},actions:{open:second}});
 await act(async()=>root.render(h(Probe)));
 const {actions}=state.models.at(-1),renders=state.models.length;
 globalThis.document.dispatchEvent(new Event('tingyu-native-settings-refresh'));
 await act(async()=>vi.advanceTimersByTimeAsync(48));
 expect(state.capture).toHaveBeenCalledTimes(2);
 expect(state.models).toHaveLength(renders);
 actions.open({});
 expect(first).not.toHaveBeenCalled();expect(second).toHaveBeenCalledOnce();
});
it('captures external portals without observing unrelated page text or styles',async()=>{
 await act(async()=>root.render(h(Probe)));
 const other=document.createElement('div'), portal=document.createElement('div');
 portal.setAttribute('role','dialog');
 try {
  await act(async()=>{document.body.append(other);other.textContent='player';other.className='playing';});
  await act(async()=>vi.advanceTimersByTimeAsync(48));
  expect(state.capture).toHaveBeenCalledTimes(1);
  await act(async()=>other.append(portal));
  await act(async()=>vi.advanceTimersByTimeAsync(48));
  expect(state.capture).toHaveBeenCalledTimes(2);
  await act(async()=>{portal.textContent='new editor state';});
  await act(async()=>vi.advanceTimersByTimeAsync(48));
  expect(state.capture).toHaveBeenCalledTimes(3);
  await act(async()=>portal.remove());
  await act(async()=>vi.advanceTimersByTimeAsync(48));
  expect(state.capture).toHaveBeenCalledTimes(4);
 } finally {other.remove();}
});

it('defers only routed SettingsModal capture and drops a retired destination before the first task',async()=>{
 const store=useSettingsModalStore,prior=store.getState().settingsModalState;
 const oldRoute={isOpen:true,initialTab:'options' as const,initialSubview:'visualizer' as const,initialVisualizerSection:'visualizer' as const,catalogScopes:['lyrics-animation']};
 const newRoute={isOpen:true,initialTab:'options' as const,initialSubview:'appearance' as const};
 const key=(route:typeof oldRoute|typeof newRoute)=>resolveSettingsOverlayBacking(route,isTabletSettingsDualPane()).pageTarget.slice('settings:document:'.length)+'editor:false';
 try{
   store.setState({settingsModalState:oldRoute});
   await act(async()=>root.render(h(Probe,{pageKey:key(oldRoute)})));
   expect(state.capture).not.toHaveBeenCalled();
   store.setState({settingsModalState:newRoute});
   await act(async()=>vi.advanceTimersByTimeAsync(0));
   expect(state.capture).not.toHaveBeenCalled();
   await act(async()=>root.render(h(Probe,{pageKey:key(newRoute)})));
   await act(async()=>vi.advanceTimersByTimeAsync(0));
   expect(state.capture).toHaveBeenCalledTimes(1);
   expect(state.capture.mock.calls[0][1]).toBe(key(newRoute));
 }finally{store.setState({settingsModalState:prior})}
});
it('ignores redundant attribute writes but still observes actual labels and slider bounds',async()=>{
 await act(async()=>root.render(h(Probe)));
 const button=host.querySelector('button')!;
 await act(async()=>button.setAttribute('aria-label','设置'));
 await act(async()=>vi.advanceTimersByTimeAsync(48));
 expect(state.capture).toHaveBeenCalledTimes(2);
 await act(async()=>{for(let i=0;i<80;i++)button.setAttribute('aria-label','设置');});
 await act(async()=>vi.advanceTimersByTimeAsync(96));
 expect(state.capture).toHaveBeenCalledTimes(2);
 await act(async()=>button.setAttribute('title','新内容'));
 await act(async()=>vi.advanceTimersByTimeAsync(48));
 expect(state.capture).toHaveBeenCalledTimes(3);
});
