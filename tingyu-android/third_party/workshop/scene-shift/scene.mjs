/**
 * 换景的场景规划：把歌词切成段落与镜头。这是 Cloudy internal/scene 与
 * internal/app/stage_scene.go 的 Canvas 无关移植，渲染端只读这里的结果。
 * 所有时间以秒计，所有随机量由 seed 决定，同一位置永远画同一帧。
 */

export const ROLE = Object.freeze({ quiet: 0, middle: 1, loud: 2 });
export const SET = Object.freeze({ note: 0, strands: 1, clip: 2 });
export const MODE = Object.freeze({ row: 0, stack: 1, tilt: 2, column: 3 });

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const eoc = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const eio = (t) => {
    t = clamp(t, 0, 1);
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};
export const backOut = (t) => {
    t = clamp(t, 0, 1) - 1;
    return 1 + 2.4 * t * t * t + 1.4 * t * t;
};

/** 同一 seed、同一序号在每次绘制时给出同一个 0..1 的数。 */
export const rnd = (seed, o) => {
    const v = Math.sin(seed * 12.9898 + o * 78.233) * 43758.5453;
    return v - Math.floor(v);
};

export const sign = (v) => (v < 0 ? -1 : 1);

const isSpace = (ch) => /\s/u.test(ch);
const isHan = (ch) => /\p{Script=Han}/u.test(ch);
const isWide = (s) => {
    const ch = Array.from(s)[0] ?? '';
    return /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]$/u.test(ch);
};
const isCJK = (ch) => /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]$/u.test(ch);
const hasLetter = (s) => /[\p{L}\p{N}]/u.test(s);
const trimRight = (s) => String(s ?? '').replace(/\s+$/u, '');
const runeCount = (s) => Array.from(s).length;

/** Cloudy 的 SpreadWords：无逐词时间时，按汉字一字一词、拉丁词按空白分，占行时长的 85%。 */
export function spreadWords(text, start, end) {
    const source = String(text ?? '');
    const words = [];
    let cur = '';
    const flush = () => {
        if (cur) { words.push(cur); cur = ''; }
    };
    for (const ch of source) {
        if (isSpace(ch)) {
            if (cur) { cur += ' '; flush(); }
        } else if (isCJK(ch)) {
            flush();
            words.push(ch);
        } else {
            cur += ch;
        }
    }
    flush();
    if (!words.length) return [];
    let total = 0;
    for (const word of words) total += runeCount(word.trim());
    const span = Math.max(0, end - start) * 0.85;
    const out = [];
    let at = start;
    for (const word of words) {
        const d = span * runeCount(word.trim()) / Math.max(total, 1);
        out.push({ text: word, startTime: at, endTime: at + d });
        at += d;
    }
    return out;
}

/** 一个字唱到何时；比下一词开始得晚时提前收在下一词起点。 */
function sungEnd(words, i) {
    let end = Number(words[i].endTime) || 0;
    if (i + 1 < words.length) {
        const next = Number(words[i + 1].startTime) || 0;
        const start = Number(words[i].startTime) || 0;
        if (next < end && next >= start) end = next;
    }
    return end;
}

/** 一句歌词的词表：去掉尾部空白、并回标点，记下空格与虚词。 */
export function sceneWordsOf(line) {
    const full = String(line.fullText ?? '');
    let raw = Array.isArray(line.words) ? line.words : [];
    let rawList = raw.map((w) => ({
        text: String(w.text ?? ''),
        startTime: Number(w.startTime) || 0,
        endTime: Number(w.endTime) || 0,
    })).filter((w) => w.text !== '');
    // Folia 对没有逐词时间的行给一个横跨整行的词；这时按 Cloudy 的规则铺开。
    if (rawList.length <= 1) {
        const only = rawList[0];
        const start = Number(line.startTime) || 0;
        let end = Number(line.endTime) || 0;
        if (only && only.endTime > only.startTime) end = lastWordEnd(raw, line);
        if (full.trim()) {
            rawList = spreadWords(full, start, Math.max(end, start + 2));
        }
    }
    const out = [];
    for (let i = 0; i < rawList.length; i++) {
        const w = rawList[i];
        const text = trimRight(w.text);
        if (text === '') {
            if (out.length) out[out.length - 1].space = true;
            continue;
        }
        let end = sungEnd(rawList, i);
        end = Math.max(end, w.startTime + 0.1);
        const trailing = text.length < w.text.length;
        const last = out[out.length - 1];
        if (last && !last.space && !hasLetter(text)) {
            last.text += text;
            last.end = Math.max(last.end, end);
            last.space = trailing;
            last.part = false;
            continue;
        }
        out.push({
            text,
            start: w.startTime,
            end,
            space: trailing,
            part: PARTICLE.has(text),
        });
    }
    return out;
}

