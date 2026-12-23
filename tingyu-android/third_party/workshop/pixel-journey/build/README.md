# pixel-engine 对应源码（AGPL-3.0）

`../pixel-engine.mjs` 由本目录的源码打包而来，是 Zilux2「像素旅途」歌词效果在 Folia 上的真实渲染实现。
源码来自 **Zilux2 v1.3.18**（KaFuuChino2006/Zilux2，AGPL-3.0-only）的 `web/src/ui/`。许可证全文见模组根目录的 `LICENSE`。

## 这里有哪些文件

| 文件 | 来源 | 说明 |
| --- | --- | --- |
| `pixelEngineEntry.ts` | 本移植新增 | Folium 引擎入口：创建 canvas、管理尺寸/字体、调用 `pixelWorld`，并传 Folia 的透明背景开关；字体初值用 `string | null`（空串也会清掉全局替身）。 |
| `pixelWorld.ts` | 上游，**已修改** | 2D context 改为 `alpha: true`；`draw()` 增加可选的第 6 个参数 `transparent`；关键词色传给平面字模、当前字辉光取关键词色。见下。 |
| `lyricFont.ts` | 上游字体的 Folia 替身 | 由 `setFoliaFontStack(stack)` 接收宿主字体栈，`lyricFontStack()` 把它排在默认字族前；不读写 localStorage。 |
| `pixelSettings.ts` | 上游，未改 | `pixelDefaults`、`journeys`、`acts` 与 15 个参数的范围。 |
| `pixelScore.ts` | 上游，**已修改** | 歌词时间轴、拆句、标题卡、`findRefrains`；合并行时平移 `keywordRanges`，按 note.offset 标 `keywordColor`。 |
| `pixelPrint.ts` | 上游，**已修改** | 像素字模栅格化与四套配色；关键词色生成四态像素渐变字模（缓存 key 含颜色）与 `keywordGlow`。 |
| `pixelLand.ts` | 上游，未改 | 六处像素风景与雨、星、萤火等绘制。 |
| `pixelArt.ts` | 上游，未改 | 像素笔刷与围巾小狐精灵。 |
| `pixelRoute.ts` | 上游，**已修改** | 踩字路线、镜头机位与跟拍；`Step` 带上 `keywordColor`。 |
| `pixelSpace.ts` | 上游，未改 | 3D 体素字与角色。 |
| `pixelCrossing.ts` | 上游，**已修改** | 3D 立体踩字演出与浮岛、碎片；挤出层与正面的 `type.draw` 都传 `step.keywordColor`。 |
| `candyScore.ts` | 上游，未改 | 逐字切分（`syllables`）、缓动与 clamp。 |
| `candyPhrasing.ts` | 上游，未改 | 重复句识别。 |
| `lyricStage.ts` | 上游，节选 | 只保留 `LumiereSongInput` 类型（上游该文件还依赖播放器与 localStorage，不随引擎打包）。 |
| `vite.pixel.config.ts` | 本移植新增 | Vite 8 的库构建配置（入口、输出名、`minify: false`、`publicDir: false`）。 |

上游 `lyricStage.ts` 只被 `pixelWorld.ts` 等以 `import type` 引用（打包时被擦除），因此不进入构建闭包，这里只留类型节选；
完整上游仓库见 <https://github.com/KaFuuChino2006/Zilux2>（v1.3.18）。

## 对上游的修改（最小）

`pixelWorld.ts`：

1. `canvas.getContext('2d', { alpha: false })` → `{ alpha: true }`。默认（非透明）模式仍由 `land.paint` 画满不透明风景，
   画面与上游一致；透明模式才能让 canvas 真正透明。
