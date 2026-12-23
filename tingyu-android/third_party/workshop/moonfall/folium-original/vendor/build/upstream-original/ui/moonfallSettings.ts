export const moonfallKey = 'zilux2.moonfall.settings';
export const moonfallEvent = 'zilux2:moonfall-settings';
export const palettes = [
  ['月金', '255,211,108', '255,243,190', '#01041b', '24,61,150'],
  ['冰蓝', '115,211,255', '228,250,255', '#020e1b', '4,92,124'],
  ['蔷薇', '255,151,177', '255,231,209', '#16081c', '98,37,112'],
  ['翡翠', '89,228,192', '230,255,201', '#011514', '9,95,87'],
] as const;

// Label, initial value, minimum, maximum, step, displayed unit.
export const sliders = {
  descent: ['移动速度', 60, 0, 140, 5, '%'],
  roll: ['镜头旋转', 0, -8, 8, 0.5, '°/秒'],
  zoom: ['镜头远近', 100, 72, 140, 2, '%'],
  tilt: ['俯视偏角', 0, -14, 14, 1, '°'],
  eccentricity: ['绕轴半径', 0, 0, 100, 5, '%'],
  sweep: ['绕轴速度', 45, 0, 150, 5, '%'],
  sway: ['左右摇摆', 0, 0, 100, 5, '%'],
  bank: ['侧倾起伏', 0, 0, 100, 5, '%'],
  breath: ['推拉幅度', 0, 0, 100, 5, '%'],
  spin: ['阶梯旋转', 4, -10, 10, 0.5, '°/秒'],
  rise: ['阶梯起伏', 65, 0, 100, 5, '%'],
  width: ['阶梯宽度', 100, 65, 140, 5, '%'],
  speed: ['波浪速度', 100, 0, 200, 5, '%'],
  strength: ['波峰亮度', 95, 0, 160, 5, '%'],
  breadth: ['光带宽度', 95, 25, 180, 5, '%'],
  spacing: ['波峰间距', 105, 55, 180, 5, '%'],
  base: ['阶梯底光', 52, 10, 100, 2, '%'],
  line: ['金线粗细', 90, 40, 160, 5, '%'],
  threads: ['交织光丝', 70, 0, 130, 5, '%'],
  runners: ['沿线流光', 75, 0, 100, 5, '%'],
  runnerSpeed: ['流光速度', 85, 0, 180, 5, '%'],
  fontSize: ['歌词大小', 100, 65, 135, 5, '%'],
  letterGap: ['字距', 100, 0, 200, 5, '%'],
  inset: ['距内沿', 100, 30, 170, 5, '%'],
  arc: ['弧线跨度', 100, 65, 125, 5, '%'],
  highlight: ['唱词辉光', 80, 0, 150, 5, '%'],
  contrast: ['文字衬光', 90, 0, 100, 5, '%'],
  slide: ['沿环滑行幅度', 100, 0, 150, 5, '%'],
  entrance: ['滑入时间', 780, 100, 1500, 20, ' ms'],
  exit: ['滑出时间', 840, 100, 1500, 20, ' ms'],
  moonSize: ['主月亮大小', 75, 35, 150, 5, '%'],
  orbitRadius: ['公转半径', 100, 0, 140, 5, '%'],
  moonPhase: ['初始月相', 125, 0, 360, 5, '°'],
  lunarSpeed: ['月相变化速度', 80, 0, 200, 5, '%'],
  moonOrbit: ['月亮公转速度', 45, 0, 170, 5, '%'],
  moonHalo: ['月晕亮度', 75, 0, 150, 5, '%'],
  smallSize: ['小月相大小', 100, 45, 160, 5, '%'],
  smallSpeed: ['小月相变化速度', 90, 0, 180, 5, '%'],
  stars: ['星空密度', 75, 0, 100, 5, '%'],
  dust: ['星尘密度', 55, 0, 100, 5, '%'],
  bloom: ['整体辉光', 80, 0, 150, 5, '%'],
  sky: ['背景亮度', 100, 10, 150, 5, '%'],
  aurora: ['极光帷幕', 65, 0, 150, 5, '%'],
  astrolabe: ['星盘亮度', 75, 0, 150, 5, '%'],
  echo: ['光环强度', 80, 0, 150, 5, '%'],
  sparks: ['逐字星火', 75, 0, 150, 5, '%'],
  bass: ['低频律动', 65, 0, 150, 5, '%'],
} as const;
export const choices = {
  quality: ['渲染质量', 1, ['省电', '均衡', '精细']],
  camera: ['镜头模式', 0, ['平稳移动', '固定镜头', '自由运镜']],
  travelDirection: ['移动方向', 0, ['向前推进', '向后拉远']],
  intro: ['开场穿入', 0, ['关闭', '开启']],
  showLyrics: ['显示歌词', 1, ['关闭', '开启']],
  ocean: ['星海光影', 1, ['关闭', '开启']],
  showEcho: ['换句光环', 1, ['关闭', '开启']],
  showAstrolabe: ['中心星盘', 1, ['关闭', '开启']],
  waveDirection: ['光浪方向', 0, ['向下', '向上']],
  mainMoon: ['主月亮', 1, ['关闭', '开启']],
  satellites: ['月亮星轨', 1, ['关闭', '开启']],
  smallMoons: ['外圈小月相', 1, ['关闭', '开启']],
  followCover: ['配色方式', 1, ['固定配色', '跟随封面']],
  palette: ['场景配色', 0, palettes.map((p) => p[0])],
  arcSide: ['歌词沿边位置', 0, ['自动选弧', '上弧', '下弧']],
  font: ['备用字体', 1, ['宋体', '黑体', '楷体']],
  lyricColor: ['歌词颜色', 0, ['月白', '雾紫', '珊瑚', '跟随场景']],
  lyricWave: ['唱词光浪', 1, ['关闭', '开启']],
  rail: ['双线扶手', 1, ['关闭', '开启']],
  decor: ['边角星盘', 1, ['关闭', '开启']],
  constellation: ['星座连线', 1, ['关闭', '开启']],
} as const;
export type MoonfallSettings = Record<keyof typeof sliders | keyof typeof choices, number>;
const fields = { ...sliders, ...choices };
export const defaults = Object.fromEntries(
  Object.entries(fields).map(([key, row]) => [key, row[1]]),
) as MoonfallSettings;
export function readMoonfallSettings(): MoonfallSettings {
  const out = { ...defaults };
  try {
    const data = JSON.parse(localStorage.getItem(moonfallKey) || '{}');
    for (const k of Object.keys(fields) as (keyof MoonfallSettings)[]) {
      if (!Number.isFinite(data[k])) continue;
      const row = fields[k];
      if (typeof row[2] === 'number') out[k] = Math.max(row[2], Math.min(row[3]!, data[k]));
      else if (Number.isInteger(data[k]) && data[k] >= 0 && data[k] < row[2].length) out[k] = data[k];
    }
  } catch {
    /* Invalid or unavailable storage uses defaults. */
  }
  return out;
}
export function saveMoonfallSettings(draft: MoonfallSettings) {
  try {
    localStorage.setItem(moonfallKey, JSON.stringify(draft));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event(moonfallEvent));
  return true;
}
