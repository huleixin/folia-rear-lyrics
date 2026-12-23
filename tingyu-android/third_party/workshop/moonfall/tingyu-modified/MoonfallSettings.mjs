/*! Moonfall / 月落星阶 © 2026 KaFuuChino2006 (Zilux2), Folium adapter furry-maimai-fork; TingYu host adaptation 2026-12-22. SPDX-License-Identifier: AGPL-3.0-only. Corresponding source and notices supplied with distribution. */
/**
 * 月落星阶的全部 Folium 设置（对齐 Zilux2 v1.4.0 的 moonfallSettings.ts，并增加 transparentBackground）。
 *
 * Folia 的 select 只能保存字符串，所以 21 个数值枚举在宿主里存成索引字符串（'0'…）；
 * UPSTREAM_DEFAULTS 保留与上游 defaults 完全一致的数值，optionsOf() 会把两种写法都规范回数值。
 * 本模组不读写 Zilux2 的浏览器存储。
 */
import { labelOf, translate } from './MoonfallI18n.mjs';

/** 上游 palettes：月金 / 冰蓝 / 蔷薇 / 翡翠（gold, pale, sky, nebula）。 */
export const PALETTES = [
    { id: 0, name: '月金', gold: '255,211,108', pale: '255,243,190', sky: '#01041b', nebula: '24,61,150' },
    { id: 1, name: '冰蓝', gold: '115,211,255', pale: '228,250,255', sky: '#020e1b', nebula: '4,92,124' },
    { id: 2, name: '蔷薇', gold: '255,151,177', pale: '255,231,209', sky: '#16081c', nebula: '98,37,112' },
    { id: 3, name: '翡翠', gold: '89,228,192', pale: '230,255,201', sky: '#011514', nebula: '9,95,87' },
];

/**
 * 上游 sliders：[名称文案键, 默认, 最小, 最大, 步进, 显示单位]。
 * 顺序与 moonfallSettings.ts 完全一致。
 */
