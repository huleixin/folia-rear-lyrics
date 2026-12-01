import { AUDIO_EFFECT_CONTROLS, createNeutralAudioEffects, type AudioEffectSettings } from '../utils/audioEffects';
import { AUDIO_EQUALIZER_BANDS } from '../utils/audioEqualizer';
import { calculateSuggestedHeadroomDb, createRecipeId, SOUND_RECIPE_SCHEMA_VERSION, type SoundPlaybackChannel, type SoundRecipe } from './soundRecipe';
import { validateAndSanitizeSoundRecipe } from './safeTuningEngine';

// src/audio/aiTunerEngine.ts
// 听屿音效 Pro 第三阶段：AI 智能调音师核心引擎。
// 核心原则：AI/规则只输出受约束的 SoundRecipe 参数，现有 Media3 / Web Audio DSP 负责真正处理声音；
// 所有输出必须经过 SafeTuningEngine `untrusted` 校验，不靠提高总音量模拟好声音。

export type AiTunerMode = 'simple' | 'free';

export type AiTunerSimplePresetId =
    | 'more_impact'
    | 'live_concert'
    | 'vocal_front'
    | 'warm_gentle'
    | 'crisp_clear'
    | 'surprise_me';

export type AiTunerFeedbackId =
    | 'sounds_good'
    | 'need_more_punch'
    | 'too_harsh'
    | 'too_muddy'
    | 'more_vocal'
    | 'try_another';

export type AiTunerFeedbackOption = {
    id: AiTunerFeedbackId;
    label: string;
};

export type AiTunerSimplePresetMeta = {
    id: AiTunerSimplePresetId;
    title: string;
    subtitle: string;
    plainSummary: string;
};

export const AI_TUNER_SIMPLE_PRESETS: readonly AiTunerSimplePresetMeta[] = [
    {
        id: 'more_impact',
        title: '更震撼一点',
        subtitle: '鼓点与低音更有力量',
        plainSummary: '增强了低频下潜与节奏冲击力，同时留出防破音余量。',
    },
    {
        id: 'live_concert',
        title: '像在演唱会',
        subtitle: '空间开阔，更有现场氛围',
        plainSummary: '适度拓宽了声场与空间感，让声音更有现场包围感。',
    },
    {
        id: 'vocal_front',
        title: '人声就在面前',
        subtitle: '人声更贴近、咬字更清晰',
        plainSummary: '突出人声所在的中高频段，并收紧了容易遮挡人声的低频。',
    },
    {
        id: 'warm_gentle',
        title: '温柔舒服一点',
        subtitle: '久听不累，减少刺耳感',
        plainSummary: '柔化了容易刺耳的高频毛刺，整体听感更温润耐听。',
    },
    {
        id: 'crisp_clear',
        title: '声音更清楚一点',
        subtitle: '细节更通透，层次更分明',
        plainSummary: '清理了闷糊频段并微提清晰度，乐器和人声都更透亮。',
    },
    {
        id: 'surprise_me',
        title: '帮我找找感觉',
        subtitle: '智能探索适合当前的听感氛围',
        plainSummary: '已为你挑选了一款听感给你试听，不满意可随时换一个。',
    },
];

type PresetTemplate = {
    name: string;
    gains: number[];
    effects: Partial<AudioEffectSettings>;
    summary: string;
};

