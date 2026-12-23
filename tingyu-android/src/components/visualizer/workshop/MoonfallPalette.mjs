/*! Moonfall / 月落星阶 © 2026 KaFuuChino2006 (Zilux2), Folium adapter furry-maimai-fork; TingYu host adaptation 2026-12-22. SPDX-License-Identifier: AGPL-3.0-only. Corresponding source and notices supplied with distribution. */
/**
 * 封面取色：从 Zilux2（KaFuuChino2006/Zilux2，AGPL-3.0）的 src/ui/coverColors.ts 移植的纯前端部分
 * （沿用本仓库 candy-flight / zhaixing 已在用的版本）。
 *
 * 月落星阶的「跟随封面」配色用封面主色/派生色；取不到时返回 null，由引擎按所选固定配色兜底。
 * 这里保留同样的取色算法，只去掉 Zilux2 自己的宿主代理（fetchCoverColors）：
 * Folia 的封面地址直接交给 <img crossOrigin>/fetch 采样，失败就返回 null。
 */


const hex = (r, g, b) => {
    const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));
    return `#${[r, g, b].map((value) => clamp(value).toString(16).padStart(2, '0')).join('')}`;
};

const buildPalette = (dominant) => [
    dominant,
    shiftHue(dominant, 26, 1.16) ?? dominant,
    shiftHue(dominant, -30, 0.78) ?? dominant,
];

const quantize = (data) => {
    const buckets = new Map();
    for (let index = 0; index < data.length; index += 4) {
        const alpha = data[index + 3];
        if (alpha < 128) continue;
        const r = data[index];
        const g = data[index + 1];
        const b = data[index + 2];
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        // 过暗/过亮/接近灰的颜色不参与主色统计，避免大面积黑边或白底。
        if (lum < 26 || lum > 232 || max - min < 10) continue;
        const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        const found = buckets.get(key);
        if (found) {
            found.count += 1;
            found.r += r;
            found.g += g;
            found.b += b;
        } else {
            buckets.set(key, { count: 1, r, g, b });
        }
    }
    if (buckets.size === 0) return null;
    const sorted = [...buckets.values()].sort((a, b) => b.count - a.count);
    const picked = [];
    const pickedHex = [];
    for (const bucket of sorted) {
        const r = bucket.r / bucket.count;
        const g = bucket.g / bucket.count;
        const b = bucket.b / bucket.count;
        const tooClose = picked.some(([pr, pg, pb]) => Math.abs(pr - r) + Math.abs(pg - g) + Math.abs(pb - b) < 72);
        if (tooClose) continue;
        picked.push([r, g, b]);
        pickedHex.push(hex(r, g, b));
        if (picked.length >= 3) break;
    }
    const dominant = pickedHex[0] ?? '#8a8f9c';
    const palette = pickedHex.slice();
    while (palette.length < 3) {
        palette.push(buildPalette(dominant)[palette.length] ?? dominant);
    }
    return { dominant, palette };
};

const hueOf = (r, g, b) => {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    if (delta === 0) return 0;
    let hue;
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    return (hue * 60 + 360) % 360;
};

const shiftHue = (color, degree, lightnessScale = 1) => {
    const value = String(color).replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(value)) return null;
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    const hue = (hueOf(r, g, b) + degree + 360) % 360;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = ((max + min) / 2 / 255) * lightnessScale;
    const delta = max - min;
    const s = delta === 0 ? 0 : delta / (255 - Math.abs(max + min - 255) || 1);
    const chroma = (1 - Math.abs(2 * l - 1)) * s;
    const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = l - chroma / 2;
    let rgb;
    if (hue < 60) rgb = [chroma, x, 0];
    else if (hue < 120) rgb = [x, chroma, 0];
    else if (hue < 180) rgb = [0, chroma, x];
    else if (hue < 240) rgb = [0, x, chroma];
    else if (hue < 300) rgb = [x, 0, chroma];
    else rgb = [chroma, 0, x];
    return hex((rgb[0] + m) * 255, (rgb[1] + m) * 255, (rgb[2] + m) * 255);
};

const hslToHex = (h, s, l) => {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const hp = (((h % 360) + 360) % 360) / 60;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    const m = l - c / 2;
    const rgb = hp < 1 ? [c, x, 0]
        : hp < 2 ? [x, c, 0]
            : hp < 3 ? [0, c, x]
                : hp < 4 ? [0, x, c]
                    : hp < 5 ? [x, 0, c]
                        : [c, 0, x];
    return hex((rgb[0] + m) * 255, (rgb[1] + m) * 255, (rgb[2] + m) * 255);
};

/** 取不到封面时的兜底色板：与 Zilux2 的 fallbackColors 同一份散列与色相。 */
export const fallbackColors = (seed) => {
    let hash = 2166136261;
    const text = String(seed ?? '');
    for (let index = 0; index < text.length; index += 1) {
        hash ^= text.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    const hue = Math.abs(hash) % 360;
    return {
        dominant: hslToHex(hue, 0.42, 0.62),
        palette: [
            hslToHex(hue, 0.42, 0.62),
            hslToHex((hue + 28) % 360, 0.46, 0.70),
            hslToHex((hue + 330) % 360, 0.38, 0.46),
        ],
    };
};


/** TingYu host adapter: exact upstream quantization on an already obtained bounded pixel buffer. */
export const coverColorsOfPixels = pixels => pixels instanceof Uint8ClampedArray && pixels.length <= 40000 ? quantize(pixels) : null;
