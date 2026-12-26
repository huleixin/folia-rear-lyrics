export let tingyuFontWeight=500;
export function setTingyuFontWeight(value:number):void { tingyuFontWeight=Number.isFinite(value)?Math.max(100,Math.min(900,value)):500; }
/** Folium 构建用的最小歌词字体替身：宿主传入完整字体栈，引擎只负责排在最前面。 */
let foliaStack = '';

export function setFoliaFontStack(stack: string): void {
  foliaStack = typeof stack === 'string' ? stack.trim() : '';
}

export function lyricFontStack(fallback: string, _text?: string, _mode?: string): string {
  return foliaStack ? `${foliaStack}, ${fallback}` : fallback;
}

export function lyricFontStackOf(family: string, fallback: string): string {
  return family ? `"${family.replace(/["\\]/g, '\\$&')}", ${fallback}` : fallback;
}

export function lyricFontFamily(): string {
  return '';
}

export function lyricDominantLang(_text: string): string {
  return '';
}
