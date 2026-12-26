/** 摘星的全部 Folium 设置 schema（对齐 Zilux2 v1.3.18 的 GalaxySettings，并增加透明背景开关）。 */
import { labelOf, translate } from './i18n.mjs';

export const SPECTRA = {
    orion: { zh: '星河', gas: '#598fff', rim: '#a286ff', heart: '#ffc894' },
    ice: { zh: '极光', gas: '#52cfec', rim: '#517dff', heart: '#b2faff' },
    rose: { zh: '蔷薇', gas: '#ae7af7', rim: '#ff7baf', heart: '#ffe2c7' },
    amber: { zh: '鎏金', gas: '#cf936a', rim: '#ed7e73', heart: '#ffdf9e' },
};

export const SLIDERS = {
    inclination: { zh: '银盘倾角', min: -40, max: 40, step: 1, value: 17, kind: 'deg' },
    orbit: { zh: '旋转速度', min: 0, max: 220, step: 5, value: 100, kind: 'percent' },
    luminance: { zh: '星云亮度', min: 30, max: 160, step: 5, value: 100, kind: 'percent' },
    gather: { zh: '飞行时长', min: 550, max: 2000, step: 50, value: 1250, kind: 'ms' },
    reveal: { zh: '成字时长', min: 300, max: 1100, step: 20, value: 760, kind: 'ms' },
    scale: { zh: '歌词大小', min: 65, max: 150, step: 5, value: 100, kind: 'percent' },
};

export const DEFAULTS = {
    transparentBackground: false,
    followCover: true,
    spectrum: 'orion',
    inclination: 17,
    orbit: 100,
    luminance: 100,
    gather: 1250,
    reveal: 760,
    scale: 100,
    emphasis: true,
    next: false,
};

const toggle = (key, text, description) => ({
    key,
    type: 'boolean',
    label: labelOf(text),
    group: labelOf(text),
    ...(description ? { description: labelOf(description) } : {}),
    defaultValue: DEFAULTS[key],
});

const number = (key, group) => {
    const meta = SLIDERS[key];
    return {
        key,
        type: 'number',
        label: labelOf(meta.zh),
        group: labelOf(group),
        min: meta.min,
        max: meta.max,
        step: meta.step,
        defaultValue: meta.value,
    };
};

export const SETTINGS = [
    toggle('transparentBackground', '透明背景', '打开后隐藏银河、星云、银盘与星流等全部背景，只保留星尘歌词，露出 Folia 自己的背景。'),
    toggle('followCover', '配色方式'),
    {
        key: 'spectrum',
        type: 'select',
        label: labelOf('银河配色'),
        group: labelOf('银河配色'),
        options: Object.entries(SPECTRA).map(([value, item]) => ({ value, label: labelOf(item.zh) })),
        defaultValue: 'orion',
    },
    number('inclination', '银盘与星云'),
    number('orbit', '银盘与星云'),
    number('luminance', '银盘与星云'),
    number('gather', '星尘聚字'),
    number('reveal', '星尘聚字'),
    number('scale', '星尘聚字'),
    toggle('emphasis', '重点词'),
    toggle('next', '下一句'),
];

/** 把宿主值钳到 Zilux2 允许的范围内，并输出引擎所需的 GalaxySettings。 */
export const optionsOf = (values) => {
    const source = { ...DEFAULTS, ...(values && typeof values === 'object' ? values : {}) };
    const boolean = (key) => typeof source[key] === 'boolean' ? source[key] : DEFAULTS[key];
    const spectrum = typeof source.spectrum === 'string' && Object.prototype.hasOwnProperty.call(SPECTRA, source.spectrum)
        ? source.spectrum
        : DEFAULTS.spectrum;
    const numeric = (key) => {
        const meta = SLIDERS[key];
        const value = source[key];
        // 与上游 readGalaxySettings 一致：只认真正的有限数字，不把 null / '' / true / 数字串强转。
        return typeof value === 'number' && Number.isFinite(value)
            ? Math.min(meta.max, Math.max(meta.min, value))
            : meta.value;
    };
    return {
        transparentBackground: boolean('transparentBackground'),
        followCover: boolean('followCover'),
        spectrum,
        inclination: numeric('inclination'),
        orbit: numeric('orbit'),
        luminance: numeric('luminance'),
        gather: numeric('gather'),
        reveal: numeric('reveal'),
        scale: numeric('scale'),
        emphasis: boolean('emphasis'),
        next: boolean('next'),
    };
};

/** 面板文案用：把 schema 选项译成当前语言。 */
export const spectrumDescription = (id, locale) => {
    const item = SPECTRA[id] ?? SPECTRA.orion;
    return translate('无可用封面时使用「{name}」。选择色板可固定配色。', locale).replace('{name}', translate(item.zh, locale));
};
