// @vitest-environment jsdom
import {act,createElement as h} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import LxSourceDialog from '@/components/audio-tools/LxSourceDialog';
import PlatformAccountsPage from '@/components/modal/settings/PlatformAccountsPage';
import {useLxSourceStore,DEFAULT_LX_POLICY} from '@/stores/useLxSourceStore';
import {useOnlineProviderAccountStore} from '@/stores/useOnlineProviderAccountStore';
import {captureSemanticSettings} from '@/services/nativeSettingsSemantic';
import MobileRandomVisualizerSettings from '@/components/modal/settings/MobileRandomVisualizerSettings';
import SourceRelaySettingsSection from '@/components/modal/settings/SourceRelaySettingsSection';
import DiscoverySettingsPage from '@/components/modal/settings/DiscoverySettingsPage';
import {useVisualizerSettingsStore} from '@/stores/useVisualizerSettingsStore';
import {VISUALIZER_REGISTRY} from '@/components/visualizer/registry';
import {useSourceRelaySettings} from '@/stores/useSourceRelaySettings';
import {useDiscoverySettingsStore} from '@/stores/useDiscoverySettingsStore';

// Render real state hosts and invoke their actual business callbacks.
const fixture=vi.hoisted(()=>({methods:vi.fn(async()=>[{id:'qq',labelKey:'QQ登录'},{id:'wechat',labelKey:'微信登录'}]),
    check:vi.fn(async()=>({capabilities:{tx:{qualitys:['128k']}}})),panel:null as any,
    nativeDocument:vi.fn(),
    settings:{settingsModalState:{isOpen:true,returnToIndex:true,catalogScopes:undefined as string[]|undefined,subviewBackStack:[{catalogCategory:'sources-library'}]},returnSettingsToIndex:vi.fn()},
    providers:[{providerId:'netease',displayName:'网易云音乐',requiresAccount:true,availability:{configured:true}},
        {providerId:'qq',displayName:'QQ音乐',requiresAccount:true,availability:{configured:true}},
        {providerId:'lx-wy',displayName:'洛雪 · 网易云',requiresAccount:false,availability:{configured:true}}]}));
vi.mock('@/hooks/useNativeSettingsDocument',()=>({useNativeSettingsDocument:(...args:unknown[])=>fixture.nativeDocument(...args)}));
vi.mock('@/services/discovery/service',()=>({discoverySources:()=>fixture.providers.filter(p=>p.requiresAccount)}));
vi.mock('@/services/lxSource/management',()=>({checkLxScript:fixture.check,loadLxScriptUrl:vi.fn()}));
vi.mock('@/components/shared/OperationPanel',async()=>{const {createElement}=await import('react');return {default:(props:any)=>{
    if(props.id==='lx-inspection')fixture.panel=props.panel;
    return props.panel?createElement('div',{'data-test-panel':props.id},props.panel.title):null;
}};});
vi.mock('@/stores/useSettingsModalStore',()=>({useSettingsModalStore:Object.assign((select:any)=>select(fixture.settings),{getState:()=>fixture.settings})}));
vi.mock('@/services/nativePages',()=>({NATIVE_FIRST:true,absolutePageImage:(s:string)=>s}));
vi.mock('@/services/onlineMusic/omni',()=>({omni:{activateLxSource:vi.fn(),subscribeProviders:()=>()=>{},getProviderRegistryVersion:()=>0,
    getProviderSummaries:()=>fixture.providers,getProviderCapabilities:()=>({search:true,playback:true}),getProviderLabel:(id:string)=>fixture.providers.find(p=>p.providerId===id)?.displayName??id,
    getLoginForm:()=>null,resolveQrLoginMethods:fixture.methods}}));
vi.mock('@/components/shared/useLiquidReduced',()=>({useLiquidReduced:()=>true}));
vi.mock('@/library/suites/mobile/native/sheetThemeTokens',()=>({useSheetThemeTokens:()=>({pageBg:'#fff',text:'#111',muted:'#666',accent:'#a54',cardBg:'#fafafa',border:'#ddd'})}));
const initial=useLxSourceStore.getState();
const initialVisualizer=useVisualizerSettingsStore.getState();
const initialRelay=useSourceRelaySettings.getState();
const initialDiscovery=useDiscoverySettingsStore.getState();
let root:Root;
beforeEach(()=>{
    fixture.panel=null;fixture.check.mockClear();
    fixture.nativeDocument.mockClear();fixture.settings.settingsModalState.catalogScopes=undefined;
    vi.stubGlobal('ResizeObserver',class {observe(){} unobserve(){} disconnect(){}});
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);vi.stubGlobal('PointerEvent',MouseEvent);
    vi.stubGlobal('matchMedia',()=>({matches:false,addEventListener:()=>{},removeEventListener:()=>{}}));
    const host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());useLxSourceStore.setState(initial);useVisualizerSettingsStore.setState(initialVisualizer);useSourceRelaySettings.setState(initialRelay);useDiscoverySettingsStore.setState(initialDiscovery);document.body.replaceChildren();vi.unstubAllGlobals();});

