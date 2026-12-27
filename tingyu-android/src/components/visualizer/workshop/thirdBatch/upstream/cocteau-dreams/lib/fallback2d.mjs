import {readingBounds,placeReadingLayer} from '../../../readingSurface.mjs';
// Cocteau Dreams Canvas2D / DOM fallback, used only when WebGL2 is unavailable, a shader fails to
// compile or the GPU context is lost. The cover is still the backdrop, soft lights still leave
// trails and the lyrics still condense word by word, just without the shader effects.
import { clamp, smoothstep } from './util.mjs';
import { fallbackPalette } from './palette.mjs';
import { spaceTokens } from './layout.mjs';
import { loadLyricFont, lyricFontStack, lyricFontWeight } from './font.mjs';
import {hostSurfaceInk} from './surface.mjs';

export function mountFallback2D(folium, container, ctx, shared, reason) {
  const doc = container.ownerDocument || document;
  const getFont = () => {
    const th = ctx.getTheme?.() || {};
    const stack = lyricFontStack(folium, th);
    const weight = lyricFontWeight(folium, th);
    return { stack, weight };
  };
  const initialFont = getFont();
  loadLyricFont(doc, initialFont.stack, initialFont.weight);
  folium.log?.warn?.(`cocteau-dreams: using the Canvas2D fallback (${reason})`);
  const root = doc.createElement('div');
  root.dataset.workshopCocteauFallback='true';
  root.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:#0b0714;';
  const blur = doc.createElement('div');
  blur.style.cssText = 'position:absolute;inset:-6%;background-size:cover;background-position:center;filter:blur(28px) brightness(.8) saturate(1.1);';
  const img = doc.createElement('img');
  img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;';
  const cv = doc.createElement('canvas');
  cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
  const text = doc.createElement('div');
  text.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:0 8%;text-align:center;line-height:1.25;color:#fff3ec;';
  [blur, img, cv, text].forEach((e) => root.appendChild(e));
  container.appendChild(root);

  const pal = fallbackPalette().colors.map((c) => c.map((v) => Math.round(v * 255)));
  const g = cv.getContext('2d');
  let W = 1; let H = 1;
  const lights = Array.from({ length: 70 }, (_, i) => ({
    x: Math.random(), y: Math.random(), vx: 0, vy: 0, r: 2 + Math.random() * 14, c: pal[i % pal.length], ph: Math.random() * 6.28,
  }));
  let spans = [];
  let renderedIndex = -2;
  let coverUrl = null;

  const coverOn = () => ctx.getSettings().showCover !== false;
  const applyCover = () => {
    const on = coverOn(); // off = fully transparent: host background / alpha export shows through
    root.style.background = on ? '#0b0714' : 'transparent';
    blur.style.display = on ? '' : 'none';
    img.style.display = on && coverUrl ? '' : 'none';
  };
  const setCover = () => {
    const url = shared?.coverUrl ?? ctx.getCoverUrl();
    if (url === coverUrl) return;
    coverUrl = url;
    if (url) { img.src = url; blur.style.backgroundImage = `url("${String(url).replace(/"/g, '%22')}")`; img.style.display = ''; } else { img.removeAttribute('src'); blur.style.backgroundImage = 'none'; img.style.display = 'none'; }
    applyCover(); // a newly picked image must respect "Show cover" off
  };
  const buildLine = (index) => {
    renderedIndex = index;
    text.replaceChildren();
    spans = [];
    const line = index >= 0 ? ctx.lines[index] : null;
    if (!line) return;
    const theme = ctx.getTheme?.() || {};
    const face = getFont();
    const words = line.words?.length ? line.words : [{ text: line.fullText, startTime: line.startTime, endTime: line.endTime }];
    const spaced = spaceTokens(words, line.fullText); // keep visible gaps between words
    const box = doc.createElement('div');
    box.style.cssText = `font-family:${face.stack};font-weight:${face.weight};font-size:${Math.round(Math.min(56, readingBounds(ctx,W,H).height*.085) * ctx.getDisplay().lyricsFontScale)}px;`;
    for (const [i, w] of words.entries()) {
      const s = doc.createElement('span');
      s.textContent = spaced[i].text;
      s.style.cssText = 'white-space:pre-wrap;display:inline;';
      box.appendChild(s);
      spans.push({ s, start: w.startTime, end: w.endTime });
    }
    text.appendChild(box);
  };
  const paintText = (t) => {
    const host=hostSurfaceInk(ctx.getTheme?.(),ctx.getSurface?.());
    text.style.color=!coverOn()&&host.light?`rgb(${host.ink.map(v=>Math.round(v*255)).join(' ')})`:'#fff3ec';
    const idx = ctx.staticMode && ctx.staticLineIndex != null ? ctx.staticLineIndex : ctx.getLineIndex();
    if (idx !== renderedIndex) buildLine(idx);
    const showText = ctx.getDisplay().showText;
    for (const { s, start } of spans) {
      const p = showText ? smoothstep(start - 0.1, start + 0.4, ctx.staticMode ? 1e9 : t) : 0;
      s.style.opacity = String(p);
      s.style.filter = `blur(${((1 - p) * 6).toFixed(2)}px)`;
      s.style.textShadow = `0 0 ${10 + 14 * p}px rgba(${pal[3][0]},${pal[3][1]},${pal[3][2]},.7)`;
    }
  };
  const draw = (dt, t) => {
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = 'rgba(0,0,0,0.06)';
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    for (const l of lights) {
      l.vx += (Math.sin(l.y * 6 + t * 0.3 + l.ph) * 0.02 - l.vx) * 0.03;
      l.vy += (Math.cos(l.x * 6 - t * 0.25 + l.ph) * 0.02 - l.vy) * 0.03;
      l.x += l.vx * dt; l.y += l.vy * dt;
      if (l.x < -0.1 || l.x > 1.1 || l.y < -0.1 || l.y > 1.1) { l.x = Math.random(); l.y = Math.random(); }
      const rad = l.r * (W / 1280);
      const grad = g.createRadialGradient(l.x * W, l.y * H, 0, l.x * W, l.y * H, rad);
      grad.addColorStop(0, `rgba(${l.c[0]},${l.c[1]},${l.c[2]},0.5)`);
      grad.addColorStop(1, `rgba(${l.c[0]},${l.c[1]},${l.c[2]},0)`);
      g.fillStyle = grad;
      g.fillRect(l.x * W - rad, l.y * H - rad, rad * 2, rad * 2);
    }
  };

  let t = 0; let last = 0;
  const offs = [
    ctx.onResize(({ width, height }) => { W = cv.width = Math.max(2, Math.floor(width)); H = cv.height = Math.max(2, Math.floor(height)); placeReadingLayer(text,readingBounds(ctx,W,H)); renderedIndex=-2; }),
    ctx.onFrame((ts) => {
      const dt = last ? clamp((ts - last) / 1000, 0, 0.05) : 0.016;
      last = ts;
      const paused = ctx.isPaused() || ctx.staticMode;
      if (!paused) { t += dt; draw(dt, t); }
      paintText(ctx.lyricTime.get());
    }),
    ctx.onChange(() => { setCover(); applyCover(); paintText(ctx.lyricTime.get()); }),
    ctx.onChange?.(() => { renderedIndex = -2; const f = getFont(); loadLyricFont(doc, f.stack, f.weight).then(() => paintText(ctx.lyricTime.get())); }),
    shared?.on?.(setCover),
  ];
  setCover();
  applyCover();
  paintText(ctx.lyricTime.get());
  return () => { offs.forEach((o) => { try { o?.(); } catch { /* ignore */ } }); root.remove(); };
}
