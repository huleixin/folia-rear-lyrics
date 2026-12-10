import type { Line } from '@tingyu/types';

// Original lyric fixture shared by every stage. Units match the mobile player's line contract.
export const loopTitle = '潮汐来信';
export const loopDuration = 28;
const phrases = [
    '潮汐捎来一封信', '写给远处的灯塔', '听见海风轻轻转身', '把微光落在指尖',
    '那些未说完的话', '沿着浪慢慢回家', '当星河越过岛屿', '我们仍在这里',
];

export const loopLines: Line[] = phrases.map((fullText, index) => {
    const startTime = index * 3.4 + 0.18;
    const chars = Array.from(fullText);
    const step = 2.8 / chars.length;
    return { fullText, startTime, endTime: startTime + 2.95,
        words: chars.map((text, character) => ({
            text, startTime: startTime + step * character, endTime: startTime + step * (character + 1),
        })) };
});