const SIMPLE_PRESET_TEMPLATES: Record<Exclude<AiTunerSimplePresetId, 'surprise_me'>, PresetTemplate> = {
    more_impact: {
        name: 'AI 调音 · 震撼律动',
        gains: [5.0, 4.2, 2.0, -1.5, -1.2, 0.2, 1.5, 2.2, 1.4, 0.5],
        effects: { highpass: 28, lowpass: 18800, drive: 0.08, width: 1.14, space: 0.14, punch: 0.45 },
        summary: '鼓点与低音更有力量，同时收住中低频避免闷糊。',
    },
    live_concert: {
        name: 'AI 调音 · 现场空间',
        gains: [1.5, 1.0, 0, -1.0, -0.5, 0.5, 1.5, 2.5, 2.8, 2.0],
        effects: { highpass: 35, lowpass: 19200, drive: 0.05, width: 1.42, space: 0.48, punch: 0.2 },
        summary: '拉开了左右声场和现场混响感，听起来更有置身演出现场的氛围。',
    },
    vocal_front: {
        name: 'AI 调音 · 人声贴面',
        gains: [-2.2, -1.2, 0, 1.2, 2.4, 3.2, 2.4, 0.8, -0.6, -1.4],
        effects: { highpass: 85, lowpass: 16800, drive: 0.06, width: 0.9, space: 0.1, punch: 0.22 },
        summary: '让主唱声音更靠前、咬字更清晰，减少伴奏低频遮挡。',
    },
    warm_gentle: {
        name: 'AI 调音 · 温柔耐听',
        gains: [-1.0, 0.8, 1.6, 1.4, 1.0, 0.6, -0.4, -1.8, -3.2, -4.2],
        effects: { highpass: 55, lowpass: 12800, drive: 0.12, width: 0.96, space: 0.16, punch: 0.14 },
        summary: '柔化了高音刺耳感，整体更暖润柔和，适合长时间放松听歌。',
    },
    crisp_clear: {
        name: 'AI 调音 · 清澈通透',
        gains: [-1.5, -0.8, -0.5, -0.5, 0.8, 1.8, 2.6, 3.0, 2.8, 2.2],
        effects: { highpass: 45, lowpass: 19800, drive: 0.03, width: 1.18, space: 0.18, punch: 0.18 },
        summary: '扫除了低频沉闷感并提亮细节，人声与乐器分离得更清楚。',
    },
};

const SURPRISE_ROTATION_ORDER: Exclude<AiTunerSimplePresetId, 'surprise_me'>[] = [
    'vocal_front',
    'live_concert',
    'more_impact',
    'warm_gentle',
    'crisp_clear',
];

const buildSanitizedRecipe = (
    raw: {
        id?: string;
        name: string;
        description: string;
        gains: number[];
        effects: Partial<AudioEffectSettings>;
    },
    options: { allowNoise?: boolean } = {},
): SoundRecipe | null => {
    const effects: AudioEffectSettings = {
        ...createNeutralAudioEffects(),
        ...raw.effects,
        noise: options.allowNoise ? (raw.effects.noise ?? 0) : 0,
    };
    const gains = AUDIO_EQUALIZER_BANDS.map((_, i) => {
        const val = Number(raw.gains[i] ?? 0);
        return Number.isFinite(val) ? Number(val.toFixed(2)) : 0;
    });
    const candidate: SoundRecipe = {
        schemaVersion: SOUND_RECIPE_SCHEMA_VERSION,
        id: raw.id ?? createRecipeId('ai'),
        name: raw.name.slice(0, 48),
        description: raw.description.slice(0, 180),
        version: 1,
        source: 'ai',
        tier: 'user_custom',
        compatibility: {
            minEngineVersion: 1,
            supportedChannels: ['media3', 'web_audio'],
            requiresStereoForWidth: true,
        },
        params: {
            gains,
            effects,
            headroomDb: calculateSuggestedHeadroomDb(gains, effects),
        },
        createdAt: Date.now(),
        updatedAt: Date.now(),
    };
    const checked = validateAndSanitizeSoundRecipe(candidate, { trust: 'untrusted' });
    return checked.ok ? checked.recipe : null;
};