function lastWordEnd(raw, line) {
    let end = Number(line.endTime) || 0;
    const last = raw[raw.length - 1];
    if (last) end = Math.max(end, Number(last.endTime) || 0, (Number(last.startTime) || 0) + 0.3);
    return end;
}

const PARTICLE = new Set(['的', '了', '把', '在', '我', '你', '着', '是', '一', '不', '们']);

/** 主词：唱得最久的那一个。 */
export function heroOf(words) {
    let hero = 0;
    let best = -1;
    for (let i = 0; i < words.length; i++) {
        const d = words[i].end - words[i].start;
        if (d > best) { best = d; hero = i; }
    }
    return hero;
}

/** 把一句词切成 1–3 镜，尽量均匀，不在虚词上开镜。 */
export function shotCuts(words) {
    let total = 0;
    const weight = (w) => Math.max(1, Math.floor(runeCount(w.text) / 2) + (isWide(w.text) ? 1 : 0));
    for (const w of words) total += weight(w);
    let parts = 1;
    if (total > 16 && words.length >= 3) parts = 3;
    else if (total > 7 && words.length >= 2) parts = 2;
    const cuts = [];
    let acc = 0;
    let k = 1;
    for (let i = 0; i < words.length; i++) {
        acc += weight(words[i]);
        if (k < parts && acc * parts >= total * k && i + 1 < words.length) {
            const at = i + 1;
            if (words[at].part && at + 1 < words.length) continue;
            cuts.push(at);
            k++;
        }
    }
    cuts.push(words.length);
    return cuts;
}

/** 一句唱到何时，用于段落切分。 */
export function lineEnd(line) {
    let end = Math.max(Number(line.endTime) || 0, Number(line.startTime) || 0);
    const words = Array.isArray(line.words) ? line.words : [];
    if (words.length) {
        const last = words[words.length - 1];
        end = Math.max(end, Number(last.endTime) || 0, (Number(last.startTime) || 0) + 0.3);
    }
    const ws = sceneWordsOf(line);
    if (ws.length) end = Math.max(end, ws[ws.length - 1].end);
    return end;
}

