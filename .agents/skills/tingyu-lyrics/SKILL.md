---
name: tingyu-lyrics
description: Develop, debug, or review Tingyu lyric stages, immersive lyrics, word-by-word and TTML lyrics, audio-lyric timeline synchronization, visual effects, artwork aspect ratios, Shizuku rear display, LSPosed native rear card, Always-On Display (AOD), rear brightness/idle policy, landscape/portrait sizing, and in-car lyrics projection. Trigger whenever working on lyric rendering, TTML/LRC/YRC/QRC sync, visualizer stages, rear screen (Shizuku/LSP/AOD), or car AVRCP/vivo lyrics.
license: AGPL-3.0
metadata:
  author: tingyu
  version: "1.0.0"
  scope: lyrics-stage-and-rear
  sources: "tingyu-android/docs/ANDROID-LSP-AOD-RECOVERY.md, CAR-LYRICS-1.5.156.md, skills/frontend-runtime-guardrails"
---

# tingyu-lyrics｜歌词舞台、背屏与渲染

**保障歌词时间轴与真实播放状态严格一致，严格隔离 Shizuku 与 LSP 背屏机制，保留听屿各歌词舞台独特视觉。**

## 适用场景与不适用场景

- **适用**：主屏 Folia 可视化歌词舞台（15+ 模式及雾笺 Nebbia/町景 Machi）、Compose 极简/沉浸歌词页（`MinimalLyricsPage.kt` / `ImmersivePlayerHost.kt`）、TTML/LRC/QRC/YRC 逐字解析与时间轴同步、专辑封面纹理与比例适配、Shizuku 独立背屏窗口、LSP 系统原生卡片与 AOD、背屏亮度与闲置策略、车载蓝牙 AVRCP/专用通道歌词（`CarLyricsManager`）。
- **不适用**：普通推荐/搜索/设置页面 UI（用 `tingyu-ui`）、车机独立座舱 `Drive` 原生 wgpu 舞台工程构建（主用 `tingyu-car`）、与歌词/舞台无关的播放器架构重构（用 `tingyu-architecture`）。

## 执行流程

1. **界定渲染目标与所属管线**：
   - **主屏 React 歌词舞台**：共享 `VisualizerRenderer.tsx` → `VisualizerShell.tsx` → `registry.tsx`，只消费统一 `LyricData` / `Line` / `Word`（不直接解析原始格式）。
   - **Compose 原生极简/沉浸歌词**：`minimal/MinimalLyrics.kt`、`minimal/ui/MinimalLyricsPage.kt`、`minimal/immersive/ImmersivePlayerHost.kt`，共享 `MinimalPlayerRuntime` 时钟。
   - **背屏模式判别（关键）**：先确认走 **Shizuku 独立窗口**（`RearLyricsActivity` / `ShellUserService` / `ShizukuRearDisplaySettings` / `RearCameraPolicy`）还是 **LSP 系统原生卡片**（`LspRearBridge` / `RearHostView` / `RearAodCommandGate` / `RearLspPowerControl`）。
   - **车载歌词输出**：`lyrics/CarLyricsManager.kt`（只读 `LyricsProjectionSource` 现有投影与时钟，先写队列当前项再写 metadata）。
2. **检查时钟与性能边界**：
   - 对齐 `PlaybackPositionClock` / `LyricTimelineAuthority` / `MinimalPlayerRuntime` 单一权威时钟，不另起第二个播放时钟。
   - 遵循 `frontend-runtime-guardrails`：禁止逐帧把进度写进 React `useState`，缓存纹理/字体/Path，隐藏/暂停时停止 RAF/WebGL 渲染。
   - 字重必须经 `resolveThemeFontWeight(theme, modeFallback)` 获取，不得硬编码覆盖用户设置。
3. **隔离验证**：运行受影响的歌词解析、舞台生命周期、背屏门控/AOD 状态机或车载歌词单元测试；若涉及真机 ROM 合成（如小米背屏 DOZE/AOD、LSP Hook 重载、车机 AVRCP 显示），明确标记「待用户真机验证」。

