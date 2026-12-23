# 听屿全局动效改造报告（2026-12-11）

## 结论

按确认的五项范围完成第一批原生界面动效改造，`private_beta` 已推送并线上核验：

- 内测版本：**1.5.326 (542)**
- 发布 ID：`rel-private_beta-1.5.326-542`
- 策略版本：`private_beta` policyRevision **218**
- 更新开关：`updateEnabled = true`
- APK SHA-256：`708929dd3cd73a6b4d29751b61ab3dbfa0de6b7e757a3aa01a88a44d3ea5c02d`
- `stable` 未动：仍为 **1.5.325 (541)**，policyRevision 29
- 应用签名：`a36ef2a5…2249d`（原正式证书，未更换）
- 发布通道：仅 `private_beta`，未发布 stable / testing

## 一、盘点结论（对应原施工提示词第一步）

完整盘点见 `docs/ui-system/MOTION_AUDIT_2026-12-11.md`。核心结论不是“大量动画用了 linear”，而是：

1. 关键路径被 **固定时长 tween + 临界阻尼/阻尼过大的 spring + 录制时间线** 锁死；
2. 已有 `TingYuMotion` 规范只覆盖少数文件，大量页面各自写魔法数字；
3. 播放器展开 980ms 时钟中，前 566ms 已完成轨迹，尾部 414ms 基本空等；
4. 极简歌词用字号动画改变行高，每帧触发布局测量；
5. 页面转场 240/280ms tween，前进/后退方向感弱；
6. 底栏 `LiquidNavMotion` 已较好，不应推倒重来。

改造前扫描量：`tween(` 174 处 / 50 文件，`spring(` 50 处 / 22 文件，`TingYuMotion` 引用 52 处 / 16 文件，`LinearEasing` 22 处 / 11 文件。

改造后：`tween(` 169 处 / 52 文件，`spring(` 63 处 / 24 文件，`TingYuMotion` 引用 58 处 / 17 文件，`LinearEasing` 17 处 / 9 文件。减少的 linear 主要是页面/设置/面板/弹窗路径；剩余 tween 集中在透明度、颜色、进度等允许场景。

## 二、统一动效规范

文件：`chrome/TingYuMotion.kt`

### 弹簧三档

| 档位 | dampingRatio | stiffness | 用途 |
|---|---:|---:|---|
| Fast | 0.80 | 900 | 按钮按压、开关、选中态、小元素反馈 |
| Standard | 0.82 | 700 | 页面转场、弹窗/抽屉、列表项、面板 |
| Soft | 0.80 | 180 | 播放器展开收起、封面、极简歌词大面积运动 |

另有：

- `StandardOffsetSpring`：0.82 / 700，`IntOffset(1,1)` 阈值，用于整页位移；
- `SettingsSpring` / `SettingsOffsetSpring`：0.82 / 1400，用于设置页整屏滑入；
- `SoftOffsetSpring`：0.80 / 180，用于大面积位移；
- 旧 `SpringStiffness=520`、`SpringDamping=1` 保留给尚未迁移实现，避免一次改爆。

标准档从最初 420 提高到 700，是因为设置转场回归测试在 48ms 只走了 17.6dp，起手明显发滞；设置页再单独用 1400，48ms 可越过 28dp，符合“起步快”的目标。

### 时长三档（仅 tween 场景）

| Token | 值 | 用途 |
|---|---:|---|
| ShortMs | 120 | 颜色/透明度微反馈、弹层淡出 |
| MediumMs | 200 | 页面淡入淡出、面板遮罩 |
| LongMs | 320 | 主题色/歌词颜色渐变 |

约束：`linear` 只保留在匀速旋转、进度、录制时间线；位移/缩放/展开不再新增 linear。

## 三、逐类改造对照表

