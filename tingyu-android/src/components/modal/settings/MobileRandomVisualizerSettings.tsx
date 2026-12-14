import React, { useEffect, useRef } from 'react';
import type { VisualizerMode } from '../../../types';
import { SettingsAnchor } from './navigation/SettingsAnchorContext';
import { useTranslation } from 'react-i18next';
import { useVisualizerSettingsStore } from '../../../stores/useVisualizerSettingsStore';
import SettingsRow, {SettingsToggle} from './SettingsRow';
import { VISUALIZER_REGISTRY, getVisualizerModeLabel } from '../../visualizer/registry';

// src/components/modal/settings/MobileRandomVisualizerSettings.tsx
type RandomSettings = { enabled: boolean; pool: VisualizerMode[]; onToggle: (enabled: boolean) => void; onPool: (modes: VisualizerMode[]) => void };
export default function MobileRandomVisualizerSettings({ settings, embedded=false }: { settings?: RandomSettings; embedded?:boolean } = {}) {
    const { t } = useTranslation();
    const frontEnabled = useVisualizerSettingsStore(state => state.randomVisualizerModePerSong);
    const frontPool = useVisualizerSettingsStore(state => state.randomVisualizerModes);
    const actions = useVisualizerSettingsStore.getState();
    const enabled = settings?.enabled ?? frontEnabled, pool = settings?.pool ?? frontPool;
    const onToggle = settings?.onToggle ?? actions.handleToggleRandomVisualizerModePerSong;
    const onPool = settings?.onPool ?? actions.handleSetRandomVisualizerModes;
    const root = useRef<HTMLButtonElement>(null);
    useEffect(()=>{
        const element=root.current;
        const apply=(event:Event)=>{
            const next:unknown=(event as CustomEvent).detail;
            const supported=VISUALIZER_REGISTRY.map(entry=>entry.mode);
            if(Array.isArray(next)&&next.length>0&&new Set(next).size===next.length&&next.every(mode=>supported.includes(mode)))onPool(next);
        };
        element?.addEventListener('tingyu-native-multi',apply);
        return ()=>element?.removeEventListener('tingyu-native-multi',apply);
    },[enabled,onPool]);
    const rows=<>
        <SettingsRow title={t('options.randomStylePerSong')} description="切歌时自动更换舞台样式。" dividerClass="border-current/10" isLast={!enabled}
            control={<SettingsToggle checked={enabled} onChange={()=>onToggle(!enabled)} offClass="bg-current/20" ariaLabel={t('options.randomStylePerSong')} onColor="var(--accent-color)"/>}/>
        {enabled&&<button ref={root} type="button" aria-label="参与随机的样式" data-native-multi={JSON.stringify(pool)}
            data-native-options={JSON.stringify(VISUALIZER_REGISTRY.map(entry=>({value:entry.mode,label:getVisualizerModeLabel(entry.mode,t)})))}>
            参与随机的样式 · 已选择 {pool.length}/{VISUALIZER_REGISTRY.length}
        </button>}
    </>;
    return embedded?<div data-settings-anchor="randomStyleRange" data-settings-layout="column">{rows}</div>:
        <SettingsAnchor anchorId="randomStyleRange" label={t('options.randomStyleRange')} nativeLayout={{kind:'card',gap:0,radius:12,border:true}}>{rows}</SettingsAnchor>;
}