export const generateSimplePresetRecipe = (
    presetId: AiTunerSimplePresetId,
    surpriseStep = 0,
): {
    recipe: SoundRecipe;
    resolvedPresetId: Exclude<AiTunerSimplePresetId, 'surprise_me'>;
    explanation: string;
    nextSurpriseStep: number;
} => {
    const resolvedPresetId = presetId === 'surprise_me'
        ? SURPRISE_ROTATION_ORDER[Math.abs(surpriseStep) % SURPRISE_ROTATION_ORDER.length]
        : presetId;
    const tpl = SIMPLE_PRESET_TEMPLATES[resolvedPresetId];
    const recipe = buildSanitizedRecipe({
        name: tpl.name,
        description: tpl.summary,
        gains: tpl.gains,
        effects: tpl.effects,
    })!;
    const explanation = presetId === 'surprise_me'
        ? `先给你试听「${tpl.name.replace('AI 调音 · ', '')}」：${tpl.summary}`
        : tpl.summary;
    return {
        recipe,
        resolvedPresetId,
        explanation,
        nextSurpriseStep: presetId === 'surprise_me' ? surpriseStep + 1 : surpriseStep,
    };
};

/**
 * 根据当前所选感受或配方特征动态生成反馈按钮文案，避免所有场景千篇一律。
 */
export const getDynamicFeedbackOptions = (
    presetId: AiTunerSimplePresetId | null,
    recipe: SoundRecipe | null,
): AiTunerFeedbackOption[] => {
    const bassAvg = recipe ? (recipe.params.gains[0] + recipe.params.gains[1]) / 2 : 0;
    const highAvg = recipe ? (recipe.params.gains[7] + recipe.params.gains[8]) / 2 : 0;

    const second: AiTunerFeedbackOption = bassAvg >= 3.2
        ? { id: 'more_vocal', label: '人声再靠前一点' }
        : { id: 'need_more_punch', label: '还不够带劲' };

    const third: AiTunerFeedbackOption = (presetId === 'warm_gentle' || highAvg <= -1.5)
        ? { id: 'too_muddy', label: '有点太闷了' }
        : { id: 'too_harsh', label: '有点太吵了' };

    return [
        { id: 'sounds_good', label: '挺好听的' },
        second,
        third,
        { id: 'try_another', label: '换一种感觉' },
    ];
};

/**
 * 为连续调音「还想怎么调整？」提供 5~6 个纯本地匹配的快捷微调建议（不调用豆包）。
 */
export const getFollowUpTweakSuggestions = (recipe: SoundRecipe | null): string[] => {
    const bassAvg = recipe ? (recipe.params.gains[0] + recipe.params.gains[1]) / 2 : 0;
    const highAvg = recipe ? (recipe.params.gains[7] + recipe.params.gains[8]) / 2 : 0;
    const width = recipe?.params.effects.width ?? 1;
    const vocalMid = recipe ? (recipe.params.gains[4] + recipe.params.gains[5]) / 2 : 0;

    const suggestions: string[] = [];
    if (highAvg > 0.6 || bassAvg > 2.5) suggestions.push('再温柔一点');
    if (width < 1.25) suggestions.push('更有现场感');
    if (vocalMid < 1.8) suggestions.push('声音再近一点');
    if (highAvg > 1.2) suggestions.push('不要那么吵');
    else suggestions.push('声音更通透');
    if (bassAvg < 2.2) suggestions.push('再带劲一点');
    else suggestions.push('低频收紧一点');

    for (const fallback of ['再温柔一点', '更有现场感', '声音再近一点', '不要那么吵', '再带劲一点', '换一种感觉']) {
        if (!suggestions.includes(fallback)) suggestions.push(fallback);
    }
    return suggestions.slice(0, 6);
};

