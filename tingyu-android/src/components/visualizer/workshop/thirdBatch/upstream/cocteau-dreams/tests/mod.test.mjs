import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,existsSync } from 'node:fs';
import activate from '../client.mjs';
import { SETTINGS, readSettings } from '../lib/settings.mjs';
import { extractPalette, fallbackPalette } from '../lib/palette.mjs';
import { layoutLine, placeLayout, sampleTargets, pickLayout, drawMask, safeFrame } from '../lib/layout.mjs';
import { ParticleSystem, STRIDE } from '../lib/sim.mjs';
import { AudioEnv, Director, SCENES } from '../lib/director.mjs';
import { FRAG_COMPOSITE, FRAG_ADVECT, VERT_POINT, FRAG_POINT, VERT_FULL, UNIFORMS } from '../lib/shaders.mjs';
import { lyricFontStack, lyricFontWeight } from '../lib/font.mjs';
import { CocteauRenderer } from '../lib/gl.mjs';
import { mountCocteau } from '../lib/mount.mjs';
import { mulberry32 } from '../lib/util.mjs';
import { makeDoc, makeCtx, makeFolium, tick } from './helpers.mjs';

const wait = (ms = 10) => new Promise((r) => setTimeout(r, ms));

test('registers exactly one visualizer (+2 optional commands) and touches nothing else', () => {
  const { folium, reg } = makeFolium();
  activate(folium);
  assert.equal(reg.visualizers.length, 1);
  const v = reg.visualizers[0];
  assert.equal(v.id, 'lyric');
  assert.equal(typeof v.mount, 'function');
  assert.ok(v.label.en);
  assert.deepEqual(v.hostLayers, { background: false, subtitles: true });
  assert.deepEqual(reg.commands.map((c) => c.id), ['pick-cover', 'clear-cover']);
  assert.deepEqual(Object.keys(folium.registries).sort(), ['commands', 'visualizers']);
});

test('manifest is valid for Folium 1', () => {
  const m = JSON.parse(readFileSync(new URL('../mod.json', import.meta.url)));
  assert.equal(m.folium, 1);
  assert.match(m.id, /^[a-z0-9][a-z0-9-]*$/);
  assert.match(m.version, /^\d+\.\d+\.\d+$/);
  assert.equal(m.client, 'client.mjs');
  assert.equal(typeof m.name, 'string');
});

test('settings schema is valid, defaults in range, readSettings clamps', () => {
  const keys = new Set();
  for (const s of SETTINGS) {
    assert.ok(!keys.has(s.key)); keys.add(s.key);
    assert.ok(['number', 'select', 'boolean'].includes(s.type));
    if (s.type === 'number') assert.ok(s.defaultValue >= s.min && s.defaultValue <= s.max, s.key);
    if (s.type === 'select') assert.ok(s.options.some((o) => o.value === s.defaultValue));
  }
  const r = readSettings({ preset: 'custom', particles: 1e9, grain: -5, fit: 'bogus' });
  assert.equal(r.particles, 60000); assert.equal(r.grain, 0); assert.equal(r.fit, 'cover');
  assert.equal(readSettings(undefined).depthLayers, 24);
});


test('palette: from pixels, and fallback for empty/black', () => {
  const w = 16, h = 16, d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const t = i / (w * h);
    d[i * 4] = 230; d[i * 4 + 1] = 90 + 120 * t; d[i * 4 + 2] = 150 + 90 * (1 - t); d[i * 4 + 3] = 255;
  }
  const p = extractPalette(d, w, h);
  assert.equal(p.isFallback, false); assert.equal(p.colors.length, 5);
  for (const c of p.colors) for (const v of c) assert.ok(v >= 0 && v <= 1);
  assert.equal(extractPalette(new Uint8ClampedArray(w * h * 4), w, h).isFallback, true);
  assert.equal(extractPalette(null, 0, 0).isFallback, true);
  assert.equal(fallbackPalette().colors.length, 5);
});

test('layout wraps, fits and keeps word indices', () => {
  const measure = (t, px) => t.length * px * 0.5;
  const toks = 'one two three four five six seven eight'.split(' ').map((t, i) => ({ text: t + ' ', idx: i }));
  const L = layoutLine(toks, { measure, maxWidth: 400, maxHeight: 300, basePx: 60 });
  assert.ok(L.lines.length >= 2);
  assert.ok(L.lines.every((l) => l.width <= 400.5));
  const idxs = L.lines.flatMap((l) => l.tokens.map((t) => t.idx));
  assert.deepEqual(idxs, [0, 1, 2, 3, 4, 5, 6, 7]);
  const placed = placeLayout(L, 800, 600);
  assert.ok(placed.every((l) => l.tokens.every((t) => t.x >= 0)));
  assert.deepEqual(layoutLine([], { measure, maxWidth: 1, maxHeight: 1, basePx: 10 }).lines, []);
  const tiny = layoutLine([{ text: 'x'.repeat(200), idx: 0 }], { measure, maxWidth: 100, maxHeight: 100, basePx: 50 });
  assert.equal(tiny.lines.length, 1); // terminates at min scale
});

test('target sampling recovers word index from antialiased edges', () => {
  const W = 8, H = 8, d = new Uint8ClampedArray(W * H * 4);
  for (let p = 0; p < W * H; p++) { d[p * 4] = 200; d[p * 4 + 1] = Math.round((200 * 5) / 255); }
  const t = sampleTargets(d, W, H, 10, mulberry32(1));
  assert.equal(t.count, 10); assert.ok([...t.w].every((w) => w === 5));
  assert.ok([...t.x].every((v) => v > 0 && v < 1));
});

