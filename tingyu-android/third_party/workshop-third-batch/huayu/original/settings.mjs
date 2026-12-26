/**
 * 话语的 Folium 设置 schema、上游默认值与 normalize / optionsOf。
 *
 * 所有默认值、范围、步进、枚举与 normalize 规则照抄 Zilux2 v1.3.18 的 huayuSettings.ts
 * （DEFAULT_HUAYU_SETTINGS 与 normalize，含 readBool / readNumber / readInt / readImage 的兜底差异）。
 * 唯一新增字段是 Folia 专用的 transparentBackground：打开时 optionsOf 会把 bgMode 强制映射为 'off'。
 * 本模块不读也不写 localStorage。
 */
import { labelOf } from './i18n.mjs';

/** 上游 HUAYU_SHAPES：[id, 名称文案键, 说明文案键]，顺序与上游一致。 */
export const SHAPES = [
    ['bubble', '对话气泡', '尾尖朝向头像'],
    ['pill', '胶囊', '两端圆润，无尾尖'],
    ['card', '切角卡片', '朝外的一角斜切'],
    ['underline', '下划线', '文字下方一条细线，以圆点收尾'],
    ['rail', '侧边线', '在发言侧竖线旁排字'],
    ['elbow', '折线引导', '从头像旁折向歌词下方'],
    ['orbit', '弧线引导', '一条弧线牵引到歌词起点'],
    ['route', '站点引导', '沿虚线串联起点、转折和终点'],
    ['brackets', '取景框', '用四角短线围出歌词区域'],
    ['wave', '声波谱', '沿歌词底部排列波峰'],
    ['ticket', '票根', '双侧半圆缺口和检票虚线'],
    ['receipt', '撕边纸', '纸条底边带细锯齿'],
    ['ribbon', '燕尾旗', '消息末端剪出燕尾缺口'],
    ['tab', '索引页', '页顶带凸起的分类页签'],
    ['stack', '叠印卡', '错位叠放的双色卡面'],
    ['circuit', '电路引线', '双焊点之间的阶梯走线'],
    ['comet', '彗尾引导', '三道渐短的尾迹汇向星点'],
    ['needle', '唱针引导', '从转轴伸出的唱针靠向文字'],
    ['stitch', '针脚', '上下边沿的斜针脚'],
    ['staff', '五线谱', '歌词下方的谱线和音符'],
    ['ruler', '标尺', '长短刻度标出句子的宽度'],
    ['braid', '双股线', '两道交错的曲线托住文字'],
    ['morse', '点划电报', '交替的圆点和短划组成底纹'],
    ['postage', '邮票', '四边带齿孔的邮票轮廓'],
    ['bookmark', '书签', '侧边垂下一截双色书签'],
    ['film', '胶片', '双边方形片孔'],
    ['scroll', '卷轴', '两端卷起的纸轴'],
    ['cloud', '云笺', '上下边缘柔软起伏'],
    ['folder', '信封', '封口折线落在卡片两角'],
    ['awning', '遮阳篷', '顶部带条纹与扇贝边的短篷'],
];

export const SHAPE_IDS = SHAPES.map(([id]) => id);

/** 上游 HUAYU_STYLES / HUAYU_ENTERS / HUAYU_EXITS / HUAYU_AVATAR_SHAPES / HUAYU_BACKDROPS。 */
export const STYLES = [
    ['auto', '随曲', '按封面主色抽一套配色：收信是极浅纸色、发信是同色压深一档'],
    ['jelly', '海蓝', '石墨灰收信，海蓝色发信'],
    ['cream', '奶霜', '暖白收信，杏色发信'],
    ['ink', '黑莓', '深灰紫收信，莓紫色发信'],
];
export const ENTERS = [
    ['auto', '混合', '随消息切换弹性动作'],
    ['hop', '跳豆', '起跳后压扁回弹'],
    ['stretch', '拉糖', '从头像一侧横向拉开'],
    ['swing', '摇铃', '绕气泡尾巴摆动落位'],
];
export const EXITS = [
    ['gentle', '软收', '沿原轨迹缓缓收拢'],
    ['snappy', '脆收', '沿原轨迹快速收拢'],
];
export const AVATAR_SHAPES = [
    ['circle', '圆形', '默认的圆头像'],
    ['squircle', '圆角方', '四角收拢的方块，更像聊天软件里的头像'],
];
export const BACKDROPS = [
    ['cover', '封面', '把当前歌曲封面放大铺满整块背景，上面压一层很淡的亮场蒙版'],
    ['off', '关闭', '不画任何背景，直接透明底 —— 页面自己的底色/壁纸会透出来'],
];
export const SIDE_MODES = [
    ['random', '随机'],
    ['alternate', '交替'],
    ['left', '全左'],
    ['right', '全右'],
];

