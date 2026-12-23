import React from 'react';
import {useTranslation} from 'react-i18next';
import type {VisualizerFrameRate} from '../../../types';
import {VISUALIZER_FRAME_RATE_OPTIONS} from '../../../utils/frameRateLimiter';
import SafeRangeInput from '../../shared/SafeRangeInput';

// src/components/modal/settings/SettingsFrameRateSlider.tsx
// The graphics page and rear profile share the same discrete FPS control.
export default function SettingsFrameRateSlider({value,disabled,onChange,className}:{
    value:VisualizerFrameRate;disabled:boolean;onChange:(value:VisualizerFrameRate)=>void;className:string;
}){
    const {t}=useTranslation();
    const selected=value==='off'?60:value;
    return <div className={`ty-frame-rate-slider space-y-3 ${disabled?'opacity-50':''}`} aria-disabled={disabled} data-settings-style='{"gap":12}' data-settings-layout="column">
        <div className="flex items-center justify-between gap-3 text-xs" style={{color:'var(--ty-settings-muted,var(--text-secondary))'}} data-settings-style='{"align":"between","gap":12,"font":12,"tone":"muted"}' data-settings-layout="row">
            <span data-settings-style='{"grow":true}' data-settings-layout="wrap">{t('options.visualizerFrameRateValue')}</span><span className="font-mono" data-settings-layout="wrap">{selected} FPS</span>
        </div>
        <SafeRangeInput
            min={0}
            max={VISUALIZER_FRAME_RATE_OPTIONS.length-1}
            step={1}
            value={Math.max(0,VISUALIZER_FRAME_RATE_OPTIONS.indexOf(selected))}
            disabled={disabled}
            onValueChange={idx=>onChange(VISUALIZER_FRAME_RATE_OPTIONS[idx])}
            valueText={`${selected} FPS`}
            className={className}
            aria-label={t('options.visualizerFrameRateValue')}
            data-settings-layout="column"
        />
        <div className="flex justify-between text-[11px] font-mono" style={{color:'var(--ty-settings-muted,var(--text-secondary))'}} data-settings-style='{"align":"between","font":11,"tone":"muted"}' data-settings-layout="row">
            {VISUALIZER_FRAME_RATE_OPTIONS.map(rate=><span key={rate} data-settings-layout="wrap">{rate}</span>)}
        </div>
    </div>;
}
