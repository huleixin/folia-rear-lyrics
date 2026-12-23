export const pixelKey = 'zilux2.pixel';
export const journeys = ['落日海港', '萤火森林', '云上风车', '霓虹雨巷', '深海遗迹', '星河彼岸'];
export const acts = ['踩字冒险', '像素爆破', '世界漫游'];
export const pixelDefaults = {
  scenes: 0,
  acts: 0,
  speed: 100,
  motion: 100,
  fox: 1,
  size: 100,
  translation: 1,
  sparks: 100,
  scan: 0,
  contrast: 15,
  interval: 24,
  magic: 1,
  detail: 1,
  camera: 0,
  depth: 100,
};
export type PixelOptions = typeof pixelDefaults;
export function pixelOptions(): PixelOptions {
  const out = { ...pixelDefaults };
  try {
    const saved = JSON.parse(localStorage.getItem(pixelKey) || '{}');
    const limits: Record<keyof PixelOptions, number[]> = {
      scenes: [0, 63],
      acts: [0, 7],
      speed: [0, 200],
      motion: [0, 150],
      fox: [0, 1],
      size: [65, 140],
      translation: [0, 1],
      sparks: [0, 180],
      scan: [0, 60],
      contrast: [0, 75],
      interval: [10, 60],
      magic: [0, 1],
      detail: [0, 2],
      camera: [0, 3],
      depth: [0, 150],
    };
    for (const k of Object.keys(out) as (keyof PixelOptions)[]) {
      const v = saved[k],
        [min, max] = limits[k];
      if (Number.isInteger(v) && v >= min && v <= max) out[k] = v;
    }
  } catch {
    /* Storage is optional. */
  }
  return out;
}
