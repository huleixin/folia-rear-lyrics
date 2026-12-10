---
name: tingyu-performance
description: Diagnose and optimize Tingyu performance across cold/warm startup, Jetpack Compose recomposition, React re-renders, WebView-to-native bridge overhead, page entry lag, settings/player expand-collapse transitions, gesture animations, long list scrolling, main-thread blocking/ANRs, memory leaks, battery/idle power, lyric rendering, dynamic backgrounds, rear screen rendering, low-end devices, Baseline Profiles, and Perfetto/Macrobenchmark profiling. Trigger whenever the user mentions lag, jank, dropped frames, slow startup, stutter, high CPU/GPU/memory/battery, ANR, freeze, optimization, or profiling.
license: AGPL-3.0
metadata:
  author: tingyu
  version: "1.0.0"
  scope: mobile-and-shared
  sources: "android/skills (7f7b217), skydoves/compose-performance-skills (1b32f81), AmolPardeshi99/android-performance-skills (57617b6), vercel-labs/agent-skills (5a37a63), android/performance-samples (05c8130)"
---

# tingyu-performance｜性能与流畅度优化

遵循 **Measure → Diagnose → Fix → Verify** 四阶段闭环。**严禁脱离实测凭空优化，严禁伪造任何帧率、耗时、内存或功耗数据。**

## 适用场景与不适用场景

- **适用**：冷/热启动耗时、页面首次进入卡顿、设置页及二/三级页面转场卡顿、播放器展开/收起及手势跟手掉帧、歌单/搜索长列表滚动卡顿、Compose 过度重组、React 重复渲染、Capacitor 桥接通信开销、主线程阻塞/ANR、内存泄漏与长时播放驻留、逐字歌词/动态背景/模糊/粒子渲染开销、背屏与闲置功耗、低性能设备分级、Baseline Profiles / Perfetto / Macrobenchmark 采样分析。
- **不适用**：纯视觉改版（用 `tingyu-ui`）、页面 Compose/WebView 归属改造（用 `tingyu-architecture`）、车机端专属座舱适配（需同时叠加 `tingyu-car`）、纯粹拉取云端反馈（先用 `tingyu-feedback`）。

## 按需加载参考文档（渐进式披露）

仅在定位到对应技术栈时读取：
- Jetpack Compose 重组、Strong Skipping、延迟读状态、Lazy 列表与 Baseline Profile：[references/compose-performance-curated.md](references/compose-performance-curated.md)
- React 19 / Capacitor WebView 渲染、桥接与前端高频路径：[references/react-webview-curated.md](references/react-webview-curated.md)
- 主线程阻塞、ANR 审计、内存泄漏与资源释放：[references/anr-and-leaks-curated.md](references/anr-and-leaks-curated.md)

## 执行流程

1. **基线定位（先拿证据再动手）**：
   - 查阅 [`docs/development/PERFORMANCE.md`](../../../docs/development/PERFORMANCE.md) 与 `tingyu-android/TINGYU_PERFORMANCE_AUDIT.md`，避免重复踩坑。
   - 区分代码静态风险、受控自动化指标（`FrameWindowStats`、`NavigationTiming`、Compose/Vitest）与真机指标（Release + R8 构建下的 `Perfetto`、`dumpsys gfxinfo framestats`、`dumpsys meminfo`、`Macrobenchmark`）。
2. **定位真实瓶颈**：
   - Compose 侧排查高频状态订阅是否泄漏到外层宿主（参考 `PlayerHostPresentation.kt` 投影模式）、动画/滚动是否在 Composition 阶段读取高频状态、Lazy 列表是否缺失 `key`/`contentType`。
   - WebView/React 侧排查高频 RAF/MotionValue/播放进度是否写入 `useState` 或根 store selector（参考 `useDebugLyricIndex.ts`、`frontend-runtime-guardrails`）。
   - 主线程与功耗排查：检查主线程 I/O、`SharedPreferences` 同步读取、后台不可见页面未停止的轮询/动画/传感器/诊断采样。
3. **最小必要优化**：
   - 优先删除无用工作，其次事件驱动、局部状态更新、合理缓存、延迟到 Layout/Draw 阶段或生命周期卸载。
   - 按设备真实算力与帧耗时做渲染质量分级（如模糊降级、舞台分辨率缩放 `stageRenderBudget.ts`），**禁止仅按 Android 版本粗暴一刀切**。
4. **编译、对比与验收**：
   - 跑通相关 TypeScript / Vitest / Android 单测；涉及真机帧率/启动耗时时，在相同 Release 条件、相同设备/刷新率下对比前后指标。