const lineKey = (text) => String(text ?? '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();

/** 按 Cloudy internal/scene/sections.go：从第一句起每 16 秒可切一段，尾段不足 10 秒不切。 */
export function sectionsOf(lines, duration) {
    let dur = Number(duration) || 0;
    if (dur <= 0 && lines.length) {
        const last = lines[lines.length - 1];
        dur = Math.max(Number(last.endTime) || 0, (Number(last.startTime) || 0) + 5);
    }
    if (dur <= 0) return { dur: 0, sections: [] };
    const cuts = [0];
    if (!lines.length) {
        const n = Math.max(4, Math.round(dur / 20));
        for (let i = 1; i < n; i++) cuts.push(dur * i / n);
    } else {
        for (const line of lines) {
            const at = Number(line.startTime) || 0;
            if (at - cuts[cuts.length - 1] >= 16 && dur - at >= 10) cuts.push(at);
        }
    }
    const sung = new Map();
    for (const line of lines) {
        const key = lineKey(line.fullText);
        sung.set(key, (sung.get(key) || 0) + 1);
    }
    const sections = cuts.map((at, i) => {
        const end = i + 1 < cuts.length ? cuts[i + 1] : dur;
        let n = 0;
        let again = 0;
        for (const line of lines) {
            const t = Number(line.startTime) || 0;
            if (t >= at && t < end) {
                n++;
                if ((sung.get(lineKey(line.fullText)) || 0) >= 2) again++;
            }
        }
        return { start: at, end, chorus: n >= 2 && again * 2 > n, role: ROLE.quiet };
    });
    return { dur, sections };
}

/** 没有响度曲线时 Cloudy 的歌词规则：副歌响、开头静、其余中。 */
export function rolesOf(sections) {
    return sections.map((s, i) => (s.chorus ? ROLE.loud : i === 0 ? ROLE.quiet : ROLE.middle));
}

/** 把一首歌排成换景的 plan。 */
export function planScene(lines, durationSeconds) {
    const safeLines = Array.isArray(lines) ? lines : [];
    const base = sectionsOf(safeLines, durationSeconds);
    let cut = base.sections;
    let dur = base.dur;
    if (!cut.length) {
        dur = Math.max(dur, 60);
        cut = [{ start: 0, end: dur, chorus: false, role: ROLE.quiet }];
    }
    const plan = { duration: dur, secs: [], lineCount: safeLines.length };
    for (const s of cut) plan.secs.push({ start: s.start, end: s.end, chorus: s.chorus, role: s.role, shots: [], first: null });
    // 段落要提前一点开镜，给 bridge 与换场留时间；先让前一段结束在它起头。
    for (let si = 1; si < plan.secs.length; si++) {
        const at = plan.secs[si].start;
        let prev = 0;
        for (const l of safeLines) {
            const t = Number(l.startTime) || 0;
            if (t < at) prev = Math.max(prev, lineEnd(l));
        }
        const start = Math.min(at - 0.4, Math.max(prev + 0.3, at - 6));
        plan.secs[si].start = Math.max(start, plan.secs[si - 1].start + 1);
        plan.secs[si - 1].end = plan.secs[si].start;
    }
    const roleList = rolesOf(plan.secs);
    for (let si = 0; si < plan.secs.length; si++) {
        const s = plan.secs[si];
        s.role = roleList[si];
        s.shots = [{ bridge: true, sec: si, line: -1, at: s.start, seed: 900 + si * 17, words: [], hero: 0, idx: 0, hd: 0, next: 0, t0: 0, hasNext: false, wm: '', lays: [null, null, null], cjk: false }];
    }
    const lidx = new Array(plan.secs.length).fill(0);
    for (let li = 0; li < safeLines.length; li++) {
        const l = safeLines[li];
        const words = sceneWordsOf(l);
        if (!words.length) continue;
        let si = 0;
        for (let k = 0; k < plan.secs.length; k++) if (plan.secs[k].start <= (Number(l.startTime) || 0)) si = k;
        const hero = heroOf(words);
        const cuts = shotCuts(words);
        let from = 0;
        for (let ci = 0; ci < cuts.length; ci++) {
            const to = cuts[ci];
            const ws = words.slice(from, to);
            const sh = {
                bridge: false, sec: si, line: li, words: ws, first: ci === 0, lidx: lidx[si],
                seed: li * 31 + ci * 7 + 3, idx: 0, hasNext: false, wm: '', lays: [null, null, null], cjk: false,
                at: ci === 0 ? (Number(l.startTime) || 0) : ws[0].start - 0.12,
            };
            if (hero >= from && hero < to) { sh.hero = hero - from; sh.main = true; }
            else { sh.hero = heroOf(ws); sh.main = false; }
            sh.first = ci === 0;
            for (const w of ws) for (const ch of w.text) if (isHan(ch)) sh.cjk = true;
            plan.secs[si].shots.push(sh);
            from = to;
        }
        lidx[si]++;
    }
    for (const s of plan.secs) finishSection(s);
    return plan;
}

function finishSection(s) {
    const shots = s.shots;
    for (let i = 1; i < shots.length; i++) shots[i].at = Math.max(shots[i].at, shots[i - 1].at + 0.05);
    let idx = 0;
    let flow = NaN;
    for (let i = 0; i < shots.length; i++) {
        const sh = shots[i];
        sh.next = s.end;
        if (i + 1 < shots.length) { sh.next = shots[i + 1].at; sh.hasNext = true; }
        sh.t0 = sh.bridge ? sh.at - 1.2 : sh.at;
        if (!sh.bridge) {
            sh.idx = idx++;
            if (s.first == null) s.first = sh;
        }
        if (Number.isNaN(flow)) {
            flow = Math.PI / 2 * sign(rnd(sh.seed, 6) - 0.5) + (rnd(sh.seed, 8) - 0.5) * 0.4;
        } else {
            flow += (Math.PI / 2 * sign(Math.sin(flow)) - flow) * 0.3;
            flow += (rnd(sh.seed, 7) - 0.5) * 0.5;
        }
        sh.flow = flow;
        sh.lean = sign(rnd(sh.sec * 7 + 3, 43) - 0.5) * (1 - 2 * (sh.idx % 2));
    }
    for (let i = 0; i < shots.length; i++) {
        const sh = shots[i];
        sh.hd = clamp((sh.next - sh.at) * 0.3, 0.4, 1.1);
        if (i + 1 < shots.length) {
            const nx = shots[i + 1];
            sh.hd = Math.max(Math.min(sh.hd, (nx.next - nx.at) * 0.9), 0.05);
        }
        const pool = shots.filter((o) => !o.bridge && o.line !== sh.line && o.main);
        if (pool.length) {
            const o = pool[Math.floor(rnd(sh.seed, 19) * pool.length) % pool.length];
            sh.wm = o.words[o.hero].text;
        }
    }
}
