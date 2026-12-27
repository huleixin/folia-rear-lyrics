import {readingBounds} from '../../../readingSurface.mjs';
// Cocteau Dreams mount: owns the canvas, the rAF loop (driven by the host), the cover loading,
// the lyric-mask build and the settings wiring. Rendering itself lives in gl.mjs, the CPU
// particle simulation in sim.mjs and the scene direction in director.mjs.
import { clamp, damp, hashString } from './util.mjs';
import { CocteauRenderer } from './gl.mjs';
import { ParticleSystem, STRIDE, TextMotion } from './sim.mjs';
import { AudioEnv, Director } from './director.mjs';
import { fallbackPalette, paletteToUniform } from './palette.mjs';
import { drawMask, layoutLine, pickLayout, placeLayout, safeFrame, sampleTargets, spaceTokens } from './layout.mjs';
import { loadCover, paletteFromImage } from './cover.mjs';
import { readSettings } from './settings.mjs';
import { mountFallback2D } from './fallback2d.mjs';
import { loadLyricFont, lyricFontStack, lyricFontWeight } from './font.mjs';
import {hostSurfaceInk} from './surface.mjs';

export const VERSION = '1.0.2'; // keep equal to mod.json (tested)
const LOG = 'cocteau-dreams:';
const easeOutCubic = (u) => 1 - (1 - clamp(u, 0, 1)) ** 3; // smooth settle-in for the camera
const defaultCreate = (canvas, opts) => new CocteauRenderer(canvas, opts);

