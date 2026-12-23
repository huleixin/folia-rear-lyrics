/**
 * Folium 构建用的歌词字体替身（替换 Zilux2 的 lyricFont.ts）。
 *
 * 只接受 Folia 宿主传来的完整字体栈，不读取 Zilux2 的字体偏好、不碰浏览器存储，
 * 也不随包携带任何字体文件。宿主栈为空时，moonfallStage 才会使用 upstream 的 fonts[...] 后备字族。
 * setFoliaFontStack 会通知监听者，让上游 stage 的 fontsChanged 把字形缓存清掉并重排。
 */
type LyricFontListener = (family: string, fonts: Record<string, string>) => void;

const listeners = new Set<LyricFontListener>();
let foliaStack = '';

function notify(): void {
  for (const listener of [...listeners]) {
    try {
      listener(foliaStack, {});
    } catch (error) {
      console.warn('[moonfall] lyric font listener failed', error);
    }
  }
}

export function setFoliaFontStack(stack: string): void {
  const next = typeof stack === 'string' ? stack.trim() : '';
  if (next === foliaStack) return;
  foliaStack = next;
  notify();
}

/** Let the host ask the stage to remeasure even when the stack string itself did not change. */
export function invalidateLyricFont(): void {
  notify();
}

export function onLyricFont(listener: LyricFontListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 宿主栈非空时只用宿主栈；为空才回退到上游根据「备用字体」选出的字族。 */
export function lyricFontStack(fallback: string, _text?: string, _mode?: string): string {
  return foliaStack || fallback;
}

export function lyricFontStackOf(family: string, fallback: string): string {
  return family ? `"${family.replace(/["\\]/g, '\\$&')}", ${fallback}` : fallback;
}

export function lyricFontFamily(): string {
  return '';
}

export function lyricDominantLang(_text: string): '' {
  return '';
}
