/**
 * Tingyu's independent kinetic typography renderer. Inspired only by the publicly
 * described behavior of 字潮 / Word Tide (Folium); no upstream scripts, LUTs,
 * shader, image, typeface or director presets are reused.
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import type { ProjectedLine, Scalar, StageContext, StageFrame } from '../stageContext';
import type { StageSize } from '../stageRuntime';

type Settings = Readonly<Record<string, Scalar>>;
type Token = { readonly text: string; readonly word: number; readonly from: number; readonly to: number };
type Piece = Token & { readonly x: number; readonly width: number; readonly scale: number };
type Row = { readonly pieces: readonly Piece[]; readonly width: number; readonly height: number };
type Design = { readonly rows: number; readonly aligns: readonly number[]; readonly angle: number;
    readonly hero: number; readonly graphic: number };

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const number = (value: Scalar | undefined, fallback: number, min: number, max: number) =>
    typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
const color = (value: Scalar | undefined, fallback: string) =>
    typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
const hexRgb = (hex: string) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
const alpha = (hex: string, a: number) => {
    const [r, g, b] = hexRgb(hex);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + clamp(a, 0, 1) + ')';
};
const mix = (a: string, b: string, amount: number) => {
    const ar = hexRgb(a), br = hexRgb(b);
    return '#' + ar.map((v, i) => Math.round(v + (br[i] - v) * amount).toString(16).padStart(2, '0')).join('');
};
const contrast = (a: string, b: string) => Math.abs(hexRgb(a).reduce((v, x, i) => v + x * [.21, .72, .07][i], 0)
    - hexRgb(b).reduce((v, x, i) => v + x * [.21, .72, .07][i], 0));
const fingerprint = (value: string) => {
    let h = 2166136261;
    for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
    return h >>> 0;
};
const easeOut = (x: number) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);

/** Independently designed poster compositions. Values specify row alignment, visual
 * density, leading and modest camera tilt; they are not imported upstream presets. */
const designs: readonly Design[] = [
    { rows: 1, aligns: [.5], angle: 0, hero: 1.12, graphic: 0 },
    { rows: 2, aligns: [0, 1], angle: 0, hero: 1.34, graphic: 1 },
    { rows: 3, aligns: [0, .5, 1], angle: -.045, hero: 1.25, graphic: 2 },
    { rows: 2, aligns: [.5, .5], angle: 0, hero: 1.52, graphic: 3 },
    { rows: 3, aligns: [1, 0, 1], angle: .055, hero: 1.18, graphic: 0 },
    { rows: 4, aligns: [0, .28, .58, 1], angle: -.03, hero: 1.28, graphic: 1 },
    { rows: 2, aligns: [1, 0], angle: .04, hero: 1.40, graphic: 2 },
    { rows: 3, aligns: [.5, .1, .5], angle: 0, hero: 1.55, graphic: 3 },
    { rows: 4, aligns: [1, .60, .25, 0], angle: .045, hero: 1.22, graphic: 0 },
    { rows: 3, aligns: [.1, .9, .1], angle: -.06, hero: 1.30, graphic: 1 },
    { rows: 2, aligns: [0, .2], angle: -.025, hero: 1.47, graphic: 2 },
    { rows: 4, aligns: [.5, 1, 0, .5], angle: 0, hero: 1.14, graphic: 3 },
    { rows: 3, aligns: [.5, .5, .5], angle: .065, hero: 1.43, graphic: 0 },
    { rows: 2, aligns: [.85, 1], angle: 0, hero: 1.30, graphic: 2 },
    { rows: 4, aligns: [.2, .8, .8, .2], angle: -.035, hero: 1.24, graphic: 3 },
    { rows: 3, aligns: [0, 0, 0], angle: 0, hero: 1.44, graphic: 1 },
];

