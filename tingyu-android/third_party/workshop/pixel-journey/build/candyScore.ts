import { findRefrains, type Refrain, type Mark } from './candyPhrasing';
import type { LumiereSongInput } from './lyricStage';

type Line = LumiereSongInput['lines'][number];
export const clamp = (x: number) => Math.max(0, Math.min(1, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export function ease(t: number) {
  const x = clamp(t);
  return x * x * x * (10 + x * (-15 + 6 * x));
}

// One shared timeline for the lyric planes, camera and decorations. No accumulated
// animation state: a seek, a late lyric download and normal playback agree.
export function score(song: LumiereSongInput) {
  const lines: Line[] = [];
  const cover = (timeMs: number, durationMs: number): Line => ({
    text: song.title.trim() || '♫',
    translation: song.artist,
    timeMs,
    durationMs,
    words: [],
  });
  const source = song.lines
    .filter((l) => l.text.trim() && Number.isFinite(l.timeMs))
    .sort((a, b) => a.timeMs - b.timeMs);
  if (!source.length || source[0].timeMs > 1700) lines.push(cover(0, source[0]?.timeMs || song.durationMs || 5000));
  for (const line of source) {
    const prev = lines.at(-1);
    if (prev && line.timeMs - prev.timeMs < 80) {
      lines[lines.length - 1] = {
        ...prev,
        text: prev.text + '  ' + line.text,
        translation: [prev.translation, line.translation].filter(Boolean).join('  '),
        words: [...prev.words, ...line.words],
      };
      continue;
    }
    const lastWord = prev?.words.at(-1);
    const end = prev && (lastWord && lastWord.endMs > prev.timeMs ? lastWord.endMs : prev.timeMs + prev.durationMs);
    if (prev && end && prev.durationMs > 0 && line.timeMs - end > 5500)
      lines.push(cover(end + 400, line.timeMs - end - 400));
    lines.push(line);
  }
  return lines;
}

const parts = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export const split = (text: string) => Array.from(parts.segment(text), (s) => s.segment);
const latin = /^(?:[\p{Script=Latin}\p{N}'’\-]\p{M}*)+$/u;

export function syllables(line: Line) {
  const chars = split(line.text.trim());
  const timings = line.words.flatMap((w) => {
    const letters = split(w.text).filter((c) => c.trim());
    const span = Math.max(1, w.endMs - w.startMs);
    return letters.map((c, i) => ({
      c,
      time: w.startMs + (span * i) / letters.length,
      onset: w.startMs,
      end: w.endMs,
    }));
  });
  const duration = Math.max(200, line.durationMs || 3000);
  const tokens: {
    text: string;
    time: number;
    gap: boolean;
    onset: number;
    end: number;
    offset: number;
    timed: boolean;
    repeat?: Refrain;
  }[] = [];
  let offset = 0;
  let cursor = 0,
    gap = false;
  chars.forEach((c, i) => {
    const start = offset;
    offset += c.length;
    if (!c.trim()) {
      gap = true;
      return;
    }
    // Ignore extra punctuation without losing the rest of the word timings.
    const j = timings.slice(cursor, cursor + 4).findIndex((t) => t.c === c);
    const time = j < 0 ? line.timeMs + (duration * i) / chars.length : timings[cursor + j].time;
    const cue = j < 0 ? null : timings[cursor + j];
    if (j >= 0) cursor += j + 1;
    const prev = tokens.at(-1);
    if (prev && !gap && latin.test(c) && latin.test(prev.text)) {
      prev.text += c;
      prev.end = Math.max(prev.end, cue?.end ?? time);
    } else
      tokens.push({
        text: c,
        time,
        gap,
        onset: cue?.onset ?? time,
        end: cue?.end ?? time,
        timed: !!cue,
        offset: start,
      });
    gap = false;
  });
  return tokens;
}

const words = new Intl.Segmenter('zh', { granularity: 'word' });
// Keep source words intact, including multi-character Chinese/Japanese words.
// Plain LRC has only a line time. Its evenly spaced synthetic glyphs are
// segmented into words here; punctuation travels with the word before it.
const segmentWords = new WeakMap<Line, ReturnType<typeof syllables>>();
export function wordCues(line: Line) {
  const original = segmentWords.get(line);
  if (original) return original;
  const tokens = syllables(line);
  const spans = [...words.segment(line.text.trim())];
  const even =
    line.words.length >= 3 &&
    line.words.every(
      (w, j, arr) =>
        split(w.text).length === 1 && Math.abs(w.startMs - (line.timeMs + (line.durationMs * j) / arr.length)) < 2,
    );
  const generated = !line.words.length || even;
  let j = 0;
  const duration = Math.max(
    150,
    Math.min(line.durationMs || 3000, generated ? Math.min(6500, 850 + tokens.length * 325) : Infinity),
  );
  const result = tokens.map((g, k) => {
    while (j + 1 < spans.length && spans[j + 1].index <= g.offset) j++;
    const punctuation = /^[\p{P}]+$/u.test(g.text);
    const cue = generated
      ? line.timeMs + (duration * 0.81 * spans[j].index) / Math.max(1, line.text.trim().length)
      : g.onset;
    if (punctuation && k > 0) g.onset = tokens[k - 1].onset;
    else g.onset = cue;
    return { ...g, timed: g.timed && !generated, end: generated ? 0 : g.end };
  });
  for (let start = 0; start < result.length; ) {
    let end = start + 1;
    while (end < result.length && result[end].onset === result[start].onset) end++;
    const next = result[end]?.onset ?? line.timeMs + duration;
    for (let n = start; n < end; n++) {
      const g = result[n];
      if (g.end <= g.onset) g.end = Math.max(g.onset + 90, next);
      g.time = g.onset + Math.min(48, (n - start) * 19);
    }
    start = end;
  }
  findRefrains(result, line.timeMs + duration);
  return result;
}

// Stable sampling keeps the same breaks across seeks, redraws and font changes.
function splitLine(line: Line, next: number, track: string, probability: number, limit: number): Line[] {
  const stop = Math.min(next, line.timeMs + (line.durationMs || 3000));
  const minSpan = 940;
  if (probability <= 0 || stop - line.timeMs < minSpan * 2) return [line];
  let seed = 2166136261;
  for (const ch of track + '|' + line.timeMs + '|' + line.text) seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619);
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  if (random() >= probability) return [line];
  const text = line.text.trim(),
    cues = wordCues(line);
  const starts = new Set(Array.from(words.segment(text), (s) => s.index));
  const options = cues
    .map((g, k) => ({ k, time: g.onset, offset: g.offset }))
    .filter(
      ({ k, time }) =>
        k > 0 &&
        time > cues[k - 1].onset &&
        time < stop &&
        !(cues[k].repeat && cues[k].repeat?.group === cues[k - 1].repeat?.group),
    );
  const max = Math.min(limit, options.length + 1, Math.floor((stop - line.timeMs) / minSpan));
  if (max < 2) return [line];
  const count = 2 + Math.floor(random() * (max - 1));
  const cuts = [{ k: 0, time: line.timeMs, offset: 0 }];
  for (let n = 1; n < count; n++) {
    const prev = cuts.at(-1)!;
    const target = prev.time + (stop - prev.time) / (count - n + 1);
    let best: typeof prev | undefined,
      cost = Infinity;
    for (const point of options) {
      if (point.time - prev.time < minSpan || stop - point.time < minSpan || point.k <= prev.k) continue;
      const left = text.slice(prev.offset, point.offset).trim(),
        right = text.slice(point.offset).trim();
      if (!/[\p{L}\p{N}]/u.test(left) || !/[\p{L}\p{N}]/u.test(right)) continue;
      const pause = Math.max(0, point.time - cues[point.k - 1].end);
      const penalty =
        Math.abs(point.time - target) +
        random() * 135 -
        (starts.has(point.offset) ? 240 : 0) -
        Math.min(280, pause) -
        (/[，,。.!！?？、；;]$/u.test(left) ? 350 : 0) +
        (left.length === 1 || right.length === 1 ? 390 : 0);
      if (penalty < cost) {
        best = point;
        cost = penalty;
      }
    }
    if (!best) break;
    cuts.push(best);
  }
  if (cuts.length < 2) return [line];
  return cuts.map((cut, j) => {
    const end = cuts[j + 1] ?? { k: cues.length, time: stop, offset: text.length };
    const tokens = cues.slice(cut.k, end.k);
    const part: Line = {
      ...line,
      timeMs: cut.time,
      durationMs: end.time - cut.time,
      text: text.slice(cut.offset, end.offset).trim(),
      words: tokens.map((g) => ({ text: g.text, startMs: g.onset, endMs: g.end, spaceBefore: g.gap })),
    };
    // Never redistribute a vocalist's timings when a phrase is re-typeset.
    segmentWords.set(part, tokens);
    return part;
  });
}

// Very short alternating lines share a single composition, with their
// original absolute vocal timings. This bounds camera speed on dense rap.
export function reel(song: LumiereSongInput, probability = 0, limit = 3) {
  const rows: Line[] = [];
  let lastShort = '',
    lastAt = -Infinity;
  for (const l of score(song)) {
    const p = rows.at(-1);
    const syllable = l.text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
    const repeated = syllable.length > 0 && syllable.length <= 6 && syllable === lastShort && l.timeMs - lastAt < 1350;
    lastShort = syllable;
    lastAt = l.timeMs;
    if (
      p &&
      (l.timeMs - p.timeMs < 870 || (repeated && l.timeMs - p.timeMs < 3420)) &&
      p.text.length + l.text.length < 58
    ) {
      const first = wordCues(p),
        second = wordCues(l);
      const merged = [
        ...first.map((g) => ({ ...g })),
        ...second.map((g, i) => ({ ...g, gap: !i || g.gap, offset: g.offset + p.text.trim().length + 2 })),
      ];
      findRefrains(merged, l.timeMs + l.durationMs);
      rows[rows.length - 1] = {
        ...p,
        text: p.text.trim() + '  ' + l.text.trim(),
        words: merged.map((g) => ({ text: g.text, startMs: g.onset, endMs: g.end, spaceBefore: g.gap })),
        translation: [p.translation, l.translation].filter(Boolean).join('  '),
        durationMs: l.timeMs - p.timeMs + l.durationMs,
      };
      segmentWords.set(rows[rows.length - 1], merged);
    } else rows.push(l);
  }
  if (!probability) return rows;
  const lyricTimes = new Set(song.lines.map((l) => l.timeMs));
  return rows.flatMap((row, i) =>
    lyricTimes.has(row.timeMs)
      ? splitLine(row, rows[i + 1]?.timeMs ?? Infinity, song.trackKey, probability, limit)
      : [row],
  );
}

// Overlapping, twice differentiable time ramps: the camera is already
// drifting to the following line as the previous movement settles.
export function glide(
  lines: readonly Line[],
  ms: number,
  travel: number,
  path?: readonly { deep: boolean; float?: boolean; drop?: boolean; quick?: boolean }[],
  flightSpeed = 0.8,
) {
  let lo = 0,
    hi = lines.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].timeMs <= ms) lo = mid;
    else hi = mid;
  }
  let position = lo,
    settling = 0;
  for (let j = lo; j >= 1; j--) {
    const age = ms - lines[j].timeMs;
    if (age > 3700) break;
    position += weight(j, age) - 1;
  }
  for (let j = lo + 1; j < lines.length; j++) {
    const age = ms - lines[j].timeMs;
    if (age < -3700) break;
    position += weight(j, age);
  }
  function weight(j: number, age: number) {
    const gap = Math.min(lines[j].timeMs - lines[j - 1].timeMs, (lines[j + 1]?.timeMs ?? Infinity) - lines[j].timeMs);
    const deep = path?.[j - 1]?.deep;
    const falling = path?.[j - 1]?.drop;
    const airy = path?.[j - 1]?.float;
    const quick = path?.[j - 1]?.quick;
    const window = Math.max(
      420,
      Math.min(
        gap * (falling ? 0.56 : airy ? 0.63 : deep ? 0.595 : 0.54),
        travel * (falling ? 0.97 : airy ? 0.94 : deep ? 0.84 / flightSpeed : 0.56),
      ),
    );
    const last = deep || airy || falling ? lines[j - 1].words.at(-1) : null;
    const late = last ? clamp((last.startMs - lines[j].timeMs + 520) / 360) : 0;
    // A late last syllable shortens the run-up instead of delaying the next line.
    const support = quick
      ? Math.max(window, Math.min(0.73 * gap, travel * 0.8))
      : Math.max(335, window * (1 - 0.52 * late));
    const lead = falling
      ? Math.min(gap * 0.31, support * (0.56 - 0.34 * late))
      : Math.min(airy ? 172 : deep ? 148 : 96, support * 0.17) - late * support * 0.18;
    // Keep the residual camera motion in lyric time. It must survive the
    // end of the pan without advancing the boards or starting another cut.
    if (j === lo && gap > 460) {
      const peak = (falling ? 0.74 : 0.91) * support - lead;
      const rest = Math.min(920, 535 + 0.39 * support, 0.92 * gap - peak);
      if (age < peak) settling = falling ? ease(age / peak) : ease((age + lead - 0.21 * support) / (0.7 * support));
      else if (age < peak + rest) {
        const q = (age - peak) / rest;
        const a = q * 5.25;
        settling = Math.exp(-0.74 * a) * (Math.cos(a) + 0.74 * Math.sin(a)) * (1 - ease((q - 0.56) / 0.44));
      }
      settling *= ease((rest - 145) / 255) * (0.55 + 0.45 * ease((gap - 840) / 930));
      if (quick) settling *= 0.24;
    }
    const drift = Math.max(support, Math.min(3400, gap * 1.13));
    if (falling) {
      const t = clamp(0.5 + (age + lead) / (support * 2));
      return 0.9 * t * t * (3 - 2 * t) + 0.1 * ease(0.5 + (age + lead) / (drift * 2));
    }
    return 0.85 * ease(0.5 + (age + lead) / (support * 2)) + 0.15 * ease(0.5 + (age + lead) / (drift * 2));
  }
  return { position: Math.max(0, Math.min(lines.length - 1, position)), active: lo, settling };
}

