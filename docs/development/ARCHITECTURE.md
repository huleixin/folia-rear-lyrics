# 听屿 (Tingyu) 真实工程架构与模块边界 (`ARCHITECTURE.md`)

> 本文档基于仓库当前真实源码盘点编写（基线分支：`feat/library-search-v2` @ `8742a0130` 及其工作区源码；车机独立分支：`feat/tingyu-drive` @ `D:\tingyu-drive`），仅描述已核实代码结构。

---

## 1. 工程与多端工作区拓扑

| 端别 / 模块 | 正式路径 | Git 分支 | 包名 / 标识 | 最低/目标 SDK | 构建与配置核心 |
| --- | --- | --- | --- | --- | --- |
| **手机端（主工程）** | `D:\tingyu\source\tingyu-repo\tingyu-android` | `feat/library-search-v2` | `io.github.huleixin.tingyu` | `minSdk 24` / `targetSdk 36` | `package.json` + `android/app/build.gradle` + Capacitor 8 |
| **车机端（Tingyu Drive）** | `D:\tingyu-drive\tingyu-android`（独立 worktree） | `feat/tingyu-drive` | `io.github.huleixin.tingyu.drive` | `minSdk 26` / `targetSdk 36` | `drive/standalone.settings.gradle` + `TINGYU_DRIVE_BUILD=true` + `drive/tools/Build-Drive.ps1` |
| **云端反馈 / 更新 / 授权后端** | `tingyu-android/feedback-server/` | 共用仓库 | Cloudflare Worker `tingyu-feedback-api` / 独立 `tingyu-drive-api` | Node ESM + Wrangler | D1 `tingyu-feedback-db` + 私有 R2 `tingyu-feedback` |

> **关键隔离铁律**：
> - 手机端常规开发、测试、构建必须在 `D:\tingyu\source\tingyu-repo` 进行，禁止擅自创建新 worktree。
> - 车机端开发在独立 worktree `D:\tingyu-drive` 进行，禁止把手机端未提交业务改动与车机改动混杂提交或覆盖彼此构建/发布配置。

---

## 2. 手机端双渲染器架构（Compose + Capacitor WebView）

听屿手机端采用 **Kotlin/Jetpack Compose（1.10.3，Kotlin 2.3.10，JDK 21）** 与 **React 19 + TypeScript + Vite 8 + Zustand 5（Capacitor 8 WebView）** 双渲染器协同，**不是纯原生 App，也不是传统全量套壳 WebView**：

```text
React App / Zustand / 业务服务 (src/)
  ├─ 页面适配器 (useNativePage / useNativeCollectionPage / useNativeSearchPage / useNativeSettingsDocument)
  │    └─ 构造语义模型 / flow / layout → TingyuChromePlugin / FoliaNativePlugin
  ├─ 全局 Chrome 桥接 (useComposeChrome → nativeChrome.ts → TingyuChromePlugin.java)
  ├─ 极简播放器投影 (useNativeMinimalPlayer → MinimalPlayerRuntime.kt)
  ├─ 在线音乐统一边界 (src/services/onlineMusic/omni.ts → 各平台 adapter + LxSource)
  └─ WebView 白名单保留面 (docs/ANDROID-PAGE-OWNERSHIP.md §3)：
       ├─ Folia 歌词/可视化舞台 (App.tsx + components/visualizer/*)
       ├─ 舞台顶栏与更多菜单 (MobileStageChrome.tsx / MobileStageMenu.tsx)
       ├─ 音乐平台账号页 (PlatformAccountsPage.tsx) & 设备性能检测 (PerfCheckApp.tsx)
       ├─ 实时预览岛 (data-native-live) & 设置状态宿主 DOM (SettingsModal.tsx 隐藏语义树)
       └─ 独立背屏页面 (rear-lyrics.html + components/rear/*)

Android Native (android/app/src/main/java/io/github/huleixin/tingyu/)
  ├─ 宿主与导航 (MainActivity.java / MainBackPolicy.java / MainSystemBars.java / StageOrientation.java)
  ├─ Compose 页面与公共控件 (chrome/ComposeChromeHost.kt, NativeHomePage.kt, NativeDirectoryPage.kt,
  │    MediaDetail.kt, NativeSearchPage.kt, NativeSettingsCatalogPage.kt, SettingsFlowPage.kt,
  │    TySettings.kt, TyPanel.kt, ChromeMiniPlayer.kt, ChromeNavigation.kt, TopGlassBar.kt)
  ├─ 原生极简播放器 (minimal/MinimalPlayerRuntime.kt, minimal/ui/MinimalPlayerScreen.kt,
  │    minimal/immersive/ImmersivePlayerHost.kt, minimal/style/PlayerStyleLayer.kt)
  ├─ 原生播放与音频引擎 (FoliaPlaybackService.java, playback/NativeAudioEngine.java,
  │    playback/usb/AudioOutputManager.kt, playback/AudioCache*, resolver/*)
  ├─ 洛雪原生沙盒 (lx/LxSandboxService.kt, lx/LxRuntimeHost.kt, quickjs-kt-android)
  └─ 背屏与车载输出 (RearLyricsCoordinator.java, LspRearBridge.java, ShizukuRearDisplaySettings.java,
       lyrics/CarLyricsManager.kt)
```