export const SLIDERS = {
    descent: { zh: '移动速度', value: 60, min: 0, max: 140, step: 5, unit: '%' },
    roll: { zh: '镜头旋转', value: 0, min: -8, max: 8, step: 0.5, unit: '°/秒' },
    zoom: { zh: '镜头远近', value: 100, min: 72, max: 140, step: 2, unit: '%' },
    tilt: { zh: '俯视偏角', value: 0, min: -14, max: 14, step: 1, unit: '°' },
    eccentricity: { zh: '绕轴半径', value: 0, min: 0, max: 100, step: 5, unit: '%' },
    sweep: { zh: '绕轴速度', value: 45, min: 0, max: 150, step: 5, unit: '%' },
    sway: { zh: '左右摇摆', value: 0, min: 0, max: 100, step: 5, unit: '%' },
    bank: { zh: '侧倾起伏', value: 0, min: 0, max: 100, step: 5, unit: '%' },
    breath: { zh: '推拉幅度', value: 0, min: 0, max: 100, step: 5, unit: '%' },
    spin: { zh: '阶梯旋转', value: 4, min: -10, max: 10, step: 0.5, unit: '°/秒' },
    rise: { zh: '阶梯起伏', value: 65, min: 0, max: 100, step: 5, unit: '%' },
    width: { zh: '阶梯宽度', value: 100, min: 65, max: 140, step: 5, unit: '%' },
    speed: { zh: '波浪速度', value: 100, min: 0, max: 200, step: 5, unit: '%' },
    strength: { zh: '波峰亮度', value: 95, min: 0, max: 160, step: 5, unit: '%' },
    breadth: { zh: '光带宽度', value: 95, min: 25, max: 180, step: 5, unit: '%' },
    spacing: { zh: '波峰间距', value: 105, min: 55, max: 180, step: 5, unit: '%' },
    base: { zh: '阶梯底光', value: 52, min: 10, max: 100, step: 2, unit: '%' },
    line: { zh: '金线粗细', value: 90, min: 40, max: 160, step: 5, unit: '%' },
    threads: { zh: '交织光丝', value: 70, min: 0, max: 130, step: 5, unit: '%' },
    runners: { zh: '沿线流光', value: 75, min: 0, max: 100, step: 5, unit: '%' },
    runnerSpeed: { zh: '流光速度', value: 85, min: 0, max: 180, step: 5, unit: '%' },
    fontSize: { zh: '歌词大小', value: 100, min: 65, max: 135, step: 5, unit: '%' },
    letterGap: { zh: '字距', value: 100, min: 0, max: 200, step: 5, unit: '%' },
    inset: { zh: '距内沿', value: 100, min: 30, max: 170, step: 5, unit: '%' },
    arc: { zh: '弧线跨度', value: 100, min: 65, max: 125, step: 5, unit: '%' },
    highlight: { zh: '唱词辉光', value: 80, min: 0, max: 150, step: 5, unit: '%' },
    contrast: { zh: '文字衬光', value: 90, min: 0, max: 100, step: 5, unit: '%' },
    slide: { zh: '沿环滑行幅度', value: 100, min: 0, max: 150, step: 5, unit: '%' },
    entrance: { zh: '滑入时间', value: 780, min: 100, max: 1500, step: 20, unit: ' ms' },
    exit: { zh: '滑出时间', value: 840, min: 100, max: 1500, step: 20, unit: ' ms' },
    moonSize: { zh: '主月亮大小', value: 75, min: 35, max: 150, step: 5, unit: '%' },
    orbitRadius: { zh: '公转半径', value: 100, min: 0, max: 140, step: 5, unit: '%' },
    moonPhase: { zh: '初始月相', value: 125, min: 0, max: 360, step: 5, unit: '°' },
    lunarSpeed: { zh: '月相变化速度', value: 80, min: 0, max: 200, step: 5, unit: '%' },
    moonOrbit: { zh: '月亮公转速度', value: 45, min: 0, max: 170, step: 5, unit: '%' },
    moonHalo: { zh: '月晕亮度', value: 75, min: 0, max: 150, step: 5, unit: '%' },
    smallSize: { zh: '小月相大小', value: 100, min: 45, max: 160, step: 5, unit: '%' },
    smallSpeed: { zh: '小月相变化速度', value: 90, min: 0, max: 180, step: 5, unit: '%' },
    stars: { zh: '星空密度', value: 75, min: 0, max: 100, step: 5, unit: '%' },
    dust: { zh: '星尘密度', value: 55, min: 0, max: 100, step: 5, unit: '%' },
    bloom: { zh: '整体辉光', value: 80, min: 0, max: 150, step: 5, unit: '%' },
    sky: { zh: '背景亮度', value: 100, min: 10, max: 150, step: 5, unit: '%' },
    aurora: { zh: '极光帷幕', value: 65, min: 0, max: 150, step: 5, unit: '%' },
    astrolabe: { zh: '星盘亮度', value: 75, min: 0, max: 150, step: 5, unit: '%' },
    echo: { zh: '光环强度', value: 80, min: 0, max: 150, step: 5, unit: '%' },
    sparks: { zh: '逐字星火', value: 75, min: 0, max: 150, step: 5, unit: '%' },
    bass: { zh: '低频律动', value: 65, min: 0, max: 150, step: 5, unit: '%' },
};

/**
 * 上游 choices：[名称文案键, 默认索引, 选项名称文案键[]]。
 * 21 个数值枚举；Folia schema 里用 select 的字符串索引保存。
 */
