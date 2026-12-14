import {chromeNative} from '../../../services/nativeChrome';
import {canUseManualRearQuality} from '../../../hooks/useRearQualityAccess';
import {useRearInteractionStore} from '../../../stores/useRearInteractionStore';
import type { PageActions } from '../../../types/nativePages';
import type { RearSettingsController } from './useRearSettingsController';
import type { RearSettingsPage } from './rearControlModel';

// src/components/modal/settings/rearControlActions.ts
export function rearControlActions(rear:RearSettingsController,open:(page:RearSettingsPage)=>void,back:()=>void):PageActions {
    const actions:PageActions={'rear:tap-controls':()=>useRearInteractionStore.getState().toggle(),'rear:keep-awake':()=>{void rear.change('keep-awake','')},'rear:aod':()=>{void rear.change('aod','')},'rear:open':()=>open('control'),'rear:back':back,'rear:show':()=>{void rear.show()},'rear:toggle':()=>{void rear.toggle()},'rear:refresh':()=>{void rear.refresh()},'rear:cover':()=>{void rear.change('cover','')}};
    for (const choice of ['auto', 'max', 'eco'] as const) actions[`quality:${choice}`] = async () => {
        if (choice === 'auto' || canUseManualRearQuality()) {
            useRearInteractionStore.getState().setQuality(choice);
            return;
        }
        useRearInteractionStore.getState().setQuality('auto');
        const result = await chromeNative.offerRearQuality({quality: choice}).catch(() => null);
        if (result?.granted) useRearInteractionStore.getState().setQuality(choice);
    };
    for(const page of ['advanced','guide','diagnostics','appearance'] as const)actions[`rear:${page}`]=()=>open(page);
    for(const [kind,values] of [['backend',['lsp','shizuku','theme']],['engine',['plan-a','legacy']],['route',['auto','reuse','migrate']]] as const)
        for(const value of values)actions[`${kind}:${value}`]=()=>{void rear.change(kind,value)};
    actions['rear:theme-export']=()=>{void rear.themeAction('export');};
    actions['rear:theme-aod']=()=>{void rear.themeAction('aod');};
    for(const action of ['download','check','rollback','diagnostics','aod-simple','aod-stage'] as const)actions['rear:theme-'+action]=()=>{void rear.themeAction(action);};
    actions['rear:brightness:save']=event=>{if(event?.text!=null)void rear.change('brightness',event.text);};
    actions['rear:idle:save']=event=>{const [seconds,brightness]=String(event?.text??'').split('|');if(seconds!=null&&brightness!=null){void rear.change('idle',seconds).then(()=>rear.change('dimBrightness',brightness));}};
    return actions;
}
