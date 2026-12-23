# 听屿全局动效盘点

日期：2026-12-11  
范围：`D:\tingyu\source\tingyu-repo\tingyu-android` 当前开发工作区  
性质：只读盘点，未修改任何动效源码。用户确认范围后再进入改造。

## 0. 结论

**不是“大量动画用了 linear”。** 全项目 `LinearEasing` 共 22 处、11 个文件，其中大多数是**时间线采样时钟、匀速旋转或电平条**，不是可见的位移动画。真正让手感生硬的，是另一件事：

> 页面级和经典播放器的大量关键路径仍然是“固定时长 tween + 临界阻尼/录制时间线”，没有速度继承、没有可打断的弹簧收尾；而项目里已经调好的物理动效（底部导航、沉浸歌词、MeloX 播放按钮）只覆盖局部，没有成为全局规范。

盘点还确认了一个重要事实：**规范文件存在，但只覆盖了少数场景**。`TingYuMotion.kt` 有 52 处引用、分布在 16 个文件；而全项目有 174 处 `tween(`（50 个文件）、50 处 `spring(`（22 个文件）、252 处高层动画 API（61 个文件）。核心页面各写各的常量、时间线和曲线，所以“再加一层规范”不会生效，必须先把现有规范收敛成唯一入口，再替换核心路径。

## 1. 现有规范盘点

### 1.1 三端参数源

| 端 | 文件 | 当前内容 |
| --- | --- | --- |
| Compose | `chrome/TingYuMotion.kt` | Easing：Soft `.22,1,.36,1`、Standard `.2,0,0,1`、Quick `.2,.8,.2,1`、Emphasized `.16,1,.3,1`、StageExit `.42,0,.74,.3`、Collapse `.4,0,.7,.3`、SheetIn `.2,.7,.2,1`；时长 160–520ms；Panel spring `.92/420`、全局 `1.0/520`、Micro `.9/1100` |
| Web/TS | `src/components/shared/motionTokens.ts` | `TY_DURATION.fast .12 / base .18 / slow .28 / stage .36 / playerMorph .52 / cover .48`；`TY_SPRING.panel 420/37.71`、`micro 1100/59.7`、`snappy 520/46`、`gentle 320/26`；仍以 duration/ease 语义为主 |
| CSS | `src/styles/tingyuTokens.css` | 与 TS 对应的 CSS 变量，主要服务 WebView 舞台和 React 浮层 |

文档：`docs/ui-system/MOTION_SYSTEM.md`（基线 2026-11-11，1.5.5/Android 220），另有 `LIQUID_MOTION_VALIDATION.md`、`LIQUID_MOTION_RELEASE_1.5.6.md`、`LIQUID_MOTION_NOTICES.md`、`LIQUID_MOTION_AUDIT.json`。

### 1.2 为什么之前的规范“效果不明显”

1. **没有强制入口**：`TingYuMotion` 只有 16 个文件引用；`ComposeChromeHost` 用了 26 处 token，但仍把 240/280ms 的 `tween` 写死在转场里。大量页面有自己的 `tween(220)`、`tween(180)`、`animateContentSize(tween(...))`。
2. **参数本身不是目标手感**：全局 `SpringStiffness=520`、`SpringDamping=1.0` 是临界阻尼，理论上不会过冲；`PanelDamping=.92` 也非常接近临界。用这些 token 不会得到 iOS 26 的轻微回弹。
3. **关键路径被“实测时间线”锁死**：经典播放器打开是 `tween(980, LinearEasing)` 驱动 `SaltPlayerTimeline`，关闭是 `tween(500, LinearEasing)`；时间线本身有 smoothstep 曲线，但时钟是固定的，不能跟手/继承速度。
4. **只覆盖局部**：底部导航、沉浸歌词、MeloX 播放按钮已经有很好的弹簧与绘制期读值；这些实现没有被抽象成全局规范，也没有反向影响普通页面、设置页、弹窗、列表。
5. **审计只检查结构，不检查手感**：`npm run audit:motion` 检查的是封面、路由、材质覆盖等结构项，不测量弹簧参数、帧时间或可见曲线。当前在脏工作区运行有 4 项既有 FAIL，与本轮动效盘点无直接关系。

