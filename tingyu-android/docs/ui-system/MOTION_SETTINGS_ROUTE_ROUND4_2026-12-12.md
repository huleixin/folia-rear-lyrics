# 设置页转场与预测性返回：第四轮核查/改造（1.5.331）

日期：2026-12-12
范围：设置页一级/二级/三级进出、tween 口径复核、设置页二三级预测性返回灰度。
约束：不改功能、页面结构、视觉设计；不引入 Miuix 依赖；只推 `private_beta`。

## 1. 1.5.330 的实际设置转场路径

用户反馈“设置各页面进出还是原样”成立。手机设置路由没有真正使用 `MiuixNavProgrammaticMs=500` 的 `NavSettleEasing`；实际是一条自定义快速弹簧路径。

| 入口 | `NativeMotionPolicy.kind` / 分支 | 实际代码 | 1.5.330 时长/曲线 |
|---|---|---|---|
| 其他一级页 → 设置索引 `settings:index` | `TAB`；`ComposeChromeHost.kt:2043` | `tabTravel=8.dp`，`StandardOffsetSpring(700/.82)` + `tween(MediumMs=200, Quick)` 淡入/缩放 | 约 200ms 淡入 + 弹簧横移；不是 500ms |
| 设置索引 → 设置二级 | `PUSH`；`usesSettingsLayer=true`，`ComposeChromeHost.kt:2029-2031` | `settingsLayerTransform` 只做 `scaleIn/scaleOut(SettingsSpring, 1f)` 的 slot hold；真正横移在 `rememberSettingsSlotWrapperModifier` 的 `graphicsLayer.translationX` | `SettingsSpring(1400/.82)`，无固定时长；按阻尼包络约 150–225ms 视觉落定 |
| 设置二级 → 三级（路由型） | 同上 | 同上；`settingsLayerTransform` + slot wrapper | 同上，仍是 1400/.82 快速弹簧 |
| 设置根页返回 | `POP`；`usesSettingsLayer=true` | 同上 | 同上 |
| 设置页底栏 presence | `SettingsRouteMotion.navPresence` | `tween(SettingsPageMs=280, Quick)` | 280ms；只驱动底栏 presence，不驱动页面横移 |
| 平板/公告详情/蓝牙内部页 | `settingsPageTransform` | `PadSettingsPage.kt:84`、`AnnouncementUi.kt:251`、`BluetoothLyricsSettingsSheet.kt:182` | 500ms；手机主设置路由未调用 |

`SettingsPageMs=280` 的实际使用点只有底栏 presence、设置刷新延迟和设置页 nav/mini presence；它不是页面横向位移时钟。`settingsPageTransform` 的 500ms 也没有覆盖手机主设置路由。

结论：1.5.330 的“设置页”既有 200ms 的 TAB 路径，也有 1400/.82 的自定义快速弹簧路径，还有 280ms 的底栏 presence；没有一条是完整的 500ms 设置页深度时钟。

## 2. 1.5.331 改造后的实际路径

### 2.1 一级页签入口保持 TAB 语义

设置索引仍是底部一级页签。`NativeMotionPolicy.kind` 对 `home/library/search/settings:index` 之间返回 `TAB`，因此一级入口继续使用 8dp 横移 + 200ms 淡入 + `StandardOffsetSpring(700/.82)`，不强行套 500ms 页面推进。若后续要把“从其他 tab 进入设置首页”也改成满屏推进，需要单独确认，因为这会把 tab 切换改成页面推进。

### 2.2 二级/三级路由统一 500ms

`SettingsRouteMotion.settingsLayerTransform` 与 `ComposeChromeHost.rememberSettingsSlotWrapperModifier` 已统一：

- hold：`settingsLayerTransform` 使用 `tween<Float>(MiuixNavProgrammaticMs=500, MiuixNavProgrammaticEasing)`；不再使用 `SettingsSpring(1400/.82)`。
- 横移：slot wrapper 的 `graphicsLayer.translationX` 使用同一 500ms / NavSettleEasing；仍只写 `graphicsLayer`，不触发布局。
- 底栏 presence：`SettingsRouteMotion.navPresence` 改为 500ms / NavSettleEasing。
- 设置页刷新延迟：`ComposeChromeHost.kt:1162` 改为 `MiuixNavProgrammaticMs`。

Miuix 来源：`miuix-nav/.../transition/NavTransitions.kt`（`MiuixDefault`）、`miuix-nav/.../runtime/NavSettleEasing.kt`、`NavDriver.kt`（`NavDriverSpec`）；固定 commit `5acd6ecc63fefdd81686c71989ff90f6944b2497`，Apache-2.0。数值与实现保留在 `TingYuMotion.kt` 的 `MiuixNavProgrammaticMs` / `MiuixNavProgrammaticEasing`，未引入 Miuix 依赖。