it('keeps every script in inline sort mode, saves on Done and removes duplicate entries',async()=>{
    const script=(id:string)=>({id,name:`音源${id}`,version:'1',code:'',author:'Author',description:'Only in details',homepage:'',capabilities:{}});
    useLxSourceStore.setState({extensionEnabled:true,scripts:[script('a'),script('b')],activeId:'a',policy:{...DEFAULT_LX_POLICY,scriptOrder:['a','b']},scriptStatus:{}});
    await act(async()=>root.render(h(LxSourceDialog,{isDaylight:true})));
    const page=()=>document.querySelector<HTMLElement>('[data-folia-settings-panel]')!;
    const capture=()=>captureSemanticSettings(page(),'lxSources','第三方音源管理');
    expect(page().textContent).not.toContain('已安装音源');
    expect(page().textContent).not.toContain('导入并启用');
    expect(page().textContent).not.toContain('Only in details');
    expect(page().querySelectorAll('section')).toHaveLength(2);
    const sort=capture().document.flow!.nodes.find(n=>n.title==='调整排序')!;
    await act(async()=>capture().actions[`act:${sort.id}`]({}));
    const order=capture().document.flow!.nodes.find(n=>n.kind==='reorder')!;
    expect(order.inputType).toBe('inline-order');
    expect(order.options?.map(o=>o.value)).toEqual(['a','b']);
    await act(async()=>capture().actions[`act:${order.id}`]({text:'["b","a"]'}));
    expect(useLxSourceStore.getState().policy.scriptOrder).toEqual(['a','b']);
    const done=capture().document.flow!.nodes.find(n=>n.title==='完成排序')!;
    await act(async()=>capture().actions[`act:${done.id}`]({}));
    expect(useLxSourceStore.getState().policy.scriptOrder).toEqual(['b','a']);
    expect(useLxSourceStore.getState().activeId).toBe('b');
    expect(JSON.parse(localStorage.getItem('tingyu_lx_sources_v1')!).policy.scriptOrder).toEqual(['b','a']);
    expect(page().querySelectorAll('section')).toHaveLength(2);
});

it('opens the complete accounts page directly with avatar, Manage and usable Login',async()=>{
    useOnlineProviderAccountStore.getState().updateAccount('netease',{status:'authenticated',hydration:'ready',freshness:'fresh',user:{id:'test',nickname:'已登录用户',avatarUrl:'https://example.com/avatar.jpg'}});
    useOnlineProviderAccountStore.getState().updateAccount('qq',{status:'anonymous',hydration:'ready',freshness:'fresh',user:null});
    await act(async()=>root.render(h(PlatformAccountsPage,{onClose:()=>{}})));
    expect(document.querySelector('img[src="https://example.com/avatar.jpg"]')).not.toBeNull();
    expect(document.body.textContent).not.toContain('洛雪 · 网易云');
    const find=(text:string)=>[...document.querySelectorAll('button')].find(b=>b.textContent?.trim()===text)!;
    expect(find('管理')).toBeDefined();expect(find('登录')).toBeDefined();
    await act(async()=>find('管理').click());
    expect(document.body.textContent).toContain('重新校验');
    await act(async()=>root.unmount());
    const host=document.createElement('div');document.body.append(host);root=createRoot(host);
    await act(async()=>root.render(h(PlatformAccountsPage,{onClose:()=>{}})));
    await act(async()=>find('登录').click());
    expect(fixture.methods).toHaveBeenCalledWith('qq');
    expect(document.body.textContent).toContain('请选择登录方式');
});

it('uses one compact random-style row and preserves the selected pool while disabled',async()=>{
    const pool=VISUALIZER_REGISTRY.slice(0,2).map(entry=>entry.mode);
    useVisualizerSettingsStore.setState({randomVisualizerModePerSong:false,randomVisualizerModes:pool});
    await act(async()=>root.render(h<{embedded?:boolean}>(MobileRandomVisualizerSettings,{embedded:true})));
    const toggle=()=>document.querySelector<HTMLButtonElement>('[role="switch"]')!;
    expect(toggle().closest('[data-settings-row]')?.querySelector('[data-settings-description]')?.textContent).toContain('切歌时');
    expect(document.querySelector('[data-native-multi]')).toBeNull();
    expect(document.querySelector('[data-settings-layout="card"]')).toBeNull();
    await act(async()=>toggle().click());
    const control=document.querySelector<HTMLElement>('[data-native-multi]')!;
    expect(JSON.parse(control.dataset.nativeOptions!)).toHaveLength(VISUALIZER_REGISTRY.length);
    expect(control.textContent).toContain(`${pool.length}/${VISUALIZER_REGISTRY.length}`);
    await act(async()=>toggle().click());
    expect(document.querySelector('[data-native-multi]')).toBeNull();
    expect(useVisualizerSettingsStore.getState().randomVisualizerModes).toEqual(pool);
});

