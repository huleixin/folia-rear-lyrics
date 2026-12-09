import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { DEFAULT_MONET_BACKGROUND_TUNING, type MonetBackgroundImage, type MonetBackgroundTuning, type Theme } from '../../../../types';
import { colorWithAlpha } from '../../colorMix';
import { getMonetBackgroundCacheKey, resolveMonetBackgroundDataUrl, checkCanvasFilterSupport } from '../../monet/monetBackgroundPipeline';
import { buildMonetDriftTrack } from './monetBackgroundDrift';
import { useReducedMotionFor } from '../../../../hooks/useReducedMotionFor';
import type { MonetImageFraming } from '../../../../types';
import { DEFAULT_MONET_IMAGE_FRAMING, monetImageOrientation, normalizeMonetImageFraming, panMonetImage, resolveMonetImageRect } from './monetImageFraming';

// src/components/visualizer/backgrounds/monet/MonetBackgroundLayer.tsx
// Shared shell-level Monet image background with debounced bitmap post-processing.
interface MonetBackgroundLayerProps {
    customFramingEnabled?: boolean;
    coverUrl?: string | null;
    monetBackgroundImage?: MonetBackgroundImage | null;
    theme: Theme;
    isDaylight?: boolean;
    tuning?: MonetBackgroundTuning;
    transparentBackground?: boolean;
    staticMode?: boolean;
    paused?: boolean;
}

const PIPELINE_DEBOUNCE_MS = 180;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Plays the noise-driven drift track on `ref` for as long as it stays enabled. The keyframes are
 * handed to the Web Animations API rather than written per frame, so playback stays on the
 * compositor and costs no main-thread work once started.
 */
const useMonetBackgroundDrift = (
    ref: React.RefObject<HTMLDivElement | null>,
    enabled: boolean,
    strength: number,
    reducedMotion: boolean,
    paused: boolean,
) => {
    const liveAnimation = useRef<Animation | null>(null);
    const pausedRef = useRef(paused); pausedRef.current = paused;
    useEffect(() => {
        const element = ref.current;
        if (!element || !enabled || strength <= 0 || typeof element.animate !== 'function') {
            return;
        }

        if (reducedMotion) return;

        const track = buildMonetDriftTrack(strength);
        const animation = element.animate(track.keyframes, {
            duration: track.durationMs,
            iterations: Infinity,
            easing: 'linear',
        });

        liveAnimation.current = animation;
        if (pausedRef.current) animation.pause();
        return () => { animation.cancel(); liveAnimation.current = null; };
    }, [enabled, ref, strength, reducedMotion]);
    useEffect(() => { if (paused) liveAnimation.current?.pause(); else liveAnimation.current?.play(); }, [paused]);
};

const resolveSourceUrl = (
    coverUrl: string | null | undefined,
    monetBackgroundImage: MonetBackgroundImage | null | undefined,
    tuning: MonetBackgroundTuning,
) => (
    tuning.backgroundSource === 'uploaded-global'
        ? monetBackgroundImage?.url ?? coverUrl ?? null
        : coverUrl ?? monetBackgroundImage?.url ?? null
);

type FramingDrag = { phase: 'move' | 'end' | 'cancel'; dx: number; dy: number };

