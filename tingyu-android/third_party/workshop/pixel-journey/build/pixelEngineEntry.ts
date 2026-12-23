/**
 * 像素旅途独立引擎入口（Folium 移植）。
 * 风景、歌词字模、逐字演出全部来自 Zilux2 的 pixelWorld / pixelScore / pixelPrint；
 * 这里只管理 canvas、尺寸、字体和逐帧输入，并转交 Folia 的透明背景开关。
 */
import { pixelWorld } from './ui/pixelWorld';
import { acts, journeys, pixelDefaults, type PixelOptions } from './ui/pixelSettings';
import { setFoliaFontStack } from './ui/lyricFont';
import type { LumiereSongInput } from './ui/lyricStage';

export const catalog = { pixelDefaults, journeys, acts };

export function createPixelEngine(host: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none;';
  host.appendChild(canvas);
  let world: ReturnType<typeof pixelWorld>;
  try {
    world = pixelWorld(canvas);
  } catch (error) {
    canvas.remove();
    throw error;
  }
  // `null` (not '') so the first setFont('') still clears the module-wide Folia
  // font stub; otherwise a remount with no host font would keep the previous
  // mount's font stack, and the first non-empty stack was skipped as "unchanged".
  let font: string | null = null;
  let disposed = false;

  return {
    canvas,
    /** 只记录宽高比；像素画布的真实分辨率按 detail（240 / 288 / 360）在 draw 里决定。 */
    resize(width: number, height: number) {
      if (disposed) return;
      world.resize(Math.max(1, width), Math.max(1, height));
    },
    /** 宿主字体栈叠在 Zilux2 默认字族前，并清掉按字族缓存的字模与排版。 */
    setFont(stack: string) {
      if (disposed || stack === font) return;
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
      options: PixelOptions,
      pulse = 0,
      quiet = false,
      transparent = false,
      rearFit?: {left:number;top:number;width:number;height:number},
    ) {
      if (disposed || !song) return;
      // Tingyu: independent front and rear share this module; apply each world font synchronously.
      setFoliaFontStack(font ?? "");
      world.draw(song, ms, options, pulse, quiet, transparent, rearFit);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      world.dispose();
      canvas.remove();
    },
  };
}

export type PixelEngine = ReturnType<typeof createPixelEngine>;