test('glyph particles fly to their targets by the time the word is sung, then release', () => {
  const sim = new ParticleSystem(7); sim.alloc(600);
  const times = new Float32Array(512); times[0] = 2; times[1] = 3;
  const tg = { x: new Float32Array([0.3, 0.7]), y: new Float32Array([0.5, 0.5]), w: new Uint8Array([0, 0]), count: 2 };
  sim.setTargets(tg, times, 100);
  assert.equal(sim.glyphCount, 2);
  const env = { energy: 0.3, bass: 0.3, beat: 0, vocal: 0.3, treble: 0.2 };
  let t = 0;
  for (let k = 0; k < 360; k++) { t += 1 / 60; sim.step(1 / 60, t, env, { aspect: 1.7, flow: 1, lead: 0.9, lyric: t, textScale: 1, textOffX: 0, textOffY: 0 }); }
  for (let j = 0; j < 2; j++) {
    const i = sim.perm[j];
    assert.ok(Math.hypot(sim.x[i] - tg.x[j], sim.y[i] - tg.y[j]) < 0.02, 'settled on target');
  }
  sim.releaseAll();
  assert.equal(sim.glyphCount, 0);
  for (let i = 0; i < sim.n; i++) assert.ok(Number.isFinite(sim.x[i]) && Number.isFinite(sim.y[i]));
  const out = new Float32Array(sim.n * STRIDE);
  const pal = fallbackPalette().colors;
  assert.equal(sim.write(out, pal, { dt: 1 / 60, cam: [0, 0], hueShift: 0, lightGain: 1, lightSize: 1, decayHalfLife: 1.5, env }), 600);
  assert.ok(out.every(Number.isFinite));
});

test('simulation is deterministic per seed', () => {
  const a = new ParticleSystem(5); a.alloc(200); const b = new ParticleSystem(5); b.alloc(200);
  const env = { energy: 0.2, bass: 0.2, beat: 0, vocal: 0.2, treble: 0.1 };
  for (let k = 0; k < 50; k++) { a.step(1 / 60, k / 60, env, { flow: 1, lead: 1, lyric: 0, textScale: 1, textOffX: 0, textOffY: 0 }); b.step(1 / 60, k / 60, env, { flow: 1, lead: 1, lyric: 0, textScale: 1, textOffX: 0, textOffY: 0 }); }
  assert.deepEqual([...a.x], [...b.x]);
});

test('audio env: detects supplied bands and stays silent without analyser data', () => {
  const e = new AudioEnv(); let beats = 0; let prevBeat = 0;
  for (let k = 0; k < 600; k++) {
    const kick = k % 30 === 0 ? 0.95 : 0.2;
    e.update({ power: 0.5, bands: { bass: kick, lowMid: 0.2, mid: 0.2, vocal: 0.2, treble: 0.1 } }, 1 / 60, k / 60);
    if (e.beat > prevBeat + 0.3) beats++;
    prevBeat = e.beat;
  }
  assert.ok(beats >= 5, `beats=${beats}`);
  const s = new AudioEnv();
  for (let k = 0; k < 400; k++) s.update({ power: 0, bands: { bass: 0, lowMid: 0, mid: 0, vocal: 0, treble: 0 } }, 1 / 60, k / 60);
  assert.equal(s.bass,0);
  assert.equal(s.energy,0);
  assert.equal(s.beat,0);
});


test('shaders: uniforms consistent, basic sanity', () => {
  for (const src of [VERT_FULL, FRAG_ADVECT, VERT_POINT, FRAG_POINT, FRAG_COMPOSITE]) {
    assert.ok(src.startsWith('#version 300 es'));
    assert.equal((src.match(/\{/g) || []).length, (src.match(/\}/g) || []).length);
    assert.equal((src.match(/\(/g) || []).length, (src.match(/\)/g) || []).length);
  }
  assert.ok(UNIFORMS.composite.length > 40);
  // smoothstep(edge0 > edge1) is undefined in GLSL: refuse any literal descending pair
  for (const m of FRAG_COMPOSITE.matchAll(/smoothstep\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,/g)) assert.ok(parseFloat(m[1]) < parseFloat(m[2]), m[0]);
  for (const r of ['fixed', 'half', 'sample', 'input', 'output', 'filter', 'common', 'active']) {
    assert.ok(!new RegExp(`\\b(float|vec[234]|int)\\s+${r}\\b`).test(FRAG_COMPOSITE), `reserved ${r}`);
  }
});

test('renderer (stub GL): builds, renders a frame, sets every declared uniform, no unknown uniforms', () => {
  const { doc, gl } = makeDoc();
  const canvas = doc.createElement('canvas');
  const r = new CocteauRenderer(canvas, { maxParticles: 100 });
  r.resize(1280, 720, 1280, 0.6);
  const sim = new ParticleSystem(1); sim.alloc(100);
  const env = new AudioEnv(); const dir = new Director(1);
  const o = dir.update(0.016, env, { intensity: 1, variation: 0.5, mult: { warp: 1, half: 1, meta: 1 } }, false, 1.78);
  const buf = new Float32Array(100 * STRIDE);
  const n = sim.write(buf, fallbackPalette().colors, { dt: 0.016, cam: [0, 0], hueShift: 0, lightGain: 1, lightSize: 1, decayHalfLife: 1, env });
  const f = {
    particles: buf, particleCount: n, dt: 0.016, time: 1, lyric: 1, decayHalfLife: 1, flow: 1, trailZoom: 0.0008, bass: 0.2, mid: 0.2, beat: 0, energy: 0.2,
    scene: o, cam: [0, 0], textOffX: 0, textOffY: 0, tiltX: 0, tiltY: 0, textScale: 1, extDirX: 0.3, extDirY: -0.2, extrude: 0.01, depthLayers: 14,
    fit: 0, transparent: false, brightness: 1, halfCell: 7, grain: 0.7, bloom: 1, trailGain: 1, mask0On: true, mask1On: false, out0: 0, out1: 0, glow0: 0.5, glow1: 1,
    palette: new Float32Array(15), balls: dir.balls, ballCount: 10, ornPos: dir.ornPos,
  };
  r.pushMask(doc.createElement('canvas'), new Float32Array(512));
  r.render?.(f);
  r.stepTrails(f); r.composite(f);
  assert.equal(r.unknownUniforms.size, 0, [...r.unknownUniforms].join());
  const set = new Set(gl.calls.filter((c) => /^uniform/.test(c[0])).map((c) => c[1] && c[1].name));
  for (const set_ of ['advect', 'point', 'composite']) for (const u of UNIFORMS[set_]) assert.ok(set.has(u), `uniform never set: ${set_}.${u}`);
  assert.ok(gl.calls.some((c) => c[0] === 'drawArrays' && c[1] === 1)); // points drawn
  r.dispose();
});