// Used by the stage and the static in-settings framing preview. Only the latter receives gestures.
export const MonetCustomImageLayer = ({ image, theme, tuning, staticMode = false, paused = false, framing, onFramingChange, previewHost }: {
    image: MonetBackgroundImage; theme: Theme; tuning: MonetBackgroundTuning; staticMode?: boolean; paused?: boolean;
    framing?: MonetImageFraming; onFramingChange?: (next: MonetImageFraming) => void;
    previewHost?: React.RefObject<HTMLDivElement | null>;
}) => {
    const container = useRef<HTMLDivElement>(null);
    const drift = useRef<HTMLDivElement>(null);
    const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
    const draftRef = useRef<MonetImageFraming | null>(null);
    const [draft, setDraft] = useState<MonetImageFraming | null>(null);
    const [viewport, setViewport] = useState({ width: 0, height: 0 });
    const [natural, setNatural] = useState({ width: 0, height: 0 });
    const [ambient, setAmbient] = useState<string | null>(null);
    const selected = framing ?? normalizeMonetImageFraming(tuning.customImageFraming?.[monetImageOrientation(viewport)] ?? DEFAULT_MONET_IMAGE_FRAMING);
    const rect = resolveMonetImageRect(natural, viewport, draft ?? selected);
    const options = { customAmbient: true, monetBackgroundImage: image, theme, tuning };
    const cacheKey = getMonetBackgroundCacheKey(options);
    const reduceMotion = useReducedMotionFor('monetBackground');
    const strength = clamp(tuning.backgroundDriftStrength ?? 0, 0, 1);
    const driftEnabled = tuning.backgroundDriftEnabled && !staticMode && strength > 0;
    useMonetBackgroundDrift(drift, driftEnabled, strength, reduceMotion, paused);

    useEffect(() => {
        const node = container.current;
        if (!node) return;
        const read = () => {
            const { clientWidth: width, clientHeight: height } = node;
            setViewport(previous => previous.width === width && previous.height === height ? previous : { width, height });
        };
        read();
        const resize = new ResizeObserver(read);
        resize.observe(node);
        return () => resize.disconnect();
    }, []);

    useEffect(() => {
        let cancelled = false;
        const timer = window.setTimeout(() => {
            void resolveMonetBackgroundDataUrl(options).then(url => { if (!cancelled) setAmbient(url); });
        }, PIPELINE_DEBOUNCE_MS);
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [cacheKey]);

    const handleDrag = ({ phase, dx, dy }: FramingDrag) => {
        if (!onFramingChange || !rect) return;
        if (phase === 'move') {
            const next = panMonetImage(draftRef.current ?? selected, rect.travelX, rect.travelY, dx, dy);
            draftRef.current = next;
            setDraft(next);
        } else {
            if (phase === 'end' && draftRef.current) onFramingChange(draftRef.current);
            draftRef.current = null;
            setDraft(null);
        }
    };
    const latestDrag = useRef(handleDrag);
    latestDrag.current = handleDrag;
    useEffect(() => {
        const host = previewHost?.current;
        if (!host) return;
        const receive = (event: Event) => latestDrag.current((event as CustomEvent<FramingDrag>).detail);
        host.addEventListener('tingyu-preview-drag', receive);
        return () => host.removeEventListener('tingyu-preview-drag', receive);
    }, [previewHost]);

    // Soften the transition only where the actual image edge meets the ambient fill.
    const feather = (offset: number, length: number, viewportLength: number, axis: string) => {
        if (offset <= 0.5 && offset + length >= viewportLength - 0.5) return null;
        const edge = Math.min(20, length * 0.055);
        const start = offset > 0.5 ? `transparent, black ${edge}px` : 'black';
        const end = offset + length < viewportLength - 0.5 ? `black calc(100% - ${edge}px), transparent` : 'black';
        return `linear-gradient(to ${axis}, ${start}, ${end})`;
    };
    const mask = rect ? [feather(rect.left, rect.width, viewport.width, 'right'),
        feather(rect.top, rect.height, viewport.height, 'bottom')].filter(Boolean).join(', ') : '';
    const cssBlur = ambient && checkCanvasFilterSupport() ? 0 : Math.max(18, tuning.backgroundBlurPx);
    const overlay = clamp(tuning.backgroundOverlayOpacity, 0, 1);
    const half = tuning.backgroundLayout === 'half-pane-gradient';
    const bg = theme.backgroundColor;
    const wash = tuning.backgroundWashColorMode === 'custom' ? tuning.backgroundWashCustomColor : theme.accentColor;
    return (
        <div ref={container} className="absolute inset-0 z-0 overflow-hidden"
            style={{ backgroundColor: bg, touchAction: onFramingChange ? 'none' : undefined }}
            onPointerDown={onFramingChange && (event => {
                if (!event.isPrimary || event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            })}
            onPointerMove={onFramingChange && (event => {
                const start = pointer.current;
                if (!start || start.id !== event.pointerId) return;
                handleDrag({ phase: 'move', dx: event.clientX - start.x, dy: event.clientY - start.y });
                pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            })}
            onPointerUp={onFramingChange && (event => {
                if (pointer.current?.id !== event.pointerId) return;
                pointer.current = null;
                handleDrag({ phase: 'end', dx: 0, dy: 0 });
            })}
            onLostPointerCapture={onFramingChange && (() => {
                if (!pointer.current) return;
                pointer.current = null;
                handleDrag({ phase: 'cancel', dx: 0, dy: 0 });
            })}>
            <div ref={drift} className="absolute inset-0" style={{ willChange: driftEnabled ? 'transform' : undefined }}>
                <div className="absolute bg-cover bg-center" style={{ inset: cssBlur ? -cssBlur * 2 : 0,
                    backgroundImage: `url("${ambient ?? image.url}")`, filter: cssBlur ? `blur(${cssBlur}px)` : undefined }} />
            </div>
            <img aria-hidden="true" alt="" decoding="async" draggable={false} src={image.url}
                onLoad={event => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
                className="pointer-events-none absolute max-w-none"
                style={rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height,
                    maskImage: mask || undefined, maskComposite: 'intersect',
                    filter: tuning.backgroundGrayscale > 0 || tuning.backgroundSaturation !== 1
                        ? `grayscale(${tuning.backgroundGrayscale}) saturate(${tuning.backgroundSaturation})` : undefined }
                    : { visibility: 'hidden', width: 0, height: 0 }} />
            <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `linear-gradient(90deg,
                ${colorWithAlpha(bg, 0.14 + overlay * 0.28)}, ${colorWithAlpha(bg, 0.29 + overlay * 0.32)} ${half ? 28 : 44}%,
                ${colorWithAlpha(bg, 0.72 + overlay * 0.18)}), ${colorWithAlpha(wash, tuning.backgroundWash * 0.26)}` }} />
            {!staticMode && tuning.backgroundStreaksEnabled && (
                <div aria-hidden className="pointer-events-none absolute inset-0" style={{
                    background: `repeating-linear-gradient(90deg, transparent 0 7%, ${colorWithAlpha(bg, 0.12 + overlay * 0.08)} 7% calc(7% + 1px))`,
                    maskImage: 'linear-gradient(transparent, black 35%, transparent 90%)',
                }} />
            )}
        </div>
    );
};

