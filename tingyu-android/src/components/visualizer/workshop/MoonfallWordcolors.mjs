/*! Moonfall / 月落星阶 © 2026 KaFuuChino2006 (Zilux2), Folium adapter furry-maimai-fork; TingYu host adaptation 2026-12-22. SPDX-License-Identifier: AGPL-3.0-only. Corresponding source and notices supplied with distribution. */
/**
 * Folia 主题关键词着色桥：把 ctx.getTheme().wordColors 按 Folia 的 CJK 短语 / 拉丁整词规则
 * 换算成当前歌词行里的非重叠 UTF-16 区间，供 Moonfall 引擎按字形取色。只读主题，不改动画参数。
 *
 * 规则与 Folia `src/components/visualizer/wordColoring.ts` 的 buildWordColorRanges 一致：
 * - 含 CJK 的目标按短语在原句里查找（可多次命中，priority = 目标长度）；
 * - 其它目标按空白拆词、忽略大小写与标点（`[^\w]`），整词命中（`\w+`），priority = 最长词长度；
 * - 长目标优先，重叠时保留优先级/起始位置更靠前者，最后按原文顺序输出。
 */
const CJK = /[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/;

const normalizeWord = (value) => value.toLowerCase().replace(/[^\w]/g, '');
const overlaps = (left, right) => left.startOffset < right.endOffset && right.startOffset < left.endOffset;

/** Folia wordColors 的净化副本：合法的 { word, color } 条目，颜色只要求非空字符串（CSS 颜色）。 */
export const wordColorsOf = (themeOrColors) => {
    const source = Array.isArray(themeOrColors) ? themeOrColors : themeOrColors?.wordColors;
    if (!Array.isArray(source)) return [];
    const result = [];
    for (const entry of source) {
        if (!entry || typeof entry.word !== 'string' || typeof entry.color !== 'string') continue;
        const word = entry.word.trim();
        const color = entry.color.trim();
        if (word && color) result.push({ word, color });
    }
    return result;
};

export const wordColorsKeyOf = (colors) => JSON.stringify(colors || []);

/** 返回与 Folia 同序的非重叠区间：`{ startOffset, endOffset, color, priority }`。 */
export const keywordColorRanges = (text, wordColors) => {
    const lineText = typeof text === 'string' ? text : '';
    if (!lineText || !Array.isArray(wordColors) || wordColors.length === 0) return [];
    const matchers = [];
    for (const entry of wordColors) {
        const target = String(entry?.word ?? '').trim();
        const color = String(entry?.color ?? '').trim();
        if (!target || !color) continue;
        if (CJK.test(target)) {
            matchers.push({ color, cjkPhrases: [target], englishWords: [], priority: target.length });
            continue;
        }
        const englishWords = target.split(/\s+/).map(normalizeWord).filter(Boolean);
        if (!englishWords.length) continue;
        matchers.push({
            color,
            cjkPhrases: [],
            englishWords,
            priority: Math.max(...englishWords.map((word) => word.length)),
        });
    }

    const ranges = [];
    const englishColorByWord = new Map();
    for (const matcher of matchers) {
        for (const target of matcher.cjkPhrases) {
            let cursor = 0;
            while (cursor < lineText.length) {
                const startOffset = lineText.indexOf(target, cursor);
                if (startOffset < 0) break;
                ranges.push({
                    startOffset,
                    endOffset: startOffset + target.length,
                    color: matcher.color,
                    priority: matcher.priority,
                });
                cursor = startOffset + Math.max(target.length, 1);
            }
        }
        for (const word of matcher.englishWords) {
            const current = englishColorByWord.get(word);
            if (!current || matcher.priority > current.priority) {
                englishColorByWord.set(word, { color: matcher.color, priority: matcher.priority });
            }
        }
    }

    if (englishColorByWord.size > 0) {
        const wordRegex = /\w+/g;
        let match;
        while ((match = wordRegex.exec(lineText)) !== null) {
            const found = englishColorByWord.get(normalizeWord(match[0]));
            if (found) {
                ranges.push({
                    startOffset: match.index,
                    endOffset: match.index + match[0].length,
                    color: found.color,
                    priority: found.priority,
                });
            }
        }
    }

    const chosen = [];
    for (const range of [...ranges].sort((a, b) =>
        b.priority - a.priority || a.startOffset - b.startOffset || a.endOffset - b.endOffset)) {
        if (!chosen.some((current) => overlaps(current, range))) chosen.push(range);
    }
    return chosen.sort((a, b) => a.startOffset - b.startOffset || a.endOffset - b.endOffset);
};