### 1.3 `LinearEasing` 逐类判定

| 类别 | 位置 | 判定 |
| --- | --- | --- |
| 时间线采样时钟 | `PlayerPanelState.animateClassic` 980/500ms、`LiquidMotion` reference 980ms、`NativeStageExit` reference 500ms | **不是可见 linear**，是用来采样录制曲线的时钟；真正问题是固定时长/不可打断，不是曲线 |
| 设置页“保持两页在场” | `SettingsRouteMotion.settingsLayerTransform` 280ms | 目标 scale 都是 `1f`，实际不产生缩放；它是占位时钟，属于无效动画 |
| 匀速旋转 | `TyPanel` 的 spinner 360° | **合法**，保留 |
| 电平条 | `NativeLocalMusicPage`、`NativePageWidgets` 的 EQ 条 | 视觉上是三角波；严格说不是匀速旋转/进度，但属于装饰性电平，不建议本轮动 |
| 真正该改的淡入淡出 | `MinimalCoverPage` 元信息 90/130ms、`MinimalAmbience` 760ms | 应改为 ease-out，属于小范围可见生硬 |
| 注释/未使用 | `MeloXSharedArtwork` 等 | 不影响运行 |

**结论：只替换 `LinearEasing` 不能解决“生硬”；核心是替换固定 tween 时钟和临界阻尼。**

## 2. 逐场景盘点

统计口径：源码文本扫描，不等于运行时动画条数；同一行可能包含多个动画 API。

### 2.1 页面转场

| 位置 | 用途 | 实现/参数 | 问题 |
| --- | --- | --- | --- |
| `chrome/ComposeChromeHost.kt` 约 1924–1972 | 普通页 PUSH/POP/TAB | `AnimatedContent` + `slideIn/OutHorizontally` + `fadeIn/Out`；PUSH `tween(240, Soft)`、POP `tween(220, ...)`、TAB 200/180ms | 有方向感，但纯 tween；没有速度继承、没有轻微缩放；转场中内容重组范围未收窄 |
| `chrome/SettingsRouteMotion.kt` 80–97 | 设置二/三级页 | `tween(280, Quick)` 位移；`settingsLayerTransform` 用 `tween(280, LinearEasing)` 保持两页，`scaleIn/Out` 目标都是 `1f` | “缩放动画”实际不存在；页面只做滑动，靠 Linear 时钟占位 |
| `chrome/NativeStageExit.kt` | 播放器/舞台退出 | classic 280ms Emphasized、minimal 360ms Collapse、reference 500ms Linear；immersive 走 `immersiveSettleSpec()` 临界弹簧 | 退出是 tween/临界弹簧，和进入的弹簧/时间线不对称 |
| Web `src/components/app/overlays/minimal-stage/MinimalStage.tsx` | WebView 极简页翻页 | 手写 rAF，`easeOutCubic`，260–390ms；CSS enter 460ms / exit 300ms | 有跟手和速度判定，但没有过冲；如果手机仍走 WebView 舞台，这部分也需要纳入 |

### 2.2 播放器展开/收起

