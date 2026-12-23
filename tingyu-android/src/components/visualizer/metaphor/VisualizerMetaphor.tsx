import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Line } from '../../../types';
import { getLineRenderEndTime } from '../../../utils/lyrics/renderHints';
import { getRearSafeInset } from '../../../utils/visualizerSurface';
import { useStageRenderScale } from '../../../hooks/useStageRenderQuality';
import type { VisualizerSharedProps } from '../definition';
import { useVisualizerPixiHost } from '../pixiRuntimeHost';
import { useRearStageReadingArea } from '../RearStageReadingArea';
import { useVisualizerRuntime } from '../runtime';
import { useVisualizerSongCommit } from '../songHandover';
import StageCompatibilityFallback from '../StageCompatibilityFallback';
import { resolveSubtitleFontSizes } from '../subtitleFontSizes';
import VisualizerShell from '../VisualizerShell';
import VisualizerSubtitleOverlay from '../VisualizerSubtitleOverlay';
import type { MetaphorRuntime, MetaphorSong } from './createMetaphorRuntime';
import { DEFAULT_METAPHOR_TUNING, type MetaphorTuning } from './types';

// src/components/visualizer/metaphor/VisualizerMetaphor.tsx
// 隐喻的 React 外壳：挂共享 shell 与底部字幕层，托管 three.js 运行时并适配背屏安全区与共用帧调度。

const EMPTY_LINES: Line[] = [];

interface VisualizerMetaphorProps extends VisualizerSharedProps {
    metaphorTuning?: MetaphorTuning;
}

