<p align="center">
  <img src="tingyu-android/assets/tingyu/app-icon-original.png" alt="听屿" width="120" />
</p>

<h1 align="center">听屿 Tingyu</h1>

<p align="center">
  基于 Folia 的 Android 音乐播放器，主打歌词舞台与小米背屏歌词。<br />
  把歌词做成一场可以看的演出。
</p>

<p align="center">
  <a href="https://github.com/huleixin/folia-rear-lyrics/releases"><img src="https://img.shields.io/github/v/release/huleixin/folia-rear-lyrics?label=release" alt="Release" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0" /></a>
  <img src="https://img.shields.io/badge/platform-Android%207.0%2B-3ddc84" alt="Android 7.0+" />
</p>

## 下载

- **正式版**：[GitHub Releases](https://github.com/huleixin/folia-rear-lyrics/releases)，也可以在应用内检查更新。
- 系统要求：Android 7.0 及以上。包名 `io.github.huleixin.tingyu`，可与 Folia 并存安装。
- 升级时请直接覆盖安装，不要先卸载，以免丢失本地数据；请认准本仓库与应用内更新，第三方转载包不保证签名一致。

## 功能

### 全界面原生架构

- 整个界面已原生化：首页、资料库、搜索、播放页、设置等全部为 Kotlin / Jetpack Compose 原生实现，不是网页套壳，滑动、动画与功耗都按原生应用的标准打磨。
- 播放走系统原生引擎优先，均衡器、自动混音、ReplayGain 等场景自动切兼容通道；歌词舞台保留高性能渲染管线。

### 歌词与视觉

- **歌词舞台**：源自 Folia 的多模式歌词演出（雾筏、隐喻等样式与多种背景），逐字跟随、流畅动画。
- **极简歌词**：跟随专辑封面动态取色，干净克制，适合长时间看。
- 主题、横屏播放器与平板布局适配；底部导航流动切换动画。

### 小米背屏歌词（听屿新增）

- 为小米 17 Pro、18 Pro 系列等带背屏的机型做的背屏歌词：背景铺满背屏，主要内容避开镜头区域，进度直接采样音频时钟，歌词不跳字，逐字高亮与播放同步。
- 三种模式，按你的设备条件选：**LSP / LSPosed**（听屿 APK 本身即模块，注入小米背屏中心，不依赖系统音乐卡片）、**Shizuku**（启动服务并授权即可）、**主题模式**（不需要 LSP 也不需要 Shizuku，普通用户开箱即用）。
- 背屏外观可跟随正面舞台，也可独立设置主题、背景与字体；支持画质档位、待机壁纸、点按显示播放控件、遮盖息屏。
- 其他机型没有背屏不影响正常使用，锁屏歌词与系统媒体控制照常可用。

### 音源与资料库

- 在线音源（QQ 音乐、网易云音乐等）、本地音乐、Navidrome 自建曲库。
- **音源接力**：当前音源播不了或中途断了，自动换到其他音源的同一首歌接着播，不用手动切源、不打断队列。
- 综合搜索：输入即联想，单曲 / 歌手 / 专辑 / 歌单分类查找。
- 歌单、专辑、歌手详情页，大歌单（千首以上）流畅加载；智能歌单、每日推荐与听歌时长统计。
- 歌词来源选择、导入、重新匹配与单曲时间校准。

### 播放与音质

- 原生播放队列、音质标签与在线音质切换（切换前会确认实际音质）。
- 音效调节、USB 独占输出（视设备与解码器而定）。
- 锁屏歌词、灵动岛与系统媒体控制适配，后台播放稳定优先；另有桌面悬浮歌词与车载蓝牙歌词。

### 说明

- Apple Music 目前仅支持 AMLL 歌词的导入与匹配，不支持播放 Apple Music 曲库。
- 应用内提供反馈与诊断日志入口，遇到问题可以直接在应用里提交，附带日志更方便定位。

## 与 Folia 的关系

听屿是基于 [Folia](https://github.com/chthollyphile/folia-major)（作者 chthollyphile 及贡献者）与 Android 移植版 [folia-android](https://github.com/whycfawa/folia-android) 的独立衍生项目，非 Folia 官方发布。歌词舞台等核心视觉源自 Folia；背屏歌词、移动端资料库与播放体验、反馈诊断等为听屿的持续开发。感谢原作者与所有贡献者。也感谢 [@Kirito-Jun](https://github.com/Kirito-Jun) 为底栏样式探索提供的实现与修复参考（液态玻璃 / HyperOS / HarmonyOS 三套底栏，见 PR #4）。

主工程位于 [`tingyu-android/`](tingyu-android/)。

## 从源码构建

需要 Node.js 24+、JDK 21、Android SDK 36 与 build-tools 36。

```bash
cd tingyu-android
npm ci
npm run cap:sync:android
# 然后在 android/ 目录用 Gradle 构建
```

正式签名需自行提供 `android/keystore.properties`（已被 Git 忽略），仓库不含任何发布密钥或凭据。

## 许可证

本项目以 [GNU AGPL v3](LICENSE) 开源。第三方组件说明见 [`tingyu-android/THIRD-PARTY-NOTICES.md`](tingyu-android/THIRD-PARTY-NOTICES.md)。
