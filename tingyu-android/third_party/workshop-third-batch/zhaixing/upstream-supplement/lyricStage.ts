import { lyricDominantLang, lyricFontFamilyFor } from './lyricFont';

/** 播放效果标识与历史存档兼容。 */
export type LumiereMode = 'off' | 'pixel' | 'candy' | 'signal' | 'text' | 'room' | 'vinyl' | 'sakura' | 'overlap' | 'wenflash' | 'flow' | 'huayu' | 'zhiye' | 'zhaixing' | 'shijian' | 'poem' | 'pressure' | 'am';

export const LUMIERE_MODES: Array<{ id: LumiereMode; label: string; hint: string }> = [
  { id: 'pixel', label: '像素旅途', hint: '和围巾小狐一起踩过歌词，在落日海港、森林与星河间穿行。' },
  { id: 'candy', label: '糖果飞行', hint: '糖衣字逐词弹出，镜头在分层画面间穿越、下落与翻转，可跟随封面配色。' },
  { id: 'signal', label: '失真频道', hint: '歌词在弧面电视上接力点亮，镜头绕到背面站台时，整句汇入主屏。' },
  { id: 'flow', label: '拼合', hint: '按句分镜排版、镜头连续推移，歌词逐字入场；网点几何底纹配反色大字，强节奏的歌最带感' },
  { id: 'wenflash', label: '文闪', hint: '逐字落位，旧句停留后散开' },
  { id: 'overlap', label: '重合', hint: '逐字运镜，上一句留在画面中，隔一句再退出' },
  { id: 'off', label: '默认', hint: '默认歌词页：不叠加播放效果' },
  { id: 'text', label: '纯字', hint: '发光大字、关键字自动染色、逐字点亮；到「文字设置」里还能加背景光柱与雾' },
  { id: 'room', label: '房间', hint: '薄荷绿纵深 + 长条地毯：每句歌词拆成词散落在前方空间里，镜头跟着正在唱的那句推进；到「快捷设置 → 房间设置」可细调歌词风格、颜色与离散度' },
  { id: 'sakura', label: '樱川放映局', hint: '让歌词亮在樱川旧町的招牌上。可切换影院、河岸和书屋，调节镜头远近与昼夜光影。' },
  { id: 'vinyl', label: '唱片', hint: '暖褐聆听室 + 33⅓ 转黑胶 + 黄铜唱臂：歌词压在唱片下方逐词点亮，暂停时唱片渐停、唱臂抬起；到「快捷设置 → 唱片设置」可细调盘面、唱臂与歌词样式' },
  { id: 'huayu', label: '话语', hint: '把每句歌词拆成聊天气泡，镜头跟着当前句推进，背景随封面染色；到「快捷设置 → 话语设置」可调气泡、字体与运镜' },
  { id: 'am', label: 'AM样式', hint: '仿 Apple Music：左侧大封面、左对齐大字歌词、当前行弹簧放大、上下句虚化；逐词擦亮，当前词轻微上浮' },
  { id: 'zhiye', label: '零散', hint: '零散：整页散着歌词里的字，各有字体与飘移速度；唱到哪一句，这句要用的字就从散字里被找出来飞到一起拼成整句，唱完再散开' },
  { id: 'zhaixing', label: '摘星', hint: '从银心涌出的星尘沿旋臂聚成歌词。拖动环视，滚轮缩放，右键拖动平移，双击复位。' },
];

const STORE_KEY = 'zilux2.lumiere';

// 歌词页每帧都会问一次当前效果；localStorage 是同步 IPC，200Hz 下等于每秒 200 次。
// 这里缓存一份，只有 setLumiereMode 或其它窗口的 storage 事件才失效。
let cachedLumiereMode: LumiereMode | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORE_KEY) cachedLumiereMode = null;
  });
}

/** 直播输出在另一个窗口/浏览器来源写入了共享设置；丢弃本窗口的缓存，下一次读取以存储为准。 */
export function reloadLumiereMode(): void {
  cachedLumiereMode = null;
}

