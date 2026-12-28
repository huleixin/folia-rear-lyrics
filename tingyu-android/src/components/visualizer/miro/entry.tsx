import React from 'react';
import { defineVisualizer } from '../definition';
import { DEFAULT_MIRO_TUNING } from './types';
const VisualizerMiro=React.lazy(()=>import('./VisualizerMiro'));
const MiroSettingsPanel=React.lazy(()=>import('./MiroSettingsPanel'));
export default defineVisualizer({
    mode:'miro', order:29.25, labelKey:'ui.visualizerMiro', labelFallback:'米偌',previewSeed:'miro',previewStartOffset:0,
    tuningKind:'miro',
    render:props=><VisualizerMiro {...props}/>,
    renderSettingsPanel:props=><React.Suspense fallback={null}><MiroSettingsPanel {...props}/></React.Suspense>,
    resetSettings:({resetMiroTuning,setDraftMiroTuning})=>{
        setDraftMiroTuning?.(DEFAULT_MIRO_TUNING);
        if(resetMiroTuning)resetMiroTuning();
        else void import('../../../stores/useVisualizerSettingsStore').then(module=>module.useVisualizerSettingsStore.getState().handleResetMiroTuning());
    },
});