const editorialPool = [0, 1, 3, 10, 13, 15];
const kineticPool = [2, 4, 5, 6, 8, 9, 11, 12, 14];
const allPool = designs.map((_, i) => i);
const selectDesign = (layout: Settings['layout'] | undefined, index: number) => {
    const pool = layout === 'editorial' ? editorialPool : layout === 'kinetic' ? kineticPool : allPool;
    return designs[pool[index % pool.length]];
};

export function splitWordTideLine(line: ProjectedLine): Token[] {
    // Map timings by exact sequential match in host display text. Never divide a
    // line into invented time intervals when only line timestamps are available.
    if (!line.words.length) return [{ text: line.text, word: -1, from: 0, to: 1 }];
    const out: Token[] = [];
    let cursor = 0;
    for (const [i, word] of line.words.entries()) {
        if (!word.text) continue;
        const at = line.text.indexOf(word.text, cursor);
        if (at < 0) continue;
        if (at > cursor) out.push({ text: line.text.slice(cursor, at), word: -1, from: 0, to: 1 });
        out.push({ text: word.text, word: i, from: 0, to: 1 });
        cursor = at + word.text.length;
    }
    if (cursor < line.text.length) out.push({ text: line.text.slice(cursor), word: -1, from: 0, to: 1 });
    return out.length ? out : [{ text: line.text, word: -1, from: 0, to: 1 }];
}

interface Cached {
    line: ProjectedLine; key: string; rows: readonly Row[]; scale: number; width: number; height: number;
}
const layouts = new WeakMap<CanvasRenderingContext2D, Cached>();
function measureRows(ctx: CanvasRenderingContext2D, line: ProjectedLine, key: string, fontFamily: string,
    fontWeight: number, boxW: number, boxH: number, fontSize: number, design: Design): Cached {
    const cached = layouts.get(ctx);
    if (cached && cached.line === line && cached.key === key) return cached;
    const tokens = splitWordTideLine(line);
    let longest = 0, hero = -1;
    for (let i = 0; i < tokens.length; i++) {
        if (tokens[i].word >= 0 && tokens[i].text.trim().length > 0) {
            const length = Array.from(tokens[i].text.trim()).length;
            if (length > longest) { longest = length; hero = i; }
        }
    }
    // Measure precisely in the same font stack and size used when drawing. Font
    // size may be shrunk globally later; hero scale remains a design proportion.
    const setFont = (scale: number) => { ctx.font = fontWeight + ' ' + (fontSize * scale) + 'px ' + fontFamily; };
    const measured = tokens.map((t, i) => {
        const scale = i === hero && tokens.length > 1 ? design.hero : 1;
        setFont(scale);
        return { ...t, width: ctx.measureText(t.text).width, scale };
    });
    const totalWidth = measured.reduce((n, t) => n + t.width, 0);
    const rowLimit = Math.min(boxW, Math.max(Math.min(boxW, fontSize * 1.8), totalWidth / design.rows * 1.15));
    const rows: Row[] = [];
    let pieces: Piece[] = [], width = 0, height = fontSize;
    const flush = () => {
        if (!pieces.length) return;
        rows.push({ pieces, width, height });
        pieces = []; width = 0; height = fontSize;
    };
    const append = (t: Token, scale: number, tokenWidth: number) => {
        if (pieces.length && width + tokenWidth > rowLimit) flush();
        pieces.push({ ...t, x: width, width: tokenWidth, scale });
        width += tokenWidth;
        height = Math.max(height, fontSize * scale);
    };
    for (const t of measured) {
        if (t.width <= rowLimit) {
            append(t, t.scale, t.width);
            continue;
        }
        // Bound wrapping for a long timed word or an un-timed whole sentence,
        // retaining the original timing index and fragment-relative sweep.
        setFont(t.scale);
        const graphemes = typeof Intl.Segmenter === 'function'
            ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t.text), x => x.segment)
            : Array.from(t.text);
        let part = '', from = 0;
        const metrics = graphemes.map(g => ctx.measureText(g).width);
        const sum = Math.max(1, metrics.reduce((n, n2) => n + n2, 0));
        let cumulative = 0, partStart = 0;
        for (let i = 0; i < graphemes.length; i++) {
            const g = graphemes[i];
            const candidate = part + g;
            if (part && ctx.measureText(candidate).width + width > rowLimit) {
                append({ text: part, word: t.word, from: partStart / sum, to: cumulative / sum },
                    t.scale, ctx.measureText(part).width);
                flush();
                part = ''; from = cumulative;
            }
            if (!part) partStart = from;
            part += g;
            cumulative += metrics[i];
        }
        if (part) append({ text: part, word: t.word, from: partStart / sum, to: 1 }, t.scale, ctx.measureText(part).width);
    }
    flush();
    const maxWidth = Math.max(1, ...rows.map(r => r.width));
    const sumHeight = Math.max(1, rows.reduce((n, r) => n + r.height * 1.21, 0));
    const scale = Math.min(1, boxW / maxWidth, boxH / sumHeight);
    const layout: Cached = { line, key, rows, scale, width: maxWidth * scale, height: sumHeight * scale };
    layouts.set(ctx, layout);
    return layout;
}