/** 当前播放效果（只在歌词页生效）。已删掉的「几何 / PV / 绘光 / 光场」存档统一回落到「关闭」。 */
export function lumiereMode(): LumiereMode {
  if (cachedLumiereMode !== null) return cachedLumiereMode;
  let mode: LumiereMode = 'off';
  try {
    const raw = localStorage.getItem(STORE_KEY);
    // 「房间」「唱片」是后加的整页场景；「几何」「PV」已删除；「光场」已删除不再复活；
    // 「绘光」被「纯字」取代，存档直接落到纯字。
    if (raw === 'pixel' || raw === 'candy' || raw === 'signal') mode = raw;
    else if (raw === 'room') mode = 'room';
    else if (raw === 'sakura') mode = 'sakura';
    else if (raw === 'vinyl') mode = 'vinyl';
    else if (raw === 'flow' || raw === 'overlap' || raw === 'wenflash' || raw === 'huayu' || raw === 'am') mode = raw;
    // 「零散」存档要能读回来，不能落到别的档。
    else if (raw === 'zhiye') mode = 'zhiye';
    // 「时之狭间」已从当前版本下线，旧存档回落到纯字。
    // 「维度裂变」「万象」「文字 PV」已删除，旧存档回落到关闭。
    else if (raw === 'zhaixing') mode = raw;
    // 「月相」已从当前版本移除，旧存档回落到关闭。
    else if (raw === 'moon') mode = 'off';
    else if (raw === 'dimension' || raw === 'wanxiang' || raw === 'typepv' || raw === 'textbeta') mode = 'off';
    else if (raw === 'shijian') mode = 'text';
    // 声压 / 长镜流诗已从当前版本移除，旧存档统一回落到关闭。
    else if (raw === 'poem' || raw === 'pressure') mode = 'off';
    else if (raw === 'off' || raw === 'lightfield') mode = 'off';
    else if (raw === 'geo' || raw === 'pv' || raw === 'collage' || raw === 'heartfelt') mode = 'off';
    else if (raw) mode = 'text';
  } catch {
    // localStorage 不可用时按默认处理
  }
  cachedLumiereMode = mode;
  return mode;
}

export function setLumiereMode(mode: LumiereMode): void {
  cachedLumiereMode = mode;
  try {
    if (mode === 'off') localStorage.removeItem(STORE_KEY);
    else localStorage.setItem(STORE_KEY, mode);
  } catch {
    // 忽略存储失败
  }
}

export interface LumiereSongInput {
  trackKey: string;
  title: string;
  artist: string;
  album: string;
  /** 专辑封面地址（唱片档把它印在中心贴纸上；纯字/房间档可忽略）。 */
  coverUrl?: string;
  durationMs: number;
  lyricOffsetMs: number;
  lines: ReadonlyArray<{
    timeMs: number;
    durationMs: number;
    text: string;
    translation: string;
    words: ReadonlyArray<{ text: string; startMs: number; endMs: number; spaceBefore?: boolean }>;
    /**
     * 拆句产生的段落才带这几个字段（原始歌词行没有）：
     * 段所属原句的时间、字符区间 [from,to)、第几段/共几段。
     * 时间轴靠它给同一原句的几段上同一组底色、并支持 Alt 点轨道加/删断点。
     */
    segOriginMs?: number;
    segFrom?: number;
    segTo?: number;
    segIndex?: number;
    segTotal?: number;
  }>;
}

export interface StageTheme {
  name: string;
  backgroundColor: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  fontFamily?: string;
  fontFamilyStack?: string[];
  fontWeight?: number;
  fontStyle: 'sans' | 'serif' | 'mono';
  animationIntensity: 'calm' | 'normal' | 'chaotic';
}

export interface LumiereStage {
  readonly root: HTMLDivElement;
  setMode(mode: LumiereMode): void;
  setSong(song: LumiereSongInput | null): void;
  setTheme(theme: StageTheme, palette?: string[] | null): void;
  activate(): void;
  deactivate(): void;
  pulse(): void;
  applyTextSettings(): void;
  dispose(): void;
}

export const DEFAULT_LYRIC_THEME: StageTheme = {
  name: 'Zilux 绘光',
  backgroundColor: '#09090b',
  primaryColor: '#f6f2ea',
  accentColor: '#e6c184',
  secondaryColor: '#8f939b',
  fontStyle: 'sans',
  animationIntensity: 'normal',
};

export function lumiereThemeForCover(mode: 'solid' | 'cover' | 'gradient', palette: string[] | null, text = ''): StageTheme {
  const font = lyricFontFamilyFor(lyricDominantLang(text));
  const base = font ? { ...DEFAULT_LYRIC_THEME, fontFamily: font } : DEFAULT_LYRIC_THEME;
  if (mode === 'solid' || !palette?.length) return base;
  const gradient = mode === 'gradient';
  const primary = palette[gradient ? Math.floor(palette.length / 2) : 1] ?? palette[0];
  return {
    ...base,
    name: gradient ? 'Zilux 封面渐变' : 'Zilux 封面色',
    accentColor: palette[0],
    primaryColor: primary,
    secondaryColor: palette[gradient ? palette.length - 1 : 2] ?? primary,
  };
}

// Preview sheets read through the active lyrics page without importing its other renderers.
let preview: {song:()=>LumiereSongInput|null; theme:()=>StageTheme} | null = null;

export function setPreviewSource(source:typeof preview) {
  preview = source;
}

export function lyricPreviewSong() {
  return preview?.song() ?? null;
}

export function currentStageTheme() {
  return preview?.theme() ?? DEFAULT_LYRIC_THEME;
}
