import { useRearQualityAccess } from '../../../hooks/useRearQualityAccess';
import {useRearInteractionStore} from '../../../stores/useRearInteractionStore';
import { useRef,useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toggleRearCardKeepAwake,toggleRearCardAod,setRearLyricsBackend,setRearControlEngine,setRearLockedRoute,toggleRearCoverSleep,type RearControlEngine,type RearLockedRoute } from '../../../services/rearLyricsControl';
import { useRearLyricsSettings } from './useRearLyricsSettings';
import { rearModeLocked } from './rearControlModel';
import {rearLyricsPlugin,setShizukuRearDisplay} from '../../../services/rearLyricsControl';

// src/components/modal/settings/useRearSettingsController.ts
// One existing status hook for the whole index/control/advanced/guide journey.
export function useRearSettingsController(poll = true){
    const rear=useRearLyricsSettings(poll),{t}=useTranslation();
    const manualQuality = useRearQualityAccess();
    const quality=useRearInteractionStore(s=>manualQuality ? s.quality : 'auto');
    const tapControls=useRearInteractionStore(s=>s.tapControls);
    const [changing,setChanging]=useState(false),[error,setError]=useState(''),lock=useRef(false),live=useRef(rear);
    live.current=rear;
    const change=async(kind:'backend'|'engine'|'route'|'cover'|'aod'|'keep-awake'|'brightness'|'idle'|'dimBrightness',value:string)=>{
        const current=live.current;
        if(lock.current||current.busy||!current.snapshot)return;
        if((kind==='backend'||kind==='engine')&&rearModeLocked(current.snapshot,false)){setError(t('rearControl.stopBeforeSwitch'));return;}
        if(kind==='route'&&current.snapshot.backendMode!=='shizuku')return;
        if(kind==='cover'&&!current.snapshot.coverSleepEnabled&&(current.snapshot.sensorAvailable!==true||current.snapshot.sleepUnsupported===true))return;
        lock.current=true;setChanging(true);setError('');
        try{
            const ok=kind==='keep-awake'?await toggleRearCardKeepAwake():kind==='aod'?await toggleRearCardAod():kind==='backend'?await setRearLyricsBackend(value as 'lsp'|'shizuku'|'theme'):kind==='engine'?await setRearControlEngine(value as RearControlEngine):kind==='route'?await setRearLockedRoute(value as RearLockedRoute):kind==='brightness'||kind==='idle'||kind==='dimBrightness'?await setShizukuRearDisplay(kind==='brightness'?'brightness':kind==='idle'?'idleSeconds':'dimBrightness',Number(value)):await toggleRearCoverSleep();
            if(!ok)setError(t('rearBridge.failed'));
        }catch{setError(t('rearBridge.failed'));}
        finally{await rear.refresh(true);lock.current=false;setChanging(false);}
    };
    const themeAction=async(action:'export'|'download'|'check'|'rollback'|'aod'|'aod-simple'|'aod-stage'|'diagnostics')=>{
        if(lock.current||live.current.snapshot?.backendMode!=='theme')return;
        lock.current=true;setChanging(true);setError('');
        let received=false;
        try{
            const p=rearLyricsPlugin();if(!p)throw Error(t('rearBridge.failed'));
            if(action==='export'||action==='rollback')await p.exportThemeRearPackage({rollback:action==='rollback'});
            else if(action==='download')await p.downloadThemeRearPackage();
            else if(action==='check')await p.checkThemeRearPackage();
            else{
                const options=action==='aod-simple'||action==='aod-stage'?{aodDisplayMode:action==='aod-stage'?'stage' as const:'simple' as const}
                    :action==='aod'?{aod:!live.current.snapshot?.themeAod}:{diagnostics:!live.current.snapshot?.themeDiagnosticsEnabled};
                const result=await p.setThemeRearOptions(options);
                if(result?.backendMode==='theme'){rear.acceptStatus(result);received=true;}
            }
        }catch(e){setError(e instanceof Error?e.message:String(e));}
        finally{try{if(!received)await rear.refresh(true);}finally{lock.current=false;setChanging(false);}}
    };
    return {...rear,quality,manualQuality,themeAction,tapControls,busy:rear.busy||changing,error,change,show:async()=>{if(lock.current)return;lock.current=true;setError('');try{await rear.toggle(true);}finally{lock.current=false;}},toggle:async()=>{if(lock.current)return;lock.current=true;setError('');try{await rear.toggle();}finally{lock.current=false;}}};
}
export type RearSettingsController=ReturnType<typeof useRearSettingsController>;