export const applyLocalFeedbackRefinement = (
    currentRecipe: SoundRecipe,
    feedbackId: AiTunerFeedbackId,
    options: { currentPresetId?: AiTunerSimplePresetId | null; surpriseStep?: number } = {},
): {
    recipe: SoundRecipe;
    explanation: string;
    satisfied?: boolean;
    nextPresetId?: Exclude<AiTunerSimplePresetId, 'surprise_me'>;
    nextSurpriseStep?: number;
} => {
    if (feedbackId === 'sounds_good') {
        return {
            recipe: currentRecipe,
            explanation: '太好了！这套听感已保留，你可以直接点「保存配方」留作常用音效。',
            satisfied: true,
        };
    }
    if (feedbackId === 'try_another') {
        const step = (options.surpriseStep ?? 0) + 1;
        const next = generateSimplePresetRecipe('surprise_me', step);
        return {
            recipe: next.recipe,
            explanation: `已为你切换另一款风格：${next.explanation}`,
            nextPresetId: next.resolvedPresetId,
            nextSurpriseStep: next.nextSurpriseStep,
        };
    }

    const gains = [...currentRecipe.params.gains];
    const effects = { ...currentRecipe.params.effects };
    let explanation = '';

    switch (feedbackId) {
        case 'need_more_punch': {
            gains[0] = gains[0] + 1.8;
            gains[1] = gains[1] + 1.4;
            gains[2] = gains[2] + 0.6;
            gains[7] = gains[7] + 0.6;
            effects.punch = Math.min(0.65, effects.punch + 0.14);
            effects.drive = Math.min(0.28, effects.drive + 0.03);
            explanation = '已加强低频力度与鼓点弹性，同时重算防削波余量保证不破音。';
            break;
        }
        case 'too_harsh': {
            gains[6] = gains[6] - 1.4;
            gains[7] = gains[7] - 1.8;
            gains[8] = gains[8] - 2.0;
            gains[9] = gains[9] - 2.2;
            effects.lowpass = Math.max(9000, effects.lowpass - 2400);
            effects.drive = Math.max(0, effects.drive - 0.06);
            effects.punch = Math.max(0, effects.punch - 0.1);
            explanation = '已降低高音尖锐感与失真刺激度，听起来会更柔和耐听。';
            break;
        }
        case 'too_muddy': {
            gains[1] = gains[1] - 1.2;
            gains[2] = gains[2] - 1.4;
            gains[6] = gains[6] + 1.2;
            gains[7] = gains[7] + 1.6;
            gains[8] = gains[8] + 1.4;
            effects.highpass = Math.min(120, Math.max(effects.highpass, 55));
            effects.lowpass = Math.min(20000, Math.max(effects.lowpass, 17500));
            explanation = '已清理沉闷的中低频，并提亮高频细节让声音更通透。';
            break;
        }
        case 'more_vocal': {
            gains[0] = gains[0] - 1.2;
            gains[1] = gains[1] - 0.8;
            gains[4] = gains[4] + 1.2;
            gains[5] = gains[5] + 1.6;
            gains[6] = gains[6] + 1.0;
            effects.width = Math.max(0.82, effects.width - 0.08);
            explanation = '已把伴奏低频略微退后，让人声更贴近、歌词更清晰。';
            break;
        }
    }

    const sanitized = buildSanitizedRecipe({
        name: currentRecipe.name,
        description: explanation,
        gains,
        effects,
    }) ?? currentRecipe;

    return { recipe: sanitized, explanation };
};

/**
 * 为同一需求生成 A/B 两套安全且具有实际听感差异的本地盲听方案（零 Token 消耗，且通过 headroomDb 平衡响度）。
 */
