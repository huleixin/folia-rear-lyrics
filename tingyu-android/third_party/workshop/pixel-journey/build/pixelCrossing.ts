import { clamp, ease, mix } from './candyScore';
import { box, glow, oval, random, star, tau, type Pen } from './pixelArt';
import type { Step, Tracking } from './pixelRoute';
import { runner, space, type Space, type Tint } from './pixelSpace';
import type { printer } from './pixelPrint';
import type { PixelOptions } from './pixelSettings';

type Printer = ReturnType<typeof printer>;
const palettes: Tint[] = [
  ['#ffc67a', '#c15662', '#713c62'],
  ['#b0ee73', '#3eab80', '#326374'],
  ['#99ffdc', '#3498b6', '#475288'],
  ['#ff7ffb', '#a247bf', '#402982'],
  ['#78fcf3', '#329ab4', '#305084'],
  ['#c7a2ff', '#8962dc', '#553990'],
];
const shadow: Tint = ['#54528a', '#302449', '#1c1a38'];
const gold: Tint = ['#fffaac', '#ffb33e', '#bc4d35'];
const white: Tint = ['#fffde7', '#bbfff6', '#64abd6'];

function floatingIsles(c: Pen, view: Space, track: Tracking, t: number, palette: Tint) {
  const { x, y } = track;
  const rng = random(57);
  for (let i = 0; i < 10; i++) {
    const u = Math.floor(x / 28) * 28 + 28 * rng();
    const px = u - x > 17 ? u - 28 : u - x < -11 ? u + 28 : u;
    const py = 1.2 + Math.sin(i * 75) * 1.7 + 0.23 * Math.cos(t + i),
      pz = 3 + (i % 7);
    const q = view.project(px, py, pz);
    const r = 0.3 + rng() * 0.79;
    if (q.x < -q.s || q.x > c.canvas.width + q.s || q.y < -q.s) continue;
    c.globalAlpha = 0.47 * ease(Math.min(px - x + 11, 17 - (px - x)) / 3);
    view.block(px, py, pz, r, 0.21, r, palette);
    view.block(px, py - 0.25, pz, r * 0.78, 0.31, r * 0.7, shadow);
    if (i % 2) view.block(px, py + 0.28, pz, 0.12, 0.38, 0.12, white);
  }
  c.globalAlpha = 1;
  // A second stream flies past the bottom corners, closer than the lyrics.
  for (let i = -3; i <= 4; i++) {
    const id = Math.floor(x / 2.7) + i,
      px = id * 2.7;
    const p = view.project(px, y - 2.48 + 0.25 * Math.sin(id), track.z - 2.2);
    if (p.x < -90 || p.x > c.canvas.width + 90 || p.y < c.canvas.height * 0.79) continue;
    const r = 0.25 + 0.14 * Math.cos(id * 257);
    c.globalAlpha = 0.72;
    view.block(px, y - 2.48 + 0.25 * Math.sin(id), track.z - 2.2, r, r, r, palette);
  }
  c.globalAlpha = 1;
}

function ledge(c: Pen, v: Space, s: Step, y: number, active: boolean, lit: boolean, shade: Tint, t: number) {
  const { x, z, width } = s;
  const tint = active ? gold : lit ? white : shade;
  const w = width + 0.15;
  v.block(x, y - 0.09, z, w, 0.11, 0.83, shadow);
  v.block(x, y - 0.025, z, w, 0.085, 0.83, tint);
  // Inlaid edge lights and tiny chunks of rock under the word.
  v.block(x, y - 0.056, z - 0.429, w * 0.82, 0.03, 0.032, active ? white : tint);
  for (const sign of [-1, 1]) {
    v.block(x + sign * w * 0.43, y + 0.001, z - 0.27, 0.066, 0.04, 0.15, white);
  }
  const floor = y - 1.23 * s.size;
  v.block(x, floor, z + 0.02, w * 0.78, 0.09, 0.54, shadow);
  v.block(x, floor + 0.06, z, w * 0.87, 0.065, 0.66, tint);
  const n = Math.min(8, Math.floor(w * 3.5));
  for (let j = 0; j < n; j++) {
    const r = random(975 * s.index + j * 2337);
    const dx = ((j + 0.5) / n - 0.5) * w * 0.76;
    const h = 0.1 + r() * 0.25;
    v.block(x + dx, floor - h / 2 - 0.04, z + 0.03, (w * 0.72) / n, h, 0.36, shadow);
    if ((s.index + j) % 4 === 0) {
      const py = floor - h - 0.14 + 0.04 * Math.sin(t * 3 + j);
      v.block(x + dx, py, z, 0.087, 0.09, 0.09, tint);
      if (active) {
        const p = v.project(x + dx, py, z);
        glow(c, p.x, p.y, p.s * 0.19, '#ffa74089');
      }
    }
  }
}

