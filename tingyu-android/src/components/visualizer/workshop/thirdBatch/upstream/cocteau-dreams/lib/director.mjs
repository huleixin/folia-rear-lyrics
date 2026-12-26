// Cocteau Dreams audio envelope + scene director. Textural effects (halftone, metaballs,
// fluid warp, ghost layers) are mixed by a director that changes "scene" slowly,
// eases between scenes, and caps how many effects may be strong at once, so the picture varies
// over time without ever becoming exhausting. Update is allocation-free.
import { clamp, damp, lerp, mulberry32, smoothstep } from './util.mjs';

export class AudioEnv {
  constructor() {
    this.bass = 0; this.lowMid = 0; this.mid = 0; this.vocal = 0; this.treble = 0;
    this.power = 0; this.energy = 0; this.beat = 0;
    this._fast = 0; this._slow = 0; this._cool = 0; this._silent = 0; this._synth = 0;
  }

  /** a = { power, bands: { bass, lowMid, mid, vocal, treble } } (each 0..1, may be zeros) */
  update(a, dt, t) {
    const b = a.bands;
    const sum = b.bass + b.lowMid + b.mid + b.vocal + b.treble;
    const silent = (a.power ?? 0) < 0.004 && sum < 0.01;
    this._silent = silent ? this._silent + dt : 0;
    // no analyser signal (preview, muted, paused): a gentle synthetic pulse so the style never goes dead
    this._synth = 0; // Tingyu: absent analyser data does not fabricate a beat.
    const s = this._synth;
    const syn = {
      bass: 0.28 + 0.16 * Math.sin(t * 2.1) + 0.08 * Math.sin(t * 0.7),
      lowMid: 0.25 + 0.1 * Math.sin(t * 1.3 + 1),
      mid: 0.26 + 0.1 * Math.sin(t * 0.9 + 2),
      vocal: 0.28 + 0.14 * Math.sin(t * 1.1 + 4),
      treble: 0.18 + 0.1 * Math.sin(t * 3.1),
    };
    const tgt = (k) => clamp(lerp(b[k], syn[k], s), 0, 1);
    for (const k of ['bass', 'lowMid', 'mid', 'vocal', 'treble']) {
      const target = tgt(k);
      this[k] = damp(this[k], target, target > this[k] ? 16 : 3.2, dt);
    }
    this.power = damp(this.power, lerp(a.power ?? 0, 0.3, s), 8, dt);
    const bt = tgt('bass');
    this._fast = damp(this._fast, bt, 25, dt);
    this._slow = damp(this._slow, bt, 1.5, dt);
    this._cool -= dt;
    if (this._cool <= 0 && this._fast > this._slow * 1.32 + 0.06) {
      this.beat = 1;
      this._cool = 0.3;
    }
    this.beat *= Math.exp(-dt * 6);
    this.energy = damp(this.energy, (this.bass + this.mid + this.vocal) / 3, 0.5, dt);
    return this;
  }
}

// 0..1 amounts. `half` halftone, `meta` metaball clash, 
// `ghost` superimposed cover layer, `warp` fluid, `zoom`/`cam` depth motion, `hue` palette drift.
export const SCENES = [
  { name: 'mycelium', warp: 0.72, half: 0.08, meta: 0.18, ghost: 0.58, zoom: 0.25, cam: 0.72, hue: 0.12 },
  { name: 'liquid-chrome', warp: 0.82, half: 0.00, meta: 0.62, ghost: 0.48, zoom: 0.62, cam: 0.85, hue: 0.48 },
  { name: 'xerox', warp: 0.28, half: 0.92, meta: 0.00, ghost: 0.24, zoom: 0.12, cam: 0.38, hue: -0.08 },
  { name: 'acid-bloom', warp: 0.62, half: 0.12, meta: 0.34, ghost: 0.52, zoom: 0.48, cam: 0.94, hue: 0.92 },
  { name: 'afterimage', warp: 0.34, half: 0.00, meta: 0.06, ghost: 0.78, zoom: 0.18, cam: 0.44, hue: 0.18 },
  { name: 'specimen', warp: 0.58, half: 0.30, meta: 0.26, ghost: 0.34, zoom: 0.32, cam: 0.68, hue: -0.18 },
];
const KEYS = ['warp', 'half', 'meta', 'ghost', 'zoom', 'cam', 'hue'];