export const generateAbBlindPair = (
    baseRecipe: SoundRecipe,
    _targetChannel: SoundPlaybackChannel = 'media3',
): {
    variantA: SoundRecipe;
    variantB: SoundRecipe;
    summaryA: string;
    summaryB: string;
} => {
    // 方案 A：偏向凝聚贴耳、人声与中低频控制
    const gainsA = baseRecipe.params.gains.map((g, idx) => {
        if (idx <= 1) return g - 0.8;
        if (idx >= 4 && idx <= 6) return g + 1.1;
        if (idx >= 8) return g - 0.5;
        return g;
    });
    const effectsA: Partial<AudioEffectSettings> = {
        ...baseRecipe.params.effects,
        width: Math.max(0.8, Number((baseRecipe.params.effects.width - 0.14).toFixed(2))),
        space: Math.max(0.06, Number((baseRecipe.params.effects.space - 0.08).toFixed(2))),
        punch: Math.min(0.65, Number((baseRecipe.params.effects.punch + 0.06).toFixed(2))),
    };

    // 方案 B：偏向开阔声场、空气感与空间包围
    const gainsB = baseRecipe.params.gains.map((g, idx) => {
        if (idx <= 1) return g + 0.8;
        if (idx === 4 || idx === 5) return g - 0.6;
        if (idx >= 7) return g + 1.1;
        return g;
    });
    const effectsB: Partial<AudioEffectSettings> = {
        ...baseRecipe.params.effects,
        width: Math.min(1.5, Number((baseRecipe.params.effects.width + 0.18).toFixed(2))),
        space: Math.min(0.62, Number((baseRecipe.params.effects.space + 0.12).toFixed(2))),
        punch: Math.max(0.05, Number((baseRecipe.params.effects.punch - 0.05).toFixed(2))),
    };

    const variantA = buildSanitizedRecipe({
        id: createRecipeId('ab-a'),
        name: `${baseRecipe.name} · 方案 A`,
        description: '盲听方案 A：声音更凝聚靠前，细节聚焦。',
        gains: gainsA,
        effects: effectsA,
    }) ?? baseRecipe;

    const variantB = buildSanitizedRecipe({
        id: createRecipeId('ab-b'),
        name: `${baseRecipe.name} · 方案 B`,
        description: '盲听方案 B：声场更开阔舒展，氛围感更强。',
        gains: gainsB,
        effects: effectsB,
    }) ?? baseRecipe;

    return {
        variantA,
        variantB,
        summaryA: '方案 A：声音更凝聚贴耳，主唱和节奏更集中。',
        summaryB: '方案 B：声场更开阔舒展，空间包围感更明显。',
    };
};

export type FreePromptLocalEvaluation =
    | {
        kind: 'recipe';
        recipe: SoundRecipe;
        explanation: string;
        requiresRemoteAi: false;
    }
    | {
        kind: 'unsupported';
        message: string;
        requiresRemoteAi: false;
    }
    | {
        kind: 'clarify';
        message: string;
        requiresRemoteAi: false;
    }
    | {
        kind: 'needs_remote_or_fallback';
        fallbackRecipe: SoundRecipe;
        fallbackExplanation: string;
        requiresRemoteAi: true;
    };

const IMPOSSIBLE_DSP_PATTERNS: Array<{ pattern: RegExp; message: string }> = [
    {
        pattern: /(消掉|去除|去掉|消除|分离).{0,8}(人声|原唱|伴奏|鼓声)|(人声|原唱|伴奏|鼓声).{0,8}(消掉|去除|去掉|消除|分离)/i,
        message: '当前播放器音效链支持均衡、声场宽度、空间感与动态塑形，无法直接拆分或消除原唱/伴奏音轨。',
    },
    {
        pattern: /(杜比|全景声|5\.1|7\.1|空间音频头部追踪|变声|升调|降调|变速)/i,
        message: '当前通道暂不支持多声道重编码或变调变速，我可以帮你通过声场宽度和空间感模拟更开阔的听感。',
    },
];

/**
 * 自由调音本地规则评估器：
 * 1. 先拦截无法实现的 DSP 能力（不捏造能力）。
 * 2. 对常见明确意图和连续微调直接本地安全生成（零 Token）。
 * 3. 对复杂自由描述给出本地安全预览或交由服务端 AI（若已授权开启）。
 */
