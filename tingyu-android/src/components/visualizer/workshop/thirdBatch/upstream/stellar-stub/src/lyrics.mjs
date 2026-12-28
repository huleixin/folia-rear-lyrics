import { clamp, progress } from './timeline.mjs';

function smooth(t) {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
}

function div(parent, style) {
  const node = document.createElement('div');
  node.style.cssText = `position:absolute;box-sizing:border-box;${style}`;
  parent.append(node);
  return node;
}

// Range preserves kerning, ligatures, punctuation and the browser's actual line breaks.
function measure(base, row, width, lineHeight) {
  const bounds = base.getBoundingClientRect();
  const scale = width / bounds.width;
  const range = document.createRange();
  function fragments(from, to) {
    range.setStart(base.firstChild, from);
    range.setEnd(base.firstChild, to);
    return Array.from(range.getClientRects()).filter(r => r.width > 0).map(r => ({
      x: (r.left - bounds.left) * scale, width: r.width * scale,
      y: Math.floor(((r.top + r.bottom) / 2 - bounds.top) * scale / lineHeight) * lineHeight,
    }));
  }
  return {
    height: bounds.height * scale,
    lines: fragments(0, row.line.fullText.length),
    words: row.units.map(u => fragments(u.from, u.to)),
    fragments,
  };
}

function position(parts, fraction) {
  let left = fraction * parts.reduce((sum, r) => sum + r.width, 0);
  for (const part of parts) {
    if (left <= part.width || part === parts.at(-1)) return { ...part, tip: part.x + Math.min(left, part.width) };
    left -= part.width;
  }
}

// Choose a real word boundary in the shaped line, never an arbitrary code unit.
// Line-only lyrics use segmentation for layout only, not to invent word timing.
const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter(undefined,{granularity:'word'}):null;
function divide(metrics, text, w) {
  const row = metrics.lines[0];
  if (row.width > w * 0.59 || row.width < w * 0.18) return;
  const cuts = metrics.words.length ? metrics.words.slice(1).map(parts => parts[0]?.x)
    : (segmenter?Array.from(segmenter.segment(text)):[]).filter(s => s.isWordLike && s.index)
      .map(s => metrics.fragments(s.index, text.length)[0]?.x);
  const target = row.x + row.width * 0.46;
  return cuts.filter(x => x > row.x && x < row.x + row.width && x - row.x <= w * 0.235 && row.x + row.width - x <= w * 0.35)
    .sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
}

// Keep the head at the origin. Only the tail stretches, without resizing the head or triggering layout.
function trailTail(head, color) {
  return div(head, `right:0;top:0;width:100px;height:1px;z-index:-1;transform-origin:right;background:linear-gradient(90deg,transparent,${color});`);
}

function phrase(box, echo) {
  const moving = echo ? 'inset:0;' : 'inset:0;will-change:transform;';
  const group = div(box, moving);
  group.className = 'stellar-phrase';
  const line = div(group, 'position:relative;');
  const base = div(line, 'position:relative;color:var(--ink);');
  const sung = div(line, 'inset:0;color:var(--gold);text-shadow:0 0 .16em color-mix(in srgb,var(--gold) 32%,transparent);');
  const voice = div(group, moving);
  const focus = div(voice, 'inset:0;color:var(--ink);');
  const glow = div(voice, 'inset:0;color:var(--gold);text-shadow:0 0 .22em color-mix(in srgb,var(--gold) 52%,transparent);');
  const comet = div(group, 'top:0;left:0;width:0;height:1px;');
  const dot = div(comet, 'top:50%;right:0;border-radius:50%;background:var(--gold);box-shadow:0 0 9px 2px var(--gold);translate:50% -50%;');
  const flare = div(dot, 'inset:-100% -185%;background:var(--ink);clip-path:polygon(0 50%,44% 43%,50% 0,56% 43%,100% 50%,56% 57%,50% 100%,44% 57%);');
  for (const node of [sung, voice, comet]) node.setAttribute('aria-hidden', 'true');
  function reset(text, scale) {
    group.style.transform = 'none';
    group.style.clipPath = 'none';
    dot.style.width = dot.style.height = `${Math.max(5, 9 * scale)}px`;
    for (const node of [base, sung, focus, glow]) node.textContent = text;
  }
  return { group, line, base, sung, voice, glow, comet, flare, tail: trailTail(comet, 'var(--gold)'), reset };
}

