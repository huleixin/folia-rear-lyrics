/**
 * 摘星独立引擎入口（Folium 移植）。
 * 画面由 Zilux2 的 createGalaxy 绘制；这里只管理 canvas、尺寸、字体和逐帧输入。
 */
import { createGalaxy } from './ui/zhaixingGalaxy';
import { controls, defaults, spectra, type GalaxySettings } from './ui/zhaixingSettings';
import { setFoliaFontStack, setTingyuFontWeight } from './ui/lyricFont';
import type { LumiereSongInput } from './ui/lyricStage';
import type { CoverColors } from './ui/coverColors';

export const catalog = { spectra, defaults, controls };

export interface ZhaixingEngineOptions {
  compact?: boolean;
  onContextLost?: (error: Error) => void;
}

export function createZhaixingEngine(host: HTMLElement, options: ZhaixingEngineOptions = {}) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;cursor:grab;';
  host.appendChild(canvas);
  let world: ReturnType<typeof createGalaxy>;
  try {
    world = createGalaxy(canvas, Boolean(options.compact));
  } catch (error) {
    canvas.remove();
    throw error;
  }
  const onLost = (event: Event) => {
    event.preventDefault();
    options.onContextLost?.(new Error('WebGL context lost'));
  };
  canvas.addEventListener('webglcontextlost', onLost);
  let font: string | null = null;
  let disposed = false;

  return {
    canvas,
    resize(width: number, height: number, dpr = 1, reading?: {left:number;top:number;width:number;height:number}) {
      if (disposed) return;
      world.resize(Math.max(1, width), Math.max(1, height), Math.max(1, dpr), reading);
    },
    setFont(stack: string, weight=500) {
      if (disposed) return;
      setTingyuFontWeight(weight);
      font = stack;
      setFoliaFontStack(stack);
      world.invalidate();
    },
    invalidate() {
      if (!disposed) world.invalidate();
    },
    draw(
      song: LumiereSongInput | null,
      ms: number,
      time: number,
      dt: number,
      settings: GalaxySettings,
      colors: CoverColors | null,
      quiet: boolean,
      paused: boolean,
    ) {
      if (disposed) return;
      world.render(time, dt, settings, song, ms, quiet, colors, paused);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      canvas.removeEventListener('webglcontextlost', onLost);
      world.dispose();
      canvas.remove();
    },
  };
}

export type ZhaixingEngine = ReturnType<typeof createZhaixingEngine>;
