/**
 * 换景的 Canvas 2D 渲染器：Cloudy internal/app/stage_scene* 的复古纸感组移植。
 * 布景只由 plan（scene.mjs）与歌词时间 t 决定；不读时钟、不写宿主 DOM。
 * 颜色用 [r,g,b,a] 表示，alpha 为 0..1；绘制时与 this.a 相乘。
 */
import {
    ROLE, SET, MODE, clamp, mix, eoc, eio, backOut, rnd, sign,
    planScene, heroOf, spreadWords,
} from './scene.mjs';

export const INTENSITY_AMP = Object.freeze({ calm: 0.65, normal: 1, chaotic: 1.35 });
const TAU = Math.PI * 2;
const SCENE_REF = 100;

const hex = (s) => {
    let v = String(s ?? '').replace('#', '').trim();
    if (v.length === 3) v = v.split('').map((x) => x + x).join('');
    if (v.length === 4) v = v.slice(0, 3).split('').map((x) => x + x).join('') + v[3] + v[3];
    if (v.length === 6) v += 'ff';
    if (!/^[0-9a-fA-F]{8}$/.test(v)) return [0, 0, 0, 1];
    return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16), parseInt(v.slice(6, 8), 16) / 255];
};

const C = Object.freeze({
    white: [255, 255, 255, 1], black: [0, 0, 0, 1],
    txtNote: hex('#1f2a5a'), invNote: hex('#fffaf0'), paperNote: hex('#f6f3ea'),
    txtStrands: hex('#221e1a'), invStrands: hex('#efe8d6'), inkStrands: hex('#2a2520'), paperStrands: hex('#ebe4d3'),
    inkClip: hex('#141414'), newsprint: hex('#e7e3da'), paperStamp: hex('#fbfaf4'),
    penRed: hex('#d0342c'), penBlue: hex('#2f4ea8'), stampRed: hex('#c23b2f'),
    tapeWhite: hex('#fbfaf6'), yellow: hex('#f6df6b'), yellowTop: hex('#eccf4f'),
    shade: hex('#674929'), sun: hex('#fff9db'),
});

