/**
 * 像素旅途 Pixel Journey：Zilux2（KaFuuChino2006/Zilux2，AGPL-3.0）「像素旅途」歌词效果的 Folium 接入。
 * 风景、3D 踩字、字模与逐字演出全部由 vendor/pixel-engine.mjs（真实 pixelWorld / pixelScore /
 * pixelPrint / pixelLand 等）绘制；这里把 Folia 的歌词、字体、时钟、字幕设置与设置面板接上，
 * 并新增「透明背景」：跳过整屏风景，只留像素歌词字与译文，让 Folia 自己的背景透出来。
 * 上游 pixelWorld 不依赖封面色，本模组不请求、也不取色封面。
 */
import { createPixelEngine } from './vendor/pixel-engine.mjs';
import { SETTINGS, DEFAULTS, optionsOf } from './settings.mjs';
import { mountSettingsPanel } from './panel.mjs';
import { labelOf, normalizeLocale, translate } from './i18n.mjs';
import { keywordColorRanges } from './wordcolors.mjs';

const read = (fn, fallback) => {
    try {
        const value = fn();
        return value === undefined || value === null ? fallback : value;
    } catch {
        return fallback;
    }
};
const clamp01 = (value) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

/** Folia 的逐词时间（秒）转成 Zilux2 的毫秒词表，并保留空格信息。 */
const toZiluxWords = (words) => {
    const result = [];
    let pendingSpace = false;
    for (const word of words || []) {
        const raw = String(word?.text ?? '');
        const trimmed = raw.trim();
        if (!trimmed) {
            if (raw.length > 0) pendingSpace = true;
            continue;
        }
        const startMs = Math.max(0, Number(word.startTime) * 1000);
        const endMs = Math.max(startMs + 1, Number(word.endTime) * 1000);
        result.push({ text: trimmed, startMs, endMs, spaceBefore: pendingSpace || /^\s/.test(raw) });
        pendingSpace = /\s+$/u.test(raw);
    }
    return result;
};

/** 跟 Folia 的字幕设置走：译文 / 罗马音 / 不显示。 */
const captionModeOf = (display) => {
    if (!display || display.hideTranslationSubtitle || display.showSubtitleTranslation === false) return 'none';
    if (display.subtitleContentMode === 'none') return 'none';
    if (display.subtitleContentMode === 'romanization') return 'romanization';
    if (display.subtitleContentMode === 'translation') return 'translation';
    return 'translation';
};

const captionOf = (line, mode) => {
    if (mode === 'none') return '';
    const role = mode === 'romanization' ? 'romanization' : 'translation';
    const direct = String(role === 'romanization' ? line.romanization ?? '' : line.translation ?? '').trim();
    if (direct) return direct;
    const alternate = Array.isArray(line.alternateTexts)
        ? line.alternateTexts.find((entry) => entry?.role === role && String(entry.text ?? '').trim())
        : null;
    return alternate ? String(alternate.text) : '';
};

/**
 * 组装上游 LumiereSongInput。静态预览只传选中的那一行，并把结束时间收到最后一个词，
 * 保证整行时间轴不会把预览推进到下一句。
 */
const toZiluxSong = (ctx, staticIndex, captionMode, wordColors = []) => {
    const song = ctx.song || {};
    const all = Array.isArray(ctx.lines) ? ctx.lines : [];
    const chosen = staticIndex >= 0 && all[staticIndex] ? [all[staticIndex]] : staticIndex >= 0 ? [] : all;
    const lines = chosen.map((line) => {
        const words = toZiluxWords(line.words);
        const start = Math.max(0, Number(line.startTime) || 0) * 1000;
        let end = Math.max(start + 20, (Number(line.endTime) || 0) * 1000);
        if (staticIndex >= 0 && words.length) end = Math.max(start + 20, Math.min(end, words[words.length - 1].endMs));
        // Trim the same text `candyScore.syllables` uses; keyword ranges and syllable
        // offsets both refer to this trimmed line (pixelScore shifts ranges on merge).
        const text = String(line.fullText ?? '').trim();
        return {
            timeMs: start,
            durationMs: end - start,
            text,
            translation: captionOf(line, captionMode),
            words,
            keywordRanges: keywordColorRanges(text, wordColors),
        };
    });
    let durationMs = Math.max(0, Math.round(Number(read(() => ctx.getDuration(), 0)) * 1000));
    if (staticIndex >= 0 && lines.length) durationMs = lines[0].timeMs + lines[0].durationMs;
    return {
        trackKey: String(song.id ?? song.trackKey ?? song.title ?? 'pixel-journey'),
        title: String(song.title ?? ''),
        artist: String(song.artist ?? ''),
        album: String(song.album ?? ''),
        // Folia 的歌词时钟已经包含用户的歌词偏移，不再二次偏移。
        lyricOffsetMs: 0,
        durationMs,
        lines,
    };
};

