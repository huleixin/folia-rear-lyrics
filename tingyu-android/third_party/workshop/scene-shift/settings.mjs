/**
 * 换景的 Folium 设置 schema 与取值归一化。
 * 键、默认值、范围只在 schema 声明一次；面板、宿主自动表单、配置导入导出都读这一份。
 */
import { labelOf, translate } from './i18n.mjs';

export const SCENE_SETS = Object.freeze(['auto', 'note', 'strands', 'clip', 'cycle']);
export const TRANSITIONS = Object.freeze(['auto', 'wipe', 'pull', 'blinds', 'glitch', 'off']);
export const INTENSITIES = Object.freeze(['calm', 'normal', 'chaotic']);

export const OPTION_LABELS = Object.freeze({
    sceneSet: {
        auto: '随段换景', note: '横线纸', strands: '线场', clip: '剪报拼贴', cycle: '轮番换景',
    },
    transitions: {
        auto: '随段转场', wipe: '斜切', pull: '抽离', blinds: '百叶', glitch: '故障', off: '直接切换',
    },
    intensity: { calm: '平静', normal: '标准', chaotic: '混乱' },
});

/** 每个字段的中文标签、分组、说明和边界。面板与 schema 都从这里生成。 */
export const FIELDS = Object.freeze({
    // 独立置顶：透明背景，不归入下面三页。
    transparentBackground: {
        type: 'boolean', group: '透明背景', label: '透明背景',
        description: '打开后去掉不透明的纸面与底纹，只保留歌词、拼贴和点缀，露出 Folia 自己的背景。',
    },
    sceneSet: {
        type: 'select', group: '布景与转场', label: '布景选择', options: SCENE_SETS,
        description: '按段落角色自动选布景，或固定一种，或让三种轮番出现。',
    },
    transitions: {
        type: 'select', group: '布景与转场', label: '转场', options: TRANSITIONS,
        description: '布景更换时的过场；只有布景真的换了才出现。',
    },
    intensity: {
        type: 'select', group: '动势', label: '动画强度', options: INTENSITIES,
        description: '布景和字句摆动的幅度：平静更克制，混乱更放飞。',
    },
    scrollSpeed: {
        type: 'number', group: '动势', label: '纸张流速', min: 0, max: 200, step: 5, unit: '%',
        description: '横线纸滚动、报页下移与线场穿行的速度。',
    },
    countdown: {
        type: 'boolean', group: '动势', label: '倒数拍',
        description: '在强拍段落到来前倒数 3、2、1。',
    },
    lyricScale: {
        type: 'number', group: '歌词排版', label: '歌词大小', min: 75, max: 130, step: 5, unit: '%',
        description: '在 Folia 的歌词字号之上，再放大或缩小换景的字。',
    },
    showImpression: {
        type: 'boolean', group: '歌词排版', label: '纸背压痕',
        description: '在歌词身后压出一个放大的浅色主字，像纸背透出的墨痕。',
    },
    showMarks: {
        type: 'boolean', group: '手写与页码', label: '手写批注',
        description: '朱砂圈画、图钉红线和「已刊」印章这些唱到才落下的笔记。',
    },
    showFolio: {
        type: 'boolean', group: '手写与页码', label: '段落页码',
        description: '在页角标出当前段落和总段数。',
    },
    showDecor: {
        type: 'boolean', group: '纸面点缀', label: '纸面小物',
        description: '咖啡渍、回形针、修正带、拍立得、便签、剪报小纸片和邮票。',
    },
    showGrain: {
        type: 'boolean', group: '纸面点缀', label: '纸面肌理',
        description: '纸纤维、复印机尘点、颗粒与暗角。',
    },
    showLight: {
        type: 'boolean', group: '纸面点缀', label: '斜照侧光',
        description: '横过纸面的暖光和阴影，让纸像被窗边照着。',
    },
    accentColor: {
        type: 'color', group: '颜色', label: '朱砂强调色',
        description: '主词、重点批注、胶带与拼贴的强调色。默认是复古纸感里的朱砂红。',
    },
});