/** 上游 DEFAULT_HUAYU_SETTINGS 的 56 个字段（不含 Folia 的 transparentBackground）。 */
export const UPSTREAM_DEFAULTS = Object.freeze({
    chatWindow: true,
    cameraStrength: 1,
    cameraZoom: 0,
    cameraZoomSpeed: 2.25,
    showContacts: true,
    railScale: 0.9,
    switchGapSec: 2,
    autoSwitchChat: true,
    switchMs: 320,
    fontScale: 1,
    visibleCount: 6,
    baseRatio: 0.755,
    widthRatio: 0.56,
    radius: 1,
    sideMode: 'random',
    bubbleAlpha: 1,
    unlitOpacity: 0.4,
    glow: 1,
    showTranslation: true,
    showTicks: true,
    showTime: true,
    showAvatar: true,
    showTyping: true,
    splitWords: true,
    splitChars: 6,
    splitChance: 0.75,
    quoteChance: 0.34,
    revokeChance: 0.12,
    revokeMs: 340,
    showComposer: true,
    draftTyping: true,
    sendGrowMs: 260,
    enterMs: 700,
    enterRise: 2,
    enterDrift: 3,
    overshoot: 2.2,
    elasticity: 0.88,
    enterElastic: 0.74,
    popDepth: 0.5,
    swayAngle: 12,
    swaySpeed: 0.55,
    riseSpeed: 13,
    randomShapes: true,
    shapeChance: 100,
    shapePool: ['underline', 'rail', 'elbow', 'orbit', 'route', 'brackets', 'wave'],
    shape: 'bubble',
    bubbleStyle: 'auto',
    enter: 'auto',
    exit: 'gentle',
    tilt: 1,
    avatarLeftText: '话',
    avatarRightText: '语',
    avatarLeftImage: '',
    avatarRightImage: '',
    avatarShape: 'circle',
    bgMode: 'off',
});

export const SHAPE_POOL_DEFAULT = UPSTREAM_DEFAULTS.shapePool.join(',');

