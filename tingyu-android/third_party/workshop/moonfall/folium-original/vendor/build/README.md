# Moonfall Folium 重建说明（AGPL 对应源码）

本目录是 `vendor/moonfall-engine.mjs` 的完整可重建源码与上游 patch。

- 上游：**Zilux2 v1.4.0**（release `89dd6d5`；本构建 checkout `68af6449b5550629dbccd9e124009f2ace15d4a9`）
- 引擎：**真实上游 `createMoonfallStage`**（`web/src/ui/moonfallStage.ts`），不是仿写；纯 Canvas2D，无 Three/WebGL。
- 产物：`vendor/moonfall-engine.mjs`，101,906 bytes，SHA-256 `3235f0fd99d09eafdc99fc6797b15f1d6bd4caef463797cad37465f67ed6872`。

## 目录

```
vendor/build/
  src/moonfallEngineEntry.ts        Folium 入口（调用 createMoonfallStage；字体、设置草稿、onError 等）
  src/ui/moonfallStage.ts           修改后的上游 stage
  src/ui/moonfallScore.ts           修改后的上游评分/分行（携带关键词颜色）
  src/ui/moonfallSettings.ts        修改后的上游设置模块（仅类型 + 不再碰浏览器存储）
  src/ui/lyricFont.ts               Folia 字体替身（整文件替换上游）
  src/ui/moonfallCamera.ts          上游原件（未修改）
  src/ui/moonfallPalette.ts         上游原件（未修改）
  upstream-original/ui/*.ts         修改前的 4 个上游文件（原始 `lyricFont.ts` 等）
  patches/moonfall-folia.patch      从上游到本构建的统一 diff（`-p1`，相对 Zilux2 仓库根）
  vite.moonfall.config.ts           Vite 8 库模式配置，minify:false、ESM、chrome120
  tsconfig.json                     上游 web tsconfig
  package.json                      仅构建时 Vite 依赖
```

`src/` 只包含 bundle 的运行时依赖图；`lyricStage.ts` / `coverColors.ts` 在上游只是 `import type`，构建时被 esbuild 擦除，因此没有带入（也不带 `localStorage` 路径）。若要直接运行 `tsc --noEmit`，请在完整 Zilux2 `web/` 树上使用这些文件。

## 相对上游的修改

上游原件全部在 `upstream-original/ui/`，统一 diff 在 `patches/moonfall-folia.patch`。

1. **`moonfallSettings.ts`**
   - `MoonfallSettings` 增加可选 `transparentBackground?: boolean`（Folia 扩展；上游调用方可省略）。
   - `readMoonfallSettings()` 改为返回 `defaults` 的副本，`saveMoonfallSettings()` 返回 `false`；不再引用浏览器存储，也不广播 Zilux2 私有事件。这样 `createMoonfallStage(draft)` 所带入的代码里 **`localStorage` / `sessionStorage` 出现次数为 0**（对 bundle 做过字节扫描）。Folia 的设置完全走宿主 schema。
   - 47 个 `sliders`、21 个 `choices`、4 个 `palettes` 与 `defaults` 未改。
2. **`lyricFont.ts`**（整文件替换）
   - 导出 `setFoliaFontStack(stack)`、`invalidateLyricFont()`、`onLyricFont(listener)`、`lyricFontStack(fallback, …)`。
   - 宿主栈非空时 `lyricFontStack` 只返回宿主完整字体栈；宿主栈为空才回退到上游 `fonts[settings.font]`。不读取 Zilux2 字体偏好、不碰浏览器存储、不携带字体文件。
   - `setFoliaFontStack` / `invalidateLyricFont` 通知监听者，让上游 `fontsChanged` 置 dirty、清空字形测量/挂载/星火取样缓存并重排。
   - `moonfallStage.ts` 的 `strokePoints` 也用 `lyricFontStack(...)`（星火采样不再偷偷用备用字族）；dirty 时同时清 `samplesByGlyph`。
3. **`moonfallScore.ts`**
   - `Phrase` 增加 `colors?: (string|null)[]`（与 `text` 的码点对齐）。
   - 新增 `keywordColors(rawText, text, ranges)`：把 Folia 相对原始 `fullText` 的 UTF-16 `keywordRanges` 映射到 trim/分页/合并后的每个字形；原有时序、分行、合并逻辑不变。
