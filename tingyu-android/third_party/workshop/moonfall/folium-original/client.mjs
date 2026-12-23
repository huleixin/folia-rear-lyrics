/**
 * 月落星阶 Moonfall：Zilux2 v1.4.0 的「月落星阶」歌词舞台（KaFuuChino2006/Zilux2，AGPL-3.0）的 Folium 接入。
 *
 * 金阶、月相、星海、极光与弧形排字全部由 vendor/moonfall-engine.mjs 里的真实 createMoonfallStage 绘制；
 * 这里只喂入 Folia 的歌词/时间/字体/主题关键词/封面取色/设置，并实现透明背景、静态预览与生命周期。
 * 纯 Canvas2D：不加载 WebGL、不发网络请求（只有「跟随封面」时用宿主给的封面地址做一次只读取色）。
 */
import { createMoonfallEngine } from './vendor/moonfall-engine.mjs';
import { SETTINGS, optionsOf } from './settings.mjs';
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
        const raw = String(word?.text ?? '');
        const trimmed = raw.trim();
        if (!trimmed) {
            if (raw.length > 0) pendingSpace = true;
            continue;
        }
        const startRaw = Math.max(0, Number(word?.startTime) * 1000);
        const endRaw = Math.max(0, Number(word?.endTime) * 1000);
        const startMs = Number.isFinite(startRaw) ? startRaw : 0;
        const endMs = Number.isFinite(endRaw) ? Math.max(startMs + 1, endRaw) : startMs + 1;
        result.push({ text: trimmed, startMs, endMs, spaceBefore: pendingSpace || /^\s/.test(raw) });
        pendingSpace = /\s+$/u.test(raw);
    }
    return result;
};

/** 当前语言（注册名走 labelOf；错误提示走 translate）。 */
const currentLocale = () => normalizeLocale(
    read(() => document.documentElement.lang, '') || read(() => navigator.language, 'en') || 'en',
);

/**
 * 把 Folia 的歌词转成上游 stage 需要的行。normal 时送整首；静态预览只送选中的一行。
 * `keywordRanges` 是相对 line.fullText 的 UTF-16 区间；上游 moonfallScore 会把它映射到每个字形。
 */
const toZiluxSong = (ctx, staticIndex = -1, wordColors = []) => {
    const song = ctx.song || {};
    const all = Array.isArray(ctx.lines) ? ctx.lines : [];
    const lines = staticIndex >= 0 && all[staticIndex] ? [all[staticIndex]] : all;
    return {
        trackKey: String(song.id ?? song.trackKey ?? song.title ?? ctx.seed ?? 'moonfall'),
        title: String(song.title ?? ''),
        artist: String(song.artist ?? ''),
        album: String(song.album ?? ''),
        coverUrl: read(() => ctx.getCoverUrl(), null) || undefined,
        durationMs: Math.max(0, Math.round(Number(read(() => ctx.getDuration(), 0)) * 1000)),
        // Folia 的歌词时钟已经包含用户的歌词偏移，不能再二次偏移。
        lyricOffsetMs: 0,
        lines: lines.map((line) => {
            const startRaw = Number(line?.startTime) * 1000;
            const endRaw = Number(line?.endTime) * 1000;
            const start = Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0;
            const end = Number.isFinite(endRaw) ? Math.max(start + 20, endRaw) : start + 4000;
            const text = String(line?.fullText ?? '');
            return {
                timeMs: start,
                durationMs: end - start,
                text,
                translation: '',
                words: toZiluxWords(line?.words),
                keywordRanges: keywordColorRanges(text, wordColors),
            };
        }),
    };
};

const settingsOf = (ctx) => {
    const value = read(() => ctx.getSettings(), null);
    return value && typeof value === 'object' ? value : {};
};

/** 只用 Folia 主题解析出的完整字体栈；空串时引擎才退回上游 fonts[font] 备用字族。 */
const themeFontStack = (folium, ctx) => {
    const theme = read(() => ctx.getTheme(), null);
    if (!theme) return '';
    return String(read(() => folium.theme.resolveFontStack(theme), '') || '');
};

const staticInfoOf = (ctx, song, staticIndex) => {
    const selected = staticIndex >= 0 ? song.lines[0] : null;
    return selected ? Math.max(0, selected.timeMs + selected.durationMs - 50) : 0;
};