export function mountCocteau(folium, container, ctx, shared, deps = {}) {
  const doc = container.ownerDocument || document;
  const initialTheme = ctx.getTheme?.() || {};
  const initialFontStack = lyricFontStack(folium, initialTheme);
  const initialFontWeight = lyricFontWeight(folium, initialTheme);
  const fontReady = loadLyricFont(doc, initialFontStack, initialFontWeight);
  const win = doc.defaultView || globalThis;
  const log = folium.log || {};
  const fallbackMount = deps.mountFallback || mountFallback2D;
  let S = readSettings(ctx.getSettings());

  const root = doc.createElement('div');
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:#0b0714;';
  const backdrop = doc.createElement('div'); // only used when the cover cannot be a WebGL texture
  backdrop.style.cssText = 'position:absolute;inset:0;display:none;';
  const bdBlur = doc.createElement('div');
  bdBlur.style.cssText = 'position:absolute;inset:-6%;background-size:cover;background-position:center;filter:blur(28px) brightness(.8) saturate(1.1);';
  const bdImg = doc.createElement('img');
  bdImg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;';
  backdrop.appendChild(bdBlur);
  backdrop.appendChild(bdImg);
  const canvas = doc.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  root.appendChild(backdrop);
  root.appendChild(canvas);
  container.appendChild(root);

  const sim = new ParticleSystem(hashString(ctx.seed ?? ctx.song?.id ?? 'cocteau-dreams'));
  sim.alloc(S.particles);

  let renderer;
  try {
    renderer = (deps.createRenderer || defaultCreate)(canvas, { maxParticles: sim.n });
  } catch (e) {
    log.error?.(`${LOG} WebGL2 renderer failed: ${e && e.message ? e.message : e}`);
    root.remove();
    return fallbackMount(folium, container, ctx, shared, String(e && e.message ? e.message : e));
  }
  log.info?.(`${LOG} WebGL2 ready, GPU ${renderer.info().gpu}`);

  // ---------------------------------------------------------------- state
  const env = new AudioEnv();
  const director = new Director(hashString(ctx.seed ?? 'hlv'));
  const motion = new TextMotion();
  const aIn = { power: 0, bands: null };
  let palette = fallbackPalette();
  const palU = paletteToUniform(palette);
  let cssCover = false;
  let cssFallbackActive = null; // disposer of Canvas2D fallback when we had to bail out
  let pbuf = new Float32Array(Math.max(1, sim.n) * STRIDE);
  const mask = doc.createElement('canvas');
  const mctx = mask.getContext('2d', { willReadFrequently: true });
  let mw = 1280; let mh = 720;
  let cssW = 0; let cssH = 0;
  let reading = {left:0,top:0,width:1,height:1};
  let current = null; // { index, line, words, times, targets }
  let curIndex = -2;
  let out1 = 0;
  let animT = 0; let lastTs = 0; let lastLt = 0;
  let dirty = true; let warmed = false; let disposed = false; let failed = false;
  const kin = { zoom: 1, x: 0, y: 0, boost: 0, px: 0.5, py: 0.5 }; // per-line camera: progressive zoom + parallax
  let wantBorder = false;
  let coverToken = 0; let lastCoverUrl; let warnedLowRes = false;
  const scene = { opts: { intensity: 1, variation: 0.6, mult: { warp: 1, half: 1, meta: 1 } } };
  const frame = {
    particles: pbuf, particleCount: 0, dt: 0, time: 0, lyric: 0, scene: null, cam: [0, 0],
    palette: palU, balls: director.balls, ballCount: director.ballCount,
  };
  const stats = { border: null, frames: 0, acc: 0, cpu: 0, el: null, fps: 0 };

  const theme = () => ctx.getTheme?.() || {};
  const fontCss = (px) => {
    const th = theme();
    return `${lyricFontWeight(folium, th)} ${px}px ${lyricFontStack(folium, th)}`;
  };
  const measure = (txt, px) => { mctx.font = fontCss(px); return mctx.measureText(txt).width; };
  const glyphBudget = () => clamp(sim.n * 0.55, 150, 20000);

  // ---------------------------------------------------------------- lyric lines
  function buildLine(index) {
    const line = ctx.lines[index];
    if (!line) return null;
    const words = line.words && line.words.length
      ? line.words
      : [{ text: line.fullText, startTime: line.startTime, endTime: line.endTime }];
    const tokens = spaceTokens(words, line.fullText);
    const basePx = mh * 0.085 * S.textSize * (ctx.getDisplay().lyricsFontScale || 1);
    // Interlude / intro dots always sit in the middle; real lyric lines get a different arrangement each time
    const isDots = /^[\s\u2022\u00b7\u25cf\u25cb\u25e6\u2026.*\-]+$/.test(line.fullText || '');
    const lay = pickLayout(index, isDots ? 0 : S.layoutVariety);
    const layout = layoutLine(tokens, { measure, maxWidth: mw * lay.width, maxHeight: mh * lay.height, basePx: basePx * lay.scale, maxLines: lay.maxLines });
    const placed = placeLayout(layout, mw, mh, lay);
    drawMask(mctx, placed, layout, mw, mh, fontCss, lay.angle);
    const data = mctx.getImageData(0, 0, mw, mh).data;
    const targets = sampleTargets(data, mw, mh, glyphBudget(), sim.rng);
    const times = new Float32Array(512);
    const endAll = line.endTime;
    for (let i = 0; i < 256; i++) {
      const w = words[Math.min(i, words.length - 1)];
      times[i * 2] = i < words.length ? w.startTime : endAll;
      times[i * 2 + 1] = i < words.length ? w.endTime : endAll;
    }
    // word centres (top-left uv) so close-ups can zoom into the word being sung
    const centers = [];
    for (const pl of placed) for (const tk of pl.tokens) {
      const dx = tk.x + tk.w / 2 - mw / 2; const dy = pl.baseline - layout.px * 0.35 - mh / 2;
      const ca = Math.cos(lay.angle); const sa = Math.sin(lay.angle);
      centers[tk.idx] = [(mw / 2 + dx * ca - dy * sa) / mw, (mh / 2 + dx * sa + dy * ca) / mh];
    }
    // bounding box of the whole block (rotated corners), top-left uv, for the camera's safe framing
    let bx0 = 1; let by0 = 1; let bx1 = 0; let by1 = 0;
    const cA = Math.cos(lay.angle); const sA = Math.sin(lay.angle);
    for (const pl of placed) for (const tk of pl.tokens) {
      for (const [x, y] of [[tk.x, pl.baseline - layout.px * 0.86], [tk.x + tk.w, pl.baseline - layout.px * 0.86], [tk.x, pl.baseline + layout.px * 0.28], [tk.x + tk.w, pl.baseline + layout.px * 0.28]]) {
        const dx = x - mw / 2; const dy = y - mh / 2;
        const rx = (mw / 2 + dx * cA - dy * sA) / mw; const ry = (mh / 2 + dx * sA + dy * cA) / mh;
        bx0 = Math.min(bx0, rx); bx1 = Math.max(bx1, rx); by0 = Math.min(by0, ry); by1 = Math.max(by1, ry);
      }
    }
    return { index, line, words, times, targets, centers, bbox: [bx0, by0, bx1, by1] };
  }

  function setLine(index) {
    curIndex = index;
    current = index >= 0 ? buildLine(index) : null;
    renderer.pushMask(current ? mask : null, current ? current.times : null);
    out1 = 0;
    sim.setTargets(current ? current.targets : null, current ? current.times : null, glyphBudget());
  }

  function rebuildCurrent() {
    if (disposed || failed || curIndex < 0) return;
    current = buildLine(curIndex);
    renderer.replaceMask(current ? mask : null, current ? current.times : null);
    sim.setTargets(current ? current.targets : null, current ? current.times : null, glyphBudget());
    dirty = true;
  }

  // ---------------------------------------------------------------- size
  function applySize() {
    if (disposed || failed || !cssW || !cssH) return;
    const dpr = Math.min(clamp(win.devicePixelRatio || 1, 1, 3), ctx.getSurface().dprLimit);
    const k = Math.min(dpr * S.renderScale, Math.sqrt(3000000 / Math.max(1, cssW * cssH)));
    renderer.resize(cssW * k, cssH * k, cssW, S.trailScale);
    renderer.clearOutgoing();
    reading = readingBounds(ctx,cssW,cssH);
    frame.readingRect = [reading.left/cssW, 1-(reading.top+reading.height)/cssH, reading.width/cssW, reading.height/cssH];
    mw = clamp(Math.round(reading.width * dpr * 0.75), 640, 1920);
    mh = Math.max(2, Math.round((mw * reading.height) / reading.width));
    mask.width = mw; mask.height = mh;
    rebuildCurrent();
    dirty = true;
  }

  // ---------------------------------------------------------------- cover
  function applyCoverVisibility() {
    // cover off = nothing opaque anywhere: host background / alpha export shows through
    root.style.background = S.showCover ? '#0b0714' : 'transparent';
    backdrop.style.display = S.showCover && cssCover ? 'block' : 'none';
    bdImg.style.objectFit = S.fit; // the CSS backdrop follows the same settings as the shader one
    bdImg.style.filter = `brightness(${S.brightness})`;
    dirty = true;
  }
  function showCssCover(url) {
    bdBlur.style.backgroundImage = `url("${String(url).replace(/"/g, '%22')}")`;
    bdImg.src = url;
    cssCover = true;
    applyCoverVisibility();
  }
  async function reloadCover() {
    if (disposed || failed) return;
    const url = (shared && shared.coverUrl) || ctx.getCoverUrl();
    if (url === lastCoverUrl) return;
    lastCoverUrl = url;
    const tok = ++coverToken;
    const res = url ? await loadCover(doc, url) : null;
    if (disposed || failed || tok !== coverToken) return;
    cssCover = false;
    applyCoverVisibility();
    let pal = null;
    if (!res) {
      renderer.setCover(null);
      if (url) log.warn?.(`${LOG} cover could not be loaded (${url}); using the generated backdrop`);
    } else if (res.tainted) {
      renderer.setCover(null);
      showCssCover(url);
    } else {
      try {
        const info = renderer.setCover(res.img);
        pal = paletteFromImage(doc, res.img);
        if (!warnedLowRes && Math.min(info.w, info.h) < 640) {
          warnedLowRes = true;
          log.warn?.(`${LOG} the cover is only ${info.w}x${info.h}. Use the command "choose a high-resolution cover" for a sharper backdrop.`);
        }
      } catch (e) {
        log.warn?.(`${LOG} cover texture failed (${e && e.message}); showing it with CSS`);
        renderer.setCover(null);
        showCssCover(url);
      }
    }
    palette = pal || fallbackPalette();
    paletteToUniform(palette, palU);
    dirty = true;
  }

  // ---------------------------------------------------------------- frame
  function simParams(lt) {
    return {
      aspect: cssW / Math.max(1, cssH), flow: S.flow, lead: 0.9, lyric: lt,
      textScale: motion.scale * kin.zoom, textOffX: motion.offX + kin.x, textOffY: motion.offY + kin.y,
      pivotX: kin.px, pivotY: kin.py,
    };
  }

  function fill(dt, lt) {
    const sceneOut = director.out;
    const halfLife = 0.15 + S.trailLength * 3.0;
    frame.particleCount = sim.write(pbuf, palette.colors, {
      dt, cam: director.cam, hueShift: sceneOut.hue * 0.8, lightGain: S.lightGain, lightSize: S.lightSize,
      decayHalfLife: halfLife, env,
    });
    for(let i=0;i<frame.particleCount;i++) {
      const j=i*STRIDE;
      pbuf[j]=(reading.left+pbuf[j]*reading.width)/cssW;
      pbuf[j+1]=(reading.top+pbuf[j+1]*reading.height)/cssH;
      pbuf[j+2]*=reading.width/cssW;
    }
    frame.dt = dt;
    frame.time = animT;
    frame.lyric = lt;
    frame.decayHalfLife = halfLife;
    frame.flow = S.flow;
    frame.trailZoom = 0.0008 * (0.5 + env.energy);
    frame.bass = env.bass; frame.mid = env.mid; frame.beat = env.beat; frame.energy = env.energy;
    frame.scene = sceneOut;
    frame.cam = director.cam;
    frame.textOffX = motion.offX + kin.x; frame.textOffY = motion.offY + kin.y;
    frame.tiltX = motion.tiltX; frame.tiltY = motion.tiltY;
    frame.textScale = motion.scale * kin.zoom;
    frame.zoomBoost = kin.boost;
    frame.pivotX = kin.px;
    frame.pivotY = 1 - kin.py; // shader y points up
    frame.acid = sceneOut.acid;
    frame.lyricFluid = S.lyricFluid;
    frame.lyricBlend = S.lyricBlend;
    frame.blob = sceneOut.blob;
    frame.bandMix = S.extrudeBands; // colour-banded extrusion (moji.dance-like)
    frame.shard = S.sparks;
    frame.ribbons = S.ribbons; // opacity of the ribbons / veins / rings
    frame.ribbonMatch = S.ribbonMatch ? 1 : 0; // 1 = they take the colour of the lights
    frame.extDirX = director.cam[0] * 0.7 + 0.35;
    frame.extDirY = director.cam[1] * 0.7 - 0.2;
    frame.extrude = 0.010 * S.extrusion * (1 + env.bass * 0.8);
    frame.depthLayers = S.depthLayers;
    frame.fit = S.fit === 'cover' ? 1 : 0;
    // opaque unless the cover is switched off (or is shown by CSS behind the canvas)
    frame.transparent = !S.showCover || cssCover;
    const host=hostSurfaceInk(theme(),ctx.getSurface());
    frame.hostLight=host.light;frame.hostInk=host.ink;
    frame.brightness = S.brightness;
    frame.halfCell = 7;
    frame.grain = S.grain;
    frame.bloom = 1;
    frame.trailGain = 1;
  }

  /**
   * Cocteau Dreams camera: every line settles in (0.95 -> 1) and then keeps zooming in (+10%) while it
   * is sung, with a small per-line parallax drift; the backdrop follows a little. Eased with
   * easeOutCubic and smoothed in time, so a line change never jumps.
   */
  function updateKinetics(dt, lt) {
    const L = current && current.line;
    let z = 1; let px = 0; let py = 0; let pvx = 0.5; let pvy = 0.5; let kPunch = 0; let wordC = null;
    if (L) {
      const dur = Math.max(0.5, L.endTime - L.startTime);
      const p = ctx.staticMode ? 1 : clamp((lt - L.startTime) / dur, 0, 1);
      const enter = easeOutCubic((lt - L.startTime + 0.25) / 0.7);
      // Gentle camera: a progressive zoom per line and an occasional dive into the sung word. The whole block
      // is kept in frame by safeFrame(), so nothing gets cropped (the old "camera violence" setting is gone).
      const h = Math.abs((Math.sin((curIndex + 1) * 12.9898) * 43758.5453) % 1);
      const punch = h < 0.2 && !ctx.staticMode ? Math.sin(Math.PI * p) ** 1.5 : 0;
      z = (0.95 + 0.05 * enter) * (1 + 0.10 * easeOutCubic(p)) * (1 + 0.55 * punch);
      px = Math.sin(curIndex * 2.399 + animT * 0.23) * 0.01 * (p - 0.5);
      py = Math.cos(curIndex * 1.7 + animT * 0.19) * 0.008 * (p - 0.5);
      if (punch > 0 && current.centers) {
        let a = 0;
        for (let i = 0; i < current.words.length; i++) if (current.words[i].startTime <= lt) a = i;
        const c = current.centers[a];
        if (c) { const k = clamp(punch * 2, 0, 1); pvx = 0.5 + (c[0] - 0.5) * k; pvy = 0.5 + (c[1] - 0.5) * k; kPunch = k; wordC = c; }
      }
      if (current.bbox) {
        // keep the dynamic layout inside the frame; in a close-up the sung word is pulled toward the centre
        const o = safeFrame({ bbox: current.bbox, scale: z * motion.scale, pivot: [pvx, pvy], off: [px, py], punch: kPunch, wordC });
        px = o[0]; py = o[1];
      }
    }
    const k = dt > 0 ? 7 : 0;
    kin.zoom = damp(kin.zoom, z, k, dt || 1);
    kin.x = damp(kin.x, px, k, dt || 1);
    kin.y = damp(kin.y, py, k, dt || 1);
    kin.px = damp(kin.px, pvx, 5, dt || 1);
    kin.py = damp(kin.py, pvy, 5, dt || 1);
    if (dt <= 0) { kin.zoom = z; kin.x = px; kin.y = py; kin.px = pvx; kin.py = pvy; }
    kin.boost = (Math.min(kin.zoom, 1.45) - 1) * 2.6;
  }

  function wordsStartedFraction(lt) {
    if (!current) return 0;
    const w = current.words;
    let n = 0;
    for (let i = 0; i < w.length; i++) if (w[i].startTime <= lt) n++;
    return n / Math.max(1, w.length);
  }

  function lyricTimeNow() {
    if (ctx.staticMode) {
      const i = ctx.staticLineIndex;
      const line = i != null && i >= 0 ? ctx.lines[i] : null;
      return line ? line.endTime + 0.01 : 0;
    }
    return ctx.lyricTime.get();
  }

  function warm(lt) {
    const h = 1 / 30;
    let tt = animT;
    for (let k = 0; k < 48; k++) {
      tt += h;
      sim.step(h, tt, env, simParams(lt));
      fill(h, lt);
      frame.time = tt;
      renderer.stepTrails(frame);
    }
  }

  function bail(reason) {
    if (failed) return;
    failed = true;
    log.error?.(`${LOG} ${reason}; switching to the Canvas2D fallback`);
    try { renderer.dispose(); } catch { /* ignore */ }
    root.remove();
    cssFallbackActive = fallbackMount(folium, container, ctx, shared, reason);
  }

  function render(stepDt, live) {
    animT += stepDt;
    const lt = lyricTimeNow();
    if (live && warmed && (lt < lastLt - 0.05 || lt - lastLt > 2.5)) {
      renderer.clearTrails();
      renderer.clearOutgoing();
      warm(lt);
    }
    lastLt = lt;
    const idx = ctx.staticMode && ctx.staticLineIndex != null ? ctx.staticLineIndex : ctx.getLineIndex();
    const lineChanged = idx !== curIndex;
    if (lineChanged) setLine(idx);

    if (stepDt > 0) {
      aIn.power = ctx.audio.getPower();
      aIn.bands = ctx.audio.getBands();
      env.update(aIn, stepDt, animT);
    }
    scene.opts.intensity = S.intensity;
    scene.opts.variation = S.variation;
    const m = scene.opts.mult;
    m.warp = S.fluid; m.half = S.halftone; m.meta = S.metaballs;
    director.update(stepDt, env, scene.opts, lineChanged && stepDt > 0, cssW / Math.max(1, cssH));
    motion.update(stepDt, animT, env, director.cam, S.soundMotion);
    updateKinetics(stepDt, lt);
    sim.step(stepDt, animT, env, simParams(lt));

    if (stepDt > 0 && renderer.maskOn[1]) out1 = Math.min(1, out1 + stepDt / 0.95);
    const showText = ctx.getDisplay().showText;
    fill(stepDt, lt);
    frame.mask0On = showText;
    frame.mask1On = showText && out1 < 1;
    frame.out0 = 0;
    frame.out1 = Math.pow(out1, 0.75); // eased: the leaving line clears quickly instead of lingering under the next one
    frame.glow0 = wordsStartedFraction(lt);
    frame.glow1 = 1;
    if (!warmed) { warmed = true; warm(lt); fill(stepDt, lt); }
    renderer.stepTrails(frame);
    renderer.composite(frame);
    canvas.dataset.rendererPainted = "true";
    if (wantBorder && S.showStats) { wantBorder = false; stats.border = renderer.borderStats(); }
  }

  function tick(ts) {
    if (disposed || failed || !cssW) return;
    if (renderer.lost) { bail('WebGL context lost'); return; }
    const dtRaw = lastTs ? clamp((ts - lastTs) / 1000, 0, 0.1) : 1 / 60;
    lastTs = ts;
    const paused = ctx.isPaused() || ctx.staticMode;
    if (paused && !dirty) return;
    const live = !paused;
    const t0 = win.performance ? win.performance.now() : 0;
    try {
      render(live ? Math.min(dtRaw, 0.05) : 0, live);
    } catch (e) {
      bail(`render error: ${e && e.message ? e.message : e}`);
      return;
    }
    dirty = false;
    if (live) { stats.frames++; stats.acc += dtRaw; stats.cpu += (win.performance ? win.performance.now() : 0) - t0; }
  }

  // ---------------------------------------------------------------- stats overlay (off by default)
  function updateStats() {
    // Cheap exit: no timer work, no border readback and no forced redraw while the overlay is off.
    if (failed) return;
    if (!S.showStats) { if (stats.el) { stats.el.remove(); stats.el = null; } return; }
    wantBorder = true; dirty = dirty || ctx.isPaused();
    if (!stats.el) {
      stats.el = doc.createElement('div');
      stats.el.style.cssText = 'position:absolute;left:8px;bottom:8px;padding:4px 8px;font:11px/1.4 monospace;color:#fff;background:rgba(0,0,0,.55);border-radius:4px;white-space:pre;pointer-events:none;';
      root.appendChild(stats.el);
    }
    if (stats.acc > 0) stats.fps = stats.frames / stats.acc;
    const mem = win.performance && win.performance.memory ? `${(win.performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB JS heap` : 'heap n/a';
    const i = renderer.info();
    stats.el.textContent = `Cocteau Dreams ${VERSION} · Folia ${folium.host?.folia ?? '?'}\n${stats.fps.toFixed(1)} fps  cpu ${(stats.frames ? stats.cpu / stats.frames : 0).toFixed(2)} ms/frame\n`
      + (stats.border ? `border luma ${stats.border.luma.toFixed(3)}  alpha ${stats.border.alpha.toFixed(3)}  cover ${S.showCover ? 'on' : 'off'}\n` : '')
      + `${sim.n} particles (${sim.glyphCount} on glyphs)  ${mem}\ncanvas ${i.canvas}  trail ${i.trail}\ncover ${i.cover}  scene #${director.index}\n${i.gpu}`;
    stats.frames = 0; stats.acc = 0; stats.cpu = 0;
  }

  // ---------------------------------------------------------------- wiring
  const offs = [];
  offs.push(ctx.onResize(({ width, height }) => { cssW = width; cssH = height; applySize(); }));
  offs.push(ctx.onFrame(tick));
  offs.push(ctx.onChange(() => {
    if (failed) return;
    const prev = S;
    S = readSettings(ctx.getSettings());
    if (S.particles !== prev.particles) {
      sim.alloc(S.particles);
      pbuf = new Float32Array(Math.max(1, sim.n) * STRIDE);
      frame.particles = pbuf;
      renderer.setParticleCapacity(sim.n);
      if (curIndex >= 0) sim.setTargets(current ? current.targets : null, current ? current.times : null, glyphBudget());
    }
    if (S.renderScale !== prev.renderScale || S.trailScale !== prev.trailScale) applySize();
    else if (S.textSize !== prev.textSize || S.particles !== prev.particles) rebuildCurrent();
    if (S.showStats !== prev.showStats) updateStats();
    if (S.showCover !== prev.showCover || S.fit !== prev.fit || S.brightness !== prev.brightness) applyCoverVisibility();
    lastCoverUrl === ((shared && shared.coverUrl) || ctx.getCoverUrl()) || reloadCover();
    dirty = true;
  }));
  let lastFontSignature = `${initialFontStack}|${initialFontWeight}`;
  {
    offs.push(ctx.onChange(() => {
      const th = theme();
      const stack = lyricFontStack(folium, th);
      const weight = lyricFontWeight(folium, th);
      const signature = `${stack}|${weight}`;
      if (signature !== lastFontSignature) {
        lastFontSignature = signature;
        loadLyricFont(doc, stack, weight).then(() => {
          if (!disposed) { rebuildCurrent(); dirty = true; }
        });
      }
      dirty = true;
    }));
  }
  if (shared && shared.on) offs.push(shared.on(() => reloadCover()));
  fontReady.then(() => { if (!disposed) { rebuildCurrent(); ctx.requestFrame?.(); } });
  offs.push(ctx.every(500, updateStats));
  applyCoverVisibility();
  reloadCover();

  return () => {
    disposed = true;
    offs.forEach((o) => { try { o && o(); } catch { /* ignore */ } });
    if (cssFallbackActive) { try { cssFallbackActive(); } catch { /* ignore */ } return; }
    if (!failed) { try { renderer.dispose(); } catch { /* ignore */ } }
    root.remove();
  };
}
