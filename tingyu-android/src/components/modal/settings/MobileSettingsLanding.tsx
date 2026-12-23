import React, { lazy, Suspense, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { warmStageForm } from './stageFormModule';
import MobileSettingsNavigation from './navigation/MobileSettingsNavigation';
import MobileSettingsHeader from './MobileSettingsHeader';
import { buildSettingsNavGroups, type SettingsSectionId } from './navigation/settingsNavModel';
import { writeLastSettingsSection } from './navigation/settingsLastSection';
import { settingsLandingDestination } from './navigation/settingsCatalogRoute';
import { useSettingsModalStore } from '../../../stores/useSettingsModalStore';
import { runTopModalBack } from '../../../services/modalBackStack';
import { NATIVE_FIRST } from '../../../services/nativePages';
import { useNativeSettingsPage } from './useNativeSettingsPage';
import { scheduleSettingsWarmup } from '../../app/dialogs/settingsModule';
import { useNativeSettingsDocument } from '../../../hooks/useNativeSettingsDocument';
import { useInterfaceLight } from '../../../hooks/useInterfaceAppearance';
import {useRearSettingsController} from './useRearSettingsController';
import { isAndroidNativeRuntime } from '../../../utils/platform';
import { isTabletSettingsDualPane } from '../../../utils/nativeShellState';
import {buildRearControlPage,rearPageBack,type RearSettingsPage} from './rearControlModel';
import {rearControlActions} from './rearControlActions';
import RearControlView from './RearControlView';
import RearBridgeSettings from './RearBridgeSettings';
import RearLyricsEntry from './RearLyricsEntry';
import './mobileSettings.css';

// src/components/modal/settings/MobileSettingsLanding.tsx
// The phone index does not load every graphics/editor settings module on its first tap.
const RearAppearance=lazy(()=>import('./RearStageAppearancePage'));
const RearLyricsGuide = lazy(() => import('./RearLyricsGuide'));
export default function MobileSettingsLanding({ onClose }: { onClose: () => void }) {
    useEffect(scheduleSettingsWarmup,[]);
    const { t } = useTranslation();
    const lightInterface=useInterfaceLight();
    const page=useSettingsModalStore(s=>settingsLandingDestination(s.settingsModalState).rearPage)??'index';
    const catalogPage=useSettingsModalStore(s=>settingsLandingDestination(s.settingsModalState).catalogPage);
    useEffect(() => NATIVE_FIRST && page === 'index' && !catalogPage ? warmStageForm() : undefined, [page, catalogPage]);
    const rear=useRearSettingsController(page==='control'||page==='advanced'||page.startsWith('appearance')||Boolean(catalogPage)||!isAndroidNativeRuntime());
    const rearScopes=useSettingsModalStore(s=>settingsLandingDestination(s.settingsModalState).catalogScopes);
    const openPage=(next:RearSettingsPage)=>useSettingsModalStore.getState().openRearSettings(next);
    const back=()=>{
        const store=useSettingsModalStore.getState();
        const stacked=Boolean(store.settingsModalState.subviewBackStack?.length);
        if(page==='index') {
            if (catalogPage && stacked) store.returnSettingsToIndex();
            else onClose();
        } else if(rearPageBack(page)==='index'||Boolean(rearScopes?.length)){
            if(isTabletSettingsDualPane()&&!stacked)onClose();else store.returnSettingsToIndex();
        } else openPage(rearPageBack(page) as RearSettingsPage);
    };
    const appearance=page.startsWith('appearance');
    const editor=page==='appearance-editor'||page==='appearance-theme';
    const appearanceTitle=page==='appearance-backup'?'rearAppearance.backup':page==='appearance-editor'?'rearAppearance.edit':page==='appearance-theme'?'rearAppearance.theme':'rearAppearance.title';
    const guide=page==='guide'||page==='diagnostics'||appearance;
    const groups = useMemo(() => buildSettingsNavGroups(t, { isElectron: false }), [t]);
    useEffect(() => {
        if (NATIVE_FIRST && !guide) return;
        const before = document.activeElement as HTMLElement | null;
        const key = (event: KeyboardEvent) => {
            if (event.key !== 'Escape') return;
            // 栈顶模态优先（modalBackStack 契约）：设置页之上若开着 ThemedDialog 类弹层，
            // 返回先关它，而不是把设置页退一层留下孤儿弹层（68599 同类问题的键盘 Escape 面）。
            if (runTopModalBack()) {
                event.preventDefault(); event.stopImmediatePropagation();
                return;
            }
            event.preventDefault(); event.stopImmediatePropagation();
            back();
        };
        window.addEventListener('keydown', key, true);
        return () => { window.removeEventListener('keydown', key, true); before?.isConnected && before.focus(); };
    }, [page, catalogPage, rearScopes, onClose]);
    const select = (section: SettingsSectionId) => {
        writeLastSettingsSection(section, { isElectron: false });
        useSettingsModalStore.getState().openSettingsFromIndex(section);
    };
    const root=useRef<HTMLDivElement>(null);
    const help=()=>useSettingsModalStore.getState().openSettingsFromIndex('help');
    const native=useNativeSettingsPage(root,page,onClose,openPage,groups,select,help,rear,back,
        isAndroidNativeRuntime()?()=>useSettingsModalStore.getState().openSettingsFromIndex('discovery'):undefined,
        isAndroidNativeRuntime()?()=>useSettingsModalStore.getState().openSettingsFromIndex('search'):undefined,
        isAndroidNativeRuntime()?()=>useSettingsModalStore.getState().openSettingsFromIndex('accounts'):undefined);
    useNativeSettingsDocument(root,guide,`rear-${page}`,t(appearance?appearanceTitle:page==='diagnostics'?'rearControl.diagnostics':'mobileSettings.startupGuide'));
    if (NATIVE_FIRST && !guide) return null;
    return createPortal(<div ref={root} data-folia-settings-overlay="true" data-mobile-settings="true"
        data-folia-keyboard-window="true" data-testid="mobile-settings-landing" className="fixed inset-0" style={{ zIndex: 136 }} data-settings-layout="column">
        {(!native||guide)&&<div data-folia-settings-panel="true" role="dialog" aria-modal="true" aria-label={t('ui.options')}
            className="flex flex-col overflow-hidden h-full" style={{ color: lightInterface ? '#213e34' : '#e8f4ed' }} data-settings-layout="column">
            <MobileSettingsHeader primary={page==='index'} title={t(appearance?appearanceTitle:page==='index'?'ui.options':page==='guide'?'mobileSettings.startupGuide':page==='diagnostics'?'rearControl.diagnostics':page==='advanced'?'rearControl.advanced':'rearControl.title')}
                onBack={back} onClose={onClose} />
            {guide ? <div data-settings-page-body={!editor ? true : undefined} className={editor?"ty-rear-editor-host":"ty-rear-page-scroll"} data-settings-layout="column"><Suspense fallback={null}>{appearance?<RearAppearance page={page as RearSettingsPage} open={openPage} status={rear.snapshot}/>:<RearLyricsGuide backend={rear.snapshot?.backendMode} diagnosticsOnly={page==='diagnostics'} />}</Suspense></div>
                : page!=='index'?<div data-settings-page-body className="ty-rear-page-scroll" data-settings-layout="column">{page==='advanced'?<RearBridgeSettings rear={rear} actions={rearControlActions(rear,openPage,back)}/>:<RearControlView model={buildRearControlPage('control',rear,t)} actions={rearControlActions(rear,openPage,back)}/>}</div>
                : <MobileSettingsNavigation groups={groups} index onSelect={select} onHelp={help}
                    onGuide={() => openPage('control')} rearEntry={<RearLyricsEntry state={rear} onOpen={()=>openPage('control')}/>} />}
        </div>}
    </div>, document.body);
}
