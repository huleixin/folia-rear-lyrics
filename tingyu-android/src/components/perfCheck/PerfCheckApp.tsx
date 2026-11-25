import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMotionValue } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Gauge, X } from 'lucide-react';
import VisualizerRenderer from '../visualizer/VisualizerRenderer';
import { DEFAULT_THEME } from '../../services/baseThemes';
import { useVisualizerSettingsStore } from '../../stores/useVisualizerSettingsStore';
import { findLatestActiveLineIndex } from '../../utils/appPlaybackHelpers';
import { cancelUncappedAnimationFrame, requestUncappedAnimationFrame, setGlobalVisualizerFrameRate } from '../../utils/frameRateLimiter';
import { setStageRenderSettings } from '../../utils/stageQualityRuntime';
import { FIXTURE_SECONDS, buildFixtureLines, fixtureBands } from './perfCheckFixture';
import { readCurrentPerfCheckSettings } from './perfCheckPlatform';
import { PerfCheckCancelled, runPerfCheck, type PerfCheckProgress } from './perfCheckRunner';
import PerfCheckResults from './PerfCheckResults';
import { settingsLine } from './perfCheckText';
import type { PerfCheckReport, PerfCheckSettings } from './perfCheckTypes';

// src/components/perfCheck/PerfCheckApp.tsx
// Full-screen embedded device performance check overlay on Tempera Pixi stage.
// Previews candidate quality/frame-rate settings in memory and ALWAYS restores the user's
// saved stageRenderSettings & visualizerFrameRate unless explicitly applied.

const REFERENCE_STYLE = 'tempera';

type PerfCheckAppProps = {
    embedded?: boolean;
    onClose?: () => void;
};

