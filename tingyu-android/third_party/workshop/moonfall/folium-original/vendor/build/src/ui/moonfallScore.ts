import type { LumiereSongInput } from './lyricStage';
type LyricLine = LumiereSongInput['lines'][number];

export type KeywordRange = { startOffset: number; endOffset: number; color: string };
export type Phrase = {
  text: string;
  start: number;
  end: number;
  lights: number[];
  /** Folia：每个字形对应的关键词颜色（null 表示沿用舞台配色）；与 text 的码点一一对齐。 */
  colors?: (string | null)[];
};

const glyphWidth = (ch: string) => (ch.codePointAt(0)! < 128 ? 0.54 : 1);
const widthOf = (text: string) => Array.from(text).reduce((n, ch) => n + glyphWidth(ch), 0);

/** 把 Folia 宿主给的 UTF-16 关键词区间（相对完整歌词行）落到 trim 后的每个码点上。 */
function keywordColors(
  rawText: string,
  text: string,
  ranges: readonly KeywordRange[] | undefined,
): (string | null)[] {
  const glyphs = Array.from(text);
  if (!ranges?.length) return glyphs.map(() => null);
  const lead = rawText.length - rawText.trimStart().length;
  const out: (string | null)[] = [];
  let offset = lead;
  for (const ch of glyphs) {
    let color: string | null = null;
    for (const range of ranges) {
      if (offset >= range.startOffset && offset < range.endOffset) {
        color = range.color;
        break;
      }
    }
    out.push(color);
    offset += ch.length;
  }
  return out;
}

// Give fast lines room to breathe. Balance the last two pages rather than
// sending a trailing word to a new step for a fraction of a second.
function split(text: string, span: number) {
  const chars = Array.from(text);
  const width = widthOf(text);
  const pages = Math.max(1, Math.ceil(width / 21), Math.min(Math.ceil(width / 14), Math.floor(span / 1800)));
  const parts: string[] = [];
  let remaining = width;
  for (let n = pages; n > 1; n--) {
    const target = remaining / n;
    let cut = 1,
      cost = Infinity,
      sum = 0;
    for (let i = 0; i < chars.length - 1; i++) {
      sum += glyphWidth(chars[i]);
      const score = Math.abs(sum - target) + (/[，。！？、,.!?\s]/.test(chars[i]) ? 0 : 2.6);
      if (score < cost) {
        cost = score;
        cut = i + 1;
      }
      if (sum > target + 3) break;
    }
    const part = chars.splice(0, cut).join('');
    remaining -= widthOf(part);
    parts.push(part);
  }
  return [...parts, chars.join('')];
}

function lighting(line: LyricLine, text: string, end: number) {
  const chars = Array.from(text);
  const words = line.words ?? [];
  const timed =
    words
      .map((w) => w.text)
      .join('')
      .replace(/\s/g, '') === text.replace(/\s/g, '');
  const ticks: number[] = [];
  if (timed) {
    for (const w of words) {
      const length = Array.from(w.text.replace(/\s/g, '')).length;
      for (let i = 0; i < length; i++) ticks.push(w.startMs + ((w.endMs - w.startMs) * i) / length);
    }
  }
  let j = 0;
  const span = Math.min(end - line.timeMs, line.durationMs || Infinity);
  return chars.map((ch, i) => {
    const tick = ticks[j];
    if (ch.trim()) j++;
    if (tick >= line.timeMs && tick < end) return tick;
    return line.timeMs + (span * 0.73 * i) / Math.max(1, chars.length - 1);
  });
}

export function moonfallScore(lines: readonly LyricLine[], first: number) {
  const score: Phrase[] = [];
  for (let i = first; i < lines.length; i++) {
    const line = lines[i],
      rawText = typeof line.text === 'string' ? line.text : '',
      text = rawText.trim(),
      start = line.timeMs;
    const end = lines[i + 1]?.timeMs ?? start + (line.durationMs || 5200);
    if (!text || end <= start) continue;
    const lights = lighting(line, text, end);
    const glyphColors = keywordColors(rawText, text, (line as LyricLine & { keywordRanges?: readonly KeywordRange[] }).keywordRanges);
    const last = score.at(-1);
    // Fragments on adjacent timestamps can share a mount. Their gold
    // highlights still start at their individual vocal cues.
    if (
      last &&
      last.end === start &&
      end - last.start <= 3400 &&
      (last.end - last.start < 1250 || end - start < 1050) &&
      widthOf(last.text) + widthOf(text) < 14
    ) {
      last.text += ' ' + text;
      last.lights.push(start, ...lights);
      if (!last.colors) last.colors = [];
      last.colors.push(null, ...glyphColors);
      last.end = end;
      continue;
    }
    const parts = split(text, end - start);
    let pos = 0;
    parts.forEach((raw, index) => {
      const length = Array.from(raw).length;
      const offset = pos + raw.length - raw.trimStart().length;
      pos += length;
      const chunk = raw.trim();
      if (!chunk) return;
      const a = start + ((end - start) * index) / parts.length;
      const b = start + ((end - start) * (index + 1)) / parts.length;
      score.push({
        text: chunk,
        start: a,
        end: b,
        lights: lights.slice(offset, offset + Array.from(chunk).length),
        colors: glyphColors.slice(offset, offset + Array.from(chunk).length),
      });
    });
  }
  return score;
}

// Both neighbouring cues may contribute light at a handoff. Look up the
// overlap from song time so seeking does not depend on previous frames.
export function transitionWindow(cue: Phrase, entrance: number, exit: number) {
  const span = cue.end - cue.start;
  return { pre: Math.min(entrance, span * 0.32), tail: Math.min(exit, span * 0.32) };
}

export function phrasesAt(score: Phrase[], clock: number, entrance: number, exit: number) {
  let lo = 0,
    hi = score.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (score[mid].end <= clock - exit) lo = mid + 1;
    else hi = mid;
  }
  const visible: Phrase[] = [];
  for (let i = lo; i < score.length && score[i].start < clock + entrance; i++) {
    const cue = score[i];
    const { pre, tail } = transitionWindow(cue, entrance, exit);
    if (clock >= cue.start - pre && clock < cue.end + tail) visible.push(cue);
  }
  return visible;
}