/** 数字项：label / hint 是 i18n 键；min/max/step 与上游 normalize 完全一致；format 只影响面板显示。 */
export const SLIDERS = {
    fontScale: { label: '字号', hint: '整个气泡、头像、行距一起缩放；画面越大越建议调低', min: 0.7, max: 1.7, step: 0.02, format: 'x', digits: 2 },
    visibleCount: { label: '同屏条数', hint: '画面上最多同时留几条消息，更早的已经淡出、不再排版', min: 3, max: 14, step: 1, format: 'count', unit: '条', digits: 0 },
    baseRatio: { label: '落点高度', hint: '最新一条消息底边落在画面的高度比例；1 = 贴底，0.5 = 居中', min: 0.45, max: 0.92, step: 0.01, format: 'percent', digits: 1 },
    widthRatio: { label: '气泡宽度', hint: '气泡最宽能占画面宽度的比例，长句会在这里面折行', min: 0.3, max: 0.82, step: 0.01, format: 'percent', digits: 0 },
    radius: { label: '圆角', hint: '1 = 圆润气泡；0.2 接近方角，适合更「终端」的观感', min: 0.15, max: 1.3, step: 0.05, format: 'x', digits: 2 },
    quoteChance: { label: '引用概率', hint: '一条消息把上一条（另一个人）的话引在气泡顶上的概率，任何气泡样式都可能触发，0 = 关', min: 0, max: 1, step: 0.02, format: 'percent', digits: 0 },
    splitChars: { label: '拆词字数', hint: '一句歌词超过这么多字就切段，切出来的几段是同一个人连着发的', min: 4, max: 20, step: 1, format: 'count', unit: '字', digits: 0 },
    splitChance: { label: '拆句概率', hint: '只有这个比例的长句会被切开，其余照常整句发出来；同一首歌切的位置是固定的', min: 0, max: 1, step: 0.05, format: 'percent', digits: 0 },
    railScale: { label: '会话栏宽度', hint: '左侧联系人栏的宽度倍数；1 = 默认，屏幕窄时会自动收起', min: 0.7, max: 1.6, step: 0.05, format: 'x', digits: 2 },
    switchGapSec: { label: '切换停顿', hint: '自动切换会话前，唱词至少停顿多少秒（保留参数，当前引擎未实现自动切换）', min: 2, max: 20, step: 1, format: 'sec', digits: 0 },
    switchMs: { label: '切换过渡', hint: '会话切换时旧消息退场、新会话进场的交叉时长，毫秒（保留参数，当前引擎未实现自动切换）', min: 140, max: 900, step: 10, format: 'ms', digits: 0 },
    sendGrowMs: { label: '发送撑开', hint: '自己发出一条消息时，长卷被撑开、镜头跟上所用的时间，毫秒', min: 80, max: 700, step: 10, format: 'ms', digits: 0 },
    bubbleAlpha: { label: '气泡浓度', hint: '气泡底色有多实；调低更像半透明浮层', min: 0.25, max: 1, step: 0.01, format: 'percent', digits: 0 },
    unlitOpacity: { label: '未唱字亮度', hint: '还没唱到的字压多暗；调高能预读下半句', min: 0.1, max: 0.75, step: 0.01, format: 'percent', digits: 0 },
    glow: { label: '辉光强度', hint: '正在唱的字与气泡高光的光晕；0 = 完全关掉', min: 0, max: 2, step: 0.05, format: 'x', digits: 2 },
    tilt: { label: '气泡倾角', hint: '围绕气泡尾部轻微倾斜，0 为水平', min: 0, max: 2, step: 0.05, format: 'x', digits: 2 },
    revokeMs: { label: '撤回时长', hint: '被撤回的气泡收成一行小字所用的时间，毫秒', min: 120, max: 900, step: 10, format: 'ms', digits: 0 },
    revokeChance: { label: '撤回概率', hint: '每出现一句新歌词，前面已经唱过的句子按这个概率撤回成一行小字「撤回了一条消息」；0 = 关', min: 0, max: 1, step: 0.02, format: 'percent', digits: 0 },
    shapeChance: { label: '整体触发概率（%）', hint: '每句先按此概率决定是否随机，未触发时使用固定形状。', min: 0, max: 100, step: 1, format: 'percent100', digits: 0 },
    cameraStrength: { label: '镜头跟随', hint: '自由跟随机位：随最新一条消息缓缓平移、带轻微手持倾角；0 为固定镜头', min: 0, max: 1, step: 0.05, format: 'x', digits: 2 },
    cameraZoom: { label: '镜头推近', hint: '把镜头拉近到「正在唱的这句」：0 = 平视不缩放，1 = 这句撑满画面（约 2 倍），中途换句是缓缓横摇过去', min: 0, max: 1, step: 0.02, format: 'percent', digits: 0 },
    cameraZoomSpeed: { label: '推近速度', hint: '镜头摇向下一句、并贴近它的快慢：0.15 = 极慢的长镜头，1 = 默认，3 = 几乎立刻到位', min: 0.15, max: 3, step: 0.05, format: 'x', digits: 2 },
    enterMs: { label: '入场时长', hint: '一条消息从出现到落位的时间，毫秒', min: 100, max: 700, step: 10, format: 'ms', digits: 0 },
    enterRise: { label: '上浮距离', hint: '入场时从下方多少倍字号处漂上来；0 = 原地淡入', min: 0, max: 3, step: 0.05, format: 'x', digits: 2 },
    enterDrift: { label: '滑入距离', hint: '入场时朝自己那一侧横向滑入的距离，按字号倍数', min: 0, max: 3, step: 0.05, format: 'x', digits: 2 },
    overshoot: { label: '入场行程', hint: '入场时走得远不远：0 = 几乎原地淡入，越大从越远处滑到落点', min: 0, max: 2.2, step: 0.02, format: 'x', digits: 2 },
    elasticity: { label: '弹出弹性', hint: '落位后收尾的弹簧感：0 = 一次到位不晃，1 = 默认，2 = 明显回弹两三次', min: 0, max: 2, step: 0.02, format: 'x', digits: 2 },
    enterElastic: { label: '入场弹性', hint: '入场这段行程的弹性：0 = 直线滑到位，1 = 默认轻回弹，2 = 被拽过落点再弹回来', min: 0, max: 2, step: 0.02, format: 'x', digits: 2 },
    popDepth: { label: '鼓起幅度', hint: '入场时体积从多小鼓到满：0 = 不缩放直接淡入，0.5 = 从一半大小鼓起来', min: 0, max: 0.5, step: 0.01, format: 'percent', digits: 0 },
    swayAngle: { label: '晃动角度', hint: '气泡吊在头像上摆出去的最大角度（度）：0 = 不晃，12 = 甩得很明显', min: 0, max: 12, step: 0.1, format: 'deg', digits: 1 },
    swaySpeed: { label: '晃动快慢', hint: '摆动频率倍数：1 = 约 0.31 秒一个来回，大于 1 更快更碎', min: 0.4, max: 2.2, step: 0.05, format: 'x', digits: 2 },
    riseSpeed: { label: '滚动速度', hint: '镜头滚到新消息的跟手程度，越大越紧跟；文字本身不再被顶上去', min: 4, max: 28, step: 0.5, format: 'x', digits: 1 },
};