### 2.3 三级/内部页的边界

- `AnnouncementUi` 列表→详情：`predictiveBack = detail == null`，详情页仍走 `settingsPageTransform` 的 500ms，但不发 route seek。
- `BluetoothLyricsSettingsSheet` 内部页：`predictiveBack = current == CarLyricsPage.Main`；非 Main 页仍是内部 500ms，不把父页误当成设置索引。
- 音乐平台账号等 WebView 覆盖层：`SettingsBackHandler` 被 `LocalWebOverlayActive` 禁用，不参与 route seek；这属于本轮明确不覆盖的 WebView/内部页边界。
- 平板分栏：`PadWindow.settingsDualPane` 下禁用 route seek，继续用原有分栏动效。

## 3. 设置页二三级预测性返回灰度

### 3.1 结构

`rememberSettingsRouteMotion(page, parentPage, predictiveEnabled)` 现在由 `SeekableTransitionState` 持有唯一确认路由时钟：

- 正常页面变化：`LaunchedEffect(destination)` 调 `seekState.animateTo(destination)`。
- 手势预览：`SettingsBackHandler` 读取 `LocalSettingsPredictiveBack`，当前页只在 `ownsBack` 时注册唯一 handler；进度写入 `seekState.seekTo(progress, parentPage)`。
- 松手提交：handler 把 `PendingSettingsBack(parent, commit)` 交给宿主；宿主 `LaunchedEffect` 用 `MiuixNavLiveSpring(1/146/.0025)` 完成 settle，然后才 `commit()`。这样即使 `AnimatedContent` 在到达父页时销毁 outgoing slot，收尾协程也不会被页面级 handler 的 dispose 取消。
- 取消：`CancellationException` 中用 `NonCancellable` 回到 origin；不提交路由。
- 无手势进度的硬件/按钮返回：不启动 live spring，直接 `commit()`，让正常 500ms 路由时钟播放。

### 3.2 父页来源

`ComposeChromeHost.previousSettingsPage()` 用 `NativeRouteMotion.previous(currentKey)` 取真实上一路由 key，再用 `NativePageRetention.find()` 取保留页面。父页可能是设置索引、上一级设置页、首页/资料库/搜索；找不到保留页时**禁用预览**，不退化为猜一个父页。

`settingsParentPage` 仅在以下条件启用：

- 当前是设置页（native settings 或 `settings:*` 子页），且不是 `settings:index`；
- 父页存在且保留帧可用；
- 非 reduced motion、无 WebView 覆盖、无 IME 隐藏底栏、非平板分栏；
- `entitlementsFromEffects` 时不启用（返回到工具页而非设置父页）。

### 3.3 灰度边界

本轮落地的是**路由型**设置二三级：设置索引→设置子页、设置子页→更深设置路由。以下仍为 commit-only 或内部 500ms，不做 route seek：

- 设置索引根页；
- 直接进入没有保留父页的设置页；
- WebView 覆盖层（音乐平台账号等）；
- 设置页内部 modal/弹层（`SettingsFlowPage` 的 `flow.modal != null`）；
- 公告详情、蓝牙内部页等 `predictiveBack=false` 的页面；
- 平板分栏。

## 4. tween 口径复核

### 4.1 当前扫描

`main` source 当前 `rg`：

- `tween(` 155 处；
- `tween<...>` 7 处；
- 合计 **162 处 / 50 个文件**。

上一轮可核对 CSV 为 168 行（A132 + B36）。第三轮把 13 个 A 调用改为弹簧/尺寸弹簧/非 tween，剩余 155 个（A119 + B36）；当前全量扫描比 155 多 7 个，差额来自本轮与上一轮扫描范围外的泛型/局部调用，不能拿 162 直接和 168 对减。

### 4.2 三档口径（上一轮 155 个可核对调用）

| 档位 | 数量 | A 类 | B 类 | 真正换成弹簧 | 仍是 tween 时长 |
|---|---:|---:|---:|---:|---:|
| 引用 `TingYuMotion` token | 119 | 119 | 0 | 0 | 119 |
| 引用其他命名常量/计算值 | 14 | 0 | 14 | 0 | 14 |
| 裸数值 | 22 | 0 | 22 | 0 | 22 |
| 合计 | 155 | 119 | 36 | 0 | 155 |

