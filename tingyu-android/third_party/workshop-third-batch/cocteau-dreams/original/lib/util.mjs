// Small pure helpers shared by every module (no DOM, no GL).
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / ((b - a) || 1e-9), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Frame-rate independent exponential approach of `cur` to `target` (rate in 1/s). */
export const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
export const finiteOr = (v, d) => (Number.isFinite(v) ? v : d);

export function hashString(s) {
  let h = 2166136261 >>> 0;
  for (const ch of String(s ?? '')) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Deterministic PRNG: the same seed (the song id) gives the same lights everywhere. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