// The old line gets its own clock, not extra time on the sung line or the ticket.
function departure(row, next) {
  if (!row) return;
  const gap = next ? next.start - row.end : Infinity;
  const hold = row.rapid ? 0 : Math.min(0.38, gap * 0.45);
  const span = Math.min(row.rapid ? 0.42 : 1.55 + Math.min(0.45, gap * 0.45), (next?.end ?? Infinity) - row.end - hold);
  if (span <= 0) return;
  return { current: row, next, rapid: row.rapid, elapsed: row.end - row.start, hold, span };
}

function createCredits(root, song) {
  const title = song?.title?.trim(), artist = song?.artist?.trim();
  if (!title && !artist) return null;
  const box = div(root, 'display:none;left:50%;width:80%;text-align:center;color:var(--ink);line-height:1.25;overflow-wrap:anywhere;text-wrap:balance;');
  box.className = 'stellar-credits';
  const heading = div(box, 'position:relative;letter-spacing:.04em;');
  heading.textContent = title || artist;
  const line = div(box, 'position:relative;width:46%;margin:.36em auto;height:1px;background:linear-gradient(90deg,transparent,var(--gold) 45% 55%,transparent);');
  div(line, 'left:50%;top:50%;width:.18em;aspect-ratio:1;transform:translate(-50%,-50%) rotate(45deg);background:var(--gold);box-shadow:0 0 .25em var(--gold);');
  if (artist && title) {
    const name = div(box, 'position:relative;color:var(--gold);font-size:.48em;font-weight:500;letter-spacing:.12em;');
    name.textContent = artist;
  }
  return {
    layout(size) {
      box.style.top = size.narrow ? '48%' : '45.5%';
      const length = Math.max(heading.textContent.length, (artist?.length ?? 0) / 2);
      box.style.fontSize = `${Math.min(86 * size.scale, size.height * 0.09) * Math.min(1, Math.sqrt(22 / length))}px`;
    },
    paint(progress) {
      const reveal = smooth((progress - 0.6) / 0.24);
      box.style.display = reveal ? 'block' : 'none';
      if (!reveal) return;
      box.style.opacity = String(reveal);
      box.style.transform = `translate(-50%,-50%) translateY(${0.4 * (1 - reveal)}em) scale(${0.93 + 0.07 * reveal})`;
    },
  };
}

export function createLyrics(root, rows, song) {
  const echo = createLayer(root, true), live = createLayer(root, false);
  const credits = createCredits(root, song);
  let previous, crowded, showText;
  function layout(frame, size, display, preview, still) {
    showText = display.showText;
    credits?.layout(size);
    previous = !still && showText && departure(rows[frame.count - 1], rows[frame.count]);
    const old = echo.layout(previous || {}, size, display, false, still);
    const previewStart = frame.current?.start ?? rows[frame.count - 1]?.start ?? 0;
    const area = live.layout(frame, size, display, preview, still, previewStart);
    crowded = frame.current && (old.multiline || area.multiline || (old.split && !area.split));
    return area;
  }
  function paint(frame, t, fx, still) {
    if (previous) {
      const age = t - previous.current.end;
      const exit = Math.max(clamp((age - previous.hold) / previous.span), smooth(fx.finale / 0.6));
      echo.box.style.visibility = exit < 1 ? 'visible' : 'hidden';
      // Keep the text moving as it clears a wrapped line, then let the sparks finish their arc.
      const clearance = crowded ? smooth(frame.elapsed / 0.6) : 0;
      if (exit < 1) echo.paint(previous, previous.current.end, fx, false, exit, clearance);
    }
    live.paint(frame, t, fx, still);
    credits?.paint(showText ? fx.finale : 0);
  }
  return { layout, paint };
}

