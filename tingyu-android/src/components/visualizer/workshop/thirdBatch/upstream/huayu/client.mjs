/**
 * 话语 Huayu：Zilux2 v1.3.18 的「话语」聊天记录歌词效果（KaFuuChino2006/Zilux2，AGPL-3.0）的 Folium 移植。
 *
 * 画面全部由 vendor/huayu-engine.mjs 里的真实 createHuayuStage 绘制——它是上游 huayu.ts 的构建副本：
 * 气泡（30 种形状 × 4 种质感）、逐字跟唱、头像、引用、撤回、拆句、左右分侧、会话栏、输入条、
 * 镜头跟随/推近与全部入场/出场动效都沿用上游代码，没有另写一套。
 * 这里只做 Folium 接入：
 *   - 把 Folia 的歌词、译文、封面、主题色与字体栈翻成上游输入；
 *   - 手动驱动舞台（manual:true + ctx.onFrame），静态预览强制定格、暂停时先收敛再冻结；
 *   - 注入 Folia 播放队列（待播列表）与点播，维护透明背景与显示开关；
 *   - 透传当前语言给舞台里的文案（待播 / 播放中 / 发消息 / 撤回提示等）。
 *
 * Folia 专用「透明背景」：settings.optionsOf 在打开时把 bgMode 强制为 'off'，舞台只切掉封面底、
 * 不铺任何底色；host 本身始终透明，因此 Folia 自己的背景（渐变、壁纸、条纹……）会从气泡间透出来。
 */
import {
    createHuayuStage,
    notifyHuayuFoliaPlayer,
    setHuayuFoliaPlayAt,
    setHuayuFoliaPlayerSource,
} from './vendor/huayu-engine.mjs';
import { DEFAULTS, SETTINGS, optionsOf, settingsKeyOf } from './settings.mjs';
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

const EMPTY_PLAYER = Object.freeze({ positionMs: 0, playing: false, index: 0, queue: [], track: null });

/** 最近一次挂载的 stage 拥有全局适配层的注入（一般同一时间只有一个）。 */
let activeOwner = null;
let activePlayOwner = null;

/* ── 歌词输入转换（与 candy-flight 的 toZiluxSong 同构，另保留 Folia 的译文模式） ── */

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
        const startRaw = Number(word.startTime) * 1000;
        const endRaw = Number(word.endTime) * 1000;
        const startMs = Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0;
        const endMs = Number.isFinite(endRaw) ? Math.max(startMs + 1, endRaw) : startMs + 1;
        result.push({ text: trimmed, startMs, endMs, spaceBefore: pendingSpace || /^\s/.test(raw) });
        pendingSpace = /\s+$/u.test(raw);
    }
    return result;
};

/** 跟 Folia 的副字幕设置走：译文 / 罗马音 / 不显示。 */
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
    const direct = String((role === 'romanization' ? line.romanization : line.translation) ?? '').trim();
    if (direct) return direct;
    const alternate = Array.isArray(line.alternateTexts)
        ? line.alternateTexts.find((entry) => entry?.role === role && String(entry.text ?? '').trim())
        : null;
    return alternate ? String(alternate.text) : '';
};

/** 静态预览只送选中的一行；正常播放送整首。译文文本照副字幕模式传入，显不显示由 huayu 的 showTranslation 决定。 */
const toZiluxSong = (ctx, staticIndex = -1, captionMode = 'translation', wordColors = []) => {
    const song = ctx.song || {};
    const all = Array.isArray(ctx.lines) ? ctx.lines : [];
    const lines = staticIndex >= 0 && all[staticIndex] ? [all[staticIndex]] : all;
    return {
        trackKey: String(song.id ?? song.trackKey ?? song.title ?? ctx.seed ?? 'huayu'),
        title: String(song.title ?? ''),
        artist: String(song.artist ?? ''),
        album: String(song.album ?? ''),
        coverUrl: read(() => ctx.getCoverUrl(), null) || undefined,
        durationMs: Math.max(0, Math.round(read(() => ctx.getDuration(), 0) * 1000)),
        // Folia 的歌词时钟已经算过用户的歌词偏移，这里不再二次偏移。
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
                translation: captionOf(line || {}, captionMode),
                words: toZiluxWords(line?.words),
                // Folia 主题 wordColors → 该行（相对 line.fullText 的 UTF-16 偏移）的非重叠关键词区间。
                // 引擎按这些区间把字形精确切开着色；实际用哪种颜色只看主题，不再改任何 Layout/动效参数。
                keywordRanges: keywordColorRanges(text, wordColors),
            };
        }),
    };
};

