import type { SongResult, VisualizerMode } from '../types';
import { BUILTIN_VISUALIZER_MODES, isBuiltinVisualizerMode } from '../types/visualizerModes';
import type { StageProRules, StageProStyleTag } from './stageProPack';

type FeatureWeights = Partial<Record<StageProStyleTag, number>>;
export type ExistingStageAudioProfile = { bpm: number | null; headDb: number | null; lufs: number | null; partial?: boolean };

/** Evidence at the song boundary only. Never read live analyser samples from a previous song. */
export function getStageFeatureWeights(song: SongResult, profile: ExistingStageAudioProfile | null): FeatureWeights {
    const result: FeatureWeights = {};
    const add = (tag: StageProStyleTag, value: number) => { result[tag] = (result[tag] ?? 0) + value; };
    const bpm = profile?.bpm;
    if (typeof bpm === 'number' && Number.isFinite(bpm) && bpm >= 45 && bpm <= 230) {
        if (bpm < 87) { add('calm', 4); add('lyrical', 3); add('atmospheric', 2); }
        else if (bpm < 113) { add('lyrical', 3); add('atmospheric', 2); add('dreamy', 1); }
        else if (bpm < 135) { add('rhythmic', 4); add('dynamic', 2); }
        else { add('rhythmic', 5); add('dynamic', 4); }
        // Loudness by itself is not a genre or a tempo. Use it only as a small adjustment.
        const loudness = profile?.headDb ?? profile?.lufs;
        if (typeof loudness === 'number' && Number.isFinite(loudness) && loudness < 0 && loudness > -80) {
            if (loudness < -23) { add('calm', 2); add('minimal', 1); }
            if (loudness > -12 && bpm >= 110) add('dynamic', 2);
        }
    }
    // Only explicit style/version descriptors. An ordinary song title is not a genre label.
    const label = (song.name + ' ' + (song.album?.name ?? '')).slice(0, 256);
    if (/\b(?:acoustic|ballad|lullaby|piano ver(?:sion)?|lo[ -]?fi|ambient)\b|不插电|抒情版|摇篮曲|钢琴版/.test(label.toLowerCase())) {
        add('calm', 4); add('lyrical', 3); add('minimal', 2);
    }
    if (/\b(?:dance mix|club mix|hardstyle|drum and bass|dnb|techno)\b|舞曲版|电音版/.test(label.toLowerCase())) {
        add('rhythmic', 4); add('dynamic', 4);
    }
    if (/\b(?:wedding ver(?:sion)?|wedding mix)\b|婚礼版/.test(label.toLowerCase())) {
        add('romantic', 4); add('lyrical', 2);
    }
    if (song.isPureMusic === true && result.calm !== undefined) add('atmospheric', 1);
    return result;
}

const hash = (value: string) => {
    let out = 0;
    for (let index = 0; index < value.length; index++) out = (Math.imul(out, 31) + value.charCodeAt(index)) >>> 0;
    return out;
};

export type StageChoice = { mode: VisualizerMode; evidence: 'features' | 'manual-fallback' };

export function chooseSmartStage(args: {
    key: string;
    rules: StageProRules;
    weights: FeatureWeights;
    fallback: VisualizerMode;
    previous: readonly VisualizerMode[];
}): StageChoice {
    const { key, rules, weights, fallback, previous } = args;
    const candidates = BUILTIN_VISUALIZER_MODES.flatMap(mode => {
        const tags = Object.prototype.hasOwnProperty.call(rules.styles, mode) ? rules.styles[mode] : undefined;
        if (!Array.isArray(tags) || !tags.length) return [];
        const score = [...new Set(tags)].reduce((sum, tag) => sum + (weights[tag] ?? 0), 0);
        return score > 0 ? [{ mode, score }] : [];
    });
    if (!candidates.length) return { mode: fallback, evidence: 'manual-fallback' };
    const best = Math.max(...candidates.map(candidate => candidate.score));
    // Avoid recent modes among close matches but never prefer an unrelated style to strong evidence.
    const comparable = candidates.filter(candidate => candidate.score >= best - 2);
    const fallbackTags = isBuiltinVisualizerMode(fallback) && Array.isArray(rules.styles[fallback])
        ? rules.styles[fallback] : [];
    comparable.sort((a, b) => {
        const rating = (candidate: typeof a) => {
            const recent = previous.indexOf(candidate.mode);
            const affinity = rules.styles[candidate.mode].filter(tag => fallbackTags.includes(tag)).length;
            return candidate.score + Math.min(affinity, 3) * 0.2 - (recent >= 0 ? 4 - recent : 0);
        };
        return rating(b) - rating(a) || hash(key + b.mode) - hash(key + a.mode);
    });
    return { mode: comparable[0].mode, evidence: 'features' };
}
