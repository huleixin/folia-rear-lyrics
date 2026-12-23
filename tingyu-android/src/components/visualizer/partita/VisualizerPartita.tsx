import React, { useMemo, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useMotionValueEvent } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { DEFAULT_PARTITA_TUNING, Line } from '../../../types';
import { getLineRenderEndTime } from '../../../utils/lyrics/renderHints';
import { shouldPreheatLine, useVisualizerRuntime } from '../runtime';
import { type VisualizerSharedProps } from '../definition';
import VisualizerShell from '../VisualizerShell';
import { fitRearLyricFont } from '../rearTextFit';
import { getVisualizerSurface } from '../../../utils/visualizerSurface';
import VisualizerSubtitleOverlay from '../VisualizerSubtitleOverlay';
import { buildGlowWordLayoutVariants, glowWordBodyVariants } from '../glowWordVariants';
import { getGlowWordLineContainerMotion, resolveGlowWordRenderProfile } from '../glowWordTiming';
import {
    EMPTY_PARTITA_LAYOUT,
    PARTITA_PREHEAT_WINDOW,
    type PartitaSequentialLayout,
    getOrBuildPartitaLayout,
    resolvePartitaTuning,
} from './partitaLayout';
import { PartitaChunk } from './PartitaChunk';
import { useRearCurrentLineFit } from '../../../hooks/useRearCurrentLineFit';

// This one is still word-driven, but unlike Classic it needs to pre-build a column/chunk structure first.
// The flow is basically: ask runtime for the active line, optionally preheat the upcoming line,
// split the active line into chunks, place those chunks into columns, then let the words animate inside that structure.
// The important bit is that the layout should feel stable while the words are moving through it.
//
// For a single lyric line, the state handling is:
// waiting -> layout is already there, but the words stay in a light "not entered yet" state.
// active -> this is where the stagger, highlight, and line energy actually happen.
// passed -> words fall back into a softer exit state, and the chunk keeps a little bit of structure for the afterimage.

type VisualizerPartitaProps = VisualizerSharedProps;

