// SPDX-License-Identifier: AGPL-3.0-or-later
// Based on Folia v0.8.6 miroTiming.ts; adapted to Tingyu's parser/timing and no external stroke model.
import type { Line, Theme } from '../../../types';
import { resolveLyricAlternateText } from '../../../utils/lyrics/alternateText';
import { buildLineGraphemeTimeline } from '../../../utils/lyrics/graphemeTiming';
import { buildWordColorRanges } from '../wordColoring';
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(n));
export const miroPage = (line: Line, next: number) => {
    const end = next <= line.endTime + 0.6 ? next : line.endTime;
    const span = Math.max(0.001, end - line.startTime);
    return {
        start: line.startTime, end,
        enter: Math.min(1 / 6, span * 0.3),
        exit: Math.min(0.16, span * 0.22),
        duration: Math.max(0.001, Math.min(next, line.endTime) - line.startTime),
    };
};
export const miroPageMotion = (page: ReturnType<typeof miroPage>, time: number, still = false) => {
    const elapsed = time - page.start;
    const visible = elapsed >= 0 && time < page.end;
    return {
        opacity: visible ? ease(elapsed / page.enter) * ease((page.end - time) / page.exit) : 0,
        lift: still ? 0 : 24 * (1 - clamp(elapsed * 3)) ** 3,
        zoom: still ? 1 : 0.94 + 0.1 * clamp(elapsed / page.duration),
    };
};
/** Binary search by actual playback time; works on seek and short breaks, doesn't retain unrelated song lyrics. */
export function miroLineAt(lines: readonly Line[], time: number) {
    let low = 0, high = lines.length;
    while (low < high) {
        const mid = low + ((high - low) >>> 1);
        if (lines[mid].startTime <= time) low = mid + 1;
        else high = mid;
    }
    const index = low - 1;
    return index >= 0 && time < miroPage(lines[index], lines[index + 1]?.startTime ?? Infinity).end ? index : -1;
}
export function miroTiming(line: Line, next = Infinity, wordColors?: Theme['wordColors']) {
    const page = miroPage(line, next), end = Math.min(line.endTime, next);
    const span = Math.max(0.001, end - line.startTime);
    const finish = Math.max(line.startTime + .0005, Math.min(end - Math.min(0.08, span * 0.12), page.end - page.exit - Math.min(0.04, span * 0.05)));
    const latestStart = Math.max(line.startTime, finish - Math.min(0.12, span * 0.4));
    const timed = line.words.length > 0;
    const glyphs = buildLineGraphemeTimeline(line);
    const overlap = Math.max(1.35, glyphs.length * 0.22);
    const step = Math.min(span * .84, finish - line.startTime) / Math.max(1, glyphs.length - 1 + overlap);
    const ranges = buildWordColorRanges(glyphs.map(g => g.char).join(''), wordColors);
    let offset = 0, ri = 0;
    return glyphs.map((g, i) => {
        while (ri < ranges.length && ranges[ri].endOffset <= offset) ri++;
        const range = ranges[ri];
        offset += g.char.length;
        const color = range && range.startOffset < offset ? range.color : undefined;
        const startTime = timed ? Math.max(line.startTime, Math.min(g.startTime, latestStart)) : line.startTime + i * step;
        const writeTime = timed ? Math.max(g.endTime - startTime, Math.min(1, span * overlap / Math.max(1, glyphs.length))) : step * overlap;
        return { ...g, color, startTime, duration: Math.max(0.001, Math.min(writeTime, finish - startTime)) };
    });
}
export const readableMiroText = (text: string) => /[\p{L}\p{N}]/u.test(text);
export function swapMiroLine(line: Line, next = Infinity): Line {
    const text = resolveLyricAlternateText(line, 'translation');
    if (!text || !readableMiroText(text) || text === line.fullText.trim()) return line;
    const syllables = line.alternateTexts?.find(track => track.role === 'translation' && track.text.trim() === text && track.syllables?.length)?.syllables;
    const words = syllables?.every(s => Number.isFinite(s.startTime) && Number.isFinite(s.endTime)
        && s.endTime > s.startTime && s.endTime > line.startTime && s.startTime < line.endTime) ? syllables : [];
    return {
        ...line, fullText: text, words, endTime: Math.min(line.endTime, next),
        translation: line.fullText, alternateTexts: line.alternateTexts?.filter(track => track.role !== 'translation'),
    };
}