/** 布尔项。 */
export const TOGGLES = {
    transparentBackground: {
        label: '透明背景 · 透出 Folia 自己的背景',
        hint: '打开后强制把背景设为「关闭」：不画封面底，舞台不铺任何底色，只保留气泡、头像、文字、会话栏与输入条，露出 Folia 自己的背景。关闭后由「背景」项决定显示封面还是透明。',
    },
    chatWindow: { label: '会话窗口', hint: '显示会话标题、消息计数和播放进度' },
    showContacts: { label: '待播列表', hint: '左侧那列待播歌曲（当前播放前 5 首 + 之后全部），点一行就切过去；关掉后画面只剩对话，也可以直接点左上角「待播」标题收起' },
    autoSwitchChat: { label: '自动切换会话', hint: '上游 1.3.18 为聊天窗口自动切换预留的开关；当前舞台仍按歌词时间轴连续播放，需手动点待播列表切歌。' },
    showComposer: { label: '输入框', hint: '底部那条聊天输入条，可以直接打字发消息；关掉后底部整条让给画面，最新一句往下沉' },
    draftTyping: { label: '草稿打字', hint: '下一句歌词在输入框里逐字敲出来；关掉就整句直接显现' },
    splitWords: { label: '拆词', hint: '长句按字数切成几条短消息连发，像聊天时一句一句往外冒，而不是一整段砸下来' },
    randomShapes: { label: '逐句随机形状', hint: '设置整体概率，并选择参与抽取的形状。' },
    showTranslation: { label: '显示译文', hint: '歌词译文作为气泡内下方小字；没有译文时只是空白' },
    showTicks: { label: '已读双勾', hint: '右侧消息唱完后在右下角浮出两个小勾' },
    showTime: { label: '时间戳', hint: '气泡右下角标出这句歌词的时间（与双勾同一行）' },
    showAvatar: { label: '头像', hint: '左「话」右「语」的圆头像；关掉后气泡直接贴边距' },
    showTyping: { label: '正在输入', hint: '句间空档在下一句那一侧冒三点跳动' },
};