2. `draw(song, ms, o, pulse, quiet, transparent = false)` 增加可选参数。`transparent` 为真时：
   - 每帧 `clearRect(0, 0, w, h)`，不留残影；
   - 跳过 `land.paint`（风景/天空/雨/萤火/水面等）、`contrast` 暗幕、`magic` 星雨花瓣浪花、`rays` 镜头光芒、`postcard` 标题邮戳、
     `passage` 句间穿行粒子、每字 `burst` 碎片、`act 2` 倒影、围巾小狐与 `scan` 扫描线；
   - 不进入 3D 踩字 `crossing`（其中的浮岛、台座、角色都是场景），改用同一套 `pixelPrint` 字模与 `compose` 排版的平面歌词；
   - 保留真实字模的四态逐字上色、当前字的高亮辉光与下划线、入场/退场散字与位移动画、以及译文；
   - 译文描边从 3px 加到 4px，配合字模自带的墨色阴影，使浅色宿主背景上仍可读。
3. 其余分支、数值、绘制顺序未动。

关键词着色（Folia `wordColors`）的改动：

- `pixelScore.ts`：新增 `KeywordColorRange`；合并 60ms 内的相邻行时把后一行范围整体平移 `prev.text.length + 1`；
  在拆句前用 `keywordColorAt(ranges, note.offset, note.text.length)` 给每个 syllable/word 标 `keywordColor`
  （offset 基准是 trim 后的行文本，与 `syllables` 的 `offset` 一致）。标题行不标色。
- `pixelPrint.ts`：新增 `parseHex/mixRgb/keywordPaint/keywordGlow`。`stamp(text, size, color?)` 在 color 有效时
  另建 4 态渐变调色（未唱/已唱/当前/漫游的明度层次），墨色阴影与 rows 4–5 的 3D 挤出暗色沿用共享墨色；
  `printer.draw(..., kind, color?)` 的缓存 key 变为 `base + ':' + color + ':' + text`。
- `pixelRoute.ts` / `pixelCrossing.ts`：`Step` 增加 `keywordColor`（同词合并时若后一 syllable 带色则覆盖），
  `letter()` 里 3D 挤出与正面 `type.draw` 都把颜色传下去。
- `pixelWorld.ts`：平面路径 `type.draw(..., n.keywordColor)`；当前字 `glow` 用 `keywordGlow(n.keywordColor,'a3')`
  否则回退原来的青/金色辉光。透明与非透明路径共用这段代码，所以都生效。

字体（`pixelEngineEntry.ts`）：`let font: string | null = null`；`setFont('')` 首次也会调用 `setFoliaFontStack('')`，
避免重挂载时沿用旧全局字体栈；`client.mjs` 在引擎就绪时无条件调用 `setFont(fontStack)`。

`lyricFont.ts` 不是上游逐字文件：上游该模块会读写 localStorage 与字体偏好；Folia 的宿主字体通过
`setFoliaFontStack` 传入，字体变化时入口调用 `world.invalidate()` 清掉字模与排版缓存。

## 重新构建

独立构建副本在 `D:\folia\ck\port-build\pixel-work\web`（`src` 是上游 `web/src` 的副本，`ui` 里是上面的改法；
关键词改动在 `pixelScore.ts` / `pixelPrint.ts` / `pixelRoute.ts` / `pixelCrossing.ts` / `pixelWorld.ts`）。
把本目录的 `pixelEngineEntry.ts` 放到 `src/`，其余 `.ts` 放到 `src/ui/`，`vite.pixel.config.ts` 放到 `web/`，
并把 `node_modules` 指向可用的 Vite 安装（本机是 `D:\folia\folia-major\node_modules`），即可重建。

```powershell
node D:\folia\folia-major\node_modules\vite\bin\vite.js build --config vite.pixel.config.ts
# 产物 dist-pixel/pixel-engine.mjs -> 复制为 mods/pixel-journey/vendor/pixel-engine.mjs
```

`vite.pixel.config.ts` 使用 Vite 8 的 `build.lib`（ES、`minify: false`、`publicDir: false`、`target: chrome120`）。
没有动态 import，不需要 `inlineDynamicImports`。Vite 8 在 Windows 上构建成功；上游代码未因打包器或依赖版本做其它修改。
