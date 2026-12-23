# Miuix 动效参数对标与采用记录

日期：2026-12-12
上游：[compose-miuix-ui/miuix](https://github.com/compose-miuix-ui/miuix)
固定 commit：`5acd6ecc63fefdd81686c71989ff90f6944b2497`
许可：Apache-2.0
本地快照：`C:\Users\DELL\Doubao\chats\2026-12-12\new-chat\miuix-src`

## 0. 结论

本轮只吸收 Miuix 的**物理参数和时序**，不引入依赖、不替换组件、不改视觉几何。

采用范围：

- 面板/底部抽屉：`SheetMotion` 的 slide 弹簧、遮罩 300/250ms。
- 居中弹窗：`DialogMotion` 的进入弹簧、200ms 退出。
- 锚定菜单：`GlassMotion` 的 popup morph 进入、popup exit 退出。
- 普通下拉/选择弹层：`GlassMotion` 的 popup enter/exit、80/150ms 淡入淡出。
- 底部导航指示器：`GlassMotion` 的 leading 弹簧。
- 按压反馈：`GlassPress` 的按下/松开弹簧；缩放幅度仍用听屿自己的值。
- 页面转场（第二轮）：500ms `NavSettleEasing(.8,.95)`，进入页全宽、被覆盖页 25% 视差 + alpha .9，保留前进/后退方向。
- 开关/滑杆（第二轮）：拇指位置/轨道颜色/按压缩放、拖动/松手/拇指缩放。

保留范围：

- 播放器椒盐录制轨迹、歌词固定槽高与滚动、封面切换。
- 所有视觉几何（弹层 .92/.96、行级 .995、紧凑控件 .93、Dialog .94→1.0）。
- overscroll：听屿没有全局 `OverscrollFactory`，只有局部 haptic nested scroll；不直接套 Miuix 的 `SpringEngine`。
- 液态玻璃材质实现与采样路径。

## 1. Miuix 原始参数

`MiuixEasing.folmeSpring(damping, response)` 的换算：

\[
\text{stiffness} = \left(\frac{2\pi}{\text{response}}\right)^2
\]

| 组件/场景 | 阻尼比 | response (s) | stiffness | 其他 |
|---|---:|---:|---:|---|
| Sheet slide | .90 | .38 | 273.396 | threshold .00005 |
| Sheet settle（Default） | .85 | .40 | 246.740 | — |
| Sheet settle（Glass） | .85 | .35 | 322.273 | — |
| Sheet drag dismiss（Default） | .85 | .40 | 246.740 | — |
| Sheet drag dismiss（Glass） | .90 | .38 | 273.396 | — |
| Dialog enter（底部式） | .82 | .30 | 438.649 | threshold .001 |
| Dialog enter（居中/大屏） | .80 | .30 | 438.649 | 起始缩放 `max(.8, 1 - 60/longerSide)` |
| Dialog exit | — | — | — | 200ms `DecelerateEasing(1.5)` |
| Dialog scrim in/out | — | — | — | 300ms / 350ms `DecelerateEasing(1.5)` |
| Dialog Glass enter | .84 | .30 | 438.649 | — |
| Dialog Glass exit | .97 | .33 | 362.520 | 打断时 .97/.45 → 194.955 |
| Dialog Glass scrim | — | — | — | 100ms linear |
| Sheet scrim in | — | — | — | 300ms `DecelerateEasing(1.5)` |
| Sheet scrim out | — | — | — | 250ms；Default 减速，Glass 加速 |
| Nav indicator leading | .70 | .40 | 246.740 | 双弹簧前缘 |
| Nav indicator trailing | .75 | .50 | 157.914 | 双弹簧后缘 |
| Nav drag follow | 1.0 | .15 | 1754.600 | — |
| Nav press enter | 1.0 | .20 | 986.960 | — |
| Nav press exit | .95 | .35 | 322.273 | — |
| Nav show/hide | 1.0 | .30 | 438.649 | — |
| Glass default | .95 | .35 | 322.273 | — |
| Popup enter | .80 | .28 | 503.551 | 缩放 .2 |
| Popup exit | .95 | .20 | 986.960 | 缩放 .5 |
| Dialog enter（Glass） | .95 | .35 | 322.273 | — |
| Dialog exit（Glass） | .95 | .15 | 1754.600 | — |
| Scale in | .60 | .35 | 322.273 | — |
| Scale out | .75 | .20 | 986.960 | — |
| Popup morph | .82 | .33 | 362.520 | — |
| Transform bounds enter | .80 | .40 | 246.740 | — |
| Transform bounds exit | .80 | .28 | 503.551 | — |
| Arc bounds enter | .80 | .35 | 322.273 | — |
| Arc bounds exit | .80 | .22 | 815.670 | — |
| Fade in | — | — | — | 80ms linear |
| Fade out | — | — | — | 150ms linear |
| Glass press down | .99 | .15 | 1754.600 | 缩放 `max((shortSide - 10dp)/shortSide, .9)` |
| Glass press up | .99 | .30 | 438.649 | — |
| Sink press | .80 | 600 (stiffness) | 600 | 缩放 .94，160dp 参考尺寸 |
| Overscroll | 1.0 | .40 | 246.740 | 高速 .55 → 130.507 |
| Nav live commit/cancel | 1.0 | — | 146 | 仅手势松手弹簧，非程序化页面曲线 |
| Nav programmatic | .95 | .80 | 等效 246.74 | 500ms `NavSettleEasing(.8,.95)`，周期按 500ms 换算 |

> 表中仅列本轮读取并复核过的值；未采用的条目保留在表内用于对照。

## 2. 听屿现值（改造前）

来源：`android/app/src/main/java/io/github/huleixin/tingyu/chrome/TingYuMotion.kt`

| Token/场景 | 阻尼比 | stiffness | 时长/其他 |
|---|---:|---:|---|
| `FastSpring`（原按压） | .80 | 900 | threshold .001 |
| `StandardSpring` | .82 | 700 | threshold .001 |
| `SoftSpring`（歌词） | .80 | 180 | threshold .001 |
| `StandardOffsetSpring`（页转） | .82 | 700 | IntOffset(1,1) |
| `SettingsSpring` | .82 | 1400 | 1.5.331 已删除；1.5.330 手机设置页实际用它 |
| `PanelDamping/PanelStiffness` | .92 | 420 | — |
| `PanelExitMs` | — | — | 190ms |
| `PopupExitMs` | — | — | 160ms |
| `SheetInMs` | — | — | 260ms |
| `PushMs` | — | — | 240ms |
| `SettingsPageMs` | — | — | 280ms；1.5.331 已删除，仅保留历史口径 |
| `TabInMs/TabOutMs` | — | — | 200/180ms |
| `ShortMs/MediumMs/LongMs` | — | — | 120/200/320ms |
| 导航指示器 | .78 | 600 | threshold .001 |
| `LiquidPopup` | .82 | 700 | 缩放 .92→.96，120ms fade |
| `TyPanelMotion` | .82 | 700 | 0.6/0.55 屏高位移，200/120ms fade |
| `TyPanelOverlay` | .92 | 420 | 进入；退出 190ms |

## 3. 逐项采用/保留表

| 项目 | 听屿现值 | Miuix 值 | 决定 | 理由 | 落点 |
|---|---|---|---|---|---|
| 底部抽屉 slide | .82/700，0.6 屏高 | .90/273.396 | **采用 Miuix** | 听屿弹簧偏硬、收尾快，Miuix 的低刚度让大面积上滑更有重量；几何位移不变 | `TyPanelStyle.kt` |
| 抽屉遮罩进 | 200ms `SheetIn` | 300ms 减速 | **采用 Miuix** | 遮罩稍慢于内容，避免背景先黑；与玻璃材质叠加时不抢帧 | `TyPanelStyle.kt` |
| 抽屉遮罩出 | 200ms `StageExit` | 250ms 加速 | **采用 Miuix（Glass）** | 退出加速更干净，和面板回落同步 | `TyPanelStyle.kt` |
| 居中弹窗进 | .92/420 | .82/438.649 | **采用 Miuix** | 阻尼略降、刚度略升，保留 .94→1.0 几何；只改手感 | `TyPanelHost.kt` |
| 居中弹窗出 | 190ms tween | 200ms `DecelerateEasing(1.5)` | **采用 Miuix** | 退出不弹簧，避免关闭时“弹一下” | `TyPanelHost.kt` |
| 锚定菜单进 | .82/700 | .82/362.520（popupMorph） | **采用 Miuix** | 菜单是触发点形变，Miuix morph 参数比通用 Standard 更贴合 | `TyPanelHost.kt` |
| 锚定菜单出 | 190ms tween | .95/986.960（popupExit） | **采用 Miuix** | 退出快速收回，减少悬浮层停留 | `TyPanelHost.kt` |
| 下拉/选择弹层进 | .82/700，120ms fade | .80/503.551，80ms linear fade | **采用 Miuix** | 弹层小、行程短，Miuix 的快速 enter 更跟手；缩放仍 .92 | `LiquidPopup.kt` |
| 下拉/选择弹层出 | .82/700，120ms fade | .95/986.960，150ms linear fade | **采用 Miuix** | 快速退出、稍长淡出，避免边缘硬切 | `LiquidPopup.kt` |
| 底部导航指示器 | .78/600 | leading .70/246.740 | **采用 Miuix leading** | 单指示器没有 trailing 拉伸，取前缘参数；过冲约 4.6%，需真机确认是否过大 | `LiquidNavMotion.kt` |
| 按压按下 | .80/900 | .99/1754.600 | **采用 Miuix** | 按下要“立刻跟手”，高刚度低过冲；缩放幅度保持听屿值 | `ChromePress.kt` |
| 按压松开 | .80/900 | .99/438.649 | **采用 Miuix** | 松开稍慢、无回弹，避免列表行抖动 | `ChromePress.kt` |
| 行级按压缩放 | .995 | Miuix glass floor .9 / sink .94 | **保留听屿 .995** | 用户已锁定“全 App 极轻缩放”，Miuix 的 .9/.94 会明显改变视觉 | `ChromePress.kt` |
| 紧凑控件缩放 | .93 | 同上 | **保留听屿 .93** | 同上；只换弹簧 | `ChromePress.kt` |
| 页面转场 | 240ms `StandardOffsetSpring` + 方向 | 500ms `NavSettleEasing(.8,.95)`；进入全宽、被覆盖页 25% 视差 + alpha .9 | **采用 Miuix（第二轮修正）** | 第一轮把 `146/500ms` 误读为程序化曲线；实际 146 是手势 commit/cancel 的 live spring，程序化是 500ms baked easing。方向感由目标页/源页角色决定，不依赖 Miuix 深度轴 | `ComposeChromeHost.kt` / `SettingsRouteMotion.kt` |
| 播放器展开/收起 | 椒盐录制轨迹 600/566ms | 无对应组件 | **保留听屿** | 用户明确要求保留录制轨迹，只改时钟/可打断/尾段过冲 | `PlayerPanelState.kt` |
| 歌词滚动/聚焦 | `.80/180` + 固定槽高 | 无对应组件 | **保留听屿** | 用户已确认现有观感；Miuix 无歌词舞台参数 | `MinimalLyricsPage.kt` |
| Overscroll | Compose 平台默认 | 自定义 `SpringEngine`，1.0/.40 | **不采用** | 听屿没有全局 overscroll factory，只有局部 haptic nested scroll；套参数需要改滚动架构，超出“只改动效参数” | — |
| Dialog 起始缩放 | .94 | .8 或动态 | **保留听屿 .94** | 改 .8 会改变弹窗视觉尺寸 | `TyPanelHost.kt` |
| Popup 缩放 | .92/.96 | .2/.5 | **保留听屿** | 改 .2/.5 会让菜单从很小/很大处出现，改变现有视觉 | `LiquidPopup.kt` |
| 液态玻璃材质 | Kyant0 实现 | Miuix glass 组件 | **不动** | 用户明确不换材质、不引依赖 | — |

补充：Miuix `SheetMotion` 的进度阈值是 `0.00005`；听屿 `TyPanelOverlay` 仍在进度低于 `0.005` 时卸载内容层（约 0.5% 行程、肉眼不可见），这样弹簧尾段继续跑完但不把整个面板留在组合里。像素位移形式用 2px 阈值，避免 `IntOffset` 的 0.00005 进度阈值无法表达。两者都不改变观感，只是更早释放不可见内容。

### 3.1 第二轮补充对照（1.5.329）

| 项目 | 听屿第一轮值 | Miuix 值 | 第二轮决定 | 理由 / 落点 |
|---|---|---|---|---|
| 页面转场时钟 | 240ms `StandardOffsetSpring`，位移 28dp | 程序化 500ms `NavSettleEasing(.8,.95)`；进入全宽，覆盖页 25% 视差 + alpha .9 | **采用 Miuix** | 第一轮把 `NavDriverSpec` 的 live spring `146/1.0` 误当成程序化曲线。500ms 是 `NavMotion.Default.programmatic`，146 只用于手势 commit/cancel。方向感由 entering/covered 角色决定，不依赖深度轴。`ComposeChromeHost.kt` / `SettingsRouteMotion.kt` |
| 设置页转场 | 240ms / `SettingsSpring` | 同上 | **1.5.330 未落地，1.5.331 采用 Miuix** | 核查发现 1.5.330 手机设置二级/三级仍走 `SettingsSpring(1400/.82)` 的 slot `graphicsLayer.translationX`，`SettingsPageMs=280` 只用于底栏 presence；1.5.331 才把设置路由 hold 和 slot 横移统一为 500ms，`settingsPageTransform` 仍保留 `.using(null)`。 |
| 开关拇指位置 | 无位置弹簧（瞬时换值） | `.6 / response .346` → stiffness 329.9 | **采用 Miuix** | `Switch.kt` 的 `ThumbPositionSpring`；`SettingsSwitchGlyph` 用 `MiuixSwitchThumbSpring`。 |
| 开关轨道颜色 | 无颜色过渡 | `.99 / 438.6` | **采用 Miuix** | `animateColorAsState` + `MiuixSwitchTrackSpring`；减少动态效果时 `snap()`。 |
| 开关按压缩放 | 无 | 1.127，`.6 / 987` | **采用 Miuix** | `SettingsItem` 新增 `onPressedChange`，仅 `SettingsSwitch` 接线；Canvas 半径缩放，不改布局。行内 toggle 仍复用位置/颜色动画。 |
| 滑杆拖动进度 | 无拖动专用弹簧 | `.9 / 1755 / .0001` | **采用 Miuix** | `Slider.kt` 的 `DraggingProgressAnimationSpec`。 |
| 滑杆松手/外部更新 | 无 | `.96 / 322 / .0001` | **采用 Miuix** | `SettlingProgressAnimationSpec`；`visualProgress` 只用于绘制。 |
| 滑杆拇指缩放 | 1.1875（手选） | 1.127，`.6 / 987` | **采用 Miuix** | `Slider.kt` 实际目标 1.127；保留 8dp 基础半径，视觉最大值从 9.5dp 变为约 9.02dp。 |
| 尺寸动画 ×4 | 220/220/180/190ms | 无 `animateContentSize` preset | **保留 tween，收进 token** | 尺寸动画必须改布局，不能用弹簧过冲；`SizeMediumMs=220`、`SizeShortMs=180`，`TyPanel` 仍 `PanelExitMs=190`。 |
| `animateItem` ×2 | Compose 默认 | Miuix demo 也用默认 `Modifier.animateItem()` | **保留默认** | 未找到显式 placement/fade 参数；不额外覆写。`MinimalQueueSheet.kt` 拖动行仍关闭动画。 |
| Overscroll | 平台默认 | 自定义 `OverscrollFactory` + `SpringEngine` | **本轮不落地** | 不是参数替换：需要移植 effect/node/engine 约 330–400 行，并与现有面板 drag、`meloXEdgeOverscrollHaptic`、Android 12 拉伸协调；只能覆盖 Compose 滚动容器，覆盖不了 WebView 舞台。详见第 7 节。 |
| 预测性返回跟手预览 | commit-only，`LocalSettingsPredictiveBack=null` | `NavPredictiveBackDriver` 每帧 `snapToFinger` | **本轮未落地，架构原因见第 7 节** | 路由宿主只组合 confirmed slot，上一页不是 live composition；不能用假缩放冒充。 |

## 4. 代码中的来源标注

- `TingYuMotion.kt`：每个 `Miuix*` token 上方注释写明 `response`、换算后的 `stiffness` 和 Miuix 文件路径。
- `TyPanelStyle.kt` / `TyPanelHost.kt` / `LiquidPopup.kt` / `LiquidNavMotion.kt` / `ChromePress.kt`：使用点注释写明组件和源文件。
- `third_party/miuix/LICENSE`：Apache-2.0 原文。
- `third_party/miuix/PROVENANCE.md`：commit、文件映射、适配范围。
- `THIRD-PARTY-NOTICES.md`：仓库级声明。

## 5. 未采用项与后续

1. **Overscroll**：需要自定义 `NestedScrollConnection` + 弹簧引擎，属于滚动架构改动，列为后续专项。
2. **底部导航 trailing**：当前是单指示器，已保留 `MiuixNavIndicatorTrailSpring` 作为未来双弹簧参考；若真机觉得 leading 过冲过大，可回退 `.78/600` 或改用 `.75/.5` 折中。
3. **Miuix Nav 500ms 转场**：第二轮已采用；`146/1.0` 只保留为 live gesture commit/cancel 弹簧，程序化页面使用 500ms `NavSettleEasing(.8,.95)`。
4. **Miuix Dialog 动态起始缩放**：会改变视觉尺寸，不采用。
5. **Miuix popup .2/.5 缩放**：会改变菜单观感，不采用。

## 6. 验证边界

- 本轮为参数替换，不改变布局、颜色、材质和功能逻辑。
- 车机工作区 `D:\tingyu-drive` 有独立的 `TingYuMotion.kt` 副本，本轮未同步手机 token；车机 `-AndroidOnly` 构建通过，现有车机动效参数未变。
- 真机手感（尤其底部导航 4.6% 过冲、按压 1754 刚度是否过“硬”）需用户安装内测确认。
- 模拟器帧时间只作为趋势，不宣称 120Hz 真机达标。

### 6.1 本轮自动化结果

- `:app:compileDebugKotlin` 通过。
- `:app:assembleDebug` 通过。
- `:app:assembleRelease` 通过；APK `versionName=1.5.328`、`versionCode=544`，签名证书 SHA-256 与正式证书一致。
- 全量 `:app:testDebugUnitTest`：1977 项，7 项失败、1 项跳过；7 项均为既有基线（6 项 UI/源码护栏 + USB 缓冲波动），无新增失败。`SettingsModalExitTest` 在本轮改造中曾因弹层退出变长失败，已通过“不可见尾段提前卸载”修复并通过。
- 车机 `Build-Drive.ps1 -AndroidOnly`：见发布报告；未做完整 Rust/真车验证。

### 6.2 未验证项

- 未做 120Hz 真机帧时间；模拟器硬件 GPU 只用于视觉走查。
- 未实测车机大屏上的 Miuix 参数观感；车机仍是独立旧 token，手机参数未同步过去。
- 底部导航单指示器 vs Miuix 双弹簧的过冲差异，需真机判断是否回退。

### 6.3 内测发布

- 渠道：`private_beta`；版本 `1.5.328 (544)`；releaseId `rel-private_beta-1.5.328-544`。
- policyRevision：`220`（发布前 219）；`updateEnabled=true`。
- APK SHA-256：`89747729e8420c444029fa492a8170a368ba0fd56540dbe4e7b87cfcd1f78775`；大小 56,305,053 bytes。
- 签名证书 SHA-256：`a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d`，未换签名。
- 主/备节点完整下载与 Range 回验通过；`stable` 仍为 `1.5.325 (541)`、policyRevision 29；`testing` 未动（1.5.84 / 300）。
- 车机 `Build-Drive.ps1 -AndroidOnly` 通过，APK 65,319,646 bytes；仍是既有体积 warning，不是本轮引入。

## 7. 第二轮复核与架构结论（1.5.329）

### 7.1 Miuix 页面转场：上一轮读法修正

上一轮把 `NavDriverSpec` 的 `146 / 1.0 / 500ms` 当成一条页面曲线，导致“146 临界、500ms baked”混在一起。复核后拆成两层：

- **程序化 push/pop**：`NavMotion.Default.programmatic = Tween(500, NavProgrammaticEasing)`；`NavProgrammaticEasing = NavSettleEasing(response=.8, damping=.95)`。
- **手势 commit/cancel**：`NavMotion.Default.commit/cancel = Spring(damping=1, stiffness=146, visibilityThreshold=.0025)`，只用于松手后的 live settle，不是页面视觉时钟。
- **几何**：`NavTransitions.MiuixDefault` 进入页 `translationX = +width → 0`；被覆盖页 `translationX = -width*.25`、`alpha = 1 - .1*coverProgress`；默认 preset 无缩放。
- **缓动采样**：`transform(0)=0`、`.1≈.1897`、`.2≈.4794`、`.5≈.9233`、`1≈.99933`，与 Miuix 文档“前 1/5 行程约 48%、长尾、无回弹”一致；没有把 `146` 当作页面 stiffness。

采用落点：

- `TingYuMotion.MiuixNavProgrammaticMs=500`
- `TingYuMotion.MiuixNavProgrammaticEasing`（`NavSettleEasing` 的 Kotlin 端口，Apache-2.0 标注）
- `ComposeChromeHost.kt` 的 `PUSH/POP`：全宽进、25% 视差、alpha .9、无额外缩放
- `SettingsRouteMotion.settingsPageTransform`：同一 500ms 时钟
- `TyPanelHost` 的整页面板进出也改用 500ms 时钟，但保留原有小位移几何，不冒充主路由整页转场

### 7.2 Overscroll 评估（本轮未落地）

Miuix 的 overscroll 是一套滚动架构，不是四个数字：

- `miuix-ui/.../utils/OverscrollFactory.kt`：`OverscrollFactory` + `MiuixOverscrollEffect` + `OverscrollNode`（layout translation）。
- `Overscroll.kt`：`overScrollOutOfBound` 的 pointer/nested-scroll 节点。
- `SpringUtils.kt`：`SpringMath.obtainDampingDistance`、`SpringEngine` Euler 积分、临界阻尼 1.0、标准周期 .4s、高速 .55s、1px 阈值。
- 还依赖 `LocalPullToRefreshState`、`LocalBottomSheetNestedScrollConnection` 与 Android 12 平台拉伸协调。

接入成本与障碍：

1. 需要新增约 330–400 行 Kotlin（effect + engine + node），并处理 `LocalOverscrollFactory` 实验 API。
2. 只能覆盖 Compose 滚动容器；听屿的歌词舞台是 WebView/React，列表在 WebView 内的滚动不会被这个 factory 接管，会出现“原生列表有回弹、舞台没有”的割裂。
3. `TyPanel`/底部抽屉已有自己的垂直 drag 与 `NestedScrollConnection`；`MeloXQueuePanel`/歌词页还有 `meloXEdgeOverscrollHaptic`。全局 factory 会与这些手势争夺边界，需要先定义优先级和 handoff。
4. 当前没有 `LocalPullToRefreshState`/`LocalBottomSheetNestedScrollConnection` 这套协调层；直接移植会把面板关闭手势和下拉刷新一起改坏。

结论：**本轮不落地**，列为独立专项。建议改动范围：新增 `TingYuOverscrollFactory.kt`（端口 + Apache-2.0 标注）、在 `ComposeChromeHost` 的 `setContent` 根部提供 `LocalOverscrollFactory`、为 `TyPanel`/队列面板补 handoff 测试；验收用模拟器滚动 + 真机 120Hz，不以“弹簧参数看起来像”代替。

### 7.3 预测性返回跟手预览（本轮未落地）

现状：

- `CommittedBackHandler.kt` 用 `PredictiveBackHandler` 只 `progress.collect { }`，松手后才 `onBack`，是 commit-only。
- `SettingsRouteMotion.predictiveBack` 永远 `null`；`LocalSettingsPredictiveBack` 没有消费者。
- `NativeRouteMotion.previous(key)` 有轨迹，但主路由只组合 `routeTransition` 的 confirmed slot；`NativePageRetention` 只保存模型/`SaveableState`，没有“上一页 live composition”层。

为什么不能用一个局部手势补丁完成：

1. 要跟手露出上一页，必须让 `AnimatedContent` 在**未确认返回**时把 `targetState` 切到上一页；这会把上一页重新组合，并挂载它的 `SaveableStateProvider`、`LocalCoverScope`、设置页 provider、全局 modal host、页面导航/绘制钩子。
2. 上一页和当前页同时 live 会争抢 `rememberSaveable` key、焦点、滚动位置和嵌套 `BackHandler`；如果只复制 `NativePageView` 而不复制这些宿主，视觉上像上一页，交互和状态却是假的。
3. 正确方向是 `SeekableTransitionState` + `rememberTransition`，让 route host 真正 seek 到上一页，并把栈改成“可保留的 live page layer”；这是一次路由宿主重构，不是动画参数改动。必须先解决页面状态隔离和返回栈所有权，再谈手感。

本轮没有用“缩小当前页 + 黑色遮罩”冒充预览；这不符合“露出上一页”的验收。列为后续专项，建议与 `NativeRouteMotion.previous()`、`NativePageRetention` 的按 key 查找一起做。

### 7.4 tween 盘点

扫描口径：`android/app/src/main/java/io/github/huleixin/tingyu` 下所有 `.kt` 的 `tween(` 调用（含 `durationMillis=` 命名参数），不是只算 `animate*AsState`。

- 当前总数：**193**
- 第一参数直接引用 `TingYuMotion.*`：**33**
- 仍为数字/局部参数/`durationMillis=`/局部 spec 变量：**160**
- 与用户给出的 174 基线差异：本轮及 1.5.327/1.5.328 新增了页面转场、开关/滑杆、尺寸动画等调用，扫描总量漂移到 193；不能再用 174 直接相减。按“当前源码里还有多少没进 token”口径，**剩余 160 处**。
- 其中页面转场 2 处已从 240ms 字面量改为 token；4 处 `animateContentSize` 全部改为 `SizeShortMs`/`SizeMediumMs`/`PanelExitMs`；`animateItem` 2 处保留 Compose 默认，不计入 tween。
- 未统一的大头仍在 `MeloX*` 播放器/歌词移植层、`ComposeChromeHost` 的局部 fade、`MinimalCoverPage`、`PlayerPanelState` 等；下一轮按“页面/播放器/歌词/设置”分批收，不一次性改 160 处。

### 7.5 构建、测试与内测发布（1.5.329）

- `:app:compileDebugKotlin` 通过；`:app:assembleRelease` 通过（2026-12-12）。
- 全量 `:app:testDebugUnitTest`：**1977 项，6 项失败、1 项跳过**。6 项均为既有基线：`ChromePressIndicationTest.bottomBarAndSongRowsUseTheSharedPressFeedback`、`DiscoveryPresentationTest.heroAndRadarsFitFourThemesAndSmallScreenWithLargeFont`、`GuiyuDockTest.guiyuEmbeddedMiniPlayerShowsLiveLyricsFallsBackAndPreservesAcrossDockSwitch`、`PadPagesTest.playerReusesCoverAndLyrics`、`PlayerOverlayThemeTest.qualityUsesGlobalThemeAndKeepsActions`、`MinimalCoverStackTest.previousInsertLandsWithItsOwnArtwork`。`PadSettingsDetailTest.pushAndPopUseFullPaneBoundsAndOutgoingSnapshots` 的旧 400ms 断言已按 500ms 页面时钟更新，单测与全量均通过。
- `npm run audit:motion`：71 项检查中 4 项既有 FAIL（`one actual cover in overlay`、`search and hotlist`、`settings reorder`、`no unclassified Material dropdown entry`），与第一轮一致；Reviewed 70 native surface modules。
- `private_beta`：`rel-private_beta-1.5.329-545`，versionName `1.5.329`、versionCode `545`，policyRevision `221`，`updateEnabled=true`。
- APK：`D:\tingyu\source\tingyu-repo\tingyu-android\android\app\build\outputs\apk\release\app-release.apk`，56,305,045 bytes，SHA-256 `050ebb160d77498fd24f6efa019e0c8d87a25bb33cb259f14b85ca6413e81243`。
- 签名证书 SHA-256：`a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d`，未换签名。
- 主/备节点完整下载 SHA-256 与 Range 回验均通过；`stable` 仍为 `1.5.325 (541)` / policyRevision `29`，`testing` 仍为 `1.5.84 (300)` / policyRevision `10`。
- 车机 `Build-Drive.ps1 -AndroidOnly` 通过，车机 APK 65,319,550 bytes；仍是既有体积 warning，未做完整 Rust/真车验证，手机改动未同步到车机旧 token。

### 7.6 仍未验证 / 遗留

- 未做 120Hz 真机帧时间；本轮没有真机基线，不宣称 Release 帧率达标。页面转场、开关/滑杆、底栏指示器的观感需用户真机确认。
- 页面转场 500ms 比旧 240ms 明显更长；若真机觉得“慢半拍”，可只调 `MiuixNavProgrammaticMs`，不要改回线性曲线。
- Overscroll 与预测性返回跟手预览仍是架构专项，未在本轮伪装完成。
- 剩余 160 处未 token 化 tween 仍是后续分批收口项。


## 8. 第三轮更新（2026-12-12）

> 本节覆盖 7.3/7.4/7.5/7.6 的旧状态；旧段落保留用于追溯。

### 8.1 tween 口径与 A/B

- 当前精确扫描：**168 处 `tween(`**；其中 **132 A 类**、**36 B 类**。
- A 类：119 处此前已 token 化（其中 5 处本轮只调整参数）；本轮另把 13 处裸 tween 改为弹簧/尺寸弹簧，合计 132；**0 个 A 类仍写裸 duration/easing**。
- B 类：36 处，全部保留 tween/linear，逐处理由见 `MOTION_TWEEN_AB_ROUND3.md` 第 2.2 节；包括时钟、进度、旋转、电平、滚动落位、注释。
- 完整逐处表：`C:\Users\DELL\Desktop\tingyu-tween-ab-round3.csv`（168 行）。

### 8.2 Overscroll 已落地

- 端口：`chrome/TingYuOverscroll.kt`、`chrome/TingYuOverscrollSpring.kt`；根 provider 在 `ComposeChromeHost.kt:1097-1104`。
- 覆盖 Compose 滚动容器；`TyPanel` 只挂 drag handle，`meloXEdgeOverscrollHaptic` 仍走 `onPreScroll`；Android 12 平台 stretch 由自定义 factory 替换（不叠加）；首页 PullToRefresh 优先。
- WebView 歌词舞台不在 Compose 滚动体系，明确未覆盖，列遗留。
- 模拟器验证：设置页顶部下拉可见阻尼位移并回弹；`TingYuOverscrollMathTest` 通过；无崩溃日志。

### 8.3 预测性返回（1.5.330 状态）

1.5.330 仍只给方案，未改路由；1.5.331 已按第 9 节在设置页二三级灰度，旧状态保留用于追溯。

### 8.4 页面转场

500ms 保留，等真机确认后再决定是否回调。

### 8.5 1.5.330 内测发布

- APK：56,305,011 bytes，SHA-256 `CF211A8BD9B0C127322B80ACDD81AC29AD2A2A8C3946CAA465449E2D2649EE82`；`aapt2` 为 `1.5.330 (546)`，签名证书 SHA-256 未变（`a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d`）。
- `private_beta`：`rel-private_beta-1.5.330-546`，`policyRevision=222`；主/备节点完整下载 SHA-256、Range 206 均通过。
- `stable` 1.5.325 (541)/29、`testing` 1.5.84 (300)/10 未漂移。
- 全量单测 1979 项，7 失败、1 跳过；6 项既有基线，第 7 项 `UsbRound4BufferingAndConsumptionTest:506` 为音频/USB 时序域既有问题，非本轮动效回归。
- 车机独立快照 `Build-Drive.ps1 -AndroidOnly` 编译打包成功；`corresponding_source` 30.9 MB 触发既有体积门禁失败；手机改动未进入车机包，车机大屏表现待同步后单独验证。

## 9. 第四轮更新（1.5.331）

> 本节覆盖 8.1/8.3 的旧状态；旧段落保留用于追溯。

### 9.1 设置页实际路径（1.5.330）

| 入口 | 1.5.330 实际路径 | 1.5.331 |
|---|---|---|
| 其他一级页 → 设置索引 | `TAB`：`StandardOffsetSpring(700/.82)` + 200ms fade | 不变（保留页签语义） |
| 设置索引 → 二级 | `settingsLayerTransform` 的 `SettingsSpring(1400/.82)` hold + slot `graphicsLayer.translationX`，约 150–225ms | 500ms `MiuixNavProgrammaticMs/Easing` |
| 二级 → 三级（路由型） | 同上 | 500ms |
| 设置根页返回 | 同上 | 500ms |
| 底栏 presence | `SettingsPageMs=280` | 500ms |
| 平板/公告详情/蓝牙内部页 | `settingsPageTransform` 500ms | 不变，仍为内部页 500ms |

`SettingsPageMs=280` 从未驱动手机设置页横向位移；1.5.330 的“500ms 设置页”口径不成立。1.5.331 已删除 `SettingsPageMs`、`SettingsSpring`、`SettingsOffsetSpring`。

### 9.2 预测性返回

`SettingsRouteMotion` 改为 `SeekableTransitionState` + `rememberTransition`；父页由 `NativeRouteMotion.previous` 和 `NativePageRetention` 按 key 查找；`SettingsBackHandler` 仅在 `predictiveEnabled && parentPage != null` 时消费 `PredictiveBackHandler`。松手后由宿主 `PendingSettingsBack` 完成 settle 再 `commit()`，避免 outgoing slot 销毁取消手势协程；无手势 progress 的返回直接 `commit()`，让正常 500ms 时钟播放。

灰度边界：设置索引根页、无可保留父页、WebView 覆盖层、内部 modal、公告详情、蓝牙非 Main 页和平板分栏均不启用 route seek。

### 9.3 tween 口径

当前扫描 162 个调用（155 `tween(` + 7 `tween<...>`）。上一轮可核对 155 个：A119 token tween（0 已弹簧）+ B36（14 命名常量 + 22 裸数值）；第三轮另有 13 个 A 已改为弹簧/非 tween，不在 155 内。A119 是“token 化的 tween 时长”，不是“已弹簧化”；“33 处引用 TingYuMotion”是更窄的文件/调用点口径。7 个泛型调用单独列在 `MOTION_SETTINGS_ROUTE_ROUND4_2026-12-12.md`，不混入 119。

### 9.4 验证与发布

- 模拟器 Debug：设置页 push/back 3 次，392 帧、47 janky（11.99%）、50th 24ms、90th 46ms、95th 65ms、99th 101ms；未经 120Hz 真机验证，不作 Release 结论。
- 全量单测：1979 项、6 失败、1 跳过，均为既有基线；设置路由/返回定向测试通过。
- Release：`1.5.331 (547)`，56,321,429 bytes，SHA-256 `2420e955db41c1df17efa5ca780a44a3fff36c0e83dc6402ebefb94f7889c3c9`；签名证书 SHA-256 未变。
- `private_beta`：`rel-private_beta-1.5.331-547`，policyRevision 223，主/备节点完整下载 SHA-256 与 Range 206 均通过；`stable` 1.5.325(541)/29、`testing` 1.5.84(300)/10 未动。
