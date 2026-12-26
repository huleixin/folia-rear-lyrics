# 话语引擎构建源码（AGPL-3.0 对应源码）

`../huayu-engine.mjs` 是这里的源码用 Vite 8 打包出的真实引擎（未压缩，target chrome120）。上游为
KaFuuChino2006/Zilux2 **v1.3.18**（AGPL-3.0，见模组根目录 `LICENSE`）；本目录只放 Folia 移植相关的源与补丁。

## 文件

| 文件 | 来源 | 说明 |
|---|---|---|
| `src/huayuEngineEntry.ts` | 新增 | 引擎入口：导出 `createHuayuStage`、上游 catalog / defaults / `normalizeHuayuSettings`、Folia 适配层注入函数 |
| `src/ui/huayuFoliaAdapter.ts` | 新增 | Folia 适配替身：播放器状态 / `playAt` / `onlineArtwork` / `coverColorsOfUrl`（Zilux2 `coverColors.ts` 纯前端算法） |
| `src/ui/huayu.ts` | 修改 | 上游真实舞台（30 形状、逐字跟唱、引用、撤回、拆句、会话栏、输入条、镜头、动效）。改动见 `huayu.ts.patch` |
| `src/ui/huayuSettings.ts` | 修改 | 上游设置默认值 / normalize；去掉 `localStorage` 读取/写入，模块加载不再访问宿主存储，并导出 `normalizeHuayuSettings`，见 `huayuSettings.ts.patch` |
| `src/ui/huayuMessageMotifs.ts` | 原样 | 上游消息线条 / 图案绘制（30 种形状中线条类） |
| `src/ui/lyricFont.ts` | 移植工作区的 Folia 替身 | 上游 `lyricFont.ts` 的替身：`setFoliaFontStack` / `lyricFontStack`；见 `lyricFont.ts.patch` |
| `vite.huayu.config.ts` | 新增 | `lib es`、`inlineDynamicImports`、`minify:false`、`publicDir:false`、`outDir:../dist-huayu`、target chrome120 |
| `package.json` / `tsconfig.json` | 上游副本 | 与 Zilux2 `web/` 一致（仅作构建环境参考；依赖用 `folia-major/node_modules`） |

`*.patch` 是相对 `D:\folia\ck\Zilux2\web\src\ui\` 原文件的统一 diff（供审阅；中文按 UTF-8 保存）。

## 对上游的全部改动（为什么）

1. **导入改向**：`player` / `online/artwork` / `coverColors` 三个依赖换成 `huayuFoliaAdapter` 的同名函数
   （Folia 没有 Zilux2 的播放器桥；封面取色不经过 Zilux2 宿主代理）。
2. **`HuayuStageOptions`** 增加 `text`（文案本地化）、`manual`（不自己起 rAF，由 Folia 客户端每帧 `render(now)`）、
   `onHideContacts`（「待播」标题收起回调）；`HuayuStage` 增加 `render(now?)`；`activate()` 在 `manual` 时不再调度
   rAF；`renderFrame(at?)` 接受宿主给的时间戳与 `now`。
3. **舞台里硬编码中文** 改走 `T('…')`：待播 / 播放中 / 未知歌手 / 发消息… / 话语 / 你撤回了一条消息 /
   对方撤回了一条消息 / 话语输入 / 条。
4. **Folia 封面迟到**：`setSong` 同一首歌换封面时重新取主色，并用 `coverAccentToken` 丢弃旧封面的迟到结果。
5. **本地消息时钟**：`sendLocal` 的 `bornAt` 从 `performance.now()` 改为最近一帧的 `lastFrameAt`（手动驱动时同一个单调时钟，
   暂停发消息也能正常入场）。
6. **`paintRail` 负宽度保护**：运行中关掉 `showContacts` 或窗口缩到 <760 时 `railW=0` 而 `railAlpha` 仍在淡出，
   上游会以负宽度调 `roundRect` 抛 `IndexSizeError` 并标记 `.is-failed`。现在 `railW <= 0` 直接停止绘制并清淡出状态。
7. **`huayuSettings.ts`**：去掉对宿主 `localStorage` 的访问——`readStored()` 直接返回 `DEFAULT_HUAYU_SETTINGS`（模块加载时的 `live` 初始化不再读取 `zilux2.huayu.settings`），`saveHuayuSettings` 只更新内存、不写存储，并保留 `normalizeHuayuSettings` 导出。Folia 的参数始终由宿主设置传入。
8. **`lyricFont.ts`**：用移植工作区里已改好的 Folia 替身覆盖（宿主字体栈）。
9. **宿主关键词着色（Glyph 级）**：`Glyph` 增加可选 `color`；`glyphsOf` 按 `line.text` 的原文偏移与
   `line.keywordRanges`（client 由主题 `wordColors` 生成）把词切成 pieces 并插值时间；`words` 为空时整行也按区间切；
   `splitWideGlyph` / `wrapGlyphs` 保留 `color`；`drawGlyphRow` 用 `glyph.color` 作正文色、向白色提亮作热色/辉光；
   `splitSong` 把原句关键词区间映射到拆句后的分段；同 key `setSong` / `resetStream` 重置 `spanKey` 以重算行长。
   译文、引用、草稿、本地消息的 glyph 不带 color，保持原样。

除上述外，绘制、布局、形状、动画、哈希抽签、镜头公式与默认值原样保留。完整上游源码请取
Zilux2 v1.3.18（AGPL-3.0）；本目录 + 模组根 `LICENSE` 即对应源码。

## 重新构建

在 Zilux2 v1.3.18 的 `web/` 副本里：

1. 用本目录的 `src/huayuEngineEntry.ts`、`src/ui/*.ts` 覆盖（其余上游文件保持原样，如 `online/types.ts`、`lyricStage.ts` 的类型）。
2. 复制 `vite.huayu.config.ts`、`tsconfig.json`、`package.json`。
3. 装依赖后执行 `node node_modules/vite/bin/vite.js build --config vite.huayu.config.ts` → `../dist-huayu/huayu-engine.mjs`。
4. 把产物复制为 `mods/huayu/vendor/huayu-engine.mjs`。

本次构建环境：Vite v8.4.2（`D:\folia\folia-major\node_modules\vite`），产物 `huayu-engine.mjs` 113 505 bytes（113.50 kB，gzip ≈ 36.4 kB，SHA-256 `ADFD5D99…88532`）；bundle 中 `localStorage` 出现 0 次。