const clamp01 = (v) => clamp(v, 0, 1);
const cssRgb = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const cssRgba = (c, alpha = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${clamp(c[3] * alpha, 0, 1)})`;
const alphaOf = (c, a) => [c[0], c[1], c[2], clamp(a, 0, 1)];
const mixColor = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)];

/** 接受 #rgb/#rrggbb/#rrggbbaa 或浏览器能解析的颜色字符串（主题色可能是 rgb()）。 */
let probeCtx = null;
export function parseColor(value, fallback = C.black) {
    if (Array.isArray(value) && value.length >= 3) return [value[0], value[1], value[2], value[3] ?? 1];
    const raw = String(value ?? '').trim();
    if (/^#[0-9a-f]+$/i.test(raw) && [4, 5, 7, 9].includes(raw.length)) return hex(raw);
    if (/^rgba?\(/i.test(raw)) {
        const nums = raw.replace(/^rgba?\(|\)$/gi, '').split(/[\s,\/]+/).filter(Boolean).map(Number);
        if (nums.length >= 3 && nums.slice(0, 3).every(Number.isFinite)) return [nums[0], nums[1], nums[2], nums.length > 3 && Number.isFinite(nums[3]) ? nums[3] : 1];
    }
    if (typeof document !== 'undefined') {
        try {
            if (!probeCtx) {
                const cv = document.createElement('canvas'); cv.width = cv.height = 1;
                probeCtx = cv.getContext('2d');
            }
            probeCtx.fillStyle = '#000000';
            probeCtx.fillStyle = raw;
            const normalised = String(probeCtx.fillStyle).toLowerCase();
            if (normalised !== '#000000' || raw === 'black' || raw === '#000' || raw === '#000000') return parseColor(normalised, fallback);
        } catch { /* fall through */ }
    }
    return fallback;
}

function hslOf(c) {
    const r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const l = (mx + mn) / 2;
    if (mx === mn) return { h: 0, s: 0, l };
    const d = mx - mn;
    const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    let h;
    if (mx === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (mx === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return { h: h / 6, s, l };
}
function hslColor(h, s, l) {
    h -= Math.floor(h);
    let q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = (t) => {
        t -= Math.floor(t);
        let v;
        if (t < 1 / 6) v = p + (q - p) * 6 * t;
        else if (t < 0.5) v = q;
        else if (t < 2 / 3) v = p + (q - p) * (2 / 3 - t) * 6;
        else v = p;
        return Math.round(clamp(v * 255, 0, 255));
    };
    return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3), 1];
}

/** 与 Cloudy scenePalette 相同：a 取主题强调色（色相不变、饱和度钳到 .45–.9），b 是用户选的朱砂色。 */
export function buildPalette(themeAccent, accentHex) {
    const b = parseColor(accentHex, C.penRed);
    const accent = parseColor(themeAccent, b);
    const { h, s } = hslOf(accent);
    const sat = clamp(s, 0.45, 0.9);
    return {
        a: hslColor(h, sat, 0.6),
        b,
        bg: hslColor(h, sat, 0.6),
        ink: hslColor(h + 0.55, 0.65, 0.2),
        slab: hslColor(h + 0.42, 0.7, 0.6),
    };
}

const sim = (x = 0, y = 0, r = 0, s = 1) => ({ x, y, r, s });
const simT = (x, y) => ({ x, y, r: 0, s: 1 });
const simOf = (a, b) => {
    const c = Math.cos(a.r), sn = Math.sin(a.r);
    return { x: a.x + a.s * (c * b.x - sn * b.y), y: a.y + a.s * (sn * b.x + c * b.y), r: a.r + b.r, s: a.s * b.s };
};
const simInv = (a) => {
    const s = 1 / a.s, c = Math.cos(-a.r), sn = Math.sin(-a.r);
    return { x: -s * (c * a.x - sn * a.y), y: -s * (sn * a.x + c * a.y), r: -a.r, s };
};
const simApply = (a, x, y) => {
    const c = Math.cos(a.r), sn = Math.sin(a.r);
    return [a.x + a.s * (c * x - sn * y), a.y + a.s * (sn * x + c * y)];
};

const rand = (seed) => {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};

function canvasOf(w, h) {
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil(w));
    cv.height = Math.max(1, Math.ceil(h));
    return cv;
}
function roundRectPath(ctx, x, y, w, h, r) {
    if (!(w > 0) || !(h > 0)) return false;
    const rr = Math.max(0, Math.min(Number(r) || 0, Math.min(w, h) / 2));
    ctx.beginPath();
    if (rr <= 0.01) { ctx.rect(x, y, w, h); return true; }
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
    return true;
}

// Paper grain, fibres, copier specks and vignette tiles are seeded once and reused.
function makeGrainTile(size = 160, seed = 515) {
    const cv = canvasOf(size, size);
    const c = cv.getContext('2d');
    const img = c.createImageData(size, size);
    const rr = rand(seed);
    for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.floor(rr() * 256);
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    return cv;
}

function makeFibresTile(n = 384) {
    const cv = canvasOf(n, n);
    const c = cv.getContext('2d');
    const img = c.createImageData(n, n);
    const rr = rand(721);
    const put = (x, y, r, g, b, a) => {
        x = ((Math.round(x) % n) + n) % n; y = ((Math.round(y) % n) + n) % n;
        const i = (y * n + x) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = a;
    };
    for (let k = 0; k < 240; k++) {
        let x = rr() * n, y = rr() * n;
        let a = rr() * Math.PI;
        const bend = (rr() - 0.5) * 0.12;
        const light = rr() < 0.333;
        const len = 6 + rr() * 22;
        for (let d = 0; d < len; d += 0.5) {
            a += bend; x += Math.cos(a) * 0.5; y += Math.sin(a) * 0.5;
            if (light) put(x, y, 255, 252, 244, 110); else put(x, y, 70, 52, 34, 40);
        }
    }
    c.putImageData(img, 0, 0);
    return cv;
}

function makeSpecksTile(n = 256) {
    const cv = canvasOf(n, n);
    const c = cv.getContext('2d');
    const img = c.createImageData(n, n);
    const rr = rand(903);
    const put = (x, y, a) => {
        x = ((x % n) + n) % n; y = ((y % n) + n) % n;
        const i = (y * n + x) * 4;
        img.data[i] = 20; img.data[i + 1] = 18; img.data[i + 2] = 16; img.data[i + 3] = Math.max(img.data[i + 3], a);
    };
    for (let k = 0; k < 60; k++) {
        const x = Math.floor(rr() * n), y = Math.floor(rr() * n), s = 1 + Math.floor(rr() * 2);
        const a = 140 + Math.floor(rr() * 100);
        for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) put(x + dx, y + dy, a);
    }
    const streak = Math.floor(rr() * n);
    for (let y = 0; y < n; y++) put(streak, y, 26);
    c.putImageData(img, 0, 0);
    return cv;
}

function makeVignetteTile(color, n = 128) {
    const cv = canvasOf(n, n);
    const c = cv.getContext('2d');
    const img = c.createImageData(n, n);
    for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
            const d = Math.hypot(x / (n / 2) - 1, y / (n / 2) - 1);
            let a = clamp((d - 0.45) / 1.25, 0, 1);
            a = a * a * (3 - 2 * a);
            const i = (y * n + x) * 4;
            img.data[i] = color[0]; img.data[i + 1] = color[1]; img.data[i + 2] = color[2]; img.data[i + 3] = Math.round(255 * a);
        }
    }
    c.putImageData(img, 0, 0);
    return cv;
}

/** 建一个绑定到 canvas 的换景引擎。hooks.onNeedPaint 在封面异步到位时通知宿主重绘。 */
export function createSceneEngine(canvas, hooks = {}) {
    return new SceneEngine(canvas, hooks);
}

/** 静态预览里代表“这一行唱到后半”的歌词时间。 */
export function staticTimeFor(lines, index) {
    const line = Array.isArray(lines) ? lines[index] : null;
    if (!line) return 0;
    const ws = Array.isArray(line.words) ? line.words : [];
    const start = Number(line.startTime) || 0;
    const end = Number(line.endTime) || start + 2;
    let last = start;
    for (const w of ws) last = Math.max(last, Number(w.startTime) || 0);
    return Math.min(Math.max(start + 0.45, last + 0.3), Math.max(start + 0.5, end - 0.05));
}

class SceneEngine {
    constructor(canvas, hooks = {}) {
        this.canvas = canvas;
        this.hooks = hooks;
        // The app's composited front surface has native/DOM overlays and may be hidden during handoff.
        // A low-latency desynchronized canvas can bypass that composition and expose a cleared buffer.
        this.ctx = canvas.getContext('2d', { alpha: true, desynchronized: hooks.composited !== true });
        if (!this.ctx) throw new Error('2d-context-unavailable');
        this.W = 0; this.H = 0; this.dpr = 1;
        this.lines = []; this.duration = 0; this.plan = null;
        this.fontStack = '';
        this.fontWeight = 800;
        this.wordColorOf = null; this.wordColorsKey = ''; this.keywordColorCache = new Map();
        this.theme = null; this.themeAccent = ''; this.accentHex = '';
        this.options = null; this.display = null; this.surface = null;
        this.palette = buildPalette('#c7362f', '#c7362f');
        this.pal = this.palette;
        this.showText = true; this.fontScale = 1; this.transparent = false;
        this.stampText = '已刊';
        this.geomKey = '';
        this.sizeKey = '';
        this.textCache = new Map();
        this.measureCanvas = canvasOf(1, 1);
        this.measureCtx = this.measureCanvas.getContext('2d');
        this.tiles = { grain: null, fibres: null, specks: null, vignette: new Map() };
        this.patterns = new Map();
        this.strandCache = new Map();
        this.tornCache = new Map();
        this.halftoneCache = new Map();
        this.newsprint = null; this.newsprintKey = '';
        this.fallbackCanvas = null; this.fallbackKey = '';
        this.coverUrl = ''; this.cover = null; this.coverToken = 0;
        // per-frame fields
        this.t = 0; this.still = false; this.off = false; this.a = 1; this.lyricA = 1;
        this.misreg = null; this.letters = null; this.panned = false; this.beat = 1;
        this.amp = 1; this.scroll = 1;
    }

    /** 设置逻辑尺寸与设备像素比。改变尺寸会让排字、报纸与半调网屏重排。 */
    setSize(width, height, dpr = 1) {
        const w = Math.max(1, Number(width) || 0);
        const h = Math.max(1, Number(height) || 0);
        const ratio = clamp(Number(dpr) || 1, 0.5, 2);
        const key = `${w}|${h}|${ratio}`;
        if (key === this.sizeKey) return;
        this.sizeKey = key;
        this.W = w; this.H = h; this.dpr = ratio;
        this.canvas.width = Math.max(1, Math.round(w * ratio));
        this.canvas.height = Math.max(1, Math.round(h * ratio));
        this.canvas.style.width = '100%';
        this.canvas.style.height = '100%';
        this.geomKey = '';
        this.clearLayouts();
        this.strandCache.clear();
        this.newsprint = null; this.newsprintKey = '';
        this.halftoneCache.clear();
        this.fallbackCanvas = null; this.fallbackKey = '';
        this.patterns.clear();
    }

    clearLayouts() {
        if (!this.plan) return;
        for (const sec of this.plan.secs) for (const sh of sec.shots) sh.lays = [null, null, null];
    }

    /** 把 Folia 每次 onChange 读到的值交给引擎；对象按引用比较来避免重建 plan。 */
    update({ lines, duration, theme, fontStack, fontWeight, display, options, surface, stampText, wordColorOf, wordColorsKey }) {
        const nextLines = Array.isArray(lines) ? lines : [];
        const nextDur = Number(duration) || 0;
        const nextFont = String(fontStack || '');
        const nextAccent = options?.accentColor || '#c7362f';
        const nextThemeAccent = String(theme?.accentColor ?? '');
        if (nextLines !== this.lines || nextDur !== this.duration) {
            this.lines = nextLines; this.duration = nextDur;
            this.plan = planScene(nextLines, nextDur);
            this.clearLayouts();
        }
        if (nextFont !== this.fontStack) {
            this.fontStack = nextFont;
            this.textCache.clear();
            this.clearLayouts();
        }
        const rawWeight = Number(fontWeight);
        const nextWeight = Number.isFinite(rawWeight) && rawWeight > 0 ? Math.min(900, Math.max(100, Math.round(rawWeight))) : 800;
        if (nextWeight !== this.fontWeight) {
            this.fontWeight = nextWeight;
            this.textCache.clear();
            this.clearLayouts();
        }
        const nextColorsKey = typeof wordColorsKey === 'string' ? wordColorsKey : '';
        const nextResolver = typeof wordColorOf === 'function' ? wordColorOf : null;
        if (nextColorsKey !== this.wordColorsKey || (!this.wordColorOf && nextResolver)) {
            this.wordColorsKey = nextColorsKey;
            this.wordColorOf = nextResolver;
            this.keywordColorCache.clear();
        } else if (this.wordColorOf && nextResolver) {
            this.wordColorOf = nextResolver;
        }
        this.theme = theme || null;
        this.stampText = typeof stampText === 'string' && stampText.trim() ? stampText : '已刊';
        this.options = options || null; this.display = display || null; this.surface = surface || null;
        this.showText = display?.showText !== false;
        this.fontScale = Number.isFinite(Number(display?.lyricsFontScale)) ? Number(display.lyricsFontScale) : 1;
        this.transparent = Boolean(options?.transparentBackground || surface?.transparent);
        if (nextAccent !== this.accentHex || nextThemeAccent !== this.themeAccent) {
            this.accentHex = nextAccent;
            this.themeAccent = nextThemeAccent;
            this.palette = buildPalette(nextThemeAccent, nextAccent);
            this.fallbackCanvas = null; this.fallbackKey = '';
        }
        const op = options || {};
        const geom = [this.sizeKey, this.fontStack, this.fontWeight, op.intensity || 'normal', Number(op.lyricScale) || 100, this.fontScale, this.surface?.rearReading ? JSON.stringify(this.surface.rearReading) : ''].join('|');
        if (geom !== this.geomKey) {
            this.geomKey = geom;
            this.clearLayouts();
        }
    }

    setCover(url) {
        const next = url ? String(url) : '';
        if (next === this.coverUrl) return false;
        this.coverUrl = next; this.cover = null;
        const token = ++this.coverToken;
        if (!next || typeof Image === 'undefined') return true;
        const img = new Image();
        img.decoding = 'async';
        img.onload = () => {
            if (token !== this.coverToken) return;
            this.cover = img;
            this.hooks.onNeedPaint?.();
        };
        img.onerror = () => {
            if (token !== this.coverToken) return;
            this.cover = null;
            this.hooks.onNeedPaint?.();
        };
        img.src = next;
        return true;
    }

    /** 画一帧。t 是歌词时间（秒）；still 为 true 时布景与入场停住，只保留无动画的定格。 */
    render(t, { still = false } = {}) {
        if (!this.ctx || !this.plan || !this.options || this.W < 2 || this.H < 2) return;
        const ctx = this.ctx;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.restore();
        ctx.save();
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        this.t = Number(t) || 0;
        this.still = Boolean(still);
        this.off = false;
        this.a = 1;
        this.lyricA = this.showText ? 1 : 0;
        this.misreg = null; this.letters = null; this.panned = false; this.beat = 1;
        this.pal = this.palette;
        this.amp = INTENSITY_AMP[this.options.intensity] || 1;
        this.scroll = clamp(Number(this.options.scrollSpeed) / 100, 0, 2);
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
        ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.shadowBlur = 0;
        try {
            this.frame();
        } finally {
            ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.shadowBlur = 0;
            ctx.restore();
        }
    }

    /** 用宿主 theme.wordColors 预留的关键词色；未命中返回 null，缓存按词文本去重。 */
    keywordColor(wordText) {
        if (!this.wordColorOf) return null;
        const key = String(wordText ?? '');
        if (!key || !key.trim()) return null;
        if (this.keywordColorCache.has(key)) return this.keywordColorCache.get(key);
        let out = null;
        try {
            const raw = this.wordColorOf(key);
            if (typeof raw === 'string' && raw.trim()) out = parseColor(raw.trim(), null);
        } catch { out = null; }
        if (this.keywordColorCache.size > 512) this.keywordColorCache.clear();
        this.keywordColorCache.set(key, out);
        return out;
    }

    text(str) {
        const s = String(str ?? '');
        let t = this.textCache.get(s);
        if (!t) {
            this.measureCtx.font = `${this.fontWeight} 100px ${this.fontStack || 'sans-serif'}`;
            t = { s, w: this.measureCtx.measureText(s).width };
            this.textCache.set(s, t);
        }
        return t;
    }

    // ---- transforms, clipping and low-level paint ----
    in(f, fn) {
        const ctx = this.ctx;
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.r);
        ctx.scale(f.s, f.s);
        try { fn(); } finally { ctx.restore(); }
    }
    withAlpha(k, fn) {
        const saved = this.a;
        this.a *= clamp(k, 0, 1);
        if (this.a > 0.002) { try { fn(); } finally { this.a = saved; } }
        else this.a = saved;
    }
    fillColor(c) {
        this.ctx.fillStyle = cssRgb(c);
        this.ctx.globalAlpha = clamp(this.a * (c[3] ?? 1), 0, 1);
    }
    strokeColor(c) {
        this.ctx.strokeStyle = cssRgb(c);
        this.ctx.globalAlpha = clamp(this.a * (c[3] ?? 1), 0, 1);
    }
    clipRect(x, y, w, h, radius, fn) {
        if (!(w > 0) || !(h > 0)) return;
        const ctx = this.ctx;
        ctx.save();
        if (roundRectPath(ctx, x, y, w, h, radius)) {
            ctx.clip();
            try { fn(); } finally { ctx.restore(); }
        } else ctx.restore();
    }
    clipIn(f, r, radius, fn) {
        this.in(f, () => {
            this.clipRect(r.x, r.y, r.w, r.h, radius, () => this.in(simInv(f), fn));
        });
    }
    rect(x, y, w, h, c) {
        if (!(w > 0) || !(h > 0)) return;
        this.fillColor(c);
        this.ctx.fillRect(x, y, w, h);
        this.ctx.globalAlpha = 1;
    }
    rrect(x, y, w, h, radius, c) {
        if (!(w > 0) || !(h > 0)) return;
        const ctx = this.ctx;
        ctx.save();
        if (roundRectPath(ctx, x, y, w, h, radius)) {
            this.fillColor(c);
            ctx.fill();
        }
        ctx.restore();
        ctx.globalAlpha = 1;
    }
    circle(x, y, r, c) {
        if (!(r > 0)) return;
        const ctx = this.ctx;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
        this.fillColor(c); ctx.fill(); ctx.globalAlpha = 1;
    }
    ring(x, y, r, width, c) {
        if (!(r > 0) || !(width > 0)) return;
        const ctx = this.ctx;
        ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
        ctx.lineWidth = width; this.strokeColor(c); ctx.stroke(); ctx.globalAlpha = 1;
    }
    line(x0, y0, x1, y1, width, c) {
        const ctx = this.ctx;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        ctx.lineWidth = width; this.strokeColor(c); ctx.stroke(); ctx.globalAlpha = 1;
    }
    strokeRect(x, y, w, h, radius, width, c) {
        if (!(w > 0) || !(h > 0) || !(width > 0)) return;
        const ctx = this.ctx;
        ctx.save();
        if (roundRectPath(ctx, x, y, w, h, radius)) {
            ctx.lineWidth = width; this.strokeColor(c); ctx.stroke();
        }
        ctx.restore(); ctx.globalAlpha = 1;
    }
    segment(x0, y0, x1, y1, width, c) {
        if (width <= 0) return;
        this.line(x0, y0, x1, y1, width, c);
    }
    fillBg(c) {
        this.rect(-this.W * 0.15, -this.H * 0.15, this.W * 1.3, this.H * 1.3, c);
    }

    // ---- typography and layouts ----
    font(size) {
        this.ctx.font = `${this.fontWeight} ${size}px ${this.fontStack || 'sans-serif'}`;
    }
    drawWord(t, size, x, y, rot, k, c) { this.drawWordXY(t, size, x, y, rot, k, k, c); }
    drawWordXY(t, size, x, y, rot, kx, ky, c) {
        if (!t || !c || this.a <= 0.002 || !t.s) return;
        if (!(size > 0) || Math.abs(kx) < 1e-5 || Math.abs(ky) < 1e-5) return;
        const ctx = this.ctx;
        ctx.save();
        ctx.translate(x, y); ctx.rotate(rot); ctx.scale(kx, ky);
        this.font(size);
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        const baseline = size * 0.35;
        const alpha = clamp(this.a * (c[3] ?? 1), 0, 1);
        if (this.transparent) {
            // 透明背景下，用一圈纸色柔边让深色墨字在任意宿主背景上仍读得清。
            ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(2, size * 0.075);
            ctx.strokeStyle = 'rgba(250,247,240,0.86)'; ctx.globalAlpha = alpha;
            ctx.strokeText(t.s, 0, baseline);
        }
        ctx.fillStyle = cssRgb(c); ctx.globalAlpha = alpha;
        ctx.fillText(t.s, 0, baseline);
        ctx.restore();
        ctx.globalAlpha = 1;
    }

    mess(k) {
        const m = 1.4; // 复古纸感组的词句松散度（Cloudy sceneMess[1]）
        const a = this.amp || 1;
        if (a < 1) return m * (1 - (1 - a) / 0.35 * 0.75);
        return m * (1 + (a - 1) / 0.35 * 0.8);
    }

    layout(s, k) {
        if (s.lays[k]) return s.lays[k];
        const { W, H } = this;
        // Local rear reading area excludes clock/controls. Paper and animated scene remain full-sized.
        const rear = this.surface?.rearReading;
        const rw=rear?.width??W,rh=rear?.height??H;
        const modes = {
            [SET.note]: [MODE.row, MODE.row, MODE.stack],
            [SET.strands]: [MODE.column, MODE.tilt, MODE.column],
            [SET.clip]: [MODE.tilt, MODE.row, MODE.stack],
        };
        let mode = modes[k][s.idx % 3];
        if (!s.cjk && mode === MODE.column) mode = MODE.tilt;
        // A vertical CJK strand is intentional on the main stage, not legible on the small
        // camera-side panel. Use horizontal words with the original shot/scene timing and marks.
        if (rear && mode === MODE.column) mode=MODE.row;
        const heroK = rear ? 1.35 : k === SET.strands ? 1.6 : 1.8;
        let f0 = rear?Math.min(rw*0.125,rh*0.24):Math.min(W * 0.068, H * 0.15);
        if (s.cjk) f0 = rear?Math.min(rw*0.14,rh*0.25):Math.min(W * 0.08, H * 0.15);
        f0 *= (Number(this.options?.lyricScale) || 100) / 100 * (this.fontScale || 1);
        const rel = (i) => (i === s.hero ? heroK : s.words[i].part ? 0.7 : 1);
        const L = { items: [], rot: 0, f: f0, cx: 0, cy: 0, column: false, x0: 0, y0: 0, x1: 0, y1: 0 };
        const frame = () => ({ x: L.cx, y: L.cy, r: L.rot, s: 1 });
        L.frame = frame;
        L.bw = () => L.x1 - L.x0; L.bh = () => L.y1 - L.y0;
        L.bcx = () => (L.x0 + L.x1) / 2; L.bcy = () => (L.y0 + L.y1) / 2;
        if (mode === MODE.column) {
            const chars = [];
            for (let i = 0; i < s.words.length; i++) {
                const w = s.words[i];
                for (const ch of w.text) if (!/\s/u.test(ch)) chars.push({ t: this.text(ch), wi: i, r: rel(i) });
            }
            const cols = chars.length > 6 ? 2 : 1;
            const per = Math.ceil(chars.length / cols);
            const colH = (a) => a.reduce((h, c) => h + c.r * f0 * 1.04, 0);
            const groups = [];
            let tallest = 0;
            for (let c = 0; c < cols; c++) {
                const a = chars.slice(Math.min(c * per, chars.length), Math.min((c + 1) * per, chars.length));
                groups.push(a); tallest = Math.max(tallest, colH(a));
            }
            const sc = Math.min(1, H * 0.74 / Math.max(tallest, 1));
            const f = f0 * sc;
            L.f = f;
            for (let c = 0; c < groups.length; c++) {
                const a = groups[c];
                let x = 0;
                if (cols > 1) { x = f * 1.05; if (c === 1) x = -f * 1.05; }
                let y = -colH(a) * sc / 2;
                if (c === 1) y += f * 0.9;
                if (cols === 2) y -= f * 0.45;
                for (const ch of a) {
                    const sz = ch.r * f;
                    L.items.push({ t: ch.t, wi: ch.wi, cx: x, cy: y + sz * 0.52, size: sz, w: sz, rot: 0, hero: ch.wi === s.hero });
                    y += sz * 1.04;
                }
            }
            L.column = true;
        } else {
            const mess = this.mess(k);
            const ws = s.words.map((w, i) => {
                const t = this.text(w.text);
                let size = rel(i) * f0;
                if (i !== s.hero) size *= 1 + (rnd(s.seed, 300 + i) - 0.5) * 0.22 * Math.min(mess, 1.5);
                const tw = t.w * size / SCENE_REF;
                return { t, wi: i, size, tw, adv: tw + (w.space ? size * 0.3 : 0) };
            });
            let n = 1;
            if (mode === MODE.stack) n = 2;
            else if (mess >= 0.9 && ws.length >= 5) { n = 2; if (ws.length >= 8 && mess >= 1.2) n = 3; }
            if(rear){const total=ws.reduce((sum,w)=>sum+w.adv,0);n=ws.length>=2&&total>rw*.86?Math.min(2,ws.length):1;}
            const rows = sceneRows(ws, n, (w) => Array.from(s.words[w.wi].text).length);
            const rowW = (r) => r.reduce((sum, x) => sum + x.adv, 0);
            let maxW = W * 0.84;
            if (mode === MODE.tilt) maxW = W * 0.78;
            if(rear)maxW=rw*.82;
            let widest = 0;
            for (const r of rows) widest = Math.max(widest, rowW(r));
            const rearHeight=rear?rows.reduce((sum,r)=>sum+r.reduce((mx,x)=>Math.max(mx,x.size*1.02),0),0)+f0*.14*mess*(rows.length-1):0;
            const sc = Math.min(1, maxW / Math.max(widest, 1),rear?rh*.70/Math.max(1,rearHeight):1);
            L.f = f0 * sc;
            const rowH = rows.map((r) => r.reduce((mx, x) => Math.max(mx, x.size * sc * 1.02), 0));
            const gap = f0 * sc * 0.14 * mess;
            let totH = gap * (rows.length - 1) + rowH.reduce((a, b) => a + b, 0);
            let top = -totH / 2;
            for (let ri = 0; ri < rows.length; ri++) {
                const r = rows[ri];
                const fr = ri;
                let shift = (rnd(s.seed, 120 + fr) - 0.5) * (rear?rw*.025:W*.06) * mess;
                if (rows.length > 1) shift += (rear?rw*.02:W*.05) * (fr * 2 / (rows.length - 1) - 1);
                const rr = (rnd(s.seed, 130 + fr) - 0.5) * 0.06 * mess;
                let x = -rowW(r) * sc / 2 + shift;
                const base = top + rowH[ri] * 0.86;
                const rcx = shift, rcy = top + rowH[ri] / 2;
                const c = Math.cos(rr), sn = Math.sin(rr);
                for (const w of r) {
                    const size = w.size * sc, tw = w.tw * sc;
                    const fw = w.wi;
                    let wr = (rnd(s.seed, 140 + fw) - 0.5) * 0.07 * mess;
                    if (w.wi === s.hero) wr *= 0.5;
                    const dx = x + tw / 2 - rcx;
                    const dy = base - size * 0.35 + (rnd(s.seed, 160 + fw) - 0.5) * size * 0.1 * mess - rcy;
                    L.items.push({ t: w.t, wi: w.wi, cx: rcx + dx * c - dy * sn, cy: rcy + dx * sn + dy * c, size, w: tw, rot: rr + wr, hero: w.wi === s.hero });
                    x += w.adv * sc;
                }
                top += rowH[ri] + gap;
            }
            if (mode === MODE.tilt) {
                L.rot = s.lean * (k === SET.strands ? 0.08 + rnd(s.seed, 42) * 0.08 : 0.13 + rnd(s.seed, 42) * 0.1);
            }
        }
        const ox = rnd(s.seed, 3) - 0.5, oy = rnd(s.seed, 4) - 0.5;
        L.cx = W / 2 + ox * W * 0.08;
        L.cy = H * 0.5;
        if (k === SET.strands) {
            const side = s.idx % 2 === 1 ? -1 : 1;
            L.cx = W / 2 + side * W * 0.12 * (L.column ? 1 : 0.3);
        }
        L.cy += oy * H * 0.06;
        if(rear){L.cx=rear.centerX+ox*rw*.025;L.cy=rear.centerY+oy*rh*.03;L.rot*=.55;}
        L.x0 = Infinity; L.y0 = Infinity; L.x1 = -Infinity; L.y1 = -Infinity;
        for (const it of L.items) {
            let x0, y0, x1, y1;
            if (L.column) { x0 = it.cx - it.size / 2; y0 = it.cy - it.size / 2; x1 = it.cx + it.size / 2; y1 = it.cy + it.size / 2; }
            else { x0 = it.cx - it.w / 2; y0 = it.cy - it.size * 0.51; x1 = it.cx + it.w / 2; y1 = it.cy + it.size * 0.49; }
            L.x0 = Math.min(L.x0, x0); L.y0 = Math.min(L.y0, y0); L.x1 = Math.max(L.x1, x1); L.y1 = Math.max(L.y1, y1);
        }
        if (!L.items.length) { L.x0 = L.y0 = L.x1 = L.y1 = 0; }
        s.lays[k] = L;
        return L;
    }

    heroBox(L) {
        let x0 = Infinity, x1 = -Infinity, size = 0, cy = 0, ok = false;
        for (const it of L.items) {
            if (!it.hero) continue;
            if (L.column) return { x: it.cx - it.size * 0.56, y: it.cy - it.size * 0.56, w: it.size * 1.12, h: it.size * 1.12, ok: true };
            x0 = Math.min(x0, it.cx - it.w / 2); x1 = Math.max(x1, it.cx + it.w / 2); size = it.size; cy = it.cy; ok = true;
        }
        return { x: x0 - size * 0.08, y: cy - size * 0.51, w: x1 - x0 + size * 0.16, h: size * 1.04, ok };
    }

    // ---- scene orchestration ----
    setOf(si) {
        const choice = this.options.sceneSet;
        if (choice === 'cycle') return si % 3;
        if (choice === 'note') return SET.note;
        if (choice === 'strands') return SET.strands;
        if (choice === 'clip') return SET.clip;
        const role = this.plan.secs[si]?.role ?? ROLE.quiet;
        return role === ROLE.loud ? SET.clip : role === ROLE.middle ? SET.strands : SET.note;
    }
    drawSet(si) {
        switch (this.setOf(si)) {
            case SET.strands: this.drawStrands(si); break;
            case SET.clip: this.drawClip(si); break;
            default: this.drawNote(si);
        }
    }
    transitionFor(si) {
        const sel = this.options.transitions;
        if (sel === 'off') return null;
        if (sel !== 'auto') return sel;
        return AUTO_TRANSITIONS[(si - 1) % AUTO_TRANSITIONS.length];
    }

    frame() {
        const secs = this.plan.secs;
        if (!secs.length) return;
        let si = 0;
        for (let i = 0; i < secs.length; i++) if (secs[i].start <= this.t) si = i;
        if (si > 0) {
            const tr = this.transitionFor(si);
            if (tr && this.setOf(si) !== this.setOf(si - 1)) {
                const len = TRANSITION_LENGTH[tr] || 0.8;
                const p = (this.t - secs[si].start) / len;
                if (p < 1) { this.transition(tr, si - 1, si, p); return; }
            }
        }
        this.drawSet(si);
    }

    staticSetOfSection(si) { return this.setOf(si); }

    transition(tr, from, to, p) {
        const { W, H } = this;
        if (this.still) {
            this.drawSet(from);
            this.withAlpha(eio(p), () => this.drawSet(to));
            return;
        }
        if (tr === 'wipe') {
            const bw = W * 0.2;
            const sl = Math.min(0.45, 0.8 * bw / H);
            const d = 1 - 2 * (to % 2);
            const bx = mix(-H * sl / 2 - 1, W + H * sl / 2 + 1.22 * bw + 1, eio(p));
            const mid = bx - bw / 2;
            this.drawSet(from);
            const cw = Math.max(mid, 0);
            const cx = d < 0 ? W - cw : 0;
            this.clipRect(cx, 0, cw, H, 0, () => this.drawSet(to));
            const rot = d < 0 ? Math.PI + Math.atan(sl) : -Math.atan(sl);
            const x = W / 2 + (bx - W / 2) * d;
            this.in({ x, y: H / 2, r: rot, s: 1 }, () => {
                this.rect(-bw, -H * 2, bw, H * 4, this.pal.b);
                this.rect(-bw * 1.22, -H * 2, bw * 0.1, H * 4, hex('#111111'));
            });
            return;
        }
        if (tr === 'glitch') {
            this.drawSet(from);
            const n = 10, xs = [0];
            for (let i = 1; i < n; i++) xs.push(xs[i - 1] + W / n * (0.4 + rnd(i, 9) * 1.2));
            xs.push(xs[n - 1] + W / n);
            const cols = [this.pal.bg, this.pal.ink, this.pal.slab, C.white, hex('#111111')];
            const pp = p * 0.85;
            let run = -1;
            const flush = (end) => {
                if (run >= 0) {
                    const a = run; run = -1;
                    this.clipRect(a, 0, end - a, H, 0, () => this.drawSet(to));
                }
            };
            for (let i = 0; i < n; i++) {
                const a = xs[i] * W / xs[n], b = xs[i + 1] * W / xs[n];
                const q = (pp - rnd(i, 5) * 0.55) / 0.3;
                if (q >= 1) { if (run < 0) run = a; continue; }
                flush(a);
                if (q <= 0) continue;
                this.clipRect(a, 0, b - a, H, 0, () => {
                    const dx = Math.pow(1 - q, 2) * (rnd(i, 6) - 0.5) * W * 0.3;
                    const dy = (rnd(i, 8) - 0.5) * H * 0.08 * (1 - q);
                    this.in({ x: dx, y: dy, r: 0, s: 1 }, () => this.drawSet(to));
                    this.rect(a, rnd(i, 7) * H * 0.7, b - a, H * (0.15 + rnd(i, 4) * 0.4), alphaOf(cols[i % cols.length], (1 - q) * 0.85));
                });
            }
            flush(W);
            return;
        }
        if (tr === 'pull') {
            this.drawSet(to);
            const a = eio(clamp(p / 0.5, 0, 1));
            const b = eio(clamp((p - 0.4) / 0.6, 0, 1));
            const s = mix(1, 0.52, a);
            const d = 1 - 2 * (to % 2);
            const card = { x: W / 2 + mix(0, -W * 1.15, b) * d, y: H / 2 + mix(0, -H * 0.3, b), r: 0, s };
            this.in(card, () => this.rect(-W / 2 + 16, -H / 2 + 20, W, H, alphaOf(C.black, 0.35 * a)));
            const [x0, y0] = simApply(card, -W / 2, -H / 2);
            this.clipRect(x0, y0, W * s, H * s, 0, () => {
                this.in(simOf(card, simT(-W / 2, -H / 2)), () => this.drawSet(from));
            });
            if (a > 0.001) {
                this.in(card, () => this.strokeRect(-W / 2, -H / 2, W, H, 0, 14 * a, hex('#f4f1ea')));
            }
            return;
        }
        // blinds
        this.drawSet(from);
        const n = 9, bh = H / n;
        let run = -1;
        const flush = (end) => {
            if (run >= 0) {
                const a = run; run = -1;
                this.clipRect(0, a, W, end - a, 0, () => this.drawSet(to));
            }
        };
        for (let i = 0; i < n; i++) {
            const q = eio((p - i * 0.045) / (1 - 0.045 * (n - 1)));
            if (q >= 1) { if (run < 0) run = i * bh; continue; }
            flush(i * bh);
            if (q <= 0) continue;
            const yc = (i + 0.5) * bh, hh = bh * q;
            this.clipRect(0, yc - hh / 2 - 0.5 * q, W, hh + q, 0, () => this.drawSet(to));
            const ea = clamp(Math.min(q, 1 - q) / 0.12, 0, 1);
            if (ea > 0) {
                const c = alphaOf(this.pal.b, ea);
                this.rect(0, yc - hh / 2 - 1, W, 2, c);
                this.rect(0, yc + hh / 2 - 1, W, 2, c);
            }
        }
        flush(H);
    }

    shotState(si) {
        const shots = this.plan.secs[si].shots;
        let ci = 0;
        for (let i = 0; i < shots.length; i++) if (shots[i].at <= this.t) ci = i;
        const cur = shots[ci];
        let last = null, prev = null;
        if (ci > 0) { last = shots[ci - 1]; if (this.t < cur.at + last.hd) prev = last; }
        return { cur, last, prev };
    }

    shotXf(s) {
        const t = this.t;
        const ex = s.hasNext ? eio((t - s.next) / s.hd) : 0;
        if (this.still) {
            const inn = s.bridge ? 1 : eio((t - s.at) / 0.4);
            return { x: 0, y: 0, sc: 1, a: (1 - ex) * inn, creep: 0 };
        }
        const span = Math.abs(Math.cos(s.flow)) * this.W + Math.abs(Math.sin(s.flow)) * this.H;
        const pr = clamp((t - s.at) / Math.max(s.next - s.at, 0.2), 0, 1);
        const en = s.bridge ? 1 : eoc((t - s.at) / (s.hd * 0.8));
        const tr = ex * span * 0.55 - (1 - en) * span * 0.32;
        return { x: Math.cos(s.flow) * tr, y: Math.sin(s.flow) * tr, sc: 1 - ex * 0.08, a: 1 - ex, creep: eio(pr) * span * 0.035 };
    }

    camera(s) {
        const { t, W, H } = this;
        let am = 0;
        if (!this.still) {
            const pr = (t - s.at) / Math.max(s.next - s.at, 0.2);
            const cc = clamp(pr, 0, 1);
            am = cc * 0.5 + eio(cc) * 0.5 + Math.max(0, pr - 1) * 0.35;
        }
        const tv = Math.max(W, H) * 0.02;
        const fx = Math.cos(s.flow), fy = Math.sin(s.flow);
        const z0 = 1 + rnd(s.seed, 14) * 0.02;
        const push = s.idx % 2 === 1 ? 0.035 : 0.015;
        let z = mix(z0, z0 + push, am);
        let r = (rnd(s.seed, 11) - 0.5) * 0.014;
        let x = fx * mix(-tv / 2, tv / 2, am);
        let y = fy * mix(-tv / 2, tv / 2, am);
        if (!this.still) {
            let done = s.t0;
            if (s.words.length) done = s.words[s.words.length - 1].start + 0.35;
            const bw = eio((t - done) / 1.2);
            if (bw > 0) {
                const T = t * TAU, ph = rnd(s.seed, 15) * 6.28;
                x += W * 0.006 * (Math.sin(T * 0.13 + ph) * 0.65 + Math.sin(T * 0.31 + ph * 1.7) * 0.35) * bw;
                y += H * 0.006 * (Math.cos(T * 0.11 + ph * 2.3) * 0.65 + Math.sin(T * 0.29 + ph * 0.9) * 0.35) * bw;
                z += 0.002 * Math.sin(T * 0.09 + ph * 1.3) * bw;
                r += 0.0015 * Math.sin(T * 0.07 + ph * 2.9) * bw;
            }
            if (s.main) {
                const u = t - s.words[s.hero].start;
                if (u > 0.13) z += 0.025 * (1 - Math.exp(-(u - 0.13) / 0.03)) * Math.exp(-(u - 0.13) * 7) * this.beat;
            }
            const sec = this.plan.secs[s.sec];
            if (sec.role === ROLE.loud && s === sec.first) {
                const v = t - s.at;
                if (v > 0) z += 0.07 * (1 - Math.exp(-v / 0.04)) * Math.exp(-v * 5) * this.beat;
            }
        }
        return simOf(simT(W / 2 + x, H / 2 + y), simOf(sim(0, 0, r, z), simT(-W / 2, -H / 2)));
    }

    shotFrame(s, xf) {
        return simOf(simT(this.W / 2 + xf.x, this.H / 2 + xf.y), simOf(sim(0, 0, 0, xf.sc), simOf(simT(-this.W / 2, -this.H / 2), this.camera(s))));
    }

    fl(s, e, xf) {
        const b = (1 - e) * Math.max(this.W, this.H) * 0.09 - xf.creep;
        return simT(-Math.cos(s.flow) * b, -Math.sin(s.flow) * b);
    }
    pace(s) {
        let end = s.next;
        if (s.words.length) end = s.words[s.words.length - 1].end;
        return Math.max(0.5, end - s.t0);
    }
    stag(s, df, sf) {
        if (this.still) return 1;
        const p = this.pace(s);
        const d = clamp(p * df, 0, 1.4), sp = clamp(p * sf, 0.7, 2.6);
        const k = Math.min(1, p / (d + sp));
        return eoc((this.t - s.t0 - d * k) / (sp * k));
    }
    spread(w, s) {
        if (this.still) return 0;
        const rs = Math.max(w.end, w.start + 0.3);
        return 0.055 * this.amp * eio((this.t - rs) / Math.max(s.next - rs, 0.3));
    }
    paperCue(s, delay, duration) {
        if (this.still) return 1;
        const span = clamp(Math.min(this.pace(s), s.next - s.t0), 0.5, 5);
        let at = delay * span;
        if (s.words.length > 1) {
            const onset = s.words[Math.round(delay * (s.words.length - 1))].start - s.t0;
            at = mix(at, clamp(onset, 0, span * 0.75), 0.45);
        }
        return clamp((this.t - s.t0 - at) / clamp(duration * span, 0.28, 2.4), 0, 1);
    }

    drawShots(si, comp, words, ink) {
        const { cur, prev } = this.shotState(si);
        const k = this.setOf(si);
        for (const s of [prev, cur]) {
            if (!s) continue;
            const xf = this.shotXf(s);
            if (xf.a <= 0) continue;
            this.withAlpha(xf.a, () => {
                const f = this.shotFrame(s, xf);
                const par = [xf.x, xf.y];
                let L = null, pans = [];
                const rearClip=this.surface?.rearClip;
                this.in(f, () => {
                    if (s.words.length) L = this.layout(s, k);
                    pans = comp(s, L, xf, par) || [];
                    this.panned = pans.length > 0;
                    if (!rearClip && L && this.lyricA > 0) this.withAlpha(this.lyricA, () => words(s, L, false, par));
                });
                this.panned = pans.length > 0;
                // Artwork was painted once across the full panel. Clip only the lyric pass to
                // the camera-safe physical region, retaining the original word transformations.
                if(rearClip && L && this.lyricA>0){this.clipRect(rearClip.left,rearClip.top,rearClip.width,rearClip.height,0,()=>this.in(f,()=>this.withAlpha(this.lyricA,()=>words(s,L,false,par))));}
                if (L && this.lyricA > 0) {
                    for (const p of pans) {
                        if(rearClip)this.clipRect(rearClip.left,rearClip.top,rearClip.width,rearClip.height,0,()=>this.in(f,()=>this.clipIn(p.f,p.r,p.radius,()=>words(s,L,true,par))));
                        else this.in(f, () => this.clipIn(p.f, p.r, p.radius, () => words(s, L, true, par)));
                    }
                }
                this.panned = false;
            });
        }
        if (cur.bridge && ink && ink[3] > 0) this.countdown(si, ink);
    }

    countdown(si, ink) {
        if (!this.options.countdown) return;
        const sec = this.plan.secs[si];
        if (sec.role !== ROLE.loud || si === 0 || this.plan.secs[si - 1].role === ROLE.loud || !sec.first || this.still) return;
        const beat = 0.625; let tr = 0.3;
        if (this.setOf(si) !== this.setOf(si - 1)) {
            const tt = this.transitionFor(si);
            tr = tt ? TRANSITION_LENGTH[tt] || 0.8 : 0.3;
        }
        const cb = Math.min(beat, (sec.first.at - sec.start - tr - 0.1) / 3);
        if (cb < 0.25) return;
        for (let n = 3; n >= 1; n--) {
            const u = this.t - (sec.first.at - n * cb);
            if (u < 0 || u >= cb) continue;
            const s = mix(1.6, 1, eoc(u / 0.15));
            const a = clamp((cb - u) / 0.12, 0, 1) * clamp(u / 0.05, 0, 1);
            this.in(sim(this.surface?.rearReading?.centerX??this.W/2,this.surface?.rearReading?.centerY??this.H/2,0,s), () => {
                this.withAlpha(a, () => {
                    const size = this.H * 0.2;
                    this.drawWord(this.text(String(n)), size, 0, this.H * 0.012, 0, 1, ink);
                    this.ring(0, 0, this.H * 0.16, 3, ink);
                });
            });
        }
    }

    // ---- lyric shots: word-by-word entries ----
    drawLine(s, L, k, col, heroCol, acc, par, inverse = false) {
        const t = this.t;
        const entry = ENTRIES[k][s.idx % 3];
        this.in(L.frame(), () => {
            const c = Math.cos(-L.rot), sn = Math.sin(-L.rot);
            const px = par[0] * c - par[1] * sn, py = par[0] * sn + par[1] * c;
            const lim = Math.min(this.W, this.H) * 0.07;
            let last = -1;
            for (let i = 0; i < L.items.length; i++) {
                const it = L.items[i];
                const w = s.words[it.wi];
                const u = t - w.start;
                const sung = u >= 0;
                if (sung) last = i;
                let cc = it.hero && sung ? heroCol : col;
                let activeAcc = acc;
                let kwActive = false;
                if (sung) {
                    const kw = this.keywordColor(w.text);
                    if (kw) {
                        // Host keyword colors win over the paper accent once the word is sung;
                        // over dark ink panels they are lifted toward paper white to stay readable.
                        const shown = inverse ? mixColor(kw, C.white, 0.3) : kw;
                        cc = shown; activeAcc = shown; kwActive = true;
                    }
                }
                const sd = s.seed * 13 + i;
                const lead = it.hero ? 0.35 : -0.2;
                const sp = this.spread(w, s);
                const x = it.cx * (1 + sp) + clamp(px * lead, -lim, lim);
                const y = it.cy * (1 + sp) + clamp(py * lead, -lim, lim);
                const hp = it.hero ? heroPop(u) : 1;
                const put = (txt, kk, ox, oy, r, c2, alpha) => {
                    this.withAlpha(alpha, () => {
                        const xx = x + ox, yy = y + oy, rr = r + it.rot;
                        if (this.misreg && this.misreg[3] > 0) {
                            const d = it.size * 0.025;
                            this.drawWord(txt, it.size, xx + d, yy + d * 0.6, rr, kk, this.misreg);
                        }
                        if (it.hero && this.letters && txt === it.t) { this.ransom(it, xx, yy, rr, kk, c2, kwActive); return; }
                        this.drawWord(txt, it.size, xx, yy, rr, kk, c2);
                    });
                };
                if (this.still) {
                    const p = clamp((t - Math.max(w.start - 0.12, s.at)) / 0.25, 0, 1);
                    if (p > 0) put(it.t, 1, 0, 0, 0, cc, p);
                    continue;
                }
                const at = { x, y, r: it.rot, s: 1 };
                if (entry === ENTRY.type) {
                    if (sung) put(it.t, hp * mix(1.12, 1, eoc(u / 0.05)), 0, 0, 0, cc, 1);
                } else if (entry === ENTRY.ink) {
                    if (!sung) { put(it.t, 1, 0, 0, 0, col, 0.22 * clamp((t - s.at) / 0.08, 0, 1)); continue; }
                    const e = eoc(u / 0.18);
                    if (e < 1) put(it.t, 1, 0, 0, 0, col, 0.22 * (1 - e));
                    put(it.t, hp, 0, 0, 0, cc, e);
                } else if (entry === ENTRY.boxed) {
                    const bu = u + 0.12;
                    if (bu < 0) continue;
                    const bw = it.w + it.size * 0.14, bh = it.size * 1.08;
                    const bin = eoc(bu / 0.12), bout = clamp((u - 0.15) / 0.25, 0, 1);
                    if (bout < 1) {
                        const sc = bin * (1 - bout * 0.25);
                        this.in(at, () => this.withAlpha(1 - bout, () => {
                            this.strokeRect(-bw * sc / 2, -bh * sc / 2, bw * sc, bh * sc, 0, 1.5, activeAcc);
                        }));
                    }
                    if (sung) put(it.t, hp * mix(0.6, 1, eoc(u / 0.12)), 0, 0, 0, cc, 1);
                } else if (entry === ENTRY.split) {
                    if (!sung) continue;
                    const e = eoc(u / 0.24);
                    if (e >= 1) { put(it.t, hp, 0, 0, 0, cc, 1); continue; }
                    if (this.panned) { put(it.t, hp, 0, (1 - e) * it.size * 0.3, 0, cc, clamp(e * 3, 0, 1)); continue; }
                    const off = (1 - e) * it.size * 0.6;
                    const hw = it.w * hp / 2 + off + 4, hh = it.size * hp * 0.85;
                    for (const side of [-1, 1]) {
                        const top = side < 0 ? -hh : -0.5;
                        this.clipIn(at, { x: -hw, y: top, w: 2 * hw, h: hh + 0.5 }, 0, () => {
                            put(it.t, hp, side * off, 0, 0, cc, clamp(e * 3, 0, 1));
                        });
                    }
                } else if (entry === ENTRY.scatter) {
                    const p = (t - Math.max(w.start - 0.18, s.at - 0.02)) / 0.4;
                    if (p < 0) continue;
                    const e = backOut(p);
                    const fx = (rnd(sd, 4) - 0.5) * this.W * 0.55 * this.amp;
                    const fy = (rnd(sd, 5) - 0.5) * this.H * 0.55 * this.amp;
                    const fr = (rnd(sd, 6) - 0.5) * 3 * this.amp;
                    put(it.t, hp, fx * (1 - e), fy * (1 - e), fr * (1 - e), sung ? cc : col, clamp(p * 3, 0, 1));
                } else { // slam (and any future safe fallback)
                    if (!sung) continue;
                    const e = eoc(u / 0.18);
                    const sc = 1 + (1 - e) * 0.6 * this.amp;
                    if (e < 1) put(it.t, sc * 1.25, 0, 0, 0, cc, (1 - e) * 0.25);
                    put(it.t, sc * hp, 0, 0, 0, cc, clamp(e * 3, 0, 1));
                }
            }
            // The typewriter's caret: blinks while resting, solid while singing.
            if (entry === ENTRY.type && !this.still && t >= s.at - 0.05 && L.items.length > 0) {
                const before = last < 0;
                const it = L.items[Math.max(last, 0)];
                const typing = !before && t < s.words[s.words.length - 1].end;
                const rate = before ? 3 : 2.5;
                if (typing || Math.floor(t * rate) % 2 === 0) {
                    const sp = before ? 0 : this.spread(s.words[it.wi], s);
                    if (L.column) {
                        let yy = it.cy * (1 + sp) + it.size * 0.58;
                        if (before) yy = it.cy * (1 + sp) - it.size * 0.62;
                        this.rect(it.cx * (1 + sp) - it.size * 0.4, yy, it.size * 0.8, it.size * 0.09, acc);
                    } else {
                        const left = it.cx - it.w / 2 + it.cx * sp;
                        let xx = left + it.w + it.size * 0.06;
                        if (before) xx = left - it.size * 0.12;
                        this.rect(xx, it.cy * (1 + sp) - it.size * 0.47, Math.max(3, it.size * 0.1), it.size * 0.95, acc);
                    }
                }
            }
        });
    }

    // ---- shared paper helpers ----
    strokePartial(subpaths, progress, width, c) {
        if (!(progress > 0) || !(width > 0) || !c) return;
        let total = 0;
        for (const pts of subpaths) for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        if (!(total > 0)) return;
        let remaining = total * clamp(progress, 0, 1);
        const ctx = this.ctx;
        for (const pts of subpaths) {
            if (remaining <= 0) break;
            if (pts.length < 2) continue;
            ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
            let drew = false;
            for (let i = 1; i < pts.length && remaining > 0; i++) {
                const x0 = pts[i - 1][0], y0 = pts[i - 1][1], x1 = pts[i][0], y1 = pts[i][1];
                const len = Math.hypot(x1 - x0, y1 - y0);
                if (len <= 0) continue;
                if (remaining >= len) { ctx.lineTo(x1, y1); remaining -= len; drew = true; }
                else { const k = remaining / len; ctx.lineTo(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k); remaining = 0; drew = true; break; }
            }
            if (drew) { ctx.lineWidth = width; this.strokeColor(c); ctx.stroke(); ctx.globalAlpha = 1; }
        }
    }
    fillPolygon(pts, c) {
        if (!pts || pts.length < 3) return;
        const ctx = this.ctx;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath(); this.fillColor(c); ctx.fill(); ctx.globalAlpha = 1;
    }

    paperTime(si) {
        if (this.still) return 0;
        const s = this.shotState(si).cur;
        const span = Math.max(0.001, s.next - s.at);
        const u = clamp((this.t - s.at) / span, 0, 1);
        const extra = Math.sin(Math.PI * u);
        return this.amp * this.scroll * (this.t + 0.16 * Math.min(3, span) * extra * extra);
    }

    ruledPaper(t) {
        const { W, H } = this;
        const rh = Math.max(28, H * 0.075);
        const offset = -t * rh * 0.85;
        let shift = offset % rh;
        if (shift > 0) shift -= rh;
        const edge = Math.min(W, H) * (0.068 + 0.025 * Math.sin(t * 0.57));
        this.rect(0, 0, edge, H, hex('#d5c8ad'));
        this.rect(edge - 3, 0, 3, H, alphaOf(C.black, 0.14));
        for (let y = shift; y < H + rh; y += rh) this.rect(edge, y, W, 1.2, alphaOf(hex('#8fa9d6'), 0.55));
        this.rect(edge + rh * 1.85, 0, 1.5, H, alphaOf(C.penRed, 0.55));
        this.rect(edge + rh * 1.93, 0, 1, H, alphaOf(C.penRed, 0.23));
        for (let y = shift - rh * 0.5; y < H + rh; y += rh) {
            const x = edge + rh * 0.42;
            this.circle(x, y + 1, rh * 0.145, C.white);
            this.circle(x, y, rh * 0.136, hex('#786d60'));
            this.rect(0, y, x, rh * 0.105, alphaOf(C.black, 0.21));
            this.rect(0, y - rh * 0.07, x, rh * 0.105, hex('#685e50'));
            this.rect(0, y - rh * 0.05, x, rh * 0.044, hex('#e8dece'));
        }
        return offset;
    }

    paperLight(t) {
        const { W, H } = this;
        const x = W * (0.45 + 0.54 * Math.sin(t * 0.43 - 1.2));
        this.in(sim(x, H / 2, 0.36, 1), () => {
            const ctx = this.ctx;
            const band = (bx, bw, from, to) => {
                if (!(bw > 0)) return;
                const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
                grad.addColorStop(0, cssRgba(from, this.a));
                grad.addColorStop(1, cssRgba(to, this.a));
                ctx.save(); ctx.fillStyle = grad; ctx.globalAlpha = 1;
                ctx.fillRect(bx, -H - W, bw, 2 * (H + W)); ctx.restore();
            };
            const shade = C.shade, sun = C.sun;
            band(-W * 0.48, W * 0.48, alphaOf(shade, 0), alphaOf(shade, 0.11));
            band(0, W * 0.032, alphaOf(shade, 0.11), alphaOf(shade, 0));
            band(W * 0.032, W * 0.24, alphaOf(sun, 0.34), alphaOf(sun, 0));
        });
    }

    grain(a) {
        if (!(a > 0)) return;
        if (!this.tiles.grain) this.tiles.grain = makeGrainTile();
        let pat = this.patterns.get('grain');
        if (!pat) { pat = this.ctx.createPattern(this.tiles.grain, 'repeat'); this.patterns.set('grain', pat); }
        if (!pat) return;
        const ctx = this.ctx;
        ctx.save(); ctx.fillStyle = pat; ctx.globalAlpha = clamp(this.a * a, 0, 1);
        ctx.fillRect(-this.W * 0.15, -this.H * 0.15, this.W * 1.3, this.H * 1.3);
        ctx.restore(); ctx.globalAlpha = 1;
    }
    paperWear(fibres, specks, offset) {
        const drawTile = (key, tile, n, a) => {
            if (!(a > 0) || !tile) return;
            let pat = this.patterns.get(key);
            if (!pat) { pat = this.ctx.createPattern(tile, 'repeat'); this.patterns.set(key, pat); }
            if (!pat) return;
            let start = offset % n; if (start > 0) start -= n;
            const ctx = this.ctx; ctx.save(); ctx.translate(0, start); ctx.fillStyle = pat; ctx.globalAlpha = clamp(this.a * a, 0, 1);
            ctx.fillRect(0, 0, this.W + n, this.H - start + n); ctx.restore(); ctx.globalAlpha = 1;
        };
        if (!this.tiles.fibres) this.tiles.fibres = makeFibresTile();
        if (!this.tiles.specks) this.tiles.specks = makeSpecksTile();
        drawTile('fibres', this.tiles.fibres, 384, fibres);
        drawTile('specks', this.tiles.specks, 256, specks);
    }
    vignette(strength, c) {
        if (!(strength > 0)) return;
        const key = cssRgb(c);
        let tile = this.tiles.vignette.get(key);
        if (!tile) { tile = makeVignetteTile(c); this.tiles.vignette.set(key, tile); }
        const ctx = this.ctx; ctx.save(); ctx.globalAlpha = clamp(this.a * strength, 0, 1);
        ctx.imageSmoothingEnabled = true; ctx.drawImage(tile, -2, -2, this.W + 4, this.H + 4); ctx.restore();
        ctx.globalAlpha = 1;
    }

    curl(size, paper) {
        const { W, H } = this;
        const ctx = this.ctx;
        const fill = (c) => { this.fillColor(c); ctx.fill(); ctx.globalAlpha = 1; };
        ctx.beginPath(); ctx.moveTo(W - size, H + 2); ctx.lineTo(W + 2, H + 2); ctx.lineTo(W + 2, H - size); ctx.closePath(); fill(hex('#4a3d2f'));
        ctx.beginPath(); ctx.moveTo(W - size * 1.08, H); ctx.quadraticCurveTo(W - size * 0.9, H - size * 0.9, W, H - size * 1.08); ctx.closePath(); fill(alphaOf(C.black, 0.1));
        ctx.beginPath(); ctx.moveTo(W - size, H); ctx.quadraticCurveTo(W - size * 0.78, H - size * 0.78, W, H - size);
        ctx.quadraticCurveTo(W - size * 0.62, H - size * 0.62, W - size, H); ctx.closePath(); fill(mixColor(paper, C.black, 0.1));
    }
    margin(x, y, si) {
        const page = `${si + 1}/${this.plan.secs.length}`;
        this.drawWord(this.text(page), this.H * 0.04, x, y, -0.1, 1, alphaOf(C.penBlue, 0.7));
    }
    aside(L, s, o) {
        let x = this.W * (0.78 + (rnd(s.seed, o) - 0.5) * 0.1);
        let y = this.H * (0.2 + rnd(s.seed, o + 1) * 0.6);
        if (!L) return [x, y];
        const f = L.frame();
        const corners = [[L.x0, L.y0], [L.x1, L.y0], [L.x0, L.y1], [L.x1, L.y1]].map(([a, b]) => simApply(f, a, b));
        const box = [Math.min(...corners.map((p) => p[0])), Math.min(...corners.map((p) => p[1])), Math.max(...corners.map((p) => p[0])), Math.max(...corners.map((p) => p[1]))];
        const left = box[0], right = this.W - box[2], top = box[1], bottom = this.H - box[3];
        if (Math.max(left, right) >= Math.max(top, bottom)) {
            x = clamp(Math.max(left, right) * 0.48, this.W * 0.13, this.W * 0.26);
            if (right > left) x = this.W - x;
        } else {
            y = clamp(Math.max(top, bottom) * 0.5, this.H * 0.13, this.H * 0.26);
            if (bottom > top) y = this.H - y;
        }
        return [x, y];
    }
    impression(s, L, ink) {
        let text = s.wm;
        if (L) text = s.words[s.hero].text;
        const ch = Array.from(String(text ?? '').trim())[0];
        if (!ch) return;
        const side = L && L.cx > this.W * 0.5 ? -1 : 1;
        let u = 0;
        if (!this.still) u = this.amp * Math.tanh((this.t - s.t0 - 1) * 0.55);
        const x = this.W * (0.5 + side * (0.29 - 0.1 * u));
        const y = this.H * (0.5 + Math.sin(s.flow) * 0.16 * u);
        const e = this.stag(s, 0, 0.65);
        this.drawWord(this.text(ch), Math.min(this.H * 1.08, this.W * 0.82), x, y, -0.09 * s.lean, 1 + 0.08 * u, alphaOf(ink, 0.083 * e));
    }
    doodle(kind, x, y, size, q, c) {
        if (kind === 2) {
            const pts = [ellipsePoints(size * 1.3, size * 0.7, TAU, 48)];
            this.in(sim(x, y, -0.2, 1), () => this.strokePartial(pts, q, 2.2, c));
            return;
        }
        let subs;
        if (kind === 0) {
            const pts = [[0, -size]];
            for (let i = 1; i <= 10; i++) { const a = -Math.PI / 2 + i * Math.PI * 0.2; const r = i % 2 !== 0 ? size * 0.4 : size; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
            subs = [pts];
        } else {
            subs = [[[-size, 0], [size, 0]], [[size, 0], [size * 0.55, -size * 0.4]], [[size, 0], [size * 0.55, size * 0.4]]];
        }
        this.in(simT(x, y), () => this.strokePartial(subs, q, 2.2, c));
    }
    coffeeRing(x, y, r, seed) {
        const c = hex('#8a5a2b');
        this.circle(x, y, r, alphaOf(c, 0.05));
        this.ring(x, y, r, r * 0.06, alphaOf(c, 0.2));
        this.ring(x + r * 0.04, y - r * 0.03, r * 0.96, r * 0.025, alphaOf(c, 0.14));
        const a = rnd(seed, 1) * TAU;
        this.circle(x + Math.cos(a) * r * 1.12, y + Math.sin(a) * r * 1.12, r * 0.06, alphaOf(c, 0.16));
        this.circle(x + Math.cos(a + 0.3) * r * 1.25, y + Math.sin(a + 0.3) * r * 1.25, r * 0.03, alphaOf(c, 0.14));
    }
    paperclip(x, y, l, rot) {
        const R = l * 0.16;
        const pts = [[-0.6 * R, 0.1 * l], [-0.6 * R, -0.25 * l]];
        for (let i = 1; i <= 12; i++) { const a = Math.PI + i * Math.PI / 12; pts.push([Math.cos(a) * 0.6 * R, -0.25 * l + Math.sin(a) * 0.6 * R]); }
        pts.push([0.6 * R, 0.4 * l]);
        for (let i = 1; i <= 14; i++) { const a = i * Math.PI / 14; pts.push([-0.2 * R + Math.cos(a) * 0.8 * R, 0.4 * l + Math.sin(a) * 0.8 * R]); }
        pts.push([-R, -0.4 * l]);
        for (let i = 1; i <= 14; i++) { const a = Math.PI + i * Math.PI / 14; pts.push([Math.cos(a) * R, -0.4 * l + Math.sin(a) * R]); }
        pts.push([R, 0.25 * l]);
        this.in(sim(x + 2, y + 3, rot, 1), () => this.strokePartial([pts], 1, l * 0.035, alphaOf(C.black, 0.2)));
        this.in(sim(x, y, rot, 1), () => this.strokePartial([pts], 1, l * 0.035, hex('#9aa3ab')));
    }
    correction(x, y, w, rot, q) {
        const h = w * 0.22;
        this.in(sim(x, y, rot, 1), () => {
            const under = cursivePoints(-w * 0.62, 0, w * 1.2, h * 0.5, 7);
            this.strokePartial([under], 1, 1.8, alphaOf(C.penBlue, 0.75));
            const tape = w * eoc(q / 0.65);
            this.rect(-w / 2 + 2, -h / 2 + 3, tape, h, alphaOf(C.black, 0.12));
            this.rect(-w / 2, -h / 2, tape, h, hex('#c9c6bd'));
            this.rect(-w / 2 + 1, -h / 2 + 1, Math.max(0, tape - 2), h - 2, C.white);
            const over = cursivePoints(-w * 0.38, -h * 0.05, w * 0.72, h * 0.55, 5);
            this.strokePartial([over], eio((q - 0.42) / 0.58), 1.8, C.penBlue);
        });
    }
    staple(x, y, w, rot) {
        this.in(sim(x, y, rot, 1), () => {
            this.rect(-w / 2 + 1, -0.6, w, 3.4, alphaOf(C.black, 0.18));
            this.rect(-w / 2, -1.7, w, 3.4, hex('#8e959c'));
            this.rect(-w / 2, -1.7, w, 1.2, hex('#dfe3e6'));
        });
    }
    pin(x, y, r, press, c) {
        const k = 1 + (1 - press) * 0.7;
        this.circle(x + r * 0.35 * k, y + r * 0.5 * k, r * k, alphaOf(C.black, 0.25 * press));
        this.circle(x, y, r * k, c);
        this.circle(x - r * 0.3 * k, y - r * 0.3 * k, r * 0.3 * k, alphaOf(C.white, 0.6));
    }
    penMarks(s, L) {
        const hb = this.heroBox(L);
        if (!hb.ok) return;
        const { x, y, w, h } = hb;
        let q = 1;
        if (!this.still) q = eoc((this.t - s.words[s.hero].start) / 0.45);
        if (q <= 0) return;
        const lw = Math.max(2, L.f * 0.035);
        this.in(L.frame(), () => {
            if (s.idx % 3 === 0) {
                const pts = [ellipsePoints(w * 0.6, h * 0.64, Math.PI * 2.15, 56)];
                this.in(sim(x + w / 2, y + h / 2, -0.1 * s.lean, 1), () => this.strokePartial(pts, q, lw, C.penRed));
            } else if (s.idx % 3 === 1) {
                const tx = x + w + h * 0.08, ty = y + h * 0.5;
                const subs = [
                    [[tx, ty], [tx + h * 0.16, ty + h * 0.26], [tx + h * 0.5, ty - h * 0.42]],
                    [[x, y + h * 1.02], [x + w * 0.98, y + h * 1.02 - h * 0.03]],
                    [[x + w * 0.02, y + h * 1.12], [x + w * 0.92, y + h * 1.12 - h * 0.03]],
                ];
                this.strokePartial(subs, q, lw, C.penRed);
            } else {
                const n = Math.max(3, Math.floor(w / (h * 0.3)));
                const pts = [];
                for (let i = 0; i <= n * 4; i++) pts.push([x + w * i / (n * 4), y + h * 1.04 + Math.sin(i * Math.PI / 2) * h * 0.05]);
                this.strokePartial([pts], q, lw, C.penRed);
            }
        });
    }
    pinned(s, L) {
        const n = L.items.length;
        if (!n) return;
        const pick = new Set([0, n - 1, Math.floor(n / 2)]);
        for (let i = 0; i < n; i++) if (L.items[i].hero) pick.add(i);
        const heads = [C.penRed, hex('#e8b923'), C.penBlue];
        const r = Math.max(5, L.f * 0.11);
        this.in(L.frame(), () => {
            let lx = 0, ly = 0, have = false;
            for (let i = 0; i < n; i++) {
                if (!pick.has(i)) continue;
                const it = L.items[i];
                let u = this.t - s.words[it.wi].start;
                if (this.still) u = 1;
                if (u < 0) break;
                const c = Math.cos(it.rot), sn = Math.sin(it.rot);
                const px = it.cx + sn * it.size * 0.58, py = it.cy - c * it.size * 0.58;
                if (have) {
                    const e = eoc(u / 0.3);
                    const mx = (lx + px) / 2, my = (ly + py) / 2 + Math.hypot(px - lx, py - ly) * 0.08;
                    const ex = mix(lx, mx, Math.min(1, e * 2)), ey = mix(ly, my, Math.min(1, e * 2));
                    this.segment(lx, ly, ex, ey, 1.4, alphaOf(C.penRed, 0.85));
                    if (e > 0.5) this.segment(mx, my, mix(mx, px, e * 2 - 1), mix(my, py, e * 2 - 1), 1.4, alphaOf(C.penRed, 0.85));
                }
                this.pin(px, py, r, eoc(u / 0.12), heads[i % 3]);
                lx = px; ly = py; have = true;
            }
        });
    }

    drift() { return this.still ? 0 : 1; }
    fillPan(p, c) { this.in(p.f, () => this.rrect(p.r.x, p.r.y, p.r.w, p.r.h, p.radius, c)); }

    // ---- the three paper sets ----
    drawNote(si) {
        const { W, H, t } = this;
        const txt = C.txtNote, inv = C.invNote, tape = mixColor(this.pal.b, C.white, 0.12);
        const bg = !this.transparent;
        if (bg) this.fillBg(C.paperNote);
        const pt = this.paperTime(si);
        let offset = 0;
        if (bg) offset = this.ruledPaper(pt);
        if (this.options.showLight && bg) this.paperLight(pt);
        if (this.options.showGrain && bg) this.grain(0.05);
        this.drawShots(si, (s, L, xf) => {
            const flow = this.fl(s, 1, xf);
            if (this.options.showImpression && !this.transparent) this.impression(s, L, txt);
            let pans = [];
            this.in(flow, () => {
                if (this.options.showDecor) {
                    for (let i = 0; i < 3; i++) {
                        const q = this.paperCue(s, 0.06 + i * 0.29, 0.29);
                        if (q <= 0) continue;
                        const rr = (o) => rnd(s.seed * 3 + i, o);
                        let y = H * (0.12 + rr(2) * 0.16);
                        if (i % 2 === 0) y = H - y;
                        this.doodle((s.idx + i) % 3, W * (0.2 + (i + rr(1)) * 0.24), y, Math.min(W, H) * (0.035 + rr(3) * 0.03), q, alphaOf(hex('#2f4ea8'), 0.8));
                    }
                    const m = Math.min(W, H);
                    const q = this.paperCue(s, 0.11, 0.65);
                    this.withAlpha(clamp(q * 3, 0, 1), () => {
                        if (s.idx % 2 === 0) { const [x, y] = this.aside(L, s, 60); this.coffeeRing(x, y, m * 0.11, s.seed); }
                        if (s.idx % 3 === 1) this.paperclip(W * (0.7 + rnd(s.seed, 62) * 0.15), m * (0.07 - 0.21 * (1 - eoc(q)) * this.amp), m * 0.22, (rnd(s.seed, 63) - 0.5) * 0.3);
                        else if (s.idx % 3 === 2) { const [x, y] = this.aside(L, s, 64); this.correction(x, y, m * 0.32, (rnd(s.seed, 66) - 0.5) * 0.12, q); }
                    });
                }
                const e = this.stag(s, 0.03, 0.35);
                if (!L || e <= 0) return;
                const ph = rnd(s.seed, 54) * 6, dr = this.drift();
                let x, y, a, w, h;
                if (s.idx % 3 === 0) {
                    x = L.bcx() + L.bw() * 0.18; y = mix(L.y0, L.y1, 0.68) + Math.sin(t * 0.6 + ph) * L.bh() * 0.08 * dr;
                    a = -0.04; w = L.bw() * 0.9 * e; h = L.bh() * 0.55;
                } else if (s.idx % 3 === 1) {
                    x = L.bcx(); y = L.bcy(); a = -0.5 + Math.sin(t * 0.3 + ph) * 0.04 * dr;
                    w = Math.hypot(L.bw(), L.bh()) * 1.1 * e; h = Math.max(L.f * 1.1, L.bh() * 0.5);
                } else {
                    x = L.x0 + L.bw() * 0.25; y = L.bcy() - L.bh() * 0.1; a = 0.08; w = L.bw() * 0.7 * e; h = L.bh() * 0.6;
                }
                const f = simOf(simOf(flow, L.frame()), sim(x, y, a * s.lean, 1));
                const wOrig = w; w /= e; const edge = Math.min(h * 0.12, w / 2);
                const pts = [[-w / 2, -h / 2]];
                for (let i = 1; i <= 6; i++) pts.push([-w / 2 + (i % 2) * edge, -h / 2 + h * i / 6]);
                pts.push([w / 2, h / 2]);
                for (let i = 1; i <= 6; i++) pts.push([w / 2 - (i % 2) * edge, h / 2 - h * i / 6]);
                const ctx = this.ctx;
                this.in(f, () => {
                    ctx.save(); ctx.scale(e, 1); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
                    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
                    ctx.closePath(); this.fillColor(tape); ctx.fill(); ctx.restore(); ctx.globalAlpha = 1;
                });
                this.in(f, () => this.staple(-wOrig / 2 + edge * e * 3, -h * 0.1, Math.min(h * 0.45, 26), 1.4));
                pans = [{ f, r: { x: -wOrig / 2 + edge * e, y: -h / 2, w: wOrig - 2 * edge * e, h }, radius: 0 }];
            });
            return pans;
        }, (s, L, inverse, par) => {
            let c = txt, accent = this.pal.b;
            if (inverse) { c = inv; accent = inv; } else this.misreg = alphaOf(C.penRed, 0.2);
            this.drawLine(s, L, SET.note, c, accent, accent, par, inverse);
            this.misreg = null;
            if (this.options.showMarks) this.penMarks(s, L);
        }, txt);
        if (this.options.showFolio) this.margin(W * 0.9, H * 0.08, si);
        if (bg) {
            this.in(simOf(simT(W, H), simOf(sim(0, 0, 0, 1 + 0.16 * Math.sin(pt * 1.3)), simT(-W, -H))), () => this.curl(Math.min(W, H) * 0.09, C.paperNote));
            if (this.options.showGrain) { this.paperWear(0.35, 0.12, offset); this.vignette(0.24, hex('#3a2a14')); }
        }
    }

    strands(seed) {
        const key = `${seed}|${this.W}|${this.H}`;
        let got = this.strandCache.get(key);
        if (got) return got;
        const a = [], length = Math.hypot(this.W, this.H);
        for (let i = 0; i < 10; i++) {
            const r = (o) => rnd(seed * 11 + i, o);
            const sn = Math.sin(r(1) * Math.PI), cs = Math.cos(r(1) * Math.PI);
            a.push({ x: r(2) * this.W - cs * length, y: r(3) * this.H - sn * length, dx: cs, dy: sn, length: length * 2, width: r(4) < 0.25 ? 2.4 : 0.9 });
        }
        if (this.strandCache.size > 64) this.strandCache.clear();
        this.strandCache.set(key, a);
        return a;
    }
    strandField(s, ink, inverse) {
        const a = this.strands(s.seed);
        const speed = clamp(this.pace(s) * 0.55, 0.65, 2.2);
        const k = Math.min(0.6, this.pace(s) * 0.4) / a.length;
        const travel = this.drift() * this.amp * (this.t - s.t0) * (this.still ? 0 : this.scroll);
        for (let i = 0; i < a.length; i++) {
            const ln = a[i];
            let p = 1;
            if (!this.still) p = eio((this.t - s.t0 - i * k) / speed);
            if (p <= 0) continue;
            const length = ln.length * p;
            const shift = Math.min(this.W, this.H) * 0.14 * Math.sin(travel * (0.36 + (i % 4) * 0.08) + i * 2.4);
            const x0 = ln.x - ln.dy * shift, y0 = ln.y + ln.dx * shift;
            let c = ink, w = ln.width;
            if (i < 2) { w = 1.6; if (!inverse) c = alphaOf(this.pal.b, 0.82); }
            this.segment(x0, y0, x0 + ln.dx * length, y0 + ln.dy * length, w, c);
            if (i < 2 && !inverse) {
                const step = Math.max(30, Math.min(this.W, this.H) * 0.052);
                let d = (14 + travel * step * 1.45) % step; if (d < 0) d += step;
                for (; d < length; d += step) {
                    const x = x0 + ln.dx * d, y = y0 + ln.dy * d;
                    this.segment(x - 4.5, y - 4.5, x + 4.5, y + 4.5, w, c);
                    this.segment(x + 4.5, y - 4.5, x - 4.5, y + 4.5, w, c);
                }
            }
        }
    }

    drawStrands(si) {
        const { W, H, t } = this;
        const txt = C.txtStrands, inv = C.invStrands, ink = C.inkStrands;
        const bg = !this.transparent;
        if (bg) this.fillBg(C.paperStrands);
        const pt = this.paperTime(si);
        if (this.options.showLight && bg) this.paperLight(pt);
        if (this.options.showGrain && bg) this.grain(0.07);
        this.drawShots(si, (s, L, xf) => {
            const flow = this.fl(s, 1, xf);
            let pans = [];
            if (this.options.showImpression && !this.transparent) this.impression(s, L, ink);
            this.in(flow, () => {
                this.strandField(s, alphaOf(ink, 0.64), false);
                if (this.options.showDecor) {
                    const m = Math.min(W, H), q = this.paperCue(s, 0.12, 0.72);
                    const [x, y] = this.aside(L, s, 70);
                    this.withAlpha(clamp(q * 3, 0, 1), () => {
                        if (s.idx % 3 === 0) {
                            const drop = (1 - eoc(q)) * this.amp;
                            this.polaroid(x, y - m * 0.23 * drop, m * 0.3, (rnd(s.seed, 72) - 0.5) * 0.3 - s.lean * 0.26 * drop, eoc(q));
                        } else if (s.idx % 3 === 2) this.sticky(x, y, m * 0.2, (rnd(s.seed, 73) - 0.5) * 0.25, q);
                    });
                }
                const e = this.stag(s, 0.04, 0.35);
                if (!L || e <= 0) return;
                const ph = rnd(s.seed, 26) * 6, dr = this.drift();
                let f = simOf(flow, L.frame());
                let x, y, a, w, h;
                const kind = s.idx % 3;
                if (kind === 0) {
                    x = L.bcx(); y = L.bcy(); a = 0; w = 0; h = 0;
                    if (L.column) {
                        x = L.bcx() + Math.sin(t * 0.7 + ph) * L.f * 0.2 * dr;
                        y = L.y0 - L.bh() * 0.3; w = W * 1.2 * e; h = L.bh() * 1.6;
                    } else {
                        y = mix(L.y0, L.y1, 0.5 + rnd(s.seed, 27) * 0.12) + Math.sin(t * 0.8 + ph) * L.bh() * 0.12 * dr;
                        x = L.x0 - L.bw() * 0.4; w = L.bw() * 1.8; h = H * e;
                    }
                } else if (kind === 1) {
                    h = L.column ? L.bw() * 0.6 : L.bh() * 0.6;
                    f = simOf(f, sim(L.bcx(), L.bcy(), s.lean * (-0.55 + rnd(s.seed, 28) * 0.2), 1));
                    x = -W * 0.9 * e; y = h * 0.25 + Math.sin(t * 0.6 + ph) * h * 0.25 * dr; w = W * 1.8 * e;
                } else {
                    x = L.bcx() + Math.sin(t * 0.5 + ph) * L.f * 0.25 * dr; y = L.bcy(); w = W * e; h = H * e;
                }
                if (this.transparent) return;
                const pan = { f, r: { x, y, w: Math.max(w, 0), h: Math.max(h, 0) }, radius: 0 };
                this.fillPan(pan, ink);
                this.clipIn(pan.f, pan.r, 0, () => this.in(flow, () => this.strandField(s, alphaOf(inv, 0.17), true)));
                pans = [pan];
            });
            return pans;
        }, (s, L, inverse, par) => {
            let c = txt, hero = this.pal.b;
            if (inverse) { c = inv; hero = mixColor(this.pal.b, C.white, 0.3); } else this.misreg = alphaOf(C.penRed, 0.2);
            this.drawLine(s, L, SET.strands, c, hero, this.pal.b, par, inverse);
            this.misreg = null;
            if (this.options.showMarks) this.pinned(s, L);
        }, txt);
        if (bg && this.options.showGrain) { this.paperWear(0.32, 0.18, -pt * H * 0.05); this.vignette(0.4, hex('#3a2a14')); }
    }

    drawClip(si) {
        const { W, H, t } = this;
        const ink = C.inkClip, bg = !this.transparent;
        const pt = this.paperTime(si);
        if (bg) {
            const scroll = -((pt * 0.085) % 1) * H;
            const page = this.newsprintCanvas();
            if (page) for (let y = scroll; y < H; y += H) {
                const ctx = this.ctx; ctx.save(); ctx.globalAlpha = this.a; ctx.drawImage(page, 0, 0, page.width, page.height, 0, y, W, H); ctx.restore(); ctx.globalAlpha = 1;
            }
        }
        if (this.options.showLight && bg) this.paperLight(pt);
        if (this.options.showGrain && bg) this.grain(0.1);
        this.drawShots(si, (s, L, xf) => {
            const flow = this.fl(s, 1, xf);
            let pans = [];
            if (this.options.showDecor) {
                this.scraps(s, flow);
                if (s.idx % 3 !== 0) {
                    const m = Math.min(W, H);
                    const q = eoc(this.paperCue(s, 0.32, 0.32));
                    const [x, y] = this.aside(L, s, 80);
                    this.in(flow, () => {
                        this.withAlpha(clamp(q * 3, 0, 1), () => {
                            if (s.idx % 3 === 1) this.halftone(x + s.lean * m * 0.25 * (1 - q) * this.amp, y, m * 0.42, m * 0.32, (rnd(s.seed, 82) - 0.5) * 0.2, q);
                            else this.stamp(x, y, m * 0.2, (rnd(s.seed, 83) - 0.5) * 0.3, q, hex('#e7e3da'));
                        });
                    });
                }
            }
            const q = this.stag(s, 0.02, 0.12);
            if (!L || q <= 0 || this.transparent) return pans;
            const dr = this.drift(), ph = rnd(s.seed, 55) * 6, kind = s.idx % 3;
            let x, y, a, w, h;
            if (kind === 0) {
                w = L.bw() * 0.75; h = L.bh() * 1.7; x = L.x1 - w * 0.32 + Math.sin(t * 0.5 + ph) * L.f * 0.15 * dr; y = L.bcy() + L.bh() * 0.1; a = 0.07;
            } else if (kind === 1) {
                w = L.bw() * 1.4; h = L.bh() * 0.62; x = L.bcx(); y = mix(L.y0, L.y1, 0.66) + Math.sin(t * 0.6 + ph) * L.bh() * 0.08 * dr; a = -0.05;
            } else {
                w = L.bw() * 0.6; h = L.bh() * 1.6; x = L.x0 + w * 0.3 + Math.sin(t * 0.5 + ph) * L.f * 0.15 * dr; y = L.bcy(); a = -0.1;
            }
            const f = simOf(simOf(flow, L.frame()), sim(x, y, a * s.lean, mix(1.2, 1, eoc(q * 1.6))));
            const p = this.torn(w, h, s.seed + 71 + kind);
            this.in(simOf(simT(5, 7), f), () => this.fillPolygon(p, alphaOf(C.black, 0.25)));
            this.in(f, () => this.fillPolygon(p, ink));
            pans = [{ f, r: { x: -w * 0.48, y: -h * 0.47, w: w * 0.96, h: h * 0.94 }, radius: 0 }];
            return pans;
        }, (s, L, inverse, par) => {
            let c = ink, accent = this.pal.b;
            if (inverse) { c = C.white; accent = this.pal.a; } else this.misreg = alphaOf(hex('#1aa3c8'), 0.22);
            this.letters = this.ransom;
            this.drawLine(s, L, SET.clip, c, accent, accent, par, inverse);
            this.letters = null; this.misreg = null;
            if (this.options.showMarks && s.idx % 3 === 0) this.rubberStamp(s, L);
        }, ink);
        if (bg && this.options.showGrain) { this.paperWear(0.3, 0.3, -pt * 0.085 * H); this.vignette(0.32, hex('#2a1e10')); }
    }

    // ---- collage and photo assets, torn paper, stamps ----
    newsprintCanvas() {
        const { W, H, dpr } = this;
        const key = `${W}|${H}|${dpr}`;
        if (this.newsprint && this.newsprintKey === key) return this.newsprint;
        const cv = canvasOf(W * dpr, H * dpr);
        const c = cv.getContext('2d');
        c.scale(dpr, dpr); c.fillStyle = '#e7e3da'; c.fillRect(0, 0, W, H);
        const cols = Math.max(3, Math.round(W / 220));
        const cw = W / cols;
        for (let col = 0; col < cols; col++) {
            const x = col * cw + 12;
            let headline = true;
            let i = 0;
            for (let y = H * 0.06; y < H * 0.96; y += 9, i++) {
                if (rnd(col * 97 + i, 1) < 0.06) { headline = true; y += 14; continue; }
                let w = Math.max(0, cw - 24);
                if (rnd(col * 97 + i, 2) < 0.15) w *= rnd(col, i) * 0.8 + 0.1;
                if (headline) {
                    c.fillStyle = 'rgba(0,0,0,0.165)'; c.fillRect(x, y, w * 0.8, 6);
                    headline = false; y += 3; continue;
                }
                c.fillStyle = 'rgba(0,0,0,0.094)';
                for (let d = 0; d < w;) {
                    const run = 8 + ((d * 13 + (i * 7 + col)) % 23);
                    c.fillRect(x + d, y, Math.min(run, w - d), 3);
                    d += run + 3;
                }
            }
        }
        c.fillStyle = 'rgba(0,0,0,0.165)';
        for (let col = 1; col < cols; col++) c.fillRect(col * cw, H * 0.05, 1, H * 0.9);
        this.newsprint = cv; this.newsprintKey = key;
        return cv;
    }

    torn(w, h, seed) {
        const key = `${seed}|${w}|${h}`;
        const old = this.tornCache.get(key);
        if (old) return old;
        const n = 10, pts = [];
        for (let i = 0; i < n; i++) pts.push([-w / 2 + w * i / n, -h / 2 + (rnd(seed, i) - 0.5) * h * 0.06]);
        for (let i = 0; i < n; i++) pts.push([w / 2 + (rnd(seed, i + 20) - 0.5) * w * 0.04, -h / 2 + h * i / n]);
        for (let i = 0; i < n; i++) pts.push([w / 2 - w * i / n, h / 2 + (rnd(seed, i + 40) - 0.5) * h * 0.06]);
        for (let i = 0; i < n; i++) pts.push([-w / 2 + (rnd(seed, i + 60) - 0.5) * w * 0.04, h / 2 - h * i / n]);
        if (this.tornCache.size >= 400) this.tornCache.clear();
        this.tornCache.set(key, pts);
        return pts;
    }

    scraps(s, flow) {
        const { W, H } = this;
        const cols = [C.white, hex('#cdb48a'), this.pal.a, C.white, hex('#efe8d8')];
        const ride = Math.tanh((this.t - s.t0) * 0.5) * this.drift() * this.amp;
        for (let i = 0; i < 5; i++) {
            const q = this.paperCue(s, i * 0.145, 0.39);
            if (q <= 0) continue;
            const r = (o) => rnd(s.seed * 7 + i, o);
            const w = Math.min(W, H) * mix(0.22, 0.42, r(1));
            const h = w * mix(0.45, 0.9, r(2));
            const lift = (1 - q) * (1 - q) * this.amp;
            const side = 1 - 2 * (i % 2);
            const f = simOf(flow, sim(
                W * (0.08 + r(3) * 0.84) + side * w * (lift * 0.51 + ride * 0.18),
                H * (0.1 + r(4) * 0.8 - lift * (0.28 + r(6) * 0.24) - ride * (0.045 + r(7) * 0.1)),
                (r(5) - 0.5) * 0.5 + side * (lift * 0.58 + ride * 0.12), 1 + 0.2 * lift,
            ));
            const p = this.torn(w, h, s.seed + i);
            this.withAlpha(clamp(q * 6, 0, 1), () => {
                this.in(f, () => {
                    this.in(simT(4 + lift * w * 0.06, 6 + lift * w * 0.13), () => this.fillPolygon(p, alphaOf(C.black, 0.21 - 0.08 * lift)));
                    this.fillPolygon(p, cols[i]);
                    if (i === 1) {
                        const c = alphaOf(hex('#734832'), 0.56);
                        for (let j = 0; j < 7; j++) this.rect(w * 0.22, h * (-0.39 + j * 0.12), 1.5, h * 0.06, c);
                        this.ring(-w * 0.12, 0, h * 0.29, 1.8, c);
                        this.ring(-w * 0.12, 0, h * 0.23, 1, c);
                        this.rect(-w * 0.38, -h * 0.045, w * 0.51, h * 0.09, c);
                    } else if (i === 3) {
                        const inks = [this.pal.a, C.penRed, hex('#e8b923'), C.black];
                        for (let j = 0; j < 4; j++) this.rect(w * (-0.36 + j * 0.18), -h * 0.18, w * 0.16, h * 0.36, alphaOf(inks[j], 0.68));
                    } else {
                        const ink = hex('#00000030');
                        this.rect(-w * 0.38, -h * 0.3, w * 0.76, h * 0.1, ink);
                        for (let j = 1; j < 4; j++) this.rect(-w * 0.38, -h * 0.3 + j * h * 0.17, w * 0.6, h * 0.05, ink);
                    }
                });
            });
        }
    }

    fallbackView() {
        const key = `${this.pal.a.join(',')}|${this.pal.ink.join(',')}`;
        if (this.fallbackCanvas && this.fallbackKey === key) return this.fallbackCanvas;
        const w = 320, h = 192;
        const cv = canvasOf(w, h); const c = cv.getContext('2d'); const img = c.createImageData(w, h);
        const top = mixColor(this.pal.ink, C.black, 0.35), low = mixColor(this.pal.ink, this.pal.a, 0.6), moon = mixColor(this.pal.a, C.white, 0.55);
        const hills = [0, 1, 2].map((l) => mixColor(this.pal.ink, C.black, 0.25 + l * 0.22));
        const mx = 0.68 * w, my = 0.3 * h, mr = 14;
        const clamp01 = (v) => clamp(v, 0, 1);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            let col = mixColor(top, low, y / h);
            const d = Math.hypot(x - mx, y - my);
            if (d < mr) col = moon;
            else { const g = clamp01(1 - (d - mr * 0.8) / (mr * 4.2)); if (g > 0) col = mixColor(col, moon, g * 0.4); }
            for (let l = 0; l < 3; l++) {
                const base = h * (0.62 + l * 0.12);
                const ridge = base - Math.abs(Math.sin(x * w / 320 * 0.0035 * (l + 1) * 3.5 + l * 2.1)) * h * (0.26 - l * 0.06);
                if (y >= ridge) col = hills[l];
            }
            const i = (y * w + x) * 4;
            img.data[i] = col[0]; img.data[i + 1] = col[1]; img.data[i + 2] = col[2]; img.data[i + 3] = 255;
        }
        c.putImageData(img, 0, 0);
        this.fallbackCanvas = cv; this.fallbackKey = key;
        return cv;
    }
    drawView(x, y, w, h, tint = null) {
        if (!(w > 0) || !(h > 0)) return;
        let src = this.cover && this.cover.naturalWidth > 0 ? this.cover : this.fallbackView();
        if (!src) return;
        const sw = src.naturalWidth || src.width, sh = src.naturalHeight || src.height;
        const k = Math.max(w / sw, h / sh);
        const cw = w / k, ch = h / k;
        const sx = (sw - cw) / 2, sy = (sh - ch) / 2;
        const ctx = this.ctx;
        ctx.save();
        ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        ctx.globalAlpha = clamp(this.a, 0, 1);
        ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
        try { ctx.drawImage(src, sx, sy, cw, ch, x, y, w, h); } catch { /* a broken cover falls back to the page */ }
        if (tint && !(tint[0] > 250 && tint[1] > 250 && tint[2] > 250 && (tint[3] ?? 1) >= 0.999)) {
            ctx.globalCompositeOperation = 'multiply';
            ctx.fillStyle = cssRgb(tint); ctx.globalAlpha = clamp(this.a * (tint[3] ?? 1), 0, 1);
            ctx.fillRect(x, y, w, h);
        }
        ctx.restore(); ctx.globalAlpha = 1;
    }

    polaroid(x, y, size, rot, q) {
        const h = size * 1.18, pad = size * 0.06;
        this.in(sim(x, y, rot, mix(1.15, 1, q)), () => {
            this.rect(-size / 2 + 4, -h / 2 + 6, size, h, alphaOf(C.black, 0.2));
            this.rect(-size / 2, -h / 2, size, h, C.tapeWhite);
            const ps = size - 2 * pad;
            this.drawView(-ps / 2, -h / 2 + pad, ps, ps, C.white);
            this.pin(0, -h / 2 + pad * 0.6, Math.max(5, size * 0.04), q, C.penRed);
        });
    }
    sticky(x, y, size, rot, q) {
        this.in(sim(x, y, rot, mix(1.1, 1, q)), () => {
            this.rect(-size / 2 + 3, -size / 2 + 5, size, size, alphaOf(C.black, 0.16));
            this.rect(-size / 2, -size / 2, size, size, C.yellow);
            this.rect(-size / 2, -size / 2, size, size * 0.12, C.yellowTop);
            for (let i = 0; i < 3; i++) {
                const pts = cursivePoints(-size * 0.36, -size * 0.12 + i * size * 0.2, size * (0.66 - i * 0.14), size * 0.08, 4 - i);
                this.strokePartial([pts], clamp(q * 3 - i, 0, 1), 1.6, C.penBlue);
            }
        });
    }

    halftoneScreen(keyW, keyH) {
        const key = `${keyW}|${keyH}|${this.dpr}`;
        let got = this.halftoneCache.get(key);
        if (got) return got;
        const iw = Math.max(8, Math.round(keyW * this.dpr)), ih = Math.max(8, Math.round(keyH * this.dpr));
        const cv = canvasOf(iw, ih); const c = cv.getContext('2d'); const img = c.createImageData(iw, ih);
        const sx = keyW / iw, sy = keyH / ih;
        const pitch = 5;
        for (let py = 0; py < ih; py++) for (let px = 0; px < iw; px++) {
            const u = (px * sx + py * sy) / Math.SQRT2 / pitch, v = (px * sx - py * sy) / Math.SQRT2 / pitch;
            const d = Math.hypot(u - Math.round(u), v - Math.round(v));
            const a = clamp((d - 0.34) * 6, 0, 1);
            const i = (py * iw + px) * 4;
            img.data[i] = 233; img.data[i + 1] = 228; img.data[i + 2] = 216; img.data[i + 3] = Math.round(a * 255);
        }
        c.putImageData(img, 0, 0);
        if (this.halftoneCache.size > 24) this.halftoneCache.clear();
        this.halftoneCache.set(key, cv);
        return cv;
    }
    halftone(x, y, w, h, rot, q) {
        const keyW = Math.max(8, Math.floor(w / 8) * 8), keyH = Math.max(8, Math.floor(h / 8) * 8);
        const screen = this.halftoneScreen(keyW, keyH);
        this.in(sim(x, y, rot, mix(1.12, 1, q)), () => {
            this.rect(-keyW / 2 - 8 + 4, -keyH / 2 - 8 + 6, keyW + 16, keyH + 16 + keyH * 0.2, alphaOf(C.black, 0.2));
            this.rect(-keyW / 2 - 8, -keyH / 2 - 8, keyW + 16, keyH + 16 + keyH * 0.2, hex('#e9e4d8'));
            this.drawView(-keyW / 2, -keyH / 2, keyW, keyH, hex('#a9a297'));
            const ctx = this.ctx; ctx.save(); ctx.globalAlpha = clamp(this.a, 0, 1); ctx.drawImage(screen, 0, 0, screen.width, screen.height, -keyW / 2, -keyH / 2, keyW, keyH); ctx.restore(); ctx.globalAlpha = 1;
            this.rect(-keyW / 2, keyH / 2 + keyH * 0.06, keyW * 0.8, keyH * 0.035, alphaOf(C.black, 0.35));
            this.rect(-keyW / 2, keyH / 2 + keyH * 0.12, keyW * 0.55, keyH * 0.03, alphaOf(C.black, 0.25));
        });
    }

    stamp(x, y, size, rot, q, ground) {
        const h = size * 1.22;
        this.in(sim(x, y, rot, mix(1.2, 1, q)), () => {
            this.rect(-size / 2 + 3, -h / 2 + 4, size, h, alphaOf(C.black, 0.18));
            this.rect(-size / 2, -h / 2, size, h, C.paperStamp);
            const r = size * 0.035, step = size * 0.1;
            for (let d = step / 2; d < size; d += step) { this.circle(-size / 2 + d, -h / 2, r, ground); this.circle(-size / 2 + d, h / 2, r, ground); }
            for (let d = step / 2; d < h; d += step) { this.circle(-size / 2, -h / 2 + d, r, ground); this.circle(size / 2, -h / 2 + d, r, ground); }
            const inn = size * 0.1;
            this.rect(-size / 2 + inn, -h / 2 + inn, size - 2 * inn, h - 2 * inn, this.pal.a);
            this.drawWord(this.text('8'), size * 0.42, 0, -h * 0.08, 0, 1, C.white);
            this.drawWord(this.text('分'), size * 0.16, size * 0.18, h * 0.25, 0, 1, C.white);
            const mx = size * 0.42, my = -h * 0.3, mr = size * 0.36;
            const ink = alphaOf(hex('#1d1b19'), 0.55);
            this.ring(mx, my, mr, 1.6, ink); this.ring(mx, my, mr * 0.7, 1.2, ink);
            for (let i = 0; i < 3; i++) {
                const yy = my - mr * 0.4 + i * mr * 0.4;
                const pts = [[mx + mr * 1.05, yy]];
                for (let j = 1; j <= 8; j++) pts.push([mx + mr * 1.05 + j * mr * 0.22, yy + Math.sin(j * Math.PI / 2) * mr * 0.09]);
                this.strokePartial([pts], 1, 1.4, ink);
            }
        });
    }

    rubberStamp(s, L) {
        const hb = this.heroBox(L);
        if (!hb.ok) return;
        const { x, y, w } = hb;
        let u = this.t - s.words[s.hero].start;
        if (this.still) u = 1;
        if (u < 0) return;
        const e = eoc(u / 0.16), sh = L.f * 0.85, sw = sh * 1.9;
        this.in(L.frame(), () => {
            this.in(sim(x + w - sw * 0.25, y - sh * 0.15, -0.22 * s.lean, 1 + (1 - e) * 0.9), () => {
                this.withAlpha(0.85 * clamp(e * 2, 0, 1), () => {
                    this.strokeRect(-sw / 2, -sh / 2, sw, sh, sh * 0.12, Math.max(2, sh * 0.07), C.stampRed);
                    this.strokeRect(-sw / 2 + sh * 0.12, -sh / 2 + sh * 0.12, sw - sh * 0.24, sh * 0.76, sh * 0.06, 1.2, C.stampRed);
                    const stampText = this.text(this.stampText);
                    const stampSize = Math.min(sh * 0.5, (sw * 0.72) * SCENE_REF / Math.max(stampText.w, 1));
                    this.drawWord(stampText, stampSize, 0, 0, 0, 1, C.stampRed);
                });
            });
        });
    }

    ransom(it, x, y, rot, k, c, forceKeyword = false) {
        const papers = [C.white, hex('#e8e2d4'), this.pal.a, hex('#161616'), hex('#cdb48a')];
        if (!forceKeyword && c[0] > 250 && c[1] > 250 && c[2] > 250) c = C.penRed;
        // A keyword-coloured main word keeps its host colour on every clipping instead of
        // falling back to the default black/white ink mix; the black scrap gets a lifted tint.
        const inks = forceKeyword ? [c, c, c, mixColor(c, C.white, 0.4), c] : [c, hex('#161616'), C.white, C.white, hex('#161616')];
        const rs = Array.from(String(it.t.s).trim());
        const letters = []; let total = 0;
        for (let i = 0; i < rs.length; i++) {
            const sd = it.wi * 17 + i;
            const size = it.size * k * (0.86 + rnd(sd, 401) * 0.28);
            let l;
            if (/\s/u.test(rs[i])) l = { w: size * 0.3 };
            else { const t = this.text(rs[i]); l = { t, w: t.w * size / SCENE_REF, size, paper: Math.floor(rnd(sd, 402) * 5) }; }
            letters.push(l); total += l.w + it.size * k * 0.08;
        }
        this.in(sim(x, y, rot, 1), () => {
            let lx = -total / 2;
            for (let i = 0; i < letters.length; i++) {
                const l = letters[i], sd = it.wi * 17 + i;
                if (!l.t) { lx += l.w + it.size * k * 0.08; continue; }
                const cx = lx + l.w / 2;
                const w = l.w + l.size * 0.2, h = l.size * 1.04;
                const ar = Math.round(h / w * 4) / 4;
                const p = this.torn(100, 100 * ar, Math.floor(sd));
                this.in(sim(cx, (rnd(sd, 403) - 0.5) * l.size * 0.12, (rnd(sd, 404) - 0.5) * 0.3, 1), () => {
                    const ctx = this.ctx;
                    ctx.save(); ctx.scale(w / 100, h / 100 / ar);
                    this.in(simT(4, 5), () => this.fillPolygon(p, alphaOf(C.black, 0.22)));
                    this.fillPolygon(p, papers[l.paper]);
                    ctx.restore(); ctx.globalAlpha = 1;
                    this.drawWord(l.t, l.size, 0, 0, 0, 1, inks[l.paper]);
                });
                lx += l.w + it.size * k * 0.08;
            }
        });
    }

}

// Word-entrance kinds used by the paper sets (Cloudy sceneEntries for 横线纸 / 线场 / 剪报拼贴).
const ENTRY = Object.freeze({ slam: 0, type: 1, ink: 2, boxed: 3, split: 4, scatter: 5 });
const ENTRIES = Object.freeze({
    [SET.note]: [ENTRY.type, ENTRY.ink, ENTRY.boxed],
    [SET.strands]: [ENTRY.ink, ENTRY.split, ENTRY.scatter],
    [SET.clip]: [ENTRY.slam, ENTRY.split, ENTRY.scatter],
});
const AUTO_TRANSITIONS = Object.freeze(['wipe', 'pull', 'wipe', 'blinds']);
const TRANSITION_LENGTH = Object.freeze({ wipe: 0.8, pull: 0.9, blinds: 0.7, glitch: 0.7 });

function heroPop(u) {
    if (u < 0) return 1;
    if (u < 0.07) return mix(1.35, 1, eoc(u / 0.07));
    if (u < 0.13) return 1;
    return 1 + 0.09 * Math.exp(-(u - 0.13) * 9) * Math.sin((u - 0.13) * 22);
}

/** 按字数把词分成 n 行，不让任何一行为空（Cloudy sceneRows）。 */
function sceneRows(ws, n, chars) {
    n = Math.min(n, ws.length);
    let total = 0; for (const w of ws) total += chars(w);
    const rows = [];
    let from = 0, acc = 0;
    for (let i = 0; i < ws.length; i++) {
        acc += chars(ws[i]);
        const left = ws.length - i - 1;
        if (rows.length < n - 1 && (acc * n >= total * (rows.length + 1) || left === n - 1 - rows.length) && left > 0) {
            rows.push(ws.slice(from, i + 1)); from = i + 1;
        }
    }
    rows.push(ws.slice(from));
    return rows;
}

/** 手写连笔的一行：n 个环，来自 Cloudy 的 cursive。 */
function cursivePoints(x, y, w, h, n) {
    const steps = n * 10, pts = [];
    for (let i = 0; i <= steps; i++) {
        const u = i / steps * n * TAU;
        pts.push([x + w * u / (n * TAU) - h * 0.45 * Math.sin(u), y - h * 0.5 * Math.cos(u) + h * 0.15 * Math.sin(u * 0.37)]);
    }
    return pts;
}

/** 椭圆弧上取点，用于圈画与涂鸦。 */
function ellipsePoints(rx, ry, end, steps = 48) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
        const a = end * i / steps;
        pts.push([rx * Math.cos(a), ry * Math.sin(a)]);
    }
    return pts;
}