const mountMoonfall = (folium, container, ctx) => {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;overflow:hidden;';
    container.appendChild(host);

    const allLines = Array.isArray(ctx.lines) ? ctx.lines : [];
    const rawStaticIndex = ctx.staticMode && Number.isInteger(ctx.staticLineIndex) ? Number(ctx.staticLineIndex) : -1;
    const staticIndex = rawStaticIndex >= 0 && rawStaticIndex < allLines.length ? rawStaticIndex : -1;
    const fixed = ctx.staticMode === true || staticIndex >= 0;

    let wordColors = wordColorsOf(read(() => ctx.getTheme(), null));
    let wordColorsKey = wordColorsKeyOf(wordColors);
    let song = toZiluxSong(ctx, staticIndex, wordColors);
    let staticMs = staticInfoOf(ctx, song, staticIndex);
    let title = String(ctx.song?.title ?? '');

    let values = settingsOf(ctx);
    let options = optionsOf(values);
    let optionsKey = JSON.stringify(options);

    let visible = read(() => ctx.getDisplay()?.showText, true) !== false;
    host.style.visibility = visible ? '' : 'hidden';

    const applySurface = () => {
        // 透明模式必须让容器本身也完全透明，否则 Folia 的背景会被这层盖住。
        // 常规模式先垫与默认夜空相近的底色，等第一帧天空铺满；引擎会画不透明天空。
        host.style.background = options.transparentBackground ? 'transparent' : '#01041b';
    };
    applySurface();

    let fontStack = themeFontStack(folium, ctx);
    let coverUrl = read(() => ctx.getCoverUrl(), null);
    let cover = null;
    let coverRequested = false;
    let coverSeenUrl = null;
    let coverToken = 0;
    let disposed = false;
    let failed = false;
    let errorBox = null;
    let engine = null;

    let errorBoxLocale = '';
    const fail = (error) => {
        if (failed || disposed) return;
        failed = true;
        try {
            folium.log.error('[moonfall] 渲染失败', error);
        } catch {
            /* logging must never mask the original failure */
        }
        errorBoxLocale = currentLocale();
        if (!errorBox) {
            errorBox = document.createElement('div');
            errorBox.setAttribute('role', 'alert');
            errorBox.style.cssText = 'position:absolute;inset:0;z-index:2;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;color:#f8fafc;background:rgba(4,8,24,.8);text-shadow:0 1px 6px rgba(0,0,0,.85);font:500 14px/1.6 system-ui,sans-serif;';
            host.appendChild(errorBox);
        }
        errorBox.textContent = translate('月落星阶渲染失败，暂时无法显示。', errorBoxLocale);
        errorBox.style.display = 'flex';
    };

    try {
        engine = createMoonfallEngine(host, { draft: options, fontStack });
    } catch (error) {
        fail(error);
    }

    /** 只在「跟随封面」时取色；固定配色不请求封面。结果过期/已卸载时丢弃。 */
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
        // 新封面取色完成前保留上一张色板，避免换歌时闪回固定配色。
        void coverColorsOfUrl(coverUrl).then((colors) => {
            if (disposed || token !== coverToken || !options.followCover) return;
            cover = colors;
            paint();
        }).catch(() => {});
    };

    const currentPulse = () => {
        const value = read(() => {
            const bands = ctx.audio?.getBands?.();
            if (bands) {
                const bass = Number(bands.bass);
                if (Number.isFinite(bass)) return Math.max(0, Math.min(1, bass));
            }
            return Math.max(0, Math.min(1, Number(ctx.audio?.getPower?.() ?? 0)));
        }, 0);
        return value;
    };

    const paint = () => {
        if (disposed || failed || !engine || !visible) return;
        let positionMs;
        if (fixed) {
            positionMs = staticIndex >= 0 ? staticMs : 0;
        } else {
            const seconds = Number(read(() => ctx.lyricTime.get(), 0));
            positionMs = Number.isFinite(seconds) ? seconds * 1000 : 0;
        }
        const paused = read(() => Boolean(ctx.isPaused()), false);
        const playing = !fixed && !paused;
        try {
            engine.update(
                positionMs,
                playing,
                song.lines,
                0,
                ctx.staticMode ? '' : title,
                options.followCover ? cover : null,
                playing ? currentPulse() : undefined,
                false,
            );
        } catch (error) {
            fail(error);
        }
    };

    ensureCover();
    paint();

    if (!failed) {
        // 每帧都按宿主时钟更新；stage 自己负责暂停/静态/无变化的早退与相机拖拽重绘。
        const offFrame = ctx.onFrame(() => {
            paint();
        });

        const offResize = ctx.onResize(() => {
            if (disposed) return;
            // 上游 stage 在下一次 update 读到 root.clientWidth/Height 变化后重排并重建天空；
            // 这里立即画一帧，保证暂停/静态预览时尺寸变化也马上生效。
            paint();
        });

        const onFonts = () => {
            if (disposed || failed || !engine) return;
            engine.invalidateFonts();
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
            }
            title = String(ctx.song?.title ?? '');

            const nextValues = settingsOf(ctx);
            const nextOptions = optionsOf(nextValues);
            const nextKey = JSON.stringify(nextOptions);
            if (nextKey !== optionsKey) {
                values = nextValues;
                options = nextOptions;
                optionsKey = nextKey;
                engine?.setSettings(nextOptions);
                applySurface();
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
                engine?.setFont(fontStack);
            }

            const nextWordColors = wordColorsOf(read(() => ctx.getTheme(), null));
            const nextWordKey = wordColorsKeyOf(nextWordColors);
            if (nextWordKey !== wordColorsKey) {
                wordColorsKey = nextWordKey;
                wordColors = nextWordColors;
                song = toZiluxSong(ctx, staticIndex, wordColors);
                staticMs = staticInfoOf(ctx, song, staticIndex);
            }
            paint();
        });

        return () => {
            if (disposed) return;
            disposed = true;
            offFrame();
            offResize();
            offChange();
            if (document.fonts?.removeEventListener) document.fonts.removeEventListener('loadingdone', onFonts);
            try {
                engine?.dispose();
            } catch {
                /* the host is tearing the mount down; never throw from a disposer */
            }
            engine = null;
            host.remove();
        };
    }

    return () => {
        if (disposed) return;
        disposed = true;
        try {
            engine?.dispose();
        } catch {
            /* best-effort teardown after an init failure */
        }
        engine = null;
        host.remove();
    };
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'moonfall',
        label: labelOf('月落星阶'),
        order: 490,
        // Moonfall 只画正文与装饰，不画译文/罗马音；交给 Folia 共享副字幕层，背景层也由宿主提供。
        hostLayers: { background: true, subtitles: true },
        settings: SETTINGS,
        settingsPanel: mountSettingsPanel,
        mount: (container, ctx) => mountMoonfall(folium, container, ctx),
    });
}
