// Cocteau Dreams light particles. Pure CPU simulation (no GL): positions are 0..1, origin top-left.
//
//  - dust   : tiny lights drifting on a divergence-free flow field (they never clump),
//  - lights : a few big soft orbs that drift slowly and leave long, wide trails,
//  - glyph  : a share of the dust is borrowed per lyric line; each of those particles is given a
//             target pixel of the letters and, shortly before its word is sung, flies there in a
//             spiral. The long-exposure trail buffer then holds the letter shape, which is what
//             the lyric text condenses out of.
//
// Brightness is "exposure per second" (rate * dt), so the picture is frame-rate and trail-length
// independent. The hot loops are allocation-free: structure-of-arrays storage, the flow field is
// inlined (no per-particle array return), the palette is flattened once per write, and the
// expensive Math.pow envelope is replaced by a sqrt approximation.
import { clamp, damp, mulberry32 } from './util.mjs';

export const STRIDE = 7; // x, y, sizePx, r, g, b, a  (matches aPos / aSize / aCol)

export class ParticleSystem {
  constructor(seed = 1) {
    this.rng = mulberry32(seed);
    this.seed = seed;
    this.n = 0;
    this.glyphCount = 0; // how many particles currently hold a glyph target
    this.palette = null;
    // flow-field phases (seeded so every song drifts its own way)
    const r = this.rng;
    this.phase = [r() * 6.28, r() * 6.28, r() * 6.28];
    this._f = [0, 0];
    this.alloc(0);
  }

  alloc(n) {
    n = Math.max(0, Math.floor(n));
    const f = () => new Float32Array(n);
    this.x = f(); this.y = f(); this.vx = f(); this.vy = f();
    this.z = f(); this.size = f(); this.age = f(); this.life = f(); this.ci = f();
    this.tx = f(); this.ty = f(); this.tws = f(); this.twe = f();
    this.mode = new Uint8Array(n); // 0 free, 1 glyph
    this.kind = new Uint8Array(n); // 0 dust, 1 big light
    this.n = n;
    this.glyphCount = 0;
    const lights = Math.min(n, n > 0 ? Math.min(64, Math.floor(n * 0.012) + 4) : 0);
    this.lightCount = lights;
    for (let i = 0; i < n; i++) {
      this.kind[i] = i >= n - lights ? 1 : 0;
      this.spawn(i, true);
    }
    // Fixed shuffled order of the dust particles: lines reuse the same ones, so consecutive
    // lines morph into each other instead of every line starting from scratch.
    const dust = n - lights;
    this.perm = new Uint32Array(dust);
    for (let i = 0; i < dust; i++) this.perm[i] = i;
    for (let i = dust - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const t = this.perm[i]; this.perm[i] = this.perm[j]; this.perm[j] = t;
    }
  }

  spawn(i, initial) {
    const r = this.rng;
    const light = this.kind[i] === 1;
    this.x[i] = r();
    this.y[i] = r();
    this.vx[i] = 0;
    this.vy[i] = 0;
    this.z[i] = r();
    this.ci[i] = r() * 5;
    this.life[i] = light ? 18 + r() * 22 : 4 + r() * 10;
    this.age[i] = initial ? r() * this.life[i] : 0;
    this.size[i] = light ? 20 + r() * 34 : 1.4 + r() * 3.0;
    this.mode[i] = 0;
  }

  /** Divergence-free flow (curl of a sum of sines): lights swirl without ever clumping. */
  field(x, y, t) {
    const p = this.phase;
    const a = Math.cos(2.1 * x + 1.3 * y + 0.31 * t + p[0]);
    const b = Math.cos(3.7 * x - 2.9 * y + 0.23 * t + p[1]);
    const c = Math.cos(6.3 * x + 5.1 * y - 0.37 * t + p[2]);
    this._f[0] = 0.020 * (1.3 * a) + 0.011 * (-2.9 * b) + 0.0056 * (5.1 * c);
    this._f[1] = -(0.020 * (2.1 * a) + 0.011 * (3.7 * b) + 0.0056 * (6.3 * c));
    return this._f;
  }

