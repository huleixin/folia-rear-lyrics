import { DEFAULT_AUDIO_EFFECT_SETTINGS, type AudioEffectSettings } from '../utils/audioEffects';
import {
    SOUND_RECIPE_SCHEMA_VERSION,
    calculateSuggestedHeadroomDb,
    type SoundRecipe,
} from './soundRecipe';

// src/audio/officialSoundscapes.ts
// 听屿音效 Pro 第二阶段：四款官方精品声境配方（基于真实 10 段 EQ + 9 项后级 DSP 参数与防削波余量）。

export type OfficialSoundscapeId =
    | 'official-galaxy'
    | 'official-pulse'
    | 'official-whisper'
    | 'official-vintage';

export type OfficialSoundscapeMeta = {
    id: OfficialSoundscapeId;
    name: string;
    englishName: string;
    tagline: string;
    accentHint: string;
};

const withEffects = (overrides: Partial<AudioEffectSettings>): AudioEffectSettings => ({
    ...DEFAULT_AUDIO_EFFECT_SETTINGS,
    ...overrides,
});

const OFFICIAL_SEED_TIMESTAMP = 1795470000000;

const buildOfficialRecipe = (
    id: OfficialSoundscapeId,
    name: string,
    description: string,
    gains: number[],
    effects: AudioEffectSettings,
    compatibilityNotes: string,
): SoundRecipe => ({
    schemaVersion: SOUND_RECIPE_SCHEMA_VERSION,
    id,
    name,
    description,
    version: 1,
    source: 'official',
    tier: 'official_pro',
    compatibility: {
        minEngineVersion: 1,
        supportedChannels: ['media3', 'web_audio'],
        requiresStereoForWidth: true,
        notes: compatibilityNotes,
    },
    params: {
        gains,
        effects,
        headroomDb: calculateSuggestedHeadroomDb(gains, effects),
    },
    createdAt: OFFICIAL_SEED_TIMESTAMP,
    updatedAt: OFFICIAL_SEED_TIMESTAMP,
});

export const OFFICIAL_SOUNDSCAPE_METAS: readonly OfficialSoundscapeMeta[] = [
    {
        id: 'official-galaxy',
        name: '银河漫游',
        englishName: 'Galaxy',
        tagline: '空间舒展、清澈通透，适度拓宽立体声场',
        accentHint: '开阔声场 · 空气感',
    },
    {
        id: 'official-pulse',
        name: '深海律动',
        englishName: 'Pulse',
        tagline: '低频下潜有力、节奏分明，抑制中低频轰头',
        accentHint: '紧致低频 · 律动',
    },
    {
        id: 'official-whisper',
        name: '耳畔温柔',
        englishName: 'Whisper',
        tagline: '人声贴耳温润、齿音柔和，适合抒情与清唱',
        accentHint: '温润人声 · 亲近',
    },
    {
        id: 'official-vintage',
        name: '黄金年代',
        englishName: 'Vintage',
        tagline: '轻度模拟饱和与胶片微暖染色，避免过度失真与底噪',
        accentHint: '模拟暖色 · 复古',
    },
];

export const OFFICIAL_PRO_SOUNDSCAPES: readonly SoundRecipe[] = [
    buildOfficialRecipe(
        'official-galaxy',
        '银河漫游 Galaxy',
        '空间舒展、清澈通透，适度增强立体声宽度与空气感，兼顾多曲风自然响度。',
        [-1, 0, 0, -0.5, -1, 0, 1.5, 2.5, 3, 2.5],
        withEffects({
            highpass: 35,
            lowpass: 19500,
            drive: 0.04,
            width: 1.32,
            space: 0.42,
            punch: 0.12,
        }),
        '立体声下呈现最佳声场宽度；单声道流自动安全中性化 width。',
    ),
    buildOfficialRecipe(
        'official-pulse',
        '深海律动 Pulse',
        '突出超低频与节奏瞬态冲击，适度收束 250–500Hz 浑浊频段，保留余量防削波。',
        [4.5, 4, 2, -1.5, -1.5, 0, 1.5, 2.5, 1.5, 0.5],
        withEffects({
            highpass: 28,
            lowpass: 18500,
            drive: 0.08,
            width: 1.12,
            space: 0.1,
            punch: 0.42,
        }),
        '已自动配置前置余量与软限幅保护，避免大动态低频削波。',
    ),
    buildOfficialRecipe(
        'official-whisper',
        '耳畔温柔 Whisper',
        '温和提升 1–4kHz 人声存在感并柔化极高频锋芒，适合抒情、民谣与人声曲目。',
        [-2, -1, 0, 1, 2, 3, 2.5, 1, -0.5, -1.5],
        withEffects({
            highpass: 85,
            lowpass: 16500,
            drive: 0.06,
            width: 0.94,
            space: 0.12,
            punch: 0.22,
        }),
        '微收窄声场聚焦人声结像，适合近场聆听。',
    ),
    buildOfficialRecipe(
        'official-vintage',
        '黄金年代 Vintage',
        '轻度模拟饱和、微弱磁带抖晃与柔和滚降，保留温暖复古染色而无明显底噪。',
        [-1.5, 0.5, 2, 2, 1.5, 1, 0, -1.5, -3.5, -5.5],
        withEffects({
            highpass: 75,
            lowpass: 9500,
            drive: 0.22,
            crush: 0,
            wow: 0.14,
            noise: 0.06,
            width: 0.85,
            space: 0.18,
            punch: 0.28,
        }),
        '有意保留极低底噪（6%）与零 BitCrush，避免引入粗糙数码失真。',
    ),
];

export const isOfficialSoundscapeId = (id: string): id is OfficialSoundscapeId => (
    OFFICIAL_PRO_SOUNDSCAPES.some(r => r.id === id)
);