/** 枚举 / 多选 / 文本项。options 每项 [值, 名称文案键, 说明文案键?]。 */
export const CHOICES = {
    sideMode: { label: '分侧方式', hint: '随机 = 按「歌 + 行号」定死左右（每次进入都一样）；交替 = 严格一左一右；全左/全右 = 单侧流水', options: SIDE_MODES },
    bgMode: { label: '背景', hint: '封面 = 当前歌曲封面放大铺满；关闭 = 透明底，露出页面自己的背景。透明背景打开时此项被强制为关闭。', options: BACKDROPS },
    shape: { label: '消息形状', hint: '线条样式只画文字和线条，可搭配任意配色。', options: SHAPES },
    bubbleStyle: { label: '气泡外观', hint: '自动 = 按封面主色现算一套配色，同一首歌固定；没有封面主色时用主题强调色', options: STYLES },
    enter: { label: '入场动画', hint: '每条新消息各自入场；自动 = 按「歌 + 行号」抽一种，同一首歌固定', options: ENTERS },
    exit: { label: '出场动画', hint: '消息退出时沿入场轨迹反向收拢，可选两种收尾速度', options: EXITS },
    avatarShape: { label: '头像外框', hint: '圆形是默认；圆角方更像聊天软件里的方形头像', options: AVATAR_SHAPES },
};

/** 文本 / 图片项。 */
export const TEXTS = {
    shapePool: { label: '参与随机的形状（可多选）', hint: '连续缺席 6 句后，下次抽取权重升至 2 倍；之后每缺席一句再加 1 倍，出现即恢复。全部取消时使用固定形状。', kind: 'shapePool' },
    avatarLeftText: { label: '左侧头像字', hint: '最多 2 个字；留空回到默认的「话」', kind: 'avatarText', side: 'left' },
    avatarRightText: { label: '右侧头像字', hint: '最多 2 个字；留空回到默认的「语」', kind: 'avatarText', side: 'right' },
    avatarLeftImage: { label: '左侧头像图片', hint: '设了图片就替代渐变底色显示图片（自动铺满裁切，不变形）；仅接受 900 KB 以内的 data:image/ 数据。', kind: 'image', side: 'left' },
    avatarRightImage: { label: '右侧头像图片', hint: '设了图片就替代渐变底色显示图片（自动铺满裁切，不变形）；仅接受 900 KB 以内的 data:image/ 数据。', kind: 'image', side: 'right' },
};

/** 面板页签与每页的键（顺序即上游面板的排列，另补三个上游设置里保留、面板没画出的自动切换项）。 */
export const TABS = [
    { id: 'layout', title: '布局', keys: ['fontScale', 'visibleCount', 'baseRatio', 'widthRatio', 'radius', 'sideMode', 'quoteChance', 'splitWords', 'splitChars', 'splitChance'] },
    { id: 'chat', title: '界面', keys: ['chatWindow', 'showContacts', 'railScale', 'autoSwitchChat', 'switchGapSec', 'switchMs', 'showComposer', 'draftTyping'] },
    { id: 'look', title: '外观', keys: ['bgMode', 'shape', 'randomShapes', 'shapeChance', 'shapePool', 'bubbleStyle', 'bubbleAlpha', 'unlitOpacity', 'glow', 'tilt', 'sendGrowMs', 'revokeMs', 'revokeChance', 'showTranslation', 'showTicks', 'showTime', 'showAvatar'] },
    { id: 'avatar', title: '头像', keys: ['avatarShape', 'avatarLeftText', 'avatarRightText', 'avatarLeftImage', 'avatarRightImage'] },
    { id: 'motion', title: '动效', keys: ['enter', 'exit', 'cameraStrength', 'cameraZoom', 'cameraZoomSpeed', 'enterMs', 'enterRise', 'enterDrift', 'overshoot', 'elasticity', 'enterElastic', 'popDepth', 'swayAngle', 'swaySpeed', 'riseSpeed', 'showTyping'] },
];

const GROUP_OF = (() => {
    const map = { transparentBackground: '背景' };
    for (const tab of TABS) for (const key of tab.keys) map[key] = tab.title;
    return map;
})();