const VisualizerPartita: React.FC<VisualizerPartitaProps> = (props) => {
    const {
        currentTime,
        currentLineIndex,
        lines,
        theme,
        subtitleTheme,
        audioPower,
        audioBands,
        showText = true,
        partitaTuning = DEFAULT_PARTITA_TUNING,
        lyricsFontScale = 1,
        subtitleFontScale = 1,
        subtitleOverlayOpacity,
        subtitleOverlayBackground,
        subtitleUpcomingLyricsBlur,
        isPlayerChromeHidden = false,
        hideTranslationSubtitle = false,
        showSubtitleTranslation = true,
        subtitleContentMode,
        subtitleOverlayLayout,
    } = props;
    const { t } = useTranslation();
    const [windowHeight, setWindowHeight] = useState(800);
    const resolvedPartitaTuning = useMemo(() => resolvePartitaTuning(partitaTuning), [partitaTuning]);
    const layoutCacheRef = useRef<Map<string, PartitaSequentialLayout>>(new Map());

    useEffect(() => {
        setWindowHeight(window.innerHeight);
        const handleResize = () => setWindowHeight(window.innerHeight);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const {
        activeLine,
        upcomingLine,
        recentCompletedLine,
        nextLines,
    } = useVisualizerRuntime({
        currentTime,
        currentLineIndex,
        lines,
        getLineEndTime: getLineRenderEndTime,
    });
    const activeLineRenderProfile = activeLine ? resolveGlowWordRenderProfile(activeLine) : null;
    const rear = Boolean(getVisualizerSurface());
    const { ref: rearFrameRef } = useRearCurrentLineFit(currentTime, activeLine,
        `[data-partita-line="${activeLine?.startTime}"] .inline-block.origin-center.whitespace-nowrap > span.relative.z-10.block`);
    const activeLineContainerMotion = getGlowWordLineContainerMotion(activeLineRenderProfile);

    const sequentialLayout = useMemo(() => {
        if (!activeLine) {
            return EMPTY_PARTITA_LAYOUT;
        }

        return getOrBuildPartitaLayout(layoutCacheRef.current, activeLine, theme, windowHeight, resolvedPartitaTuning);
    }, [activeLine, theme, windowHeight, resolvedPartitaTuning]);

    const guideHost = useRef<HTMLDivElement>(null);
    const guideHeight = useRef(32);
    const guideSampleAt = useRef(-Infinity);
    const nextLineRef = useRef<Line | null>(upcomingLine);
    useEffect(() => {
        nextLineRef.current = upcomingLine;
    }, [upcomingLine]);

    useEffect(() => {
        if (!showText || !resolvedPartitaTuning.showGuideLines || props.paused || props.staticMode || !props.stageMusicEnabled) {
            guideHeight.current = 32;
            guideSampleAt.current = -Infinity;
            guideHost.current?.style.removeProperty('--partita-active-guide-scale');
        }
    }, [showText, resolvedPartitaTuning.showGuideLines, props.paused, props.staticMode, props.stageMusicEnabled]);

    useMotionValueEvent(currentTime, 'change', (latest: number) => {
        const activeGuide = props.stageMusicEnabled && showText && resolvedPartitaTuning.showGuideLines;
        const music = activeGuide ? props.stageMusicDrawing?.read(Boolean(props.paused || props.staticMode)) : undefined;
        // Animate only guide spans; this is the existing playback-clock listener, not a new RAF.
        if (guideHost.current && activeGuide) {
            const height = music ? 32 + Math.round(Math.min(19, (12 * music.low + 11 * music.transient) * music.budget)) : 32;
            if (height !== guideHeight.current) {
                guideHeight.current = height;
                if (height === 32) guideHost.current.style.removeProperty('--partita-active-guide-scale');
                else guideHost.current.style.setProperty('--partita-active-guide-scale', String(height / 32));
            }
            if (music && height > 32) {
                const now = performance.now();
                if (now - guideSampleAt.current >= 1000 && guideHost.current.querySelector('[data-partita-active-guide]')) {
                    guideSampleAt.current = now;
                    props.stageMusicDrawing?.applied('partita', { activeGuideHeight: (height - 32) / 19 }, now);
                }
            }
        }
        const nextLine = nextLineRef.current;
        if (!nextLine) {
            return;
        }

        if (!shouldPreheatLine(nextLine, latest, PARTITA_PREHEAT_WINDOW)) {
            return;
        }

        getOrBuildPartitaLayout(layoutCacheRef.current, nextLine, theme, windowHeight, resolvedPartitaTuning);
    });

    const densityScale = sequentialLayout.totalGraphemes > 40 ? 0.8 : 1;
    const rearRows = sequentialLayout.columns[0]?.words.length ?? 1;
    const rearFit = fitRearLyricFont(activeLine?.fullText ?? '', theme, { scale: lyricsFontScale, maxLines: rearRows });
    const mainFontSize = rearFit !== null
        ? `${Math.max(10, Math.min(rearFit, (getVisualizerSurface()?.height ?? 200) * .86 / (rearRows * 1.5)))}px`
        : `clamp(${(2.5 * densityScale * lyricsFontScale).toFixed(3)}rem, ${(5.5 * densityScale * lyricsFontScale).toFixed(3)}vw, ${(4.5 * densityScale * lyricsFontScale).toFixed(3)}rem)`;
    const emptyFontSize = `clamp(${(1.2 * lyricsFontScale).toFixed(3)}rem, ${(2.8 * lyricsFontScale).toFixed(3)}vw, ${(1.9 * lyricsFontScale).toFixed(3)}rem)`;
    const translationFontSize = `clamp(${(1.05 * lyricsFontScale).toFixed(3)}rem, ${(2.2 * lyricsFontScale).toFixed(3)}vw, ${(1.2 * lyricsFontScale).toFixed(3)}rem)`;
    const upcomingFontSize = `clamp(${(0.875 * lyricsFontScale).toFixed(3)}rem, ${(1.8 * lyricsFontScale).toFixed(3)}vw, ${(1 * lyricsFontScale).toFixed(3)}rem)`;

    const layoutVariants = buildGlowWordLayoutVariants(theme.animationIntensity);
    const bodyVariants = glowWordBodyVariants;

    const lyricContainerFloat = useMemo(() => {
        const configByIntensity = {
            calm: { distance: 10, duration: 8.5 },
            normal: { distance: 14, duration: 7 },
            chaotic: { distance: 18, duration: 5.8 },
        } as const;

        const { distance, duration } = configByIntensity[theme.animationIntensity];

        return {
            animate: {
                y: [0, -distance, 0, distance * 0.45, 0],
                scale: [1, 1.01, 1, 0.995, 1],
            },
            transition: {
                duration,
                repeat: Infinity,
                ease: 'easeInOut' as const,
            },
        };
    }, [theme.animationIntensity]);

    return (
        <VisualizerShell
            theme={theme}
            audioPower={audioPower}
            audioBands={audioBands}
            sharedProps={props}
        >
            <div ref={rearFrameRef} data-rear-current-fit={rear ? 'partita' : undefined}
                style={rear ? { position: 'absolute', inset: 0, overflow: 'visible', transformOrigin: '0 0', pointerEvents: 'none' } : { display: 'contents' }}>
            <motion.div
                ref={guideHost}
                data-rear-content-layer="true" className="relative z-10 w-full h-full flex items-center justify-center p-2 pointer-events-none will-change-transform"
                animate={lyricContainerFloat.animate}
                transition={lyricContainerFloat.transition}
            >
                <AnimatePresence mode="popLayout">
                    {showText && activeLine && activeLineRenderProfile && (
                        <motion.div
                            key={activeLine.startTime}
                            data-partita-line={activeLine.startTime}
                            initial={activeLineContainerMotion.initial}
                            animate={activeLineContainerMotion.animate}
                            exit={activeLineContainerMotion.exit}
                            className="flex flex-row-reverse items-stretch justify-center w-full max-w-5xl"
                            style={{
                                perspective: `${sequentialLayout.lineConfig.perspective}px`,
                                gap: sequentialLayout.lineConfig.columnGap,
                                minHeight: rearFit !== null ? 0 : '320px',
                            }}
                        >
                            {sequentialLayout.columns.map((column) => {
                                return (
                                    <div
                                        key={column.id}
                                        className={rear ? 'relative flex min-h-0 min-w-0 items-center justify-center px-1'
                                            : 'relative flex min-h-[24rem] min-w-[3.8rem] items-center justify-center px-3'}
                                    >
                                        <div className="relative z-10 flex flex-col items-center justify-start">
                                            {column.words.map(({ chunkWords, displayWords, config, order, rowIndex }) => (
                                                <PartitaChunk
                                                    key={`${config.id}`}
                                                    chunkWords={chunkWords}
                                                    displayWords={displayWords}
                                                    config={config}
                                                    guideIndex={rowIndex}
                                                    currentTime={currentTime}
                                                    theme={theme}
                                                    layoutVariants={layoutVariants}
                                                    bodyVariants={bodyVariants}
                                                    baseColor={theme.primaryColor}
                                                    renderProfile={activeLineRenderProfile}
                                                    isChorus={activeLine.isChorus}
                                                    showGuideLines={resolvedPartitaTuning.showGuideLines}
                                                    fontSize={mainFontSize}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                        </motion.div>
                    )}

                    {showText && !activeLine && (
                        <motion.div
                            key="empty"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            className="text-2xl opacity-50 absolute"
                            style={{
                                color: theme.secondaryColor,
                                fontSize: emptyFontSize,
                            }}
                        >
                            {t('ui.waitingForMusic')}
                        </motion.div>
                    )}
                </AnimatePresence>
            </motion.div>
            </div>

            <VisualizerSubtitleOverlay
                showText={showText}
                activeLine={activeLine}
                recentCompletedLine={recentCompletedLine}
                nextLines={nextLines}
                theme={theme}
                subtitleTheme={subtitleTheme}
                translationFontSize={translationFontSize}
                upcomingFontSize={upcomingFontSize}
                subtitleOverlayOpacity={subtitleOverlayOpacity}
                subtitleOverlayBackground={subtitleOverlayBackground}
                subtitleUpcomingLyricsBlur={subtitleUpcomingLyricsBlur}
                subtitleFontScale={subtitleFontScale}
                isPlayerChromeHidden={isPlayerChromeHidden}
                hideTranslationSubtitle={hideTranslationSubtitle}
                showSubtitleTranslation={showSubtitleTranslation}
                subtitleContentMode={subtitleContentMode}
                subtitleOverlayLayout={subtitleOverlayLayout}
            />
        </VisualizerShell>
    );
};

export default VisualizerPartita;