function drawBackdrop(ctx: CanvasRenderingContext2D, size: StageSize, bg: string, tint: string,
    clock: number, intensity: number, seed: number, low: boolean) {
    const w = size.width, h = size.height;
    const cx = w * (.43 + .12 * Math.sin(clock * .18)), cy = h * (.38 + .08 * Math.cos(clock * .21));
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * .9);
    grad.addColorStop(0, mix(bg, tint, .22 + intensity * .08));
    grad.addColorStop(.62, mix(bg, tint, .05 + intensity * .05));
    grad.addColorStop(1, bg);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = alpha(tint, .07 * intensity);
    const n = low ? 20 : 48;
    for (let i = 0; i < n; i++) {
        const x = ((Math.imul(seed + i + 1, 2246822519) >>> 0) % 1009) / 1009 * w;
        const y = ((Math.imul(seed + i + 3, 3266489917) >>> 0) % 991) / 991 * h;
        ctx.fillRect(x, y, 1.15, 1.15);
    }
}

function drawGraphic(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number,
    design: Design, tint: string, intensity: number, elapsed: number, power: number | null) {
    if (intensity === 0) return;
    // This motion is lyric-clock-driven editorial direction, not a fabricated
    // audio waveform. Only an available host power sample increases energy.
    const emphasis = (power ?? 0) * .22;
    ctx.strokeStyle = alpha(tint, clamp(.20 * intensity + emphasis, .03, .65));
    ctx.fillStyle = alpha(tint, clamp(.12 * intensity + emphasis, .03, .55));
    ctx.lineWidth = Math.max(1, Math.min(w, h) * .005);
    const margin = Math.max(2, Math.min(w, h) * .035);
    ctx.beginPath();
    switch (design.graphic) {
        case 0:
            ctx.moveTo(x + margin, y + h * .18);
            ctx.lineTo(x + margin, y + margin);
            ctx.lineTo(x + w * .24, y + margin);
            ctx.moveTo(x + w - margin, y + h * .82);
            ctx.lineTo(x + w - margin, y + h - margin);
            ctx.lineTo(x + w * .76, y + h - margin);
            ctx.stroke();
            break;
        case 1:
            ctx.fillRect(x + margin, y + h * .28, Math.max(1, margin * .7), h * .44);
            ctx.fillRect(x + w - margin * 2, y + h * .12, margin * .6, h * .15);
            break;
        case 2:
            ctx.moveTo(x + w * .06, y + h * .85);
            ctx.lineTo(x + w * .94, y + h * .15);
            ctx.stroke();
            break;
        default:
            ctx.ellipse(x + w * .5, y + h * .5, w * .42, h * .42, elapsed * .09, -.20, Math.PI * 1.16);
            ctx.stroke();
    }
}

function captionsFor(context: StageContext, line: ProjectedLine) {
    if (!context.appearance.showTranslation || context.appearance.subtitleContentMode === 'none') return [];
    return (context.appearance.subtitleContentMode === 'both' ? [line.translation, line.romanization]
        : context.appearance.subtitleContentMode === 'romanization' ? [line.romanization] : [line.translation]).filter(Boolean);
}

