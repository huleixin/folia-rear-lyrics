# 听屿第三轮动效收口：tween A/B 分类、Overscroll 与预测性返回方案

日期：2026-12-12  
范围：手机 Compose 原生界面；WebView 歌词舞台不在本轮。  
基线：1.5.329 (545) → 本轮 1.5.330 (546)，只发 `private_beta`。

## 1. 口径核对：160 / 168 的差异

上一轮宽匹配口径是“没有直接引用 `TingYuMotion` 的 `tween(`”，得到约 160。本轮用括号解析重新扫描当前源码，原始命中 **168** 处；差异来自：

- 同一行有多个 `tween(`（例如 `LiquidIcon` 的三个 transition）被宽匹配合并；
- 1 处是源码注释里的旧实现（`MeloXNowPlayingCoreControls.kt` 的 220ms 说明），不是可执行动画；
- 部分 `animateContentSize` 与 `AnimatedVisibility` 的调用在第一轮 token 化后仍保留 `tween`。

逐处表见 `C:\Users\DELL\Desktop\tingyu-tween-ab-round3.csv`（168 行，字段：file / line / fun / first / class / reason / action）。

## 2. A/B 分类结果

| 类别 | 数量 | 处理结果 |
|---|---:|---|
| A：可见位移/缩放/展开收起/淡入淡出 | 132 | 119 处此前已 token 化（其中 5 处本轮只调整参数）；本轮另把 13 处裸 tween 改为弹簧/尺寸弹簧，合计 132；A 类裸 duration/easing 为 0 |
| B：时钟/进度/旋转/电平/滚动落位/注释 | 36 | 保留 tween 或 linear，逐处理由见下表；B 类不再新增魔法数，已有上游时钟继续使用 |
| 合计 | 168 | 0 个 A 类仍写裸 duration/easing |

### 2.1 本轮 A 类实际改动（18 个调用点）

本轮共改 18 个调用点：13 处此前是裸 tween，改为弹簧/尺寸弹簧后不再使用 tween；5 处此前已 token 化，本轮只调整参数（alpha/品牌时间线保留 token tween）。两者合计覆盖 A 类剩余缺口。

| 文件:行 | 用途 | 处理 |
|---|---|---|
| `chrome/BrandLaunchSurface.kt:41` | 冷启动品牌画布 alpha+scale | 收进 `BrandLaunchMs`，保留 token tween；品牌时间线 alpha 不能弹簧过冲 |
| `chrome/LiquidIcon.kt:18` | 控件选中态 fade/scale/fadeOut | fade 收进 `IconMorphMs`；scale 改 `FastSpring`；reduced 仍 0ms |
| `chrome/NativeDirectoryPage.kt:203` | 资料库顶部列表位移 | `StandardDpSpring`（graphicsLayer 之外的 Dp 偏移，仅这一处 header 预留） |
| `chrome/NativeDirectoryPage.kt:226` | 分组手风琴展开/收起 | 去掉按距离计算的 duration，改 `StandardSpring`，反向可继承速度 |
| `chrome/NativeDirectoryPage.kt:590` | 本地库头部展开 | `StandardSizeSpring` |
| `chrome/NativeDirectoryPage.kt:591` | 本地库头部收起 | `StandardSizeSpring` |
| `chrome/NativePlayerEntry.kt:14` | 播放器 WebView 入场位移 | `SoftSpring`，只写 `translationY` |
| `chrome/NativePlayerEntry.kt:27` | 播放器 detour 位移 | `StandardSpring`，只写 `translationY` |
| `chrome/NativePlayerEntry.kt:39` | 播放器 detour 进度 | `StandardSpring` |
| `minimal/PlayerPanelState.kt:123` | 经典播放器帧交叉淡化 | `ControlFadeMs`（180ms），保留椒盐录制轨迹，只换时钟参数 |
| `minimal/immersive/ImmersivePlayerHost.kt:140` | 沉浸播放器双栏居中 | `SoftSpring` |
| `minimal/immersive/port/MeloXIOSNowPlayingScene.kt:594` | 歌词底部控件显隐 | `LyricsControlsFadeMs`（220ms）；Dp 归零点不弹簧，避免逐帧 measure |
| `minimal/immersive/port/MeloXNowPlayingCoreControls.kt:286` | 进度条激活厚度 | `StandardDpSpring` |
| `minimal/immersive/port/MeloXNowPlayingCoreControls.kt:1098` | 音量条激活厚度 | `FastSpring` |
| `minimal/ui/MinimalPlayerScreen.kt:507` | 封面 pager 松手吸附 | `StandardSpring` |
| `minimal/ui/MinimalPlayerScreen.kt:719` | 更多菜单退场 | `MiuixPopupExitSpring`（来源：`miuix-glass/GlassMotion.kt` popupExit） |
| 其余 5 个仍保留 token tween 的 A 调用点 | 启动 alpha、图标 alpha、经典帧交叉淡化、歌词控件 alpha 等 | 只动画 alpha/颜色，不用弹簧；详见 CSV 中 `class=A` 且 `first` 含 `TingYuMotion` 的行 |