export const evaluateFreePromptLocally = (
    rawPrompt: string,
    baseRecipe: SoundRecipe | null,
    options: { forceFollowUp?: boolean } = {},
): FreePromptLocalEvaluation => {
    const prompt = rawPrompt.replace(/\s+/g, ' ').trim();
    if (prompt.length < 2) {
        return {
            kind: 'clarify',
            message: '请简单描述你想要的听感，例如「像在小型 Livehouse 听歌」或「温柔一点，但不要太闷」。',
            requiresRemoteAi: false,
        };
    }

    for (const rule of IMPOSSIBLE_DSP_PATTERNS) {
        if (rule.pattern.test(prompt)) {
            return { kind: 'unsupported', message: rule.message, requiresRemoteAi: false };
        }
    }

    const baseGains = baseRecipe ? [...baseRecipe.params.gains] : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const baseEffects = baseRecipe ? { ...baseRecipe.params.effects } : createNeutralAudioEffects();
    const isFollowUp = Boolean(baseRecipe) && (
        options.forceFollowUp === true
        || /(不要太|再|少一点|多一点|加一点|减一点|太闷|太吵|太刺|别那么|更)/i.test(prompt)
    );

    const gains = isFollowUp ? [...baseGains] : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const effects: AudioEffectSettings = isFollowUp ? { ...baseEffects } : createNeutralAudioEffects();
    const notes: string[] = [];
    let matched = false;

    if (/(livehouse|现场|演唱会|厅堂|氛围感|空间)/i.test(prompt)) {
        matched = true;
        effects.width = Math.min(1.48, (isFollowUp ? effects.width : 1.0) + 0.34);
        effects.space = Math.min(0.55, (isFollowUp ? effects.space : 0) + 0.38);
        gains[0] += 1.2;
        gains[7] += 1.8;
        gains[8] += 2.0;
        notes.push('拓宽声场并加入适度空间感，营造现场氛围');
    }
    if (/(温柔|舒服|暖|柔和|不累|耐听)/i.test(prompt)) {
        matched = true;
        gains[2] += 1.2;
        gains[3] += 1.0;
        gains[8] -= 2.2;
        gains[9] -= 3.0;
        effects.lowpass = Math.min(effects.lowpass, 13800);
        effects.drive = Math.max(effects.drive, 0.08);
        notes.push('收敛高音毛刺并增添温润厚度');
    }
    if (/(不要太闷|不闷|通透|清楚|清晰|明亮|空气感)/i.test(prompt)) {
        matched = true;
        gains[1] -= 1.0;
        gains[2] -= 1.2;
        gains[6] += 1.8;
        gains[7] += 2.4;
        gains[8] += 2.0;
        effects.highpass = Math.max(effects.highpass, 55);
        effects.lowpass = Math.max(effects.lowpass, 18200);
        notes.push('清理沉闷中低频并提升细节通透度');
    }
    if (/(震撼|低音|重低音|动感|炸|带劲|鼓点)/i.test(prompt) && !/(别那么猛|少点低音|低音太多|减一点低|低频别|别那么轰)/i.test(prompt)) {
        matched = true;
        gains[0] += 3.8;
        gains[1] += 3.0;
        gains[3] -= 1.2;
        effects.punch = Math.min(0.62, effects.punch + 0.34);
        notes.push('强化低频下潜与鼓点冲击力');
    }
    if (/(人声|贴耳|靠前|主唱|咬字|近一点)/i.test(prompt)) {
        matched = true;
        gains[0] -= 1.5;
        gains[4] += 1.8;
        gains[5] += 2.6;
        gains[6] += 1.6;
        effects.width = Math.min(effects.width, 0.96);
        notes.push('突出人声频段，让演唱更靠前清晰');
    }
    if (/(不要太吵|太吵|刺耳|少点低音|低音太多|低频别|别那么猛|别那么轰)/i.test(prompt)) {
        matched = true;
        if (/(低音|低频)/i.test(prompt)) {
            gains[0] -= 2.4;
            gains[1] -= 1.8;
            effects.punch = Math.max(0, effects.punch - 0.15);
            notes.push('减弱过重的低频量感');
        } else {
            gains[7] -= 1.8;
            gains[8] -= 2.0;
            effects.drive = Math.max(0, effects.drive - 0.06);
            notes.push('降低尖锐刺激感，让声音更稳重');
        }
    }

    const explanation = notes.length > 0
        ? `已根据你的描述调整：${notes.join('，')}。`
        : '已为你生成一套均衡自然、细节略微增强的安全听感，你可以继续用自然语言微调。';

    const recipe = buildSanitizedRecipe({
        name: `AI 调音 · ${prompt.slice(0, 12)}`,
        description: explanation,
        gains,
        effects,
    })!;

    if (matched) {
        return {
            kind: 'recipe',
            recipe,
            explanation,
            requiresRemoteAi: false,
        };
    }

    return {
        kind: 'needs_remote_or_fallback',
        fallbackRecipe: recipe,
        fallbackExplanation: explanation,
        requiresRemoteAi: true,
    };
};

