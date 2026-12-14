import {themeRearSections} from './themeRearSettings';
import { rearCardKeepAwakeCanToggle } from '../../../services/rearLyricsControl';
import type { RearLyricsStatus } from '../../../services/rearLyricsControl';
import type { NativePageModel, PageSection } from '../../../types/nativePages';
import { rearSettingsCanToggle, rearSettingsHint } from './rearLyricsSettingsModel';

// src/components/modal/settings/rearControlModel.ts
export type RearSettingsPage = 'control'|'advanced'|'guide'|'diagnostics'|'appearance'|'appearance-editor'|'appearance-theme'|'appearance-backup';
export type RearPresentation = { quality?:'auto'|'max'|'eco';manualQuality?:boolean;tapControls?:boolean;available:boolean;snapshot:RearLyricsStatus|null;busy:boolean;failed:boolean;actionFailed:boolean;error?:string };
type Translate=(key:string,options?:Record<string,unknown>)=>string;
export const rearPageKey=(page:RearSettingsPage|'index')=>page==='index'?'settings:index':page==='guide'||page==='diagnostics'||page.startsWith('appearance')?`settings:document:rear-${page}`:`settings:rear:${page}`;
export const rearPageBack=(page:RearSettingsPage)=>page==='control'?'index':page==='appearance-editor'||page==='appearance-theme'||page==='appearance-backup'?'appearance':'control';
export const rearModeLocked=(s:RearLyricsStatus|null,busy:boolean)=>!s||busy||!!(s.enabled||s.active||s.starting||s.sleeping);
export function rearRunLabel(s:RearLyricsStatus|null,failed:boolean,t:Translate):string {
    if(failed)return t('mobileSettings.rearState.failed');
    if(s?.backendMode==='theme')return s.message||t('rearTheme.waiting');
    if(!s)return t('mobileSettings.rearState.detecting');
    if(s.userDismissed)return t('rearHost.dismissed');
    if(s.rendererFailed)return t('rearHost.rendererFailed');
    if(s.starting)return t('mobileSettings.rearState.starting');
    if(s.sleeping)return t('rearControl.sleeping');
    if(s.cameraSuspended||s.yieldingToCamera)return t('rearControl.camera');
    if(s.returnedToSystem)return t('rearBridge.system');
    if(s.active)return t('rearControl.active');
    if(s.enabled)return t('rearControl.waitingDisplay');
    if(typeof s.rearDisplayId==='number'&&s.rearDisplayId<0)return t('mobileSettings.rearState.unsupported');
    return t('mobileSettings.rearState.disabled');
}
export function rearEntrySubtitle(s:RearLyricsStatus|null,failed:boolean,t:Translate){
    return `${s?.backendMode==='theme'?t('rearTheme.mode'):s?.backendMode==='lsp'?'LSP':s?.backendMode==='shizuku'?'Shizuku':t('mobileSettings.rearState.detecting')} · ${rearRunLabel(s,failed,t)}`;
}
/**
 * Rear-display hardware capability check independent of Shizuku authorization state.
 * A device that has not granted Shizuku permission yet still reports rearHardwareSupported=true
 * or rearDisplayId>=0, whereas an ordinary tablet without a rear screen reports neither.
 */
