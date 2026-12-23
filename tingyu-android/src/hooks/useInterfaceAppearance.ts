import {useEffect} from 'react';
import {useThemeSettingsStore} from '../stores/useThemeSettingsStore';
import {isAndroidNativeRuntime} from '../utils/platform';
import {chromeNative} from '../services/nativeChrome';
import {INTERFACE_APPEARANCE_EVENT,INTERFACE_APPEARANCE_KEY,readDockPreferences,ISLAND_STYLE_KEY,INTERFACE_DOCK_KEY,INTERFACE_THEME_KEY,resolveInterfaceLight} from '../services/interfaceAppearance';
import {interfaceThemes,interfaceThemeRoles,resolveInterfaceTheme} from '../theme/interfaceThemes.generated';
import { readCustomTheme } from '../theme/customInterfaceTheme';
import '../styles/interfaceAppearance.css';
import '../styles/interfaceThemes.generated.css';
import '../styles/interfaceSemantic.css';

export const selectInterfaceLight = (state: ReturnType<typeof useThemeSettingsStore.getState>) =>
    isAndroidNativeRuntime() ? resolveInterfaceLight(state.interfaceAppearance,state.interfaceSystemLight) : state.isDaylight;
export const useInterfaceLight = (webFallback?:boolean) => {
    const resolved=useThemeSettingsStore(selectInterfaceLight);
    return !isAndroidNativeRuntime()&&webFallback!==undefined?webFallback:resolved;
};

let lastPaint = '';
function paintPreference() {
    if (!isAndroidNativeRuntime()) return;
    const state=useThemeSettingsStore.getState();
    const light=selectInterfaceLight(state);
    const style=resolveInterfaceTheme(state.interfaceTheme);
    const root=document.documentElement;
    const custom=style==='custom' ? state.customInterfaceTheme?.[light?'light':'dark'] : undefined;
    const fingerprint = [light, style, custom && JSON.stringify(custom)].join(':');
    if(lastPaint===fingerprint)return;
    lastPaint=fingerprint;
    root.dataset.interfaceTheme=style;
    root.dataset.interfacePalette=style==='classic'?'classic':'semantic';
    const palette=interfaceThemes[style==='custom'?'glacier':style][light?'light':'dark'].native;
    const ink=custom?.ink??'#'+palette.launchInk.hex.slice(2);
    for(const role of interfaceThemeRoles) {
        if (custom) root.style.setProperty('--custom-if-'+role,custom[role]);
        else root.style.removeProperty('--custom-if-'+role);
    }
    root.dataset.launchLight=String(light);
    root.style.setProperty('--ty-launch-bg',custom?.background??'#'+palette.launch.hex.slice(2));
    root.style.setProperty('--ty-launch-ink',ink);
    root.style.setProperty('--ty-launch-rgb',[1,3,5].map(i=>parseInt(ink.slice(i,i+2),16)).join(','));
    root.dataset.interfaceAppearance=light?'light':'dark';
    document.dispatchEvent(new Event(INTERFACE_APPEARANCE_EVENT));
}
// Set the CSS scope before React's first frame, without touching the stage's tokens.
paintPreference();

