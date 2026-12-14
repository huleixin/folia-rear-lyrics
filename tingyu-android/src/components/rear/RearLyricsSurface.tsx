import {setVisualizerLowPowerDemand,invalidateVisualizerLowPower} from '../../utils/visualizerFrameChannel';
import {useRearAod} from '../../services/rearAodRuntime';
import {rearBootTrace} from '../../services/rearBootTrace';
import { useRearStageActive } from '../../hooks/useStageActivity';
import { configureRearQuality, setStageAdaptiveScale } from '../../utils/stageQualityRuntime';
import { getStagePowerPolicy, setStagePowerMode } from '../../utils/stagePowerPolicy';
import { setGlobalVisualizerFrameRate } from '../../utils/frameRateLimiter';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMotionValue } from 'framer-motion';
import VisualizerBackgroundRenderer from '../visualizer/backgrounds/VisualizerBackgroundRenderer';
import { createRearLyricsTransport } from '../../services/rearLyricsTransport';
import { getSizedCoverUrl } from '../../utils/coverUrl';
import { PlayerState } from '../../types';
import type { ObsBrowserSourceConfig } from '../../types/obsBrowserSource';
import RearLyricsViewport from './RearLyricsViewport';
import { useRearViewport } from '../../hooks/useRearViewport';
import { createRearStateRelay } from '../../services/rearStateRelay';
import {createRearModeRelay} from '../../services/rearModeRelay';

// src/components/rear/RearLyricsSurface.tsx
// Full-panel wallpaper and a separate, transparent lyric viewport share the published Folia settings.
export default function RearLyricsSurface() {
    const aod=useRearAod();
    const panel = useRef<HTMLIFrameElement>(null);
    const modeRelay=useRef<ReturnType<typeof createRearModeRelay>|null>(null);
    const active = useRearStageActive();
    const viewport = useRearViewport();
    const [config, setConfig] = useState<ObsBrowserSourceConfig | null>(null);
    const [paused, setPaused] = useState(true);
    const [sleeping, setSleeping] = useState(false);
    const audioPower = useMotionValue(0);
    const bass = useMotionValue(0), lowMid = useMotionValue(0), mid = useMotionValue(0);
    const vocal = useMotionValue(0), treble = useMotionValue(0);
    const spectrum = useMotionValue(new Uint8Array(0));
    const audioBands = useMemo(() => ({ bass, lowMid, mid, vocal, treble, spectrum }), [bass, lowMid, mid, vocal, treble, spectrum]);
    const reveal = useCallback(() => {
        panel.current?.contentWindow?.dispatchEvent(new Event('folia-rear-reveal'));
    }, []);
    useEffect(() => {
        rearBootTrace('react-mounted');
        document.title = 'Folia Rear Lyrics';
        document.documentElement.dataset.foliaSurface = 'rear-lyrics';
        const relay = createRearStateRelay(() => panel.current?.contentWindow);
        const transport = createRearLyricsTransport(() => undefined, () => undefined, false, { onSnapshot: relay.publish });
        const unsubscribe = transport.subscribe({
            config: value => { rearBootTrace('state-config');setConfig(value); configureRearQuality(value); setGlobalVisualizerFrameRate(value.rearQuality === 'eco' ? 30 : value.visualizerFrameRate ?? 60); },
            clock: value => setPaused(value.playerState !== PlayerState.PLAYING),
            connected: relay.setConnected,
            audio: value => {
                audioPower.set(value.audioPower);
                bass.set(value.bands.bass); lowMid.set(value.bands.lowMid); mid.set(value.bands.mid);
                vocal.set(value.bands.vocal); treble.set(value.bands.treble);
                spectrum.set(new Uint8Array(value.spectrum));
            },
        });
        window.addEventListener('folia-rear-reveal', reveal);
        const power = (event: Event) => {
            const detail = (event as CustomEvent<{ sleeping: boolean }>).detail;
            setSleeping(detail?.sleeping === true);
            if(detail?.sleeping!==true)relay.reset();
            const frame = panel.current?.contentWindow;
            if (frame) frame.dispatchEvent(new CustomEvent('folia-rear-power', { detail }));
        };
        const modes=createRearModeRelay(()=>panel.current?.contentWindow);modeRelay.current=modes;
        const adjustBackground = (event: Event) => {
            const { mode, scale } = (event as CustomEvent<{mode:string;scale:number}>).detail;
            setStageAdaptiveScale(mode, scale);
            setStageAdaptiveScale('background', scale);
        };
        window.addEventListener('tingyu-rear-background-scale', adjustBackground);
        window.addEventListener('folia-rear-visual-change',invalidateVisualizerLowPower);
        const resync=()=>relay.reset();
        window.addEventListener('folia-rear-resync',resync);
        window.addEventListener('folia-rear-power', power);
        return () => { window.removeEventListener('tingyu-rear-background-scale',adjustBackground);modes.dispose();modeRelay.current=null;relay.dispose(); unsubscribe();window.removeEventListener('folia-rear-visual-change',invalidateVisualizerLowPower);window.removeEventListener('folia-rear-reveal', reveal); window.removeEventListener('folia-rear-power', power); window.removeEventListener('folia-rear-resync',resync); };
    }, [audioPower, audioBands, bass, lowMid, mid, vocal, treble, spectrum, reveal]);
    useEffect(() => {
        setStagePowerMode(sleeping ? 'DEEP_SLEEP' : aod ? 'AOD' : 'NORMAL');
        const moving = aod && active && config && !config.staticMode && !paused && !sleeping;
        setVisualizerLowPowerDemand(moving ? () => 1000 / getStagePowerPolicy().backgroundFps : null);
        if (moving) invalidateVisualizerLowPower();
        return () => setVisualizerLowPowerDemand(null);
    }, [aod, active, config, paused, sleeping]);
    return <main data-testid="rear-lyrics-surface" onPointerDownCapture={reveal}
        style={{ position: 'fixed', inset: 0, overflow: 'hidden', touchAction: 'none', userSelect: 'none', background: aod?'#000':config?.theme.backgroundColor ?? '#09090b' }}>
        <div data-testid="rear-wallpaper" style={{ filter:aod?'brightness(.72) saturate(.82)':undefined, background:config?.theme.backgroundColor??'#09090b', position: 'absolute', inset: 0, zIndex: 0, pointerEvents: 'none', opacity: config?.visualizerOpacity ?? 1 }}>
            {/* The panel owns this wallpaper; a transparent player page must still leave something
                behind the lyric frame, or 雾笺 with 窗外 = 背景 would show a black sheet. */}
            {config && active && <VisualizerBackgroundRenderer config={{...config.background, transparent: false}} theme={config.theme}
                isDaylight={config.isDaylight} coverUrl={getSizedCoverUrl(config.coverUrl, 1024)}
                audioPower={audioPower} audioBands={audioBands} seed={config.seed} staticMode={config.staticMode} paused={paused || sleeping} />}
        </div>
        <RearLyricsViewport onLoad={()=>modeRelay.current?.replay()} ref={panel} viewport={viewport} />
    </main>;
}