const settingsOf = (ctx) => {
    const value = read(() => ctx.getSettings(), null);
    return value && typeof value === 'object' ? value : {};
};

const settingsKeyOf = (values) => SETTINGS
    .map(({ key }) => `${key}=${JSON.stringify(values?.[key] ?? DEFAULTS[key])}`)
    .join('|');

/** 始终使用 Folia 当前歌词字体栈，叠在 Zilux2 默认字族前；没有宿主字体时保持引擎字族。 */
const themeFontStack = (folium, ctx) => {
    const theme = read(() => ctx.getTheme(), null);
    if (!theme) return '';
    return String(read(() => folium.theme.resolveFontStack(theme), '') || '');
};

/** Folia 主题关键词配色：只认 {word, color}，无效项由 wordcolors.mjs 的解析过滤。 */
const wordColorsOf = (ctx) => {
    const theme = read(() => ctx.getTheme(), null);
    const list = Array.isArray(theme?.wordColors) ? theme.wordColors : [];
    return list
        .filter((entry) => entry && typeof entry.word === 'string' && typeof entry.color === 'string')
        .map(({ word, color }) => ({ word, color }));
};
const wordColorsKeyOf = (list) => JSON.stringify(list);

const mountPixelJourney = (folium, container, ctx) => {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;overflow:hidden;';
    container.appendChild(host);

    const staticIndex = ctx.staticMode && Number.isInteger(ctx.staticLineIndex) ? Number(ctx.staticLineIndex) : -1;
    let captionMode = captionModeOf(read(() => ctx.getDisplay(), null));
    let durationMs = Math.max(0, Math.round(Number(read(() => ctx.getDuration(), 0)) * 1000));
    let wordColors = wordColorsOf(ctx);
    let wordColorsKey = wordColorsKeyOf(wordColors);
    let song = toZiluxSong(ctx, staticIndex, captionMode, wordColors);
    let values = settingsOf(ctx);
    let settingsKey = settingsKeyOf(values);
    let options = optionsOf(values);
    let visible = read(() => ctx.getDisplay()?.showText, true) !== false;
    let fontStack = themeFontStack(folium, ctx);
    let force = true;
    let lastMs = Number.NaN;
    let sizeWidth = 0;
    let sizeHeight = 0;
    let disposed = false;
    let failed = false;
    let engine = null;

    const reducedQuery = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reduced = Boolean(reducedQuery?.matches);

    host.style.visibility = visible ? '' : 'hidden';
    host.style.background = options.transparentBackground ? 'transparent' : '#100e33';

    let errorBox = null;
    const fail = (error) => {
        if (failed || disposed) return;
        failed = true;
        read(() => folium.log.error('[pixel-journey] 渲染失败', error), undefined);
        const locale = normalizeLocale(read(() => document.documentElement.lang, '') || read(() => navigator.language, '') || 'en');
        if (!errorBox) {
            errorBox = document.createElement('div');
            errorBox.style.cssText = 'position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;color:inherit;font:500 14px/1.6 system-ui,sans-serif;';
            host.appendChild(errorBox);
        }
        errorBox.textContent = translate('无法创建像素画布，像素旅途暂时无法显示。', locale);
        errorBox.style.display = 'flex';
    };

    try {
        engine = createPixelEngine(host);
    } catch (error) {
        fail(error);
    }

    /** 静态预览取该行 62% 处（最多 4.2 秒），让前半句已点亮、当前字处于高亮状态。 */
    const staticMs = () => {
        const line = song.lines[0];
        if (!line) return 0;
        return line.timeMs + Math.min(line.durationMs * 0.62, 4200);
    };

    const paint = (hard = false) => {
        if (disposed || failed || !engine || !visible || !song) return;
        const ms = staticIndex >= 0 ? staticMs() : Math.max(0, Number(read(() => ctx.lyricTime.get(), 0)) * 1000);
        if (!Number.isFinite(ms)) return;
        if (!hard && !force && ms === lastMs) return;
        force = false;
        lastMs = ms;
        const quiet = staticIndex >= 0 || reduced;
        const pulse = quiet ? 0 : clamp01(Number(read(() => ctx.audio?.getPower?.(), 0)));
        try {
            // 15 个上游参数 + Folia 透明开关；透明时引擎只画歌词字与译文。
            engine.draw(song, ms, options, pulse, quiet, options.transparentBackground);
        } catch (error) {
            fail(error);
        }
    };

    const applySize = (width, height) => {
        if (disposed || failed || !engine) return;
        const nextWidth = Math.round(Number(width) || 0);
        const nextHeight = Math.round(Number(height) || 0);
        if (nextWidth <= 0 || nextHeight <= 0 || (nextWidth === sizeWidth && nextHeight === sizeHeight)) return;
        sizeWidth = nextWidth;
        sizeHeight = nextHeight;
        engine.resize(nextWidth, nextHeight);
        force = true;
        lastMs = Number.NaN;
    };

    const initialWidth = host.clientWidth || container.clientWidth || 0;
    const initialHeight = host.clientHeight || container.clientHeight || 0;
    applySize(initialWidth, initialHeight);
    // Always call setFont, even for an empty stack: the font stub is module-wide,
    // so a remount with no host font must clear the previous mount's stack.
    if (engine) engine.setFont(fontStack);
    paint(true);

    const offFrame = ctx.onFrame(() => {
        if (disposed || failed || !engine || !visible) return;
        paint();
    });

    const offResize = ctx.onResize((size) => {
        if (disposed) return;
        applySize(Number(size?.width) || host.clientWidth, Number(size?.height) || host.clientHeight);
        paint(true);
    });

    // 宿主没有送 onResize 时（或挂载时容器还是 0 宽），也跟随容器自身尺寸变化。
    const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
        if (disposed) return;
        applySize(host.clientWidth, host.clientHeight);
        paint(true);
    }) : null;
    resizeObserver?.observe(host);

    const onReduced = () => {
        if (disposed) return;
        reduced = Boolean(reducedQuery?.matches);
        force = true;
        lastMs = Number.NaN;
        paint(true);
    };
    const bindReduced = (() => {
        if (!reducedQuery) return () => {};
        if (reducedQuery.addEventListener) {
            reducedQuery.addEventListener('change', onReduced);
            return () => reducedQuery.removeEventListener('change', onReduced);
        }
        if (reducedQuery.addListener) {
            reducedQuery.addListener(onReduced);
            return () => reducedQuery.removeListener(onReduced);
        }
        return () => {};
    })();

    const onFonts = () => {
        if (disposed || failed) return;
        engine?.invalidate();
        force = true;
        lastMs = Number.NaN;
        paint(true);
    };
    if (document.fonts?.addEventListener) document.fonts.addEventListener('loadingdone', onFonts);
    if (document.fonts?.ready) {
        void document.fonts.ready.then(() => {
            if (!disposed) onFonts();
        });
    }

    const offChange = ctx.onChange(() => {
        if (disposed) return;
        const display = read(() => ctx.getDisplay(), null);
        const nextVisible = display?.showText !== false;
        if (nextVisible !== visible) {
            visible = nextVisible;
            host.style.visibility = visible ? '' : 'hidden';
            if (visible) {
                force = true;
                lastMs = Number.NaN;
            }
        }
        const nextCaption = captionModeOf(display);
        const nextDuration = Math.max(0, Math.round(Number(read(() => ctx.getDuration(), 0)) * 1000));
        const nextWordColors = wordColorsOf(ctx);
        const nextWordColorsKey = wordColorsKeyOf(nextWordColors);
        if (nextCaption !== captionMode || nextDuration !== durationMs || nextWordColorsKey !== wordColorsKey) {
            captionMode = nextCaption;
            durationMs = nextDuration;
            wordColors = nextWordColors;
            wordColorsKey = nextWordColorsKey;
            song = toZiluxSong(ctx, staticIndex, captionMode, wordColors);
            force = true;
            lastMs = Number.NaN;
        }
        const nextValues = settingsOf(ctx);
        const nextKey = settingsKeyOf(nextValues);
        if (nextKey !== settingsKey) {
            settingsKey = nextKey;
            values = nextValues;
            options = optionsOf(values);
            host.style.background = options.transparentBackground ? 'transparent' : '#100e33';
            force = true;
            lastMs = Number.NaN;
        }
        const nextFont = themeFontStack(folium, ctx);
        if (nextFont !== fontStack) {
            fontStack = nextFont;
            engine?.setFont(fontStack);
            force = true;
            lastMs = Number.NaN;
        }
        paint(true);
    });

    return () => {
        disposed = true;
        offFrame();
        offResize();
        offChange();
        bindReduced();
        resizeObserver?.disconnect();
        if (document.fonts?.removeEventListener) document.fonts.removeEventListener('loadingdone', onFonts);
        engine?.dispose();
        engine = null;
        host.remove();
    };
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'pixel-journey',
        label: labelOf('像素旅途'),
        order: 490,
        // 自己画歌词与译文；背景层永远交给宿主，透明模式下就能看到 Folia 自己的背景。
        hostLayers: { background: true, subtitles: false },
        settings: SETTINGS,
        settingsPanel: mountSettingsPanel,
        mount: (container, ctx) => mountPixelJourney(folium, container, ctx),
    });
}
