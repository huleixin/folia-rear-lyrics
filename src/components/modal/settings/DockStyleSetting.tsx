import React, { useEffect, useState } from 'react';
import {useTranslation} from 'react-i18next';
import {useThemeSettingsStore} from '../../../stores/useThemeSettingsStore';
import {isAndroidNativeRuntime} from '../../../utils/platform';
import {interfaceThemes} from '../../../theme/interfaceThemes.generated';
import {resolveInterfaceLight,type DockStyle} from '../../../services/interfaceAppearance';
import './dockStyle.css';

// src/components/modal/settings/DockStyleSetting.tsx
// 原生设置页由 semantic layout 重建，预览必须用声明式节点而不是 HTML 视觉堆叠。
// 这里只画“壳”，播放状态仍由原生导航/播放器实时绘制。
type PreviewColors = {bg:string;surface:string;ink:string;muted:string;accent:string;selected:string};

const isTabletChromeViewport = () =>
    typeof window !== 'undefined' && window.innerWidth >= 840 && window.innerHeight >= 480;

function useTabletChromePreview(): boolean {
    const [tablet, setTablet] = useState(isTabletChromeViewport);
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const sync = () => setTablet(isTabletChromeViewport());
        sync();
        window.addEventListener('resize', sync);
        window.visualViewport?.addEventListener('resize', sync);
        return () => {
            window.removeEventListener('resize', sync);
            window.visualViewport?.removeEventListener('resize', sync);
        };
    }, []);
    return tablet;
}

type NativeColor = {hex:string;alpha?:number};
function nativeColor(value:NativeColor) {
    const raw=value.hex.replace('#','');
    const alpha=value.alpha ?? (raw.length===8?parseInt(raw.slice(0,2),16)/255:1);
    const rgb=raw.length===8?raw.slice(2):raw;
    const channel=(offset:number)=>parseInt(rgb.slice(offset,offset+2),16);
    return `rgba(${channel(0)},${channel(2)},${channel(4)},${alpha})`;
}

function previewColors(themeId:string,light:boolean,custom:ReturnType<typeof useThemeSettingsStore.getState>['customInterfaceTheme']):PreviewColors {
    if(themeId==='custom'&&custom){
        const p=custom[light?'light':'dark'];
        return {bg:p.surface,surface:p.sheet,ink:p.ink,muted:p.muted,accent:p.accent,selected:p.accent+'22'};
    }
    const native=interfaceThemes[themeId==='glacier'?'glacier':'classic'][light?'light':'dark'].native;
    return {
        bg:nativeColor(native.surface),
        surface:nativeColor(native.panelSurface),
        ink:nativeColor(native.panelInk),
        muted:nativeColor(native.panelMuted),
        accent:nativeColor(native.panelAccent),
        selected:nativeColor(native.selected),
    };
}

const S=(value:object)=>JSON.stringify(value);

function Bar({color,width,height,radius=2}:{color:string;width:number;height:number;radius?:number}) {
    return <span data-settings-swatch={color} data-settings-style={S({width,height,radius})}/>;
}

// 三种样式共用同一条迷你播放器；差异只在底部导航的选中表达。
function MiniRow({colors}:{colors:PreviewColors}) {
    return <div className="dock-preview-mini" data-settings-layout="row"
        data-settings-style={S({height:26,padding:[5,6,5,6],gap:6,radius:9})}
        data-settings-swatch={colors.surface}>
        <span data-settings-swatch={colors.accent} data-settings-style={S({width:16,height:16,radius:5})}/>
        <div data-settings-layout="column" data-settings-style={S({grow:true,gap:3})}>
            <Bar color={colors.ink} width={34} height={3}/>
            <Bar color={colors.muted} width={22} height={2}/>
        </div>
        <span data-settings-layout="wrap" data-settings-style={S({width:20,height:20,center:true,font:11,border:true,radius:99})}>▷</span>
    </div>;
}

function Nav({kind,colors}:{kind:DockStyle;colors:PreviewColors}) {
    const capsule = kind !== 'harmony_os';
    return <div data-settings-layout="row" data-settings-style={S({height:34,gap:3,padding:[4,5,4,5],radius:kind==='hyper_os'?17:12})}
        data-settings-swatch={colors.surface}>
        {[0,1,2,3].map(index=><div key={index} data-settings-layout="column"
            data-settings-style={S({grow:true,center:true,height:26,gap:2,padding:[3,3,3,3],radius:kind==='hyper_os'?13:8})}
            data-settings-swatch={capsule&&index===0?colors.selected:undefined}>
            <span data-settings-swatch={index===0?(kind==='hyper_os'?colors.ink:colors.accent):colors.muted}
                data-settings-style={S({width:11,height:11,radius:5})}/>
            <span data-settings-swatch={index===0?(kind==='hyper_os'?colors.ink:colors.accent):colors.muted}
                data-settings-style={S({width:13,height:2,radius:1})}/>
        </div>)}
    </div>;
}

function DockPreview({kind,colors}:{kind:DockStyle;colors:PreviewColors}) {
    return <div className="dock-preview dock-preview--floating" aria-hidden="true" data-preview-mode="mobile"
        data-settings-layout="column" data-settings-style={S({height:88,radius:10,gap:6,padding:[10,14,10,14]})}
        data-settings-swatch={colors.bg}>
        <MiniRow colors={colors}/>
        <Nav kind={kind} colors={colors}/>
    </div>;
}

