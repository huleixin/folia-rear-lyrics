import { extractLyricKeywords } from './keywords';
import type { LumiereSongInput } from './lyricStage';
import type { stellarCues } from './zhaixingTiming';

const words = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
const skip =
  /^(?:一个|一些|这样|那样|什么|怎么|那么|这个|那个|沿着|跟着|随着|为了|关于|以外|之中|一直|其实|但是|只是|还是|可以|自己|我们|你们|他们|我的|你的|就是|如果|已经|没有|因为|所以|很|的|了|着|吗|啊|吧|呢|我|你|他|她|它|在|是|不|这|和|去|还|要|又|也|都|让|把|有|就|i|me|you|your|we|they|the|of|and|for|are|was|is|to|it|that|with|a|an|my|on|in|as|by|if|when|or|but|from|this|just|have|will|can|then|at|be|am|do|not|so)$/i;

// 全曲只统计一次复现词，每行最多选一组相邻字。词界用原文索引，显示仍以字素为单位。
export function createFocusPicker(song: LumiereSongInput) {
  const repeated = new Set(extractLyricKeywords(song.lines, null).map((k) => k.text.toLowerCase()));
  const title = song.title.toLowerCase();
  return (text: string, letters: ReturnType<typeof stellarCues>) => {
    if (
      !words ||
      letters.length < 3 ||
      /^(?:作词|作曲|编曲|混音|演唱|制作人|词|曲|lyrics|producer)\s*[:：]/i.test(text)
    )
      return null;
    let score = 0;
    let best: { from: number; to: number } | null = null;
    let index = 0,
      offset = 0;
    const mean =
      letters.reduce((sum, c) => sum + (c.ch.trim() ? c.duration : 0), 0) /
      Math.max(1, letters.filter((c) => c.ch.trim()).length);
    for (const part of words.segment(text)) {
      const from = index;
      let sustain = 0;
      while (index < letters.length && offset < part.index + part.segment.length) {
        const glyph = letters[index++];
        offset += glyph.ch.length;
        sustain = Math.max(sustain, glyph.duration);
      }
      const word = part.segment.toLowerCase();
      const n = index - from;
      if (!part.isWordLike || skip.test(word) || n < 1 || n > 12 || n === letters.length) continue;
      const named = /^[a-z]+$/i.test(word)
        ? title.split(/[^a-z]+/).includes(word)
        : title.includes(word) && (n > 1 || /[\p{Script=Han}]/u.test(word));
      const sung = Math.min(2, sustain / Math.max(1, mean));
      const weight = (named ? 5 : 0) + (repeated.has(word) ? 3 : 0) + Math.min(n, 2) * 0.94 + sung;
      if (weight > score && weight >= 2.45) {
        best = { from, to: index };
        score = weight;
      }
    }
    return best;
  };
}