| 位置 | 用途 | 实现/参数 | 问题 |
| --- | --- | --- | --- |
| `chrome/LiquidMotion.kt` 57–66 | 非 reference 播放器 progress | `tween(PlayerMorphMs=520, Soft)`；reference 走 `tween(980, LinearEasing)` | 固定时长；展开/收起不可按手势速度收尾 |
| `minimal/PlayerPanelState.kt` 94–108 | 经典播放器点击开/关 | `Animatable(0→1)` + `tween(980/500, LinearEasing)`；几何由 `SaltPlayerTimeline.sample()` 采样 | 时间线前 566ms 已到 1，后面 414ms 是空等；点击路径没有弹簧过冲；手势路径另有 spring settle |
| `chrome/MinimalPlayerMorph.kt` | 播放器 morph 几何 | `SaltPlayerTimeline` 7 通道 + `ramp()/enterRamp()/reveal()` smoothstep；全部写 `graphicsLayer` | **性能路径本身是好的**，没有逐帧 measure/layout；问题主要在固定时钟和分段显隐，不是布局 |
| `minimal/immersive/ImmersivePlayerMotion.kt` | 沉浸播放器 | `immersiveSettleSpec()`：damping 1、stiffness `(6.2/.46)^2 ≈ 181.6`，带 `initialVelocity` | 有速度继承，但临界阻尼无过冲；大面积运动偏“稳”，不够 Q |
| `minimal/immersive/port/MeloXSharedArtwork.kt` | 沉浸封面切换 | 有 stiffness 480 / damping 0.42 的封面 bump；`graphicsLayer` 绘制 | 局部已经很好；不要为了统一而重写 |
| `minimal/style/PlayerStyleTransition.kt` | 播放器样式切换 | 截图旧层 + `fade.animateTo(0, tween(240))` | 只有淡出，没有几何连续性；240ms 未走 token |

### 2.3 歌词舞台（重点）

**极简歌词 `minimal/ui/MinimalLyricsPage.kt`：**

- 当前行字号：`baseSize 20sp → activeSize 30sp`（credit 12.5→14），`tween(380/340, CubicBezier(.2,.7,.2,1))`；代码注释直接写明“纯 tween 无弹簧，不会过冲回弹”。
- 行颜色：`animateColorAsState(tween(380))`。
- 自动滚动：`animateScrollBy(distance, tween(duration, CubicBezier(.2,.7,.2,1)))`，`SCROLL_BASE_MS=240`、`SCROLL_MAX_MS=460`；`!active` 时直接 `scrollToItem`。
- 行间距/景深：`graphicsLayer { alpha = ... }` 按 index 距离读值，这部分不重组整列。
- 问题：字号动画每帧改变文本尺寸，`Column`/`LazyColumn` 要重新 measure/layout，当前行和相邻行会重排；这是“跳跃感/掉帧”的结构性来源，不是曲线不够软。滚动本身也必须 layout，但只应影响可见项。

**沉浸歌词 `minimal/immersive/port/MeloXIOSLyricsPanel.kt`：**

- 每行 `focusProgress/scaleProgress/cascadeLineProgress` 独立 `Animatable`；行切换用 `tween(lyricScaleBounceDurationMs=580, easing=...)`；模糊输出用 `tween(160, FastOutSlowIn)` 低通。
- 每行的 alpha/scale/translation 在 `graphicsLayer` 绘制期读取；还对 alpha/scale 做了量化，减少 `saveLayer` 和重组。
- 滚动同时存在 `scrollToItem`（即时）和 `animateScrollToItem`（级联）分支；首帧定位、拖动进度条、同一行重复定位会走即时路径，靠 cascade offset 掩盖跳变。
- 结论：**这是全项目最成熟的歌词动效，不建议重写**；本轮只检查“首次定位/拖动/切歌”是否还有可见硬跳，以及是否能把滚动参数收敛到 token。

**WebView 歌词舞台：**

- `src/components/app/overlays/minimal-stage/MinimalLyricsPage.tsx`：rAF + `easeOutCubic`，滚动 240–460ms；字号 CSS transition 280ms、颜色 300ms。
- `minimalStage.css`：页面 enter 420/460ms、exit 300ms，封面切换 400ms；没有弹簧。
- 如果真机播放页仍可能回退到 WebView 舞台，这部分需要和 Compose 版一起验收；如果只走 Compose，则本轮不动 Web，避免双端手感分叉。

### 2.4 底部导航

`chrome/LiquidNavMotion.kt`：