test('mount renders the lyric line (mask text drawn) and animates frames', async () => {
  const { doc, texts } = makeDoc();
  const ctx = makeCtx(doc);
  const { folium } = makeFolium();
  const container = doc.createElement('div');
  const dispose = mountCocteau(folium, container, ctx, { coverUrl: null, on: () => () => {} });
  tick(ctx, 5);
  await wait();
  tick(ctx, 3);
  const drawn = texts.map((t) => t.t).join('|');
  assert.match(drawn, /Heaven/); assert.match(drawn, /Vegas/);
  dispose();
});

test('mount without a cover: generated backdrop, no throw, no failure log', async () => {
  const { doc } = makeDoc();
  const ctx = makeCtx(doc, { getCoverUrl: () => null });
  const { folium, logs } = makeFolium();
  const dispose = mountCocteau(folium, doc.createElement('div'), ctx, { coverUrl: null, on: () => () => {} });
  tick(ctx, 4); await wait(); tick(ctx, 2);
  assert.equal(logs.error.length, 0);
  dispose();
});

test('paused + static preview render once and then stay idle', async () => {
  const { doc, gl } = makeDoc();
  const ctx = makeCtx(doc, { staticMode: true, staticLineIndex: 1, isPaused: () => true });
  const { folium } = makeFolium();
  mountCocteau(folium, doc.createElement('div'), ctx, { coverUrl: null, on: () => () => {} });
  tick(ctx, 1); await wait(); tick(ctx, 2);
  const draws = () => gl.calls.filter((c) => c[0] === 'drawArrays').length;
  const before = draws(); for (let i = 0; i < 5; i++) ctx.frameFns.forEach((f) => f(2000 + i * 16));
  assert.ok(before > 0);
  assert.equal(draws(), before, 'no redraw while idle');
});

test('shader compile failure falls back to Canvas2D with an error log (lyrics still shown)', () => {
  const { doc } = makeDoc({ failCompile: true });
  const ctx = makeCtx(doc);
  const { folium, logs } = makeFolium();
  const container = doc.createElement('div');
  const dispose = mountCocteau(folium, container, ctx, { coverUrl: null, on: () => () => {} });
  assert.ok(logs.error.some((m) => /WebGL2 renderer failed/.test(m)));
  assert.ok(logs.warn.some((m) => /Canvas2D fallback/.test(m)));
  tick(ctx, 3);
  dispose();
});

test('no WebGL2 at all also falls back', () => {
  const { doc } = makeDoc();
  const orig = doc.createElement;
  doc.createElement = (t) => { const e = orig(t); if (t === 'canvas') { const gc = e.getContext; e.getContext = (k, o) => (k === 'webgl2' ? null : gc(k, o)); } return e; };
  const ctx = makeCtx(doc); const { folium, logs } = makeFolium();
  const d = mountCocteau(folium, doc.createElement('div'), ctx, { coverUrl: null, on: () => () => {} });
  assert.ok(logs.error.some((m) => /webgl2-unavailable/.test(m)));
  tick(ctx, 2); d();
});

test('CPU cost of the simulation (informational)', () => {
  for (const n of [7000, 30000, 60000]) {
    const sim = new ParticleSystem(1); sim.alloc(n);
    const out = new Float32Array(n * STRIDE); const env = { energy: 0.3, bass: 0.3, beat: 0, vocal: 0.3, treble: 0.2 };
    const pal = fallbackPalette().colors; const t0 = process.hrtime.bigint();
    for (let k = 0; k < 60; k++) { sim.step(1 / 60, k / 60, env, { flow: 1, lead: 1, lyric: 0, textScale: 1, textOffX: 0, textOffY: 0 }); sim.write(out, pal, { dt: 1 / 60, cam: [0, 0], hueShift: 0, lightGain: 1, lightSize: 1, decayHalfLife: 1, env }); }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 60;
    console.log(`  sim+write ${n} particles: ${ms.toFixed(2)} ms/frame (node ${process.version})`);
    assert.ok(Number.isFinite(ms));
  }
});

// ------------------------------------------------------------------ v1.1: criteria 1-5
import { spaceTokens } from '../lib/layout.mjs';

const uniformVals = (gl, name) => gl.calls.filter((c) => c[0] === 'uniform1f' && c[1] && c[1].name === name).map((c) => c[2]);
const settle = async (ctx) => { tick(ctx, 4); await wait(); tick(ctx, 3); };

test('C1 spacing: words without trailing spaces are separated, visible gaps survive layout', () => {
  const words = [{ text: 'Heaven' }, { text: 'or' }, { text: 'Las' }, { text: 'Vegas' }];
  const t = spaceTokens(words, 'Heaven or Las Vegas');
  assert.deepEqual(t.map((x) => x.text), ['Heaven ', 'or ', 'Las ', 'Vegas']);
  // already spaced / CJK / punctuation are left alone
  assert.deepEqual(spaceTokens([{ text: 'a ' }, { text: 'b' }], 'a b').map((x) => x.text), ['a ', 'b']);
  assert.deepEqual(spaceTokens([{ text: '天' }, { text: '堂' }], '天堂').map((x) => x.text), ['天', '堂']);
  assert.deepEqual(spaceTokens([{ text: 'hi' }, { text: ',' }, { text: 'you' }], null).map((x) => x.text), ['hi', ', ', 'you']);
  // a font whose space measures 0 still yields a gap of >= 0.24 em
  const measure = (s, px) => s.replace(/\s/g, '').length * px * 0.5;
  const L = layoutLine(t, { measure, maxWidth: 5000, maxHeight: 500, basePx: 50 });
  const tk = L.lines[0].tokens;
  for (let i = 0; i < tk.length - 1; i++) assert.ok(tk[i + 1].x - (tk[i].x + tk[i].w) >= 50 * 0.24 - 1e-6, `gap ${i}`);
});