  /**
   * Gives the next lyric line's glyph pixels to particles.
   * @param targets { x, y, w: word index, count } or null
   * @param wordTimes Float32Array [start0, end0, start1, end1, ...] (lyric seconds)
   */
  setTargets(targets, wordTimes, glyphBudget) {
    const dust = this.perm.length;
    const want = targets ? Math.min(targets.count, dust, Math.max(0, Math.floor(glyphBudget))) : 0;
    // release the ones that are not needed any more: they burst outward and become dust again
    for (let k = want; k < this.glyphCount; k++) {
      const i = this.perm[k];
      if (this.mode[i] === 1) {
        this.mode[i] = 0;
        this.vx[i] += (this.rng() - 0.5) * 0.35 + (this.x[i] - 0.5) * 0.25;
        this.vy[i] += (this.rng() - 0.5) * 0.35 + (this.y[i] - 0.5) * 0.25;
      }
    }
    for (let k = 0; k < want; k++) {
      const i = this.perm[k];
      this.mode[i] = 1;
      this.tx[i] = targets.x[k];
      this.ty[i] = targets.y[k];
      const w = targets.w[k];
      this.tws[i] = wordTimes[w * 2];
      this.twe[i] = wordTimes[w * 2 + 1];
      this.size[i] = 2.2 + this.rng() * 0.5;
    }
    this.glyphCount = want;
  }

  releaseAll() {
    this.setTargets(null, null, 0);
  }

