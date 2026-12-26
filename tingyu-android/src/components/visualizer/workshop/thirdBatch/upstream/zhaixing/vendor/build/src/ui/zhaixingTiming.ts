import type { LumiereSongInput } from './lyricStage';

type Line = LumiereSongInput['lines'][number];
const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const split = (text: string) =>
  segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);
const visible = (ch: string) => !!ch.trim();

// 以行首为时间原点。空格只占字距，合成字符保留在同一拍。
// 逐词源中的汉字按词内时长分配，英文等按完整单词出现。
export function stellarCues(line: Line) {
  const letters = split(line.text);
  const count = letters.filter(visible).length;
  const span = Math.max(1, line.durationMs || 3600);
  const words = line.words.filter((w) => w.text.trim());
  const timed =
    words.length > 0 &&
    words
      .map((w) => w.text)
      .join('')
      .replace(/\s/g, '') === line.text.replace(/\s/g, '') &&
    words.every(
      (w, i) =>
        Number.isFinite(w.startMs) && Number.isFinite(w.endMs) && (i === 0 || w.startMs >= words[i - 1].startMs),
    ) &&
    words[words.length - 1].startMs < line.timeMs + span;
  let index = 0;
  const beats: { start: number; duration: number }[] = [];
  if (timed) {
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const n = split(word.text).filter(visible).length;
      const start = Math.max(0, word.startMs - line.timeMs);
      const end = Math.min(
        span,
        (word.endMs > word.startMs ? word.endMs : (words[i + 1]?.startMs ?? line.timeMs + span)) - line.timeMs,
      );
      const divide = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(word.text);
      const duration = Math.max(1, end - start) / (divide ? n : 1);
      for (let j = 0; j < n; j++) beats.push({ start: start + (divide ? j * duration : 0), duration });
    }
  }
  const step = span / Math.max(1, count);
  return letters.map((ch) => {
    const cue = beats[index] ?? { start: index * step, duration: step };
    if (visible(ch)) index++;
    return { ch, ...cue };
  });
}