本轮新增 token（`TingYuMotion.kt`）：`BrandLaunchMs=750`、`IconMorphMs=150`、`LyricsControlsFadeMs=220`、`StandardDpSpring`、`StandardSizeSpring`。

Apache-2.0 说明：Miuix 参数来源与 commit 仍记录在 `third_party/miuix/PROVENANCE.md` 和 `TingYuMotion.kt` 头注释；没有引入 Miuix 依赖或组件。

### 2.2 B 类逐处清单（36 处）

| 文件:行 | 函数 | 保留理由 |
|---|---|---|
| `chrome/ChromeMiniPlayer.kt:327` | `resolveSec` | 迷你歌词行逐字/进度时钟；不是页面位移 |
| `chrome/LiquidIcon.kt:23` | `` | reduced-motion 的 0ms snap 分支（无动画） |
| `chrome/NativeHomePage.kt:515` | `HomePullToRefresh` | 下拉刷新 hold 进度（刷新状态机） |
| `chrome/NativeLocalMusicPage.kt:938` | `LocalNowPlayingEqualizer` | 均衡器电平循环 |
| `chrome/NativePageWidgets.kt:210` | `coverDecodeBucket` | 区块刷新按钮旋转（rotation） |
| `chrome/NativePageWidgets.kt:330` | `PageInlineNotice` | NowPlaying 均衡器电平循环 |
| `chrome/NativeSearchPage.kt:87` | `NativeSearchPage` | 搜索头随滚动折叠；scroll delta 驱动，弹簧会过冲 |
| `chrome/NativeSearchPage.kt:147` | `NativeSearchPage` | 热榜 chevron 旋转 |
| `chrome/TyPanel.kt:1177` | `TyHeaderActionButton` | 面板 header 刷新按钮旋转 |
| `chrome/TyPanel.kt:1296` | `TyCardsBlock` | reduced/无动画分支的 0ms（两处） |
| `chrome/UnifiedCollapsingHeader.kt:103` | `rememberCollapsingProgress` | 折叠头滚动落位；逐帧 dispatchRawDelta，保持 1:1 |
| `minimal/PlayerPanelState.kt:101` | `animateClassic` | 椒盐录制时间线采样时钟；Linear 是时钟不是曲线 |
| `minimal/immersive/port/MeloXIOSLyricsPanel.kt:792` | `MeloXAppleMusicLyricsPanel` | 歌词焦点模型 ramp（上游 FocusModel 时钟） |
| `.../MeloXIOSLyricsPanel.kt:931` | `currentMovementOffset` | 歌词焦点取色（上游颜色时钟） |
| `.../MeloXIOSLyricsPanel.kt:951` | `currentMovementOffset` | 歌词缩放回弹（上游 scale clock） |
| `.../MeloXIOSLyricsPanel.kt:964` | `currentMovementOffset` | 歌词缩放回弹（上游 scale clock） |
| `.../MeloXIOSLyricsPanel.kt:1303` | `focusItemScrollOffset` | 歌词级联滚动（上游 cascade clock） |
| `.../MeloXIOSLyricsPanel.kt:1328` | `focusItemScrollOffset` | 歌词行滚动（上游 scroll clock） |
| `.../MeloXIOSLyricsPanel.kt:1511` | `focusItemScrollOffset` | 歌词模糊低通（视觉滤波时钟） |
| `.../MeloXIOSLyricsPanel.kt:1681/1690/1699` | `MeloXLyricInstrumentalWave` | 间奏波形电平循环（3 处） |
| `.../MeloXIOSLyricsPanel.kt:1906` | `MeloXTimedAccompaniment` | 逐字伴奏波形/入场电平（3 处） |
| `.../MeloXIOSLyricsPanel.kt:1907` | `MeloXTimedAccompaniment` | 逐字伴奏波形/退场电平（3 处） |
| `.../MeloXIOSNowPlayingScene.kt:235` | `MeloXIOSNowPlayingScene` | 转屏 90ms 出场淡出，系统旋转覆盖期内刻意保留线性 |
| `.../MeloXIOSNowPlayingScene.kt:1565` | `select` | 天际歌词 content alpha，跟 SharedTransition 播放时钟同拍 |
| `.../MeloXNowPlayingCoreControls.kt:815` | `SceneVolumeControl` | 源码注释里的旧实现，不是可执行动画 |
| `.../MeloXTransportMotion.kt:141/150` | `onExternalIsPlaying` | 播放/暂停 glyph 形变，已有专用 SCENE_MORPH 弹簧体系 |
| `minimal/ui/MinimalAmbience.kt:235` | `MinimalAmbience` | 环境背景连续相位，无限循环线性避免接缝 |
| `minimal/ui/MinimalQueueSheet.kt:641` | `QueueNowPlayingWave` | 队列 NowPlaying 波形电平循环 |

