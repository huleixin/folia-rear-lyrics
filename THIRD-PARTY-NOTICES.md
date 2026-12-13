# 第三方组件与许可说明

本仓库是 [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major) 的非官方 Android 移植 fork，
整体以 **AGPL-3.0** 发布，完整许可原文见 [LICENSE](LICENSE)。

下面列出本仓库直接包含、或随构建产物（APK / Web 包）一起分发的第三方组件。
这些许可（MIT / BSD / ISC / Apache-2.0 / AGPL-3.0）都与 AGPL-3.0 兼容，
各自仍遵循其原始许可，署名与许可声明一并保留。

> 底栏部分「哪些是移植、哪些是本仓库原创」的分工，见 [AUTHORS.md](AUTHORS.md)。
> 原创部分包括：HyperOS 双边缘弹簧的 Compose 实现、走位比渲染宽 3dp 的边缘挤压、
> 统一玻璃光学层与可调色散封装、底栏样式枚举与布局、Initial-pass 手势观察策略。

## 1. 仓库内直接包含的第三方代码

| 位置 | 组件 | 许可 | 说明 |
|---|---|---|---|
| `src/components/visualizer/nebbia/` | Folia Android / Folia，chthollyphile 及贡献者 | AGPL-3.0 | 固定 `37ba4903a7148883d75492f0f07afbda2c68f647` 的完整雾笺渲染模块；听屿适配共享时钟、频段动感、异步排版、移动设置和资源回收。原注释与署名保留。 |
| `nebbiaRaindrop.png` | raindrop-fx 1.0.8 | MIT | 原授权见旁边 `nebbiaRaindrop.LICENSE.txt`，构建同时附带 `licenses/nebbia/raindrop-fx-LICENSE.txt`。 |
| 构建产物 `nebbia-strokes.json` | AnimCJK，固定 `99dba566b92daf45ae20d05e6c91d3f68d8619f2` | Arphic Public License | 独立笔顺数据资产；JSON 内附改动说明，完整授权及 NOTICE 随构建分发到 `licenses/nebbia-strokes/`，不改变其原许可。下载内容有固定 SHA256 校验；缺数据或授权时构建失败。 |
| `src/utils/lyricRenderQuality.ts`、`src/types/lyricRenderQuality.ts` 等 449→492 增量移植模块 | [whycfawa/folia-android](https://github.com/whycfawa/folia-android) / [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major)，原作者 chthollyphile 及贡献者 | AGPL-3.0 | 选择性移植固定 Tag `v0.7.27-android.449`（`37ba4903a7148883d75492f0f07afbda2c68f647`）至 `v0.7.29-android.492`（`5fbeacdfcc88f4b24426e0015073ed8c287ee9e3`）的舞台、画质/性能检测、账号与曲库、飞牛音乐与 Apple Music WebView 伴随播放路线；保留原始文件注释与 AGPL-3.0 署名，Android Media3、USB 独占、Compose 导航与背屏适配由听屿保留与补充。 |
| 本轮 Android 原生桥、歌单保存、AMLL 在线歌词和洛雪出口限额 | [Folia Android](https://github.com/whycfawa/folia-android/tree/43c8e96c1d7a2f4415d8a9bb31b4df4e95420179)，whycfawa、Prof. Ignatius Daniel PhD、chthollyphile 及各贡献者 | AGPL-3.0 | 选择性适配 `3a8a7242` 的洛雪受控出口与限额、`4bb0d5b5` 的 QQ / 酷狗原生桥、`f8358d90` / `9bb8a22a` / `697cb9a8` 的 Android 文档保存、`beaa765a` / `e2e63049` 的酷狗数据、`43c8e96c` 的在线歌词。听屿使用隔离 Android Service 运行移动版 QuickJS。 |
| `src/nativeBridge/vendor/crypto-es.mjs` | crypto-es（crypto-js 的 ESM 分支） | MIT | 文件内已保留完整的 MIT 许可原文与版权声明 |
| `src/utils/rearFrameGeometry.ts`、对应几何单测 | [wmqc97/folia-android](https://github.com/wmqc97/folia-android) | AGPL-3.0 | 复用提交 `4d86ad210d3004a61fce1378a253220b05c7fb8c` 的背屏构图几何代码；`rearCameraSafeArea.ts` 的坐标换算参考其 `rearLyricsBridge.ts`。原项目作者及许可声明保留，听屿接入时区分整屏动画与当前句安全区。 |
| `src/nativeBridge/vendor/node-forge.mjs` | node-forge 的转发垫片 | BSD-3-Clause / MIT | 仅数百字节的 `require` 转发，不包含 node-forge 实现本体 |
| `android/app/src/main/java/io/github/huleixin/tingyu/chrome/DockFloatingStyles.kt`、`LiquidInteraction.kt`、`LiquidNavPill.kt`、`LiquidNavHighlight.kt`、`LiquidNavMotion.kt`、`LiquidNavGestures.kt` 等底栏模块 | [ColdP/AuraPlayer](https://github.com/ColdP/AuraPlayer)，原作者 ColdP 及贡献者 | AGPL-3.0-or-later | 三套底栏样式（液态玻璃 / HyperOS / HarmonyOS）移植自上游 `app/src/main/java/btm/m/auraplayer/ui/navigation/`。听屿适配：底栏矩形由 Web DOM 上报、图标改用 GlassNavIcons SVG 位图、主题色改用 `ChromeSurface`、玻璃材质改用 kyant0 backdrop 1.0.6（上游为 2.0.0）。原注释与署名保留。 |
| `android/app/src/main/java/io/github/huleixin/tingyu/chrome/HyperOsIndicatorMotion.kt` | [compose-miuix-ui/miuix](https://github.com/miuix-kotlin-multiplatform/miuix)（`miuix-glass` 的 `GlassNavigationBar` / `GlassNavigationIndicator` / `NavigationDragTarget` / `GlassMotion` / `GlassPress`） | Apache-2.0 | 1.5.329 新增：澎湃底栏选中胶囊的**双边缘弹簧**动效模型（`folmeSpring` 阻尼/响应换算、前缘 0.7/0.4s、后缘 0.75/0.5s、拖动跟随 1.0/0.15s、按压缩放与填充加深、内容透明度 0.6/150ms）逐值移植。**未引入 MIUIX 依赖**，仅复刻动效参数与几何计算；上游文件头 `Copyright 2026, compose-miuix-ui contributors` / `SPDX-License-Identifier: Apache-2.0` 已在移植文件内保留。 |
| 同上 `HyperOsIndicatorMotion.kt` | [ColdP/AuraPlayer](https://github.com/ColdP/AuraPlayer) 1.0.2 新增的「HyperOS 底部导航栏」（`ui/navigation/HyperOsGlassNavigation.kt`） | AGPL-3.0-or-later | 该导航栏本身调用 MIUIX `GlassNavigationBar`；听屿按其接入方式选定要复刻的动效子集，不引入其材质配方（HDR 高光 / SoftGlass 等）。 |
| `android/app/build.gradle` 运行期依赖 `io.github.kyant0:backdrop:1.0.6` | [Kyant0/Backdrop](https://github.com/Kyant0/Backdrop)（`com.kyant.backdrop`） | Apache-2.0 | 底栏与迷你播放条的液态玻璃材质（`drawLiquidGlassBackdrop`、`blur` / `lens` / `vibrancy` 效果、`Highlight` / `Shadow`）。听屿未使用其 `RuntimeShader` 封装，直接用 `android.graphics.RuntimeShader`（API 33+）自行做版本判断。 |

## 2. 接口契约与算法参考的开源项目

`src/nativeBridge/api/` 下的平台桥接代码由本 fork 编写整理，接口契约、加密参数与签名算法参考了以下项目：

- [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major) — AGPL-3.0（本 fork 的上游）
- [MakcRe/KuGouMusicApi](https://github.com/MakcRe/KuGouMusicApi) — MIT
- [yakult-green-tea/qq-music-api](https://github.com/yakult-green-tea/qq-music-api) — MIT
- [NeteaseCloudMusicApiEnhanced/api-enhanced](https://github.com/NeteaseCloudMusicApiEnhanced/api-enhanced) — MIT

汽水音乐协议基于上游 Android.280 的 WebCrypto 移植，接口类型来自 `qishui-music-api@0.2.2`（MIT）；许可原文保存在 `src/services/onlineMusic/qishui/PROTOCOL-LICENSE.txt`。花火歌词样式来自 Folia 上游，保留原有 AGPL-3.0 许可。

## 3. 运行期 npm 依赖

| 包 | 许可 |
|---|---|
| `@capacitor/android`、`@capacitor/browser`、`@capacitor/core`、`@capacitor/splash-screen`、`@capacitor/status-bar` | MIT |
| `@google/genai` | Apache-2.0 |
| `@neteasecloudmusicapienhanced/api` | MIT |
| `@xhayper/discord-rpc` | ISC |
| `@yakult-green-tea/qq-music-api` | MIT |
| `axios`、`electron-store`、`electron-updater`、`fflate`、`file-type`、`koffi`、`kugoumusicapi`、`music-metadata`、`onnxruntime-node`、`ws` | MIT |
| `bodian-music-api` | AGPL-3.0 |
| `busboy` | MIT |

完整的依赖树与锁定版本见 `package-lock.json`；每个包的许可原文随其 npm 包或上游仓库提供。

## 4. 内容与平台声明

App 中播放、展示的在线音乐音频、歌词、专辑封面等内容的版权属于各自权利人，
**不在本仓库的开源许可范围内**。本仓库只包含播放器与接口调用的实现代码。

请尊重数字版权，并在条件允许时通过官方平台支持正版音乐。

## 5. 与上游的关系

本 fork 与上游作者无关，也不代表上游项目的立场或观点。
上游 README 中「仅供个人学习、技术交流与非营利测试使用，请勿用于商业盈利用途」的声明同样适用于本 fork。


## 沉浸极简播放器

移植自 MeloX Android 0.7.3（GPL-3.0），commit c04f36b9af540806b3bb185b347572e9ca12d87d；包含其记载的 MeloX 与 BetterLyrics GPL-3.0 实现。来源、排除项、变更及文件映射见 [移植声明](third_party/melox/PROVENANCE.md)。完整正文见 [许可证](third_party/melox/LICENSE)。应用内「设置 → 关于听屿 → 第三方开源许可证」提供离线文本与源码入口。

## USB Audio Class (UAC 1.0/2.0/3.0) 独占音频驱动

集成自 [ostrichbat2k/libusbdac](https://github.com/ostrichbat2k/libusbdac) `v0.3.0`（GPL-3.0），固定 commit `2c1adebf8e7baa3760ebbfa6d3d449bfad1b1187`；包含 Kotlin UAC 1.0/2.0/3.0 描述符解析、异步时钟反馈、Media3 `AudioOutputProvider` 桥接及 C++ JNI `usbdevfs` 等时 URB 传输引擎。来源、选型审计与听屿适配改动说明见 [移植声明](third_party/libusbdac/PROVENANCE.md)，完整许可证正文见 [许可证](third_party/libusbdac/LICENSE)。
