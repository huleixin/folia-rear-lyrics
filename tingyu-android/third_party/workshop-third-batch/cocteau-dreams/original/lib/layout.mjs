// Lyric line layout (pure: the caller supplies a `measure(text, px)` function) and sampling of
// glyph pixels into particle targets.
import { clamp } from './util.mjs';

const trimEnd = (s) => s.replace(/\s+$/, '');
const trimStart = (s) => s.replace(/^\s+/, '');

function wrap(tokens, measure, px, maxWidth) {
  const lines = [];
  let cur = { tokens: [], width: 0 };
  const close = () => {
    const last = cur.tokens[cur.tokens.length - 1];
    cur.width = last ? last.x + last.w : 0;
    lines.push(cur);
    cur = { tokens: [], width: 0, adv: 0 };
  };
  cur.adv = 0;
  for (const tk of tokens) {
    let text = tk.text;
    if (!cur.tokens.length) text = trimStart(text);
    if (!text.length) continue;
    const visible = trimEnd(text);
    const w = measure(visible, px);
    if (cur.tokens.length && cur.adv + w > maxWidth) {
      close();
      text = trimStart(text);
      if (!text.length) continue;
    }
    const vis = trimEnd(text);
    cur.tokens.push({ text: vis, idx: tk.idx, x: cur.adv, w: measure(vis, px) });
    // explicit, visible gap after a word that carries trailing whitespace (some fonts measure a space as ~0)
    const advance = measure(text, px);
    const hasGap = text.length > vis.length;
    cur.adv += hasGap ? Math.max(advance, measure(vis, px) + px * 0.24) : advance;
  }
  if (cur.tokens.length) close();
  return lines;
}

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const NO_SPACE_BEFORE = /^[,.;:!?)\]}\u2026\u2019\u201d%]/;
const NO_SPACE_AFTER = /[(\[{\u2018\u201c]$/;

/**
 * Hosts often hand over words without their trailing space ("Heaven","or","Las"), which glues the
 * line together. If the words already add up to the line text, nothing changes; otherwise a space is
 * added after each Latin-style word that has none.
 * @param words [{ text }]  @param fullText the line's text (optional)
 * @returns [{ text, idx }]
 */
export function spaceTokens(words, fullText) {
  const base = words.map((w, i) => ({ text: String(w.text ?? ''), idx: i }));
  if (fullText && /\s/.test(fullText) && base.map((t) => t.text).join('') === fullText) return base;
  for (let i = 0; i < base.length - 1; i++) {
    const a = base[i].text;
    const b = base[i + 1].text;
    if (!a || !b || /\s$/.test(a) || /^\s/.test(b)) continue;
    if (CJK.test(a.slice(-1)) || CJK.test(b[0])) continue;
    if (NO_SPACE_BEFORE.test(b) || NO_SPACE_AFTER.test(a)) continue;
    base[i].text = `${a} `;
  }
  return base;
}

/**
 * @param tokensIn [{ text, idx }] words in order (idx = word number, used by the shader to look up timings)
 * @param opts { measure, maxWidth, maxHeight, basePx, maxLines?, minScale?, lineHeight? }
 * @returns { px, lines: [{ width, tokens: [{ text, idx, x, w }] }], lineHeight }
 */
export function layoutLine(tokensIn, opts) {
  const { measure, maxWidth, maxHeight, basePx, maxLines = 4, minScale = 0.35, lineHeight = 1.22 } = opts;
  const tokens = tokensIn
    .map((t, i) => ({ text: String(t.text ?? ''), idx: Math.min(255, t.idx ?? i) }))
    .filter((t) => t.text.length > 0);
  if (!tokens.length) return { px: basePx, lines: [], lineHeight };
  let px = basePx;
  for (;;) {
    const lines = wrap(tokens, measure, px, maxWidth);
    const fits = lines.length <= maxLines
      && lines.length * px * lineHeight <= maxHeight
      && lines.every((l) => l.width <= maxWidth + 0.5);
    if (fits || px <= basePx * minScale + 1e-6) return { px, lines, lineHeight };
    px = Math.max(basePx * minScale, px * 0.92);
  }
}

/** Absolute positions in a W x H canvas, block centred on (W/2, H*centerY). */
export function placeLayout(layout, W, H, o = 0.5) {
  const opt = typeof o === 'number' ? { cy: o } : (o || {});
  const cy = opt.cy ?? 0.5;
  const total = layout.lines.length * layout.px * layout.lineHeight;
  const top = H * cy - total / 2;
  return layout.lines.map((line, i) => {
    const baseline = top + i * layout.px * layout.lineHeight + layout.px * 0.86;
    const margin = W * (opt.margin ?? 0.08);
    const left = opt.align === 'left' ? margin + i * (opt.indent ?? 0) * W
      : opt.align === 'right' ? W - margin - line.width
        : (W - line.width) / 2;
    return {
      baseline,
      tokens: line.tokens.map((t) => ({ text: t.text, idx: t.idx, x: left + t.x, w: t.w })),
    };
  });
}

/**
 * Per-line layout that never repeats one arrangement: alignment, vertical position, stacked
 * word-per-line blocks, stairs and tilt. Deterministic per line index; `variety` (0..1) is how often a
 * line leaves the centred default.
 */
export function pickLayout(index, variety) {
  const h = (n) => { const x = Math.sin((index + 1) * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
  const base = { name: 'center', align: 'center', cy: 0.5, angle: 0, scale: 1, width: 0.78, height: 0.55, maxLines: 4, indent: 0, margin: 0.08 };
  const v = clamp(variety, 0, 1);
  if (v <= 0 || h(1) > v) return base;
  const kinds = ['left-top', 'right-bottom', 'stack', 'stack-left', 'tilt', 'stair', 'low', 'high'];
  const k = kinds[Math.floor(h(2) * kinds.length) % kinds.length];
  const o = { ...base, name: k };
  if (k === 'left-top') { o.align = 'left'; o.cy = 0.3; }
  else if (k === 'right-bottom') { o.align = 'right'; o.cy = 0.7; }
  else if (k === 'stack') { o.width = 0.34; o.height = 0.8; o.maxLines = 8; o.scale = 1.3; }
  else if (k === 'stack-left') { o.align = 'left'; o.width = 0.36; o.height = 0.8; o.maxLines = 8; o.scale = 1.25; }
  else if (k === 'tilt') o.angle = (h(3) < 0.5 ? -1 : 1) * (0.035 + 0.06 * h(4));
  else if (k === 'stair') { o.align = 'left'; o.indent = 0.07; o.cy = 0.42; }
  else if (k === 'low') o.cy = 0.72;
  else if (k === 'high') o.cy = 0.28;
  if (k !== 'tilt' && h(5) < 0.25 * v) o.angle = (h(6) < 0.5 ? -1 : 1) * 0.04;
  return o;
}

/** Draws the mask: R = coverage, G = word index (so the shader knows when each pixel's word is sung). */
export function drawMask(g, placed, layout, W, H, fontCss, angle = 0) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  if (angle) { g.translate(W / 2, H / 2); g.rotate(angle); g.translate(-W / 2, -H / 2); }
  g.font = fontCss(layout.px);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  for (const line of placed) {
    for (const t of line.tokens) {
      g.fillStyle = `rgb(255,${clamp(t.idx, 0, 255)},0)`;
      g.fillText(t.text, t.x, line.baseline);
    }
  }
}

/**
 * Samples up to `maxPoints` glyph pixels as particle targets, in 0..1 top-left coordinates.
 * Edge pixels are antialiased (G scaled by R), so the word index is G / R.
 */
export function sampleTargets(rgba, W, H, maxPoints, rng) {
  const hits = [];
  for (let i = 0, p = 0; p < W * H; p++, i += 4) {
    if (rgba[i] > 140) hits.push(p);
  }
  const count = Math.min(hits.length, Math.max(0, maxPoints | 0));
  for (let i = 0; i < count; i++) {
    const j = i + Math.floor(rng() * (hits.length - i));
    const t = hits[i];
    hits[i] = hits[j];
    hits[j] = t;
  }
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const w = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const p = hits[i];
    const px = p % W;
    const py = (p - px) / W;
    x[i] = (px + 0.5) / W;
    y[i] = (py + 0.5) / H;
    const o = p * 4;
    w[i] = clamp(Math.round((rgba[o + 1] / Math.max(1, rgba[o])) * 255), 0, 255);
  }
  return { x, y, w, count };
}

/**
 * Camera safe-framing. The lyric block is transformed as  pos = pivot + (m - pivot) * scale + off  (uv, top-left).
 * Returns the offset [ox, oy] that keeps the whole block inside the frame (or centres it when it is wider than
 * the frame). During a close-up (`punch` 0..1) the sung word instead travels toward the centre, so a dive into a
 * word never drifts the line off-screen. Pure, so it is unit-tested.
 */
export function safeFrame({ bbox, scale, pivot, off, punch = 0, wordC = null, margin = 0.04 }) {
  const fit = (lo, hi, P, o) => {
    const a = P + (lo - P) * scale + o;
    const b = P + (hi - P) * scale + o;
    if (b - a > 1 - 2 * margin) return o + (0.5 - (a + b) / 2);
    if (a < margin) return o + (margin - a);
    if (b > 1 - margin) return o - (b - (1 - margin));
    return o;
  };
  let fx = fit(bbox[0], bbox[2], pivot[0], off[0]);
  let fy = fit(bbox[1], bbox[3], pivot[1], off[1]);
  if (punch > 0 && wordC) {
    const tx = wordC[0] + (0.5 - wordC[0]) * 0.75 * punch - pivot[0] - (wordC[0] - pivot[0]) * scale;
    const ty = wordC[1] + (0.5 - wordC[1]) * 0.75 * punch - pivot[1] - (wordC[1] - pivot[1]) * scale;
    fx += (tx - fx) * punch;
    fy += (ty - fy) * punch;
  }
  return [fx, fy];
}