function TabletDockPreview({kind,colors}:{kind:DockStyle;colors:PreviewColors}) {
    return <div className="dock-preview dock-preview--tablet" aria-hidden="true" data-preview-mode="tablet"
        data-settings-layout="row" data-settings-style={S({height:84,radius:10,gap:6,padding:[6,6,6,6]})}
        data-settings-swatch={colors.bg}>
        <div className="dock-preview-tablet-rail" data-settings-layout="column"
            data-settings-style={S({width:22,height:70,padding:[3,4,3,4],gap:3,center:true,radius:11,border:true})}
            data-settings-swatch={colors.surface}>
            <Bar color={colors.ink} width={8} height={2} radius={1}/>
            <span data-settings-style={S({width:8,height:2})}/>
            {[0,1,2,3].map(index=>(
                <div key={index} className={`dock-preview-tablet-rail-item${index===0?' is-selected':''}`}
                    data-settings-layout="column"
                    data-settings-style={S({width:15,height:10,center:true,radius:5})}
                    data-settings-swatch={index===0?colors.selected:undefined}>
                    <span data-settings-swatch={index===0?(kind==='hyper_os'?colors.ink:colors.accent):colors.muted}
                        data-settings-style={S({width:4.5,height:4.5,radius:3})}/>
                </div>
            ))}
        </div>
        <div className="dock-preview-tablet-main" data-settings-layout="column"
            data-settings-style={S({grow:true,height:70,gap:5})}>
            <span data-settings-swatch="rgba(0,0,0,0)" data-settings-style={S({width:12,height:42})}/>
            <div className="dock-preview-tablet-mini" data-settings-layout="row"
                data-settings-style={S({height:23,padding:[4,4,4,4],gap:4,radius:10,border:true})}
                data-settings-swatch={colors.surface}>
                <span data-settings-swatch={colors.accent} data-settings-style={S({width:14,height:14,radius:5})}/>
                <div data-settings-layout="column" data-settings-style={S({width:24,gap:2})}>
                    <Bar color={colors.ink} width={22} height={2.5}/>
                    <Bar color={colors.muted} width={14} height={2}/>
                </div>
                <span data-settings-layout="wrap"
                    data-settings-style={S({width:12,height:12,center:true,font:8,border:true,radius:99})}>▷</span>
                <span className="dock-preview-tablet-progress"
                    data-settings-style={S({grow:true,height:2.5,radius:2,progress:0.62})}/>
            </div>
        </div>
    </div>;
}

export default function DockStyleSetting(){
    const {t}=useTranslation();
    const dockStyle=useThemeSettingsStore(state=>state.dockStyle);
    const theme=useThemeSettingsStore(state=>state.interfaceTheme);
    const appearance=useThemeSettingsStore(state=>state.interfaceAppearance);
    const systemLight=useThemeSettingsStore(state=>state.interfaceSystemLight);
    const tablet=useTabletChromePreview();
    if(!isAndroidNativeRuntime())return null;
    const custom=useThemeSettingsStore(state=>state.customInterfaceTheme);
    const colors=previewColors(theme,resolveInterfaceLight(appearance, systemLight),custom);
    const options:[DockStyle,string,string][]=[
        ['liquid_glass','options.dockStyleLiquidGlass','options.dockStyleLiquidGlassDescription'],
        ['hyper_os','options.dockStyleHyperOs','options.dockStyleHyperOsDescription'],
        ['harmony_os','options.dockStyleHarmonyOs','options.dockStyleHarmonyOsDescription'],
    ];
    return <section className="dock-style-setting ty-settings-card" aria-label={t('options.dockStyleTitle')}
        data-settings-style='{"border":true,"radius":14,"padding":[16,16,16,16]}' data-settings-layout="card">
        <h3 data-settings-layout="wrap" data-settings-style='{"font":15,"weight":650}'>{t('options.dockStyleTitle')}</h3>
        <p data-settings-layout="wrap" data-settings-style='{"font":12,"tone":"muted","margin":[0,5,0,14]}'>{t('options.dockStyleDescription')}</p>
        <div className="dock-style-choices" role="radiogroup" aria-label={t('options.dockStyleTitle')}
            data-settings-layout="grid" data-settings-style='{"columns":1,"gap":10}'>
            {options.map(([value,label,description])=><button key={value} type="button" role="radio"
                aria-checked={dockStyle===value} aria-label={t(label)}
                className={dockStyle===value?'dock-style-card is-selected':'dock-style-card'}
                onClick={()=>useThemeSettingsStore.getState().setDockStyle(value)}
                data-settings-layout="column" data-settings-style='{"padding":[10,10,10,10],"gap":8,"radius":12,"border":true}'>
                {tablet ? <TabletDockPreview kind={value} colors={colors}/> : <DockPreview kind={value} colors={colors}/>}
                <span className="dock-style-name" data-settings-layout="wrap">{t(label)}</span>
                <span className="dock-style-description" data-settings-layout="wrap">{t(description)}</span>
            </button>)}
        </div>
    </section>;
}
