import { useRef } from 'react';
import { toFlow, type FlowBuilder } from './settings/flow/flowBuilder';
import StartupDiagnosticsControl from './StartupDiagnosticsControl';
import { useNativeSettingsDocument } from '../../hooks/useNativeSettingsDocument';
import { useSettingsModalStore } from '../../stores/useSettingsModalStore';
import { resolveSettingsOverlayBacking } from '../../utils/nativeShellState';
import { handleSettingsPaneBack } from './settings/settingsSplitNavigation';


export default function NativeDiagnostics({onClose}:{onClose:()=>void}) {
    return <StartupDiagnosticsControl renderPage={builder => <DiagnosticPage builder={builder} onClose={onClose}/>}/>;
}

function DiagnosticPage({builder,onClose}:{builder:FlowBuilder;onClose:()=>void}) {
    const route = useSettingsModalStore(s => s.settingsModalState);
    const key = resolveSettingsOverlayBacking(route).pageTarget.slice('settings:document:'.length);
    const title = route.catalogTitle ?? '性能诊断';
    const root = useRef<HTMLElement>(null);
    useNativeSettingsDocument(root,true,key,title,toFlow(key,title,'',builder),
        (id,event)=>builder.handlers[id]?.(event),()=>handleSettingsPaneBack(route.returnToIndex,onClose));
    return null;
}