function createLayer(root, echo) {
  const box = div(root, 'white-space:pre-wrap;overflow-wrap:anywhere;text-wrap:pretty;text-align:left;');
  box.className = echo ? 'stellar-echo' : 'stellar-current';
  if (echo) box.setAttribute('aria-hidden', 'true');
  const first = phrase(box, echo), second = phrase(box, echo);
  second.group.setAttribute('aria-hidden', 'true');
  const upcoming = echo ? null : div(root, 'color:var(--silver);white-space:pre;width:max-content;line-height:1.24;');
  if (upcoming) upcoming.className = 'stellar-upcoming';
  const sparks = echo ? Array.from({ length: 12 }, (_, i) => {
    const trail = div(box, `left:0;top:0;width:0;height:1px;color:var(--${i % 3 ? 'gold' : 'silver'});`);
    trail.className = 'stellar-spark';
    div(trail, `right:0;top:50%;translate:50% -50%;width:${i % 3 ? 0.16 : 0.24}em;aspect-ratio:1;background:currentColor;clip-path:polygon(0 50%,40% 40%,50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%);`);
    return { spark: trail, tail: trailTail(trail, 'currentColor') };
  }) : [];
  let metrics, lineHeight, advance, waiting, boarding, lanes, cut, horizon, handoff;

  function layout(frame, size, display, preview, still, previewStart = 0) {
    const { current, next } = frame;
    const { width: w, height: h, narrow, scale } = size;
    const font = Math.max(9,Math.min(76 * scale * display.lyricsFontScale, h*.18));
    lineHeight = font * 1.24;
    const gap = 14 * scale;
    let left = w * (narrow ? 0.08 : 0.21);
    let width = w * (narrow ? 0.84 : 0.68);
    Object.assign(box.style, { width: `${width}px`, left: `${left}px`, fontSize: `${font}px`, lineHeight: `${lineHeight}px` });
    box.style.display = current && display.showText ? 'block' : 'none';
    if (upcoming) upcoming.style.display = 'none';
    metrics = null;
    waiting = boarding = null;
    const text = current && display.showText ? current.line.fullText : '';
    first.reset(text, scale);
    if (text && first.base.offsetWidth && first.base.firstChild) metrics = measure(first.base, current, width, lineHeight);
    const expanded = !narrow && metrics?.height > h * 0.66;
    if (expanded) {
      left = w * 0.08;
      width = w * 0.84;
      Object.assign(box.style, { width: `${width}px`, left: `${left}px` });
      metrics = measure(first.base, current, width, lineHeight);
    }
    const height = metrics?.height ?? lineHeight;
    const multiline = height > lineHeight * 1.1;
    const row = metrics?.lines[0];
    const fly = !still && !frame.rapid && metrics?.lines.length === 1 && !multiline;
    cut = fly && !narrow ? divide(metrics, text, w) : undefined;
    const split = cut !== undefined;
    const top = Math.max(h * 0.035, Math.min(h * (split ? 0.49 : narrow ? 0.42 : 0.385) - lineHeight / 2, h * 0.57 - height - gap));
    box.style.top = `${top}px`;
    box.style.height = `${height}px`;
    advance = multiline ? -lineHeight * 0.06 : gap;
    second.reset(split ? text : '', scale);
    second.group.style.display = split ? 'block' : 'none';
    if (split) {
      // Clip two copies of the same shaping, preserving every timing offset.
      first.group.style.clipPath = `inset(-1em calc(100% - ${cut}px) -1em -1em)`;
      second.group.style.clipPath = `inset(-1em -1em -1em ${cut}px)`;
      lanes = [
        { ...first, side: -1, x: w * 0.445 - left - cut, y: 0 },
        { ...second, side: 1, x: w * 0.555 - left - cut, y: h * 0.052 },
      ];
    } else {
      const center = row && !multiline ? Math.max(0, w * 0.5 - left - row.x - row.width / 2) : 0;
      lanes = [{ ...first, side: 0, x: center, y: 0 }];
    }
    for (const lane of lanes) {
      lane.group.style.transformOrigin = `${split ? cut : (row?.width ?? width) / 2}px 50%`;
      lane.drift = fly ? Math.min(w * 0.023, font * 0.7) : 0;
    }
    handoff = fly && next ? 1 - clamp((next.start - current.end) / 0.5) : 0;
    if (echo) {
      horizon = { x: w / 2 - left, y: h * (narrow ? 0.56 : 0.455) - top - height / 2,
        arc: Math.min(top * 0.64, lineHeight * 1.65, narrow ? h * 0.085 : Infinity) };
      for (const lane of lanes) {
        const origin = lane.side ? cut : (row?.width ?? width) / 2;
        lane.toCenter = horizon.x - origin - lane.x;
      }
    }
    // The preview and both halves of the live line share one unscaled text run and boarding pose.
    // Compute it from the score, not from the previous DOM frame (seeks can start mid-flight).
    const previewY = h * (narrow ? 0.54 : 0.665);
    const limit = w * (narrow ? 0.84 : 0.59);
    function platform(songRow) {
      const side = narrow ? 0 : songRow.index % 2 ? 1 : -1;
      return { side, x: w * (0.5 + side * 0.19), y: previewY - lineHeight * 0.38 };
    }
    if (upcoming && preview && display.showText && next && !next.line.fullText.includes('\n')) {
      upcoming.textContent = next.line.fullText;
      Object.assign(upcoming.style, { display: 'block', fontSize: `${font}px` });
      if (upcoming.offsetWidth <= limit) {
        waiting = platform(next);
        upcoming.style.left = `${waiting.x}px`;
        upcoming.style.top = `${previewY}px`;
        waiting.since = previewStart;
      } else upcoming.style.display = 'none';
    }
    if (preview && !still && row && !multiline && row.width <= limit && current.start > 0 && !text.includes('\n')) {
      boarding = platform(current);
      for (const lane of lanes) {
        const origin = split ? cut : row.width / 2;
        lane.startX = boarding.x - left - origin + (origin - row.x - row.width / 2) * 0.56;
        lane.startY = boarding.y - top - height / 2;
      }
    }
    const pad = 24 * scale;
    return {
      x: left - pad, y: Math.min(top - pad, h * 0.32), right: left + width + pad,
      bottom: Math.max(h * 0.6, (waiting ? previewY + lineHeight * 0.28 : top + height + gap) + pad),
      // Reserve a stable strip below the horizontal ticket for departing lyrics.
      ticketSpace: expanded ? 0 : narrow ? Math.min(top - pad, h * 0.26) : h,
      split, multiline,
    };
  }

  function paint(frame, t, fx, still, exit = 0, clearance = 0) {
    const move = !still && !frame.rapid;
    const enter = !echo && !still && frame.current
      ? 1 - smooth(frame.elapsed / Math.min(0.56, (frame.current.end - frame.current.start) * 0.42)) : 0;
    const liftOff = handoff ? handoff * smooth(1 - (frame.current.end - t) / 0.48) : 0;
    if (waiting) {
      const span = Math.max(0.01, frame.next.start - waiting.since);
      const slide = still ? 1 : smooth((t - waiting.since) / Math.min(0.72, span * 0.55));
      const approach = still ? 0 : smooth(1 - (frame.next.start - t) / Math.min(0.52, span * 0.45));
      const offset = (1 - slide) * 0.66 - approach * 0.38;
      upcoming.style.transform = `translate(-50%,-50%) translate(${waiting.side * (1 - slide) * 1.25}em,${offset * lineHeight}px) scale(${0.52 + 0.04 * approach})`;
      upcoming.style.opacity = String(slide * (0.73 + 0.27 * approach) * (1 - fx.charge * 0.7 * (1 - approach)));
      upcoming.style.color = `color-mix(in srgb,var(--ink) ${approach * 100}%,var(--silver))`;
    }
    if (!metrics?.lines.length || !frame.current) return;
    const { unit, fraction } = progress(frame.current, t);
    const parts = metrics.words[unit];
    const timed = !!parts?.length;
    const p = position(timed ? parts : metrics.lines, fraction);
    if(!p)return;
    const y = p.y, bottom = y + lineHeight;
    const tip = `${p.tip}px`;
    const beat = move && fraction < 1 ? Math.sin(Math.PI * fraction) ** 2 : 0;
    const duration = timed ? frame.current.units[unit].end - frame.current.units[unit].start : 0;
    const lift = timed && parts.length === 1 && metrics.lines.length === 1 ? beat * clamp(duration / 0.35) : 0;
    const phase = move ? clamp(frame.elapsed / (frame.current.end - frame.current.start)) : 0;
    const cursor = timed ? p.x : p.tip;
    const flight = Math.max(exit, clearance * 0.75);
    const depth = flight * flight * (2 - flight);
    const arc = echo ? horizon.arc * Math.sin(Math.PI * flight) : 0;
    const fade = Math.max(clearance, smooth((exit - 0.2) / 0.8));
    for (const lane of lanes) {
      const { group, line, sung, voice, glow, comet, flare, tail, side, drift } = lane;
      const active = !side || (side < 0 ? cursor < cut : cursor >= cut);
      const x = lane.x + side * drift * (1 - phase) + (echo ? lane.toCenter * depth : 0);
      const sway = Math.sin(fx.travel * 1.6 + side);
      const rise = drift * (phase + 0.32 * sway) + lineHeight * 0.62 * liftOff;
      const yOffset = (lane.y - rise) * (1 - depth) + (echo ? horizon.y * depth - arc * (1 - side * 0.1) : 0);
      const tilt = side * (sway * 0.85 - exit * 7) * (1 - enter);
      const scale = (drift ? 1 - phase * 0.046 : 1) * (1 - depth * 0.96);
      const tx = boarding ? x + (lane.startX - x) * enter : x;
      const ty = boarding ? yOffset + (lane.startY - yOffset) * enter : yOffset + lineHeight * 0.55 * enter;
      const zoom = scale + ((boarding ? 0.56 : 0.94) - scale) * enter;
      group.style.transform = `translate(${tx}px,${ty}px) rotate(${tilt}deg) scale(${zoom})`;
      group.style.opacity = String((boarding ? 1 : Math.max(.32,1-enter)) * (1-fade));
      sung.style.clipPath = metrics.lines.length === 1
        ? `inset(0 calc(100% - ${tip}) 0 0)`
        : `polygon(0 0,100% 0,100% ${y}px,${tip} ${y}px,${tip} ${bottom}px,0 ${bottom}px)`;
      voice.style.display = lift && active ? 'block' : 'none';
      if (lift && active) {
        const a = `${p.x}px`, b = `${p.x + p.width}px`;
        line.style.clipPath = `polygon(0 0,${a} 0,${a} 100%,${b} 100%,${b} 0,100% 0,100% 100%,0 100%)`;
        voice.style.clipPath = `inset(0 calc(100% - ${b}) 0 ${a})`;
        voice.style.transform = `translateY(${-lift * 0.12}em) skewX(${-lift * 3}deg)`;
        glow.style.clipPath = sung.style.clipPath;
      } else line.style.clipPath = 'none';
      comet.style.display = active ? 'block' : 'none';
      if (active) {
        comet.style.opacity = String((1 - smooth(exit * 3)) * (1 - enter));
        flare.style.transform = `scale(${0.8 + beat * 0.5 + fx.light * 0.25})`;
        tail.style.transform = `scaleX(${p.tip / 100})`;
        comet.style.transform = `translate(${tip},${bottom + advance}px)`;
      }
    }
    // Star fragments follow staggered arcs back to the railway's vanishing point.
    for (let i = 0; i < sparks.length; i++) {
      const { spark, tail } = sparks[i];
      const u = clamp((exit - 0.16 - (i * 7 % 12) * 0.026) / 0.55);
      const intensity = Math.sin(Math.PI * u);
      spark.style.opacity = String(intensity);
      if (!u || u === 1) continue;
      const lane = lanes[i % lanes.length];
      const row = metrics.lines[0];
      const from = lane.side > 0 ? cut : row.x;
      const to = lane.side < 0 ? cut : row.x + row.width;
      const dx = lane.x + from + (to - from) * ((i * 5 % 12 + 0.5) / 12) - horizon.x;
      const dy = lane.y - horizon.y - horizon.arc * (0.65 + (i % 5) * 0.12);
      const x = horizon.x + dx * (1 - u);
      const y = horizon.y + lineHeight / 2 + dy * (1 - u) - intensity * horizon.arc * 0.46;
      const angle = Math.atan2(-dy - Math.cos(Math.PI * u) * Math.PI * horizon.arc * 0.46, -dx);
      tail.style.transform = `scaleX(${lineHeight * (0.26 + intensity * 0.52) / 100})`;
      spark.style.transform = `translate(${x}px,${y}px) rotate(${angle}rad)`;
    }
  }
  return { layout, paint, box };
}