| 场景 | 改造前 | 改造后 | 关键文件 |
|---|---|---|---|
| 页面转场 | 240/280ms tween，方向感弱 | `StandardOffsetSpring` + `scaleIn/Out(.988/.992)` + 200ms fade；PUSH/POP 方向分离 | `chrome/ComposeChromeHost.kt` |
| 设置页整屏 | 280ms tween + `LinearEasing` hold | `SettingsOffsetSpring` / `SettingsSpring` 1400/.82；graphicsLayer translationX | `chrome/SettingsRouteMotion.kt`、`ComposeChromeHost.kt` |
| 经典播放器展开 | 980ms 固定线性时钟；566ms 后空等 | 600ms 时钟；前 566ms 保留录制轨迹；最后 34ms 装饰淡入 + 0.4% 微过冲 | `chrome/ClassicPlayerFrame.kt`、`chrome/SaltPlayerTimeline.kt`、`minimal/PlayerPanelState.kt` |
| 播放器封面过冲 | 无收尾过冲 | `MinimalPlayerMorph.overshoot()` 只乘到 stage canvas scale，不参与布局 | `chrome/MinimalPlayerMorph.kt` |
| 极简歌词聚焦 | 20→30sp 字号 tween，行高每帧变化 | 文字固定按基准字号排版；`graphicsLayer` 缩放；行高固定；长行按可用宽度限制最大缩放 | `minimal/ui/MinimalLyricsPage.kt` |
| 极简歌词滚动 | 固定时长 tween + CubicBezier | `SoftSpring` 180/.80 | `minimal/ui/MinimalLyricsPage.kt` |
| 歌词颜色 | 部分硬切/短渐变 | 320ms 颜色过渡 | `minimal/ui/MinimalLyricsPage.kt` |
| 全 App 按压 | 小控件 spring，行级 tint，默认不缩放 | 统一 `FastSpring`；`chromeClickable` 默认 0.995；行级无 tint；全部走 graphicsLayer | `chrome/ChromePress.kt`、`chrome/TySettings.kt` |
| 面板/抽屉 | 进入 spring，退出 220ms tween | 进出统一 Standard 700/.82；遮罩 200/120ms fade | `chrome/TyPanelStyle.kt` |
| 弹出菜单 | 进入/退出各写一套 | 进入 120ms fade + .92 scale；退出 120ms fade + .96 scale | `chrome/LiquidPopup.kt` |
| 底部导航 | `LiquidNavMotion` .78/600 | 未改参数；保留拖动、速度继承和液态玻璃 | `chrome/ChromeNavigation.kt`（未改） |

未做的事：没有全量替换 169 处 tween，也没有改 WebView 舞台内部、液态玻璃材质和页面结构。

## 四、性能与帧数据

### 采样条件

- 模拟器：`emulator-5554`，1080×2400，density 420，API 35
- 构建：Debug（非 Release/R8）
- 场景：播放器展开、底部页签切换、极简歌词自动滚动
- **改造前真机基线：按用户 2026-12-11 确认跳过**
- **未经 120Hz 真机验证；模拟器为软件渲染 + Debug，绝对值不能作为达标结论**

### `dumpsys gfxinfo` 采样

| 场景 | 采样 | 总帧 | Janky | P50 | P90 | Slow UI thread |
|---|---|---:|---:|---:|---:|---:|
| 播放器展开（新） | 3 次 | 64–85 | 26.6%–34.1% | 30–34ms | 69–105ms | 15–22 |
| 页签切换（新） | 3 次 | 15–17 | 60.0%–82.4% | 69–89ms | 150–200ms | 7–13 |
| 极简歌词自动滚动（新） | 1 次 | 582 | 41.75% | 24ms | 40ms | 102 |
| 极简歌词旧布局等效复现 | 1 次 | 186 | 51.61% | 30ms | 38ms | 9 |

说明：页签切换包含 WebView 页面首帧加载，P50 69–89ms 主要是内容加载，不是转场轨迹本身；旧布局复现的采样帧数少（动画只在切换时发生），两组不能直接比较 Janky 百分比。真实结论必须等 Release + 120Hz 真机复测。

### 代码层指标

- 极简歌词：动画期间只读 `scaleState` 到 `graphicsLayer`，不再用 `fontSize` 触发行高测量；文本测量只在行内容变化时发生一次；`animateScrollBy` 只改变滚动 offset。
- 播放器：`openingAt()` 只更新 `classicFrame` 的绘制通道；0.4% 过冲只乘到 stage canvas scale，不进入布局；`progress` 对外 clamp 到 0–1。
- 按压：76 处 `chromeClickable` 默认 0.995；缩放写在 `graphicsLayer`，不改变 size/padding。
- 页面/面板：使用 `AnimatedContent`/`AnimatedVisibility` 的位移、scale、alpha，没有新增 `animateContentSize`。
- 低端设备：现有 `LocalLiquidReduced` / `motionReduced` 分支保留；本轮没有新增“检测到卡顿就硬切”的逻辑。

## 五、截图与录屏

- 极简歌词改造前后对照：`C:\Users\DELL\Desktop\tingyu-lyrics-compare.png`
  - 左：旧实现等效复现（字号参与排版，聚焦行把槽高撑大）
  - 右：新版 `MinimalLyricsPage` 真实渲染（固定槽高 + graphicsLayer 放大）
  - 新版长行会自动限制放大倍数，示例行仍完整显示；如果希望所有行都严格 30sp，需要允许横向溢出或减少左右留白，这会改视觉设计，留待确认。