export const CHOICES = {
    quality: { zh: '渲染质量', value: 1, options: ['省电', '均衡', '精细'] },
    camera: { zh: '镜头模式', value: 0, options: ['平稳移动', '固定镜头', '自由运镜'] },
    travelDirection: { zh: '移动方向', value: 0, options: ['向前推进', '向后拉远'] },
    intro: { zh: '开场穿入', value: 0, options: ['关闭', '开启'] },
    showLyrics: { zh: '显示歌词', value: 1, options: ['关闭', '开启'] },
    ocean: { zh: '星海光影', value: 1, options: ['关闭', '开启'] },
    showEcho: { zh: '换句光环', value: 1, options: ['关闭', '开启'] },
    showAstrolabe: { zh: '中心星盘', value: 1, options: ['关闭', '开启'] },
    waveDirection: { zh: '光浪方向', value: 0, options: ['向下', '向上'] },
    mainMoon: { zh: '主月亮', value: 1, options: ['关闭', '开启'] },
    satellites: { zh: '月亮星轨', value: 1, options: ['关闭', '开启'] },
    smallMoons: { zh: '外圈小月相', value: 1, options: ['关闭', '开启'] },
    followCover: { zh: '配色方式', value: 1, options: ['固定配色', '跟随封面'] },
    palette: { zh: '场景配色', value: 0, options: ['月金', '冰蓝', '蔷薇', '翡翠'] },
    arcSide: { zh: '歌词沿边位置', value: 0, options: ['自动选弧', '上弧', '下弧'] },
    font: { zh: '备用字体', value: 1, options: ['宋体', '黑体', '楷体'] },
    lyricColor: { zh: '歌词颜色', value: 0, options: ['月白', '雾紫', '珊瑚', '跟随场景'] },
    lyricWave: { zh: '唱词光浪', value: 1, options: ['关闭', '开启'] },
    rail: { zh: '双线扶手', value: 1, options: ['关闭', '开启'] },
    decor: { zh: '边角星盘', value: 1, options: ['关闭', '开启'] },
    constellation: { zh: '星座连线', value: 1, options: ['关闭', '开启'] },
};

/**
 * 自定义面板的 6 个页签及其分组（顺序、组名和显隐关系参考上游 moonfallSettingsPanel.ts）。
 * 每项是 key；组可见条件接收 optionsOf() 后的数值设置。
 */
export const TABS = [
    {
        id: 'camera',
        title: '镜头',
        groups: [
            { title: '渲染质量', items: ['quality'] },
            {
                title: '镜头模式',
                items: ['camera'],
                hint: (v) => [
                    '沿中轴匀速向前，关闭摇摆和侧倾。容易晕动时可选固定镜头。',
                    '镜头保持静止。要让阶梯也停止转动，请将阶梯旋转调到 0。',
                    '可独立调节绕轴、摇摆与推拉。将幅度调到 0 即可关闭对应动作。',
                ][v.camera] ?? '',
            },
            { title: '移动方向', items: ['travelDirection'], when: (v) => v.camera !== 1 },
            { title: '视角', items: ['zoom', 'tilt'] },
            { title: '沿轴移动', items: ['descent', 'roll'], when: (v) => v.camera !== 1 },
            { title: '开场穿入', items: ['intro'], when: (v) => v.camera !== 1 },
            {
                title: '自由运镜',
                items: ['eccentricity', 'sweep', 'sway', 'bank', 'breath'],
                when: (v) => v.camera === 2,
            },
        ],
    },
    {
        id: 'lyrics',
        title: '歌词',
        groups: [
            { title: '显示歌词', items: ['showLyrics'] },
            { title: '歌词沿边位置', items: ['arcSide'] },
            {
                title: '备用字体',
                items: ['font'],
                hint: '优先使用 Folia 当前主题的完整字体栈；仅当宿主字体栈为空时，才使用这里选择的备用字族。',
            },
            {
                title: '歌词颜色',
                items: ['lyricColor'],
                hint: '跟随封面且取到封面色时，歌词色从封面取色；固定配色或无可用封面时按这里选择的颜色。',
            },
            { title: '沿弧排字', items: ['fontSize', 'letterGap', 'inset', 'arc'] },
            { title: '沿环换句', items: ['slide', 'entrance', 'exit'] },
            { title: '唱词光浪', items: ['lyricWave'] },
            { title: '文字光影', items: ['highlight', 'contrast'] },
        ],
    },
    {
        id: 'steps',
        title: '阶梯',
        groups: [
            { title: '螺旋阶梯', items: ['spin', 'rise', 'width', 'base'] },
            { title: '光浪方向', items: ['waveDirection'] },
            { title: '光浪', items: ['strength', 'speed', 'breadth', 'spacing'] },
            { title: '双线扶手', items: ['rail'] },
            { title: '线条', items: ['line', 'threads', 'runners', 'runnerSpeed'] },
        ],
    },
    {
        id: 'moon',
        title: '月相',
        groups: [
            { title: '主月亮', items: ['mainMoon'] },
            { title: '月亮星轨', items: ['satellites'], when: (v) => v.mainMoon !== 0 },
            {
                title: '主月亮光影',
                items: ['moonSize', 'moonPhase', 'lunarSpeed', 'orbitRadius', 'moonOrbit', 'moonHalo'],
                when: (v) => v.mainMoon !== 0,
            },
            { title: '外圈小月相', items: ['smallMoons'] },
            { title: '外圈月相', items: ['smallSize', 'smallSpeed'], when: (v) => v.smallMoons !== 0 },
        ],
    },
    {
        id: 'sky',
        title: '星空',
        groups: [
            {
                title: '配色方式',
                items: ['followCover'],
                hint: '星空、阶梯、月相和歌词随歌曲封面一起换色。没有可用封面时使用固定配色。',
            },
            {
                title: '场景配色',
                items: ['palette'],
                hint: '点选任一色板会切回固定配色；跟随封面时色板仅作为无封面兜底。',
            },
            { title: '边角星盘', items: ['decor'] },
            { title: '星座连线', items: ['constellation'] },
            { title: '夜空与辉光', items: ['stars', 'dust', 'bloom', 'sky'] },
        ],
    },
    {
        id: 'ocean',
        title: '星海',
        groups: [
            { title: '星海光影', items: ['ocean'] },
            { title: '换句光环', items: ['showEcho'], when: (v) => v.ocean !== 0 },
            { title: '中心星盘', items: ['showAstrolabe'], when: (v) => v.ocean !== 0 },
            { title: '换句涟漪', items: ['echo'], when: (v) => v.ocean !== 0 && v.showEcho !== 0 },
            { title: '深空星盘', items: ['astrolabe'], when: (v) => v.ocean !== 0 && v.showAstrolabe !== 0 },
            { title: '极光与律动', items: ['aurora', 'sparks', 'bass'], when: (v) => v.ocean !== 0 },
        ],
    },
];

