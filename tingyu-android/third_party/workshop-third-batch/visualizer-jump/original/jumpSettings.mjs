// mods/visualizer-jump/jumpSettings.mjs
// 跳一跳的旋钮。宿主按这份 schema 渲染表单、校验、持久化，并随视觉配置一起导入导出；
// 模组只走 `ctx.getSettings()` 读值（默认值宿主已并入），所以这里不需要自己存取。
//
// key / 范围 / 默认值只有这一份，client.mjs 的 readKnobs 必须与它一致——
// 两边各写一遍就会漂移成「面板显示一个数、画面用的是另一个数」。
//
// 有几根旋钮的范围本来就在算画面那一层定（俯角的两端与默认值、镜头距离的两端、
// 译文偏移的极限）：那些数从各自模块导出来引用，schema 里不再抄第二份。
// 反过来，`client.readKnobs` 的夹取从 schema 生成的 `JUMP_KNOB_RANGES` 取，
// 于是「面板能拖到哪儿」与「画面按哪个值算」始终是同一个范围。

import {
    CAMERA_DISTANCE_MAX,
    CAMERA_DISTANCE_MIN,
    PITCH_MAX,
    PITCH_MIN,
    REFERENCE_PITCH,
} from './jumpFrame.mjs';
import { TRANSLATION_OFFSET_LIMIT } from './jumpTranslation.mjs';

/** 分组：先决定镜头怎么摆，再决定路怎么铺，然后决定字贴在哪，再是译文，最后是小人与外观。 */
const GROUPS = {
    camera: { 'zh-CN': '镜头', en: 'Camera' },
    course: { 'zh-CN': '跳台', en: 'Pillars' },
    text: { 'zh-CN': '文字', en: 'Text' },
    translation: { 'zh-CN': '译文', en: 'Translation' },
    motion: { 'zh-CN': '小人', en: 'Runner' },
    look: { 'zh-CN': '外观', en: 'Looks' },
};

const number = (key, group, label, description, min, max, step, defaultValue) => ({
    key,
    type: 'number',
    group,
    label,
    description,
    min,
    max,
    step,
    defaultValue,
});

const select = (key, group, label, description, options, defaultValue) => ({
    key,
    type: 'select',
    group,
    label,
    description,
    options,
    defaultValue,
});

