// @vitest-environment jsdom
import {act,createElement as h} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';
import {useNativeBackButton} from '@/hooks/useNativeBackButton';
import {registerModalBack} from '@/services/modalBackStack';
import {useAppViewStore} from '@/stores/useAppViewStore';
import {useSettingsModalStore} from '@/stores/useSettingsModalStore';

// test/unit/hooks/nativeBackOnce.test.ts
it('consumes each native back ID once while allowing the next physical Back immediately',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 let callback:((e:{eventId:number;overlayOnly?:boolean})=>void)|undefined;
 const navigate=vi.fn(()=>true),exit=vi.fn(async()=>{}),remove=vi.fn(async()=>{});
 (window as any).Capacitor={getPlatform:()=> 'android',Plugins:{FoliaNative:{exitApp:exit,addListener:async(_name:string,cb:typeof callback)=>{callback=cb;return{remove}}}}};
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 function Probe(){useNativeBackButton(navigate);return null;}
 try{
  await act(async()=>root.render(h(Probe)));
  callback?.({eventId:1});callback?.({eventId:1});expect(navigate).toHaveBeenCalledTimes(1);
  callback?.({eventId:2});expect(navigate).toHaveBeenCalledTimes(2);expect(exit).not.toHaveBeenCalled();
  const close=vi.fn();const unregister=registerModalBack(close);
  try{callback?.({eventId:3,overlayOnly:true});expect(close).toHaveBeenCalledTimes(1);}finally{unregister();}
  callback?.({eventId:4,overlayOnly:true});expect(navigate).toHaveBeenCalledTimes(2);expect(exit).not.toHaveBeenCalled();
 }finally{await act(async()=>root.unmount());host.remove();delete (window as any).Capacitor;}
 expect(remove).toHaveBeenCalledTimes(1);
});

it('correlates each Web Back with bounded categorical state, only closes the top layer, then backgrounds without exit',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 let callback:((e:{eventId:number;overlayOnly?:boolean})=>void)|undefined;
 const navigate=vi.fn(()=>false),exit=vi.fn(async()=>{}),background=vi.fn(async()=>{}),record=vi.fn(async(_e:{type:string;message:string;stack:string})=>{});
 const oldApp=useAppViewStore.getState(),oldSettings=useSettingsModalStore.getState();
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 function Probe(){useNativeBackButton(navigate);return null;}
 (window as any).Capacitor={getPlatform:()=> 'android',Plugins:{FoliaNative:{
    exitApp:exit,moveTaskToBack:background,recordRuntimeDiagnostic:record,
    addListener:async(_name:string,cb:typeof callback)=>{callback=cb;return{remove:async()=>{}}},
 }}};
 const modalClose=vi.fn(),unregister=registerModalBack(modalClose);
 try{
    useAppViewStore.setState({view:'player',isPanelOpen:true});
    useSettingsModalStore.setState({settingsModalState:{isOpen:true,initialTab:'options',catalogQuery:'PRIVATE-QUERY-NEVER-LOG'}});
    await act(async()=>root.render(h(Probe)));
    callback?.({eventId:101});callback?.({eventId:101});expect(modalClose).toHaveBeenCalledTimes(1);
    expect(navigate).not.toHaveBeenCalled();unregister();
    const panel=document.createElement('div');panel.setAttribute('role','dialog');document.body.append(panel);
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();panel.remove();useAppViewStore.setState({isPanelOpen:false});}};
    document.addEventListener('keydown',escape,true);
    try{callback?.({eventId:102,overlayOnly:true});}finally{document.removeEventListener('keydown',escape,true);panel.remove();}
    callback?.({eventId:103,overlayOnly:true});expect(navigate).not.toHaveBeenCalled();expect(background).not.toHaveBeenCalled();
    useAppViewStore.setState({view:'home',isPanelOpen:false});
    useSettingsModalStore.setState({settingsModalState:{isOpen:false,initialTab:'options'}});
    callback?.({eventId:104});expect(background).toHaveBeenCalledOnce();expect(exit).not.toHaveBeenCalled();
    const data=record.mock.calls.map(([r])=>({type:r.type,...JSON.parse(r.message),stack:r.stack}));
    expect(data.filter(r=>r.type==='back-web-received').map(r=>r.eventId)).toEqual([101,102,103,104]);
    expect(data).toContainEqual(expect.objectContaining({type:'back-web-duplicate',eventId:101}));
    expect(data).toContainEqual(expect.objectContaining({type:'back-handled',eventId:101,dispatch:'modal',before:expect.objectContaining({view:'player',modalDepth:1,settings:true,panel:true})}));
    expect(data).toContainEqual(expect.objectContaining({type:'back-handled',eventId:102,dispatch:'escape',after:expect.objectContaining({panel:false,domOverlay:false})}));
    expect(data).toContainEqual(expect.objectContaining({type:'back-handled',eventId:103,dispatch:'overlay-gone'}));
    expect(data).toContainEqual(expect.objectContaining({type:'back-to-background',eventId:104,dispatch:'unhandled',result:'background'}));
    expect(JSON.stringify(data)).not.toContain('PRIVATE-QUERY-NEVER-LOG');expect(data.every(r=>r.stack==='')).toBe(true);
 }finally{unregister();await act(async()=>root.unmount());host.remove();delete (window as any).Capacitor;useAppViewStore.setState(oldApp);useSettingsModalStore.setState(oldSettings);}
});