## 必须遵守的规则

- 必须先定位实际性能瓶颈，再实施最小必要优化。
- 优先采用事件驱动、局部状态更新、合理缓存和生命周期管理。
- 不可见页面、退居后台或暂停状态必须停止不必要的渲染、轮询与定时任务。
- 低性能设备优先保证**音频播放稳定性、歌词同步准确性与基础交互流畅**。
- 优化前后必须具备可比较的性能指标或明确标注证据边界（代码/受控单测 vs 真机实测）。

## 禁止事项

- **禁止**通过缩短动画时间或删减原有动画、视觉效果及交互来伪造流畅度提升。
- **禁止**使用无意义的 `delay` / `postDelayed` / `setTimeout` 掩盖页面状态竞争或时序错误。
- **禁止**播放进度变化（`currentTime` / `revision`）触发整个页面或全局宿主频繁重组或重绘。
- **禁止**在主线程执行磁盘 I/O、大 JSON 解析、重型设备能力探测（应如 `SettingsDeviceCapabilities.java` 采用版本化持久缓存）或 `runBlocking`/`Thread.sleep`。
- **禁止**为了性能优化牺牲音频稳定性及歌词时间轴同步准确性。
- **禁止**编造帧率、冷启动毫秒数、内存占用、功耗或性能提升百分比。
- **禁止**用 Debug 构建的基准数据宣称 Release 性能达标，或直接整仓合并 `android/performance-samples`。

## 验收要求

- 代码修改编译通过，相关单元/契约回归通过（不重复执行未受影响的无关测试）。
- 若未连接真机执行 Release 采样（`Perfetto` / `gfxinfo` / `Macrobenchmark`），必须在交付结论中显式标注「待用户真机验证」及可复现测试路径，仅报告真实观察到的受控测试数据。

## 真实源码位置与检索入口

- 宿主订阅收敛与帧窗口统计：`tingyu-android/android/app/src/main/java/io/github/huleixin/tingyu/chrome/PlayerHostPresentation.kt`、`ComposeChromeHost.kt`、`FrameWindowStats.java`、`NavigationTiming.java`
- 动效与材质开关：`TingYuMotion.kt`、`ChromeMaterial.kt`、`NativeMotionPolicy.kt`、`android/app/build.gradle`（`TOP_GLASS_BLUR` / `GLASS_PRESET`）
- 设备能力缓存与后台功耗：`SettingsDeviceCapabilities.java`、`playback/ResourceCachePolicy.java`、`RearLyricsCoordinator.java`
- React 渲染与预加载：`tingyu-android/src/App.tsx`、`src/hooks/useDebugLyricIndex.ts`、`src/services/uiWarmup.ts`、`src/utils/stageRenderBudget.ts`、`src/components/visualizer/StageRenderLifecycle.tsx`
- 符号检索：`node dev/mcp/ts-code-map/cli.mjs search '{"query":"..."}'`（在 `tingyu-android/` 下）

## 关联参考与开源来源

- 内部文档：`docs/development/PERFORMANCE.md`、`tingyu-android/TINGYU_PERFORMANCE_AUDIT.md`、`tingyu-android/docs/ANDROID-COLD-START-0-5S.md`、`tingyu-android/skills/frontend-runtime-guardrails/SKILL.md`
- 开源来源（已审查并去重，详见 `docs/development/SKILL_SOURCES.md`）：
  - `android/skills` (`jetpack-compose-performance`, `anr-audit-and-fix`, `android-profiler`) @ `7f7b217` (Apache-2.0)
  - `skydoves/compose-performance-skills` @ `1b32f81` (Apache-2.0)
  - `AmolPardeshi99/android-performance-skills` @ `57617b6` (Apache-2.0)
  - `vercel-labs/agent-skills` (`react-best-practices` 客户端子集) @ `5a37a63` (MIT)
  - `android/performance-samples` (`MacrobenchmarkSample`, `RecompositionTracing`) @ `05c8130` (Apache-2.0，仅技术参考)

- 原生与 Web 双渲染路由回执必须区分排队、同步 host 工作、等待目标模型、等待真实内容 draw；旧代次/修订不能标记已提交。高频桥接采用有界最新快照，不能节流用户业务命令；同页面最新 dirty 延迟合并，新导航不被旧回执堵住。
- 刷新模式变化按窗口帧采样时间匹配可信显示周期；无可靠系统 deadline 时返回未知。完整会话与最近窗口分别报告样本、均值/最大值、分位数范围，标注没有路由关联的帧。窗口应用提交超周期不是物理显示掉帧；无同机对比不得声称实际性能提升。
