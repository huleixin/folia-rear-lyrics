/**
 * 换景 Scene Shift：Cloudy 律动「换景」复古纸感组的 Folium 接入。
 * 场景规划在 scene.mjs，Canvas 渲染在 engine.mjs；这里负责跟随 Folia 的歌词时钟、
 * 主题、字体、显示设置与模组设置，并在静态预览 / 减少动态效果时停住动画。
 */
import { SETTINGS, optionsOf } from './settings.mjs';
import { mountSettingsPanel } from './panel.mjs';
import { labelOf, normalizeLocale, translate } from './i18n.mjs';
import { createSceneEngine, staticTimeFor } from './engine.mjs';

const read = (fn, fallback) => {
    try {
        const value = fn();
        return value === undefined || value === null ? fallback : value;
    } catch {
        return fallback;
    }
};

const settingsOf = (ctx) => {
    const value = read(() => ctx.getSettings(), null);
    return value && typeof value === 'object' ? value : {};
};

const themeStackOf = (folium, theme) => {
    if (!theme) return 'sans-serif';
    const stack = read(() => folium.theme.resolveFontStack(theme), '');
    return String(stack || '').trim() || 'sans-serif';
};

const themeWeightOf = (folium, theme) => {
    const weight = Number(read(() => folium.theme.resolveFontWeight(theme, 800), 800));
    return Number.isFinite(weight) && weight > 0 ? Math.min(900, Math.max(100, Math.round(weight))) : 800;
};