test('C1 spacing: the WebGL2 mask draws words as separate, spaced runs; so does the 2D fallback', async () => {
  const { doc, texts } = makeDoc();
  const ctx = makeCtx(doc);
  ctx.lines[0].words = ['Heaven', 'or', 'Las', 'Vegas'].map((w, i) => ({ text: w, startTime: i, endTime: i + 1 }));
  const { folium } = makeFolium();
  mountCocteau(folium, doc.createElement('div'), ctx, { coverUrl: null, on: () => () => {} });
  await settle(ctx);
  const xs = texts.filter((t) => ['Heaven', 'or', 'Las', 'Vegas'].includes(t.t)).slice(0, 4).map((t) => t.x);
  assert.equal(xs.length, 4);
  for (let i = 0; i < 3; i++) assert.ok(xs[i + 1] - xs[i] > ('Heaven'.length * 0 + 40), 'distinct x positions');
  // fallback path
  const d2 = makeDoc({ failCompile: true });
  const c2 = makeCtx(d2.doc); c2.lines[0].words = ctx.lines[0].words;
  const cont = d2.doc.createElement('div');
  mountCocteau(makeFolium().folium, cont, c2, { coverUrl: null, on: () => () => {} });
  tick(c2, 2);
  const spans = [];
  (function walk(e) { if (e.tag === 'span') spans.push(e.textContent); (e.children || []).forEach(walk); })(cont);
  assert.deepEqual(spans.slice(0, 4), ['Heaven ', 'or ', 'Las ', 'Vegas']);
});

test('C2 cover ON (opt-in): opaque, cover present, ambient floor and visible-backdrop wiring', async () => {
  assert.equal(readSettings({}).showCover, false); // signature preset ships with the cover off
  const { doc, gl } = makeDoc();
  const ctx = makeCtx(doc, { getSettings: () => ({ showCover: true }) });
  const container = doc.createElement('div');
  mountCocteau(makeFolium().folium, container, ctx, { coverUrl: null, on: () => () => {} });
  await settle(ctx);
  assert.ok(uniformVals(gl, 'uTransparent').every((v) => v === 0), 'never transparent with cover on');
  assert.ok(uniformVals(gl, 'uHasCover').includes(1), 'cover texture is bound');
  assert.ok(uniformVals(gl, 'uBright').every((v) => v > 0.3));
  assert.notEqual(container.children[0].style.background, 'transparent');
  assert.match(FRAG_COMPOSITE, /col = max\(col, mix\(uPal\[0\], uPal\[1\], 0\.5\) \* 0\.55 \* 0\.22\)/);
});