- 指示器 `position.animateTo(next, spring(dampingRatio=.78, stiffness=600), initialVelocity=speed)`。
- 支持拖动、速度继承、按压反馈；按压 `spring(1f, 1000)`，scale `spring(.6/.7, 250)`。
- 这是 Kyant0/AndroidLiquidGlass 的适配，已经是物理动效；**保留设计，只把它纳入 token 体系并做玻璃叠加场景的帧时间验证**，不建议改参数。

### 2.5 面板、菜单、弹窗

| 位置 | 用途 | 实现/参数 | 问题 |
| --- | --- | --- | --- |
| `chrome/TyPanelStyle.kt` | 原生面板/设置模态 | Enter：`spring(420/.92)` + `fadeIn(200, SheetIn)`；Exit：`tween(220, StageExit)` + `fadeOut(140)`；Scrim 260/200ms | 进出不对称；关闭仍是加速 tween，没有回弹/速度继承 |
| `chrome/LiquidPopup.kt` | 锚定菜单/弹窗 | Enter：`fadeIn(140)` + `scaleIn(spring(420/.92), .92f)`；Exit：`fadeOut/scaleOut(tween(PopupExitMs=160))` | 同上，进出不对称 |
| Material3 `ModalBottomSheet` | 设置/权益等底部弹层 | 使用 Material3 默认进出动画 | 未走 `TingYuMotion`；和原生面板手感不一致 |
| `minimal/ui/MinimalSheetMotion.kt` | 极简 sheet | 只是委托 `TyPanelMotion` | 没有独立参数，受上面影响 |

### 2.6 按压与可点击元素

`chrome/ChromePress.kt`：

- 小控件：`scaleTo` + `animateFloatAsState(spring(.9/1100))`。
- 行级控件：`tintProgress`，按下 snap 到 1，释放 `tween(220, Quick)`，取消 `tween(70, Quick)`，画圆角 tint。
- 调用规模：`chromeClickable` 76 处/31 文件；裸 `Modifier.clickable` 8 处/6 文件；`combinedClickable` 3 处/1 文件。
- 问题：同一个 App 存在“缩放”和“tint”两套反馈；用户要求二选一全 App 一致，需要先定设计口径。

### 2.7 列表、搜索、队列

- `NativeDirectoryPage.kt:463`：`animateContentSize(tween(220))`，折叠/展开会逐帧 measure。
- `NativeSearchPage.kt:202`：`animateContentSize(tween(220))`；`251` 另一处 180ms。
- `TyPanel.kt:184`：`animateContentSize(tween(190, StageExit))`。
- `MinimalQueueSheet.kt:321`、`MeloXQueuePanel.kt:96`：`animateItem()` 默认动画，项增删/移动不受 token 控制。
- 这些是明确的“动画中改布局尺寸”，应优先改成 `animateItem`/固定尺寸 + graphicsLayer，或至少限制在短列表/折叠容器内。

### 2.8 封面与切歌

- `minimal/cover/CoverStackMotion.kt`：自定义半隐式欧拉弹簧 `stiffness 340 / damping .9`；离场/补位用 ease-out cubic，释放速度用最近 100ms 采样。**已经比全局 spring 更物理，保留。**
- `MinimalCoverPage.kt`：歌曲信息用 `Crossfade(tween(280))`，元信息 90/130ms linear fade；封面主路径没有明显旧图闪烁证据。
- `MeloXSharedArtwork.kt`：沉浸封面 bump 为 stiffness 480 / damping 0.42，已针对绘制分配做过缓存。
- 结论：切歌闪旧图更可能是封面加载/状态切换首帧问题，不是曲线问题；本轮只做真机录屏确认，不盲目改封面架构。

### 2.9 车机/共享代码

- 车机与手机共享 `ComposeChromeHost`、`PlayerPanelState`、`MinimalPlayerMorph` 等路径；目前没有独立车机动效 token。
- 改造时必须保持手机参数默认，车机可读同一 token 但用更克制的档位；不能因为手机加弹簧导致车机大屏出现大幅过冲。
- 本轮盘点未改代码，车机行为未受影响。

### 2.10 动画 API 最集中的文件

