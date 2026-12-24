import { AUDIO_EFFECT_CONTROLS } from '../utils/audioEffects';
import { AUDIO_EQUALIZER_MIN_GAIN_DB, AUDIO_EQUALIZER_MAX_GAIN_DB, AUDIO_EQUALIZER_BANDS } from '../utils/audioEqualizer';
import { createRecipeId, type SoundRecipe, type SoundRecipeParams } from './soundRecipe';
import { validateAndSanitizeSoundRecipe } from './safeTuningEngine';

export const RECIPE_SHARE_FORMAT = 'tingyu.sound-recipe';
export const isPersonalSoundRecipe = (r: SoundRecipe) =>
    r.tier === 'user_custom' && ['user', 'ai', 'imported'].includes(r.source);

export function encodeSharedRecipe(r: SoundRecipe): string {
    if (!isPersonalSoundRecipe(r)) return '';
    // Never serialize account, original ID, provenance, entitlement, or AI prompt.
    return JSON.stringify({
        format: RECIPE_SHARE_FORMAT, version: 1, name: r.name,
        params: {
            gains: r.params.gains,
            effects: Object.fromEntries(AUDIO_EFFECT_CONTROLS.map(c => [c.id, r.params.effects[c.id]])),
            headroomDb: r.params.headroomDb,
        },
    });
}

function exactKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value)
        && Object.keys(value).length === keys.length
        && keys.every(k => Object.prototype.hasOwnProperty.call(value, k));
}
function num(value: unknown, min: number, max: number): value is number {
    return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

/** Imported data is always untrusted; still invoke the central DSP safety validator. */
export function decodeSharedRecipe(raw: string, recipes: readonly SoundRecipe[]): SoundRecipe | null {
    if (raw.length > 8192) return null;
    let v: unknown;
    try { v = JSON.parse(raw); } catch { return null; }
    if (!exactKeys(v, ['format', 'version', 'name', 'params']) ||
        v.format !== RECIPE_SHARE_FORMAT || v.version !== 1 ||
        typeof v.name !== 'string' || v.name.length > 64 ||
        !v.name.trim() || /[\u0000-\u001f\u007f]/.test(v.name) ||
        !exactKeys(v.params, ['gains', 'effects', 'headroomDb'])) return null;
    const p = v.params;
    if (!Array.isArray(p.gains) || p.gains.length !== AUDIO_EQUALIZER_BANDS.length ||
        !p.gains.every(g => num(g, AUDIO_EQUALIZER_MIN_GAIN_DB, AUDIO_EQUALIZER_MAX_GAIN_DB)) ||
        !exactKeys(p.effects, AUDIO_EFFECT_CONTROLS.map(c => c.id)) ||
        !num(p.headroomDb, -18, 0)) return null;
    const effects = p.effects;
    if (!AUDIO_EFFECT_CONTROLS.every(c => num(effects[c.id], c.min, c.max))) return null;
    const base = v.name.trim().slice(0, 48);
    let name = base;
    const known = new Set(recipes.map(r => r.name.normalize('NFC').toLowerCase()));
    for (let i = 2; known.has(name.normalize('NFC').toLowerCase()); i++) {
        const suffix = ' (' + i + ')';
        name = base.slice(0, 48 - suffix.length) + suffix;
    }
    let id = createRecipeId('imported');
    let n = 2;
    const ids = new Set(recipes.map(r => r.id));
    const baseId = id;
    while (ids.has(id)) id = baseId + '-' + n++;
    const now = Date.now();
    const checked = validateAndSanitizeSoundRecipe({
        schemaVersion: 1, id, name, description: '', version: 1, source: 'imported', tier: 'user_custom',
        compatibility: { minEngineVersion: 1, supportedChannels: ['media3', 'web_audio'], requiresStereoForWidth: true },
        params: p as unknown as SoundRecipeParams, createdAt: now, updatedAt: now,
    }, { trust: 'untrusted', allowLegacyMigration: false });
    return checked.ok ? checked.recipe : null;
}