关键结论：**A 类“已 token 化”不等于“已弹簧化”**。119 个 A 类调用只是把裸时长换成了 `TingYuMotion` 的 tween 时长；第三轮已有 13 个 A 调用改成弹簧/非 tween，所以当前剩 119 个 A 仍是 tween。上一轮“33 处引用 TingYuMotion”是更窄的文件/调用点口径，不能与 119 混用。

### 4.3 当前 162 的补充说明

7 个 `tween<...>` 泛型调用单独列出，避免混入 119：

| 文件 | 行 | 调用 | 分类 |
|---|---:|---|---|
| `SettingsRouteMotion.kt` | 172 | `settingsPageTransform` slide | A，500ms token |
| `SettingsRouteMotion.kt` | 176 | `settingsPageTransform` fade | A，500ms token |
| `SettingsRouteMotion.kt` | 195 | `settingsLayerTransform` hold | A，500ms token（本轮新增） |
| `ComposeChromeHost.kt` | 2012 | pageSlide | A，500ms token |
| `ComposeChromeHost.kt` | 2016 | pageFade | A，500ms token |
| `MeloXIOSNowPlayingScene.kt` | 235 | orientation fade-out 90ms | B，转屏伴随的线性淡出；90ms 太短，弹簧会拖尾并延长离屏层存活 |
| `LiquidIcon.kt` | 23 | reduced-motion 0ms | B，reduced 时零时长替代弹簧 |

7 个泛型之外，本轮新增/替换的普通 `tween(` 还包含 slot wrapper 的 500ms 位移；其余差额按上一轮 CSV 的同一行号/片段核对后再并入下一版清单，未直接改写 A/B 总数。

## 5. 模拟器验证与边界

- 设备：Android 模拟器 `Tingyu_UI_35`（1080×2400，60Hz 模拟环境），Debug 1.5.331 源码。
- 页面：设置索引→Playback & queue→返回，重复 3 次；`dumpsys gfxinfo`：392 帧，47 janky（11.99%），50th 24ms，90th 46ms，95th 65ms，99th 101ms。
- 该数据是模拟器 Debug 数据，**不是 120Hz 真机数据**，不能用于宣称 Release 流畅度；真机手感和 120Hz 帧时间仍需用户安装 1.5.331 内测复核。
- 代码层：`slideFactorState` 只在 `Modifier.graphicsLayer { }` 与 `settingsRevealClip` 的 DrawScope 中读取，没有 `offset`/`padding`/ size 写入；页面切换只重组 slot 内容，不因每帧位移触发布局。
- 未做“旧版 vs 1.5.330 500ms”录屏对比：核查确认 1.5.330 手机设置路由并非 500ms，不存在可比的 500ms 基线；本轮 500ms 由代码参数直接保证，模拟器只验证可操作性与预览/提交/取消，不伪造对比结论。

## 6. 关联文件

- `chrome/SettingsRouteMotion.kt`：`SeekableTransitionState`、`PendingSettingsBack`、`settingsLayerTransform`、`SettingsBackHandler`。
- `chrome/ComposeChromeHost.kt`：`previousSettingsPage()`、settings parent/predictive gate、slot wrapper 500ms、TAB/PUSH 分支。
- `chrome/SettingsFullScreenFrame.kt`：`SettingsBackHandler` 的 page-level 注册和 `predictiveBack` 参数。
- `chrome/SettingsFlowPage.kt`：`predictive = flow.modal == null && flow.backPreview`。
- `chrome/AnnouncementUi.kt`、`chrome/BluetoothLyricsSettingsSheet.kt`、`chrome/PadSettingsPage.kt`：三级/内部/平板边界。
- `chrome/TingYuMotion.kt`：MiuixNavProgrammaticMs/Easing、MiuixNavLiveSpring。
- `test/.../CommittedBackHandlerTest.kt`、`SettingsRouteHostTest.kt`：预测性返回与 500ms 退出回归。

## 7. 构建与内测

- 版本：`1.5.331 (547)`；Release APK 56,321,429 bytes。
- SHA-256：`2420e955db41c1df17efa5ca780a44a3fff36c0e83dc6402ebefb94f7889c3c9`。
- 签名证书 SHA-256：`a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d`，未换签名。
- `private_beta`：`rel-private_beta-1.5.331-547`，policyRevision `223`；主/备节点完整下载 SHA-256 与 Range 206 均通过。
- 未动渠道：`stable` `1.5.325 (541)` / policyRevision `29`，`testing` `1.5.84 (300)` / policyRevision `10`。
- 全量单测：1979 项、6 失败、1 跳过；6 项均为既有基线，不能写成全绿。定向设置路由/返回测试通过。
