import { DEFAULT_LUMIERE_TUNING } from '../types';
import { DEFAULT_HANABI_TUNING } from '../components/visualizer/hanabi/types';
import type { Line, VisualizerMode } from '../types';
import type { VisualizerSharedProps } from '../components/visualizer/definition';
import { useSyncExternalStore } from 'react';
import { getStageAdaptiveScale, isRearQualityLimited, subscribeStageQuality } from './stageQualityRuntime';
import type { RearQuality } from './stagePowerPolicy';
import { buildWordGraphemeTimings } from './lyrics/graphemeTiming';

const fontFactors: Partial<Record<VisualizerMode, number>> = { fume: 1.08, diorama: 1.12, sonnet: 1.16 };
const sentenceMotion = new Set<VisualizerMode>(['claddagh', 'partita', 'tempera', 'hanabi', 'lumiere']);

// A renderer-only projection. The lyric document, seek positions and subtitle timing stay authoritative.
export function rearStageLines(mode: VisualizerMode, lines: Line[], wordTimed?: boolean) {
    if (wordTimed !== false || !sentenceMotion.has(mode)) return lines;
    return lines.map(line => {
        const word = line.words[0];
        if (line.words.length > 1 || word?.syllables?.length || !line.fullText.trim()
            || !Number.isFinite(line.endTime - line.startTime) || line.endTime <= line.startTime) return line;
        if (word && (word.text !== line.fullText || word.startTime !== line.startTime || word.endTime !== line.endTime)) return line;
        const timings = buildWordGraphemeTimings({ text: line.fullText, startTime: line.startTime, endTime: line.endTime });
        return timings.length < 2 ? line : { ...line, words: timings.map(({ char, startTime, endTime }) => ({ text: char, startTime, endTime })) };
    });
}

export function useRearEffectScale(mode: VisualizerMode, quality: RearQuality | null) {
    return useSyncExternalStore(subscribeStageQuality,
        () => quality === 'auto' && (mode === 'hanabi' || mode === 'lumiere') ? getStageAdaptiveScale(mode) : 1,
        () => 1);
}

export function rearStagePresentation(mode: VisualizerMode, props: VisualizerSharedProps, quality: RearQuality | null, effectScale = 1) {
    const result = { ...props, lyricsFontScale: (props.lyricsFontScale ?? 1) * (fontFactors[mode] ?? 1) };
    // Stage defaults are already full quality when no explicit tuning was transported.
    if (quality === 'max') {
        if (mode === 'hanabi' && result.hanabiTuning) result.hanabiTuning = { ...result.hanabiTuning, renderQuality: 'full' };
        if (mode === 'lumiere' && result.lumiereTuning) result.lumiereTuning = { ...result.lumiereTuning, renderQuality: 'full' };
        if (mode === 'tempera' && result.temperaTuning) result.temperaTuning = { ...result.temperaTuning, postProcessTextureCompression: false };
    }
    if (quality === 'eco' || quality === 'auto' && (effectScale < 1 || isRearQualityLimited())) {
        const cap = quality === 'eco' || effectScale <= .7 ? 'low' : 'balanced';
        if (mode === 'hanabi') result.hanabiTuning = { ...(result.hanabiTuning ?? DEFAULT_HANABI_TUNING), renderQuality: result.hanabiTuning?.renderQuality === 'low' ? 'low' : cap };
        if (mode === 'lumiere') result.lumiereTuning = { ...(result.lumiereTuning ?? DEFAULT_LUMIERE_TUNING), renderQuality: result.lumiereTuning?.renderQuality === 'low' ? 'low' : cap };
    }
    return result;
}
