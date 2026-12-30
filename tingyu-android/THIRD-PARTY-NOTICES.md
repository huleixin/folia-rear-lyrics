# 第三方组件与许可说明

本仓库是 [chthollyphile/folia-major](https://github.com/chthollyphile/folia-major) 的非官方 Android 移植 fork，
整体以 **AGPL-3.0** 发布，完整许可原文见 [LICENSE](LICENSE)。

下面列出本仓库直接包含、或随构建产物（APK / Web 包）一起分发的第三方组件。
这些许可（MIT / BSD / ISC / Apache-2.0 / AGPL-3.0）都与 AGPL-3.0 兼容，
各自仍遵循其原始许可，署名与许可声明一并保留。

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

## ALAC-only 软件音频解码（FFmpeg 6.1.7）

引入 [FFmpeg 6.1.7 官方源码](https://ffmpeg.org/releases/ffmpeg-6.1.7.tar.xz) 的 ALAC 解码器及必要库，按 LGPL-2.1-or-later 配置（禁用 GPL、nonfree、其他解码器/编码器、网络等模块）。官方源码签名及 SHA256、四 ABI 可复现编译指令、完整源压缩包、许可证及静态库构建记录保存在 android/app/src/main/cpp/third_party/alac_ffmpeg/。JNI 适配独立于 USB 驱动，Media3 仍负责容器解析、时间轴与音频输出。允许用户通过公开完整对应源码替换 FFmpeg、重新构建和调试；不限制 LGPL 权利。

## Miuix 动效参数参考（仅数值，不包含代码或依赖）

动效手感对标 [compose-miuix-ui/miuix](https://github.com/compose-miuix-ui/miuix)，固定 commit `5acd6ecc63fefdd81686c71989ff90f6944b2497`。仅提取 spring 刚度/阻尼比、按压缩放、遮罩与弹层时长等数值，改写为听屿自有 Compose token；**未引入 Miuix 依赖、组件或运行时代码**。来源文件、参数映射与适配范围见 [移植声明](third_party/miuix/PROVENANCE.md)，Apache-2.0 许可原文见 [许可证](third_party/miuix/LICENSE)。Copyright 2025-2026 compose-miuix-ui contributors.

## Android 浮岛导航和播放器控件

[Kirito-Jun 的 PR #4](https://github.com/huleixin/folia-rear-lyrics/pull/4) 提供三款悬浮材质和导航交互。当前版本适配原生布局、独立归屿与舞台控件。详见 [AUTHORS.md](AUTHORS.md)。

| 文件 | 来源 | 许可 | 改编说明 |
|---|---|---|---|
| DockFloatingStyles.kt、LiquidGlassBackdrop.kt、LiquidInteraction.kt、NavigationMaterial.kt | [ColdP/AuraPlayer](https://github.com/ColdP/AuraPlayer) 的 ColdP 和贡献者 | AGPL-3.0-or-later | 使用现有原生宿主、GlassNavIcons 和 Backdrop 1.0.6 |
| DockGlassOptics.kt | [Kyant0/Backdrop](https://github.com/Kyant0/Backdrop) | Apache-2.0 | 边缘透镜着色器及色散强度 |
| `android/app/src/main/java/io/github/huleixin/tingyu/chrome/HyperOsIndicatorMotion.kt` | [compose-miuix-ui/miuix](https://github.com/miuix-kotlin-multiplatform/miuix)（`miuix-glass` 的 `GlassNavigationBar` / `GlassNavigationIndicator` / `NavigationDragTarget` / `GlassMotion` / `GlassPress`） | Apache-2.0 | 1.5.329 新增：澎湃底栏选中胶囊的**双边缘弹簧**动效模型（`folmeSpring` 阻尼/响应换算、前缘 0.7/0.4s、后缘 0.75/0.5s、拖动跟随 1.0/0.15s、按压缩放与填充加深、内容透明度 0.6/150ms）逐值移植。**未引入 MIUIX 依赖**，仅复刻动效参数与几何计算；上游文件头 `Copyright 2026, compose-miuix-ui contributors` / `SPDX-License-Identifier: Apache-2.0` 已在移植文件内保留。 |
| 同上 `HyperOsIndicatorMotion.kt` | [ColdP/AuraPlayer](https://github.com/ColdP/AuraPlayer) 1.0.2 新增的「HyperOS 底部导航栏」（`ui/navigation/HyperOsGlassNavigation.kt`） | AGPL-3.0-or-later | 该导航栏本身调用 MIUIX `GlassNavigationBar`；听屿按其接入方式选定要复刻的动效子集，不引入其材质配方（HDR 高光 / SoftGlass 等）。 |

## Workshop fourth batch (introduced in 2.0.59 beta; formal resources in 2.0.68)

Letterpress: fixed AGPL-3.0 source adaptation. Stellar Stub: AGPL-3.0 generic program adaptation with independent neutral scenes. Sandglint and three LIZI-inspired stages: independent Tingyu implementations, no restricted original code, shaders or visual assets. Per-stage license and changes: public/licenses/workshop/fourth-*-NOTICE.txt; corresponding preferred source is in the fixed renderer directory and third_party/workshop-third-batch/.