export class Director {
  constructor(seed = 1) {
    this.rng = mulberry32(seed ^ 0x9e3779b9);
    this.t = 0;
    this.index = 0;
    this.cur = { ...SCENES[0] };
    this.timer = 14 + this.rng() * 8;
    this._elapsed = 0;
    this._duration = this.timer;
    this.cam = [0, 0];
    this.sceneChanges = 0;
    this.out = { acid: 0.4, blob: 0.3, warp: 0, half: 0, meta: 0, ghost: 0, zoom: 0, cam: 0, hue: 0 };
    this.balls = new Float32Array(12 * 3);
    this.ballCount = 10;
  }

  _pick(opts) {
    let next = this.index;
    for (let k = 0; k < 8 && next === this.index; k++) next = Math.floor(this.rng() * SCENES.length);
    this.index = next;
    this.sceneChanges++;
    const v = clamp(opts.variation, 0, 1);
    this._duration = lerp(34, 12, v) * (0.7 + this.rng() * 0.6);
    this.timer = this._duration;
    this._elapsed = 0;
  }

  /**
   * @param opts { intensity 0..2, variation 0..1, mult: { warp, half, meta } }
   * @returns the scene (reused object) with the budget applied
   */
  update(dt, env, opts, lineChanged, aspect) {
    this.t += dt;
    this.timer -= dt;
    this._elapsed += dt;
    if (opts.variation > 0.001 && (this.timer <= 0 || (lineChanged && this._elapsed > this._duration * 0.5 && this.rng() < 0.5))) {
      this._pick(opts);
    }
    const tgt = SCENES[this.index];
    const k = 1 - Math.exp(-dt / 2.5);
    for (const key of KEYS) this.cur[key] += (tgt[key] - this.cur[key]) * k;

    const m = opts.mult;
    const o = this.out;
    const I = opts.intensity;
    let half = this.cur.half * m.half * I;
    let meta = this.cur.meta * m.meta * I;
    // budget: no more than ~1.15 "units" of strong effects at the same time
    const budget = 1.15 * clamp(I, 0.3, 1.6);
    const raw = half + meta;
    if (raw > budget) {
      const s = budget / raw;
      half *= s; meta *= s;
    }
    o.half = half; o.meta = meta;
    o.acid = 0.4 + 0.15 * Math.sin(this.t * 0.21); // acid-dissolve strength breathes slowly
    o.blob = clamp(0.30 + 0.20 * Math.sin(this.t * 0.05) ** 2 + env.energy * 0.2, 0, 0.8);
    o.warp = this.cur.warp * m.warp * I;
    o.ghost = this.cur.ghost * clamp(I, 0, 1.3);
    o.zoom = this.cur.zoom;
    o.cam = this.cur.cam;
    o.hue = this.cur.hue;

    // depth camera (slow Lissajous, widened by the music)
    const amp = this.cur.cam * (0.5 + env.energy);
    const cx = (Math.sin(this.t * 0.11) * 0.7 + Math.sin(this.t * 0.23 + 1) * 0.3) * amp;
    const cy = (Math.cos(this.t * 0.09) * 0.7 + Math.sin(this.t * 0.19 + 2) * 0.3) * amp;
    this.cam[0] = damp(this.cam[0], cx, 2, dt);
    this.cam[1] = damp(this.cam[1], cy, 2, dt);

    // metaballs (aspect-corrected, centred coordinates)
    const asp = aspect || 1.7778;
    const grow = 1 + env.bass * 0.4 + env.beat * 0.3;
    const sizeF = 0.4 + 0.6 * clamp(this.cur.meta / 0.55, 0, 1);
    for (let i = 0; i < 12; i++) {
      const a = this.t * (0.07 + 0.013 * i) + i * 1.7;
      const b = this.t * (0.05 + 0.011 * i) + i * 2.3;
      this.balls[i * 3] = Math.sin(a) * 0.45 * asp;
      this.balls[i * 3 + 1] = Math.cos(b) * 0.4;
      const frac = (i * 0.37) % 1;
      this.balls[i * 3 + 2] = (0.05 + 0.05 * frac) * grow * sizeF;
    }
    o.hue = this.cur.hue + this.t * 0.01; // slow colour drift on top of the scene
    return o;
  }
}