export function hasRearDisplayCapability(s: RearLyricsStatus | null | undefined): boolean {
    if (!s) return false;
    if (typeof s.rearHardwareSupported === 'boolean') return s.rearHardwareSupported;
    return (s.rearDisplayId ?? -1) >= 0
        || s.hostConnected === true
        || s.lspConnected === true
        || s.nativeCardKeepAwakeAvailable === true
        || s.enabled === true
        || s.active === true;
}
export function shouldShowRearLyricsEntry(s: RearLyricsStatus | null | undefined, isTablet: boolean): boolean {
    if (!isTablet) return s?.rearHardwareSupported !== false || (s?.rearDisplayId ?? -1) >= 0 || !('rearHardwareSupported' in (s ?? {}));
    return hasRearDisplayCapability(s);
}
/** Same compact, capability-aware presentation is consumed by Compose and the Web fallback. */
export function buildRearControlPage(page:'control'|'advanced',state:RearPresentation,t:Translate):NativePageModel {
    const s=state.snapshot,backend=s?.backendMode??'shizuku',locked=rearModeLocked(s,state.busy);
    const sections:PageSection[]=[];
    const chips=(id:string,title:string,choices:[string,string][],selected:string,disabled:boolean)=>({id,title,layout:'chips' as const,items:choices.map(([value,label])=>({id:value,title:label,action:`${id}:${value}`,selected:value===selected,disabled:disabled||id==='backend'&&value==='theme'&&s?.rearHardwareSupported!==true}))});
    if(page==='control'){
        sections.push({id:'rear-summary',layout:'rows',items:[{id:'toggle',title:t('rearControl.title'),subtitle:rearEntrySubtitle(s,state.failed,t),action:'rear:toggle',selected:!!s?.enabled,
            secondaryLabel:t(s?.enabled?'options.rearLyricsReturn':'mobileSettings.rearEnable'),disabled:(state.failed&&!s?.enabled)||!rearSettingsCanToggle(s,state.busy)}]});
        if(s?.enabled&&s.returnedToSystem&&!s.starting)sections.push({id:'rear-show',layout:'rows',items:[{id:'show',title:t('rearHost.show'),action:'rear:show',disabled:state.busy}]});
        sections.push({...chips('backend',t('rearBridge.mode'),[['lsp','LSP'],['shizuku','Shizuku'],['theme',t('rearTheme.mode')]],s?backend:'',locked),text:locked&&s?t('rearControl.stopBeforeSwitch'):''});
        const [major,minor,patch] = (s?.themePackageVersion ?? '').split('.').map(Number);
        const themeSupportsQuality = major>1 || major===1 && (minor>2 || minor===2 && patch>=10);
        if(backend !== 'theme' || themeSupportsQuality || !state.manualQuality){
            const quality = chips('quality','背屏画质',[['auto','自动'],['max','原画'],['eco','省电']],state.manualQuality ? state.quality??'auto' : 'auto', false);
            sections.push({...quality,items:quality.items.map(item=>({...item,locked:!state.manualQuality && item.id!=='auto'})),
                text:!state.manualQuality?'随设备负载自动调节，最高为均衡画质。':state.quality==='max'?'原画可能增加耗电和发热。':backend==='theme'?'AOD 刷新由系统主题宿主调度。':''});
        }
        if (backend === 'theme' && !themeSupportsQuality) sections.push({id:'quality-hint',layout:'message',
            text:'请应用 1.2.10 或更新的背屏主题。旧主题的免费自动模式使用简洁歌词样式。'});
        const hint=rearSettingsHint(s);
        const failure=state.error||(state.actionFailed?(s?.message||t('mobileSettings.rearActionFailed')):'')||(state.failed?t('mobileSettings.rearState.failed'):'');
        if(failure||hint)sections.push({id:'rear-notice',layout:'message',text:failure||(hint?t(hint):'')});
        if(backend==='theme'){
            sections.push(...themeRearSections(s,state.busy,t,state.tapControls!==false));
            return {key:rearPageKey(page),title:t('rearControl.title'),leading:'rear:back',trailingLabel:t('mobileSettings.back'),bottomClearance:24,sections};
        }
        const rows=backend==='lsp'?[{id:'module',title:t('rearControl.module'),subtitle:t(s?.lspConnected==null?'rearControl.unknown':s.lspConnected?'rearControl.connected':'rearControl.disconnected')}]:[
            {id:'service',title:t('rearControl.service'),subtitle:t(s?.shizukuAvailable==null?'rearControl.unknown':s.shizukuAvailable?'rearControl.serviceStarted':'rearControl.serviceStopped')},
            {id:'permission',title:t('rearControl.permission'),subtitle:t(s?.shizukuAvailable==null?'rearControl.unknown':!s.shizukuAvailable?'rearControl.serviceStopped':s.authorized==null?'rearControl.unknown':s.authorized?'rearControl.authorized':'rearControl.unauthorized')}];
        if(backend==='lsp')rows.push({id:'host',title:t('rearHost.display'),subtitle:s?.hostActive?t('rearHost.active'):s?.displayMode==='independent'?t('rearHost.fallback'):s?.hostConnected?t('rearHost.waiting'):t('rearHost.disconnected')});
        sections.push({id:'rear-status',title:t('rearControl.status'),layout:'rows',items:[...rows,
            {id:'preference',title:t('rearControl.preference'),subtitle:t(!s?'rearControl.unknown':s.enabled?'rearControl.enabled':'rearControl.disabled')},
            {id:'display',title:t('rearControl.display'),subtitle:rearRunLabel(s,state.failed,t)},
            {id:'refresh',title:t('rearControl.refresh'),action:'rear:refresh',disabled:state.busy}]});
        sections.push({id:'rear-links',layout:'rows',items:[
            {id:'guide',title:t(backend==='lsp'?'rearControl.moduleGuide':'rearControl.authorizationGuide'),subtitle:t('rearControl.guideBrief'),action:'rear:guide'},
            {id:'appearance',title:t('rearAppearance.title'),subtitle:t('rearAppearance.entryHint'),action:'rear:appearance'},
            {id:'tap-controls',title:t('rearControl.tapControls'),subtitle:t('rearControl.tapControlsHint'),action:'rear:tap-controls',selected:state.tapControls!==false},
            {id:'advanced',title:t('rearControl.advanced'),subtitle:t('rearControl.advancedBrief'),action:'rear:advanced'}]});
        if(backend==='shizuku')sections.push({id:'shizuku-display',title:'显示与闲置护屏',layout:'rows',items:[
            {id:'brightness',title:'正常亮度',subtitle:s?.shizukuBrightness===-1||s?.shizukuBrightness==null?'跟随系统':'自定义亮度 · '+s.shizukuBrightness+'%',action:'rear:brightness',disabled:!s},
            {id:'idle-dim',title:'闲置自动降亮',subtitle:s?.shizukuIdleSeconds?s.shizukuIdleSeconds+' 秒后降至 '+(s.shizukuDimBrightness??12)+'%':'关闭',action:'rear:idle',disabled:!s},
            ...(s?.shizukuBrightnessDetail?[{id:'brightness-state',title:'亮度状态',subtitle:s.shizukuBrightnessDetail}]:[]),
        ]});
    }else{
        if(backend==='theme'){sections.push(...themeRearSections(s,state.busy,t,state.tapControls!==false));return{key:rearPageKey(page),title:t('rearTheme.mode'),leading:'rear:back',trailingLabel:t('mobileSettings.back'),bottomClearance:24,sections};}
        if(backend==='shizuku')sections.push({...chips('engine',t('rearControl.engine'),[['plan-a','Plan A'],['legacy','Legacy']],s?.controlEngine??'plan-a',locked),text:t('rearControl.engineBrief')});
        if(backend==='shizuku')sections.push({...chips('route',t('rearControl.lockedRoute'),[['auto','Auto'],['reuse','Reuse'],['migrate','Migrate']],s?.lockedRoute??'auto',!s||state.busy),text:t('rearControl.routeBrief')});
        if(backend==='lsp')sections.push({id:'rear-aod',title:t('rearControl.cardPower'),layout:'rows',items:[
            {id:'aod',title:t('rearControl.followAod'),subtitle:t('rearControl.followAodHint'),action:'rear:aod',selected:s?.nativeCardAod!==false,disabled:!s||state.busy},
            {id:'keep-awake',title:t('rearControl.keepAwake'),subtitle:t(!s?.nativeCardKeepAwakeAvailable?'rearControl.keepAwakeUnavailable':s?.nativeCardKeepAwakeActive?'rearControl.keepAwakeActive':s?.nativeCardKeepAwake?'rearControl.keepAwakeWaiting':'rearControl.keepAwakeHint'),action:'rear:keep-awake',selected:s?.nativeCardKeepAwake===true,disabled:state.busy||!rearCardKeepAwakeCanToggle(s)}]});
        if(backend==='shizuku')sections.push({id:'rear-sleep',title:t('rearControl.power'),layout:'rows',items:[{id:'cover-sleep',title:t('mobileEnhancements.rearCoverSleep'),
            subtitle:t(s?.sleepUnsupported?'rearControl.sleepUnsupported':s?.sensorAvailable?'rearControl.sleepBrief':'rearControl.sensorUnavailable'),
            action:'rear:cover',secondaryLabel:t(s?.coverSleepEnabled?'rearControl.enabled':'rearControl.disabled'),selected:!!s?.coverSleepEnabled,
            disabled:!s||state.busy||(!s.coverSleepEnabled&&(s.sensorAvailable!==true||s.sleepUnsupported===true))}]});
        if(state.error)sections.push({id:'rear-error',layout:'message',text:state.error});
        sections.push({id:'rear-compatibility',title:t('rearControl.compatibility'),layout:'rows',items:[
            {id:'controller',title:t('rearControl.currentMode'),subtitle:backend==='lsp'?'LSP / LSPosed':'Shizuku'},
            {id:'adaptation',title:t('mobileSettings.rearAdaptation'),subtitle:[s?.build==null?'':`r${s.build}`,(s?.rearDisplayId??-1)>=0?t('options.rearLyricsDetected',{id:s?.rearDisplayId}):t('mobileSettings.rearState.unsupported')].filter(Boolean).join(' · ')},
            ...(s?.lastLaunchRoute?[{id:'last-route',title:t('rearControl.lastRoute'),subtitle:s.lastLaunchRoute}]:[]),
            {id:'guide',title:t('mobileSettings.startupGuide'),action:'rear:guide'}]});
    }
    return {key:rearPageKey(page),title:t(page==='control'?'rearControl.title':'rearControl.advanced'),leading:'rear:back',trailingLabel:t('mobileSettings.back'),bottomClearance:24,sections};
}
function displayChoice(value:number|undefined,choices:number[],labels:string[]){const index=choices.indexOf(value??(choices[0]===-1?-1:0));return '当前：'+labels[Math.max(0,index)];}