export function useInterfaceAppearanceSync() {
    useEffect(()=>{
        if(!isAndroidNativeRuntime())return;
        let disposed=false,systemRevision=0;
        let writes=Promise.resolve();
        let seeded=false;
        let mirror: Awaited<ReturnType<typeof chromeNative.appearance>> | undefined;
        const send=()=>{
            paintPreference();
            if(!seeded)return;
            const {islandStyle}=useThemeSettingsStore.getState();
            const mode=useThemeSettingsStore.getState().interfaceAppearance;
            const style=useThemeSettingsStore.getState().interfaceTheme;
            const dock=useThemeSettingsStore.getState().dockStyle;
            const current=()=>islandStyle===useThemeSettingsStore.getState().islandStyle && mode===useThemeSettingsStore.getState().interfaceAppearance && style===useThemeSettingsStore.getState().interfaceTheme && dock===useThemeSettingsStore.getState().dockStyle;
            // Serial writes prevent an earlier bridge request winning after a rapid toggle.
            writes=writes.then(async()=>{
                if(disposed || !current())return;
                try {
                    const started=systemRevision;
                    const delta = {
                        ...(mirror?.mode !== mode ? {mode} : {}),
                        ...(mirror?.style !== style ? {style} : {}),
                        ...(mirror?.dock !== dock ? {dock} : {}),
                        ...(mirror?.islandStyle !== islandStyle ? {islandStyle} : {}),
                    };
                    if (!Object.keys(delta).length) return;
                    const result=await chromeNative.appearance(delta);
                    mirror=result;
                    if(!disposed && started===systemRevision && current())
                        useThemeSettingsStore.getState().setInterfaceSystemLight(result.systemLight);
                } catch { /* Web fallback retains the same CSS preference; retry on resume. */ }
            });
        };
        const unsubscribe=useThemeSettingsStore.subscribe((state,previous)=>{
            if(state.interfaceAppearance!==previous.interfaceAppearance || state.interfaceTheme!==previous.interfaceTheme || state.dockStyle!==previous.dockStyle || state.islandStyle!==previous.islandStyle)send();
            else if(state.interfaceSystemLight!==previous.interfaceSystemLight || state.customInterfaceTheme!==previous.customInterfaceTheme)paintPreference();
        });
        const listener=chromeNative.addListener('appearanceChanged',value=>{
            if(!disposed){
                systemRevision++;
                const store=useThemeSettingsStore.getState();
                const custom=readCustomTheme(value.customTheme);
                if(custom)store.setCustomInterfaceTheme(custom, value.style==='custom' ? 'custom' : undefined);
                store.setInterfaceSystemLight(value.systemLight);
            }
        }).catch(()=>null);
        const media=window.matchMedia('(prefers-color-scheme: light)');
        const system=()=>{systemRevision++;useThemeSettingsStore.getState().setInterfaceSystemLight(media.matches);};
        media.addEventListener('change',system);
        const resume=()=>{if(document.visibilityState==='visible')send();};
        document.addEventListener('visibilitychange',resume);
        // The mirror only seeds startup; JS remains the sole owner of the user preference.
        const startupRevision=systemRevision;
        void chromeNative.appearance({}).then(result=>{
            if(disposed)return;
            const custom=readCustomTheme(result.customTheme);
            if(custom)useThemeSettingsStore.getState().setCustomInterfaceTheme(custom, result.style==='custom' ? 'custom' : undefined);
            if(!localStorage.getItem(INTERFACE_APPEARANCE_KEY))useThemeSettingsStore.getState().setInterfaceAppearance(result.mode);
            if(!localStorage.getItem(INTERFACE_THEME_KEY))useThemeSettingsStore.getState().setInterfaceTheme(resolveInterfaceTheme(result.style));
            mirror=result;
            const next=readDockPreferences(localStorage,result);
            // Migrate the explicit material first, before replacing a legacy single field.
            if (localStorage.getItem(ISLAND_STYLE_KEY)!==next.islandStyle) useThemeSettingsStore.getState().setIslandStyle(next.islandStyle);
            if (localStorage.getItem(INTERFACE_DOCK_KEY)!==next.dockStyle || localStorage.getItem('dockLayout')!==null)
                useThemeSettingsStore.getState().setDockStyle(next.dockStyle);
            if(startupRevision===systemRevision)useThemeSettingsStore.getState().setInterfaceSystemLight(result.systemLight);
            seeded=true;
            send();
        }).catch(()=>{seeded=true;send();});
        return()=>{disposed=true;unsubscribe();void listener.then(handle=>handle?.remove());media.removeEventListener('change',system);document.removeEventListener('visibilitychange',resume);};
    },[]);
}