function letter(c: Pen, v: Space, type: Printer, step: Step, y: number, state: number, scale: number, scatter: number) {
  const { x, z, text, size, width } = step;
  const py = y - 0.68 * size;
  const back = v.project(x, py, z + 0.065),
    face = v.project(x, py, z - 0.29);
  const l = v.project(x - width * 0.5, py, z - 0.29),
    r = v.project(x + width * 0.5, py, z - 0.29);
  const unit = face.s;
  const squeeze = Math.max(0.71, Math.min(1.02, (r.x - l.x) / (unit * width)));
  const slope = (0.74 * (r.y - l.y)) / Math.max(1, r.x - l.x);
  const count = Math.min(30, Math.ceil(Math.hypot(face.x - back.x, face.y - back.y)));
  // The face sits on its projected baseline. Extrude the actual ink mask,
  // preserving the counters in complex Chinese characters.
  c.save();
  c.translate(Math.round(face.x), Math.round(face.y));
  c.transform(squeeze, squeeze * slope, 0, 1, 0, 0);
  const font = unit * size * scale * 0.945;
  if (scatter < 0.07) {
    for (let j = count; j > 0; j -= 1.4) {
      const dx = ((back.x - face.x) * j) / count;
      const dy = ((back.y - face.y) * j) / count - dx * slope;
      type.draw(
        c,
        text,
        dx / squeeze,
        dy,
        font * (1 - (0.045 * j) / count),
        40,
        j > count - 2 || j < 1.7 ? 4 : 5,
        0,
        0,
        0,
        step.keywordColor,
      );
    }
  }
  type.draw(c, text, 0, 0, font, 40, state, scatter, step.index + 13, step.act, step.keywordColor);
  c.restore();
}
function sparks(c: Pen, view: Space, step: Step, age: number, count: number, fall: boolean) {
  if (age < 0 || age > 650 || !count) return;
  const rng = random(step.index * 1471 + 57),
    u = age / 650;
  for (let j = 0; j < count; j++) {
    const a = tau * rng(),
      r = (0.45 + rng()) * (1 - (1 - u) ** 3),
      d = (0.045 + 0.092 * rng()) * (1 - u);
    const y = fall ? -1 - 2 * u * u + u * rng() : 0.04 + u * (2.7 + rng() * 1.7) - 4.3 * u * u;
    const x = step.x + Math.cos(a) * r,
      z = step.z + Math.sin(a) * r;
    if (j % 3 === 0) {
      const p = view.project(x, step.y + y, z);
      star(c, p.x, p.y, p.s * d * 0.52, j % 2 ? '#ffde75' : '#fffbd8');
    } else view.block(x, step.y + y, z, d, d, d, j % 2 ? white : gold);
  }
}

// Chapter markers are placed in the world, so the traveller actually
// crosses their plane. A collected gem breaks into an expanding ring.
function marker(c: Pen, view: Space, step: Step, ms: number, amount: number, palette: Tint) {
  const age = ms - step.time;
  if (age < -2250 || age > 570 || !amount || !step.index) return;
  const t = ms * 0.001;
  const progress = clamp(age / 570);
  const y = step.y + 0.63 + 0.08 * Math.sin(t * 4);
  const q = view.project(step.x, y, step.z);
  if (q.x < -q.s || q.x > c.canvas.width + q.s) return;
  c.save();
  c.globalAlpha = clamp(amount) * ease((2250 + age) / 820) * (1 - ease(progress));
  const color = step.chapter % 2 ? white : gold;
  if (age < 0) {
    const r = 0.11 + 0.045 * Math.cos(t * 6);
    glow(c, q.x, q.y, q.s * 0.48, color[1] + 'aa');
    for (let i = -3; i <= 3; i++) {
      const d = r * (1 - Math.abs(i) * 0.26);
      view.block(step.x, y + i * 0.069, step.z, d * 2, 0.072, d * 2, i === 0 ? white : color);
    }
    star(c, q.x - 2, q.y - 3, 2, '#fffef6');
  }
  const radius = 0.38 + 1.15 * (1 - (1 - progress) ** 3);
  for (let i = 0; i < 18; i++) {
    const a = (i * tau) / 18 + t * 1.3;
    const x = step.x + Math.cos(a) * radius;
    const z = step.z + Math.cos(a) * radius * 0.34;
    const side = (i % 3 === 0 ? 0.091 : 0.045) * (1 - progress * 0.36);
    view.block(x, y + Math.sin(a) * radius, z, side, side, side, i % 3 === 0 ? palette : color);
  }
  c.restore();
}

function wake(c: Pen, view: Space, track: Tracking, t: number, palette: Tint) {
  const { trail, x, y, z, lift } = track;
  if (!trail) return;
  c.save();
  for (let i = 1; i <= 28; i++) {
    const f = i / 28;
    c.globalAlpha = trail * (1 - f) * 0.9;
    const d = 0.106 * (1 - 0.53 * f);
    for (const lane of [-1, 0, 1]) {
      const py = y + lift + 0.41 + lane * 0.112 + 0.16 * Math.sin(7 * f - 5 * t);
      view.block(x - 0.45 - f * 3, py, z + lane * 0.07, 0.134, d, d, [palette, white, gold][lane + 1]);
    }
  }
  c.restore();
}

