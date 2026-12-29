import React,{useState} from 'react';
import {ChevronRight,Check} from 'lucide-react';
import {useTranslation} from 'react-i18next';
import {useAudioSettingsStore} from '../../../stores/useAudioSettingsStore';
import {defaultQualityLabel,getDefaultQualityOptionsForProvider,PROFILE_PROVIDERS,type QualityNetwork} from '../../../services/qualityProfiles';
import {DEFAULT_SELECTABLE_QUALITY_PREFERENCES,getProviderDisplayLabel} from '../../../services/onlineMusic/qualityCapabilities';
import type {AudioQualityPreference} from '../../../types/onlineMusic';
import ThemedDialog from '../../shared/ThemedDialog';
import {NATIVE_FIRST} from '../../../services/nativePages';

export function StreamingQualitySettings({settingsCardClass,isDaylight}:{settingsCardClass:string;isDaylight:boolean}) {
    const {i18n}=useTranslation();
    const zh=(i18n.resolvedLanguage??i18n.language??'zh').startsWith('zh');
    const copy=(cn:string,en:string)=>zh?cn:en;
    const profiles=useAudioSettingsStore(s=>s.qualityProfiles);
    const actualNetwork=useAudioSettingsStore(s=>s.qualityNetwork);
    const setQuality=useAudioSettingsStore(s=>s.setQualityProfile);
    const [network,setNetwork]=useState<QualityNetwork>(actualNetwork);
    const [editing,setEditing]=useState<string|null|undefined>(undefined);
    const profile=profiles[network];
    const networkLabel=network==='wifi'?'Wi-Fi':copy('移动数据','Mobile data');
    const label=(provider:string|null,q:AudioQualityPreference)=>provider===null?defaultQualityLabel(q):
        getDefaultQualityOptionsForProvider(provider).find(o=>o.id===q)?.label??defaultQualityLabel(q);
    const row=(provider:string|null,title:string,hint:string,divider:boolean)=>(
        <button type="button" key={provider??'universal'} onClick={()=>setEditing(provider)}
            className="w-full p-4 text-left" data-settings-style={JSON.stringify({padding:[14,14,14,14],gap:6,divider})} data-settings-layout="row">
            <div className="flex-1 min-w-0" data-settings-style='{"grow":true,"gap":4}' data-settings-layout="column">
                <div className="text-sm font-medium" data-settings-style='{"font":14,"weight":500}'>{title}</div>
                {provider===null && <div className="text-xs opacity-60" data-settings-style='{"font":12,"tone":"muted"}'>{hint}</div>}
            </div>
            {provider!==null && <span className="text-xs opacity-60" data-settings-style='{"font":12,"tone":"muted"}'>{hint}</span>}
            {provider===null && <span className="text-xs opacity-60" data-settings-style='{"font":12,"tone":"muted"}'>{label(null,profile.default)}</span>}
            <ChevronRight size={18} className="shrink-0 opacity-55"/>
        </button>
    );
    const options=editing===undefined?[]:editing===null
        ? DEFAULT_SELECTABLE_QUALITY_PREFERENCES.map(id=>({id,label:defaultQualityLabel(id)}))
        : getDefaultQualityOptionsForProvider(editing).filter(o=>o.id!=='qq_nac'&&o.id!=='qq_atmos3').map(o=>({id:o.id,label:o.label}));
    const current=editing===undefined?undefined:editing===null?profile.default:profile.providers[editing];
    const select=(q:AudioQualityPreference|null)=>{
        if(editing===undefined)return;
        setQuality(network,editing,q);setEditing(undefined);
    };
    return <div data-settings-anchor="streamingQualityProfiles" data-settings-layout="column" data-settings-style='{"gap":16}'>
        <div data-settings-layout="segment" data-settings-style='{"columns":2,"gap":6,"radius":16,"fill":true,"padding":[4,4,4,4]}'
             className="grid grid-cols-2 gap-1 rounded-2xl p-1">
            {(['wifi','mobile'] as const).map(net=><button type="button" key={net} aria-pressed={network===net}
                onClick={()=>{setNetwork(net);setEditing(undefined);}} data-settings-style='{"radius":12,"padding":[10,12,10,12],"minHeight":44,"center":true}'
                className="rounded-xl py-3 flex items-center justify-center text-sm">
                {net==='wifi'?'Wi-Fi':copy('移动数据','Mobile data')}</button>)}
        </div>
        <div className="text-xs opacity-60" data-settings-style='{"font":12,"tone":"muted"}'>
            {copy(network==='wifi'?'连接非计费 Wi-Fi 时优先使用以下音质':'移动数据或计费网络时优先使用以下音质',
                network==='wifi'?'Preferred quality on unmetered Wi-Fi':'Preferred quality on mobile or metered networks')}
        </div>
        <div data-settings-layout="card" data-settings-style='{"radius":16}' className={settingsCardClass}>
            {row(null,copy('通用首选音质','Default quality'),copy('未单独设置的音源沿用此偏好','Sources without an override use this preference'),false)}
        </div>
        <h4 data-settings-heading="true" className="text-sm font-semibold opacity-70">{copy('按音源设置','By music source')}</h4>
        <div data-settings-layout="card" data-settings-style='{"radius":16}' className={settingsCardClass}>
            {PROFILE_PROVIDERS.filter(p=>getDefaultQualityOptionsForProvider(p).length>1).map(p=>row(p,getProviderDisplayLabel(p),
                profile.providers[p]?label(p,profile.providers[p]!):copy('跟随通用设置','Follow default'),true))}
            <div data-settings-layout="row" data-settings-style='{"padding":[14,14,14,14]}' className="p-4">
                <span className="text-sm" data-settings-style='{"grow":true,"font":14}'>{copy('其他音源','Other sources')}</span>
                <span className="text-xs opacity-60" data-settings-style='{"font":12,"tone":"muted"}'>{copy('跟随通用设置','Follow default')}</span>
            </div>
        </div>
        <div data-settings-note="true" data-settings-style='{"font":12,"tone":"muted"}' className="text-xs opacity-55">
            {copy('切换网络不会打断当前歌曲，下一首按新网络偏好播放。不支持时自动降档，实际音质由音源与账号决定。',
                'Network changes apply from the next track. Unsupported qualities fall back. Actual quality depends on the source and account.')}
        </div>
        <ThemedDialog isDaylight={isDaylight} isOpen={editing!==undefined} onClose={()=>setEditing(undefined)}
            title={editing===null?copy(`通用 · ${networkLabel} 音质`,`Default · ${networkLabel}`):
                `${getProviderDisplayLabel(editing)} · ${networkLabel} ${copy('音质','quality')}`}
            description={copy('按首选档位请求，不支持时自动降档','Request preferred quality and fall back if unsupported')}
            presenceOwner={NATIVE_FIRST?'parent':'self'} panelKind={`streaming-quality:${network}:${editing??'default'}`}>
            <div data-settings-layout="grid" data-settings-style='{"columns":2,"gap":9,"tone":"stage-grid"}' className="grid grid-cols-2 gap-2.5">
                {editing!==null&&editing!==undefined&&<button type="button" aria-pressed={current===undefined}
                    data-settings-style='{"radius":12,"border":true,"fill":true,"minHeight":48,"center":true,"tone":"stage-grid-choice","font":13,"gap":4}' data-settings-layout="row"
                    onClick={()=>select(null)} className="rounded-xl border p-3 text-sm">{current===undefined&&<Check size={14} data-settings-style='{"width":14,"height":14}'/>}{copy('跟随通用设置','Follow default')}</button>}
                {options.map(o=><button type="button" key={o.id} aria-pressed={current===o.id}
                    data-settings-style='{"radius":12,"border":true,"fill":true,"minHeight":48,"center":true,"tone":"stage-grid-choice","font":13,"gap":4}' data-settings-layout="row"
                    className="rounded-xl border p-3 text-sm text-center" onClick={()=>select(o.id as AudioQualityPreference)}>
                    {current===o.id&&<Check size={14} data-settings-style='{"width":14,"height":14}'/>}{o.label}
                </button>)}
            </div>
        </ThemedDialog>
    </div>;
}