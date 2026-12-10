// @vitest-environment jsdom
import React,{act,createElement as h} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {useRearSettingsController} from '@/components/modal/settings/useRearSettingsController';
import {rearControlActions} from '@/components/modal/settings/rearControlActions';
import {buildRearControlPage} from '@/components/modal/settings/rearControlModel';
import RearControlView from '@/components/modal/settings/RearControlView';
import type {RearLyricsStatus} from '@/services/rearLyricsControl';

// Exercise actual row -> action map -> controller -> write receipt -> page model.
const bridge=vi.hoisted(()=>({getRearLyricsStatus:vi.fn(),setThemeRearOptions:vi.fn()}));
vi.mock('@/services/rearLyricsControl',()=>({rearLyricsPlugin:()=>bridge,canUseRearLyrics:()=>true,rememberRearControlStatus:vi.fn(),cachedSettingsDeviceCapabilities:()=>null,refreshSettingsDeviceCapabilities:async()=>null}));
vi.mock('react-i18next',()=>({useTranslation:()=>({t:(key:string)=>key})}));
let host:HTMLDivElement,root:Root,status:RearLyricsStatus;
function Probe(){const rear=useRearSettingsController();return h(RearControlView,{model:buildRearControlPage('control',rear,key=>key),actions:rearControlActions(rear,()=>{},()=>{})});}
beforeEach(async()=>{
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);vi.clearAllMocks();
 status={backendMode:'theme',rearHardwareSupported:true,themeAod:true,themeAodDisplayMode:'simple'};
 bridge.getRearLyricsStatus.mockImplementation(async()=>({...status}));
 bridge.setThemeRearOptions.mockImplementation(async(options:any)=>{status={...status,...('aod'in options?{themeAod:options.aod}:{}),...('aodDisplayMode'in options?{themeAodDisplayMode:options.aodDisplayMode}:{})};return {...status};});
 host=document.createElement('div');document.body.appendChild(host);root=createRoot(host);await act(async()=>root.render(h(Probe)));
});
afterEach(()=>{act(()=>root.unmount());host.remove();vi.unstubAllGlobals();});
const radio=(mode:string)=>[...host.querySelectorAll<HTMLButtonElement>('[role=radio]')].find(el=>el.textContent?.includes(mode==='stage'?'rearTheme.aodStage':'rearTheme.aodSimple'))!;
const click=async(el:HTMLElement)=>{await act(async()=>el.click());};
it('whole-row clicks immediately select exactly one option without waiting for a poll',async()=>{
 const reads=bridge.getRearLyricsStatus.mock.calls.length;
 await click(radio('stage'));expect(bridge.setThemeRearOptions).toHaveBeenLastCalledWith({aodDisplayMode:'stage'});
 expect(radio('stage').getAttribute('aria-checked')).toBe('true');expect(radio('simple').getAttribute('aria-checked')).toBe('false');
 expect(bridge.getRearLyricsStatus).toHaveBeenCalledTimes(reads);
 expect(host.querySelector('[role=radiogroup] [role=switch]')).toBeNull();
 await click(radio('stage'));expect(radio('stage').getAttribute('aria-checked')).toBe('true');
 await click(radio('simple'));expect(status.themeAodDisplayMode).toBe('simple');
});
it('hides choices on disable, preserves the preferred mode, and restores it after remount',async()=>{
 await click(radio('stage'));const toggle=()=>host.querySelector<HTMLButtonElement>('[role=switch][aria-label="rearTheme.aod"]')!;
 await click(toggle());expect(host.querySelector('[role=radiogroup]')).toBeNull();expect(status.themeAodDisplayMode).toBe('stage');
 await click(toggle());expect(radio('stage').getAttribute('aria-checked')).toBe('true');
 await act(async()=>{root.unmount();root=createRoot(host);root.render(h(Probe));});
 expect(radio('stage').getAttribute('aria-checked')).toBe('true');
});
it('shows a failed-write error and leaves the persisted selection intact',async()=>{
 bridge.setThemeRearOptions.mockRejectedValueOnce(Error('save failed'));
 await click(radio('stage'));expect(host.textContent).toContain('save failed');
 expect(radio('simple').getAttribute('aria-checked')).toBe('true');expect(status.themeAodDisplayMode).toBe('simple');
});