/** 面板显示格式：毫秒 / 秒 / 百分比 / 倍数 / 度 / 数量。 */
export const formatSlider = (key, value, t) => {
    const meta = SLIDERS[key];
    if (!meta) return String(value);
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    const digits = meta.digits ?? 2;
    switch (meta.format) {
        case 'x': return `${n.toFixed(digits)}×`;
        case 'percent': return `${(n * 100).toFixed(digits)}%`;
        case 'percent100': return `${n.toFixed(digits)}%`;
        case 'ms': return `${Math.round(n)} ms`;
        case 'sec': return `${n.toFixed(digits)} ${t('秒')}`;
        case 'deg': return `${n.toFixed(digits)}°`;
        case 'count': return `${Math.round(n)} ${t(meta.unit ?? '条')}`;
        default: return n.toFixed(digits);
    }
};

const optionLabels = (options) => options.map(([value, label]) => ({ value, label: labelOf(label) }));

const numberField = (key, meta) => ({
    key,
    type: 'number',
    label: labelOf(meta.label),
    group: labelOf(GROUP_OF[key]),
    description: labelOf(meta.hint),
    min: meta.min,
    max: meta.max,
    step: meta.step,
    defaultValue: UPSTREAM_DEFAULTS[key],
});

const boolField = (key, meta, fallback) => ({
    key,
    type: 'boolean',
    label: labelOf(meta.label),
    group: labelOf(GROUP_OF[key]),
    description: labelOf(meta.hint),
    defaultValue: fallback,
});

const selectField = (key, meta) => ({
    key,
    type: 'select',
    label: labelOf(meta.label),
    group: labelOf(GROUP_OF[key]),
    description: labelOf(meta.hint),
    options: optionLabels(meta.options),
    defaultValue: UPSTREAM_DEFAULTS[key],
});

const textField = (key, meta, fallback, placeholder) => ({
    key,
    type: 'text',
    label: labelOf(meta.label),
    group: labelOf(GROUP_OF[key]),
    description: labelOf(meta.hint),
    defaultValue: fallback,
    ...(placeholder ? { placeholder } : {}),
});

/** Folia schema：57 项（上游 56 项 + transparentBackground）。默认值与上游对齐。 */
export const SETTINGS = [
    // Folia 扩展放在最前，宿主自带表单里也能第一眼看到。
    boolField('transparentBackground', TOGGLES.transparentBackground, true),
    ...TABS.flatMap((tab) => tab.keys.map((key) => {
        if (SLIDERS[key]) return numberField(key, SLIDERS[key]);
        if (TOGGLES[key]) return boolField(key, TOGGLES[key], UPSTREAM_DEFAULTS[key]);
        if (CHOICES[key]) return selectField(key, CHOICES[key]);
        if (key === 'shapePool') return textField(key, TEXTS[key], SHAPE_POOL_DEFAULT, 'underline,rail,elbow,orbit,route,brackets,wave');
        if (key === 'avatarLeftText') return textField(key, TEXTS[key], UPSTREAM_DEFAULTS.avatarLeftText, '话');
        if (key === 'avatarRightText') return textField(key, TEXTS[key], UPSTREAM_DEFAULTS.avatarRightText, '语');
        if (key === 'avatarLeftImage' || key === 'avatarRightImage') return textField(key, TEXTS[key], '', 'data:image/…');
        throw new Error(`huayu settings: unknown key ${key}`);
    })),
];

/** 从 schema 派生、供 Folia 上下文与测试使用的默认值（transparentBackground=true，shapePool 为逗号文本）。 */
export const DEFAULTS = Object.freeze(Object.fromEntries(SETTINGS.map((field) => [field.key, field.defaultValue])));

/** 测试 / 校验用：面板总键数（57）与 schema 键的对应关系。 */
export const PANEL_KEYS = ['transparentBackground', ...TABS.flatMap((tab) => tab.keys)];

/* ── 与上游 huayuSettings.ts 对齐的 normalize ───────────────────────────── */

const clamp = (value, min, max) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min);
const readNumber = (value, fallback, min, max) => (typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback);
const readInt = (value, fallback, min, max) => Math.round(readNumber(value, fallback, min, max));
const readBool = (value, fallback) => (typeof value === 'boolean' ? value : fallback);
const readOneOf = (value, allowed, fallback) => (typeof value === 'string' && allowed.includes(value) ? value : fallback);
const readSideMode = (value, fallback) => (value === 'random' || value === 'alternate' || value === 'left' || value === 'right' ? value : fallback);

