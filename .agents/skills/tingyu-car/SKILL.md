---
name: tingyu-car
description: Develop, optimize, or test Tingyu Drive (in-car cockpit edition) in its isolated worktree D:\tingyu-drive, covering low-end vehicle hardware adaptation, landscape/portrait switching, diverse cockpit aspect ratios, sidebar navigation, native launch screen, native Rust/wgpu lyric stage, cold startup, memory/GPU budget, large-screen legibility, and Drive-exclusive settings/licensing/updates. Trigger whenever working on car edition, Tingyu Drive, cockpit layout, DriveOrientationPreference, or in-car hardware limits.
license: AGPL-3.0
metadata:
  author: tingyu
  version: "1.0.0"
  scope: car-edition-drive
  sources: "D:/tingyu-drive/DRIVE_PROGRESS.md, drive/tools/Build-Drive.ps1, drive/app/src/main/java/io/github/huleixin/tingyu/drive/"
---

# tingyu-car｜车机端专项开发（Tingyu Drive）

**车机端与手机端共享底层能力与编码规范，但严守独立工作区、独立座舱布局、独立签名与独立发布通道边界。**

## 适用场景与不适用场景

- **适用**：听屿 Drive（`io.github.huleixin.tingyu.drive`）车机/大屏横竖屏与多种宽高比（标准车机、4:3、低高度横屏、超宽屏、竖屏）座舱布局、侧边固定导航栏与一体式播放栏、低性能车机（如 Snapdragon 6155）冷启动与内存/GPU 控制、行车易读性与低干扰交互、`DriveOrientationPreference`、Drive 原生 Rust/wgpu 歌词舞台（`drive/native-stage`）驻车门控、Drive 独立授权/更新/设置面板。
- **不适用**：手机版主工程 UI 修改（严禁将车机改动混入 `D:\tingyu\source\tingyu-repo` 的手机页面）、手机版背屏 Shizuku/LSP（Drive 隐藏该类手机项）、仅手机蓝牙 AVRCP 车载歌词投影（那是手机端 `tingyu-lyrics` 中的 `CarLyricsManager`）。

## 执行流程

1. **确认工作区与进度基线**：
   - 所有车机端开发必须在独立 worktree **`D:\tingyu-drive`**（分支 `feat/tingyu-drive`）执行，先读取 `D:\tingyu-drive\DRIVE_PROGRESS.md`。
   - 核对构建开关：`TINGYU_DRIVE_BUILD=true`、`drive/standalone.settings.gradle`、`drive/drive-version.properties`、`drive/drive-public.properties`。
2. **遵循车机视觉与窗口规则**：
   - 消费 `DriveCockpitTokens.kt`、`DriveChromeShell.kt` 与 `DriveWindowMetrics`（按真实宽高/宽高比布局，不以 `sw600dp` 硬锁方向）。
   - 移除手机版浮岛底栏与浮动迷你条；横屏使用左侧导航 + 底部一体式播放栏；保持大触控热区、克制低干扰行车配色与高可读字体层级。
3. **控制车机性能与初始化开销**：
   - 以实际车机硬件算力与内存为依据，避免启动期无意义 WebView 全量初始化、多层重叠高斯模糊、高频粒子特效或后台驻留任务。
   - 驻车状态未知或不可验证时，默认关闭复杂沉浸歌词舞台以符合驾驶安全约束。
4. **验证与构建隔离**：
   - 定向运行 Drive 布局/屏幕渲染/方向单测（如 `DriveCockpitLayoutAndOrientationTest`、`DriveCockpitScreenRenderTest`、`StageOrientationTest`）与 TypeScript 检查。
   - 仅在明确授权下使用 `tingyu-android/drive/tools/Build-Drive.ps1` 构建固定 Drive Release 签名（证书指纹 `e3016e88558b0111a9182c7dcfda7bde1de005c8b1952269478eb7c518e8b1a5`），发布仅对接独立 `tingyu-drive-api`。

## 必须遵守的规则

- 手机端与车机端共享底层代码质量、内存安全、Omni 数据边界与性能底线，但保持各自 UI 布局、设计 Token 与交互策略独立。
- 行车相关界面优先保证信息扫视易读性（高对比度、清晰歌名/主控）及大触控目标低干扰交互。
- 集成 `drive/native-stage`（AGPL-3.0 上游 `Folia-rust-android`）时必须保持对应源码及完整许可证随发行可追溯。
- 在手机端共用文件（如 `ComposeChromeHost.kt`、`NativePageView.kt`、`StageOrientation.java`、`androidSettingsCatalog.ts`）做条件分支时，必须使用 `BuildConfig.DRIVE_BUILD` 或 `isDriveRuntime()` 严格隔离，确保手机端行为 100% 不受影响。

## 禁止事项

- **禁止**将车机专项 UI 修改（侧栏、座舱色板、横屏策略）无差别应用到手机端。
- **禁止**因手机端性能优化（例如针对手机小屏/竖屏的假设或激进裁剪）破坏车机端横屏/超宽屏兼容性。
- **禁止**未经授权移除手机端或车机端已有功能。
- **禁止**在 Drive 构建或发布时修改手机版版本号、`tingyu-feedback-api` 或手机 `stable`/`private_beta` 渠道。
- **禁止**把官方 `android-for-cars-parked-apps`（谷歌明确排除媒体音频播放应用）的禁用驾驶播放限制盲目套用到 Drive 音频主播放服务。

## 验收要求

- Drive 相关编译（`--settings-file ../drive/standalone.settings.gradle`）及定向 JVM/Vitest 测试通过。
- 明确区分模拟器/Robolectric 像素渲染结果与真实车机（如 Snapdragon 6155 / iCAR 03）实车 GPU、驻车信号及行车路测；未实车验证项一律标为「待实车/真机验证」。

## 真实源码位置与检索入口

- 车机入口与服务（位于 `D:\tingyu-drive\tingyu-android\`）：`drive/app/src/main/java/io/github/huleixin/tingyu/drive/`（`DriveActivity.kt`、`DrivePlaybackService.kt`、`DriveOrientationPreference.kt`、`DriveLicenseClient.kt`、`DriveUpdateClient.kt`）
- 座舱壳层与页面：`drive/app/src/main/java/io/github/huleixin/tingyu/drive/cockpit/`（`DriveChromeShell.kt`、`DriveCockpitTokens.kt`、`DriveHomeScreen.kt`、`DriveLibraryScreen.kt`、`DriveSearchScreen.kt`、`DriveFullPlayerScreen.kt`、`DriveSettingsPanels.kt`）
- 原生舞台与构建：`drive/app/src/main/java/io/github/huleixin/tingyu/drive/stage/`、`drive/native-stage/`、`drive/tools/Build-Drive.ps1`、`drive/standalone.settings.gradle`
- 跨端开关与设置：`src/theme/interfaceThemeSpec.json`（`drive` 主题）、`src/utils/platform.ts`（`isDriveRuntime`）、`src/components/modal/settings/navigation/androidSettingsCatalog.ts`

## 关联参考与开源来源

- `D:\tingyu-drive\DRIVE_PROGRESS.md`、`docs/development/ARCHITECTURE.md`
- `android/skills` (`adaptive`, `edge-to-edge`) @ `7f7b217`（仅参考大屏自适应断点与安全区；`android-for-cars-parked-apps` 因仅限 parked 非媒体类应用而不直接采用）
