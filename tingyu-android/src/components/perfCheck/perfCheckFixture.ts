import { ensureLyricDataRenderHints } from '../../utils/lyrics/renderHints';
import { finalizeParsedLyricLines } from '../../utils/lyrics/parserCore';
import type { Line } from '../../types';

// src/components/perfCheck/perfCheckFixture.ts
// Synthetic multilingual word-by-word lyric & band signal used during perfCheck without touching user library/audio.

export const FIXTURE_SECONDS = 40;

const LINES: [number, string[], string?][] = [
    [1, ['I ', 'look ', 'up, ', 'and ', 'the ', 'sky ', 'does ', 'not ', 'look ', 'back'], '我抬起头，天空并不回望'],
    [5, ['星星', '不知道', '我的', '名字']],
    [9, ['名前も', '知らない', '星を', '数える'], '数着叫不出名字的星'],
    [13, ['Still ', 'I ', 'leave ', 'a ', 'lamp ', 'on ', 'for ', 'the ', 'dark'], '我仍为黑夜留一盏灯'],
    [17, ['就让我', '多看', '它们', '一眼']],
    [21, ['별이 ', '대답하지 ', '않아도 ', '괜찮아'], '星星不回答也没关系'],
    [25, ['Je ', 'compte ', 'les ', 'étoiles ', "jusqu'au ", 'matin'], '我数着星星，直到清晨'],
    [29, ['天亮', '以前', '我先', '学会', '想念']],
    [33, ['and ', 'call ', 'the ', 'quiet ', 'sky ', 'enough'], '把安静的天空，当作足够'],
];

export const buildFixtureLines = (): Line[] => {
    const span = 3;
    const parsed: Line[] = LINES.map(([start, words, translation]) => {
        const step = span / words.length;
        return {
            startTime: start,
            endTime: start + span + 0.5,
            fullText: words.join(''),
            words: words.map((text, index) => ({ text, startTime: start + index * step, endTime: start + (index + 1) * step })),
            ...(translation ? { translation } : {}),
        };
    });
    const lines = finalizeParsedLyricLines(parsed);
    return ensureLyricDataRenderHints({ lines, isWordByWord: true })?.lines ?? lines;
};

export const fixtureBands = (t: number) => {
    const beat = Math.exp(-(t % 0.5) * 9);
    const swell = 0.5 + 0.5 * Math.sin(t * 0.7);
    return {
        power: 0.35 + 0.4 * beat * swell,
        bass: 0.4 + 0.55 * beat,
        lowMid: 0.35 + 0.3 * swell,
        mid: 0.3 + 0.3 * Math.sin(t * 2.1) ** 2,
        vocal: 0.3 + 0.4 * Math.sin(t * 1.3) ** 2,
        treble: 0.2 + 0.4 * Math.exp(-(t % 0.25) * 14),
    };
};