export function choreography(lines: readonly Line[], i: number, ms: number, travel: number) {
  const age = ms - lines[i].timeMs;
  const next = lines[i + 1]?.timeMs ?? Infinity;
  const lead = Math.min(travel * 0.73, i ? (lines[i].timeMs - lines[i - 1].timeMs) * 0.83 : 500);
  const life = next - lines[i].timeMs;
  return {
    enter: i === 0 ? clamp(0.81 + Math.max(0, ms) / 510) : clamp((age + lead) / (lead * 1.27)),
    detail: clamp(age / Math.min(1900, life * 0.78)),
    exit: clamp((ms - next + 130) / Math.min(1210, travel * 1.08)),
  };
}

export interface Anchor {
  x: number;
  y: number;
  onset: number;
  end: number;
}
// Ease away from a close-up with a short hold and a longer deceleration.
// Keep the original handoff between consecutive words with no rest.
export function releaseWeight(elapsed: number, duration: number) {
  const t = clamp((elapsed - 90) / duration);
  return 1 - ease(t + 0.31 * t * (1 - t));
}

export function vocalFocus(anchors: readonly Anchor[], ms: number, returnTime = 1000) {
  let x = 0,
    y = 0,
    sum = 0,
    sustain = 0;
  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    // Convolution with a smooth 1180ms window. Even a row break or rapid
    // syllable cluster moves the framing continuously, independent of FPS.
    const gap = (anchors[i + 1]?.onset ?? Infinity) - a.end;
    const entry = ease(0.5 + (ms + 70 - a.onset) / 1180);
    const weight =
      gap > 480
        ? entry * releaseWeight(ms - a.end, Math.min(returnTime, gap))
        : entry - ease(0.5 + (ms + 70 - a.end) / 1180);
    if (weight <= 0) continue;
    sum += weight;
    x += a.x * weight;
    y += a.y * weight;
    sustain += weight * ease((a.end - a.onset - 350) / 620) * ease((ms - a.onset + 140) / 780);
  }
  const d = Math.sqrt(0.55 + sum * sum);
  return { x: x / d, y: y / d, sustain: sustain / d };
}

