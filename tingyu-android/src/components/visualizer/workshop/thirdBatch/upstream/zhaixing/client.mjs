/**
 * 摘星 Stargazing：Zilux2 的银河歌词效果（KaFuuChino2006/Zilux2，AGPL-3.0）的 Folium 接入。
 * 银河、星尘聚字、星流和轨道相机都由 vendor/zhaixing-engine.mjs（Zilux2 的 createGalaxy）绘制；
 * 这里把 Folia 的歌词、字体、封面色、时钟和设置喂进去，并增加「透明背景」开关。
 */
import { createZhaixingEngine } from './vendor/zhaixing-engine.mjs';
import { SETTINGS, DEFAULTS, optionsOf } from './settings.mjs';
import { coverColorsOfUrl } from './palette.mjs';
import { mountSettingsPanel } from './panel.mjs';
import { labelOf, normalizeLocale, translate } from './i18n.mjs';
import { keywordColorRanges, wordColorsKeyOf, wordColorsOf } from './wordcolors.mjs';

const read = (fn, fallback) => {
    try {
        const value = fn();
        return value === undefined || value === null ? fallback : value;
    } catch {
        return fallback;
    }
};

/** Folia 的逐词时间（秒）转成 Zilux2 的毫秒词表，并保留空格信息。 */
const toZiluxWords = (words) => {
    const result = [];
    let pendingSpace = false;
    for (const word of words || []) {
        const raw = String(word.text ?? '');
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

/**
 * 静态预览只传选中的一行；正常播放传整首。
 * 摘星引擎只画正文与星尘「下一句」，译文/罗马音交给 Folia 的共享副字幕层（hostLayers.subtitles=true）。
 */
const toZiluxSong = (ctx, staticIndex = -1, wordColors = []) => {
    const song = ctx.song || {};
    const all = Array.isArray(ctx.lines) ? ctx.lines : [];
    const lines = staticIndex >= 0 && all[staticIndex] ? [all[staticIndex]] : all;
    return {
        trackKey: String(song.id ?? song.trackKey ?? song.title ?? ctx.seed ?? 'zhaixing'),
        title: String(song.title ?? ''),
        artist: String(song.artist ?? ''),
        album: String(song.album ?? ''),
        coverUrl: read(() => ctx.getCoverUrl(), null) || undefined,
        durationMs: Math.max(0, Math.round(read(() => ctx.getDuration(), 0) * 1000)),
        // Folia 的歌词时钟已经包含用户的歌词偏移，不再二次偏移。
        lyricOffsetMs: 0,
        lines: lines.map((line) => {
            const start = Math.max(0, Number(line.startTime) || 0) * 1000;
            const end = Math.max(start + 20, (Number(line.endTime) || 0) * 1000);
            const text = String(line.fullText ?? '');
            return {
                timeMs: start,
                durationMs: end - start,
                text,
                translation: '',
                words: toZiluxWords(line.words),
                // 宿主主题里的关键词颜色；引擎按字形与区间的重叠给星尘与字形着色。
                keywordRanges: keywordColorRanges(text, wordColors),
            };
        }),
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

const mountZhaixing = (folium, container, ctx) => {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;overflow:hidden;';
    container.appendChild(host);

    const staticIndex = ctx.staticMode && Number.isInteger(ctx.staticLineIndex) ? Number(ctx.staticLineIndex) : -1;
    let wordColors = wordColorsOf(read(() => ctx.getTheme(), null));
    let wordColorsKey = wordColorsKeyOf(wordColors);
    let song = toZiluxSong(ctx, staticIndex, wordColors);
    const selectedLine = staticIndex >= 0 ? song.lines[0] : null;
    const staticMs = selectedLine ? Math.max(0, selectedLine.timeMs + selectedLine.durationMs - 50) : 0;

    let values = settingsOf(ctx);
    let settingsKey = settingsKeyOf(values);
    let options = optionsOf(values);
    const applySurface = () => {
        host.style.background = options.transparentBackground ? 'transparent' : '#04050c';
        // 星尘是加色发光字；透明模式叠在 Folia 的浅色背景上时，靠宿主不会有的深色描边保持可读。
        host.style.filter = options.transparentBackground
            ? 'drop-shadow(0 1px 1px rgba(2,6,18,.92)) drop-shadow(0 0 3px rgba(2,6,18,.78))'
            : 'none';
    };
    applySurface();
    let visible = read(() => ctx.getDisplay()?.showText, true) !== false;
    let fontStack = themeFontStack(folium, ctx);
    let coverUrl = read(() => ctx.getCoverUrl(), null);
    let cover = null;
    let coverRequested = false;
    let coverSeenUrl = null;
    let coverToken = 0;
    let time = 0;
    let lastFrame = 0;
    let disposed = false;
    let failed = false;
    let engine = null;

    const reducedQuery = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reduced = Boolean(reducedQuery?.matches);
    host.style.visibility = visible ? '' : 'hidden';

    let errorBox = null;
    const fail = (error) => {
        if (failed || disposed) return;
        failed = true;
        folium.log.error('[zhaixing] 渲染失败', error);
        const locale = normalizeLocale(read(() => document.documentElement.lang, '') || navigator.language);
        if (!errorBox) {
            errorBox = document.createElement('div');
            errorBox.style.cssText = 'position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;color:#f8fafc;background:rgba(4,5,12,.78);text-shadow:0 1px 6px rgba(0,0,0,.85);font:500 14px/1.6 system-ui,sans-serif;';
            host.appendChild(errorBox);
        }
        errorBox.textContent = translate('WebGL 不可用，摘星暂时无法显示。', locale);
        errorBox.style.display = 'flex';
    };

    try {
        engine = createZhaixingEngine(host, { compact: Boolean(ctx.isPreview || ctx.staticMode), onContextLost: fail });
    } catch (error) {
        fail(error);
    }

    const resize = (width, height) => {
        if (!engine || !width || !height) return;
        const dpr = Math.min(2, ctx.getSurface().dprLimit, Number(window.devicePixelRatio) || 1, Math.sqrt(6000000 / Math.max(1, width * height)));
        engine.resize(width, height, dpr);
    };

    /** 只有「跟随封面」时才取封面色；固定配色不发请求。 */
    const ensureCover = () => {
        if (!options.followCover) {
            coverToken += 1;
            cover = null;
            coverRequested = false;
            coverSeenUrl = null;
            return;
        }
        if (coverRequested && coverSeenUrl === coverUrl) return;
        coverRequested = true;
        coverSeenUrl = coverUrl;
        const token = ++coverToken;
        if (!coverUrl) {
            cover = null;
            return;
        }
        // 新封面取色完成前保留上一张的色板，避免换歌时先闪回固定配色。
        void coverColorsOfUrl(coverUrl).then((colors) => {
            if (disposed || token !== coverToken) return;
            cover = colors;
            paint();
        }).catch(() => {});
    };

    let lastDt = 0;
    const paint = () => {
        if (disposed || failed || !engine || !visible) return;
        const ms = staticIndex >= 0 ? staticMs : Math.max(0, read(() => ctx.lyricTime.get(), 0) * 1000);
        const paused = staticIndex >= 0 || read(() => ctx.isPaused(), false);
        const quiet = reduced;
        try {
            engine.draw(song, ms, time, quiet ? 0 : lastDt, options, options.followCover ? cover : null, quiet, paused);
        } catch (error) {
            fail(error);
        }
    };

    const initialWidth = host.clientWidth || container.clientWidth;
    const initialHeight = host.clientHeight || container.clientHeight;
    resize(initialWidth, initialHeight);
    if (engine) engine.setFont(fontStack, ctx.getTheme()?.fontWeight);
    ensureCover();
    paint();

    const offFrame = ctx.onFrame((timestamp) => {
        if (disposed || failed || !engine || !visible) return;
        const dt = lastFrame ? Math.min(0.08, Math.max(0, timestamp - lastFrame) / 1000) : 0;
        lastFrame = timestamp;
        lastDt = dt;
        const paused = staticIndex >= 0 || read(() => ctx.isPaused(), false);
        if (!paused && !reduced) time += dt;
        // 每帧都重绘：暂停/静态预览下相机拖拽与滚轮回弹仍需推进，负歌词时间开头也要让银河自转。
        paint();
    });

    const offResize = ctx.onResize((size) => {
        if (disposed) return;
        resize(Number(size?.width) || host.clientWidth, Number(size?.height) || host.clientHeight);
        engine?.invalidate();
        paint();
    });

    const onReduced = () => {
        if (disposed) return;
        reduced = Boolean(reducedQuery?.matches);
        paint();
    };
    if (reducedQuery?.addEventListener) reducedQuery.addEventListener('change', onReduced);

    const onFonts = () => {
        if (disposed || !engine || failed) return;
        engine.invalidate();
        paint();
    };
    if (document.fonts?.addEventListener) document.fonts.addEventListener('loadingdone', onFonts);
    if (document.fonts?.ready) {
        void document.fonts.ready.then(() => {
            if (!disposed) onFonts();
        });
    }

    const offChange = ctx.onChange(() => {
        if (disposed) return;
        const nextVisible = read(() => ctx.getDisplay()?.showText, true) !== false;
        if (nextVisible !== visible) {
            visible = nextVisible;
            host.style.visibility = visible ? '' : 'hidden';
            if (visible) {
                lastFrame = 0;
            }
        }
        const nextValues = settingsOf(ctx);
        const nextKey = settingsKeyOf(nextValues);
        if (nextKey !== settingsKey) {
            settingsKey = nextKey;
            values = nextValues;
            const previous = options;
            options = optionsOf(values);
            applySurface();
            if (previous.scale !== options.scale || previous.next !== options.next || previous.emphasis !== options.emphasis) {
                engine?.invalidate();
            }
            ensureCover();
        }
        const nextCoverUrl = read(() => ctx.getCoverUrl(), null);
        if (nextCoverUrl !== coverUrl) {
            coverUrl = nextCoverUrl;
            ensureCover();
        }
        const nextFont = themeFontStack(folium, ctx);
        if (nextFont !== fontStack) {
            fontStack = nextFont;
            engine?.setFont(fontStack, ctx.getTheme()?.fontWeight);
        }
        const nextWordColors = wordColorsOf(read(() => ctx.getTheme(), null));
        const nextWordKey = wordColorsKeyOf(nextWordColors);
        if (nextWordKey !== wordColorsKey) {
            wordColorsKey = nextWordKey;
            wordColors = nextWordColors;
            song = toZiluxSong(ctx, staticIndex, wordColors);
            engine?.invalidate();
        }
        paint();
    });

    return () => {
        disposed = true;
        offFrame();
        offResize();
        offChange();
        if (reducedQuery?.removeEventListener) reducedQuery.removeEventListener('change', onReduced);
        if (document.fonts?.removeEventListener) document.fonts.removeEventListener('loadingdone', onFonts);
        engine?.dispose();
        engine = null;
        host.remove();
    };
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'zhaixing',
        label: labelOf('摘星'),
        order: 480,
        // 摘星引擎不画译文/罗马音，交给 Folia 的共享副字幕层；透明模式下背景层留给 Folia 自己。
        hostLayers: { background: true, subtitles: true },
        settings: SETTINGS,
        settingsPanel: mountSettingsPanel,
        mount: (container, ctx) => mountZhaixing(folium, container, ctx),
    });
}
