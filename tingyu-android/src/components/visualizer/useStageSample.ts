import { useCallback, useMemo, useState } from 'react';
import type { Theme, VisualizerMode } from '../../types';
import { VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS, type PreviewPlaceholderId } from './PreviewPlaceholder';

let serial = 0;
type SampleInput = {
    label: string; caption: string; paused: boolean; staticMode?: boolean;
    theme: Theme; subtitle: Theme;
    background: {mode?:string|null; common?:{opacity?:number; disableVignette?:boolean; disableGeometricBackground?:boolean}};
    fontScale: number; subtitleScale: number; opacity: number; weight?: number|null;
    showTranslation: boolean; showHarmony?: boolean; subtitleOpacity: number; tuning?: object;
};

// No lyrics, font names, colors or other user preferences are included in traces.
export function useStageSample(mode: VisualizerMode, text: PreviewPlaceholderId, enabled: boolean) {
    const [session] = useState(() => ++serial);
    const [intent,setIntent] = useState({id:0, active:false, ready:false, mode, text});
    // Invalidate a pending import even on a fast A -> B -> A change.
    if (intent.mode!==mode || intent.text!==text) {
        setIntent({mode,text,id:intent.id+1,active:false,ready:false});
    }
    const request=intent.id;
    const toggle=useCallback(()=>setIntent(prev=>({...prev,id:prev.id+1,active:!prev.active,ready:false})),[]);
    const ready=useCallback(()=>setIntent(prev=>prev.id===request && prev.active && !prev.ready ?
        {...prev,ready:true} : prev),[request]);
    const fail=useCallback(()=>setIntent(prev=>prev.id===request ?
        {...prev,active:false,ready:false} : prev),[request]);
    const fixture=useMemo(()=>{
        if (!enabled) return;
        const item=VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS[text];
        return {duration:item.loopDuration,lines:item.lines.map(line=>({
            start:line.startTime,end:line.endTime,body:line.fullText,translation:line.translation,
            harmony:line.backgroundVocal?.text,
            words:line.words?.map(w=>[w.text,w.startTime,w.endTime]),
        }))};
    },[text, enabled]);
    const packet=(p:SampleInput)=>{
        const {theme,subtitle,background,tuning,...values}=p;
        const params=Object.fromEntries(Object.entries(tuning??{}).filter(([,v])=>
            typeof v==='number'||typeof v==='boolean'||(typeof v==='string' && v.length<64)));
        return JSON.stringify({...values,...fixture,session,request,mode,text,params,
            audition:intent.active,ready:intent.ready,background:background.mode,...{
                bgOpacity:background.common?.opacity,vignette:!background.common?.disableVignette,
                geometry:!background.common?.disableGeometricBackground},
            font:theme.fontStyle, family:theme.fontFamily, subFont:subtitle.fontStyle,
            primary:theme.primaryColor,accent:theme.accentColor,secondary:theme.secondaryColor,
            backdrop:theme.backgroundColor,subColor:subtitle.primaryColor});
    };
    return {request,requested:intent.active,toggle,ready,fail,packet};
}
