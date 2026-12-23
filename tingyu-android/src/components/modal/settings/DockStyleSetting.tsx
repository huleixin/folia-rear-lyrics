import React, { useEffect, useState } from 'react';
import {useTranslation} from 'react-i18next';
import {useThemeSettingsStore} from '../../../stores/useThemeSettingsStore';
import {isAndroidNativeRuntime} from '../../../utils/platform';
import {interfaceThemes} from '../../../theme/interfaceThemes.generated';
import {resolveInterfaceLight,islandStyles,type DockStyle} from '../../../services/interfaceAppearance';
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
const halo=(color:string)=>`radial-gradient(circle at 50% 50%, ${color} 0%, ${color} 54%, rgba(0,0,0,0) 100%)`;

function Bar({color,width,height,radius=2}:{color:string;width:number;height:number;radius?:number}) {
    return <span data-settings-swatch={color} data-settings-style={S({width,height,radius})}/>;
}

function MiniRow({kind,colors}:{kind:DockStyle;colors:PreviewColors}) {
    const compact=kind==='guiyu';
    return <div className="dock-preview-mini" data-settings-layout="row"
        data-settings-style={S({height:compact?20:24,padding:[compact?2:4,compact?3:5,compact?2:4,compact?3:5],gap:compact?4:5,radius:compact?5:7})}
        data-settings-swatch={colors.surface}>
        <span data-settings-swatch={colors.accent} data-settings-style={S({width:compact?15:18,height:compact?15:18,radius:compact?4:5})}/>
        <div data-settings-layout="column" data-settings-style={S({grow:true,gap:2})}>
            <Bar color={colors.ink} width={compact?22:28} height={compact?2:3}/>
            <Bar color={colors.muted} width={compact?14:18} height={2}/>
        </div>
        <span data-settings-layout="wrap" data-settings-style={S({width:compact?16:18,height:compact?16:18,center:true,font:compact?10:11,border:true,radius:99})}>▷</span>
        <span data-settings-layout="wrap" data-settings-style={S({width:16,height:16,center:true,font:11})}>☰</span>
    </div>;
}

function Nav({kind,colors}:{kind:DockStyle;colors:PreviewColors}) {
    const compact=kind==='guiyu';
    if(compact) {
        // Mirror the native Guiyu selection: a travelling radial halo behind the icon,
        // a text-weight bar and one short light line underneath. No solid capsule.
        return <div data-settings-layout="row" data-settings-style={S({height:28,gap:2,padding:[1,1,1,1],radius:0})}>
            {[0,1,2,3].map(index=><div key={index} data-settings-layout="column"
                data-settings-style={S({grow:true,center:true,height:26,gap:1,padding:[2,1,2,1],radius:0})}>
                <div data-settings-layout="column"
                    data-settings-style={S({width:18,height:18,center:true,radius:99})}
                    data-settings-swatch={index===0?halo(colors.selected):undefined}>
                    <span data-settings-swatch={index===0?colors.accent:colors.muted} data-settings-style={S({width:10,height:10,radius:5})}/>
                </div>
                <span data-settings-swatch={index===0?colors.accent:colors.muted} data-settings-style={S({width:9,height:1,radius:1})}/>
                {index===0?<span data-settings-swatch={colors.accent} data-settings-style={S({width:10,height:1.5,radius:1})}/>:null}
            </div>)}
        </div>;
    }
    return <div data-settings-layout="row" data-settings-style={S({height:27,gap:2,padding:[2,2,2,2],radius:8})}
        data-settings-swatch={colors.surface}>
        {[0,1,2,3].map(index=><div key={index} data-settings-layout="column"
            data-settings-style={S({grow:true,center:true,height:23,padding:[3,3,3,3],radius:6})}
            data-settings-swatch={index===0?colors.selected:undefined}>
            <span data-settings-swatch={index===0?colors.accent:colors.muted} data-settings-style={S({width:11,height:11,radius:5})}/>
        </div>)}
    </div>;
}

function DockPreview({kind,colors}:{kind:DockStyle;colors:PreviewColors}) {
    if(kind==='guiyu') return <div className="dock-preview dock-preview--guiyu" aria-hidden="true" data-preview-mode="mobile"
        data-settings-layout="grid" data-settings-style={S({height:72,columns:1,radius:9,gap:0,padding:[0,6,0,0]})}
        data-settings-swatch={colors.surface}>
        <div className="dock-preview-panel" data-settings-layout="column"
            data-settings-style={S({height:66,gap:2,padding:[4,4,3,3],radius:8})}
            data-settings-swatch={colors.surface}>
            <MiniRow kind={kind} colors={colors}/>
            <span data-settings-style={S({height:3,radius:2,progress:0.68})}/>
            <Nav kind={kind} colors={colors}/>
        </div>
    </div>;
    return <div className="dock-preview dock-preview--island" aria-hidden="true" data-preview-mode="mobile"
        data-settings-layout="column" data-settings-style={S({height:72,radius:9,gap:5,padding:[7,14,7,2]})}
        data-settings-swatch={colors.bg}>
        <MiniRow kind={kind} colors={colors}/>
        <Nav kind={kind} colors={colors}/>
    </div>;
}