const VisualizerMetaphor: React.FC<VisualizerMetaphorProps> = (props) => {
    const {
        metaphorTuning = DEFAULT_METAPHOR_TUNING,
        currentTime,
        currentLineIndex,
        lines,
        theme,
        audioPower,
        audioBands,
        showText = true,
        lyricsFontScale = 1,
        staticMode = false,
        paused = false,
        isPreviewMode = false,
        seed = 'metaphor',
        songTitle,
        isPlayerChromeHidden = false,
        hideTranslationSubtitle = false,
        showSubtitleTranslation = true,
        subtitleContentMode,
        subtitleOverlayLayout,
        subtitleTheme,
        subtitleFontScale,
        subtitleOverlayOpacity,
        subtitleOverlayBackground,
        subtitleUpcomingLyricsBlur,
    } = props;
    // 播放页透明：纸不画，只留墨、强调色和网点。预览小图不透明以便完整展现纸墨质感。
    const seeThrough = !isPreviewMode && (props.background?.transparent ?? false);
    const rearSafe = props.rearSafeArea ?? getRearSafeInset();
    const readingArea = useRearStageReadingArea(rearSafe ?? undefined);
    const { t } = useTranslation();
    const hostRef = useRef<HTMLDivElement>(null);
    const [runtimeFailed, setRuntimeFailed] = useState(false);
    const [contextEpoch, setContextEpoch] = useState(0);
    const stageRenderScale = useStageRenderScale('metaphor');
    const renderScale = isPreviewMode ? 1 : stageRenderScale;

    const latestRef = useRef({ theme, paused, showText, staticMode, metaphorTuning, renderScale, readingArea, stageMusicDrawing: props.stageMusicDrawing });
    latestRef.current = { theme, paused, showText, staticMode, metaphorTuning, renderScale, readingArea, stageMusicDrawing: props.stageMusicDrawing };

    const committedSong = useVisualizerSongCommit({ seed, lines, currentTime, readyGraceMs: 3000 });
    const committedLines = committedSong.isInstrumental ? EMPTY_LINES : committedSong.lines;

    const { activeLine, recentCompletedLine, nextLines } = useVisualizerRuntime({
        currentTime,
        currentLineIndex,
        lines,
        getLineEndTime: getLineRenderEndTime,
    });

    const song = useMemo<MetaphorSong>(() => ({
        seed: committedSong.seed ?? 'metaphor',
        lines: committedLines,
        title: songTitle ?? '',
    }), [committedLines, committedSong.seed, songTitle]);

    const runtimeRef = useVisualizerPixiHost<MetaphorRuntime, MetaphorSong>({
        hostRef,
        label: 'Metaphor',
        rebuildKey: [currentTime, audioPower, seeThrough, contextEpoch],
        song,
        create: async (host, initialSong, signal) => {
            const { MetaphorRuntime: Runtime } = await import('./createMetaphorRuntime');
            const latest = latestRef.current;
            const runtime = await Runtime.create({
                host,
                song: initialSong,
                theme: latest.theme,
                tuning: latest.metaphorTuning,
                renderScale: latest.renderScale,
                currentTime,
                audioPower,
                getStageMusicDrawing: () => latestRef.current.stageMusicDrawing,
                paused: latest.paused,
                staticMode: latest.staticMode,
                showText: latest.showText,
                seeThrough,
                readingArea: latest.readingArea,
                onContextLost: () => setContextEpoch(epoch => epoch + 1),
                signal,
            });
            const current = latestRef.current;
            runtime.setTheme(current.theme);
            runtime.setTuning(current.metaphorTuning);
            runtime.setRenderScale(current.renderScale);
            runtime.setRearSafeArea(current.readingArea);
            runtime.setShowText(current.showText);
            runtime.setPlayback(current.paused, current.staticMode);
            return runtime;
        },
        swap: (runtime, nextSong) => runtime.swapSong(nextSong),
        destroy: runtime => runtime.destroy(),
        onFailedChange: setRuntimeFailed,
    });

    useEffect(() => { runtimeRef.current?.setTheme(theme); }, [theme, runtimeRef]);
    useEffect(() => { runtimeRef.current?.setTuning(metaphorTuning); }, [metaphorTuning, runtimeRef]);
    useEffect(() => { runtimeRef.current?.setRenderScale(renderScale); }, [renderScale, runtimeRef]);
    useEffect(() => {
        runtimeRef.current?.setRearSafeArea(readingArea);
    }, [readingArea?.left, readingArea?.top, readingArea?.width, readingArea?.height, runtimeRef]);
    useEffect(() => { runtimeRef.current?.setShowText(showText); }, [showText, runtimeRef]);
    useEffect(() => { runtimeRef.current?.setPlayback(paused, staticMode); }, [paused, staticMode, runtimeRef]);

    // 暂停或静态时拖动进度手动补一帧。
    useEffect(() => currentTime.on('change', () => {
        if (paused || staticMode) runtimeRef.current?.requestFrame();
    }), [currentTime, paused, staticMode, runtimeRef]);

    const subtitleFontSizes = resolveSubtitleFontSizes(lyricsFontScale);

    return (
        <VisualizerShell
            theme={theme}
            audioPower={audioPower}
            audioBands={audioBands}
            sharedProps={props}
            renderBackground={false}
        >
            <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
                <div ref={hostRef} className="absolute inset-0" aria-hidden="true" />
                {runtimeFailed && (
                    <StageCompatibilityFallback
                        theme={theme}
                        fontScale={lyricsFontScale}
                        area={readingArea}
                        text={showText && !committedSong.isInstrumental ? (activeLine?.fullText || t('ui.waitingForMusic')) : undefined}
                        onRetry={() => setContextEpoch(epoch => epoch + 1)}
                    />
                )}
            </div>

            <VisualizerSubtitleOverlay
                rearSafeArea={rearSafe ?? undefined}
                showText={showText}
                activeLine={activeLine}
                recentCompletedLine={recentCompletedLine}
                nextLines={nextLines}
                theme={theme}
                subtitleTheme={subtitleTheme}
                translationFontSize={subtitleFontSizes.translationFontSize}
                upcomingFontSize={subtitleFontSizes.upcomingFontSize}
                subtitleFontScale={subtitleFontScale}
                subtitleOverlayOpacity={subtitleOverlayOpacity}
                subtitleOverlayBackground={subtitleOverlayBackground}
                subtitleUpcomingLyricsBlur={subtitleUpcomingLyricsBlur}
                isPlayerChromeHidden={isPlayerChromeHidden}
                hideTranslationSubtitle={hideTranslationSubtitle}
                showSubtitleTranslation={showSubtitleTranslation}
                subtitleContentMode={subtitleContentMode}
                subtitleOverlayLayout={subtitleOverlayLayout}
            />
        </VisualizerShell>
    );
};

export default VisualizerMetaphor;