it('binds official relay order separately from scripts and existing music source order',async()=>{
    useSourceRelaySettings.setState({enabled:true,official:true,providerOrder:['netease','qq'],disabledProviders:[]});
    useLxSourceStore.setState({policy:{...DEFAULT_LX_POLICY,scriptOrder:['script-b','script-a']}});
    const musicOrder=[...useDiscoverySettingsStore.getState().sourceOrder];
    await act(async()=>root.render(h(SourceRelaySettingsSection,{cardClass:''})));
    const capture=()=>captureSemanticSettings(document.body,'relay','智能音源接力');
    const order=capture().document.flow!.nodes.find(n=>n.kind==='reorder')!;
    expect(order.title).toBe('调整排序');
    expect(order.options?.map(o=>o.value)).toEqual(['netease','qq']);
    expect(document.body.textContent).not.toContain('洛雪 · 网易云');
    await act(async()=>capture().actions[`act:${order.id}`]({text:'["qq","netease"]'}));
    expect(useSourceRelaySettings.getState().providerOrder).toEqual(['qq','netease']);
    expect(useLxSourceStore.getState().policy.scriptOrder).toEqual(['script-b','script-a']);
    expect(useDiscoverySettingsStore.getState().sourceOrder).toEqual(musicOrder);
    const official=[...document.querySelectorAll<HTMLButtonElement>('[role="switch"]')].find(b=>b.ariaLabel==='官方平台接力')!;
    await act(async()=>official.click());
    expect(document.querySelector('[data-native-order]')).toBeNull();
    expect(useSourceRelaySettings.getState().providerOrder).toEqual(['qq','netease']);
});

it('opens the original operational music source sorter directly without changing its business settings',async()=>{
    fixture.settings.settingsModalState.catalogScopes=['sourceOrder'];
    const relayOrder=[...useSourceRelaySettings.getState().providerOrder];
    await act(async()=>root.render(h(DiscoverySettingsPage,{onClose:()=>{}})));
    const args=fixture.nativeDocument.mock.calls.at(-1)!;
    expect(args[4].title).toBe('音乐来源排序');
    expect(args[4].nodes.map((n:{id:string})=>n.id)).toEqual(['sourceOrder','resetSourceOrder']);
    await act(async()=>args[5]('sourceOrder',{text:'["qq","netease","local"]'}));
    expect(useDiscoverySettingsStore.getState().sourceOrder.slice(0,3)).toEqual(['qq','netease','local']);
    expect(useSourceRelaySettings.getState().providerOrder).toEqual(relayOrder);
});

it('keeps global preference on the home page and binds honest inspection results only to its script',async()=>{
    const script=(id:string)=>({id,name:`音源${id}`,code:`/** @name 音源${id} */\nconst fixture=true;`,version:'1',author:'Test',description:'long script explanation',homepage:'',capabilities:{}});
    useLxSourceStore.setState({extensionEnabled:true,scripts:[script('a'),script('b')],activeId:'a',policy:{...DEFAULT_LX_POLICY,scriptOrder:['a','b']},scriptStatus:{}});
    await act(async()=>root.render(h(LxSourceDialog,{isDaylight:true})));
    const page=()=>document.querySelector<HTMLElement>('[data-folia-settings-panel]')!;
    const capture=()=>captureSemanticSettings(page(),'lxSources','第三方音源管理');
    const preference=capture().document.flow!.nodes.find(n=>n.title==='播放来源偏好')!;
    await act(async()=>capture().actions[`set:${preference.id}`]({text:'lx-first'}));
    expect(useLxSourceStore.getState().policy.routing).toBe('lx-first');expect(useLxSourceStore.getState().policy.scriptFallback).toBe(false);
    const detail=capture().document.flow!.nodes.find(n=>n.title.includes('详情'))!;
    await act(async()=>capture().actions[`act:${detail.id}`]({}));
    expect(page().querySelector('[aria-label="播放来源偏好"]')).toBeNull();
    expect(page().textContent).not.toContain('全局播放');expect(page().textContent).not.toContain('新音源 URL');
    expect(page().textContent).toContain('音源基本信息');
    const check=capture().document.flow!.nodes.find(n=>n.title==='检查音源')!;
    await act(async()=>capture().actions[`act:${check.id}`]({}));
    expect(fixture.check).toHaveBeenCalledTimes(1);
    expect(useLxSourceStore.getState().scriptStatus.a.inspection?.items.map(i=>i.result)).toEqual(['success','success','success','not-tested','not-tested','not-applicable']);
    expect(useLxSourceStore.getState().scriptStatus.b).toBeUndefined();
    expect(fixture.panel.title).toBe('音源检测结果');
});

it('removes account and source-extension duplicates from the normal discovery model',async()=>{
    await act(async()=>root.render(h(DiscoverySettingsPage,{onClose:()=>{}})));
    const nodes=fixture.nativeDocument.mock.calls.at(-1)![4].nodes;
    expect(nodes.some((n:{id:string})=>['accountsAndExtensions','openAccounts','manageSources'].includes(n.id))).toBe(false);
    expect(nodes.some((n:{id:string})=>n.id==='sourceOrder')).toBe(true);
});