只列总调用数 ≥6 的前 10 个文件，用来判断改造优先级；完整逐行清单可按需导出。

| 文件 | tween | spring | 高层动画 API | TingYuMotion 引用 | 合计 |
| --- | ---: | ---: | ---: | ---: | ---: |
| `minimal/immersive/port/MeloXIOSNowPlayingScene.kt` | 14 | 15 | 31 | 0 | 60 |
| `chrome/ComposeChromeHost.kt` | 31 | 1 | 13 | 26 | 45 |
| `minimal/ui/MinimalToolsSheets.kt` | 24 | 0 | 12 | 0 | 36 |
| `chrome/TyPanel.kt` | 13 | 0 | 12 | 2 | 25 |
| `minimal/immersive/port/MeloXIOSLyricsPanel.kt` | 17 | 1 | 5 | 0 | 23 |
| `chrome/DiscoverySettingsControls.kt` | 11 | 0 | 8 | 2 | 19 |
| `chrome/NativeDirectoryPage.kt` | 7 | 0 | 9 | 0 | 16 |
| `minimal/immersive/port/MeloXSharedArtwork.kt` | 2 | 5 | 8 | 0 | 15 |
| `minimal/immersive/port/MeloXNowPlayingCoreControls.kt` | 3 | 2 | 8 | 0 | 13 |
| `chrome/NativeSearchPage.kt` | 4 | 0 | 6 | 0 | 10 |

## 3. 性能与重组风险

| 风险 | 位置 | 说明 |
| --- | --- | --- |
| 动画中 measure/layout | `MinimalLyricsPage` 字号 20→30sp；`animateContentSize` 4 处；`animateItem` 2 处 | 字号变化会改变行高，列表重排；`animateContentSize` 每帧测量容器 |
| 每帧重组 | `MinimalLyricsPage` 字号/颜色在组合期读；`MeloXNowPlayingCoreControls` 注释明确警告组合期读 Animatable 会每帧重组整颗按钮 | 应改为绘制期 `graphicsLayer`/Canvas 读值，或 `derivedStateOf` 收窄 |
| 全屏离屏层 | 沉浸播放器转屏交叉淡变历史实测：两套全屏 `saveLayer`，iQOO 15/120Hz 下 `Janky 3–7 (2.8–4.6%)`、`p99 32–53ms` | 已有优化（入场 alpha=1、出场 90ms），但说明玻璃/大面积淡变叠加是真实瓶颈；本轮动画期间不能新增全屏 layer |
| 玻璃采样 + 歌词滚动叠加 | `LiquidNav`/`Haze`/`Backdrop` + `MinimalLyricsPage` | 需要用真机帧时间验证；不能为了动画关闭玻璃材质 |
| 逐行模糊 | `MeloXIOSLyricsPanel` | 已做 alpha/scale 量化和 160ms 低通；不要再叠加新模糊 |
| 列表项动画 | `animateItem` 默认 | 默认 spring 不一定符合统一手感，且大量项同时动画可能掉帧 |

已有 `FrameWindowStats`（P50/P90/P95/P99、layout/draw 均值）和 `MinimalFrameProbe`（帧均/卡顿占比/峰值），可直接作为诊断入口；`GraphicsProbe` 只统计 WebView 生命周期，不是帧时间。

## 4. 硬切/无过渡清单

明确的：

1. **预测性返回没有预览**：`chrome/CommittedBackHandler.kt` 的 `PredictiveBackHandler` 只 `progress.collect { }`，手势进度被丢弃，松手才执行 `onBack()`；没有“跟手缩小、露出上一页、松手回弹”。
2. **设置页 `settingsLayerTransform` 的 scale 目标为 1f**：看似有缩放层，实际只承担“保持两页在场”的时钟；真正位移仍是 tween。
3. **`PlayerStyleTransition`**：旧样式只做 240ms 截图淡出，没有几何/缩放连续性；快速切换会像“闪一下旧画面”。
4. **`MinimalLyricsPage` 非 active 时 `scrollToItem`**：页面不可见时无感；如果可见时被触发，会是硬跳，需要真机确认。
5. **沉浸歌词首帧/拖动/同一行定位的 `scrollToItem` 分支**：已有 cascade offset 掩盖，但快速拖动进度条时仍可能出现一帧跳变，需录屏确认。