function showMetadata(ctx: CanvasRenderingContext2D, context: StageContext, area: StageSize['safeArea'], primary: string) {
    const { left, top, width, height } = area;
    const s = Math.max(6, Math.min(width * .078, height * .105, 36));
    ctx.fillStyle = primary;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = context.appearance.fontWeight + ' ' + s + 'px ' + context.appearance.fontFamily;
    if (context.track.title) ctx.fillText(context.track.title, left + width * .5, top + height * .45, width * .82);
    ctx.font = context.appearance.fontWeight + ' ' + s * .62 + 'px ' + context.appearance.fontFamily;
    ctx.globalAlpha = .72;
    if (context.track.artist) ctx.fillText(context.track.artist, left + width * .5, top + height * .59, width * .80);
}

/** Returns one deterministic Canvas frame; host StageRuntime owns scheduling,
 * visibility, disposal and first-frame receipt. No timers, input listeners or
 * untrusted assets are installed by the stage itself. */
export function drawWordTide(ctx: CanvasRenderingContext2D, context: StageContext, frame: StageFrame,
    size: StageSize, settings: Settings, _cover: CanvasImageSource | null): void {
    if (!(size.width > 0 && size.height > 0)) return;
    const area = size.safeArea;
    const appearance = context.appearance;
    const tint = color(settings.accentColor, appearance.theme.accent);
    const bg = color(appearance.theme.background, '#101018');
    const themed = color(appearance.theme.primary, '#ffffff');
    const opaque = settings.transparentBackground !== true && !appearance.transparent;
    const primary = opaque && contrast(themed, bg) < 100
        ? (contrast('#ffffff', bg) > contrast('#101018', bg) ? '#ffffff' : '#101018') : themed;
    const accent = opaque && contrast(tint, bg) < 90 ? mix(primary, tint, .30) : tint;
    const intensity = number(settings.intensity, 100, 0, 150) / 100;
    const qualityLow = appearance.quality === 'low';
    const trackSeed = fingerprint(context.track.instance);
    const clock = appearance.staticMode ? 0 : frame.lyricTime;
    const line = context.lyrics[frame.lineIndex];
    const lineIndex = Math.max(0, frame.lineIndex);
    const design = selectDesign(settings.layout, (trackSeed + lineIndex) >>> 0);

    ctx.save();
    try {
        ctx.clearRect(0, 0, size.width, size.height);
        if (opaque) drawBackdrop(ctx, size, bg, tint, clock, intensity, trackSeed, qualityLow);
        if (!(area.width > 3 && area.height > 3) || !appearance.showText) return;

        ctx.beginPath();
        ctx.rect(area.left, area.top, area.width, area.height);
        ctx.clip();
        if (!line || !line.text.trim()) {
            // Prelude and instrumental intervals never invent lyric content.
            // Real song name and artist are the only fallback text.
            showMetadata(ctx, context, area, primary);
            return;
        }
        const { left, top, width: w, height: h } = area;
        const captions = captionsFor(context, line);
        const padX = w * .10, padY = h * .09;
        const captionSize = Math.max(5, Math.min(w * .042, h * .055, 21) * appearance.subtitleScale);
        const capHeight = Math.min(h * .25, captions.length * captionSize * 1.45);
        const boxW = Math.max(1, w - padX * 2);
        const boxH = Math.max(1, h - padY * 2 - capHeight);
        const fontSize = Math.max(3, Math.min(w * .115, h * .15, 120)
            * appearance.lyricsScale * number(settings.lyricScale, 100, 70, 140) / 100);
        const family = appearance.fontFamily || 'sans-serif';
        const weight = appearance.fontWeight;
        ctx.font = weight + ' ' + fontSize + 'px ' + family;
        const metricsKey = ctx.measureText('字 Tide').width.toFixed(2);
        const key = [trackSeed, lineIndex, family, weight, metricsKey, boxW, boxH, fontSize, designs.indexOf(design)].join(':');
        const layout = measureRows(ctx, line, key, family, weight, boxW, boxH, fontSize, design);
        const lineAge = Math.max(0, frame.lyricTime - line.startTime);
        const transition = appearance.staticMode ? 1 : easeOut(lineAge / Math.max(.1, Math.min(.42, line.endTime - line.startTime)));
        const enter = 1 - transition;
        const power = frame.audio.available && !frame.paused && frame.audio.power != null ? frame.audio.power : null;
        drawGraphic(ctx, left + padX * .55, top + padY * .5, w - padX * 1.1, h - padY - capHeight,
            design, tint, intensity, lineAge, power);

        // Camera shifts inside the lyric safe box, with hard bounded translation.
        // A stable composition per line avoids randomly remounting on seek.
        const driftX = appearance.staticMode ? 0 : Math.sin(lineAge * 1.35 + lineIndex) * padX * .1 * intensity;
        const driftY = appearance.staticMode ? 0 : enter * padY * .38 * intensity;
        const scale = layout.scale;
        let y = top + padY + (boxH - layout.height) * .5 + driftY;
        for (const [rowIndex, row] of layout.rows.entries()) {
            const rowWidth = row.width * scale, rowHeight = row.height * scale;
            const align = design.aligns[rowIndex % design.aligns.length];
            const rowLeft = left + padX + (boxW - rowWidth) * align + driftX;
            ctx.save();
            ctx.translate(rowLeft + rowWidth * .5, y + rowHeight * .57);
            ctx.rotate((design.angle * .65 + design.angle * enter * .6) * intensity);
            ctx.textBaseline = 'middle';
            ctx.textAlign = 'left';
            for (const piece of row.pieces) {
                const x = -rowWidth * .5 + piece.x * scale;
                const pieceWidth = piece.width * scale;
                const word = piece.word >= 0 ? line.words[piece.word] : undefined;
                const active = !!word && piece.word === frame.wordIndex;
                const passed = !!word && (piece.word < frame.wordIndex || frame.lyricTime >= word.endTime);
                const fraction = active ? clamp((frame.wordProgress - piece.from) / Math.max(.0001, piece.to - piece.from), 0, 1) : 0;
                // Timed word arrival and release stay in their real interval.
                const arrival = active && !appearance.staticMode ? Math.sin(Math.PI * frame.wordProgress) * .10 * fontSize * scale * intensity : 0;
                ctx.font = weight + ' ' + fontSize * scale * piece.scale + 'px ' + family;
                ctx.globalAlpha = word ? (passed || active ? 1 : .52) : .92;
                ctx.fillStyle = primary;
                ctx.fillText(piece.text, x, -arrival);
                if (active && fraction > 0 && pieceWidth > 0) {
                    ctx.save();
                    ctx.beginPath();
                    ctx.rect(x, -rowHeight - arrival, pieceWidth * fraction, rowHeight * 2);
                    ctx.clip();
                    // Small directional duplicate gives a soft chromatic edge
                    // without relying on costly blur/post-processing shaders.
                    if (!qualityLow && intensity > .1) {
                        ctx.globalAlpha = .26 * Math.min(intensity, 1);
                        ctx.fillStyle = tint;
                        ctx.fillText(piece.text, x - Math.min(2, fontSize * scale * .025), -arrival + .5);
                    }
                    ctx.globalAlpha = 1; ctx.fillStyle = accent;
                    ctx.fillText(piece.text, x, -arrival);
                    ctx.restore();
                }
            }
            ctx.restore();
            y += rowHeight * 1.21;
        }
        if (captions.length) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.font = weight + ' ' + captionSize + 'px ' + family;
            ctx.fillStyle = primary; ctx.globalAlpha = .8;
            captions.forEach((text, i) => {
                ctx.fillText(text, left + w * .5, top + h - padY - capHeight + (i + .5) * capHeight / captions.length, boxW);
            });
        }
    } finally {
        ctx.restore();
    }
}