export const DEFAULTS = Object.freeze({
    sceneSet: 'auto',
    transitions: 'auto',
    intensity: 'normal',
    scrollSpeed: 100,
    countdown: true,
    lyricScale: 100,
    showImpression: true,
    showMarks: true,
    showFolio: true,
    showDecor: true,
    showGrain: true,
    showLight: true,
    accentColor: '#c7362f',
    transparentBackground: false,
});

/** 面板的页签、分组与字段次序。 */
export const PANEL_TABS = Object.freeze([
    {
        id: 'scenes', title: '换景',
        groups: [
            { title: '布景与转场', keys: ['sceneSet', 'transitions'] },
            { title: '动势', keys: ['intensity', 'scrollSpeed', 'countdown'] },
        ],
    },
    {
        id: 'lyrics', title: '歌词',
        groups: [
            { title: '歌词排版', keys: ['lyricScale', 'showImpression'] },
            { title: '手写与页码', keys: ['showMarks', 'showFolio'] },
        ],
    },
    {
        id: 'paper', title: '纸面',
        groups: [
            { title: '纸面点缀', keys: ['showDecor', 'showGrain', 'showLight'] },
            { title: '颜色', keys: ['accentColor'] },
        ],
    },
]);

/** 转成 Folium 的声明式 schema；宿主自动表单与导入导出都按它校验。 */
export const SETTINGS = Object.freeze(Object.entries(FIELDS).map(([key, field]) => {
    const base = { key, type: field.type, label: labelOf(field.label), group: labelOf(field.group), description: labelOf(field.description), defaultValue: DEFAULTS[key] };
    if (field.type === 'select') {
        base.options = field.options.map((value) => ({ value, label: labelOf(OPTION_LABELS[key][value]) }));
    }
    if (field.type === 'number') {
        base.min = field.min;
        base.max = field.max;
        base.step = field.step;
    }
    return base;
}));

const clamp = (value, lo, hi) => Math.min(hi, Math.max(lo, value));
const boolAt = (source, key) => (typeof source[key] === 'boolean' ? source[key] : DEFAULTS[key]);
const choiceAt = (key, allowed, source) => (allowed.includes(source[key]) ? source[key] : DEFAULTS[key]);
const numberAt = (key, source) => {
    const field = FIELDS[key];
    const value = Number(source[key]);
    if (!Number.isFinite(value)) return DEFAULTS[key];
    return clamp(Math.round(value / field.step) * field.step, field.min, field.max);
};
const colorAt = (source) => {
    const raw = typeof source.accentColor === 'string' ? source.accentColor.trim().toLowerCase() : '';
    return /^#[0-9a-f]{6}$/.test(raw) ? raw : DEFAULTS.accentColor;
};

/** 把宿主的设置值钳到合法范围，供引擎与绘制面板使用。 */
export const optionsOf = (values) => {
    const source = values && typeof values === 'object' ? values : {};
    return {
        sceneSet: choiceAt('sceneSet', SCENE_SETS, source),
        transitions: choiceAt('transitions', TRANSITIONS, source),
        intensity: choiceAt('intensity', INTENSITIES, source),
        scrollSpeed: numberAt('scrollSpeed', source),
        countdown: boolAt(source, 'countdown'),
        lyricScale: numberAt('lyricScale', source),
        showImpression: boolAt(source, 'showImpression'),
        showMarks: boolAt(source, 'showMarks'),
        showFolio: boolAt(source, 'showFolio'),
        showDecor: boolAt(source, 'showDecor'),
        showGrain: boolAt(source, 'showGrain'),
        showLight: boolAt(source, 'showLight'),
        accentColor: colorAt(source),
        transparentBackground: boolAt(source, 'transparentBackground'),
    };
};

/** 面板刷新设置时，判断值是否有变化（避免无谓重绘）。 */
export const settingsKeyOf = (values) => JSON.stringify({ ...DEFAULTS, ...(values && typeof values === 'object' ? values : {}) });

/** 面板数字的显示文本。 */
export const numberText = (field, value) => `${Math.round(value)}${field.unit ?? ''}`;

/** 用于辅助无障碍标签：返回某组的本地化名称。 */
export const fieldLabel = (key, locale) => translate(FIELDS[key].label, locale);
