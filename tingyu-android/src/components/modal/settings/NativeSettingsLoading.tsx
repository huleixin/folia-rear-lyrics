import {useTranslation} from 'react-i18next';
import {useNativePage} from '../../../hooks/useNativePage';
import {buildSettingsNavGroups,findSettingsNavItem,type SettingsSectionId} from './navigation/settingsNavModel';
import type {SettingsSubviewId} from '../../../stores/useSettingsModalStore';
import {dispatchSettingsSplitAction} from './settingsSplitNavigation';

// src/components/modal/settings/NativeSettingsLoading.tsx
// Never substitute the index for an editor while its packaged business module loads.
export default function NativeSettingsLoading({section,onClose}:{section?:SettingsSubviewId|null;onClose:()=>void}){
    const {t}=useTranslation();
    const title=section==='visualizer'?t('options.lyricsStyleSettings'):findSettingsNavItem(buildSettingsNavGroups(t,{isElectron:false,hasLibrarySuiteChoice:true,isBravaisSuiteActive:false}),section as SettingsSectionId)?.label??t('ui.options');
    useNativePage(null,'settings',true,{key:`settings:loading:${section??''}`,title,leading:'close',sections:[]},{
        close:onClose,
        __splitSelect:event=>{if(event?.text)dispatchSettingsSplitAction(event.text);},
    });
    return null;
}