const mountHuanjing = (folium, container, ctx) => {
    const doc = container.ownerDocument || document;
    const host = doc.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;overflow:hidden;';
    host.setAttribute('data-huanjing', 'scene-stage');
    container.appendChild(host);
    const canvas = doc.createElement('canvas');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);

    const staticIndex = ctx.staticMode && Number.isInteger(ctx.staticLineIndex) ? Number(ctx.staticLineIndex) : -1;
    const locale = normalizeLocale(read(() => doc.documentElement?.lang, '') || navigator.language || 'en');
    let errorBox = null;
    let disposed = false;
    let failed = false;
    let dirty = true;
    let lastTime = Number.NaN;
    let reduced = false;
    let engine = null;

    const fail = (error) => {
        if (failed || disposed) return;
        failed = true;
        folium.log.error('[huanjing] 换景渲染失败', error);
        if (!errorBox) {
            errorBox = doc.createElement('div');
            errorBox.style.cssText = 'position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;color:inherit;font:500 14px/1.6 system-ui,sans-serif;';
            host.appendChild(errorBox);
        }
        const unsupported = String(error?.message || error || '').includes('2d-context-unavailable');
        errorBox.textContent = translate(unsupported ? '浏览器不支持画布，换景暂时无法显示。' : '换景渲染出错，请查看开发者控制台。', locale);
        errorBox.style.display = 'flex';
    };

    const reducedQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    reduced = Boolean(reducedQuery?.matches);

    const staticTime = staticIndex >= 0 ? staticTimeFor(ctx.lines, staticIndex) : 0;

    const readState = () => {
        const theme = read(() => ctx.getTheme(), null) || {};
        const display = read(() => ctx.getDisplay(), null) || {};
        const surface = read(() => ctx.getSurface(), null) || {};
        const options = optionsOf(settingsOf(ctx));
        const liveLocale = normalizeLocale(read(() => doc.documentElement?.lang, '') || navigator.language || locale);
        const wordColors = Array.isArray(theme.wordColors)
            ? theme.wordColors.filter((entry) => entry && typeof entry.word === 'string' && typeof entry.color === 'string' && entry.word.trim() && entry.color.trim())
            : [];
        const resolveWordColor = read(() => folium.lyrics.resolveWordColor, null);
        let wordColorOf = null;
        if (wordColors.length && typeof resolveWordColor === 'function') {
            wordColorOf = (wordText) => {
                try {
                    const color = resolveWordColor(wordText, wordColors, '', { cjkMatchMode: 'bidirectional-contains' });
                    return typeof color === 'string' ? color : '';
                } catch {
                    return '';
                }
            };
        }
        return {
            lines: ctx.lines || [],
            duration: Math.max(0, Number(read(() => ctx.getDuration(), 0)) || 0),
            theme,
            fontStack: themeStackOf(folium, theme),
            fontWeight: themeWeightOf(folium, theme),
            wordColorsKey: JSON.stringify(wordColors),
            wordColorOf,
            display,
            options,
            surface,
            coverUrl: read(() => ctx.getCoverUrl(), null) || null,
            stampText: translate('已刊', liveLocale),
        };
    };

    const applySize = (size) => {
        if (!engine || disposed) return;
        const width = Math.max(1, Number(size?.width) || host.clientWidth || container.clientWidth || 0);
        const height = Math.max(1, Number(size?.height) || host.clientHeight || container.clientHeight || 0);
        if (width < 2 || height < 2) return;
        const dpr = Math.min(2, Number(window.devicePixelRatio) || 1, Math.sqrt(6000000 / Math.max(1, width * height)));
        engine.setSize(width, height, dpr);
    };

    const paint = () => {
        if (disposed || failed || !engine) return;
        let t = staticTime;
        if (staticIndex < 0) {
            // The lyric clock can be negative with a positive lyric offset; Cloudy feeds it through as-is.
            const raw = Number(read(() => ctx.lyricTime.get(), 0));
            t = Number.isFinite(raw) ? raw : 0;
        }
        if (!dirty && t === lastTime) return;
        dirty = false;
        try {
            const state = readState();
            engine.update(state);
            engine.setCover(state.coverUrl);
            engine.render(t, { still: staticIndex >= 0 || reduced });
            lastTime = t;
        } catch (error) {
            fail(error);
        }
    };

    try {
        engine = createSceneEngine(canvas, {
            onNeedPaint: () => { if (!disposed) { dirty = true; paint(); } },
        });
    } catch (error) {
        fail(error);
        return () => { disposed = true; host.remove(); };
    }

    applySize({ width: host.clientWidth || container.clientWidth, height: host.clientHeight || container.clientHeight });
    paint();

    const offFrame = ctx.onFrame(() => { if (!disposed && !failed) paint(); });
    const offTime = typeof ctx.onLyricTime === 'function' ? ctx.onLyricTime(() => { if (!disposed && !failed) paint(); }) : null;
    const offResize = ctx.onResize((size) => {
        if (disposed || failed) return;
        applySize(size);
        dirty = true;
        paint();
    });
    const offChange = ctx.onChange(() => {
        if (disposed || failed) return;
        dirty = true;
        paint();
    });

    const onReduced = () => {
        if (disposed) return;
        reduced = Boolean(reducedQuery?.matches);
        dirty = true; paint();
    };
    if (reducedQuery?.addEventListener) reducedQuery.addEventListener('change', onReduced);

    const onFonts = () => {
        if (disposed || failed || !engine) return;
        engine.textCache.clear();
        engine.clearLayouts();
        dirty = true; paint();
    };
    if (doc.fonts?.addEventListener) doc.fonts.addEventListener('loadingdone', onFonts);
    if (doc.fonts?.ready) {
        void doc.fonts.ready.then(() => { if (!disposed) onFonts(); });
    }

    return () => {
        disposed = true;
        offFrame?.();
        offTime?.();
        offResize?.();
        offChange?.();
        if (reducedQuery?.removeEventListener) reducedQuery.removeEventListener('change', onReduced);
        if (doc.fonts?.removeEventListener) doc.fonts.removeEventListener('loadingdone', onFonts);
        engine?.setCover(null);
        engine = null;
        host.remove();
    };
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'huanjing',
        label: labelOf('换景'),
        order: 470,
        // 宿主画背景（透明模式要露出来）和副字幕（换景自己只画歌词与布景）。
        hostLayers: { background: true, subtitles: true },
        settings: SETTINGS,
        settingsPanel: mountSettingsPanel,
        mount: (container, ctx) => mountHuanjing(folium, container, ctx),
    });
}