### 页面渲染归属唯一事实源
- 所有页面归属、WebView 白名单与 `NATIVE_FIRST` 门控以 `tingyu-android/docs/ANDROID-PAGE-OWNERSHIP.md` 与 `tingyu-android/dev/build/androidWebUiOwnership.json` 为唯一事实源。
- 检查命令（在 `tingyu-android` 下）：`npm run check:android-ui`、`npm run codemap:check`、`npm run theme:check`。

---

## 3. 原生播放器、音频服务与洛雪沙盒

- **播放内核**：`FoliaPlaybackService.java` 持有唯一 `MediaSession` 与音频服务生命周期；`playback/NativeAudioEngine.java` 封装 Media3 ExoPlayer（`1.11.1`）；USB 独占音频与诊断位于 `playback/usb/AudioOutputManager.kt` 与 `UsbDiagnosticsLedger.kt`。
- **缓存与恢复**：`AudioCacheDataSource.java` / `AudioCacheStore.java` / `PlaybackSessionPersistence.java` / `BackgroundContinuation.java`；音频缓存与磁盘预算受 `ResourceCachePolicy.java` 与 `ResourceDiskBudget.java` 约束。
- **音源解析边界**：
  - Web 侧一切在线曲目/搜索/歌词/歌单/账号调用必须经过 `src/services/onlineMusic/omni.ts`。
  - 原生侧解析位于 `resolver/`（`NeteaseResolver`、`KugouResolver`、`QqResolver`、`BodianResolver`、`QishuiResolver`、`LxNativeResolver`、`OriginalPlaybackFallback`、`SourceResolution`）。
  - 洛雪自定义脚本在独立进程/隔离 QuickJS 沙盒 `lx/LxSandboxService.kt`（`quickjs-emscripten` / `quickjs-kt-android 1.0.5`）运行，并受 `lx/LxEgress.kt` 出口管控；**LX 脚本自身问题不纳入听屿客户端自动修复范围**。

---

## 4. 歌词舞台、背屏（Shizuku / LSP）与 AOD

- **主屏歌词舞台**：WebView 侧共用 `VisualizerRenderer.tsx` → `VisualizerShell.tsx` → `registry.tsx`，所有 mode 消费统一的 `LyricData` / `Line` / `Word`（TTML/LRC/QRC/YRC 解析在 `src/utils/lyrics/parserCore.ts` 等上游管线完成）；原生长按/极简页歌词绘制位于 `minimal/ui/MinimalLyricsPage.kt` 与 `minimal/MinimalLyrics.kt`。
- **背屏双模式严格隔离**：
  - **Shizuku 独立窗口模式**：`RearLyricsActivity.java`、`ShellUserService.java`、`ShizukuRearDisplaySettings.java`、`ShizukuRearWindowBrightness.java`、`RearCameraPolicy.java`（900ms/2500ms 相机策略）。`ShizukuRearDisplaySettings` 明确注释并校验：仅适用于独立 Shizuku 窗口，LSP 模式下禁止保存/应用。
  - **LSP 系统原生卡片模式**：`LspRearBridge.java`、`LspRearProvider.java`、`RearHostView.java`、`RearAodCommandGate.java`、`RearAodEvidenceGate.java`、`RearLspPowerControl.java`。LSP 挂载在系统卡片内，不抢占硬件相机锁（`cameraPolicy=system-card`），AOD 受严格租约/焦点/DOZE 状态门控。

---

## 5. 车机端 (`D:\tingyu-drive`) 工程边界

- **独立入口与配置**：`drive/app/src/main/java/io/github/huleixin/tingyu/drive/`（`DriveActivity.kt`、`DrivePlaybackService.kt`、`DriveLicenseClient.kt`、`DriveUpdateClient.kt`、`DriveOrientationPreference.kt`、`cockpit/*`、`stage/*`）。
- **独立设计系统**：`src/theme/interfaceThemeSpec.json` 注册的 `drive` 主题与 `cockpit/DriveCockpitTokens.kt`、`DriveChromeShell.kt`（禁用手机端浮岛底栏与悬浮迷你条，改为 `DriveWindowMetrics` 驱动的横屏侧边导航 + 底部一体播放栏）。
- **独立原生舞台**：`drive/native-stage/` 为 Rust/wgpu 原生舞台工程（AGPL-3.0 上游约束，仅驻车状态允许显示）。
- **独立后端渠道**：指向 `https://tingyu-drive-api.2473297053.workers.dev`（`wrangler.drive.jsonc`），与手机端 `tingyu-feedback-api` 的策略、卡密、D1 表与 R2 前缀完全隔离。

---

## 6. 后端、反馈与发布工具链

- **反馈同步工具**：`tingyu-android/tools/feedback.py`（使用 Windows DPAPI 凭据库 `C:\Users\DELL\AppData\Local\TingyuFeedback\*.dpapi` 与本机增量 SQLite 索引 `feedback-sync-v1/production/index.sqlite3`）。
- **发布 CLI**：`tingyu-android/tools/release-cli.mjs`（严格隔离 `stable`、`testing`、`private_beta` 三通道；`testing` 永久仅用于旧版 `<= 1.5.83` 迁移至 `stable`，个人内测只走 `private_beta`）。
- **主题与代码地图生成**：`npm run theme:generate` / `npm run theme:check`、`npm run codemap` / `npm run codemap:check`、`dev/build/exportSettingsIcons.mjs`。
