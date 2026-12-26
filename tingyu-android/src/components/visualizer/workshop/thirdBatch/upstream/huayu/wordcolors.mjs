/**
 * Folia 主题关键词着色桥：把 ctx.getTheme().wordColors 按 Folia 的 CJK 短语 / 拉丁词规则
 * 换算成当前歌词行里的非重叠区间（UTF-16 偏移，相对 line.fullText），供话语引擎按字形取色。
 *
 * 算法与 Folia 内置 buildWordColorRanges 同语义（也与 candy-flight 的 candyFolia 桥一致）：
 * 中文目标按短语查找；拉丁目标按词、忽略大小写匹配；重叠时更长的目标优先，
 * 结果不重叠并按起点排序。不读取其它数据，也不改动画。
 */
const CJK = /[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/;
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** '#abc' / '#aabbcc' → [r,g,b]；不合法返回 null。 */
export const parseHex = (value) => {
    const match = HEX.exec(String(value ?? '').trim());
    if (!match) return null;
    const body = match[1].length === 3 ? [...match[1]].map((char) => char + char).join('') : match[1];
    return [parseInt(body.slice(0, 2), 16), parseInt(body.slice(2, 4), 16), parseInt(body.slice(4, 6), 16)];
};

const normalizeWord = (value) => value.toLowerCase().replace(/[^\w]/g, '');
const overlaps = (left, right) => left.startOffset < right.endOffset && right.startOffset < left.endOffset;

/** Folia wordColors 的净化副本：只看合法的 {word, 颜色} 条目（#rgb / #rrggbb）。 */
export const wordColorsOf = (themeOrColors) => {
    const source = Array.isArray(themeOrColors) ? themeOrColors : themeOrColors?.wordColors;
    if (!Array.isArray(source)) return [];
    return source
        .filter((entry) => entry && typeof entry.word === 'string' && typeof entry.color === 'string')
        .map((entry) => ({ word: entry.word.trim(), color: entry.color.trim() }))
        .filter((entry) => entry.word && HEX.test(entry.color));
};

export const wordColorsKeyOf = (colors) => JSON.stringify(colors || []);

/**
 * @param {string} text 当前歌词行原文（line.fullText）
 * @param {ReadonlyArray<{word: string, color: string}> | undefined} wordColors Folia 主题的 wordColors
 * @returns {{startOffset:number,endOffset:number,color:string,priority:number}[]} 非重叠、按起点排序的区间
 */
export const keywordColorRanges = (text, wordColors) => {
    if (!text || !Array.isArray(wordColors) || wordColors.length === 0) return [];
    const ranges = [];
    const english = new Map();
    for (const entry of wordColors) {
        const target = String(entry?.word ?? '').trim();
        const color = String(entry?.color ?? '').trim();
        if (!target || !HEX.test(color)) continue;
        if (CJK.test(target)) {
            let cursor = 0;
            while (cursor < text.length) {
                const start = text.indexOf(target, cursor);
                if (start < 0) break;
                ranges.push({ startOffset: start, endOffset: start + target.length, color, priority: target.length });
                cursor = start + Math.max(1, target.length);
            }
            continue;
        }
        const words = target.split(/\s+/).map(normalizeWord).filter(Boolean);
        if (!words.length) continue;
        const priority = Math.max(...words.map((word) => word.length));
        for (const word of words) {
            const current = english.get(word);
            if (!current || priority > current.priority) english.set(word, { color, priority });
        }
    }
    if (english.size) {
        const match = /\w+/g;
        let token;
        while ((token = match.exec(text))) {
            const entry = english.get(normalizeWord(token[0]));
            if (entry) ranges.push({ startOffset: token.index, endOffset: token.index + token[0].length, color: entry.color, priority: entry.priority });
        }
    }
    const chosen = [];
    for (const range of ranges.sort((left, right) =>
        right.priority - left.priority || left.startOffset - right.startOffset || left.endOffset - right.endOffset)) {
        if (!chosen.some((current) => overlaps(current, range))) chosen.push(range);
    }
    return chosen.sort((left, right) => left.startOffset - right.startOffset || left.endOffset - right.endOffset);
};
