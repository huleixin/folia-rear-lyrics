/**
 * 像素旅途的全部 Folium 设置 schema。
 * 15 个原参数与 Zilux2 v1.3.18 的 pixelSettings.ts 完全同名：范围、默认值、整数约束一致；
 * transparentBackground 是 Folia 专用开关（默认 false）。scenes / acts 在 schema 里是
 * 0..63 / 0..7 的整数字段（位掩码，0 表示自动/全部），自定义面板用复选框写同一个掩码。
 */
import { labelOf, translate } from './i18n.mjs';

/** 与上游 pixelSettings.ts 的 limits 完全对应（15 个原参数）。 */
export const LIMITS = {
    scenes: [0, 63],
    acts: [0, 7],
    speed: [0, 200],
    motion: [0, 150],
    fox: [0, 1],
    size: [65, 140],
    translation: [0, 1],
    sparks: [0, 180],
    scan: [0, 60],
    contrast: [0, 75],
    interval: [10, 60],
    magic: [0, 1],
    detail: [0, 2],
    camera: [0, 3],
    depth: [0, 150],
};

/** 上游 pixelSettings.ts 的 pixelDefaults，逐项照抄。 */
export const PIXEL_DEFAULTS = {
    scenes: 0,
    acts: 0,
    speed: 100,
    motion: 100,
    fox: 1,
    size: 100,
    translation: 1,
    sparks: 100,
    scan: 0,
    contrast: 15,
    interval: 24,
    magic: 1,
    detail: 1,
    camera: 0,
    depth: 100,
};

export const PIXEL_KEYS = Object.freeze(Object.keys(PIXEL_DEFAULTS));

/** 全部 Folia 设置默认值（含透明背景）。 */
export const DEFAULTS = { transparentBackground: false, ...PIXEL_DEFAULTS };

/** 上游面板的滑杆步进与显示单位；范围取 LIMITS。 */
export const SLIDERS = {
    speed: { zh: '景物移动速度', step: 5, unit: 'percent' },
    motion: { zh: '跳跃与运镜', step: 5, unit: 'percent' },
    depth: { zh: '透视深度', step: 5, unit: 'percent' },
    sparks: { zh: '像素碎片', step: 5, unit: 'percent' },
    interval: { zh: '每处停留', step: 1, unit: 'seconds' },
    size: { zh: '歌词大小', step: 5, unit: 'percent' },
    contrast: { zh: '背景压暗', step: 5, unit: 'percent' },
    scan: { zh: '复古扫描线', step: 5, unit: 'percent' },
};

export const CAMERAS = [
    { value: 0, zh: '自动接力' },
    { value: 1, zh: '侧向跟拍' },
    { value: 2, zh: '斜后追逐' },
    { value: 3, zh: '高空俯瞰' },
];
export const DETAILS = [
    { value: 0, zh: '粗颗粒' },
    { value: 1, zh: '标准' },
    { value: 2, zh: '细腻' },
];
export const ON_OFF = [
    { value: 0, zh: '关闭' },
    { value: 1, zh: '开启' },
];
/** 顺序即位掩码的位序：落日海港 = bit 0 … 星河彼岸 = bit 5。 */
export const JOURNEY_LABELS = ['落日海港', '萤火森林', '云上风车', '霓虹雨巷', '深海遗迹', '星河彼岸'];
/** 顺序即位掩码的位序：踩字冒险 = bit 0 … 世界漫游 = bit 2。 */
export const ACT_LABELS = ['踩字冒险', '像素爆破', '世界漫游'];

const LABELS = {
    transparentBackground: '透明背景',
    scenes: '沿途风景',
    acts: '演出方式',
    speed: '景物移动速度',
    motion: '跳跃与运镜',
    fox: '围巾小狐',
    size: '歌词大小',
    translation: '译文',
    sparks: '像素碎片',
    scan: '复古扫描线',
    contrast: '背景压暗',
    interval: '每处停留',
    magic: '歌词触发星雨、花瓣与浪花',
    detail: '像素密度',
    camera: '立体镜头',
    depth: '透视深度',
};

const GROUPS = {
    transparentBackground: '透明背景',
    acts: '演出方式',
    camera: '立体镜头',
    fox: '围巾小狐',
    magic: '歌词触发星雨、花瓣与浪花',
    motion: '旅途节奏',
    depth: '旅途节奏',
    speed: '旅途节奏',
    sparks: '旅途节奏',
    scenes: '沿途风景',
    interval: '换景',
    detail: '像素密度',
    translation: '译文',
    size: '画面',
    contrast: '画面',
    scan: '画面',
};

