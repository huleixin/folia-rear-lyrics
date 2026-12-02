# 听屿 (Tingyu) 性能基线、已落地成果与优化路线 (`PERFORMANCE.md`)

> 本文档汇总仓库中经代码与受控测试核实的性能工作与证据边界。**未在真机执行 Macrobenchmark / Perfetto 采样前，严禁编造帧率、冷启动耗时或功耗改善百分比。**

---

## 1. 已有性能优化成果（代码已落地）

1. **Compose 宿主订阅收敛**（`chrome/PlayerHostPresentation.kt`、`chrome/ComposeChromeHost.kt`）：
   - 将原收集完整高频 `minimal.state` 收敛为 4 个离散字段投影 + `distinctUntilChanged`，避免播放进度/revision 更新触发整个宿主树无效重组。
2. **React 根订阅与调试门控**（`src/App.tsx`、`src/hooks/useDebugLyricIndex.ts`）：
   - 将 `currentLineIndex` 移出 `App.tsx` 根 shallow selector，仅在调试浮层开启时订阅，避免正式版每次换行触发根组件重执行。
3. **空闲预加载与并发去重**（`src/services/uiWarmup.ts`）：
   - 采用共享串行队列、任务去重、冷却定时让出与低预算有界重试（50ms），等待原生页面与 Chrome ACK 后才执行推测性模块导入。
4. **设置语义捕获与设备能力缓存**（`src/services/nativeSettingsSemantic.ts`、`SettingsDeviceCapabilities.java`、`private-beta-1.5.220-notes.md`）：
   - 单次采集复用计算样式；固定设备能力采用版本化持久缓存，常规设置查询跳过重型诊断，设置路由按需轮询。
5. **设置与弹窗退场生命周期安全**（`chrome/SettingsFlowPage.kt`、`TyPanelStyle.kt`、`src/hooks/useModalBackHandler.ts`、`ThemedDialog.tsx`、`AppDialogs.tsx`）：
   - 保留退出像素同时按最新 `modal key` 撤销旧动作权限；React 条件浮层单一 `presenceOwner`，稳定返回栈注册。
6. **歌词舞台与画质预算控制**（`src/utils/stageRenderBudget.ts`、`StageRenderLifecycle.tsx`、`NebbiaGl` 延后销毁）：
   - 主屏 WebView 舞台 DPR 上限 `1.5` 乘以模式缩放；不可见/暂停时停止无效绘制；修复 `NebbiaGl.destroy` 未编译完 shader 阻塞主线程问题。
7. **冷启动诊断与有界帧窗口统计**（`chrome/FrameWindowStats.java`、`NavigationTiming.java`、`src/services/navigationTiming.ts`）：
   - Opt-in 采样（默认关闭零开销），支持 `FrameMetrics`（API 31+ 使用 `DEADLINE`）60 秒 / 4096 帧有界 P50/P90/P95/P99 与 JS Long Task 合并导出。

---

## 2. 已知技术债务与待验证瓶颈

| 类别 | 已知静态风险 / 债务 | 证据状态 | 所在模块 |
| --- | --- | --- | --- |
| **冷启动与首帧** | 首个大型设置/集合 JS lazy chunk 求值开始后无法被 `requestIdleCallback` 中断；WebView 初始化与 Chromium 首帧耗时仍高 | 待真机 Perfetto / `StartupTimingMetric` | `src/services/uiWarmup.ts`、`MainActivity.java` |
| **Baseline Profiles** | 仓库当前未配置独立 `:baselineprofile` / `:macrobenchmark` Gradle 模块（`android/app/build.gradle` `minifyEnabled false`） | 源码核实缺失 | `tingyu-android/android/` |
| **WebView ↔ Compose 桥接** | 隐藏设置 DOM 语义捕获、大歌词/队列 JSON 序列化与桥接往返耗时；双层渲染合成开销 | 待真机 Trace | `nativeSettingsSemantic.ts`、`FoliaNativePlugin.java` |
| **图片与封面解码** | 浏览器缩略图 `toDataURL`、大列表封面连续快速滑动内存抖动 | 待 `dumpsys meminfo` / Profiler | `NativeArtworkRepository.java`、`MediaDetail.kt` |
| **RenderEffect / 模糊** | `TopGlassBar`（Haze 1.6.10）与底部 `kyant0/backdrop`（1.0.6）在不同 SoC / WebView 叠加合成开销；低端机与车机需分级 | 待真机与车机 GPU 实测 | `ChromeMaterial.kt`、`TopGlassBar.kt` |
| **既有测试债务** | `test/component/collectionMorph.spec.ts` 引用已不存在探针；`test/unit/theme/interfaceRegistry.test.ts` 存在 2 项历史 CSS 哈希失败；Windows 下 Robolectric Native 图形库崩溃需特定 Gradle 参数绕过 | `TINGYU_PERFORMANCE_AUDIT.md` / `HANDOFF.md` 已记录 | `tingyu-android/test/` |

---

## 3. 下一阶段听屿性能优化建议优先级

1. **P0 — 建立可量化真机基准与 Release AOT（Measure First）**：
   - 参考 `android/performance-samples` 与 `skydoves` 方法，评估为 Release 补齐 **Baseline Profile**（覆盖冷启动 + 首页/歌单/设置滚动 + 播放器展开），并核查 R8 全模式与 `minifyEnabled` 对反射/Capacitor/QuickJS 的影响边界。
   - 在真机（尤其低端机与车机 Snapdragon 6155）利用现有「冷启动诊断 / 导航与设置诊断」+ `Perfetto` + `dumpsys gfxinfo framestats` 建立基线数据。
2. **P1 — 冷启动路径与 WebView 首帧瘦身**：
   - 审计 `Application.onCreate` / `MainActivity.onCreate` 主线程阻塞与类首次初始化（`class-init-first-touch`）；延后非首屏原生初始化；减少 React 启动期同步导入与首屏 JS bundle 体积。
3. **P1 — 高频交互路径（播放器展开/收起、设置转场、歌单长列表）**：
   - 核查 `Compose` 侧动画与滚动是否全部通过 lambda 延迟读取（`Modifier.graphicsLayer {}`、`Modifier.offset {}`）并补齐 Lazy 列表 `key` 与 `contentType`；检查 `MediaDetail` / `NativeSearchPage` 大列表稳定性与预取。
4. **P2 — 歌词舞台、动态背景与低端机/车机质量分级**：
   - 依据真实帧耗时与设备 GPU 能力（而非仅凭 Android API 版本）分级降级模糊（`TOP_GLASS_BLUR` / `GLASS_PRESET`）、动态粒子密度与舞台分辨率，确保低端机与车机优先保障音频播放、逐字歌词与基础交互流畅。
5. **P2 — 内存泄漏与长时播放驻留审计**：
   - 按 `AmolPardeshi99/android-performance-skills` 清单专项审计 `FoliaPlaybackService`、`RearLyricsCoordinator`、`WebView` 实例、Bitmaps/纹理池与协程作用域取消对称性。

---

## 4. Windows 本机构建与单测环境提示（来自 `ANDROID-PAGE-OWNERSHIP.md`）

- 本机默认 `JAVA_HOME` 可能为 JDK 17，运行 Android Gradle 需显式指定 **JDK 21**（如 `C:\Users\DELL\.jdks\jdk-21.0.13+9` 或 `D:\tingyu\build-tools\jdk-21`）。
- 若路径包含非 ASCII 字符或遇 Windows Gradle test worker / Robolectric Native 崩溃限制，遵循 `docs/ANDROID-PAGE-OWNERSHIP.md` §8 说明，不把环境限制误判为源码回归。