/** 面板里除顶部透明开关外的全部 68 个上游键，按面板顺序。 */
export const PANEL_KEYS = TABS.flatMap((tab) => tab.groups.flatMap((group) => group.items));
export const SLIDER_KEYS = Object.keys(SLIDERS);
export const CHOICE_KEYS = Object.keys(CHOICES);

/** 与 Zilux2 moonfallSettings.ts 的 defaults 完全一致的数值默认值（68 项，不含 Folia 扩展）。 */
export const UPSTREAM_DEFAULTS = Object.freeze({
    ...Object.fromEntries(SLIDER_KEYS.map((key) => [key, SLIDERS[key].value])),
    ...Object.fromEntries(CHOICE_KEYS.map((key) => [key, CHOICES[key].value])),
});

/** Folia schema 的默认值：枚举按宿主 select 的要求存索引字符串，其余与上游数值一致。 */
export const DEFAULTS = Object.freeze({
    transparentBackground: false,
    ...Object.fromEntries(SLIDER_KEYS.map((key) => [key, SLIDERS[key].value])),
    ...Object.fromEntries(CHOICE_KEYS.map((key) => [key, String(CHOICES[key].value)])),
});

/** 每个上游键所属的页签标题（schema 的 group 也用它）。 */
export const GROUP_OF = Object.freeze({
    transparentBackground: '透明背景',
    ...Object.fromEntries(TABS.flatMap((tab) => tab.groups.flatMap((group) => group.items.map((key) => [key, tab.title])))),
});

const DESCRIPTION_ZH = {
    transparentBackground: '打开后隐藏整屏夜空、月相、阶梯与光浪等背景，只保留歌词、沿线细光与逐字星火，让 Folia 自己的背景直接透出。',
    camera: '选择镜头运动方式；固定镜头下沿轴移动与开场穿入不生效。',
    font: '优先使用 Folia 当前主题的完整字体栈；仅当宿主字体栈为空时，才使用这里选择的备用字族。',
    lyricColor: '跟随封面且取到封面色时，歌词色从封面取色；固定配色或无可用封面时按这里选择的颜色。',
    followCover: '星空、阶梯、月相和歌词随歌曲封面一起换色。没有可用封面时使用固定配色。',
    palette: '点选任一色板会切回固定配色；跟随封面时色板仅作为无封面兜底。',
};