function TabletDockPreview({kind,colors}:{kind:DockStyle;colors:PreviewColors}) {
    const guiyu = kind === 'guiyu';
    return <div className={`dock-preview dock-preview--tablet ${guiyu?'dock-preview--tablet-guiyu':'dock-preview--tablet-island'}`}
        aria-hidden="true" data-preview-mode="tablet"
        data-settings-layout="row" data-settings-style={S({height:72,radius:9,gap:6,padding:[6,6,6,6]})}
        data-settings-swatch={colors.bg}>
        <div className="dock-preview-tablet-rail" data-settings-layout="column"
            data-settings-style={S({width:20,height:60,padding:[2,4,2,4],gap:3,center:true,radius:guiyu?5:8,border:!guiyu})}
            data-settings-swatch={colors.surface}>
            <Bar color={colors.ink} width={8} height={2} radius={1}/>
            <span data-settings-style={S({width:8,height:2})}/>
            {[0,1,2,3].map(index=>guiyu ? (
                <div key={index} className={`dock-preview-tablet-rail-item${index===0?' is-selected':''}`}
                    data-settings-layout="row" data-settings-style={S({width:16,height:9,gap:1.5,center:true})}>
                    {index===0?<span className="dock-preview-tablet-streak" data-settings-swatch={colors.accent}
                        data-settings-style={S({width:1.5,height:7,radius:1})}/>:null}
                    <div data-settings-layout="column"
                        data-settings-style={S({width:9,height:9,center:true,radius:99})}
                        data-settings-swatch={index===0?halo(colors.selected):undefined}>
                        <span data-settings-swatch={index===0?colors.accent:colors.muted}
                            data-settings-style={S({width:4.5,height:4.5,radius:3})}/>
                    </div>
                </div>
            ) : (
                <div key={index} className={`dock-preview-tablet-rail-item${index===0?' is-selected':''}`}
                    data-settings-layout="column"
                    data-settings-style={S({width:14,height:10,center:true,radius:4})}
                    data-settings-swatch={index===0?colors.selected:undefined}>
                    <span data-settings-swatch={index===0?colors.accent:colors.muted}
                        data-settings-style={S({width:4.5,height:4.5,radius:3})}/>
                </div>
            ))}
        </div>
        <div className="dock-preview-tablet-main" data-settings-layout="column"
            data-settings-style={S({grow:true,height:60,gap:4})}>
            <span data-settings-swatch="rgba(0,0,0,0)" data-settings-style={S({width:12,height:35})}/>
            <div className="dock-preview-tablet-mini" data-settings-layout="row"
                data-settings-style={S({height:21,padding:[4,3,4,3],gap:4,radius:guiyu?5:10,border:!guiyu})}
                data-settings-swatch={colors.surface}>
                <span data-settings-swatch={colors.accent}
                    data-settings-style={S({width:13,height:13,radius:guiyu?3:4})}/>
                <div data-settings-layout="column" data-settings-style={S({width:22,gap:2})}>
                    <Bar color={colors.ink} width={20} height={2.5}/>
                    <Bar color={colors.muted} width={13} height={2}/>
                </div>
                <span data-settings-swatch={colors.muted} data-settings-style={S({width:3,height:3,radius:2})}/>
                <span data-settings-layout="wrap"
                    data-settings-style={S({width:11,height:11,center:true,font:8,border:true,radius:99})}>▷</span>
                <span data-settings-swatch={colors.muted} data-settings-style={S({width:3,height:3,radius:2})}/>
                <span className="dock-preview-tablet-progress"
                    data-settings-style={S({grow:true,height:2.5,radius:2,progress:0.62})}/>
            </div>
        </div>
    </div>;
}

export default function DockStyleSetting(){
    const {t}=useTranslation();
    const floating=useThemeSettingsStore(state=>state.islandStyle);
    const dockStyle=useThemeSettingsStore(state=>state.dockStyle);
    const theme=useThemeSettingsStore(state=>state.interfaceTheme);
    const appearance=useThemeSettingsStore(state=>state.interfaceAppearance);
    const systemLight=useThemeSettingsStore(state=>state.interfaceSystemLight);
    const tablet=useTabletChromePreview();
    if(!isAndroidNativeRuntime())return null;
    const custom=useThemeSettingsStore(state=>state.customInterfaceTheme);
    const colors=previewColors(theme,resolveInterfaceLight(appearance, systemLight),custom);
    const options:[DockStyle,string,string][]=[
        ['island','options.dockStyleIsland','options.dockStyleIslandDescription'],
        ['guiyu','options.dockStyleGuiyu','options.dockStyleGuiyuDescription'],
    ];
    return <section className="dock-style-setting ty-settings-card" aria-label={t('options.dockStyleTitle')}
        data-settings-style='{"border":true,"radius":14,"padding":[16,16,16,16]}' data-settings-layout="card">
        <h3 data-settings-layout="wrap" data-settings-style='{"font":15,"weight":650}'>{t('options.dockStyleTitle')}</h3>
        <div className="dock-style-choices" role="radiogroup" aria-label={t('options.dockStyleTitle')}
            data-settings-layout="grid" data-settings-style='{"columns":2,"gap":10}'>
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
        <h4 data-settings-layout="wrap">{t('options.floatingControls')}</h4>
        <div className="dock-style-choices floating-controls" role="radiogroup" aria-label={t('options.floatingControls')}
            data-settings-layout="grid" data-settings-style='{"columns":3,"gap":9}'>
            {islandStyles.map(value => <button key={value} type="button" role="radio" aria-checked={value===floating}
                className={value===floating?'dock-style-card is-selected':'dock-style-card'}
                onClick={()=>useThemeSettingsStore.getState().setIslandStyle(value)}>{t('options.' + value)}</button>)}
        </div>
        <p data-settings-layout="wrap" data-settings-style='{"font":12,"tone":"muted"}'>
            {t(dockStyle==='guiyu'?'options.dockStageHint':'options.dockIslandHint')}
        </p>
    </section>;
}
