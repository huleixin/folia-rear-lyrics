import {useInterfaceLight} from '../../hooks/useInterfaceAppearance';
import React, { lazy, Suspense, useEffect } from 'react';
import type { Theme } from '../../types';
import { useAudioSettingsStore } from '../../stores/useAudioSettingsStore';
import { useAudioToolsStore } from '../../stores/useAudioToolsStore';
const AudioEqualizerDialog = lazy(() => import('../panelTab/AudioEqualizerDialog'));
const QualityDialog = lazy(() => import('./QualityDialog'));
const LxSourceDialog = lazy(() => import('./LxSourceDialog'));
import { useLxSourceStore } from '../../stores/useLxSourceStore';
import './audioTools.css';
import { NATIVE_FIRST } from '../../services/nativePages';
import { useSettingsModalStore } from '../../stores/useSettingsModalStore';
import LxRiskDialog from './LxRiskDialog';

// src/components/audio-tools/AudioToolsHost.tsx
export default function AudioToolsHost({ theme, isDaylight: stageDaylight }: { theme: Theme; isDaylight: boolean }) {
    const isDaylight=useInterfaceLight(stageDaylight);
    const eq = useAudioSettingsStore(state => state.isAudioEqualizerOpen);
    const quality = useAudioToolsStore(state => state.open);
    const lx = useLxSourceStore(state => state.open);
    useEffect(()=>{if(NATIVE_FIRST&&lx&&useSettingsModalStore.getState().settingsModalState.initialSubview!=='lxSources')useSettingsModalStore.getState().pushSettingsSubview('lxSources');},[lx]);
    return <><Suspense fallback={null}>{eq && <AudioEqualizerDialog theme={theme} isDaylight={isDaylight}/>}{quality && <QualityDialog isDaylight={isDaylight}/>}{lx && !NATIVE_FIRST && <LxSourceDialog isDaylight={isDaylight}/>}</Suspense><LxRiskDialog isDaylight={isDaylight}/></>;
}