const PerfCheckApp: React.FC<PerfCheckAppProps> = ({ embedded = false, onClose }) => {
    const { t } = useTranslation();
    const initialStore = useMemo(() => {
        const state = useVisualizerSettingsStore.getState();
        return {
            settings: readCurrentPerfCheckSettings(),
            stageRenderSettings: state.stageRenderSettings,
        };
    }, []);
    const appliedChoiceRef = useRef<PerfCheckSettings | null>(null);
    const [progress, setProgress] = useState<PerfCheckProgress | null>(null);
    const [report, setReport] = useState<PerfCheckReport | null>(null);
    const [failed, setFailed] = useState(false);
    const abortRef = useRef<AbortController | null>(null);

    const lines = useMemo(() => buildFixtureLines(), []);
    const [lineIndex, setLineIndex] = useState(-1);
    const lineIndexRef = useRef(-1);
    const currentTime = useMotionValue(0);
    const audioPower = useMotionValue(0);
    const bass = useMotionValue(0);
    const lowMid = useMotionValue(0);
    const mid = useMotionValue(0);
    const vocal = useMotionValue(0);
    const treble = useMotionValue(0);
    const audioBands = useMemo(() => ({ bass, lowMid, mid, vocal, treble }), [bass, lowMid, mid, vocal, treble]);

    useEffect(() => {
        let handle = 0;
        const started = performance.now();
        const tick = (at: number) => {
            const time = ((at - started) / 1000) % FIXTURE_SECONDS;
            currentTime.set(time);
            const bands = fixtureBands(time);
            audioPower.set(bands.power);
            bass.set(bands.bass);
            lowMid.set(bands.lowMid);
            mid.set(bands.mid);
            vocal.set(bands.vocal);
            treble.set(bands.treble);
            const index = findLatestActiveLineIndex(lines, time);
            if (index !== lineIndexRef.current) {
                lineIndexRef.current = index;
                setLineIndex(index);
            }
            handle = requestUncappedAnimationFrame(tick);
        };
        handle = requestUncappedAnimationFrame(tick);
        return () => cancelUncappedAnimationFrame(handle);
    }, [audioPower, bass, currentTime, lines, lowMid, mid, treble, vocal]);

    const applyPreview = useCallback((next: PerfCheckSettings) => {
        setGlobalVisualizerFrameRate(next.frameRate);
        setStageRenderSettings({
            ...initialStore.stageRenderSettings,
            preset: 'custom',
            quality: { scale: next.scale, antialias: next.antialias },
        });
    }, [initialStore.stageRenderSettings]);

    const restoreSavedSettings = useCallback(() => {
        const applied = appliedChoiceRef.current;
        if (applied) {
            setGlobalVisualizerFrameRate(applied.frameRate);
            setStageRenderSettings(useVisualizerSettingsStore.getState().stageRenderSettings);
            return;
        }
        setGlobalVisualizerFrameRate(initialStore.settings.frameRate);
        setStageRenderSettings(initialStore.stageRenderSettings);
    }, [initialStore]);

    useEffect(() => {
        const controller = new AbortController();
        abortRef.current = controller;
        runPerfCheck({
            current: initialStore.settings,
            apply: applyPreview,
            onProgress: setProgress,
            signal: controller.signal,
        })
            .then((result) => {
                setReport(result);
                applyPreview(result.steps[result.recommended].settings);
            })
            .catch((error: unknown) => {
                if (error instanceof PerfCheckCancelled) return;
                console.warn('[PerfCheck] failed', error instanceof Error ? error.message : String(error));
                setFailed(true);
            });
        return () => {
            controller.abort();
            restoreSavedSettings();
        };
    }, [applyPreview, initialStore.settings, restoreSavedSettings]);

    const close = () => {
        abortRef.current?.abort();
        restoreSavedSettings();
        if (embedded) {
            onClose?.();
            return;
        }
        window.close();
    };

    const done = !progress || progress.phase === 'warmup' ? 0 : 1 + progress.step * 2 + (progress.phase === 'analysis' ? 1 : 0);
    const total = progress ? 1 + progress.steps * 2 : 1;
    const phaseText = !progress || progress.phase === 'warmup'
        ? t('perfCheck.phaseWarmup')
        : t(progress.phase === 'picture' ? 'perfCheck.phasePicture' : 'perfCheck.phaseAnalysis');

    return (
        <div className={`fixed inset-0 overflow-hidden bg-black${embedded ? ' z-[10000]' : ''}`} style={{ color: DEFAULT_THEME.primaryColor }}>
            <VisualizerRenderer
                mode={REFERENCE_STYLE}
                visualizerTunings={{}}
                currentTime={currentTime}
                currentLineIndex={lineIndex}
                lines={lines}
                theme={DEFAULT_THEME}
                isDaylight={false}
                audioPower={audioPower}
                audioBands={audioBands}
                songTitle={t('perfCheck.songTitle')}
                songArtist="TingYu"
                showText={true}
                seed="perf-check"
                paused={false}
                isPreviewMode={true}
                isPlayerChromeHidden={true}
            />
            {!report && (
                <div className="absolute left-4 top-4 z-50 flex w-[22rem] max-w-[calc(100%-2rem)] items-start gap-3 rounded-2xl bg-black/75 px-4 py-3 text-sm text-white shadow-xl backdrop-blur">
                    <Gauge className="mt-0.5 h-4 w-4 shrink-0 opacity-80" />
                    <div className="min-w-0 flex-1">
                        <div className="font-medium">{t('perfCheck.running')}</div>
                        {failed ? (
                            <div className="mt-1 text-white/70">{t('perfCheck.failed')}</div>
                        ) : (
                            <>
                                <div className="mt-1 text-white/80">{phaseText}</div>
                                {progress && progress.phase !== 'warmup' && (
                                    <div className="mt-0.5 text-xs text-white/55">
                                        {t('perfCheck.trying', { step: progress.step + 1, steps: progress.steps, settings: settingsLine(t, progress.settings) })}
                                    </div>
                                )}
                                <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                                    <div className="h-full rounded-full bg-white/70 transition-[width] duration-500" style={{ width: `${Math.round((done / total) * 100)}%` }} />
                                </div>
                                <div className="mt-2 text-xs text-white/45">{t('perfCheck.keepWindow')}</div>
                            </>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={close}
                        className="rounded-full p-1 text-white/70 transition hover:bg-white/10 hover:text-white"
                        title={t(failed ? 'perfCheck.close' : 'perfCheck.cancel')}
                        aria-label={t(failed ? 'perfCheck.close' : 'perfCheck.cancel')}
                    >
                        <X className="h-4 w-4" />
                    </button>
                </div>
            )}
            {report && (
                <PerfCheckResults
                    report={report}
                    current={initialStore.settings}
                    onPreview={applyPreview}
                    onApplied={(chosen) => { appliedChoiceRef.current = chosen; }}
                    onClose={close}
                />
            )}
        </div>
    );
};

export default PerfCheckApp;