  /**
   * @param p { aspect, flow, lead, lyric, textScale, textOffX, textOffY }
   * @param env audio envelope: { bass, energy, beat, vocal, treble }
   */
  step(dt, t, env, p) {
    if (dt <= 0 || this.n === 0) return;
    const { x, y, vx, vy, mode, kind, age, life } = this;
    const speed = p.flow * (0.55 + env.energy * 1.1 + env.bass * 0.8);
    const kFree = 1 - Math.exp(-dt * 1.8);
    const settle = 1 - Math.exp(-dt * 12);
    const damping = Math.exp(-dt * 4.2);
    const sc = p.textScale;
    const pvx = p.pivotX ?? 0.5;
    const pvy = p.pivotY ?? 0.5;
    const offX = p.textOffX;
    const offY = p.textOffY;
    const lead = p.lead;
    const lyric = p.lyric;
    const vocalAmp = 0.0006 + 0.0016 * env.vocal;
    const ph0 = this.phase[0];
    const ph1 = this.phase[1];
    const ph2 = this.phase[2];
    const tt = 0.31 * t;
    const tt2 = 0.23 * t;
    const tt3 = 0.37 * t;
    const n = this.n;
    for (let i = 0; i < n; i++) {
      age[i] += dt;
      const xi = x[i];
      const yi = y[i];
      if (mode[i] === 1) {
        const ws = this.tws[i];
        const we = this.twe[i];
        const gx = pvx + (this.tx[i] - pvx) * sc + offX;
        const gy = pvy + (this.ty[i] - pvy) * sc + offY;
        const start = ws - lead;
        if (lyric < start) {
          // not its word's turn yet: keep drifting like the rest (flow field inlined)
          const a = Math.cos(2.1 * xi + 1.3 * yi + tt + ph0);
          const b = Math.cos(3.7 * xi - 2.9 * yi + tt2 + ph1);
          const c = Math.cos(6.3 * xi + 5.1 * yi - tt3 + ph2);
          const fx = 0.026 * a - 0.0319 * b + 0.02856 * c;
          const fy = -(0.042 * a + 0.0407 * b + 0.0336 * c);
          vx[i] += (fx * speed - vx[i]) * kFree;
          vy[i] += (fy * speed - vy[i]) * kFree;
        } else if (lyric < ws + 0.3 + (we - ws) * 0.4) {
          const prog = clamp((lyric - start) / (lead + 0.3), 0, 1);
          const dx = gx - xi;
          const dy = gy - yi;
          const k = 5 + 24 * prog * prog;
          const swirl = (1 - prog) * 2.6;
          vx[i] = (vx[i] + (dx * k - dy * swirl) * dt) * damping;
          vy[i] = (vy[i] + (dy * k + dx * swirl) * dt) * damping;
        } else {
          // settled: hold the shape, breathe with the voice (cheap per-particle phase)
          const j = Math.sin(i * 12.9898 + t * 3.1) * vocalAmp;
          const j2 = Math.cos(i * 78.233 + t * 2.7) * vocalAmp;
          x[i] = xi + (gx + j - xi) * settle;
          y[i] = yi + (gy + j2 - yi) * settle;
          vx[i] *= 0.5;
          vy[i] *= 0.5;
          continue;
        }
        x[i] = xi + vx[i] * dt;
        y[i] = yi + vy[i] * dt;
        continue;
      }
      // free dust / light: divergence-free flow, inlined
      const a = Math.cos(2.1 * xi + 1.3 * yi + tt + ph0);
      const b = Math.cos(3.7 * xi - 2.9 * yi + tt2 + ph1);
      const c = Math.cos(6.3 * xi + 5.1 * yi - tt3 + ph2);
      const fx = 0.026 * a - 0.0319 * b + 0.02856 * c;
      const fy = -(0.042 * a + 0.0407 * b + 0.0336 * c);
      const sp = kind[i] === 1 ? speed * 0.55 : speed;
      vx[i] += (fx * sp - vx[i]) * kFree;
      vy[i] += (fy * sp - vy[i]) * kFree;
      const nx = xi + vx[i] * dt;
      const ny = yi + vy[i] * dt;
      x[i] = nx;
      y[i] = ny;
      if (age[i] > life[i] || nx < -0.15 || nx > 1.15 || ny < -0.15 || ny > 1.15) {
        this.spawn(i, false);
        if (this.rng() < 0.5) {
          // re-enter from an edge so the screen keeps feeding lights inward
          if (this.rng() < 0.5) { x[i] = this.rng() < 0.5 ? -0.05 : 1.05; } else { y[i] = this.rng() < 0.5 ? -0.05 : 1.05; }
        }
      }
    }
  }