4. **`moonfallStage.ts`**
   - `getContext('2d', { alpha: true })`（原来 `alpha:false`）。常规模式仍先画不透明天空，所以画面与上游一致。
   - **透明模式**：每帧 `clearRect` 整个 surface；跳过整屏天空/纹理/渐变、星云光晕、背景压暗/提亮、极光、星空/星座、前景装饰、深空星盘、全部阶梯踏板（连同 `rail` 双线扶手、`threads` 光丝、`runners` 流光）、主月亮/星月、飘落星尘；只保留 `inscription()` 的歌词层（内嵌的固定沿环细光、逐字点亮、唱词光浪/辉光、折叠光迹、逐字星火爆发等），继续经 `light` 画布和 bloom 合成。运行中切换无需重建 stage。
   - **透明模式可读性**：歌词每个字形先画一圈深色圆角描边（`lineWidth = max(1.5, px*0.13)`、深色软阴影），再画正常亮字；不是整屏滤镜，浅色/彩色/深色 Folia 背景都能读。
   - **关键词着色**：`inscription()` 读取 `cue.colors[i]`；命中的字形使用以宿主颜色为主的亮→本色→暗渐变，阴影色也换成该颜色；仍叠加原有的逐字 `rise`、波峰、glint 和进出场。非命中字形保持原 `pearl/tint` 渐变。CJK 短语、拉丁整词、长词优先由 `wordcolors.mjs` 计算。
   - 透明模式下与保留层相关的参数照常生效（字体、字号、弧线、辉光、滑行、星火、`ocean`/`bloom`/`lyricColor` 等）；只作用于被隐藏背景层的参数视觉上无效（完整清单见模组 README 的透明取舍）。
5. **入口 `src/moonfallEngineEntry.ts`**
   - `createMoonfallEngine(host, { draft, fontStack })`：设置初始字体栈 → `createMoonfallStage(draft)` → 把 root 填满 host、canvas 铺满并设 `aria-hidden`、激活 stage。
   - `setFont(stack)` → 字体替身；`invalidateFonts()` → 强制重排；`setSettings(next)` 原地 `Object.assign` 到与 stage 共享的 draft（stage 用 JSON 签名检测变化，所以不重建 stage）；`update(...)` 直接转 `stage.update`；`dispose()` 调 `stage.deactivate()` + `stage.dispose()`。
   - **没有**其它文件、依赖、全局变量或存储访问；bundle 100% 来源于本目录 `src/`。

### 未修改的上游 bug / 说明

- 本移植没有发现必须修改的上游行为 bug。`createFlight` 场景仍和上游一样停用（`cameraPath = createDescent`），因此 `stairsOnly` 路径是唯一运行路径；透明模式在 `createFlight` 分支也加了同样的门控，但该分支当前不可达、未做画面验证。
- 上游 `strokePoints` 使用 `font`（备用字族）；为保证「宿主栈优先」我们改为 `lyricFontStack(font, ch, 'moonfall')`，属于移植适配而非 bug 修复。
- 上游 `moonfallScore.split` 的偏移按码点与 UTF-16 长度混用；本修改沿用其计算，只把颜色数组按同一 offset 切片，不改变上游分行。

## 重建步骤（Windows / Node 24，已在本地验证）

1. 准备一份 Zilux2 v1.4.0 的 `web/` 源码副本（例如 `D:\folia\ck\port-build\moonfall-work\web`，由 `Zilux2\web\src` 全量复制）。
2. 用本目录覆盖：
   - `src/ui/{moonfallStage,moonfallScore,moonfallSettings,lyricFont,moonfallCamera,moonfallPalette}.ts`
   - `src/moonfallEngineEntry.ts`
   - `vite.moonfall.config.ts`
3. 给 `web/node_modules` 指向 Folia 的依赖（本机 `D:\folia\folia-major\node_modules`，含 Vite 8.4.2），或 `npm i` 安装 Vite 8。
4. 在 `web/` 下构建：

```powershell
node D:\folia\folia-major\node_modules\vite\bin\vite.js build --config vite.moonfall.config.ts
# 产物: web/dist-moonfall/moonfall-engine.mjs
Copy-Item web\dist-moonfall\moonfall-engine.mjs ..\..\folia-major\mods\moonfall\vendor\moonfall-engine.mjs -Force
```

Vite 8 会提示 `inlineDynamicImports` 已弃用（建议 `codeSplitting:false`）；当前配置仍能正确产出单一 ESM，警告不影响产物。也可以直接对完整 Zilux2 仓库应用 patch：

```powershell
git -C D:\path\to\Zilux2 apply D:\path\to\vendor\build\patches\moonfall-folia.patch
# 再把 src/moonfallEngineEntry.ts 与 vite.moonfall.config.ts 复制到 web/
```

（patch 路径以 `web/` 开头，适用于 Zilux2 仓库根；`lyricFont.ts` 是整文件替换，patch 中为删除重写。）

## 产物审计（本机）

- `vendor/moonfall-engine.mjs`：101,906 bytes；`createMoonfallStage`、`moonfallScore`、`keywordRgb`、`transparentBackground`、`invalidateFonts` 均在。
- `localStorage` / `sessionStorage`：**0** 次；`.woff*` / `.ttf` / `.otf` / `data:font`：**0** 次；无 `fetch(` 调用。
- 只调用 `createMoonfallStage(draft)` 真实绘制；`transparentBackground` 由 stage 内 `frame()`/`drawStairs()` 生效，不是外层 CSS 假透明。