export function crossing(
  c: Pen,
  type: Printer,
  steps: Step[],
  track: Tracking,
  ms: number,
  o: PixelOptions,
  id: number,
  pulse: number,
  alpha: number,
) {
  const t = Math.max(ms, 0) / 1000,
    { width: w, height: h } = c.canvas;
  const { a, b, age, air, camera } = track;
  const unit = Math.min(h * 0.164, w * 0.106) * Math.min(1.32, o.size / 100);
  // Widen the field of view gradually as the glider opens. This keeps
  // both the wings and the landing pad within the frame at large sizes.
  const safeScale = (h * 0.408) / (unit * (1.28 + track.lift + 0.39 * track.trail));
  camera.scale = Math.min(camera.scale, safeScale);
  const view = space(c, track, unit);
  const palette = palettes[id];
  const density = o.sparks / 100;
  floatingIsles(c, view, track, t, palette);
  let first = a.index,
    last = a.index;
  while (first > 0 && !steps[first].breakBefore && track.x - steps[first - 1].x < 5.8) first--;
  while (last + 1 < steps.length && !steps[last + 1].breakBefore && steps[last + 1].x - track.x < 12) last++;
  for (let i = last; i >= first; i--) {
    const step = steps[i],
      delta = step.x - track.x;
    const live = i === a.index,
      lit = i <= a.index;
    const since = ms - step.time;
    const gone = lit && !live ? ms - steps[i + 1].time : -1;
    const out = gone > 0 ? ease((gone - 410) / 610) : 0;
    const incoming = !lit ? Math.max(ease((delta - 5.8) / 4.2), ease((-since - 2150) / 1300)) : 0;
    const show = 1 - Math.max(out, incoming);
    if (show <= 0) continue;
    const hit = live && since >= 0 ? 1 - ease(since / 245) : 0;
    const fall = out * out * (step.act === 1 ? 1.4 : step.act === 2 ? -2.1 : 2.35);
    const raise = incoming * (step.act === 2 || step.chapter % 3 === 0 ? -1.56 : 1.62);
    const y = step.y - fall - raise - (track.multi ? 0 : 0.055 * hit);
    const point = view.project(step.x, y, step.z);
    if (point.x + point.s * (step.width + 1) < 0 || point.x - point.s * (step.width + 1) > w) continue;
    const opacity = alpha * show * (step.row === a.row ? 1 : 0.81 + 0.19 * ease(1 + since / 550));
    c.globalAlpha = opacity;
    if (live) glow(c, point.x, point.y + 0.54 * point.s, point.s * (1.46 + pulse * 0.21), '#ffb539ac');
    ledge(c, view, step, y, live, lit, palette, t);
    const scatter = density ? clamp(Math.max(out, incoming) * 1.16) : 0;
    const accent = 1 + hit * (step.act === 1 ? 0.148 : 0.07) + Number(live && step.repeat) * 0.04;
    letter(
      c,
      view,
      type,
      step,
      y,
      live && since >= 0 ? 2 : lit && since >= 0 ? (step.act === 2 ? 3 : 1) : 0,
      accent,
      scatter,
    );
    if (step.start) marker(c, view, step, ms, density, palette);
    if (live) {
      const p = view.project(step.x, y + 0.032, step.z);
      oval(c, p.x, p.y, p.s * (0.27 - 0.15 * air), p.s * 0.044, '#3017378f');
      const u = view.project(step.x + step.width * (track.u - 0.5), y - 0.05, step.z - 0.45);
      star(c, u.x, u.y, 2, '#ffffff');
    }
    if (lit && since >= 0) sparks(c, view, step, since, density * (step.start || step.act === 1 ? 22 : 8), false);
    if (gone >= 420) sparks(c, view, step, gone - 420, density * 14, true);
  }
  c.globalAlpha = alpha;
  if (b && o.fox && !track.multi) {
    for (let i = 1; i < 7; i++) {
      const f = i / 7;
      if (f < track.u) continue;
      const q = view.project(
        mix(a.x, b.x, f),
        mix(a.y, b.y, f) + 4 * f * (1 - f) * (b.start ? 0.83 : 0.53),
        mix(a.z, b.z, f),
      );
      star(c, q.x, q.y, b.start && i === 3 ? 2 : 0, '#fff3ab');
    }
  }
  if (o.fox) {
    if (density) wake(c, view, track, t, palette);
    const q = view.project(track.x, track.y + track.lift, track.z);
    if (track.air > 0.1)
      for (let j = 0; j < density * 12; j++) {
        const r = j / 12;
        const x = q.x - q.s * (0.52 + r * 1.11),
          y = q.y - q.s * (0.31 + Math.sin(t * 11 + j) * 0.105);
        box(c, x, y, 2 * (1 - r) + 1, 2, j % 2 ? '#ffe277' : '#ffffde');
      }
    const scale = Math.min(1.02, (0.91 * h) / (unit * camera.scale * 5));
    const depression = track.multi || age < 0 ? 0 : 0.055 * (1 - ease(age / 245));
    runner(view, track, t, track.y + 0.03 - depression, scale);
  }
  c.globalAlpha = 1;
}
