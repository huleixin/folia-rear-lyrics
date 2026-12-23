import { route, follow, type Step } from './pixelRoute';
import { space, runner } from './pixelSpace';
import { crossing } from './pixelCrossing';
import { clamp, ease, mix } from './candyScore';
import { box, fox, glow, line, oval, random, star, tau, wrap, type Pen } from './pixelArt';
import { scenery } from './pixelLand';
import { compose, keywordGlow, printer, type Layout } from './pixelPrint';
import { cueAt, leadOut, locate, plan, type Verse } from './pixelScore';
import { acts, journeys, type PixelOptions } from './pixelSettings';
import type { LumiereSongInput } from './lyricStage';
import { lyricFontStack } from './lyricFont';

const indices = (labels: string[], mask: number) => labels.map((_, i) => i).filter((i) => !mask || mask & (1 << i));
const gold = '#ffcb56',
  cream = '#fffee0',
  aqua = '#87fff1';
function magic(c: Pen, row: Verse, t: number, amount: number) {
  const { width: w, height: h } = c.canvas;
  const rng = random(9921 + row.index);
  c.save();
  c.globalAlpha = 0.84 * amount;
  switch (row.spell) {
    case 0:
      for (let i = 0; i < 7; i++) {
        const x = wrap(rng() * (w + 120) - t * (44 + i * 19), w + 120) - 60;
        const y = rng() * h * 0.45 + (w - x) * 0.25;
        for (let j = 0; j < 6; j++)
          line(
            c,
            x + 8 * j,
            y - 2 * j,
            x + 8 * (j + 1),
            y - 2 * (j + 1),
            ['#fffce6', '#ffecab', '#ffddbcbd', '#fffad380', '#ffdfca54', '#ffe6f525'][j],
          );
        star(c, x, y, (i % 3) + 1, cream);
      }
      break;
    case 1:
      for (let k = 0; k < 3; k++)
        for (let x = 0; x < w; x += 2) {
          const y = h * (0.73 + k * 0.034) + Math.sin(x * 0.041 + t * 2 + k) * 4 + Math.cos(x * 0.083 - t * 2) * 2;
          box(c, x, y, 2, 2, k % 2 ? cream : aqua);
          box(c, x, y + 2, 2, h * 0.12, '#239bba32');
        }
      break;
    case 2:
      for (let i = 0; i < w * 0.24; i++) {
        const x = wrap(rng() * w - t * 48, w),
          y = wrap(rng() * h + t * 192, h);
        line(c, x, y, x - 3, y + 12, '#b8eaffbb');
      }
      break;
    case 3:
      for (let i = 0; i < 34; i++) {
        const x = wrap(rng() * w - t * 32 + 12 * Math.cos(i + t), w);
        const y = wrap(rng() * h + t * 11 + 9 * Math.sin(i + t * 2), h);
        box(c, x, y, 3, 2, '#ff95b0');
        box(c, x + 1, y - 1, 2, 1, cream);
      }
  }
  c.restore();
}
function burst(c: Pen, x: number, y: number, age: number, seed: number, amount: number, radius: number) {
  if (age < 0 || age > 560 || !amount) return;
  const rng = random(seed * 421 + 7),
    u = age / 560;
  for (let j = 0; j < amount * 12; j++) {
    const a = rng() * tau,
      r = (0.34 + rng()) * radius * (1 - (1 - u) ** 3);
    const size = (1 - u) * (1 + rng() * 3);
    box(
      c,
      x + r * Math.cos(a),
      y + r * Math.sin(a) + radius * u * u * 0.74,
      size,
      size,
      [cream, gold, '#ff677b', aqua][j % 4],
    );
  }
}
function rays(c: Pen, t: number, pulse: number) {
  const { width: w, height: h } = c.canvas;
  const rng = random(319);
  box(c, 0, 0, w, h, '#25154255');
  for (let i = 0; i < 62; i++) {
    const a = tau * rng();
    const r = 0.36 + rng() * 0.25 + Math.sin(t * 3 + i) * 0.028 - 0.03 * pulse;
    const x = Math.cos(a) * w,
      y = Math.sin(a) * h;
    const span = 0.028 + rng() * 0.11;
    line(
      c,
      w * 0.5 + x * r,
      h * 0.48 + y * r,
      w * 0.5 + x * (span + r),
      h * 0.48 + y * (span + r),
      i % 2 ? '#fff6b282' : '#ff71af8c',
      (i % 3) + 1,
    );
  }
}