const DESCRIPTIONS = {
    transparentBackground: '打开后不画满屏像素风景、底色、雨、扫描线、遮罩和围巾小狐，只保留像素歌词字（逐字上色、强调与可读描边）和译文，露出 Folia 自己的背景。',
    scenes: '沿途风景的多选位掩码（0–63）：0 为自动/全部，第 1–6 位分别对应六处风景；自定义面板用复选框写入同一掩码。',
    acts: '演出方式的多选位掩码（0–7）：0 为自动/全部，第 1–3 位分别对应踩字冒险、像素爆破、世界漫游。',
    speed: '景物随歌词推进的移动速度（百分比，100 为上游默认）。',
    motion: '跳跃、入场与运镜的幅度（百分比，0 关闭动作）。',
    fox: '是否画围巾小狐；透明背景模式下不画。',
    size: '歌词像素字的整体大小（百分比，100 为上游默认）。',
    translation: '是否画歌词译文（标题画面始终显示歌手）；译文内容跟随 Folia 的字幕设置。',
    sparks: '逐字点亮与句间穿行时喷出的像素碎片数量（百分比；同时控制散字幅度）。',
    scan: '复古扫描线强度（百分比，0 关闭）。',
    contrast: '在风景上叠加的深色压暗强度（百分比，0 关闭）。',
    interval: '每处风景的停留时长（秒）。',
    magic: '歌词触发的星雨、花瓣、浪花等像素魔法效果；透明背景模式下关闭。',
    detail: '像素画布密度：0 粗颗粒、1 标准、2 细腻。',
    camera: '旅途镜头的接力方式：0 自动接力、1 侧向跟拍、2 斜后追逐、3 高空俯瞰。',
    depth: '镜头透视深度（百分比，0 关闭透视）。',
};

const number = (key) => ({
    key,
    type: 'number',
    label: labelOf(LABELS[key]),
    group: labelOf(GROUPS[key]),
    description: labelOf(DESCRIPTIONS[key]),
    min: LIMITS[key][0],
    max: LIMITS[key][1],
    step: SLIDERS[key]?.step ?? 1,
    defaultValue: DEFAULTS[key],
});

/** 交给 Folia 的完整设置 schema（16 项：15 个上游参数 + transparentBackground）。 */
export const SETTINGS = [
    {
        key: 'transparentBackground',
        type: 'boolean',
        label: labelOf(LABELS.transparentBackground),
        group: labelOf(GROUPS.transparentBackground),
        description: labelOf(DESCRIPTIONS.transparentBackground),
        defaultValue: false,
    },
    number('acts'),
    number('camera'),
    number('fox'),
    number('magic'),
    number('motion'),
    number('depth'),
    number('speed'),
    number('sparks'),
    number('scenes'),
    number('interval'),
    number('detail'),
    number('translation'),
    number('size'),
    number('contrast'),
    number('scan'),
];

/**
 * 把 Folia 的标量设置翻成上游 PixelOptions（15 个字段，名字/顺序/数值语义一致）。
 * 与上游 pixelOptions() 相同：只接受落在 limits 内的整数，其余一律回落默认值。
 * 另附 Folia 的 transparentBackground 布尔值，不混进 PixelOptions。
 */
export const optionsOf = (values) => {
    const source = values && typeof values === 'object' ? values : {};
    const options = {};
    for (const key of PIXEL_KEYS) {
        const value = source[key];
        const [min, max] = LIMITS[key];
        options[key] = Number.isInteger(value) && value >= min && value <= max ? value : PIXEL_DEFAULTS[key];
    }
    return { ...options, transparentBackground: Boolean(source.transparentBackground) };
};

/** 面板文案用：当前语言下某个 schema 字段的标签/分组/说明（键即中文原文）。 */
export const textOf = (key, field, locale) => translate(field === 'group' ? GROUPS[key] : field === 'description' ? DESCRIPTIONS[key] : LABELS[key], locale);

/** 给面板的「自动/已选 N 项」提示。 */
export const selectionHint = (field, mask, locale) => {
    const labels = field === 'acts' ? ACT_LABELS : JOURNEY_LABELS;
    const value = Number.isInteger(mask) && mask > 0 ? mask : 0;
    const count = labels.filter((_, index) => value & (1 << index)).length;
    const head = value ? translate('已选 {n} 项', locale).replace('{n}', String(count)) : translate('自动搭配', locale);
    return `${head} · ${translate(field === 'acts' ? '可多选，跟随唱速和重复句切换。' : '可多选，沿途依次经过所选风景。', locale)}`;
};