test('C3 cover OFF: transparent output, transparent root, no backdrop; also in the 2D fallback', async () => {
  const { doc, gl } = makeDoc();
  const ctx = makeCtx(doc, { getSettings: () => ({ showCover: false }) });
  const container = doc.createElement('div');
  mountCocteau(makeFolium().folium, container, ctx, { coverUrl: null, on: () => () => {} });
  await settle(ctx);
  assert.ok(uniformVals(gl, 'uTransparent').length > 0 && uniformVals(gl, 'uTransparent').every((v) => v === 1));
  const root = container.children[0];
  assert.equal(root.style.background, 'transparent');
  assert.equal(root.children[0].style.display, 'none');
  const d2 = makeDoc({ failCompile: true });
  const c2 = makeCtx(d2.doc, { getSettings: () => ({ showCover: false }) });
  const cont2 = d2.doc.createElement('div');
  mountCocteau(makeFolium().folium, cont2, c2, { coverUrl: null, on: () => () => {} });
  assert.equal(cont2.children[cont2.children.length - 1].style.background, 'transparent');
  // the shader emits only light (no cover/blobs-over-black fill) when uTransparent is set
  assert.match(FRAG_COMPOSITE, /if \(uTransparent > 0\.5\) \{[\s\S]*?vec3 lights/);
});


test('C5 lyric scale/zoom changes frame to frame while a line is sung and stays within bounds', async () => {
  const { doc, gl } = makeDoc();
  const ctx = makeCtx(doc);
  mountCocteau(makeFolium().folium, doc.createElement('div'), ctx, { coverUrl: null, on: () => () => {} });
  ctx.resizeFns.forEach((f) => f({ width: 1280, height: 720 }));
  await wait();
  const scales = [];
  for (let k = 0; k < 120; k++) {
    ctx._t = 0 + k * 0.03; // line 0 spans 0..4 s
    ctx.frameFns.forEach((f) => f(1000 + k * 33));
    const v = uniformVals(gl, 'uTextScale'); scales.push(v[v.length - 1]);
  }
  assert.ok(new Set(scales.map((v) => v.toFixed(5))).size > 20, 'scale animates');
  assert.ok(Math.max(...scales) > scales[0], 'zooms in');
  assert.ok(Math.max(...scales) < 2.1 && Math.min(...scales) > 0.9, `bounds ${Math.min(...scales)}..${Math.max(...scales)}`);
});





test('lyric font follows the user global Font tab selection', () => {
  const folium = { theme: { resolveFontStack: (t) => `\"${t.fontFamily}\", sans-serif`, resolveFontWeight: (t, fallback) => t.fontWeight ?? fallback } };
  const theme = { fontFamily: 'Acidic', fontFamilyStack: ['Acidic', 'sans-serif'], fontWeight: 600 };
  assert.match(lyricFontStack(folium, theme), /Acidic/);
  assert.equal(lyricFontWeight(folium, theme), 600);
  assert.match(lyricFontStack({ theme: {} }, { fontStyle: 'serif' }), /Georgia/);
  assert.doesNotMatch(lyricFontStack({ theme: {} }, { fontStyle: 'serif' }), /Acidic/);
});

test('changing Folia Font tab rebuilds the live lyric mask with the newly selected family', async () => {
  const { doc, texts } = makeDoc();
  let theme = { fontFamily: 'Acidic', fontFamilyStack: ['Acidic', 'sans-serif'], fontWeight: 700 };
  let themeListener = null;
  const ctx = makeCtx(doc, {
    getTheme: () => theme,
  });
  const { folium } = makeFolium({ theme: {
    resolveFontStack: (t) => `\"${t.fontFamily}\", sans-serif`,
    resolveFontWeight: (t, fallback) => t.fontWeight ?? fallback,
  } });
  const dispose = mountCocteau(folium, doc.createElement('div'), ctx, { coverUrl: null, on: () => () => {} });
  tick(ctx, 2); await wait();
  assert.ok(texts.some((x) => /Acidic/.test(x.font)));
  theme = { fontFamily: 'Custom Display', fontFamilyStack: ['Custom Display', 'sans-serif'], fontWeight: 500 };
  ctx.changeFns.forEach((f) => f()); await wait(); tick(ctx, 2);
  assert.ok(texts.some((x) => /Custom Display/.test(x.font)));
  dispose();
});

test('lyric surface blends print, engraving, living pigment and cover sampling', () => {
  for (const k of ['Three material states', 'xerox ink', 'engraved relief', 'living pigment', 'coverLayer(clamp(pu', 'mycelial', 'fleck']) assert.ok(FRAG_COMPOSITE.includes(k), k);
});

test('Folium-2 safe: no ctx.subscribe anywhere in the mod', () => {
  for (const f of ['lib/mount.mjs', 'lib/fallback2d.mjs', 'client.mjs']) assert.ok(!/ctx\.subscribe/.test(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')), f);
});


test('leaving line drifts away from the next one; its dissolve is eased and fast', () => {
  assert.match(FRAG_COMPOSITE, /uvT1 = \(uvT - 0\.5\)/);
  const src = readFileSync(new URL('../lib/mount.mjs', import.meta.url), 'utf8');
  assert.match(src, /stepDt \/ 0\.95/); assert.match(src, /Math\.pow\(out1, 0\.75\)/);
});



test('layout variety: lines use different arrangements; 0 keeps the centred default', () => {
  const names = new Set(); let tilted = 0; let stacked = 0;
  for (let i = 0; i < 80; i++) { const l = pickLayout(i, 1); names.add(l.name); if (l.angle) tilted++; if (l.maxLines > 4) stacked++; }
  assert.ok(names.size >= 5, `kinds ${[...names]}`); assert.ok(tilted > 0 && stacked > 0);
  for (let i = 0; i < 40; i++) assert.equal(pickLayout(i, 0).name, 'center');
  assert.deepEqual(pickLayout(7, 0.6), pickLayout(7, 0.6)); // deterministic
  const measure = (s, px) => s.length * px * 0.5;
  const L = layoutLine([{ text: 'one ', idx: 0 }, { text: 'two', idx: 1 }], { measure, maxWidth: 2000, maxHeight: 500, basePx: 50 });
  const left = placeLayout(L, 1000, 600, { align: 'left', cy: 0.3, margin: 0.1 })[0].tokens[0].x;
  const right = placeLayout(L, 1000, 600, { align: 'right', margin: 0.1 })[0].tokens[1];
  assert.ok(Math.abs(left - 100) < 1e-6); assert.ok(Math.abs(right.x + right.w - 900) < 1e-6);
  const calls = []; const g = { setTransform() {}, fillRect() {}, translate: (...a) => calls.push(['t', ...a]), rotate: (a) => calls.push(['r', a]), fillText() {}, set font(v) {}, set fillStyle(v) {} };
  drawMask(g, [], { px: 10 }, 100, 100, () => '10px x', 0.05);
  assert.ok(calls.some((c) => c[0] === 'r' && c[1] === 0.05), 'mask is rotated for tilted layouts');
});




test('safe framing: the block never leaves the frame; close-ups pull the sung word toward the centre', () => {
  const inside = (bbox, scale, pivot, off) => [pivot[0] + (bbox[0] - pivot[0]) * scale + off[0], pivot[0] + (bbox[2] - pivot[0]) * scale + off[0]];
  // a left-aligned stack that, zoomed 1.6x about the centre, would spill past the left edge
  const bbox = [0.08, 0.2, 0.4, 0.8];
  const raw = inside(bbox, 1.6, [0.5, 0.5], [0, 0]);
  assert.ok(raw[0] < 0, `would clip (${raw[0]})`);
  const o = safeFrame({ bbox, scale: 1.6, pivot: [0.5, 0.5], off: [0, 0] });
  const [a, b] = inside(bbox, 1.6, [0.5, 0.5], o);
  assert.ok(a >= 0.04 - 1e-9 && b <= 0.96 + 1e-9, `inside ${a}..${b}`);
  // wider than the frame: centred, never lopsided
  const w = safeFrame({ bbox: [0.0, 0.3, 1.0, 0.7], scale: 1.5, pivot: [0.5, 0.5], off: [0.2, 0] });
  const [wa, wb] = inside([0, 0.3, 1, 0.7], 1.5, [0.5, 0.5], w);
  assert.ok(Math.abs((wa + wb) / 2 - 0.5) < 1e-9);
  // close-up on a word at x = 0.15: it moves toward the middle instead of drifting off
  const c = [0.15, 0.5];
  const p = safeFrame({ bbox, scale: 2.4, pivot: c, off: [0, 0], punch: 1, wordC: c });
  assert.ok(Math.abs((c[0] + p[0]) - (0.15 + 0.75 * 0.35)) < 1e-9, 'word travels 75% toward the centre');
  assert.deepEqual(safeFrame({ bbox: [0.3, 0.4, 0.7, 0.6], scale: 1, pivot: [0.5, 0.5], off: [0, 0] }), [0, 0]); // already fine: untouched
});


const mult = { warp: 1, half: 1, meta: 1 };

test('director varies scenes over time and keeps strong effects within budget', () => {
  const d = new Director(3); const env = new AudioEnv();
  const opts = { intensity: 1, variation: 1, mult };
  const seen = new Set(); let maxFx = 0;
  for (let k = 0; k < 60 * 240; k++) { const o = d.update(1 / 60, env, opts, k % 300 === 0, 1.78); seen.add(d.index); maxFx = Math.max(maxFx, o.half + o.meta); }
  assert.ok(seen.size >= 3, `scenes ${seen.size}`); assert.ok(maxFx <= 1.15 + 1e-6, `budget ${maxFx}`);
  const off = new Director(3);
  off.update(1, env, { intensity: 1, variation: 0, mult }, true, 1.78);
  assert.equal(off.sceneChanges, 0);
});

test('the negative is gone: no shader code, uniforms, director state, scenes or settings', () => {
  for (const k of ['uNeg', 'uInvLight', 'uMosh', 'asciiNegative', 'asciiGlyph', 'moshOffset', 'negM', 'inkA', 'datamosh', 'acidMaskS(np']) assert.ok(!FRAG_COMPOSITE.includes(k), `shader still has ${k}`);
  const dir = new Director(1); const o = dir.update(0.1, new AudioEnv(), { intensity: 1, variation: 1, mult }, true, 1.78);
  for (const k of ['neg', 'negPulse', 'invLight', 'mosh']) assert.ok(!(k in o), `director out.${k}`);
  assert.ok(!SCENES.some((s) => 'neg' in s || /negative/.test(s.name)));
  for (const k of ['negative', 'permaNegative', 'datamosh', 'cameraChaos', 'glyphMutation', 'hud']) assert.ok(!SETTINGS.some((s) => s.key === k), `setting ${k}`);
  for (const f of ['lib/mount.mjs', 'lib/sim.mjs', 'lib/gl.mjs']) assert.ok(!/invLight|permaNeg|\.mosh|cameraChaos/.test(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')), f);
});

test('shader additions present: acid dissolve with burning rim, ribbons, close-up pivot; mandalas gone', () => {
  for (const k of ['uAcid', 'uZoomBoost', 'lightVeil', 'biofilm', 'per-character stagger', 'float acidMask(', 'holes', 'uPivot', 'rimAcid', 'float htCover(']) assert.ok(FRAG_COMPOSITE.includes(k), k);
  assert.ok(!FRAG_COMPOSITE.includes('petalR'));
});

test('cover-off keeps the effects: living film, iris, metaball glow, halftone, grain', () => {
  const i = FRAG_COMPOSITE.indexOf('if (uTransparent > 0.5) {', FRAG_COMPOSITE.indexOf('vec3 glowCol'));
  const branch = FRAG_COMPOSITE.slice(i, FRAG_COMPOSITE.indexOf('} else {', i));
  for (const k of ['biofilm(q)', 'spectralIris(q)', 'uBalls', 'halftoneCol(', 'grainN(']) assert.ok(branch.includes(k), k);
});

test('no glitch on the letters; fluid, cover fusion and the new settings are in', () => {
  for (const k of ['tearGate', 'tearWave', 'chromatic smear']) assert.ok(!FRAG_COMPOSITE.includes(k), `removed ${k}`);
  for (const k of ['lyricFlow(uvT)', 'uLyricFluid', 'uLyricBlend', 'fuseText(col, t0)']) assert.ok(FRAG_COMPOSITE.includes(k), k);
  for (const k of ['lyricFluid', 'lyricBlend', 'layoutVariety', 'ribbons', 'ribbonMatch']) assert.ok(SETTINGS.some((s) => s.key === k), k);
});

test('halftone is a colour transition (no overlay)', () => {
  assert.ok(!FRAG_COMPOSITE.includes('halftone, patchy'));
  assert.ok(FRAG_COMPOSITE.includes('htCover(tf, fc, 0.5)'));
});

test('ribbons: opacity scales every ribbon layer; the colour toggle ties them to the lights', () => {
  assert.equal(SETTINGS.find((s) => s.key === 'ribbons').defaultValue, 0.15);
  assert.equal(SETTINGS.find((s) => s.key === 'ribbonMatch').defaultValue, true);
  const fn = (name) => { const i = FRAG_COMPOSITE.indexOf(`vec3 ${name}(vec2 q) {`); return FRAG_COMPOSITE.slice(i, FRAG_COMPOSITE.indexOf('\n}\n', i)); };
  for (const n of ['biofilm', 'spectralIris', 'lightVeil']) { assert.ok(fn(n).includes('uRibbon'), `${n} * uRibbon`); assert.ok(fn(n).includes('uRibbonMatch') && fn(n).includes('lightTint('), `${n} colour match`); }
  const src = readFileSync(new URL('../lib/mount.mjs', import.meta.url), 'utf8');
  assert.match(src, /frame\.ribbons = S\.ribbons/); assert.match(src, /frame\.ribbonMatch = S\.ribbonMatch \? 1 : 0/);
});

test('appearance: the old smooth dissolve overlaps the acid-brush one slightly', () => {
  assert.ok(FRAG_COMPOSITE.includes('float emOld = smoothstep(0.0, 1.0, rev * 1.35'));
  assert.ok(FRAG_COMPOSITE.includes('em = mix(em, max(em, emOld), 0.4);'));
});

test('intro dots stay in the middle even when line layouts vary', async () => {
  let idx = 0; while (pickLayout(idx, 1).name === 'center') idx++;
  const { doc, texts } = makeDoc();
  const ctx = makeCtx(doc, { getSettings: () => ({ layoutVariety: 1 }) });
  const dots = { fullText: '\u25cf \u25cf \u25cf', startTime: 0, endTime: 4, renderHints: { renderEndTime: 4 }, words: ['\u25cf ', '\u25cf ', '\u25cf'].map((w, i) => ({ text: w, startTime: i, endTime: i + 1 })) };
  ctx.lines = Array.from({ length: idx + 1 }, () => dots); ctx._idx = idx;
  mountCocteau(makeFolium().folium, doc.createElement('div'), ctx, { coverUrl: null, on: () => () => {} });
  tick(ctx, 4); await wait(); tick(ctx, 3);
  const ys = texts.filter((x) => x.t === '\u25cf').map((x) => x.y);
  assert.ok(ys.length >= 3);
  for (const y of ys) assert.ok(Math.abs(y - 270) < 60, `dot baseline ${y} (centre = 270)`);
});




test('moji-style extrusion and sparks: colour bands with outlines, capsule shards, cheap early-outs', () => {
  for (const k of ['uBandMix', 'uShard', 'vec4 shardLayer(', 'cel outlines', 'sh.rgb + col * (1.0 - sh.a)', 'sh.rgb + lights * (1.0 - sh.a)']) assert.ok(FRAG_COMPOSITE.includes(k), k);
  const fn = FRAG_COMPOSITE.slice(FRAG_COMPOSITE.indexOf('vec4 shardLayer('));
  assert.ok(fn.indexOf('return vec4(0.0);') < fn.indexOf('texture(mk'), 'most pixels leave before any texture fetch');
  for (const k of ['extrudeBands', 'sparks']) assert.ok(SETTINGS.some((s) => s.key === k), k);
  const src = readFileSync(new URL('../lib/mount.mjs', import.meta.url), 'utf8');
  assert.match(src, /frame\.bandMix = S\.extrudeBands/); assert.match(src, /frame\.shard = S\.sparks/);
  assert.ok(FRAG_COMPOSITE.includes('if (uRibbon > 0.004) col += biofilm(q) * bioGate;'), 'ribbons skip their noise when hidden');
});


import { PRESETS } from '../lib/settings.mjs';

test('presets: Soft / Normal / Intense / Custom, first in the form, Normal by default, Intense = the author configuration', () => {
  assert.equal(SETTINGS[0].key, 'preset');
  assert.deepEqual(SETTINGS[0].options.map((o) => o.value), ['soft', 'normal', 'intense', 'custom']);
  assert.equal(readSettings({}).preset, 'normal');
  assert.deepEqual(Object.keys(PRESETS), ['soft', 'normal', 'intense']);
  const keys = Object.keys(PRESETS.normal);
  for (const p of Object.values(PRESETS)) assert.deepEqual(Object.keys(p), keys, 'same keys in every preset');
  for (const k of keys) {
    const d = SETTINGS.find((s) => s.key === k);
    assert.ok(d, k);
    if (d.type === 'boolean') { assert.equal(d.defaultValue, PRESETS.normal[k]); continue; }
    for (const [n, p] of Object.entries(PRESETS)) assert.ok(p[k] >= d.min && p[k] <= d.max, `${n}.${k} in range`);
    assert.equal(d.defaultValue, PRESETS.normal[k], `slider default of ${k} = Normal`);
  }
  // Intense is the author's own configuration
  const I = readSettings({ preset: 'intense' });
  for (const [k, v] of Object.entries({ particles: 1000, lightSize: 2.5, lightGain: 1.7, trailLength: 1, flow: 2, textSize: 1.6, lyricFluid: 2, lyricBlend: 1, layoutVariety: 1, depthLayers: 64, extrusion: 2, soundMotion: 2, intensity: 2, variation: 1, grain: 0.35, halftone: 0.25, metaballs: 0.1, fluid: 2, renderScale: 0.6, trailScale: 0.35, sparks: 2 })) assert.equal(I[k], v, k);
  // intensity ordering: soft < normal < intense where it matters
  for (const k of ['intensity', 'extrusion', 'depthLayers', 'lyricFluid', 'sparks', 'flow']) assert.ok(PRESETS.soft[k] < PRESETS.normal[k] && PRESETS.normal[k] < PRESETS.intense[k], k);
  // presets override the sliders; Custom does not; the cover settings are never part of a preset
  assert.equal(readSettings({ preset: 'soft', intensity: 2, showCover: true, fit: 'cover', brightness: 1.2 }).intensity, PRESETS.soft.intensity);
  const C = readSettings({ preset: 'custom', intensity: 1.7, showCover: true, fit: 'cover', brightness: 1.2 });
  assert.equal(C.intensity, 1.7); assert.equal(C.showCover, true); assert.equal(C.fit, 'cover'); assert.equal(C.brightness, 1.2);
  const S2 = readSettings({ preset: 'intense', showCover: true, fit: 'cover', brightness: 1.2 });
  assert.equal(S2.showCover, true); assert.equal(S2.fit, 'cover'); assert.equal(S2.brightness, 1.2);
  assert.equal(readSettings({ preset: 'nonsense' }).preset, 'normal');
});

test('no cover art by default (unchecked); fill-screen fit by default', () => {
  assert.equal(SETTINGS.find((s) => s.key === 'showCover').defaultValue, false);
  assert.equal(readSettings({}).showCover, false);
  assert.equal(readSettings({}).fit, 'cover');
});

test('Heavitas is gone: the lyric font is the Folia Font tab font only', () => {
  const { folium } = makeFolium({ theme: { resolveFontStack: () => 'Inter, sans-serif', resolveFontWeight: () => 700 } });
  assert.equal(lyricFontStack(folium, {}), 'Inter, sans-serif');
  assert.ok(!SETTINGS.some((s) => s.key === 'font'));
  for (const f of ['lib/font.mjs', 'lib/mount.mjs', 'lib/settings.mjs']) assert.ok(!/heavitas/i.test(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/Heavitas is gone[^\n]*/g, '').replace(/[^\n]*Heavitas[^\n]*removed[^\n]*/gi, '')), f);
});


test('release identity: Cocteau Dreams 1.0.2 by kisu-nitai, with description', () => {
  const m = JSON.parse(readFileSync(new URL('../mod.json', import.meta.url), 'utf8'));
  assert.deepEqual([m.id, m.name, m.version, m.author, m.preview], ['cocteau-dreams', 'Cocteau Dreams', '1.0.2', 'kisu-nitai', 'preview.jpg']);
  for (const k of ['Intense', 'Heavitas', 'Heaven or Las Vegas', 'Cocteau Twins']) assert.ok(m.description.includes(k), k);
  assert.ok(m.description.length < 700);
  const { folium, reg } = makeFolium(); activate(folium);
  assert.equal(reg.visualizers[0].label.en, 'Cocteau Dreams');
  assert.ok(reg.commands.every((c) => /^Cocteau Dreams:/.test(c.label.en) && /Show cover/.test(c.description.en)));
});
// The reviewed port omits upstream demo imagery; no remote fetch is needed to test rendering.
test('optional upstream preview asset', {skip:!existsSync(new URL('../preview.jpg',import.meta.url))},()=>{
  assert.ok(readFileSync(new URL('../preview.jpg',import.meta.url)).length>1000);
});
test('no ornament layer, setting, preset key or uniform remains', () => {
  assert.ok(!SETTINGS.some((s) => s.key === 'ornaments'));
  for (const p of Object.values(PRESETS)) assert.ok(!('ornaments' in p));
  assert.ok(!/uOrn|inkOrn/.test(FRAG_COMPOSITE));
  for (const f of ['lib/director.mjs', 'lib/gl.mjs', 'lib/mount.mjs', 'lib/shaders.mjs', 'lib/settings.mjs']) assert.ok(!/ornament|uOrn|\.orn\b|ornPos/i.test(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')), f);
});
test('cover commands have a real consumer: the chosen image replaces the song cover', async () => {
  const { folium, reg } = makeFolium();
  folium.ui = { pickFile: async () => ({ url: 'blob:picked', name: 'x.png' }), restoreFile: async () => null };
  activate(folium);
  const { doc } = makeDoc(); const made = []; const orig = doc.createElement;
  doc.createElement = (tag) => { const e = orig(tag); if (tag === 'img') made.push(e); return e; };
  reg.visualizers[0].mount(doc.createElement('div'), makeCtx(doc));
  await reg.commands.find((c) => c.id === 'pick-cover').run();
  assert.ok(made.some((i) => i.src === 'blob:picked'));
});

test('every preset shares the same ribbon, halftone and metaball values', () => {
  for (const preset of ['soft', 'normal', 'intense']) {
    const r = readSettings({ preset, ribbonMatch: false, halftone: 1 });
    assert.deepEqual([r.ribbons, r.ribbonMatch, r.halftone, r.metaballs], [0.15, true, 0.25, 0.1], preset);
  }
});

import { VERSION } from '../lib/mount.mjs';
test('stats overlay shows the version from the manifest', () => {
  assert.equal(VERSION, JSON.parse(readFileSync(new URL('../mod.json', import.meta.url), 'utf8')).version);
  assert.match(readFileSync(new URL('../lib/mount.mjs', import.meta.url), 'utf8'), /Cocteau Dreams \$\{VERSION\}/);
});

test('stats show mod and Folia versions; license is MIT', async () => {
  const { folium } = makeFolium(); folium.host = { folia: '9.9.9' };
  const { doc } = makeDoc(); const made = []; const orig = doc.createElement;
  doc.createElement = (tag) => { const e = orig(tag); made.push(e); return e; };
  const ctx = makeCtx(doc, { getSettings: () => ({ showStats: true }) });
  ctx.every = (ms, fn) => { fn(); return () => {}; };
  mountCocteau(folium, doc.createElement('div'), ctx);
  await wait(); tick(ctx, 3);
  assert.ok(made.some((e) => /Cocteau Dreams 1\.0\.2 · Folia 9\.9\.9/.test(e.textContent || '')));
  assert.match(readFileSync(new URL('../LICENSE', import.meta.url), 'utf8'), /^MIT License[\s\S]*kisu-nitai/);
});

// Stand-in for the host's file grants and data file; it survives a "restart" (a new activate()).
function coverHost() {
  const data = new Map(); const grants = new Set(); const released = []; const picks = [];
  const handle = (id) => ({ url: `blob:${id}`, name: `${id}.png`, grantId: id });
  const boot = () => {
    const { folium, reg, logs } = makeFolium();
    folium.storage = { get: async (k) => data.get(k), set: async (k, v) => { data.set(k, v); }, delete: async (k) => { data.delete(k); } };
    folium.ui = {
      pickFile: async () => { const id = picks.shift(); if (!id) return null; grants.add(id); return handle(id); },
      restoreFile: async (id) => (grants.has(id) ? handle(id) : null),
      releaseFile: async (id) => { released.push(id); grants.delete(id); },
    };
    activate(folium);
    const run = (id) => reg.commands.find((c) => c.id === id).run();
    return { folium, reg, logs, pick: () => run('pick-cover'), clear: () => run('clear-cover') };
  };
  return { data, grants, released, picks, boot };
}

test('cover grants: A, cancel, B, restart, clear release each replaced grant exactly once', async () => {
  const host = coverHost();
  let app = host.boot();
  host.picks.push('A'); await app.pick();
  assert.deepEqual(host.released, []);
  await app.pick(); // cancelled
  assert.equal(host.data.get('coverGrant'), 'A'); assert.deepEqual(host.released, []);
  host.picks.push('B'); await app.pick();
  assert.deepEqual(host.released, ['A']);
  app = host.boot(); await wait();
  assert.equal(host.data.get('coverGrant'), 'B'); assert.deepEqual(host.released, ['A']);
  await app.clear();
  assert.deepEqual(host.released, ['A', 'B']);
  await app.clear(); host.boot(); await wait();
  assert.deepEqual(host.released, ['A', 'B']);
  assert.equal(host.grants.size, 0); assert.equal(host.data.size, 0);
});

test('cover grants: a failed save releases only the new grant', async () => {
  const host = coverHost(); const app = host.boot();
  host.picks.push('A'); await app.pick();
  app.folium.storage.set = async () => { throw new Error('disk'); };
  host.picks.push('B'); await assert.rejects(app.pick(), /disk/);
  assert.deepEqual(host.released, ['B']); assert.deepEqual([...host.grants], ['A']);
  assert.equal(host.data.get('coverGrant'), 'A');
});

test('cover grants: clearing during a slow startup restore wins; stale ids and release errors are handled', async () => {
  const host = coverHost();
  host.data.set('coverGrant', 'A'); host.grants.add('A');
  let app = host.boot();
  await app.clear(); await wait();
  assert.deepEqual(host.released, ['A']); assert.equal(host.data.size, 0);
  host.data.set('coverGrant', 'gone'); host.boot(); await wait();
  assert.equal(host.data.size, 0);
  app = host.boot();
  host.picks.push('C'); await app.pick();
  app.folium.ui.releaseFile = async () => { throw new Error('ipc'); };
  await app.clear();
  assert.equal(host.data.size, 0); assert.ok(app.logs.warn.some((m) => /release/.test(m)));
});
