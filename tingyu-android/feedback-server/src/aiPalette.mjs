// feedback-server/src/aiPalette.mjs — bounded data only; Android derives the complete theme.
export const PALETTE_PROMPT = [
    '根据用户描述生成三套视觉上明显不同的音乐软件配色。仅返回 JSON，不得返回代码、布局、设置或其他字段。',
    '格式：{"palettes":[{"name":"中文名称","description":"中文风格描述","primary":"#RRGGBB","secondary":"#RRGGBB","accent":"#RRGGBB"}]}。',
    '必须恰好三套，名称不超过 18 字，描述不超过 52 字。改变三套的主色或整体配色关系，体现对同一灵感的不同解读。',
].join('\n');

const COLOR = /^#[0-9a-f]{6}$/i;
const colorKeys = ['primary', 'secondary', 'accent'];
const labels = value => typeof value === 'string' && !/[\u0000-\u001f\u007f<>]/u.test(value);
const channel = (hex, index) => Number.parseInt(hex.slice(index, index + 2), 16);
const difference = (first, second) => colorKeys.reduce((distance, key) =>
    distance + [1, 3, 5].reduce((sum, i) => sum + Math.abs(channel(first[key], i) - channel(second[key], i)), 0), 0);

export function validatePaletteOutput(raw) {
    try {
        if (typeof raw !== 'string' || raw.length > 5000) return { ok: false };
        const value = JSON.parse(raw);
        if (!Array.isArray(value?.palettes) || value.palettes.length !== 3) return { ok: false };
        const palettes = [];
        for (const p of value.palettes) {
            if (!labels(p?.name) || !labels(p?.description) || colorKeys.some(key => typeof p[key] !== 'string' || !COLOR.test(p[key]))) return { ok: false };
            const name = p.name.trim(), description = p.description.trim();
            if (!/\p{Script=Han}/u.test(name) || name.length > 18 || !description || description.length > 52) return { ok: false };
            const colors = Object.fromEntries(colorKeys.map(key => [key, p[key].toUpperCase()]));
            if (palettes.some(other => other.name === name || difference(other, colors) < 130)) return { ok: false };
            palettes.push({ name, description, ...colors });
        }
        return { ok: true, palettes };
    } catch {
        return { ok: false };
    }
}