不构成硬切、但需要统一的：

- Material3 底部弹层默认进出。
- `TyPanel`/`LiquidPopup` 的 tween 退出。
- 列表项增删默认动画。

## 5. 帧时间基线状态

**当前没有可用的真机基线。** 现有模拟器是 `sdk_gphone64_x86_64 / API 35`，安装的是旧版 `1.5.161`，不代表当前源码，也不能代表 120Hz 真机。代码里虽有历史真机数据（沉浸播放器转屏、iQOO 15/120Hz），但那是旧版本、特定场景，不能当作本轮改造前基线。

改造前需要采集三个场景：

1. **歌词滚动**：极简歌词连续自动滚动 10 行，记录 P50/P90/P99、卡顿率、最差帧、layout/measure 时间。
2. **播放器展开/收起**：迷你播放器点击展开→收起，重复 5 次；分别记录 classic 点击路径和手势路径。
3. **页面转场**：首页→歌单详情→返回，重复 10 次；记录 P99 和掉帧分布。

采集方式：真机 + `FrameWindowStats` 诊断构建，或 `adb shell dumpsys gfxinfo ... framestats` + Perfetto；报告里给出改造前后同场景对比。没有真机数据前，不宣称“已提升帧率”。

## 6. 建议的 Motion Tokens

以下数值是**起点**，最终以真机手感微调为准；全部带轻微过冲，但不超过 2%。

| 档位 | dampingRatio | stiffness | 视觉落定（约） | 用途 |
| --- | --- | --- | --- | --- |
| Fast | 0.80 | 900 | 250–300ms | 按钮按压、开关、选中态、图标反馈 |
| Standard | 0.82 | 420 | 350–420ms | 页面转场、弹窗/抽屉、列表项变化 |
| Soft | 0.80 | 180 | 520–600ms | 播放器展开/收起、封面、歌词舞台大面积运动 |

- `Fast` 的过冲约 1.5%，在 0.93→1.0 的按压缩放上只多出约 0.001，肉眼是“弹一下”，不会明显抖。
- `Standard` 的过冲约 1.1%，适合页面/面板；比现有 `520/1.0` 更有生命感，但不会像玩具。
- `Soft` 的过冲约 1.5%，周期更长，适合大面积；不建议再低阻尼，否则播放器会“弹跳过度”。
- 所有 spring 显式给 `visibilityThreshold`（Float 用 `1e-3`，像素位移用 `0.5f`），避免 VRR 设备“动画该结束却不结束”钉住刷新率。
- tween-only 时长：短 120ms（透明度/颜色微反馈）、中 200ms（常规淡入淡出）、长 320ms（主题/遮罩）。位移/缩放禁止 `LinearEasing`；`LinearEasing` 只保留给匀速旋转、进度和录制时间线采样。
- 现有 `TingYuMotion` 的 `Soft/Standard/Quick/Emphasized` 曲线可保留给 tween 场景；新增三档 spring 作为主入口，不再新增页面级魔法数。

## 7. 建议改造范围（分批，可回滚）

### 第一批：规范 + 核心场景

1. **建立唯一 MotionTokens**：在 `TingYuMotion.kt` 增加 Fast/Standard/Soft 三档 spring 和 120/200/320ms 时长；`motionTokens.ts`/CSS 同步；删除/转发旧常量，避免两套规范并存。
2. **页面转场**：`ComposeChromeHost` 的 PUSH/POP/TAB 改为 Standard spring + 轻微 scale（0.985→1）+ fade；保留方向感；设置页删除无效的 `scale 1f` 时钟，统一走同一转场。
3. **播放器**：
   - 保留 `SaltPlayerTimeline` 的 7 通道几何和椒盐展开设计，不重写 `MinimalPlayerMorph`。
   - 点击展开：把 980ms 固定时钟改为可打断的 Soft spring 时间映射，或至少裁掉 566ms 后的 414ms 空等；手势路径继承速度。
   - 关闭：与展开共用 Soft spring，支持中途反向；不再用 500ms tween。
   - 保留 `MeloXSharedArtwork` 的 stiffness 480 / damping 0.42 封面 bump，不动其绘制缓存。
