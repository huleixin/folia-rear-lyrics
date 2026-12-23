import { clamp, ease, mix } from './candyScore';
import type { Verse } from './pixelScore';
import type { PixelOptions } from './pixelSettings';
import { sheet } from './pixelArt';
import { measureNote } from './pixelPrint';

export type Step = {
  row: Verse;
  time: number;
  end: number;
  text: string;
  width: number;
  size: number;
  x: number;
  y: number;
  z: number;
  index: number;
  chapter: number;
  start: boolean;
  breakBefore: boolean;
  repeat: boolean;
  act: number;
  /** Folia keyword colour of this step's syllable(s), if any. */
  keywordColor?: string;
  pace: number;
  takeoff: number;
  landing: number;
};

function slope(a: Step, b: Step) {
  return (b.x - a.x) / Math.max(1, b.time - a.time);
}

// World X always increases. Line breaks and automatic splits only change
// scenery and camera cues, never the coordinate system.
export function route(rows: Verse[], mask: number) {
  const steps: Step[] = [];
  const modes = [0, 1, 2].filter((i) => !mask || mask & (1 << i));
  let chapter = 0;
  const meter = new Map<string, number>();
  const context = sheet(1, 1);
  for (const row of rows) {
    if (row.title) continue;
    const act = modes.includes(row.act) ? row.act : modes[row.index % modes.length];
    let chapterTime = row.start,
      units = 0;
    for (const [j, n] of row.notes.entries()) {
      const prev = steps.at(-1);
      const broken = !prev || (prev.row !== row && !!rows[row.index - 1]?.title);
      const boundary =
        j === 0 ||
        ((units >= 5.4 || n.time - chapterTime >= 2350) && n.time - chapterTime > 920 && row.notes.length - j >= 2);
      if (boundary) {
        chapter++;
        chapterTime = n.time;
        units = 0;
      }
      const same = prev && prev.row === row && (n.time - prev.time < 42 || /^[\p{P}]+$/u.test(n.text));
      const text = (same ? prev.text : '') + n.text;
      const ratio = meter.get(text) ?? measureNote(text, context);
      meter.set(text, ratio);
      const size = Math.min(1, 3.35 / Math.max(1, ratio));
      const width = Math.max(0.84, ratio * size);
      if (same) {
        prev.text = text;
        prev.width = width;
        prev.size = size;
        prev.end = Math.max(n.end, prev.end);
        if (n.keywordColor) prev.keywordColor = n.keywordColor;
        continue;
      }
      const x = prev
        ? prev.x + (prev.width + width) * 0.5 + (j === 0 ? 1.29 : boundary ? 0.74 : n.gap ? 0.62 : 0.48)
        : 0;
      const index = steps.length;
      const y = 0.48 * Math.sin(x * 0.31) + 0.22 * Math.sin(x * 0.72) + 0.07 * Math.sin(x * 1.6);
      const z = 0.31 * Math.sin(x * 0.29) + 0.105 * Math.sin(x * 0.62);
      steps.push({
        row,
        index,
        time: n.time,
        end: n.end,
        text,
        width,
        size,
        x,
        y,
        z,
        chapter,
        start: boundary,
        breakBefore: broken,
        repeat: !!n.repeat,
        act,
        keywordColor: n.keywordColor,
        pace: 0,
        takeoff: index,
        landing: index,
      });
      units += width;
    }
  }
  // Harmonic mean tangents give a monotone cubic through every real onset.
  for (let i = 1; i + 1 < steps.length; i++) {
    const p = steps[i],
      a = steps[i - 1],
      b = steps[i + 1];
    if (p.breakBefore || b.breakBefore) continue;
    const left = slope(a, p),
      right = slope(p, b);
    p.pace = (2 * left * right) / (left + right);
  }
  // A rapid run shares a single arc. Every intermediate letter is still
  // lit by its own original time, including repeated syllables.
  for (let i = 0; i < steps.length; ) {
    let j = i;
    while (j + 1 < steps.length && !steps[j + 1].breakBefore && j - i < 3) {
      const next = steps[j + 1];
      if (j > i && (next.time - steps[j].time >= 230 || next.start)) break;
      j++;
      if (next.start || next.time - steps[i].time >= 230) break;
    }
    for (let n = i; n < j; n++) {
      steps[n].takeoff = i;
      steps[n].landing = j;
    }
    i = Math.max(i + 1, j);
  }
  return steps;
}
function at(steps: Step[], ms: number) {
  let lo = 0,
    hi = steps.length;
  while (lo < hi) {
    const j = (lo + hi) >>> 1;
    if (steps[j].time <= ms) lo = j + 1;
    else hi = j;
  }
  return Math.max(0, lo - 1);
}
function shot(s: Step, choice: number) {
  if (choice) return choice - 1;
  return [0, 1, 2, 0, 2, 1][(s.chapter - 1) % 6];
}
const angles = [
  // yaw, downward pitch, scale, focus distance
  [0.29, 0.18, 1, 7.9],
  [0.61, 0.29, 1.075, 8.3],
  [0.39, 0.54, 0.95, 9.3],
];
export function follow(steps: Step[], row: Verse, ms: number, o: PixelOptions) {
  let i = at(steps, ms);
  if (steps[i].row.index < row.index && steps[i + 1]?.breakBefore) i++;
  const a = steps[i],
    b = steps[i + 1]?.breakBefore ? undefined : steps[i + 1];
  const duration = Math.max(1, (b?.time ?? a.row.end) - a.time);
  const age = ms - a.time;
  const u = clamp(age / duration),
    v = 1 - u;
  const delta = b ? b.x - a.x : 1;
  const f = b ? clamp(u * u * (3 - 2 * u) + (u * v * duration * (v * a.pace - u * b.pace)) / delta) : 0;
  const hold = Math.min(duration, a.end - a.time) > 775;
  const k = o.motion / 100;
  const launch = steps[a.takeoff],
    land = steps[a.landing];
  const multi = a.landing - a.takeoff > 1;
  const jump = multi ? clamp((ms - launch.time) / (land.time - launch.time)) : b || hold ? u : 0;
  const air = 4 * jump * (1 - jump);
  const lift =
    air *
    (multi ? 0.69 : (hold ? 0.94 : b?.start ? 0.83 : a.repeat ? 0.72 : 0.53) * Math.min(1, duration / 235)) *
    Math.min(k, 1.25);
  const x = a.x + f * delta;
  const y = mix(a.y, b?.y ?? a.y, f);
  const z = mix(a.z, b?.z ?? a.z, f);
  const trail = hold && !multi ? ease(air * 1.8) : 0;
  const camera = { yaw: 0, pitch: 0, scale: 0, focus: 0, charge: 0, soar: 0 };
  // Symmetric shutter samples soften cuts without any state from previous frames.
  let weight = 0,
    rapid = 0;
  for (let j = -6; j <= 6; j++) {
    const sample = ms + j * 119;
    const index = at(steps, sample);
    const next = steps[index + 1];
    const u = next ? ease(1 - (next.time - sample) / Math.min(205, next.time - steps[index].time)) : 0;
    for (const s of [steps[index], next]) {
      if (!s) continue;
      const w = (7 - Math.abs(j)) * (s === next ? u : 1 - u),
        p = angles[shot(s, o.camera)];
      weight += w;
      const end = steps[s.index + 1]?.time ?? s.row.end;
      rapid += w * ease((265 - (end - s.time)) / 145);
      camera.yaw += w * p[0];
      camera.pitch += w * p[1];
      camera.scale += w * p[2];
      camera.focus += w * p[3];
      camera.charge += w * Number(s.act === 1);
      camera.soar += w * Number(s.act === 2);
    }
  }
  for (const key of Object.keys(camera) as (keyof typeof camera)[]) camera[key] /= weight;
  const depth = o.depth / 100;
  camera.yaw = Math.min(0.69, (camera.yaw + 0.048 * Math.sin(ms * 0.00135) * k) * depth);
  camera.pitch = Math.min(0.64, (camera.pitch + 0.036 * Math.sin(ms * 0.0018) * k) * depth);
  camera.scale *= 1 + 0.078 * camera.charge - 0.08 * camera.soar + 0.065 * k * Math.sin(ms * 0.0021);
  // Open the shot for rap so the eye can read ahead of the singer.
  camera.scale *= 1 - (0.18 * rapid) / weight;
  return { a, b, x, y, z, lift, air, trail, age, u, camera, multi };
}
export type Tracking = ReturnType<typeof follow>;