  /**
   * Fills `out` (Float32Array, STRIDE floats per particle) and returns the particle count.
   * @param pal palette.colors (array of [r,g,b])
   * @param o { dt, cam:[x,y], hueShift, lightGain, lightSize, decayHalfLife, env }
   */
  write(out, pal, o) {
    const n = Math.min(this.n, Math.floor(out.length / STRIDE));
    const K = pal.length;
    const env = o.env;
    const dustCount = Math.max(1, this.n - this.lightCount);
    const dustScale = clamp(Math.pow(4000 / dustCount, 0.6), 0.15, 2.0);
    // exposure per second:
    const dustRate = 9 * dustScale * o.lightGain;
    const lightRate = 1.4 * o.lightGain;
    const settledRate = 0.40 * Math.LN2 / Math.max(0.05, o.decayHalfLife) * o.lightGain; // steady state ~0.4
    const movingGlyphRate = 14 * o.lightGain;
    const pulse = 1 + env.beat * 0.8;
    const dt = o.dt;
    const sc = o.lightSize;
    const camX = o.cam[0] * 0.04;
    const camY = o.cam[1] * 0.04;
    const hueShift = o.hueShift;
    const bassSize = 1 + env.bass * 0.45;
    const trebleAmp = env.treble * 0.5;
    const { x, y, z, size, mode, kind, age, life, ci, tx, ty } = this;
    // Flatten the palette once per write: [r0,g0,b0, r1,g1,b1, ...] (avoids nested-array reads per particle).
    const flat = this._flatPal && this._flatPal.length === K * 3 ? this._flatPal : (this._flatPal = new Float32Array(K * 3));
    for (let j = 0; j < K; j++) {
      const c = pal[j];
      flat[j * 3] = c[0];
      flat[j * 3 + 1] = c[1];
      flat[j * 3 + 2] = c[2];
    }
    const settledSpan = movingGlyphRate - settledRate;
    for (let i = 0; i < n; i++) {
      const base = i * STRIDE;
      const zi = z[i];
      const dz = zi - 0.5;
      const isLight = kind[i] === 1;
      let rate;
      let sz = size[i] * (0.7 + zi * 0.7) * sc;
      if (mode[i] === 1) {
        const dx = tx[i] - x[i];
        const dy = ty[i] - y[i];
        // how settled the particle is: 0 flying .. 1 sitting on its target (squared distance, no sqrt)
        const d2 = dx * dx + dy * dy;
        const s = d2 >= 0.0004 ? 0 : 1 - Math.sqrt(d2) / 0.02;
        rate = s > 0.5 ? movingGlyphRate - settledSpan * s : movingGlyphRate;
        sz *= 0.8;
      } else {
        const e = clamp(age[i] / life[i], 0, 1);
        // pow(sin(pi*e), 0.6) ≈ sin(pi*e)^0.8 / sqrt envelope — cheap and close enough for a fade
        const env01 = Math.sqrt(Math.sin(Math.PI * e) + 0.0001) * (1 - 0.2 * e);
        rate = (isLight ? lightRate : dustRate) * env01;
        sz *= isLight ? bassSize : 1 + trebleAmp * Math.sin(i * 1.7);
      }
      let f = (ci[i] + hueShift) % K;
      if (f < 0) f += K;
      const i0 = Math.floor(f);
      const i1 = i0 + 1 === K ? 0 : i0 + 1;
      const fr = f - i0;
      const b0 = i0 * 3;
      const b1 = i1 * 3;
      out[base] = x[i] + camX * dz;
      out[base + 1] = y[i] + camY * dz;
      out[base + 2] = sz;
      out[base + 3] = flat[b0] + (flat[b1] - flat[b0]) * fr;
      out[base + 4] = flat[b0 + 1] + (flat[b1 + 1] - flat[b0 + 1]) * fr;
      out[base + 5] = flat[b0 + 2] + (flat[b1 + 2] - flat[b0 + 2]) * fr;
      out[base + 6] = rate * dt * pulse;
    }
    return n;
  }
}

/** Sound-driven position of the lyric block: smoothed offset, scale and tilt (all small). */
export class TextMotion {
  constructor() {
    this.offX = 0; this.offY = 0; this.scale = 1; this.tiltX = 0; this.tiltY = 0;
  }
  update(dt, t, env, cam, amount) {
    const a = amount;
    const tx = (Math.sin(t * 0.35) * 0.004 + (env.vocal - 0.25) * 0.016 + (env.mid - 0.25) * 0.006) * a;
    const ty = (Math.cos(t * 0.29) * 0.003 - env.bass * 0.014 + env.lowMid * 0.004) * a;
    const ts = 1 + (env.bass * 0.022 + env.beat * 0.014) * a;
    const gx = (Math.sin(t * 0.21) * 0.05 + cam[0] * 0.05) * a * (0.6 + env.energy);
    const gy = (Math.cos(t * 0.17) * 0.04 + cam[1] * 0.04) * a * (0.6 + env.energy);
    this.offX = damp(this.offX, tx, 5, dt);
    this.offY = damp(this.offY, ty, 5, dt);
    this.scale = damp(this.scale, ts, 7, dt);
    this.tiltX = damp(this.tiltX, gx, 3, dt);
    this.tiltY = damp(this.tiltY, gy, 3, dt);
    return this;
  }
}