## 必须遵守的规则

- **时间轴一致性**：歌词时间轴、逐字高亮、Pause/Seek/切歌必须与真实播放状态严格同步；`currentLineIndex` 为 `-1` 或空行时必须安全降级。
- **模式严格隔离**：Shizuku 与 LSP 模式必须明确区分：
  - `ShizukuRearDisplaySettings`（`rear_shizuku_display`）仅适用于独立 Shizuku 窗口，LSP 模式下禁止读写或应用。
  - LSP 歌词属于系统原生卡片内容（`cameraPolicy=system-card`），不得抢占硬件相机锁或注入 Shizuku 的 `RearCameraPolicy` 挂起逻辑。
- **AOD 与闲置功耗**：AOD 仅由真实 `enterAod`/`exitAod` 或 `DOZE`/`DOZE_SUSPEND` 与有效租约/媒体/中心槽门控触发；禁止通过申请唤醒锁（`WakeLock`）或强制亮屏掩盖系统 DOZE 限制。
- **资源缓存与比例适配**：图片、纹理、字体与 `Shader` 须使用有界缓存并在退出/销毁时释放（参考 `StageRenderLifecycle.tsx`、`NebbiaGl` 非阻塞回收）；按容器尺寸与横竖屏自适应裁切，不歪曲封面比例。

## 禁止事项

- **禁止**把仅适用于 Shizuku 的能力（如独立窗口亮度覆写、Shizuku task-list 抢占相机逻辑）错误应用到 LSP 模式。
- **禁止**高频播放进度变化导致整个歌词舞台或宿主树全量重组/重绘。
- **禁止**未经授权扩展第三方音乐播放功能或修改上游数据源协议边界。
- **禁止**因为优化某个歌词舞台（如 Nebbia / Machi / Cadenza / Sonnet）而破坏其他已有舞台、字幕覆盖层或用户认可的视觉特色。

## 验收要求

- 歌词相关变更须通过对应单元测试（`MinimalLyricsTest`、`lyricStageStartup.test.ts`、`ShizukuRearDisplaySettingsTest`、`CarLyrics*` 等）与 `npm run typecheck`。
- 不以 JS 回调或 `VisualStateCallback` 计数冒充物理屏幕呈现（物理呈现在无实机录屏/硬件验证时记为待真机确认）。

## 真实源码位置与检索入口

- 主屏舞台与歌词解析：`tingyu-android/src/components/visualizer/VisualizerRenderer.tsx`、`registry.tsx`、`StageRenderLifecycle.tsx`、`src/utils/lyrics/parserCore.ts`、`src/utils/stageRenderBudget.ts`
- 原生极简/沉浸歌词：`tingyu-android/android/app/src/main/java/io/github/huleixin/tingyu/minimal/MinimalLyrics.kt`、`MinimalLyricsPage.kt`、`minimal/immersive/ImmersivePlayerHost.kt`
- 背屏与 AOD：`RearLyricsCoordinator.java`、`RearLyricsActivity.java`、`LspRearBridge.java`、`ShizukuRearDisplaySettings.java`、`ShizukuRearWindowBrightness.java`、`RearAodCommandGate.java`、`RearCameraPolicy.java`、`src/components/modal/settings/useRearLyricsSettings.ts`
- 车载歌词：`android/app/src/main/java/io/github/huleixin/tingyu/lyrics/CarLyricsManager.kt`、`CarLyricsAvrcpMetadata.kt`、`CarLyricsLrc.kt`

## 关联参考与开源来源

- `tingyu-android/skills/frontend-runtime-guardrails/SKILL.md`
- `tingyu-android/docs/ANDROID-LSP-AOD-RECOVERY.md`、`docs/CAR-LYRICS-1.5.156.md`、`docs/TINGYU_LSP_LYRICINFO.md`、`FOLIA_ANDROID_MERGE_REPORT.md`