// Keep the sky visible as individual pixels pass between successive lines.
function passage(c: Pen, u: number, seed: number, density: number) {
  const { width: w, height: h } = c.canvas;
  const rng = random(seed * 315);
  const peak = Math.sin(u * Math.PI);
  c.save();
  c.globalAlpha = peak * 0.86;
  for (let i = 0; i < 90 * density; i++) {
    const v = rng(),
      f = clamp(u * 1.4 - v * 0.4);
    const x = w * mix(1 - v, v, f),
      wave = Math.sin(v * 6.28 + seed) * 0.24;
    const y =
      h *
      (0.47 +
        (rng() - 0.5) * 0.6 * (1 - peak) +
        peak * (seed % 3 === 0 ? wave : seed % 3 === 1 ? 0.12 * Math.cos(v * 3) : -0.14 * Math.sin(v * 3)));
    const r = (1 + rng() * 4) * peak;
    box(c, x, y, r, r, [gold, cream, '#ff7993', aqua][i % 4]);
  }
  c.restore();
}
function postcard(c: Pen, layout: Layout, t: number, finish: number, alpha: number) {
  const { width: w, height: h } = c.canvas;
  const y = layout.glyphs[0].top - h * 0.058;
  c.save();
  c.globalAlpha = alpha;
  for (const s of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const length = (3 - j) * 5;
      box(c, w / 2 + s * (12 + length * 0.5) - length * 0.5, y + j * 3 - 4, length, 2, j === 2 ? gold : cream);
    }
    star(c, w / 2 + s * 34, y - 4, 1, cream);
  }
  const x = w / 2;
  for (let j = -6; j <= 6; j++) {
    const d = 6 - Math.abs(j);
    box(c, x - d, y + j, 2 * d + 1, 1, j < 0 ? cream : gold);
  }
  star(c, x, y, 2, '#ff7942');
  if (finish > 0) {
    const u = w * (1.05 - 0.29 * finish);
    box(c, u, h * 0.69, 2, h * 0.16, cream);
    for (let j = 0; j < 22; j++) box(c, u + j, h * 0.69 + Math.sin(j * 0.3 + t * 3) * 2, 1, 13 - j * 0.31, '#fd544b');
    star(c, u + 7, h * 0.707, 2, cream);
    glow(c, u, h * 0.69, 22, '#ffcf4577');
  }
  c.restore();
}

