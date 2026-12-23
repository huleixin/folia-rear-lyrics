import { syllables, split, clamp } from './candyScore';
import { findRefrains } from './candyPhrasing';
import type { LumiereSongInput } from './lyricStage';

// Folia: keyword colours computed from the host theme's `wordColors`. Ranges use
// UTF-16 offsets into the (trimmed) line text, the same base as syllable offsets.
export type KeywordColorRange = { startOffset: number; endOffset: number; color: string; priority?: number };
type Line = LumiereSongInput['lines'][number] & { keywordRanges?: ReadonlyArray<KeywordColorRange> };
type Beat = ReturnType<typeof syllables>[number] & { keywordColor?: string };
function keywordColorAt(ranges: ReadonlyArray<KeywordColorRange> | undefined, offset: number, length: number) {
  if (!ranges?.length) return undefined;
  const end = offset + Math.max(1, length);
  const hit = ranges.find((range) => range.startOffset < end && offset < range.endOffset);
  return hit?.color;
}
export type Verse = {
  start: number;
  end: number;
  notes: Beat[];
  sub: string;
  act: number;
  spell: number;
  trigger: number;
  index: number;
  title: boolean;
};
const spells = [
  /星|月|夜|光|空|star|moon|night|sky/i,
  /海|浪|河|水|潮|sea|ocean|wave|river/i,
  /雨|泪|淚|rain|tear/i,
  /花|風|风|春|叶|葉|bloom|flower|wind/i,
];
export function plan(song: LumiereSongInput) {
  const rows: Line[] = [];
  for (const l of song.lines
    .filter((l) => l.text.trim() && Number.isFinite(l.timeMs))
    .sort((a, b) => a.timeMs - b.timeMs)) {
    const prev = rows.at(-1);
    if (prev && l.timeMs - prev.timeMs < 60) {
      // Merged text is `prev.text + ' ' + l.text` (both trimmed by the Folia
      // client), so the second line's keyword ranges move by that prefix.
      const shift = prev.text.length + 1;
      const prevRanges = prev.keywordRanges ?? [];
      const nextRanges = (l.keywordRanges ?? []).map((range) => ({
        ...range,
        startOffset: range.startOffset + shift,
        endOffset: range.endOffset + shift,
      }));
      rows[rows.length - 1] = {
        ...prev,
        text: prev.text + ' ' + l.text,
        translation: [prev.translation, l.translation].filter(Boolean).join(' '),
        words: [...prev.words, ...l.words],
        durationMs: Math.max(l.durationMs, prev.durationMs),
        keywordRanges: [...prevRanges, ...nextRanges],
      };
    } else rows.push(l);
  }
  const verses: Verse[] = [];
  const seen = new Set<string>();
  function title(start: number, end: number) {
    if (end <= start) return;
    const notes = syllables({
      text: song.title.trim() || '像素旅途',
      translation: '',
      timeMs: start,
      durationMs: end - start,
      words: [],
    });
    verses.push({
      start,
      end,
      notes,
      sub: song.artist,
      act: 2,
      index: verses.length,
      title: true,
      spell: -1,
      trigger: start,
    });
  }
  if (!rows.length) title(0, Math.max(3000, song.durationMs));
  else if (rows[0].timeMs > 1150) title(0, rows[0].timeMs);
  rows.forEach((line, index) => {
    const start = line.timeMs;
    const next = rows[index + 1]?.timeMs ?? Math.max(song.durationMs, start + (line.durationMs || 4000));
    const plain =
      !line.words.length ||
      (line.words.length >= 3 &&
        line.words.every(
          (w, j, a) => split(w.text).length === 1 && Math.abs(w.startMs - start - (line.durationMs * j) / a.length) < 2,
        ));
    const sungEnd = plain
      ? start + Math.min(line.durationMs || next - start, Math.max(4800, split(line.text).length * 450))
      : line.words.at(-1)?.endMs || start + line.durationMs;
    const stop = next - sungEnd > 3400 && sungEnd > start ? sungEnd + 420 : next;
    const duration = Math.max(1, Math.min(sungEnd - start || stop - start, stop - start));
    const notes: Beat[] = syllables({ ...line, durationMs: duration, words: plain ? [] : line.words });
    if (!notes.length) return;
    // Keyword colours are attached per syllable/word before the line is split
    // into parts, so every slice keeps the colours of its own text.
    if (line.keywordRanges?.length) {
      for (const note of notes) note.keywordColor = keywordColorAt(line.keywordRanges, note.offset, note.text.length);
    }
    let last = start;
    for (const [k, n] of notes.entries()) {
      // Untimed punctuation stays with its left neighbour, without pushing real cues later.
      const punctuation = /^[\p{P}]+$/u.test(n.text);
      const fallback = start + (duration * 0.88 * k) / notes.length;
      n.time = last = Math.max(last, Math.min(stop - 1, n.timed ? n.time : punctuation ? last : fallback));
      if (!n.timed) {
        n.onset = n.time;
        n.end = n.time + (duration * 0.88) / notes.length;
      }
    }
    // Repetition detection can regroup shared word cues. Keep the original
    // character timing for travel, including unsynchronised punctuation.
    const rhythm = notes.map((n) => ({ ...n }));
    findRefrains(rhythm, stop);
    for (const [i, n] of notes.entries()) n.repeat = rhythm[i].repeat;
    const key = line.text.trim().toLowerCase();
    const emphasis = seen.has(key) || notes.some((n) => n.repeat) || (notes.length * 1000) / duration > 6.5;
    seen.add(key);
    // Break very long lyrics on actual syllable boundaries. Keep the translation with the source line.
    const cuts = [0];
    let units = 0;
    for (const [j, n] of notes.entries()) {
      units += Math.max(1, split(n.text).length * 0.56);
      if (
        units >= 16 &&
        notes.length - j > 3 &&
        notes[j + 1].time - notes[cuts.at(-1)!].time > 1050 &&
        stop - notes[j + 1].time > 740
      ) {
        cuts.push(j + 1);
        units = 0;
      }
    }
    cuts.forEach((at, k) => {
      const part = notes.slice(at, cuts[k + 1]);
      const trigger = part.find((n) => spells.some((re) => re.test(n.text)));
      const act = emphasis && index % 3 !== 1 ? 1 : [0, 0, 1, 2, 0, 1, 2, 0][index % 8];
      verses.push({
        start: k ? part[0].time : start,
        end: notes[cuts[k + 1]]?.time ?? stop,
        notes: part,
        sub: line.translation,
        act,
        spell: trigger ? spells.findIndex((re) => re.test(trigger.text)) : -1,
        trigger: trigger?.time ?? start,
        index: verses.length,
        title: false,
      });
    });
    if (stop < next) title(stop, next);
  });
  return verses;
}

// Allow the next line to assemble before its first onset. Never use up
// more than half the final syllable for the scene change.
export function leadOut(row: Verse) {
  return Math.max(0, Math.min(200, (row.end - row.start) * 0.18, (row.end - row.notes.at(-1)!.time) * 0.48));
}
export function cueAt(rows: Verse[], ms: number, anticipate: boolean) {
  let lo = 0,
    hi = rows.length;
  while (lo < hi) {
    const i = (lo + hi) >>> 1;
    if (rows[i].start <= ms) lo = i + 1;
    else hi = i;
  }
  const current = rows[Math.max(0, lo - 1)];
  return anticipate && rows[lo] && lo > 0 && ms >= current.end - leadOut(current) ? rows[lo] : current;
}
export function locate(row: Verse, ms: number) {
  let i = 0;
  while (i + 1 < row.notes.length && row.notes[i + 1].time <= ms) i++;
  const g = row.notes[i],
    next = row.notes[i + 1];
  const span = Math.max(1, (next?.time ?? row.end) - g.time);
  const age = ms - g.time;
  return { i, age, span, phase: clamp(age / span), hold: Math.min(span, g.end - g.time) };
}
