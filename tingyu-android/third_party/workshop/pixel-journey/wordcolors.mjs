/**
 * Folia 主题关键词配色 → 每行关键词区间（UTF-16 偏移，相对 trim 后的行文本）。
 * 与 Folia 内置 buildWordColorRanges 同语义：中文词按短语查找，拉丁词按词（忽略大小写）；
 * 重叠时更长的目标优先，结果不重叠并按起点排序。算法同 candy-flight 的 candyFolia.ts
 *（该桥接层来自同一移植工程，AGPL-3.0）。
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

/**
 * @param {string} text 已 trim 的行文本（与 pixelScore 的 syllable offset 同一基准）
 * @param {ReadonlyArray<{word: string, color: string}> | undefined} wordColors
 * @returns {{startOffset:number,endOffset:number,color:string,priority:number}[]}
 */
export function keywordColorRanges(text, wordColors) {
    if (!text || !wordColors?.length) return [];
    const ranges = [];
    const english = new Map();

    for (const entry of wordColors) {
        const target = String(entry?.word ?? '').trim();
        const color = String(entry?.color ?? '').trim();
        if (!target || !parseHex(color)) continue;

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
            if (entry) ranges.push({
                startOffset: token.index,
                endOffset: token.index + token[0].length,
                color: entry.color,
                priority: entry.priority,
            });
        }
    }

    const chosen = [];
    for (const range of ranges.sort((left, right) =>
        right.priority - left.priority || left.startOffset - right.startOffset || left.endOffset - right.endOffset)) {
        if (!chosen.some((current) => overlaps(current, range))) chosen.push(range);
    }
    return chosen.sort((left, right) => left.startOffset - right.startOffset || left.endOffset - right.endOffset);
}