const readAvatarText = (value, fallback) => {
    if (typeof value !== 'string') return fallback;
    const text = Array.from(value.trim()).slice(0, 2).join('');
    return text.length > 0 ? text : fallback;
};

/** 头像图片：只认 data URL，长度上限与上游一致（900 000 字符）。 */
const readImage = (value) => {
    if (typeof value !== 'string') return '';
    const text = value.trim();
    if (!text.startsWith('data:image/')) return '';
    return text.length > 900_000 ? '' : text;
};

/** Folia 的 shapePool 是逗号分隔的文本；normalize 也接受上游的数组和 shapeWeights。 */
const readShapePool = (source) => {
    if (Array.isArray(source.shapePool)) return SHAPE_IDS.filter((id) => source.shapePool.includes(id));
    if (typeof source.shapePool === 'string') {
        const wanted = new Set(source.shapePool.split(',').map((part) => part.trim()).filter(Boolean));
        return SHAPE_IDS.filter((id) => wanted.has(id));
    }
    return SHAPE_IDS.filter((id) => (source.shapeWeights?.[id] ?? 10) > 0);
};

/** 与上游 normalize 相同的兜底：注意 randomShapes 默认 false、shapeChance 默认 100、缺 shapePool 时全选 30 种。 */
export function normalize(input) {
    const fallback = UPSTREAM_DEFAULTS;
    const source = input && typeof input === 'object' ? input : {};
    return {
        chatWindow: readBool(source.chatWindow, fallback.chatWindow),
        cameraStrength: readNumber(source.cameraStrength, fallback.cameraStrength, 0, 1),
        cameraZoom: readNumber(source.cameraZoom, fallback.cameraZoom, 0, 1),
        cameraZoomSpeed: readNumber(source.cameraZoomSpeed, fallback.cameraZoomSpeed, 0.15, 3),
        showContacts: readBool(source.showContacts, fallback.showContacts),
        railScale: readNumber(source.railScale, fallback.railScale, 0.7, 1.6),
        switchGapSec: readInt(source.switchGapSec, fallback.switchGapSec, 2, 20),
        autoSwitchChat: readBool(source.autoSwitchChat, fallback.autoSwitchChat),
        switchMs: readInt(source.switchMs, fallback.switchMs, 140, 900),
        fontScale: readNumber(source.fontScale, fallback.fontScale, 0.7, 1.7),
        visibleCount: readInt(source.visibleCount, fallback.visibleCount, 3, 14),
        baseRatio: readNumber(source.baseRatio, fallback.baseRatio, 0.45, 0.92),
        widthRatio: readNumber(source.widthRatio, fallback.widthRatio, 0.3, 0.82),
        radius: readNumber(source.radius, fallback.radius, 0.15, 1.3),
        sideMode: readSideMode(source.sideMode, fallback.sideMode),
        bubbleAlpha: readNumber(source.bubbleAlpha, fallback.bubbleAlpha, 0.25, 1),
        unlitOpacity: readNumber(source.unlitOpacity, fallback.unlitOpacity, 0.1, 0.75),
        glow: readNumber(source.glow, fallback.glow, 0, 2),
        showTranslation: readBool(source.showTranslation, fallback.showTranslation),
        showTicks: readBool(source.showTicks, fallback.showTicks),
        showTime: readBool(source.showTime, fallback.showTime),
        showAvatar: readBool(source.showAvatar, fallback.showAvatar),
        showTyping: readBool(source.showTyping, fallback.showTyping),
        splitWords: readBool(source.splitWords, fallback.splitWords),
        splitChars: readInt(source.splitChars, fallback.splitChars, 4, 20),
        splitChance: readNumber(source.splitChance, fallback.splitChance, 0, 1),
        quoteChance: readNumber(source.quoteChance, fallback.quoteChance, 0, 1),
        revokeChance: readNumber(source.revokeChance, fallback.revokeChance, 0, 1),
        revokeMs: readInt(source.revokeMs, fallback.revokeMs, 120, 900),
        showComposer: readBool(source.showComposer, fallback.showComposer),
        draftTyping: readBool(source.draftTyping, fallback.draftTyping),
        sendGrowMs: readInt(source.sendGrowMs, fallback.sendGrowMs, 80, 700),
        enterMs: readInt(source.enterMs, fallback.enterMs, 100, 700),
        enterRise: readNumber(source.enterRise, fallback.enterRise, 0, 3),
        enterDrift: readNumber(source.enterDrift, fallback.enterDrift, 0, 3),
        overshoot: readNumber(source.overshoot, fallback.overshoot, 0, 2.2),
        elasticity: readNumber(source.elasticity, fallback.elasticity, 0, 2),
        enterElastic: readNumber(source.enterElastic, fallback.enterElastic, 0, 2),
        popDepth: readNumber(source.popDepth, fallback.popDepth, 0, 0.5),
        swayAngle: readNumber(source.swayAngle, fallback.swayAngle, 0, 12),
        swaySpeed: readNumber(source.swaySpeed, fallback.swaySpeed, 0.4, 2.2),
        riseSpeed: readNumber(source.riseSpeed, fallback.riseSpeed, 4, 28),
        randomShapes: readBool(source.randomShapes, false),
        shapeChance: readInt(source.shapeChance, 100, 0, 100),
        shapePool: readShapePool(source),
        shape: readOneOf(source.shape, SHAPE_IDS, fallback.shape),
        bubbleStyle: readOneOf(source.bubbleStyle, STYLES.map((item) => item[0]), fallback.bubbleStyle),
        enter: readOneOf(source.enter, ENTERS.map((item) => item[0]), fallback.enter),
        exit: readOneOf(source.exit, EXITS.map((item) => item[0]), fallback.exit),
        tilt: readNumber(source.tilt, fallback.tilt, 0, 2),
        avatarLeftText: readAvatarText(source.avatarLeftText, fallback.avatarLeftText),
        avatarRightText: readAvatarText(source.avatarRightText, fallback.avatarRightText),
        avatarLeftImage: readImage(source.avatarLeftImage),
        avatarRightImage: readImage(source.avatarRightImage),
        avatarShape: readOneOf(source.avatarShape, AVATAR_SHAPES.map((item) => item[0]), fallback.avatarShape),
        bgMode: readOneOf(source.bgMode, BACKDROPS.map((item) => item[0]), fallback.bgMode),
    };
}