## 3. Overscroll 专项

### 3.1 实现

- `chrome/TingYuOverscroll.kt`：Miuix `OverscrollFactory`/`OverscrollEffect`/`OverscrollEffectNode` 的 Compose 端口，提供阻尼拖拽、独立 X/Y 弹簧、fling 速度吸收。
- `chrome/TingYuOverscrollSpring.kt`：Miuix `SpringUtils.kt` 的 `SpringMath`/`SpringEngine`/`runSettleAnimation` 端口；临界阻尼 1.0、标准周期 0.4s、高速 0.55s、1px 阈值。
- `chrome/ComposeChromeHost.kt:1097-1104`：根部 `LocalOverscrollFactory provides TingYuOverscrollFactory`，Compose 滚动容器统一接管。

### 3.2 协调结论

| 项目 | 结论 |
|---|---|
| Compose 滚动容器 | 已覆盖；设置页、资料库等 `LazyColumn` 下拉可见弹簧位移，松手回弹 |
| `TyPanel` drag | `TyPanel.kt:154` 的拖动只挂在 drag handle；列表内部滚动不会和整面板拖动抢同一指针 |
| `meloXEdgeOverscrollHaptic` | 仍由 `onPreScroll` 触发；overscroll 只消费边缘剩余位移，不改变 `LazyListState`，不会重复滚动 |
| Android 12 平台拉伸 | 自定义 factory 接管后，Compose 容器的平台 stretch 被替换为弹簧位移，不会叠加两次；这是有意的单一路径 |
| 首页 `PullToRefreshBox` | 下拉优先触发刷新 hold，overscroll 不抢刷新阈值；实测首页下拉显示刷新指示器 |
| WebView 歌词舞台 | 不在 Compose 滚动体系内，**覆盖不到**；列入遗留问题，后续专项 |
| 低端机 | 弹簧逻辑只有一次 `withFrameNanos` 循环和 translation 写回；没有模糊/阴影增量 |

### 3.3 模拟器验证