const settingsOf = (ctx) => {
    const value = read(() => ctx.getSettings(), null);
    return value && typeof value === 'object' ? value : {};
};

const currentLocale = () => normalizeLocale(
    read(() => document.documentElement.lang, '') || read(() => navigator.language, 'en') || 'en',
);

const FALLBACK_THEME = Object.freeze({
    name: 'Folia',
    backgroundColor: '#f7f5f2',
    primaryColor: '#2b2530',
    accentColor: '#b08a4a',
    secondaryColor: '#6b7280',
    fontFamily: undefined,
    fontFamilyStack: [],
    fontWeight: undefined,
    fontStyle: 'sans',
    animationIntensity: 'normal',
});

/** 把 Folia 主题翻成上游 StageTheme：四项主色 + 解析后的完整字体栈（huayu 的 setTheme 接 fontFamilyStack）。 */
const stageThemeOf = (folium, ctx) => {
    const theme = read(() => ctx.getTheme(), null);
    if (!theme || typeof theme !== 'object') return { ...FALLBACK_THEME };
    let fontStack = '';
    try {
        fontStack = String(folium.theme?.resolveFontStack?.(theme) ?? '');
    } catch {
        fontStack = '';
    }
    if (!fontStack) {
        const names = Array.isArray(theme.fontFamilyStack) ? theme.fontFamilyStack.filter(Boolean) : [];
        if (names.length > 0) fontStack = names.map((name) => (/[",]/.test(name) ? name : `"${name}"`)).join(', ');
        else if (theme.fontFamily) fontStack = `"${String(theme.fontFamily).replace(/["\\]/g, '\\$&')}"`;
    }
    return {
        name: String(theme.name ?? FALLBACK_THEME.name),
        backgroundColor: String(theme.backgroundColor ?? FALLBACK_THEME.backgroundColor),
        primaryColor: String(theme.primaryColor ?? FALLBACK_THEME.primaryColor),
        accentColor: String(theme.accentColor ?? FALLBACK_THEME.accentColor),
        secondaryColor: String(theme.secondaryColor ?? FALLBACK_THEME.secondaryColor),
        fontFamily: typeof theme.fontFamily === 'string' ? theme.fontFamily : undefined,
        fontFamilyStack: fontStack ? [fontStack] : [],
        fontWeight: typeof theme.fontWeight === 'number' ? theme.fontWeight : undefined,
        fontStyle: theme.fontStyle === 'serif' || theme.fontStyle === 'mono' ? theme.fontStyle : 'sans',
        animationIntensity: theme.animationIntensity === 'calm' || theme.animationIntensity === 'chaotic' ? theme.animationIntensity : 'normal',
    };
};

const themeKeyOf = (theme) => JSON.stringify([
    theme.backgroundColor, theme.primaryColor, theme.accentColor, theme.secondaryColor,
    theme.fontFamily, theme.fontFamilyStack, theme.fontWeight, theme.fontStyle, theme.animationIntensity,
]);

/** FoliaSong / 队列条目 → 上游待播栏用的 track（id / title / artist / album / cover / durationMs）。 */
const trackOf = (song, coverUrl) => ({
    source: String(song?.source ?? 'folia'),
    id: String(song?.id ?? song?.ref ?? song?.title ?? 'huayu'),
    title: String(song?.title ?? ''),
    artist: String(song?.artist ?? ''),
    album: String(song?.album ?? ''),
    cover: String(coverUrl ?? song?.coverUrl ?? ''),
    durationMs: 0,
    playable: true,
});

/* ── 上游 .lyrics-stage.is-huayu 样式（从 Zilux2 app.css 移植到独立的 .huayu-host 作用域） ── */
const STAGE_CSS = `
.huayu-host{position:absolute;inset:0;overflow:hidden;background:transparent}
.huayu-host .lyrics-stage{position:absolute;inset:0;z-index:1;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .7s ease}
.huayu-host .lyrics-stage.is-on.is-ready{opacity:1}
.huayu-host .lyrics-stage.is-failed{opacity:0!important}
.huayu-host .lyrics-stage.is-huayu{background:radial-gradient(124% 88% at 50% 40%,#ffffff,#f6f3ef 62%,#ebe7e1 100%),#f7f5f2}
.huayu-host .lyrics-stage.is-huayu.is-bg-off{background:transparent}
.huayu-host .lyrics-stage.is-huayu .huayu-canvas{position:absolute;inset:0;display:block;pointer-events:auto;touch-action:none}
.huayu-host .lyrics-stage.is-huayu .huayu-rail-hit{position:absolute;left:0;top:0;display:none;pointer-events:none}
.huayu-host .lyrics-stage.is-huayu .huayu-input{position:absolute;z-index:3;margin:0;padding:0;border:0;outline:0;resize:none;overflow:hidden;background:transparent;color:transparent;-webkit-text-fill-color:transparent;caret-color:transparent;font:inherit;line-height:1;white-space:pre;pointer-events:auto}
.huayu-host .lyrics-stage.is-huayu .huayu-input::selection{background:transparent;color:transparent;-webkit-text-fill-color:transparent}
.huayu-host .lyrics-stage.is-huayu .huayu-input::-moz-selection{background:transparent;color:transparent}
`;

/**
 * 挂载一个话语舞台。透明背景由 optionsOf 强制 bgMode='off' 实现：舞台画布 clearRect 后不铺封面底，
 * `.is-bg-off` 把根节点的浅色底也去掉；host 从不设不透明底色，Folia 自己的背景因此贯穿整屏。
 */
const mountHuayu = (folium, container, ctx) => {
    const owner = { token: Symbol('huayu-stage') };
    const host = document.createElement('div');
    host.className = 'huayu-host';
    host.style.background = 'transparent';
    host.style.visibility = 'visible';
    container.appendChild(host);
    const style = document.createElement('style');
    style.textContent = STAGE_CSS;
    host.appendChild(style);

    const errorBox = document.createElement('div');
    errorBox.style.cssText = 'position:absolute;inset:0;z-index:4;display:none;align-items:center;justify-content:center;padding:24px;text-align:center;color:#f8fafc;background:rgba(12,14,20,.72);text-shadow:0 1px 6px rgba(0,0,0,.85);font:500 14px/1.6 system-ui,sans-serif;pointer-events:none;';
    host.appendChild(errorBox);

    let disposed = false;
    let failed = false;
    let stage = null;
    let visible = read(() => ctx.getDisplay()?.showText, true) !== false;
    host.style.visibility = 'visible';

    const fail = (error) => {
        if (failed || disposed) return;
        failed = true;
        read(() => folium.log.error('[huayu] 渲染失败', error));
        errorBox.textContent = translate('话语渲染失败；请检查浏览器是否支持 Canvas 2D。', currentLocale());
        errorBox.style.display = 'flex';
    };

    /* ── 静态预览 / 歌词时钟 ─────────────────────────────────── */
    const allLines = Array.isArray(ctx.lines) ? ctx.lines : [];
    let staticIndex = -1;
    if (ctx.staticMode) {
        const raw = Number.isInteger(ctx.staticLineIndex) ? Number(ctx.staticLineIndex) : 0;
        staticIndex = raw >= 0 && raw < allLines.length ? raw : (allLines.length > 0 ? 0 : -1);
    }
    let captionMode = captionModeOf(read(() => ctx.getDisplay(), null));
    let wordColors = wordColorsOf(read(() => ctx.getTheme(), null));
    let wordColorsKey = wordColorsKeyOf(wordColors);
    let song = toZiluxSong(ctx, staticIndex, captionMode, wordColors);
    let durationMs = Math.max(0, Math.round(Number(read(() => ctx.getDuration(), 0)) * 1000));
    const selectedLine = staticIndex >= 0 ? song.lines[0] : null;
    // 静态预览：只画选中的这一行，并固定在该行结束前 50ms。
    const staticMs = selectedLine ? Math.max(0, selectedLine.timeMs + selectedLine.durationMs - 50) : 0;
    const clockMs = () => (ctx.staticMode ? staticMs : Math.max(0, Number(read(() => ctx.lyricTime.get(), 0)) * 1000));

    /* ── 设置（活的 HuayuSettings 对象，舞台每帧直接读） ─────── */
    const hostSettingsKey = (values) => settingsKeyOf(values)+'|'+(ctx.getDisplay()?.lyricsFontScale || 1);
    const hostOptions = (values) => {
        const result=optionsOf(values);
        result.fontScale*=Math.max(.5,Math.min(3,Number(ctx.getDisplay()?.lyricsFontScale)||1));
        return result;
    };
    let values = settingsOf(ctx);
    let settingsKey = hostSettingsKey(values);
    let live = hostOptions(values);

    /* ── 主题、封面、播放队列 ─────────────────────────────────── */
    let theme = stageThemeOf(folium, ctx);
    let themeKey = themeKeyOf(theme);
    let coverUrl = read(() => ctx.getCoverUrl(), null);
    let playerSnapshot = EMPTY_PLAYER;

    const syncPlayerSource = () => {
        const queue = [];
        let index = 0;
        let got = false;
        try {
            const playback = folium.playback;
            if (playback && typeof playback.getQueue === 'function') {
                let page = playback.getQueue({ limit: 200 });
                // getQueue 是分页的：当前曲目在 200 首之外时按 currentIndex 重新取一页，避免稀疏队列与空窗。
                // Folium 1.7 的正式字段是 currentIndex；部分 Lite 宿主/测试替身还用旧的 index，兼容两者。
                const hostCurrent = Number.isFinite(Number(page?.currentIndex))
                    ? Number(page.currentIndex)
                    : Number.isFinite(Number(page?.index)) ? Number(page.index) : -1;
                if (page && page.kind !== 'stage' && Array.isArray(page.items) && hostCurrent >= 0
                    && !page.items.some((item) => Number(item?.index) === hostCurrent)) {
                    const refetch = playback.getQueue({ offset: Math.max(0, hostCurrent - 100), limit: 200 });
                    if (refetch && Array.isArray(refetch.items)) page = refetch;
                }
                if (page && page.kind !== 'stage' && Array.isArray(page.items)) {
                    for (const item of page.items) {
                        if (!item || !item.song) continue;
                        const at = Number(item.index);
                        if (!Number.isInteger(at) || at < 0) continue;
                        queue[at] = trackOf(item.song, item.song.coverUrl);
                        got = true;
                    }
                    // currentIndex 为 -1 表示当前歌不在队列里：把 ctx.song 作为末尾的临时当前项，
                    // 不能落到 0 把队列第一首误高亮成「播放中」。下方的 current fallback 会补进这一项。
                    if (got) index = hostCurrent >= 0 ? hostCurrent : queue.length;
                }
            }
        } catch (error) {
            read(() => folium.log.warn('[huayu] 读取播放队列失败', error));
        }
        if (!got) {
            queue.length = 0;
            index = 0;
            queue[0] = trackOf(ctx.song || {}, coverUrl);
        }
        let current = queue[index];
        if (!current) {
            // Folia 的队列页只覆盖当前曲目 ±100 首；当前曲目不在页里就临时补一条，待播栏仍以它为准。
            current = trackOf(ctx.song || {}, coverUrl);
            queue[index] = current;
        }
        // 正在显示的歌以宿主的 getCoverUrl() 为准（队列页里的封面可能是旧地址或缺省）。
        if (coverUrl) current.cover = coverUrl;
        playerSnapshot = { positionMs: 0, playing: false, index, queue, track: current || null };
        activeOwner = owner.token;
        setHuayuFoliaPlayerSource(() => (activeOwner === owner.token ? playerSnapshot : EMPTY_PLAYER));
        notifyHuayuFoliaPlayer();
    };
    syncPlayerSource();

    activePlayOwner = owner.token;
    setHuayuFoliaPlayAt((index) => {
        if (disposed || activePlayOwner !== owner.token) return;
        try {
            if (folium.playback && typeof folium.playback.playQueueItem === 'function') {
                const result = folium.playback.playQueueItem(Number(index));
                if (result && typeof result.catch === 'function') {
                    result.catch((error) => read(() => folium.log.warn('[huayu] 待播栏切歌失败', error)));
                }
            }
        } catch (error) {
            read(() => folium.log.warn('[huayu] 待播栏切歌失败', error));
        }
    });

    /* ── 创建舞台 ─────────────────────────────────────────────── */
    try {
        stage = createHuayuStage({
            clock: clockMs,
            settings: () => live,
            manual: true,
            readingBounds: () => ctx.getSurface().safeArea,
            showText: () => ctx.getDisplay()?.showText !== false,
            text: (text) => translate(text, currentLocale()),
            // 点「待播」标题：只收起本舞台的会话栏（Folia 的舞台上下文没有写设置的接口，面板里的「待播列表」仍可重新打开）。
            onHideContacts: () => {
                live = { ...live, showContacts: false };
                force = true;
                lastTs = 0;
            },
        });
        host.appendChild(stage.root);
        stage.setMode('huayu');
        stage.setTheme(theme);
        stage.setSong(song);
        stage.activate();
    } catch (error) {
        fail(error);
    }

    /* ── 帧驱动：舞台不自己起 rAF；静态 / 暂停时先收敛再冻结 ── */
    // 内部渲染时钟从正值起步：引擎在 lastFrameAt 为 0 时会把首帧的 dt 当成 1/60，
    // 静态预览把时钟归零后若 lastFrameAt=0，每帧都会误推进动画而无法真正定格。
    let frameNow = 1000;
    let lastTs = 0;
    let force = true;
    let settled = false;
    let inputSeen = '';
    let lineSeen = Number(read(() => ctx.getLineIndex(), -1));

    /** 暂停时舞台不推进时间，但输入框、焦点、发送仍要立刻有反馈：读到变化就收敛重绘一次。 */
    const inputStateOf = () => {
        try {
            const input = stage?.root?.querySelector?.('.huayu-input');
            if (!input) return '';
            // Folia 把舞台放在 ShadowRoot 里，document.activeElement 只会指向宿主；用 :focus 才看得到输入框焦点。
            const focused = typeof input.matches === 'function' ? input.matches(':focus') : document.activeElement === input;
            return `${input.value}\u0000${focused ? '1' : '0'}`;
        } catch {
            return '';
        }
    };

    /** 在固定歌词时间上把入场/镜头推进若干帧；只推进临时时钟，不把共享 frameNow 永久拉走。 */
    const warmUp = (steps = 96) => {
        if (!stage || disposed || failed) return;
        const start = frameNow;
        for (let i = 1; i <= steps; i += 1) stage.render(start + (i * 1000) / 60);
        frameNow = start;
    };

    const offFrame = ctx.onFrame((timestamp) => {
        if (disposed || failed || !stage) {
            lastTs = 0;
            return;
        }
        const paused = Boolean(ctx.staticMode) || Boolean(read(() => ctx.isPaused(), false));
        if (paused) {
            // 暂停：先把当前画面收敛到稳态，之后不再推进，背景 / 设置变更仍可经 force 重绘。
            lastTs = 0;
            const nextInput = inputStateOf();
            if (nextInput !== inputSeen) {
                inputSeen = nextInput;
                force = true;
            }
            const nextLine = Number(read(() => ctx.getLineIndex(), -1));
            if (nextLine !== lineSeen) {
                lineSeen = nextLine;
                settled = false;
            }
            // 首次进入暂停/静态、换歌换句或重置消息流时做完整收敛；其余输入/滑杆/主题/尺寸更新只需较短收敛，
            // 避免以前每次 input 事件都跑 96 次整舞台渲染和把动画时钟永久推进 1.6 秒。
            if (!settled) {
                try {
                    warmUp(96);
                    settled = true;
                } catch (error) {
                    fail(error);
                }
            } else if (force) {
                try {
                    warmUp(64);
                } catch (error) {
                    fail(error);
                }
            }
            force = false;
            // 时钟不动，但按同一时刻重绘：封面 / 取色等异步资源到货、输入与队列变化都能立刻看到。
            if (stage && !failed) {
                try {
                    stage.render(frameNow);
                } catch (error) {
                    fail(error);
                }
            }
            return;
        }
        settled = false;
        const dt = lastTs ? Math.min(120, Math.max(0, timestamp - lastTs)) : 1000 / 60;
        lastTs = timestamp;
        frameNow += dt;
        force = false;
        try {
            stage.render(frameNow);
        } catch (error) {
            fail(error);
        }
    });

    /* ── 变更同步（设置 / 主题 / 封面 / 显示 / 译文模式） ─────── */
    const offChange = ctx.onChange(() => {
        if (disposed) return;

        const nextVisible = read(() => ctx.getDisplay()?.showText, true) !== false;
        if (nextVisible !== visible) {
            visible = nextVisible;
            force = true;
            if (visible) {
                force = true;
                settled = false;
                lastTs = 0;
            }
        }

        const nextCaption = captionModeOf(read(() => ctx.getDisplay(), null));
        const nextDuration = Math.max(0, Math.round(Number(read(() => ctx.getDuration(), 0)) * 1000));
        if (nextCaption !== captionMode || nextDuration !== durationMs) {
            captionMode = nextCaption;
            durationMs = nextDuration;
            song = toZiluxSong(ctx, staticIndex, captionMode, wordColors);
            try {
                stage?.setSong(song);
            } catch (error) {
                fail(error);
            }
            settled = false;
            force = true;
            lastTs = 0;
        }

        const nextValues = settingsOf(ctx);
        const nextSettingsKey = hostSettingsKey(nextValues);
        if (nextSettingsKey !== settingsKey) {
            const resettle = ['splitWords', 'splitChars', 'splitChance'].some((key) =>
                String(values?.[key] ?? DEFAULTS[key]) !== String(nextValues?.[key] ?? DEFAULTS[key]));
            settingsKey = nextSettingsKey;
            values = nextValues;
            live = hostOptions(values);
            if (resettle) settled = false;
            force = true;
            lastTs = 0;
        }

        const nextCover = read(() => ctx.getCoverUrl(), null);
        if (nextCover !== coverUrl) {
            coverUrl = nextCover;
            song = toZiluxSong(ctx, staticIndex, captionMode, wordColors);
            try {
                stage?.setSong(song);
            } catch (error) {
                fail(error);
            }
            syncPlayerSource();
            settled = false;
            force = true;
            lastTs = 0;
        }

        const nextTheme = stageThemeOf(folium, ctx);
        const nextThemeKey = themeKeyOf(nextTheme);
        if (nextThemeKey !== themeKey) {
            themeKey = nextThemeKey;
            theme = nextTheme;
            try {
                stage?.setTheme(theme);
            } catch (error) {
                fail(error);
            }
            force = true;
            lastTs = 0;
        }

        // 主题的 wordColors 变化（换主题 / 改关键词颜色 / 删除关键词）：只重建 song 并 setSong，
        // 保留当前消息流位置；layoutCache 与 span 缓存由 setSong 清掉，下一帧按新颜色重排重绘。
        const nextWordColors = wordColorsOf(read(() => ctx.getTheme(), null));
        const nextWordColorsKey = wordColorsKeyOf(nextWordColors);
        if (nextWordColorsKey !== wordColorsKey) {
            wordColorsKey = nextWordColorsKey;
            wordColors = nextWordColors;
            song = toZiluxSong(ctx, staticIndex, captionMode, wordColors);
            try {
                stage?.setSong(song);
            } catch (error) {
                fail(error);
            }
            settled = false;
            force = true;
            lastTs = 0;
        }
    });

    const offResize = ctx.onResize((size) => {
        if (disposed || !stage) return;
        stage.resize();
        force = true;
        lastTs = 0;
        void size;
    });

    /* ── 字体加载完成：按新字形重排（字宽 / 换行会变） ─────────── */
    const onFonts = () => {
        if (disposed || !stage || failed) return;
        try {
            theme = stageThemeOf(folium, ctx);
            themeKey = themeKeyOf(theme);
            stage.setTheme(theme);
            force = true;
            lastTs = 0;
        } catch (error) {
            fail(error);
        }
    };
    if (document.fonts?.addEventListener) document.fonts.addEventListener('loadingdone', onFonts);
    if (document.fonts?.ready) {
        void document.fonts.ready.then(() => {
            if (!disposed && !failed) onFonts();
        }).catch(() => {});
    }

    /* ── 舞台自己的 ResizeObserver 负责 resize()；这里通知下一帧按新尺寸重排并重绘 ── */
    let sizeObserver = null;
    if (typeof ResizeObserver === 'function') {
        sizeObserver = new ResizeObserver(() => {
            if (disposed || !stage || failed) return;
            force = true;
            lastTs = 0;
        });
        sizeObserver.observe(host);
    }

    /* ── 播放队列变化（待播栏） ───────────────────────────────── */
    const eventDisposers = [];
    const onQueueChanged = () => {
        if (disposed || !stage) return;
        syncPlayerSource();
        force = true;
        lastTs = 0;
    };
    try {
        if (folium.events && typeof folium.events.on === 'function') {
            eventDisposers.push(folium.events.on('playback.queueChanged', onQueueChanged));
            eventDisposers.push(folium.events.on('playback.songChanged', onQueueChanged));
        }
    } catch {
        /* 没有事件服务（预览 / 导出）时待播栏退化为只列当前曲目 */
    }

    return () => {
        disposed = true;
        offFrame();
        offResize();
        offChange();
        for (const dispose of eventDisposers) {
            try {
                dispose();
            } catch {
                /* 宿主已经卸载时忽略 */
            }
        }
        if (sizeObserver) {
            sizeObserver.disconnect();
            sizeObserver = null;
        }
        if (document.fonts?.removeEventListener) document.fonts.removeEventListener('loadingdone', onFonts);
        if (activePlayOwner === owner.token) {
            activePlayOwner = null;
            setHuayuFoliaPlayAt(null);
        }
        if (activeOwner === owner.token) {
            activeOwner = null;
            setHuayuFoliaPlayerSource(() => EMPTY_PLAYER);
        }
        try {
            stage?.deactivate();
            stage?.dispose();
        } catch {
            /* 清理阶段不抛出 */
        }
        stage = null;
        host.remove();
    };
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'huayu',
        label: labelOf('话语'),
        order: 492,
        // 背景层交给宿主：透明模式要露出 Folia 自己的背景；普通模式里舞台按「背景」画封面底。
        // 译文由 huayu 自己画在气泡内（受它自己的「显示译文」开关控制），所以关闭宿主字幕层。
        hostLayers: { background: true, subtitles: false },
        settings: SETTINGS,
        settingsPanel: mountSettingsPanel,
        mount: (container, ctx) => mountHuayu(folium, container, ctx),
    });
}

/** 供 Node 行为测试核对的常量：schema 默认值与面板覆盖的键。 */
export const HUAYU_DEFAULTS = DEFAULTS;