const ALLOWED_EFFECT_KEYS = new Set<string>(AUDIO_EFFECT_CONTROLS.map(c => c.id));

/**
 * 严格校验外部 AI（如豆包）返回的 JSON 结构，拒绝未知 DSP 字段，并通过 SafeTuningEngine 执行参数钳位。
 */
export const parseAndValidateStructuredAiPayload = (
    rawPayload: unknown,
    fallbackName = 'AI 智能调音',
): { ok: true; recipe: SoundRecipe; explanation: string } | { ok: false; error: string } => {
    if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
        return { ok: false, error: 'ai_payload_not_object' };
    }
    const obj = rawPayload as Record<string, unknown>;
    const rawParams = (obj.params && typeof obj.params === 'object' && !Array.isArray(obj.params)
        ? obj.params
        : obj) as Record<string, unknown>;

    if (!Array.isArray(rawParams.gains) || rawParams.gains.length !== AUDIO_EQUALIZER_BANDS.length) {
        return { ok: false, error: 'ai_invalid_eq_gains' };
    }
    const rawEffects = rawParams.effects;
    if (!rawEffects || typeof rawEffects !== 'object' || Array.isArray(rawEffects)) {
        return { ok: false, error: 'ai_invalid_effects' };
    }
    for (const key of Object.keys(rawEffects as Record<string, unknown>)) {
        if (!ALLOWED_EFFECT_KEYS.has(key)) {
            return { ok: false, error: `ai_unknown_dsp_param:${key}` };
        }
    }

    const explanation = typeof obj.explanation === 'string' && obj.explanation.trim()
        ? obj.explanation.trim().slice(0, 180)
        : '已根据你的听感描述生成安全音效配方。';
    const name = typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim().slice(0, 48)
        : fallbackName;

    const gains = (rawParams.gains as unknown[]).map(v => Number(v));
    if (gains.some(v => !Number.isFinite(v))) {
        return { ok: false, error: 'ai_non_finite_gain' };
    }

    const mergedEffects: AudioEffectSettings = {
        ...createNeutralAudioEffects(),
        ...(rawEffects as Partial<AudioEffectSettings>),
        // 默认不启用底噪，除非明确要求且在安全范围内
        noise: Number((rawEffects as Partial<AudioEffectSettings>).noise ?? 0) === 0
            ? 0
            : Math.min(0.12, Math.max(0, Number((rawEffects as Partial<AudioEffectSettings>).noise))),
    };

    const candidate: SoundRecipe = {
        schemaVersion: SOUND_RECIPE_SCHEMA_VERSION,
        id: createRecipeId('ai'),
        name,
        description: explanation,
        version: 1,
        source: 'ai',
        tier: 'user_custom',
        compatibility: {
            minEngineVersion: 1,
            supportedChannels: ['media3', 'web_audio'],
            requiresStereoForWidth: true,
        },
        params: {
            gains,
            effects: mergedEffects,
            headroomDb: calculateSuggestedHeadroomDb(gains, mergedEffects),
        },
        createdAt: Date.now(),
        updatedAt: Date.now(),
    };

    const checked = validateAndSanitizeSoundRecipe(candidate, { trust: 'untrusted' });
    if (!checked.ok) {
        return { ok: false, error: checked.error };
    }
    return {
        ok: true,
        recipe: checked.recipe,
        explanation,
    };
};