/** 把 21 个字符/数值的枚举值规范成 0…len-1 的索引；null、越界、非整数一律回退默认值。 */
export const choiceIndexOf = (key, value) => {
    const meta = CHOICES[key];
    if (!meta) return 0;
    let n = NaN;
    if (typeof value === 'number') n = value;
    else if (typeof value === 'string' && /^\d+$/.test(value.trim())) n = Number(value.trim());
    return Number.isInteger(n) && n >= 0 && n < meta.options.length ? n : meta.value;
};

/** 与上游 readMoonfallSettings 一样只认有限数字；越界钳到范围内，其余回退默认值。 */
export const sliderValueOf = (key, value) => {
    const meta = SLIDERS[key];
    if (!meta) return 0;
    return typeof value === 'number' && Number.isFinite(value)
        ? Math.min(meta.max, Math.max(meta.min, value))
        : meta.value;
};

/** 面板/README 用：把设置格式化为上游显示的数值 + 已翻译的单位。 */
export const formatSlider = (key, value, locale = 'zh-CN') => {
    const meta = SLIDERS[key];
    if (!meta) return String(value);
    const n = typeof value === 'number' && Number.isFinite(value) ? value : meta.value;
    const text = Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
    return text + translate(meta.unit, locale);
};

/** 面板的回显值：缺值/null/非法一律回退 DEFAULTS。 */
export const panelValueOf = (key, value) => {
    if (key === 'transparentBackground') return typeof value === 'boolean' ? value : DEFAULTS.transparentBackground;
    if (SLIDERS[key]) return sliderValueOf(key, value);
    if (CHOICES[key]) return choiceIndexOf(key, value);
    return undefined;
};

const optionLabel = (text) => labelOf(text);

/** 声明给 Folia 的 schema：69 项（上游 68 项 + 顶部透明背景开关）。 */
export const SETTINGS = [
    {
        key: 'transparentBackground',
        type: 'boolean',
        label: labelOf('透明背景'),
        group: labelOf('透明背景'),
        description: labelOf(DESCRIPTION_ZH.transparentBackground),
        defaultValue: DEFAULTS.transparentBackground,
    },
    ...TABS.flatMap((tab) => tab.groups.flatMap((group) => group.items)).map((key) => {
        if (SLIDERS[key]) {
            const meta = SLIDERS[key];
            return {
                key,
                type: 'number',
                label: labelOf(meta.zh),
                group: labelOf(GROUP_OF[key]),
                min: meta.min,
                max: meta.max,
                step: meta.step,
                defaultValue: meta.value,
            };
        }
        const meta = CHOICES[key];
        if (!meta) throw new Error(`moonfall settings: unknown key ${key}`);
        const field = {
            key,
            type: 'select',
            label: labelOf(meta.zh),
            group: labelOf(GROUP_OF[key]),
            options: meta.options.map((option, index) => ({ value: String(index), label: optionLabel(option) })),
            defaultValue: String(meta.value),
        };
        if (DESCRIPTION_ZH[key]) field.description = labelOf(DESCRIPTION_ZH[key]);
        return field;
    }),
];

/**
 * 把宿主设置或上游数值草稿规范化成引擎要的 MoonfallSettings（数值枚举）。
 * 同时接受 Folia 的字符串索引与上游的数字索引；transparentBackground 只认布尔值。
 */
export const optionsOf = (values) => {
    const source = values && typeof values === 'object' ? values : {};
    const out = {
        transparentBackground: typeof source.transparentBackground === 'boolean'
            ? source.transparentBackground
            : DEFAULTS.transparentBackground,
    };
    for (const key of SLIDER_KEYS) out[key] = sliderValueOf(key, source[key]);
    for (const key of CHOICE_KEYS) out[key] = choiceIndexOf(key, source[key]);
    return out;
};

export const optionLabelsOf = (key) => (CHOICES[key]?.options ?? []).map((text) => labelOf(text));
