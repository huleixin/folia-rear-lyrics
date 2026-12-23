/**
 * Moonfall（月落星阶）独立引擎入口（Folium 移植）。
 *
 * 画面完全由 Zilux2 v1.4.0 的 createMoonfallStage 绘制；这里只把宿主容器、字体栈、
 * 设置草稿、歌词/封面/脉冲/时钟接到 stage.update 上。不进行任何网络或存储访问。
 */
import { createMoonfallStage } from './ui/moonfallStage';
import type { MoonfallSettings } from './ui/moonfallSettings';
import type { CoverColors } from './ui/coverColors';
import type { LumiereSongInput } from './ui/lyricStage';

export type MoonfallEngineDraft = MoonfallSettings & { transparentBackground?: boolean };
export type MoonfallLyricLine = LumiereSongInput['lines'][number];

export interface MoonfallEngineOptions {
  /** 与 stage 共用的可变草稿；setSettings 会原地写入，stage 每帧比较签名后重排/重建调色板。 */
  draft: MoonfallEngineDraft;
  /** Folia 完整字体栈；为空时使用上游的备用字族。 */
  fontStack?: string;
  maxDpr?: () => number;
  rearContent?: (width:number,height:number)=>{left:number;top:number;right:number;bottom:number;width:number;height:number}|undefined;
}

/**
 * 挂载上游 stage。root 填满 host，canvas 由 stage 自己创建；默认就是 alpha 画布，
 * 透明模式只是不画天空/背景层并 clearRect，所以运行中切换无需重建 stage。
 */
export function createMoonfallEngine(host: HTMLElement, options: MoonfallEngineOptions) {
  if (!host || !options || !options.draft) throw new Error('moonfall: host and draft are required');
  let fontStack = options.fontStack ?? '';
  const draft = options.draft;
  const stage = createMoonfallStage(draft, {fontStack: () => fontStack, maxDpr: options.maxDpr ?? (() => Infinity), rearContent: options.rearContent});
  const root = stage.root;
  root.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:hidden;';
  const canvas = root.querySelector('canvas');
  if (canvas) {
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab;outline:none;';
  }
  let disposed = false;
  host.appendChild(root);
  try {
    stage.activate();
  } catch (error) {
    stage.dispose();
    throw error;
  }

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    try {
      stage.deactivate();
    } catch {
      /* deactivate is best-effort while tearing down */
    }
    stage.dispose();
  };

  return {
    root,
    canvas,
    needsFrame: () => stage.needsFrame(),
    /** 更换宿主字体栈；替身会通知上游 stage 清空字形测量缓存并重排。 */
    setFont(stack: string) {
      if (!disposed && fontStack !== String(stack ?? '')) { fontStack = String(stack ?? ''); stage.invalidateFonts(); }
    },
    /** 宿主字体加载完成（或主题栈没变但需要重排）时，让 stage 的 fontsChanged 置脏并清缓存。 */
    invalidateFonts() {
      if (!disposed) stage.invalidateFonts();
    },
    /** 原地更新上游设置。stage 以 JSON 签名检测变化，无需重建 canvas。 */
    setSettings(next: MoonfallEngineDraft) {
      if (disposed || !next || typeof next !== 'object') return;
      Object.assign(draft, next);
    },
    update(
      positionMs: number,
      playing: boolean,
      lines: readonly MoonfallLyricLine[] | undefined,
      first: number,
      title: string,
      cover: CoverColors | null = null,
      pulse?: number,
      externalHostTime = false,
    ) {
      if (disposed) return;
      stage.update(positionMs, playing, lines, first, title, cover, pulse, externalHostTime);
    },
    dispose,
  };
}

export type MoonfallEngine = ReturnType<typeof createMoonfallEngine>;
