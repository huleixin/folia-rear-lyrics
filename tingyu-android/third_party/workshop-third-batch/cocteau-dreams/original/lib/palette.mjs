// Colour source = the album cover. Pure functions: they take RGBA bytes, never a DOM object.
import { clamp } from './util.mjs';

/** Dreamy rose / violet / sky / peach / pearl, used when the cover is missing or unreadable. */
export const FALLBACK_COLORS = [
  [0.93, 0.62, 0.76],
  [0.60, 0.52, 0.86],
  [0.42, 0.64, 0.90],
  [0.98, 0.79, 0.60],
  [1.00, 0.94, 0.90],
];

const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export function fallbackPalette() {
  const colors = FALLBACK_COLORS.map((c) => c.slice()).sort((a, b) => lum(a) - lum(b));
  return { colors, isFallback: true, luma: 0.6 };
}

/**
 * Dominant colours of an image: 4-bit-per-channel histogram weighted towards saturated,
 * mid-tone pixels, then greedy picking with a minimum colour distance. Always returns 5
 * colours sorted dark -> light (index 4 is the "pearl" the lyric faces are tinted with).
 */
export function extractPalette(rgba, width, height, count = 5) {
  if (!rgba || !width || !height || rgba.length < 4) return fallbackPalette();
  const total = width * height;
  const stride = Math.max(1, Math.floor(total / 6000));
  const bins = new Map();
  let lumSum = 0;
  let n = 0;
  for (let p = 0; p < total; p += stride) {
    const o = p * 4;
    if (rgba[o + 3] < 128) continue;
    const r = rgba[o] / 255;
    const g = rgba[o + 1] / 255;
    const b = rgba[o + 2] / 255;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const sat = mx > 0 ? (mx - mn) / mx : 0;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    lumSum += l;
    n++;
    let w = 0.3 + 1.7 * sat;
    if (l < 0.08) w *= 0.2;
    if (l > 0.96) w *= 0.3;
    const key = ((rgba[o] >> 4) << 8) | ((rgba[o + 1] >> 4) << 4) | (rgba[o + 2] >> 4);
    let bin = bins.get(key);
    if (!bin) bins.set(key, (bin = { w: 0, r: 0, g: 0, b: 0 }));
    bin.w += w;
    bin.r += r * w;
    bin.g += g * w;
    bin.b += b * w;
  }
  if (!n) return fallbackPalette();
  const avgLuma = lumSum / n;
  const ranked = [...bins.values()].sort((a, b) => b.w - a.w);
  const chosen = [];
  for (const min of [0.22, 0.14, 0.08]) {
    for (const bin of ranked) {
      if (chosen.length >= count) break;
      const c = [bin.r / bin.w, bin.g / bin.w, bin.b / bin.w];
      if (chosen.every((o) => dist(o, c) > min)) chosen.push(c);
    }
    if (chosen.length >= count) break;
  }
  if (chosen.length === 0) return fallbackPalette();
  // Too few distinct colours (a nearly monochrome cover): borrow from the fallback.
  for (const f of FALLBACK_COLORS) {
    if (chosen.length >= count) break;
    if (chosen.every((o) => dist(o, f) > 0.12)) chosen.push(f.slice());
  }
  while (chosen.length < count) chosen.push(chosen[chosen.length - 1].slice());
  const colors = chosen.slice(0, count).map((c) => c.map((v) => clamp(v, 0, 1)));
  colors.sort((a, b) => lum(a) - lum(b));
  return { colors, isFallback: false, luma: avgLuma };
}

/** Flat Float32Array(15) for `uniform vec3 uPal[5]`, with the scene's palette rotation applied by the sim, not here. */
export function paletteToUniform(palette, out = new Float32Array(15)) {
  for (let i = 0; i < 5; i++) {
    const c = palette.colors[Math.min(i, palette.colors.length - 1)];
    out[i * 3] = c[0];
    out[i * 3 + 1] = c[1];
    out[i * 3 + 2] = c[2];
  }
  return out;
}