const MonetBackgroundLayer: React.FC<MonetBackgroundLayerProps> = ({
    customFramingEnabled,
    coverUrl,
    monetBackgroundImage,
    theme,
    isDaylight = false,
    tuning = DEFAULT_MONET_BACKGROUND_TUNING,
    transparentBackground = false,
    staticMode = false,
    paused = false,
}) => {
    const sourceUrl = resolveSourceUrl(coverUrl, monetBackgroundImage, tuning);
    if (transparentBackground) return null;
    if (customFramingEnabled && monetBackgroundImage && sourceUrl === monetBackgroundImage.url) {
        return <MonetCustomImageLayer key={monetBackgroundImage.url} image={monetBackgroundImage} tuning={tuning}
            theme={theme} staticMode={staticMode} paused={paused} />;
    }
    return <MonetPosterBackground coverUrl={coverUrl} monetBackgroundImage={monetBackgroundImage}
        theme={theme} isDaylight={isDaylight} tuning={tuning} staticMode={staticMode} paused={paused} />;
};

const MonetPosterBackground: React.FC<MonetBackgroundLayerProps> = ({
    coverUrl, monetBackgroundImage, theme, isDaylight = false, tuning = DEFAULT_MONET_BACKGROUND_TUNING,
    staticMode = false, paused = false,
}) => {
    const [pipelineUrl, setPipelineUrl] = useState<string | null>(null);
    const sourceUrl = resolveSourceUrl(coverUrl, monetBackgroundImage, tuning);

    const fallbackGradient = useMemo(
        () => `linear-gradient(135deg, ${colorWithAlpha(theme.accentColor, 0.22)}, ${colorWithAlpha(theme.backgroundColor, 0.96)} 50%, ${colorWithAlpha(theme.primaryColor, 0.18)})`,
        [theme],
    );
    const readabilityGradient = useMemo(
        () => `linear-gradient(90deg, ${colorWithAlpha(theme.backgroundColor, 0.18)} 0%, ${colorWithAlpha(theme.backgroundColor, 0.32)} 34%, ${colorWithAlpha(theme.backgroundColor, 0.66)} 70%, ${colorWithAlpha(theme.backgroundColor, 0.82)} 100%)`,
        [theme],
    );
    const backgroundCacheKey = useMemo(
        () => getMonetBackgroundCacheKey({
            coverUrl,
            monetBackgroundImage,
            theme,
            tuning,
        }),
        [coverUrl, monetBackgroundImage, theme, tuning],
    );

    useEffect(() => {
        let cancelled = false;
        let timeoutId: number | undefined;

        if (!sourceUrl) {
            setPipelineUrl(null);
            return () => {
                cancelled = true;
            };
        }

        timeoutId = window.setTimeout(() => {
            void resolveMonetBackgroundDataUrl({
                coverUrl,
                monetBackgroundImage,
                theme,
                tuning,
            }).then(url => {
                if (!cancelled) {
                    setPipelineUrl(current => (current === url ? current : url));
                }
            });
        }, PIPELINE_DEBOUNCE_MS);

        return () => {
            cancelled = true;
            if (timeoutId !== undefined) {
                window.clearTimeout(timeoutId);
            }
        };
    }, [backgroundCacheKey, sourceUrl]);

    const driftRef = useRef<HTMLDivElement | null>(null);
    const driftStrength = clamp(tuning.backgroundDriftStrength ?? 0, 0, 1);
    const driftEnabled = Boolean(tuning.backgroundDriftEnabled) && !staticMode && driftStrength > 0;
    const reduceBackgroundMotion = useReducedMotionFor('monetBackground');
    useMonetBackgroundDrift(driftRef, driftEnabled, driftStrength, reduceBackgroundMotion, paused);
    // Only promote the layer while it actually moves; an idle drift wrapper stays a plain div.
    const driftStyle = useMemo<React.CSSProperties | undefined>(
        () => (driftEnabled ? { willChange: 'transform' } : undefined),
        [driftEnabled],
    );

    const isCanvasFilterSupported = useMemo(() => checkCanvasFilterSupport(), []);
    const blurValue = !isCanvasFilterSupported ? tuning.backgroundBlurPx : 0;

    const blurStyle = useMemo<React.CSSProperties>(() => {
        if (blurValue <= 0) return {};
        return {
            filter: `blur(${blurValue}px)`,
            WebkitFilter: `blur(${blurValue}px)`,
            transform: 'scale(1.1) translateZ(0)',
        };
    }, [blurValue]);

    const resolvedBackgroundImage = pipelineUrl
        ? `url(${pipelineUrl})`
        : sourceUrl
            ? `linear-gradient(135deg, ${colorWithAlpha(theme.accentColor, 0.2)}, ${colorWithAlpha(theme.backgroundColor, 0.78)}), url(${sourceUrl})`
            : fallbackGradient;

    if (tuning.backgroundLayout === 'full-overlay') {
        return (
            <div className="absolute inset-0 z-0 overflow-hidden">
                <div ref={driftRef} className="absolute inset-0" style={driftStyle}>
                    <AnimatePresence initial={false}>
                        <motion.div
                            key={pipelineUrl || sourceUrl || 'fallback'}
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.8, ease: 'easeInOut' }}
                            className="absolute inset-0"
                            style={{
                                backgroundColor: theme.backgroundColor,
                                backgroundImage: resolvedBackgroundImage,
                                backgroundSize: 'cover',
                                backgroundPosition: 'center',
                                ...blurStyle,
                            }}
                        />
                    </AnimatePresence>
                </div>
                <div
                    className="absolute inset-0"
                    style={{ background: readabilityGradient }}
                />
            </div>
        );
    }

    const baseImageOpacity = isDaylight ? 0.7 : 0.3;
    const imageOpacity = baseImageOpacity + clamp(tuning.backgroundOverlayOpacity, 0, 1) * 0.16;
    const imagePositionX = clamp(50 + tuning.backgroundHalfPaneOffsetX, 10, 90);

    return (
        <div className="absolute inset-0 z-0 overflow-hidden">
            <div
                className="absolute inset-0"
                style={{
                    backgroundColor: theme.backgroundColor,
                    backgroundImage: fallbackGradient,
                }}
            />
            <AnimatePresence initial={false}>
                {pipelineUrl || sourceUrl ? (
                    <div
                        className="absolute inset-y-0 left-0 w-[72%] sm:w-[68%] lg:w-[60%] overflow-hidden"
                        style={{
                            WebkitMaskImage: 'linear-gradient(90deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0.94) 48%, rgba(0,0,0,0.46) 74%, rgba(0,0,0,0) 100%)',
                            maskImage: 'linear-gradient(90deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0.94) 48%, rgba(0,0,0,0.46) 74%, rgba(0,0,0,0) 100%)',
                        }}
                    >
                        <div ref={driftRef} className="absolute inset-0" style={driftStyle}>
                            <motion.div
                                key={pipelineUrl || sourceUrl || 'fallback'}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: imageOpacity }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.8, ease: 'easeInOut' }}
                                className="absolute inset-0"
                                style={{
                                    backgroundImage: resolvedBackgroundImage,
                                    backgroundRepeat: 'no-repeat',
                                    backgroundSize: 'cover',
                                    backgroundPosition: `${imagePositionX}% center`,
                                    ...blurStyle,
                                }}
                            />
                        </div>
                    </div>
                ) : null}
            </AnimatePresence>
            <div
                className="absolute inset-0"
                style={{
                    background: `linear-gradient(90deg, ${colorWithAlpha(theme.backgroundColor, 0.14)} 0%, ${colorWithAlpha(theme.backgroundColor, 0.28)} 28%, ${colorWithAlpha(theme.backgroundColor, 0.62)} 64%, ${colorWithAlpha(theme.backgroundColor, 0.86)} 100%)`,
                }}
            />
            <div
                className="absolute inset-0"
                style={{
                    backgroundImage: `radial-gradient(circle at 18% 34%, ${colorWithAlpha(theme.accentColor, 0.18)}, transparent 36%)`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                }}
            />
            <div
                className="absolute inset-0"
                style={{ background: readabilityGradient }}
            />
        </div>
    );
};

export default MonetBackgroundLayer;
