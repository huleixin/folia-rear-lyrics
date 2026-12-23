/**
 * 上游 `web/src/ui/lyricStage.ts` 中 `LumiereSongInput` 的类型节选（仅类型，不参与运行时代码）。
 * 引擎源码只用 `import type` 引用这个类型；完整 lyricStage.ts 依赖播放器、localStorage 等，不随引擎打包。
 */
export interface LumiereSongInput {
  trackKey: string;
  title: string;
  artist: string;
  album: string;
  coverUrl?: string;
  durationMs: number;
  lyricOffsetMs: number;
  lines: ReadonlyArray<{
    timeMs: number;
    durationMs: number;
    text: string;
    translation: string;
    words: ReadonlyArray<{ text: string; startMs: number; endMs: number; spaceBefore?: boolean }>;
    segOriginMs?: number;
    segFrom?: number;
    segTo?: number;
    segIndex?: number;
    segTotal?: number;
  }>;
}