export const JUMP_SETTINGS_SCHEMA = [
    number(
        'pitch', GROUPS.camera,
        { 'zh-CN': '俯角', en: 'Camera pitch' },
        { 'zh-CN': '镜头往下看多少度；调大台阶更陡、柱子更矮，调小更接近平视。', en: 'How far the camera tilts down; higher steepens the steps and shortens the pillars, lower flattens toward eye level.' },
        PITCH_MIN, PITCH_MAX, 1, REFERENCE_PITCH,
    ),
    number(
        'cameraDistance', GROUPS.camera,
        { 'zh-CN': '镜头距离', en: 'Camera distance' },
        { 'zh-CN': '画面缩放：1 是原样大小，调大拉远、调小推近。只缩放柱子、小人和路，译文不跟。', en: 'Zoom of the frame: 1 is the original size, higher pulls the camera back, lower pushes in. Scales the pillars, the runner and the road only — never the translation.' },
        CAMERA_DISTANCE_MIN, CAMERA_DISTANCE_MAX, 0.05, 1,
    ),
    number(
        'spacing', GROUPS.course,
        { 'zh-CN': '柱子间隙', en: 'Pillar gap' },
        { 'zh-CN': '两块之间空几格；空档越大，跳得越远、整屏也小一档。', en: 'Empty cells between two blocks; a wider gap makes longer hops and a slightly smaller frame.' },
        0.1, 6, 0.05, 1.2,
    ),
    number(
        'pillarHeight', GROUPS.course,
        { 'zh-CN': '柱子高度', en: 'Pillar height' },
        { 'zh-CN': '柱顶离地多高；柱子上的字也按它定大小。', en: 'How tall the pillars stand; the type on them is sized from it too.' },
        0.2, 3, 0.05, 1.9,
    ),
    number(
        'restGap', GROUPS.course,
        { 'zh-CN': '歇脚柱', en: 'Rest pillar' },
        { 'zh-CN': '两行之间的空档超过几秒，就在行末立一根无字圆柱歇脚；0 = 只要跳得过去就立。', en: 'Seconds of silence between two lines before a blank rest pillar stands at the row end; 0 = stand one whenever the hops fit.' },
        0, 10, 0.05, 1.75,
    ),
    number(
        'pillarSpring', GROUPS.course,
        { 'zh-CN': '柱子弹性', en: 'Pillar bounce' },
        { 'zh-CN': '柱子被踩下去、再弹回来多少；0 = 纹丝不动。', en: 'How much a pillar sinks under a landing and springs back; 0 keeps it still.' },
        0, 2, 0.05, 1,
    ),
    select(
        'textFace', GROUPS.text,
        { 'zh-CN': '文字所在面', en: 'Text face' },
        { 'zh-CN': '字贴在方块的哪一面；悬浮那面最好读，顶面最贴场景。', en: 'Which face the words sit on. Floating reads easiest, the top face stays most in the scene.' },
        [
            { value: 'top', label: { 'zh-CN': '顶面', en: 'Top' } },
            { value: 'front', label: { 'zh-CN': '正面（沿路那面）', en: 'Front (along the road)' } },
            { value: 'side', label: { 'zh-CN': '侧面（端头）', en: 'Side (end cap)' } },
            { value: 'above', label: { 'zh-CN': '上方（悬浮）', en: 'Above (floating)' } },
        ],
        'top',
    ),
    number(
        'chunkChars', GROUPS.course,
        { 'zh-CN': '每块字数', en: 'Chars per block' },
        { 'zh-CN': '一根柱子最多几个字；只对中文有用，英文按词。', en: 'Most characters on one pillar — Chinese only, English breaks by word.' },
        1, 4, 1, 2,
    ),
    number(
        'preferPair', GROUPS.course,
        { 'zh-CN': '长词切细', en: 'Split long words' },
        { 'zh-CN': '超长的中文词要不要再切小；关掉就一个词一根柱子。', en: 'Whether over-long Chinese words get split; off keeps a word on one pillar.' },
        0, 1, 1, 1,
    ),
    select(
        'translationMode', GROUPS.translation,
        { 'zh-CN': '译文显示', en: 'Translation' },
        { 'zh-CN': '画面中部那一层写什么：译文、罗马音，或不显示。', en: 'What the layer across the middle shows: the translation, the romanization, or nothing.' },
        [
            { value: 'translation', label: { 'zh-CN': '显示译文', en: 'Translation' } },
            { value: 'romanization', label: { 'zh-CN': '显示罗马音', en: 'Romanization' } },
            { value: 'off', label: { 'zh-CN': '不显示', en: 'Off' } },
        ],
        'translation',
    ),
    number(
        'translationSize', GROUPS.translation,
        { 'zh-CN': '译文字号', en: 'Translation size' },
        { 'zh-CN': '译文相对柱顶字的大小；放不下会自己收一档。', en: 'Translation size against the words on the pillars; it steps down when it does not fit.' },
        0.5, 3, 0.05, 1.05,
    ),
    number(
        'translationRows', GROUPS.translation,
        { 'zh-CN': '最多几行', en: 'Row cap' },
        { 'zh-CN': '最多折几行；到上限就缩字号，不丢字。', en: 'Row cap before the size steps down; no text is dropped.' },
        1, 5, 1, 3,
    ),
    select(
        'translationAlign', GROUPS.translation,
        { 'zh-CN': '译文排版', en: 'Translation alignment' },
        { 'zh-CN': '整块译文钉在窗口的哪一头。', en: 'Which edge of the window the block is pinned to.' },
        [
            { value: 'top', label: { 'zh-CN': '顶部对齐', en: 'Top' } },
            { value: 'center', label: { 'zh-CN': '中心对齐', en: 'Center' } },
            { value: 'bottom', label: { 'zh-CN': '底部对齐', en: 'Bottom' } },
        ],
        'top',
    ),
    number(
        'translationOffset', GROUPS.translation,
        { 'zh-CN': '排版偏移', en: 'Offset' },
        { 'zh-CN': '从那条边再挪几个窗口高；正数往上。', en: 'Moves the block by window heights from that edge; positive goes up.' },
        -TRANSLATION_OFFSET_LIMIT, TRANSLATION_OFFSET_LIMIT, 0.05, 0,
    ),
    number(
        'translationOpacity', GROUPS.translation,
        { 'zh-CN': '译文透明度', en: 'Translation opacity' },
        { 'zh-CN': '译文有多实；调低更像印在画面上的水印。', en: 'How solid the translation reads; lower turns it into a watermark.' },
        0.15, 1, 0.05, 0.8,
    ),
    select(
        'translationLayer', GROUPS.translation,
        { 'zh-CN': '译文层级', en: 'Translation layer' },
        { 'zh-CN': '柱子压在译文上，还是译文浮在柱子之上。', en: 'Whether the pillars cover the translation or it floats above them.' },
        [
            { value: 'behind', label: { 'zh-CN': '压在柱子之下', en: 'Behind the pillars' } },
            { value: 'above', label: { 'zh-CN': '浮在柱子之上', en: 'Above the pillars' } },
        ],
        'behind',
    ),
    select(
        'translationPerspective', GROUPS.translation,
        { 'zh-CN': '译文透视', en: 'Translation perspective' },
        { 'zh-CN': '译文要不要跟着俯角倒进地面；关闭最好读。', en: 'Whether the translation tips into the ground by the camera pitch; off reads easiest.' },
        [
            { value: 'off', label: { 'zh-CN': '关闭', en: 'Off' } },
            { value: 'block', label: { 'zh-CN': '整体透视', en: 'Whole block' } },
            { value: 'glyph', label: { 'zh-CN': '逐字透视', en: 'Per glyph' } },
        ],
        'glyph',
    ),
    number(
        'pillarOpacity', GROUPS.course,
        { 'zh-CN': '柱子透明度', en: 'Pillar opacity' },
        { 'zh-CN': '柱子正面与顶面有多实；0 = 只剩棱线。', en: 'How solid the front and top faces are; 0 leaves only the outline.' },
        0, 1, 0.05, 0.8,
    ),
    number(
        'pillarSideOpacity', GROUPS.course,
        { 'zh-CN': '侧面填充透明度', en: 'Side fill opacity' },
        { 'zh-CN': '侧面（端头那面墙）的填充有多实；0 = 只剩一条棱。', en: 'Fill of the side faces, the end wall included; 0 leaves only the edge.' },
        0, 1, 0.05, 0.8,
    ),
    number(
        'pillarEdgeOpacity', GROUPS.course,
        { 'zh-CN': '棱线透明度', en: 'Edge opacity' },
        { 'zh-CN': '柱子轮廓那圈描边有多实；0 = 连轮廓一起消失。', en: 'How solid the outlines are; 0 removes them too.' },
        0, 1, 0.05, 0.8,
    ),
    number(
        'otherRowOpacity', GROUPS.course,
        { 'zh-CN': '其他行浓淡', en: 'Other rows' },
        { 'zh-CN': '上下两行相对正在唱的这行淡多少；100% = 三行同色。', en: 'How far the rows above and below fade against the one being sung; 100% = all alike.' },
        0, 1, 0.05, 0.9,
    ),
    number(
        'translationGlow', GROUPS.translation,
        { 'zh-CN': '译文辉光', en: 'Translation glow' },
        { 'zh-CN': '字周围那圈光的强度；0 = 只留细描边。', en: 'Strength of the halo around the letters; 0 leaves the outline alone.' },
        0, 1, 0.05, 0.28,
    ),
    number(
        'flySeconds', GROUPS.motion,
        { 'zh-CN': '滞空时间', en: 'Air time' },
        { 'zh-CN': '一次跳跃在空里待几秒；快歌慢歌一样快。', en: 'Seconds one hop stays in the air, the same on fast and slow lines.' },
        0.1, 1.2, 0.05, 0.45,
    ),
    number(
        'runnerScale', GROUPS.motion,
        { 'zh-CN': '小人尺寸', en: 'Runner size' },
        { 'zh-CN': '小人有多高；调大他只会挤掉一点柱子的地盘，不会顶出画面。', en: 'How tall the runner stands; raising it only costs the pillars a little room.' },
        0.2, 2, 0.05, 1.2,
    ),
    number(
        'arc', GROUPS.motion,
        { 'zh-CN': '跳跃高度', en: 'Hop arc' },
        { 'zh-CN': '腾空时抬多高（格）；0 = 贴地滑过去。', en: 'How high the hop lifts, in cells; 0 slides along the ground.' },
        0, 2.4, 0.05, 1.2,
    ),
    number(
        'trail', GROUPS.look,
        { 'zh-CN': '跳跃轨迹', en: 'Hop trail' },
        { 'zh-CN': '跳过的地方留多清楚的虚线；0 = 轨迹整层收起。', en: 'How visible the trail of past hops is; 0 hides the whole trail.' },
        0, 1, 0.05, 0.5,
    ),
];

/** 缺省值的一份快照：主机没给值（或给了非法值）时按它回落。 */
export const JUMP_DEFAULT_KNOBS = Object.freeze(
    Object.fromEntries(JUMP_SETTINGS_SCHEMA.map((param) => [param.key, param.defaultValue])),
);

/**
 * 每根数字旋钮的 `[min, max]`：面板这一份 schema 就是唯一那份范围。
 *
 * `client.readKnobs` 的夹取从这里取，不再自己抄一遍数——以前两边各写一份，
 * 谁只改了面板，画面就按一个滑杆拖不到的值算，而且不报错，只是某一头没反应。
 */
export const JUMP_KNOB_RANGES = Object.freeze(Object.fromEntries(
    JUMP_SETTINGS_SCHEMA
        .filter((param) => param.type === 'number')
        .map((param) => [param.key, Object.freeze([param.min, param.max])]),
));

/** 把一个外面写进来的值夹回面板范围（键不在 schema 里就原样返回）。 */
export const clampKnobNumber = (key, value) => {
    const range = JUMP_KNOB_RANGES[key];
    return range ? Math.max(range[0], Math.min(range[1], value)) : value;
};
