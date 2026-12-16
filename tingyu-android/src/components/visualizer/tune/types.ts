// A single choice owns both the actor and the scenery accents; the scene is picked by the song unless fixed.
export const characters = ['original', 'chatgpt', 'claude', 'deepseek', 'gemini', 'folia', 'kimi', 'glm'] as const;
export type Character = typeof characters[number];

/** In the order of the runtime's scene numbers: flight 0, hills 1, room 2, snow 3. */
export const scenes = ['flight', 'hills', 'room', 'snow'] as const;
export type SceneChoice = 'auto' | typeof scenes[number];
export const sceneChoices: readonly SceneChoice[] = ['auto', ...scenes];

/** `keywordColors`: the theme's keyword colours on the lyrics (wordColors), on unless turned off. */
export interface TuneTuning {
    character: Character;
    scene: SceneChoice;
    keywordColors: boolean;
}

export const DEFAULT_TUNE_TUNING: TuneTuning = {
    character: 'original',
    scene: 'auto',
    keywordColors: true,
};

export const defaults = DEFAULT_TUNE_TUNING;

export function normalizeCharacter(value: unknown): Character {
    return characters.find(id => id === value) ?? DEFAULT_TUNE_TUNING.character;
}

export function normalizeScene(value: unknown): SceneChoice {
    return sceneChoices.find(id => id === value) ?? DEFAULT_TUNE_TUNING.scene;
}

/**
 * The scene after the one on screen, for the quick control: from 自动 the one after the scene the song picked,
 * and after the last scene back to 自动.
 */
export function nextScene(current: SceneChoice, shown: number | null): SceneChoice {
    if (current === 'auto') return scenes[((shown ?? -1) + 1) % scenes.length];
    const at = scenes.indexOf(current);
    return at === scenes.length - 1 ? 'auto' : scenes[at + 1];
}

export const normalizeTuneTuning = (raw: unknown): TuneTuning => {
    const input = raw && typeof raw === 'object' ? raw as Partial<Record<keyof TuneTuning, unknown>> : {};
    return {
        character: normalizeCharacter(input.character),
        scene: normalizeScene(input.scene),
        keywordColors: typeof input.keywordColors === 'boolean' ? input.keywordColors : DEFAULT_TUNE_TUNING.keywordColors,
    };
};