- 设备：`emulator-5554`，1080×2400，density 420，API 35；Debug APK。
- 设置页顶部下拉：内容层出现约 300px 阻尼位移，松手回到原位；截图 `tingyu-round3-overscroll-settings-drag.png` / `tingyu-round3-overscroll-settings-rest.png`。
- 首页下拉：刷新指示器出现，未叠加第二层 overscroll。
- 未发现 `FATAL EXCEPTION` / `AndroidRuntime` / `IllegalStateException`。
- 单测：`TingYuOverscrollMathTest` 通过（阻尼三次曲线、1/3 满量程、触摸距离反解）。

## 4. 预测性返回（只给方案，未改路由）

完整方案、文件清单、风险与实施顺序见 `docs/ui-system/PREDICTIVE_BACK_SEEKABLE_PLAN_2026-12-12.md`。本轮未改代码，原因：

- 当前 `CommittedBackHandler` 只消费 `PredictiveBackHandler` 的 progress，不驱动页面位移；
- `SettingsRouteMotion.predictiveBack` 固定为 `null`，`SettingsBackHandler` 仍转 commit-only；
- 主路由 `updateTransition(destination)` 只组合 confirmed slot，上一页不是 live composition；用假缩放冒充预览会破坏“上一页真实露出”的语义。

方案核心：`SeekableTransitionState` + `rememberTransition` + 根层唯一 `PredictiveBackHandler`；先设置页灰度，再扩主 PUSH/POP；stage/播放器/TyPanel 保持 commit-only。需用户确认后才改路由架构。

## 5. 页面转场 500ms

保留 `MiuixNavProgrammaticMs=500` 与 `NavSettleEasing`，等真机验证手感后再决定是否回调；本轮未改回 240ms。`PadSettingsDetailTest` 已按 500ms 断言。

## 6. 构建、发布与验证

- 版本：`1.5.330 (546)`；`:app:assembleRelease` 成功，APK `56,305,011 B`，SHA-256 `CF211A8BD9B0C127322B80ACDD81AC29AD2A2A8C3946CAA465449E2D2649EE82`；`aapt2` 包名 `io.github.huleixin.tingyu`、`versionName 1.5.330`、`versionCode 546`；`apksigner` 证书 SHA-256 `a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d`，未换签名。
- 全量单测：`1979` 项，`7` 失败、`1` 跳过；6 项既有基线（`ChromePressIndicationTest`、`DiscoveryPresentationTest`、`GuiyuDockTest`、`PadPagesTest`、`PlayerOverlayThemeTest`、`MinimalCoverStackTest`），第 7 项 `UsbRound4BufferingAndConsumptionTest:506` 单跑仍失败，属音频/USB 时序域，与本轮动效改动无关，待音频专项。
- `private_beta`：`rel-private_beta-1.5.330-546` 已上传、激活并发布，`policyRevision=222`，`latestVersion=1.5.330 (546)`；R2 与备份节点均完成完整下载 SHA-256 校验（`56,305,011 B`，哈希一致，Range 206 通过）。
- 渠道隔离：`stable` 仍 `1.5.325 (541)` / policyRevision 29；`testing` 仍 `1.5.84 (300)` / policyRevision 10；本轮未推 stable / testing。
- 车机：`D:\tingyu-drive` 的 `Build-Drive.ps1 -AndroidOnly` 编译打包成功（241 tasks / BUILD SUCCESSFUL），但体积门禁报 `corresponding_source` 归档 30.9 MB 超阈值；该工作区是独立源码快照（`TingYuMotion.kt` 仍为 12-01 版本），本轮手机改动没有进入车机包，故不存在共享代码回归；后续若同步动效文件，需按 `DRIVE_BUILD` / `isDriveRuntime()` 再做车机大屏验证。
- 模拟器：`emulator-5554` / API 35 / 1080×2400；overscroll 设置页下拉与首页刷新已验证，截图见 `C:\Users\DELL\Desktop\tingyu-round3-overscroll-*.png`。未做 120Hz 真机基线，帧时间与手感需真机确认。
- 页面转场 `500ms` 保留未回调，等真机确认；预测性返回仍未改路由，等确认方案。
