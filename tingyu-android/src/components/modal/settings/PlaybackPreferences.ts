import { useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import { useNativeSettingsDocument } from '../../../hooks/useNativeSettingsDocument';
import { chromeNative } from '../../../services/nativeChrome';
import { useSettingsModalStore } from '../../../stores/useSettingsModalStore';
import { useAudioSettingsStore } from '../../../stores/useAudioSettingsStore';
import { useSleepTimerStore } from '../../../stores/useSleepTimerStore';
import { usePlaybackEngineTestStore } from '../../../stores/usePlaybackEngineTestStore';
import { useAutomixSettingsStore } from '../../../stores/useAutomixSettingsStore';
import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';
import { isNeteaseScrobbleReady } from '../../../services/onlineMusic/playbackReportGate';
import { openNativeSleepTimer } from '../../../services/nativePlayerSleep';
import { CROSSFADE_MIN_SEC, CROSSFADE_MAX_SEC } from '../../../services/automix/crossfadePlanner';
import { canAnalyseTracks } from '../../../services/automix/transitionStrategy';
import { transitionCapabilities } from '../../../services/automix/stems';
import { announceTransition } from '../../../services/automix/transitionCue';
import { PLAYBACK_TEST_SESSION_ENGINE } from '../../../utils/playbackEngineTestBuild';
import { resolveSettingsOverlayBacking } from '../../../utils/nativeShellState';
import { useLxSourceStore } from '../../../stores/useLxSourceStore';
import { useSourceRelaySettings } from '../../../stores/useSourceRelaySettings';
import { omni } from '../../../services/onlineMusic/omni';
import { handleSettingsPaneBack } from './settingsSplitNavigation';
import { createFlowBuilder, hintOf, toFlow, type FlowBuilder } from './flow/flowBuilder';
import { useAudioCacheStatus } from './useAudioCacheStatus';
import type { NativeSettingsFlowNode } from '../../../types/nativeSettingsDocument';

const queue = ['queueSettings','queueAddition','autoSkipUnplayable','shuffleRoundNoRepeat','allowSimultaneousPlayback'];
const output = ['audioOutputSettings','playbackFade','usbAudioOutput'];
const supported = new Set([...queue, ...output, 'playbackStartup','sourceRelayQuick','sleepTimerQuick',
    'transitionSettings','scrobbleSettings']);
export function supportsPlaybackFlow(scopes:readonly string[]) {
    return scopes.length === 1 && scopes[0] === 'sourceRelay' ||
        scopes.length > 0 && scopes.every(key => supported.has(key));
}

type Props = {scopes:readonly string[]; onClose:()=>void};

function usePlaybackPage(b:FlowBuilder, scopes:readonly string[], onClose:()=>void) {
    const settings = useSettingsModalStore(s=>s.settingsModalState);
    const root = useRef<HTMLElement>(null);
    const key = resolveSettingsOverlayBacking(settings).pageTarget.slice('settings:document:'.length);
    const focus = settings.catalogFocusScope ?? settings.initialAnchor?.id;
    const parent = focus && queue.includes(focus) ? 'queueSettings' : focus && output.includes(focus) ? scopes.find(v=>output.includes(v)) : focus;
    const anchor = 'anchor:' + parent;
    const selected = b.nodes.find(n=>n.id === anchor);
    const title = settings.catalogTitle || selected?.title || b.nodes[0]?.title || scopes[0];
    const flow = toFlow(key,title,selected ? anchor : '',b);
    useNativeSettingsDocument(root,true,key,title,flow,(id,event)=>b.handlers[id]?.(event),
        ()=>handleSettingsPaneBack(settings.returnToIndex,onClose));
}

function group(b:FlowBuilder,scope:string,title:string,hint?:string) {
    b.nodes.push({id:'anchor:'+scope,kind:'group',title,hint});
}

function choices(b:FlowBuilder,id:string,value:string,options:NonNullable<NativeSettingsFlowNode['options']>,
    change:(next:string)=>void,disabled=false) {
    b.nodes.push({id,kind:'select',title:'',inputType:'cards',options,value,disabled});
    b.handlers[id]=event=>{
        const next=options.find(o=>o.value===event?.text);
        if (!disabled && next && !next.disabled && next.value!==value) change(next.value);
    };
}

// Only the direct relay page subscribes to provider discovery, accounts and scripts.
export function RelayPreferences({scopes,onClose}:Props) {
    useSyncExternalStore(omni.subscribeProviders,omni.getProviderRegistryVersion);
    const relay=useSourceRelaySettings();
    const lx=useLxSourceStore();
    const skip=useAudioSettingsStore(s=>s.autoSkipUnplayable);
    useOnlineProviderAccountStore(s=>s.accounts);
    const b=createFlowBuilder('relay','智能音源接力');
    group(b,'sourceRelay','智能音源接力');
    b.toggle('relay','自动音源接力',relay.enabled,enabled=>relay.update({enabled}),{hint:'当前来源不可播放时，自动尝试其他来源。'});
    if(relay.enabled) {
        b.group('官方音乐平台');
        b.toggle('official','官方平台接力',relay.official,official=>relay.update({official}));
        if(relay.official) {
            const list=omni.getProviderSummaries().filter(p=>p.availability.configured && !p.providerId.startsWith('lx-')
                && omni.getProviderCapabilities(p.providerId).search && omni.getProviderCapabilities(p.providerId).playback);
            const ids=[...new Set([...relay.providerOrder,...list.map(p=>p.providerId)])].filter(id=>list.some(p=>p.providerId===id));
            const options=ids.map(value=>({value,label:list.find(p=>p.providerId===value)!.displayName}));
            b.nodes.push({kind:'reorder',id:'providerOrder',title:'调整排序',options});
            b.handlers.providerOrder=event=>{
                let order:unknown;
                try {order=JSON.parse(event?.text || 'null');} catch {return;}
                if(Array.isArray(order) && order.length===ids.length && new Set(order).size===ids.length
                    && order.every(id=>ids.includes(id))) relay.update({providerOrder:order});
            };
            const disabled=relay.disabledProviders ?? [];
            ids.forEach((id,i)=>{
                const p=list.find(row=>row.providerId===id)!;
                b.toggle('provider-'+id,(i+1)+'. '+p.displayName,!disabled.includes(id),
                    active=>relay.update({disabledProviders:active ? disabled.filter(v=>v!==id) : [...disabled,id]}),
                    {hint:p.status==='authenticated'?'已登录':p.status==='anonymous'?'未登录 · 可尝试公开资源':'登录状态待确认'});
            });
        }
        b.group('第三方音源');
        b.toggle('scripts','第三方音源接力',lx.policy.scriptFallback,scriptFallback=>{
            if (lx.extensionEnabled) lx.setPolicy({scriptFallback});
        },{disabled:!lx.extensionEnabled});
        b.action('manage','管理第三方音源 · 已导入 '+lx.scripts.length+'/16',()=>lx.show());
        b.group('其他设置');
        b.toggle('notify','显示接力成功提示',relay.notify,notify=>relay.update({notify}));
        b.select('afterRelay','全部接力失败时的处理方式',skip?'next':'stop',
            [{value:'next',label:'自动下一首'},{value:'stop',label:'停止并提示'}],value=>{
                if(value==='next'||value==='stop') useAudioSettingsStore.getState().handleToggleAutoSkipUnplayable(value==='next');
            });
    }
    usePlaybackPage(b,scopes,onClose);
    return null;
}

export function PlaybackPreferences({scopes,onClose}:Props) {
    const {t,i18n}=useTranslation();
    const has=(scope:string)=>scopes.includes(scope);
    const [open,setOpen]=useState(false);
    const [status,setStatus]=useState<'busy'|'failed'|'idle'>('idle');
    const applying=useRef(false);
    const engine=usePlaybackEngineTestStore();
    const mix=useAutomixSettingsStore();
    const cache=useAudioCacheStatus(has('transitionSettings') && mix.transitionMode==='automix');
    const values=useAudioSettingsStore(useShallow(s=>({
        launch:s.autoPlayOnLaunch,fade:s.playbackFadeEnabled,queue:s.queueAddBehavior,
        skip:s.autoSkipUnplayable,shuffle:s.shuffleRoundNoRepeat,simultaneous:s.allowSimultaneousPlayback,
        report:s.neteaseScrobbleEnabled,transcode:s.enableTranscodeFallback,
    })));
    useOnlineProviderAccountStore(s=>has('scrobbleSettings')?s.accounts.netease?.status:undefined);
    const mins=useSleepTimerStore(s=>!has('sleepTimerQuick') || !s.sleepTimerEnabled?0:s.sleepTimerWaiting?-1:
        Math.max(1,Math.ceil(s.sleepTimerRemainingMs/60000)));
    const audio=useAudioSettingsStore.getState();
    const b=createFlowBuilder('playback',t('mobileSettings.playbackStartup'));
    if(has('playbackStartup')){
        group(b,'playbackStartup',t('mobileSettings.playbackStartup'));
        b.toggle('autoPlayOnLaunch',t('options.autoPlayOnLaunch'),values.launch,audio.handleToggleAutoPlayOnLaunch,
            {hint:t('mobileSettings.autoPlayDescription')});
        b.group(t('playbackEngine.title'),t('playbackEngine.description'));
        const label=(id:string)=>t('playbackEngine.'+(id==='media3'?'native':id==='web'?'compatible':'pending'));
        choices(b,'engine',engine.selected,['media3','web'].map(value=>({value,label:label(value)})),next=>{
            if(!applying.current && (next==='media3'||next==='web'))engine.select(next);
        },status==='busy');
        b.note(t('playbackEngine.actual',{engine:label(engine.actual)})+
            (engine.selected!==engine.actual || engine.reason!=='native-selected' ?
                ' · '+t('playbackEngine.reason.'+engine.reason,{defaultValue:engine.reason}):''));
        if(engine.selected!==PLAYBACK_TEST_SESSION_ENGINE)b.note(t('playbackEngine.pendingApply',
            {defaultValue:'已更改引擎选择，请点击下方「停止播放并应用」重新加载生效'}),'accent');
        b.action('applyEngine',t('playbackEngine.apply'),()=>{
            if(applying.current)return;
            applying.current=true;
            setStatus('busy');
            void import('../../../services/playbackEngineTest').then(api=>api.applyPlaybackEngine(engine.selected))
                .then(()=>setStatus('idle'),()=>setStatus('failed')).finally(()=>{applying.current=false;});
        },{disabled:status==='busy'});
        b.note(t('playbackEngine.note'));
        if(status==='failed')b.note(t('playbackEngine.failed'),'error');
    }
    if(output.some(has)){
        group(b,scopes.find(v=>output.includes(v))!,t('options.audioOutputSettings'));
        if(has('audioOutputSettings')||has('usbAudioOutput')) b.action('usbAudioOutput','USB 音频输出（USB 独占 / Bit-Perfect）',
            ()=>{void chromeNative.openUsbAudioSettings().catch(()=>{});},
            {hint:'配置 USB DAC 独占驱动、Bit-Perfect 原始直通、UAC 硬件音量与 Hi-Fi Pro 权益'});
        if(!has('usbAudioOutput')||has('audioOutputSettings')||has('playbackFade'))
            b.toggle('playbackFade',t('options.playbackFade'),values.fade,audio.handleTogglePlaybackFade,{hint:t('options.playbackFadeDesc')});
        if(window.electron?.requestTranscodeFallback)b.toggle('transcode',t('options.transcodeFallback'),values.transcode,
            audio.handleToggleTranscodeFallback,{hint:t('options.transcodeFallbackDesc')});
    }
    if(queue.some(has)){
        group(b,'queueSettings',t('options.queueSettings'));
        b.note(t('options.queueDefaultBehavior')+'\n'+t('options.queueDefaultBehaviorDesc'));
        choices(b,'queueAddition',values.queue,['append','next'].map((value,i)=>{
            const prefix=i?'options.queueNext':'options.queueAppend';
            return {value,label:t(prefix+'Label'),subtitle:t(prefix+'Desc')};
        }),next=>{if(next==='append'||next==='next')audio.handleSetQueueAddBehavior(next);});
        b.toggle('autoSkipUnplayable',t('options.autoSkipUnplayable'),values.skip,audio.handleToggleAutoSkipUnplayable,
            {hint:t('options.autoSkipUnplayableDesc')});
        b.toggle('shuffleRoundNoRepeat',t('options.shuffleRoundNoRepeat'),values.shuffle,audio.handleToggleShuffleRoundNoRepeat,
            {hint:t('options.shuffleRoundNoRepeatDesc')});
        b.toggle('simultaneous',t('options.allowSimultaneousPlayback'),values.simultaneous,audio.handleToggleAllowSimultaneousPlayback,
            {hint:t('options.allowSimultaneousPlaybackDesc')});
    }
    if(has('sourceRelayQuick')){
        group(b,'sourceRelayQuick','智能音源接力');
        b.action('goRelay','智能音源接力',()=>useSettingsModalStore.getState().pushSettingsDestination({
            initialSubview:'playback',catalogScopes:['sourceRelay'],catalogTitle:'智能音源接力'}));
    }
    if(has('transitionSettings')){
        const analyse=canAnalyseTracks();
        const caps=transitionCapabilities();
        const disabled=!mix.automixEnabled;
        group(b,'transitionSettings',t('options.transitionSettings'));
        b.toggle('enableMix',t('options.transitionEnable'),mix.automixEnabled,mix.handleToggleAutomix);
        b.note(t('options.transitionMode'));
        choices(b,'strategy',mix.transitionMode,['crossfade','automix'].map((value,i)=>{
            const prefix=i?'options.transitionAutomix':'options.transitionCrossfade';
            const state=value!==mix.transitionMode?'':t(i&&!analyse?'options.transitionFellBack':'options.transitionActive');
            return {value,label:t(prefix),subtitle:hintOf(t(prefix+'Desc'),state),disabled:!!i&&!analyse};
        }),next=>{if(next==='crossfade'||next==='automix')mix.handleSetTransitionMode(next);},disabled);
        if(mix.transitionMode==='crossfade'){
            b.slider('crossfade',t('options.crossfadeMaxSeconds'),mix.crossfadeMaxSec,CROSSFADE_MIN_SEC,CROSSFADE_MAX_SEC,
                1,'s',next=>{if(!disabled && Number.isFinite(next))mix.handleSetCrossfadeMaxSec(next);},{disabled,
                    hint:t('options.crossfadeSecondsValue',{seconds:mix.crossfadeMaxSec})});
        } else {
            const data=cache.status;
            if(!analyse) b.note(t('options.transitionAutomixUnavailable'));
            else if(data || cache.error) b.action('cache',t('audioCache.manage'),()=>{
                if(!disabled)useSettingsModalStore.getState().openSettings('options','storage');
            },{disabled,hint:t(!data?'audioCache.error':data.cached>0?'audioCache.analysisReady':
                data.enabled||data.autoPlaylist?'audioCache.analysisWaiting':'audioCache.analysisOff')});
            b.note(t(caps.full?'options.transitionEngineFull':'options.transitionEngineLite')+'\n'+
                t(caps.full?'options.transitionEngineFullDesc':'options.transitionEngineLiteDesc'));
            b.toggle('performance',t('options.transitionPerformance'),mix.transitionPerformance && caps.stems,
                active=>{if(!disabled && caps.stems)mix.handleToggleTransitionPerformance(active);},
                {disabled:disabled||!caps.stems,hint:t(caps.stems?'options.transitionPerformanceDesc':'options.transitionPerformanceNeedsStems')});
            const labels=[t('options.transitionAnimationRing'),t('options.transitionAnimationCard')];
            const selected=[mix.transitionAnimation,mix.transitionAnimationCard];
            b.action('animation',t('options.transitionAnimation'),()=>{if(!disabled)setOpen(x=>!x);},
                {disabled,hint:hintOf(t('options.transitionAnimationDesc'),labels.filter((_,i)=>selected[i]).join(' · ') ||
                    t('options.transitionAnimationOff')),icon:open?'chevron-up':'chevron-down'});
            if(open)(['ring','card'] as const).forEach((preview,i)=>{
                b.toggle(preview,labels[i],selected[i],next=>{
                    if(disabled)return;
                    (i?mix.handleToggleTransitionAnimationCard:mix.handleToggleTransitionAnimation)(next);
                    if(next)announceTransition({seconds:10,crossover:0.55,periodSec:0.5,preview});
                },{disabled,hint:t(i?'options.transitionAnimationCardDesc':'options.transitionAnimationRingDesc')});
            });
        }
    }
    if(has('sleepTimerQuick')){
        const zh=i18n.resolvedLanguage?.startsWith('zh');
        const hint=mins<0?(zh?'已启用 · 播完当前歌曲暂停':'Active · Pause after current track'):
            mins?(zh?'倒计时进行中 · 剩余约 '+mins+' 分钟':'Active · '+mins+' min remaining'):
                (zh?'设置定时关闭或播完当前歌曲后自动暂停':'Schedule playback to pause automatically');
        group(b,'sleepTimerQuick',t('mobileStage.sleepTimer'));
        b.action('sleep',t('mobileStage.sleepTimer'),()=>{void openNativeSleepTimer();},{hint});
    }
    if(has('scrobbleSettings')){
        const ready=isNeteaseScrobbleReady();
        group(b,'scrobbleSettings',t('options.scrobbleSettings'));
        b.toggle('report',t('options.neteaseScrobble'),values.report,enabled=>{
            if(ready && isNeteaseScrobbleReady())audio.handleToggleNeteaseScrobble(enabled);
        },{disabled:!ready,hint:hintOf(t('options.neteaseScrobbleDesc'),!ready && t('options.neteaseScrobbleSignInHint'))});
    }
    usePlaybackPage(b,scopes,onClose);
    return null;
}