// A close-up has its own timing in the lyric timeline. The lettering still hits
// exactly on the beat. Pan first, then let the dolly follow and release later.
type SoloAnchor = { x: number; y: number; mark: Mark };
export function soloFocus(acts: readonly SoloAnchor[], ms: number, index: number, returnTime = 1250) {
  let x = 0,
    y = 0,
    yaw = 0,
    pitch = 0,
    roll = 0,
    zoom = 0,
    panWeight = 0,
    zoomWeight = 0;
  for (let i = 0; i < acts.length; i++) {
    const { x: ax, y: ay, mark } = acts[i];
    const { held, repeat, key } = mark;
    const age = ms - mark.start;
    const duration = mark.end - mark.start;
    const hold = held ? duration : Math.min(repeat ? 400 : 640, Math.max(240, duration));
    const room = (acts[i + 1]?.mark.start ?? Infinity) - mark.start - hold;
    const tail = Math.min(returnTime, room);
    if (age <= -235 || age >= hold + Math.max(600, tail + 170)) continue;
    const pan =
      ease((age + 235) / 530) * (room > 480 ? releaseWeight(age - hold, tail) : 1 - ease((age - hold + 135) / 635));
    const push =
      ease((age + 160) / 515) * (room > 480 ? releaseWeight(age - hold - 80, tail) : 1 - ease((age - hold + 85) / 685));
    // Sweep through the whole phrase, including the tail of short syllables.
    const arc = Math.PI * ease((age + 180) / (hold + 530));
    panWeight += pan;
    zoomWeight += push;
    x += ax * pan * (repeat ? 0.115 : 0.17);
    y += ay * pan * 0.21;
    zoom += push * (held ? 74 : key ? 120 : 52);
    roll += pan * (repeat ? (repeat.beat % 2 ? -0.028 : 0.028) : 0.036 * Math.sin(arc));
    pitch += pan * (held ? 0.068 * Math.sin(arc) : repeat ? 0.044 * Math.sin(arc) : -0.028);
    yaw += pan * (held ? 0.112 * Math.cos(arc) : key ? 0.072 * (index % 2 ? 1 : -1) : 0);
  }
  // Overlapping words share a shot. A soft limit avoids the velocity kink
  // of dividing by max(1, weight) as one word hands off to the next.
  const scale = (1 + panWeight ** 4) ** -0.25;
  return {
    x: x * scale,
    y: y * scale,
    yaw: yaw * scale,
    pitch: pitch * scale,
    roll: roll * scale,
    zoom: zoom * (1 + zoomWeight ** 4) ** -0.25,
    strength: panWeight * scale,
  };
}