export function pixelWorld(canvas: HTMLCanvasElement) {
  // Always keep an alpha channel: the Folia build's transparent mode clears the
  // canvas and lets the host background show through. Normal mode still paints
  // the full opaque landscape exactly like upstream.
  const pen = canvas.getContext('2d', { alpha: true });
  if (!pen) throw new Error('无法创建像素画布');
  const c: Pen = pen;
  const land = scenery(),
    type = printer();
  let source: LumiereSongInput | undefined,
    rows: Verse[] = [];
  let aspect = 16 / 9,
    w = 0,
    h = 0;
  let steps: Step[] = [];
  const layouts = new Map<Verse, Layout>();
  let config = '';
  function resize(width: number, height: number) {
    if (width > 0 && height > 0) aspect = Math.min(5, Math.max(0.27, width / height));
  }
  function invalidate() {
    layouts.clear();
    steps = [];
    type.clear();
  }
  function dispose() {
    invalidate();
    land.clear();
    canvas.width = canvas.height = 0;
    source = undefined;
    rows = [];
  }
  // `transparent` is a Folia-only extension. It keeps the real pixel lyric
  // lettering (same composer, stamp atlas, timing, per-glyph colour states,
  // underline and glow) while omitting every full-screen scenery layer.
  function draw(
    song: LumiereSongInput,
    ms: number,
    o: PixelOptions,
    pulse: number,
    quiet: boolean,
    transparent = false,
    rearFit?: {left:number;top:number;width:number;height:number},
  ) {
    const density = [240, 288, 360][o.detail];
    const nextW = Math.round(density * Math.max(0.95, aspect));
    const nextH = Math.round(nextW / aspect);
    if (w !== nextW || h !== nextH) {
      canvas.width = w = nextW;
      canvas.height = h = nextH;
      c.imageSmoothingEnabled = false;
      invalidate();
    }
    if (transparent) c.clearRect(0, 0, w, h);
    if (source !== song) {
      rows = plan(song);
      steps = [];
      source = song;
      layouts.clear();
    }
    const key = o.size + ':' + o.acts;
    if (config !== key) {
      config = key;
      steps = [];
      layouts.clear();
    }
    const moving = !quiet && o.motion > 0;
    const now = cueAt(rows, ms, false);
    const row = moving && (now.title || rows[now.index + 1]?.title) ? cueAt(rows, ms, true) : now;
    if (!row) return;
    const pool = indices(journeys, o.scenes),
      modes = indices(acts, o.acts);
    const pos = Math.max(0, ms) / 1000;
    const stage = Math.floor(pos / o.interval);
    const scene = pool[stage % pool.length];
    const fade = stage && pool.length > 1 ? ease((pos - stage * o.interval) / 1.75) : 1;
    const motion = quiet ? 0 : o.motion / 100;
    const t = quiet ? 0 : pos,
      scroll =
        ((t - (row.title && !rows[row.index + 1] ? Math.max(0, 3.6 - (song.durationMs - ms) / 1000) ** 2 / 7.2 : 0)) *
          o.speed) /
        100;
    const amount = motion ? o.sparks / 100 : 0;
    const beat = motion ? clamp(pulse) : 0;
    function layoutOf(v: Verse) {
      let layout = layouts.get(v);
      if (!layout) {
        const act = v.title ? 2 : modes.includes(v.act) ? v.act : modes[v.index % modes.length];
        layout = compose(v, w, h, act, o.size);
        layouts.set(v, layout);
      }
      return layout;
    }
    if (!steps.length && moving && !row.title) steps = route(rows, o.acts);
    // Transparent mode shows the flat lyric composition: the 3D voxel trail,
    // floating islands and ledges of `crossing` are all scenery, not lettering.
    const track = !transparent && moving && !row.title && steps.length ? follow(steps, row, ms, o) : null;
    const layout = track ? null : layoutOf(row);
    const age = ms - row.start,
      left = row.end - ms;
    const next = rows[row.index + 1],
      prev = rows[row.index - 1];
    const travel = (v: Verse) => Math.min(390, (v.end - v.start) * 0.3);
    const lead = prev ? leadOut(prev) : 0;
    const enter =
      prev && motion && (!track || prev.title)
        ? ease(1 - (age + lead) / Math.max(1, lead + Math.min(65, travel(row) * 0.25)))
        : 0;
    const exit =
      next && motion && (!track || next.title)
        ? ease(
            1 - (left - leadOut(row)) / Math.min(travel(row), Math.max(1, (row.end - row.notes.at(-1)!.time) * 0.48)),
          )
        : 0;
    const finish = motion && row.title && !next && song.durationMs > 5000 ? ease(1 - (song.durationMs - ms) / 3600) : 0;
    const zoom =
      motion *
      (0.036 +
        0.016 * Math.sin(t * 0.74) +
        0.06 * Math.max(enter, exit) +
        (track ? 0.026 + 0.08 * track.camera.charge + 0.036 * track.camera.yaw : 0));
    const dy = Math.sin(t * 0.81) * 0.35 + (track?.camera.pitch ?? 0) * 0.46;
    const pan = scroll;
    if (!transparent) {
      if (fade < 1) land.paint(c, pool[(stage - 1) % pool.length], t, pan, beat, zoom, dy, 1);
      land.paint(c, scene, t, pan, beat, zoom, dy, fade);
      if (o.contrast > 0) {
        c.globalAlpha = o.contrast / 100;
        box(c, 0, 0, w, h, '#100e33');
        c.globalAlpha = 1;
      }
      if (o.magic && row.spell >= 0 && !quiet) magic(c, row, t, ease((ms - row.trigger + 150) / 460) * (1 - exit));
      if (track && track.camera.charge > 0.001) {
        c.globalAlpha = track.camera.charge * (1 - enter) * (1 - exit);
        rays(c, t, beat);
        c.globalAlpha = 1;
      }
    }
    // TingYu: on the rear surface only, fit the original foreground uniformly inside the host's camera/clock/control-safe content box.
    // Scene/scenery and scan lines stay full-viewport. No animation phase, timing or effect is removed.
    const fit=rearFit && [rearFit.left,rearFit.top,rearFit.width,rearFit.height].every(Number.isFinite)
      && rearFit.left>=0 && rearFit.top>=0 && rearFit.width>0 && rearFit.height>0 && rearFit.left+rearFit.width<=1.001 && rearFit.top+rearFit.height<=1.001 ? rearFit : null;
    if(fit){const x=fit.left*w,y=fit.top*h,cw=fit.width*w,ch=fit.height*h,scale=Math.min(cw/w,ch/h);
      c.save();c.beginPath();c.rect(x,y,cw,ch);c.clip();c.translate(x+(cw-w*scale)/2,y+(ch-h*scale)/2);c.scale(scale,scale);
    }
    const alpha = quiet ? 1 : (1 - 0.77 * exit) * (1 - 0.66 * enter);
    if (track) {
      crossing(c, type, steps, track, ms, o, scene, beat, alpha);
    } else if (layout) {
      if (row.title && !transparent) postcard(c, layout, t, finish, 1 - Math.max(enter, exit));
      if (!transparent && motion && amount && Math.max(enter, exit) > 0) {
        const progress = enter > 0 ? 0.5 + 0.5 * (1 - enter) : exit * 0.5;
        passage(c, progress, enter > 0 ? row.index : row.index + 1, amount);
      }
      const { i, phase } = locate(row, ms);
      const { glyphs, font, act } = layout;
      const shift = motion * (enter * 0.12 - exit * 0.15) * w;
      c.save();
      c.translate(Math.round(shift), 0);

      c.globalAlpha = alpha;
      if (act === 0) {
        for (const [j, g] of glyphs.entries()) {
          const len = Math.max(4, g.width * 0.74);
          const base = g.y + font * 0.64;
          box(c, g.x - len / 2 - 1, base, len + 2, 4, '#242046');
          box(c, g.x - len / 2, base, len, 2, ms >= row.notes[j].time ? gold : '#a6a2db');
          box(c, g.x - len / 2, base + 2, len * 0.7, 1, ms >= row.notes[j].time ? '#fc694b' : '#60649c');
        }
      }
      for (const [j, g] of glyphs.entries()) {
        const n = row.notes[j];
        const live = ms >= n.time;
        const recent = ms - n.time;
        const hit = live && !row.title ? 1 - ease(recent / 295) : 0;
        const accent = !!n.repeat || n.end - n.time > 930;
        const bounce = motion * hit;
        const scale = 1 + bounce * (act === 1 ? 0.18 : 0.07);
        const y = g.y + font * bounce * (act === 0 ? 0.08 : -0.09);
        const state = row.title ? 0 : !live ? 0 : j === i ? 2 : act === 2 ? 3 : 1;
        const scatter = amount
          ? Math.min(
              0.99,
              Math.max(enter * (0.45 + (0.36 * j) / glyphs.length), exit * (1 - (j / glyphs.length) * 0.5)),
            )
          : 0;
        if (j === i && live && !row.title) {
          glow(c, g.x, y, font * (1.13 + beat * 0.18), keywordGlow(n.keywordColor, 'a3') ?? (act === 2 ? '#55fff79a' : '#ffb856a3'));
          if (act !== 0) {
            const u = g.x - g.width * 0.5 + phase * g.width;
            box(c, g.x - g.width * 0.5, y + font * 0.62, g.width * phase, 2, cream);
            star(c, u, y + font * 0.62, 2, gold);
          }
        }
        type.draw(c, n.text, g.x, y, font * scale, layout.base, state, scatter, j + row.index * 256, act, n.keywordColor);
        if (!transparent && live && !row.title) {
          burst(
            c,
            g.x,
            act === 0 ? g.top : y - font * 0.36,
            recent,
            row.index * 111 + j,
            amount * (accent ? 1.4 : 0.68),
            font * (act === 1 ? 1.12 : 0.65),
          );
        }
      }
      if (!transparent && act === 2 && !layout.two && !row.title) {
        const base = layout.floor + 2;
        const a = Math.round(base - font * 1.22);
        c.globalAlpha = alpha * 0.23;
        for (let j = 0; j < font * 0.65; j += 2) {
          const sx = Math.round(Math.sin(j * 0.83 + t * 2.8) * 4);
          c.drawImage(canvas, 0, Math.round(a + font - j), w, 1, sx - shift, Math.round(base + j), w, 1);
        }
        c.globalAlpha = alpha;
      }
      if (!transparent && o.fox && moving) {
        // The traveller keeps the same screen anchor on the ground and on the first pad.
        c.save();
        c.translate(-Math.round(shift), 0);
        const x = mix(0.386, 0.69, finish);
        const rise = exit * 0.16 + enter * 0.16;
        const travel = {
          x: 0,
          y: 0,
          z: 0,
          air: Math.max(enter, exit),
          lift: 0,
          trail: 0,
          camera: { yaw: 0.33 + 0.13 * Math.sin(t * 0.64), pitch: 0.19, scale: 1, focus: 8, charge: 0, soar: 0 },
        };
        const unit = Math.min(h * 0.123, w * 0.11);
        const view = space(c, travel, unit, [x, 0.839 - rise]);
        oval(c, x * w, h * 0.84, unit * 0.44, 2, '#17143998');
        runner(view, travel, t, 0, 1, ease(ms / 1050) * (1 - finish));
        c.restore();
      } else if (!transparent && o.fox) {
        const x = w * 0.386,
          y = h * 0.835;
        const scale = Math.max(1, Math.round(Math.min(h, w) / 244));
        oval(c, x, y, scale * 10, 2, '#17143998');
        fox(c, x, y, t, 0, 0, false, scale);
      }
      c.restore();
    }
    if ((o.translation || row.title) && row.sub.trim()) {
      c.save();
      c.globalAlpha = quiet ? 1 : alpha;
      const sub = row.sub.trim(),
        height = Math.round(Math.min(h * 0.051, w * 0.047));
      c.font = 'bold ' + height + 'px ' + lyricFontStack('"Microsoft YaHei",sans-serif', sub, 'pixel');
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      // A slightly heavier ink outline keeps the real pixel subtitle readable on
      // bright host backgrounds when transparent mode removes the dark scene.
      c.lineWidth = transparent ? 4 : 3;
      c.strokeStyle = '#1d1942';
      c.fillStyle = cream;
      const y = Math.round(layout ? Math.min(h * 0.78, layout.floor + height * 1.32) : h * 0.831);
      c.strokeText(sub, w / 2, y, w * 0.84);
      c.fillText(sub, w / 2, y, w * 0.84);
      c.restore();
    }
    if(fit)c.restore();
    if (!transparent && o.scan) {
      c.globalAlpha = o.scan / 100;
      for (let j = 1; j < h; j += 2) box(c, 0, j, w, 1, '#080623');
      c.globalAlpha = 1;
    }
  }
  return { resize, draw, invalidate, dispose };
}