/** 透明背景开关：缺省按 Folia 默认 true 处理；只认显式 false 才关闭。 */
export const transparentOf = (values) => (values && typeof values === 'object' && values.transparentBackground !== undefined
    ? values.transparentBackground === true
    : true);

/**
 * 纯函数：Folia 设置值 → 上游 HuayuSettings 形状的完整对象（56 个键）。
 * transparentBackground 打开时把 bgMode 强制映射为 'off'（不画封面底）；关闭时 bgMode 按上游 normalize。
 */
export function optionsOf(values) {
    const source = values && typeof values === 'object' ? values : {};
    const result = normalize(source);
    if (transparentOf(source)) result.bgMode = 'off';
    return result;
}

/** 把逗号分隔的 shapePool 文本解析成去重、按目录排序的 id 数组。 */
export const parseShapePool = (text) => {
    if (Array.isArray(text)) return SHAPE_IDS.filter((id) => text.includes(id));
    const wanted = new Set(String(text ?? '').split(',').map((part) => part.trim()).filter(Boolean));
    return SHAPE_IDS.filter((id) => wanted.has(id));
};

export const encodeShapePool = (ids) => SHAPE_IDS.filter((id) => ids.includes(id)).join(',');

/** Folia 的 ctx.getSettings() 每次给的对象可能不同；用它判断是否需要刷新舞台设置。 */
export const settingsKeyOf = (values) => SETTINGS
    .map(({ key }) => `${key}=${JSON.stringify(values?.[key] ?? DEFAULTS[key])}`)
    .join('|');