4. **歌词**：
   - 极简歌词：滚动改弹簧/速度继承；字号动画保留视觉设计，但评估是否能改成 `graphicsLayer` scale + 固定槽高，避免每帧行高重排；颜色/景深过渡统一 ease-out。
   - 沉浸歌词：不重写；只修首帧/拖动/同曲重定位的硬跳，参数收敛到 token。
5. **底部导航**：保留 `LiquidNavMotion`，只接入 token，验证玻璃 + 歌词滚动叠加帧时间。

### 第二批：页面/面板/列表/按压

6. 预测性返回：接入手势进度，页面跟手缩小、露出上一页，松手用 Standard spring 完成/回弹。
7. `TyPanel`/`LiquidPopup`/Material3 sheet：进出统一 Standard spring，去掉 enter spring + exit tween 的不对称；遮罩淡入淡出统一 200/120ms。
8. 列表：移除 `animateContentSize` 的逐帧测量；能用 `animateItem` 的用 `animateItem`，折叠容器改固定高度 + graphicsLayer；队列项动画统一 Standard。
9. 按压：先定“缩放 or tint”口径；若统一缩放，行级改成 0.995 轻微 scale（不做整行 tint）；若统一 tint，图标按钮也去掉 scale。不要两套混用。
10. 封面/样式切换：`PlayerStyleTransition` 的 240ms 截图淡出加轻微 scale/圆角过渡；不改变封面架构。

### 第三批：WebView 舞台 / 车机

11. 仅当手机仍可能走 WebView 舞台时，把 `MinimalStage.tsx` 的 rAF `easeOutCubic` 和 `MinimalLyricsPage.tsx` 的滚动/字号改成同源曲线（CSS cubic-bezier 可做过冲，不引新库）。
12. 车机共享代码只读 token；大屏用更克制的 Standard，不做大幅过冲；单独构建验证。

### 不纳入本轮

- 可视化器/Canvas 电平、Folia 背屏 LED、主题皮肤绘制：属于内容渲染，不是 UI 转场；除非它们和页面转场共用时钟。
- 液态玻璃材质实现（Kyant0 backdrop/Haze）：不动；只测动画期间帧时间。
- 播放器/歌词业务逻辑、页面结构、视觉设计：不动。

## 8. 需要你确认的 5 件事

1. **播放器**：优先“保留椒盐录制轨迹，只改时钟/可打断/收尾微过冲”，还是允许直接用统一 Soft 弹簧重算轨迹？我建议前者，风险小、观感最接近现有设计。
2. **歌词字号**：保留 20→30sp 的字号动画（会有 layout 重排），还是改成 `graphicsLayer` 缩放 + 固定槽高（更流畅，但行距视觉会变）？这决定歌词舞台的性能上限。
3. **按压反馈**：全 App 统一“缩放”还是“tint”？如果必须二选一，我建议图标/按钮缩放、列表行只做极轻 scale；但这仍是两档，需要你确认是否接受。
4. **WebView 舞台**：手机当前是否还会走 Folia/WebView 歌词舞台？如果会，第三批要做；如果只走 Compose，先不动 Web，避免双端分叉。
5. **真机基线**：改造前能否连一台 120Hz 真机（或你常用的 iQOO）跑三个场景的帧时间？没有真机数据，验收只能给“代码路径 + 模拟器”，不能宣称 120Hz 不掉帧。

确认后我按“第一批 → 验收 → 第二批 → 验收”推进；每批独立提交、可单独回滚，最终只推 `private_beta`，不动 stable。
