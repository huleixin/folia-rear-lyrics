# 听屿 Android 1.5.231 (447) 内测更新说明

- **触控响应与手势跟手专项优化**：
  - 消除 [`ChromePress.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/ChromePress.kt) 中列表行默认按压修饰器（`scaleTo = 1f`）无意义的 `Animatable` 与协程分配；为极简播放页 [`MinimalPlayerScreen.kt`](android/app/src/main/java/io/github/huleixin/tingyu/minimal/ui/MinimalPlayerScreen.kt) 顶栏图标补充即时按压缩放反馈并将封面缓存写入移至 `SideEffect`。
  - [`ChromeMiniPlayer.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/ChromeMiniPlayer.kt) 横滑切歌手势改为 `derivedStateOf` 阈值读取，消除拖拽每帧触发整条迷你栏与封面重组的掉帧。
- **Compose 重组隔离与常驻轮询收敛**：
  - `MiniPlayerSubtitle` 对未超出容器宽度的普通歌词行改用边界对齐唤醒调度（`nextMiniLyricWakeMs`），将原 120Hz `withFrameNanos` + 二分查找降为仅在超长跑马灯滚动时全帧率驱动；`NowPlayingBadge`、`LocalNowPlayingEqualizer` 与面板标题旋转动画统一受 `LocalChromeRendering.current` 管控。
  - 归屿/浮岛底栏（[`GuiyuNavigation.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/GuiyuNavigation.kt) / [`ChromeNavigation.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/ChromeNavigation.kt)）移除循环内列表分配并将字重切换收敛至 `derivedStateOf`；[`ComposeChromeHost.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt) 将 `stagePresence` 改为绘制层读取、缓存非归屿路径免构造垂直渐变并按位掩码去重 `surfacePresentation` JSON 构建；设置、资料库与首页轮播补充滚动阈值 `derivedStateOf`。
- **图片色彩保真与后台解码优化**：
  - 移除 [`NativeArtworkCache.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeArtworkCache.kt) 全局强制 `allowRgb565(true)`，恢复高清封面、歌单/极简背景及大图的 `ARGB_8888` 全精度色彩；新增 `DataUriFetcherFactory` 将 `data:image` Base64 解码移至 Coil IO 调度器异步执行。
  - [`NativePageWidgets.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageWidgets.kt) 改用 64 位 FNV-1a 紧凑缓存键替代巨型 Base64 键并隔离尺寸变体，仅为迷你条与 `LOW` 档小尺寸列表缩略图按需启用小尺寸解码与 `RGB_565`。
- **WebView 桥接、更新清理与 Baseline Profile 加固**：
  - [`TingyuChromePlugin.java`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/TingyuChromePlugin.java) 按绑定宿主去重监听器分配；[`useNativeChromeCover.ts`](src/hooks/useNativeChromeCover.ts) 首帧同步命中 `peekNativeCoverThumbnail` 缩略图缓存；[`useNativePage.ts`](src/hooks/useNativePage.ts)、[`useComposeChrome.ts`](src/hooks/useComposeChrome.ts)、[`useNativeSettingsDocument.ts`](src/hooks/useNativeSettingsDocument.ts) 与 [`nativeSettingsMutations.ts`](src/utils/nativeSettingsMutations.ts) 消除 DOM `MutationObserver` 与样式比对中的高频数组/`Set` 分配。
  - [`MainActivity.java`](android/app/src/main/java/io/github/huleixin/tingyu/MainActivity.java) 升级缓存迁移改用碰撞安全的唯一 `.obsolete-*` 后缀，杜绝极端情况下主线程同步递归删目录；补齐 [`baseline-prof.txt`](android/app/src/main/baseline-prof.txt) 真实 Kotlin 类签名并集成离线已缓存的 `androidx.profileinstaller:profileinstaller:1.4.0` 助力直装 APK AOT 预热。
