/**
 * Folia 移植适配层（只在构建副本里，不写回上游）：
 * huayu.ts 原本依赖 Zilux2 的播放器、在线封面与取色模块；这里提供同名的精简替身：
 *  - 播放器状态改由 Folium 客户端通过 setHuayuFoliaPlayerSource 注入（队列 / 当前曲目 / 位置）；
 *  - 点击待播列表通过 setHuayuFoliaPlayAt 交给 Folia 的 playQueueItem；
 *  - 封面取色沿用 Zilux2 coverColorsOfUrl 的纯前端采样/量化算法（与 mods/candy-flight/palette.mjs 同源）；
 *  - onlineArtwork 只回传曲目自带的封面地址，不改写端口 / token。
 * 舞台从不调用 saveHuayuSettings：Folia 客户端总是传入 settings 回调，面板点击「待播」标题也不会写 localStorage。
 */

export interface HuayuFoliaTrack {
  source?: string;
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationMs?: number;
  cover?: string | null;
  playable?: boolean;
}

export interface HuayuFoliaPlayerState {
  positionMs: number;
  playing: boolean;
  index: number;
  queue: Array<HuayuFoliaTrack | undefined>;
  track: HuayuFoliaTrack | null;
}

const EMPTY_STATE: HuayuFoliaPlayerState = {
  positionMs: 0,
  playing: false,
  index: 0,
  queue: [],
  track: null,
};

type Listener = () => void;
const listeners = new Set<Listener>();
let source: () => HuayuFoliaPlayerState = () => EMPTY_STATE;
let playAtHandler: ((index: number) => void) | null = null;

/** Folia 客户端注入：每帧读到的都是同一个快照对象（由宿主在事件里替换）。 */
export function setHuayuFoliaPlayerSource(next: () => HuayuFoliaPlayerState): void {
  source = typeof next === 'function' ? next : () => EMPTY_STATE;
}

/** 队列 / 当前曲目变化后叫醒舞台里原本订阅 Zilux2 播放器的那一个回调。 */
export function notifyHuayuFoliaPlayer(): void {
  for (const listener of Array.from(listeners)) {
    try {
      listener();
    } catch {
      /* 单个订阅者出错不影响其它订阅者 */
    }
  }
}

/** Folia 客户端注入：联系人栏点击一行时切换歌曲。 */
export function setHuayuFoliaPlayAt(handler: ((index: number) => void) | null): void {
  playAtHandler = typeof handler === 'function' ? handler : null;
}

export function onPlayer(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function playerState(): HuayuFoliaPlayerState {
  try {
    const state = source();
    return state && typeof state === 'object' ? state : EMPTY_STATE;
  } catch {
    return EMPTY_STATE;
  }
}

/** huayu.ts 在待播栏里只用到 track 的 id/title/artist/album/cover/durationMs。 */
export function onlineArtwork(track: HuayuFoliaTrack | null | undefined, _width?: number): string {
  return String(track?.cover ?? '');
}

export function playAt(index: number): void {
  try {
    playAtHandler?.(index);
  } catch {
    /* 播放失败由宿主提示，舞台不因此中断 */
  }
}

/* ── 封面主色（与 mods/candy-flight/palette.mjs 相同的纯前端算法） ───────── */

export interface CoverColors {
  dominant: string;
  palette: string[];
}

const CACHE_LIMIT = 12;
const cache = new Map<string, CoverColors | null>();
const inflight = new Map<string, Promise<CoverColors | null>>();

const hexOf = (r: number, g: number, b: number): string => {
  const clamp = (value: number): number => Math.max(0, Math.min(255, Math.round(value)));
  return `#${[r, g, b].map((value) => clamp(value).toString(16).padStart(2, '0')).join('')}`;
};

const quantize = (data: Uint8ClampedArray): CoverColors | null => {
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] ?? 255;
    if (alpha < 128) continue;
    const r = data[index] ?? 0;
    const g = data[index + 1] ?? 0;
    const b = data[index + 2] ?? 0;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // 过暗 / 过亮 / 接近灰的颜色不参与主色统计，避免大面积黑边或白底。
    if (lum < 26 || lum > 232 || max - min < 10) continue;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const found = buckets.get(key);
    if (found) {
      found.count += 1;
      found.r += r;
      found.g += g;
      found.b += b;
    } else {
      buckets.set(key, { count: 1, r, g, b });
    }
  }
  if (buckets.size === 0) return null;
  const sorted = [...buckets.values()].sort((a, b) => b.count - a.count);
  const pickedHex: string[] = [];
  const picked: Array<[number, number, number]> = [];
  for (const bucket of sorted) {
    const r = bucket.r / bucket.count;
    const g = bucket.g / bucket.count;
    const b = bucket.b / bucket.count;
    const tooClose = picked.some(([pr, pg, pb]) => Math.abs(pr - r) + Math.abs(pg - g) + Math.abs(pb - b) < 72);
    if (tooClose) continue;
    picked.push([r, g, b]);
    pickedHex.push(hexOf(r, g, b));
    if (picked.length >= 3) break;
  }
  const dominant = pickedHex[0] ?? '#8a8f9c';
  return { dominant, palette: pickedHex };
};

const sampleImage = (image: HTMLImageElement): Uint8ClampedArray | null => {
  try {
    const size = 40;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, size, size);
    return context.getImageData(0, 0, size, size).data;
  } catch {
    // 跨域且没有 CORS 头的封面会污染 canvas；此时退回主题强调色。
    return null;
  }
};

const loadImage = (url: string): Promise<HTMLImageElement | null> => new Promise((resolve) => {
  const image = new Image();
  image.crossOrigin = 'anonymous';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  image.onload = () => resolve(image);
  image.onerror = () => resolve(null);
  image.src = url;
});

const readPixels = async (url: string): Promise<Uint8ClampedArray | null> => {
  const image = await loadImage(url);
  if (image) {
    const data = sampleImage(image);
    if (data) return data;
  }
  try {
    const response = await fetch(url, { cache: 'force-cache', mode: 'cors' });
    if (!response.ok) return null;
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = 40;
    canvas.height = 40;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) {
      bitmap.close();
      return null;
    }
    context.drawImage(bitmap, 0, 0, 40, 40);
    bitmap.close();
    return context.getImageData(0, 0, 40, 40).data;
  } catch {
    return null;
  }
};

/** 取封面主色；没有封面或采样失败时返回 null，由舞台退回主题强调色。 */
export function coverColorsOfUrl(url: string | null | undefined): Promise<CoverColors | null> {
  if (!url) return Promise.resolve(null);
  const key = `url:${url}`;
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null);
  const running = inflight.get(key);
  if (running) return running;
  const task = (async (): Promise<CoverColors | null> => {
    const data = await readPixels(url);
    const colors = data ? quantize(data) : null;
    cache.set(key, colors);
    while (cache.size > CACHE_LIMIT) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
    return colors;
  })().catch(() => null).finally(() => inflight.delete(key));
  inflight.set(key, task);
  return task;
}
