// @vitest-environment jsdom
import {act,createElement as h} from 'react';
import {createRoot} from 'react-dom/client';
import {expect,it,vi} from 'vitest';
import {useNativeBackButton} from '@/hooks/useNativeBackButton';
import {registerModalBack} from '@/services/modalBackStack';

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