- 播放器实机截图：`C:\Users\DELL\Desktop\tingyu-player2.png`
- 模拟器录屏：`C:\Users\DELL\Desktop\tingyu-motion-demo.mp4`（页签切换 + 播放器展开/返回）

截图是 Debug 模拟器 + 调试预览页，不等于 Release 真机观感；请重点真机确认：播放器展开收尾、歌词聚焦行大小、返回手势方向感。

## 六、回归结果

| 项目 | 结果 |
|---|---|
| `:app:compileDebugKotlin` | 通过 |
| `:app:assembleDebug` | 通过 |
| `node tools/release-cli.mjs build` | 通过，1.5.326 (542)，原签名校验通过 |
| 签名/包名 | `io.github.huleixin.tingyu`，证书 SHA-256 `a36ef2a5…2249d` |
| 车机版 `Build-Drive.ps1 -AndroidOnly` | 通过（车机独立工作区，未改手机 UI；未做完整 Rust/真车验证） |
| `npm run audit:motion` | 4 项既有 FAIL：one actual cover in overlay / search and hotlist / settings reorder / no unclassified Material dropdown entry；与本次改动无关，审计仍 Reviewed 70 native surface modules |
| `:app:testDebugUnitTest` | 1977 tests，6 failed，1 skipped |
| 模拟器 smoke | 启动、页签切换、播放器展开/返回、极简歌词预览均无崩溃 |

单元测试剩余 6 项：

1. `ChromePressIndicationTest.bottomBarAndSongRowsUseTheSharedPressFeedback`：源码字符串断言“底栏必须关掉 ripple”，属于既有基线/格式问题；
2. `DiscoveryPresentationTest.heroAndRadarsFitFourThemesAndSmallScreenWithLargeFont`：既有视觉基线；
3. `GuiyuDockTest.guiyuEmbeddedMiniPlayerShowsLiveLyricsFallsBackAndPreservesAcrossDockSwitch`：既有节点查找；
4. `PadPagesTest.playerReusesCoverAndLyrics`：既有布局基线；
5. `PlayerOverlayThemeTest.qualityUsesGlobalThemeAndKeepsActions`：既有节点查找；
6. `MinimalCoverStackTest.previousInsertLandsWithItsOwnArtwork`：全量运行时失败，单独跑该类通过，判定为图像解码/测试顺序波动。

本次直接相关的两项时序测试已按新规范修正并通过：

- `ClassicPlayerPanelTest.clickUsesRecordedChannelsAndKeepsTheLateDecorations`：按 600ms 时钟和“收尾装饰完成”断言；
- `SettingsRouteHostTest.secondarySettingsExitSlidesFullViewportAndKeepsFooterCoordinated`：设置页改用 1400 弹簧后通过。

## 七、遗留问题

1. **WebView 歌词舞台内部动画**：按确认未动，后续专项。
2. **预测性返回预览**：`CommittedBackHandler` 仍只收集进度，没有跟手缩小/露出上一页的预览；本轮未改。
3. **`animateContentSize` 4 处**：`NativeDirectoryPage.kt:463`、`NativeSearchPage.kt:202/251`、`TyPanel.kt:184` 仍逐帧 measure/layout。
4. **第二处 `AnimatedContent`**：`ComposeChromeHost.kt` 约 2684 行仍 220/180ms tween。
5. **`NativeStageExit`**：经典 280ms Emphasized / 极简 360ms Collapse 仍是 tween。
6. **`PlayerStyleTransition`**：仍 240ms tween。
7. **队列面板 `animateItem()`**：`MinimalQueueSheet.kt:321`、`MeloXQueuePanel.kt:96` 仍用默认动画。
8. **长歌词行缩放上限**：固定槽高后，超过可用宽度的行不会强行 30sp，避免裁边；是否接受这一取舍需真机看观感。
9. **真机 120Hz/60Hz 帧率**：未测；模拟器数据不能替代 Release + Perfetto/Macrobenchmark。
10. **既有测试/审计失败**：6 个单测 + 4 个 audit FAIL，均需另开专项清理，不能在本轮内宣称全绿。

## 八、内测交付

- 版本：**1.5.326 (542)**
- 通道：`private_beta`
- 线上状态：`updateEnabled=true`，policyRevision **218**
- 双节点完整下载 + Range 回验：primary / backup 均 `full_download_sha256_verified`
- 未授权 `/api/beta/policy` 返回 401
- `stable` 仍为 1.5.325 (541)，未发布正式版
- 真机确认入口：听屿内测更新通道安装 1.5.326 后，重点试播放器展开/收起、极简歌词聚焦与滚动、页面返回手势。
