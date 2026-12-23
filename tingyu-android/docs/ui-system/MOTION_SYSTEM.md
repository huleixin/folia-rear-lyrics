# 听屿 Liquid Motion 动效系统

实施日期：2026-11-11。源码基线：1.5.5 / Android 220，原提交 029d2023。

## 技术归属

Android 普通页面、歌曲菜单、设置、迷你播放器、极简播放页由 Compose 绘制；React 提供页面模型，WebView 保留 Folia 歌词舞台和许可的富内容。浏览器端使用现有 Motion for React（包名 framer-motion ^13.4.3），没有新增运行时动画依赖，也没有把普通 Android 页面迁回 DOM。

Compose UI/Foundation 1.10.3、Material3 1.4.0、activity-compose 1.12.4、Kotlin 2.3.10；当前版本支持 SharedTransitionLayout/sharedElement，已通过编译。项目使用自定义路由宿主，不引入 Navigation，不升级 Compose。Motion Primitives 的 Morphing Dialog 作为触发位置、布局连续性、退出保留的参考，适配现有样式，未引入其 Tailwind 组件栈。

## 参数与公共实现

参数源：Android chrome/TingYuMotion.kt、src/components/shared/motionTokens.ts、src/styles/tingyuTokens.css。新增公共实现位于 chrome/LiquidMotion.kt、LiquidCover.kt、LiquidPalette.kt、LiquidPopup.kt、LiquidSourceTabs.kt、LiquidIcon.kt；Web 减少动态效果统一通过 useLiquidReduced。

| 语义 | 参数 | 实际用途 |
| --- | --- | --- |
| 按压 | 轻缩至 0.94，释放弹簧 | 原生 ChromeButton |
| 页面推进/返回 | 240ms，曲线 (.16,1,.3,1) | 根据层级反向的短距离位移和透明度 |
| 一级页面 | 进入 200ms / 退出 180ms | 页面内容；既有底部导航流动弹簧不变 |
| 播放器容器 | 极简展开 980ms（含尾段），收起 500ms；经典降级 520ms | 外壳、实际封面与内容分轨；保留原舞台 |
| 歌单封面 | 480ms | Compose 原生共享元素 |
| 面板进入 | stiffness 420，dampingRatio .92 | 原生弹簧；React 等效 damping 37.71 |
| 面板/菜单退出 | 190ms / 160ms | 保留内容直到退出完成 |
| 主题颜色 | 320ms | 可中断的可见颜色插值 |
| 状态图标 | 150ms，缩放 .92 | 收藏、播放模式切换 |

历史舞台收起节奏、底部导航弹簧与歌词内部动画参数保留，不要求所有动画采用同一个时长。

## 三个关键交互

### 迷你播放器到完整播放器

极简播放器捕获迷你栏矩形与封面坐标，在同一画布内测量目标封面。外壳高度 / 边缘、封面中心 / 尺寸与内容透明度分别驱动；实际封面借助 overlay 越过 pager 裁剪，不复制图片或播放器。时间曲线来自用户录屏的逐帧测量，详见 SALT_PLAYER_FRAME_AUDIT.md。直接进入 Folia 舞台时仍保留封面来源的安全画布变形，不改舞台终态。

入场等待原生准备状态；迷你内容先退出，完整控件与内容按同一进度分层显现。收起冻结当时的入场进度，再接既有退出时钟，支持入场中返回。底层页面与导航保留到覆盖关系完成；恢复前台、减少动态效果和无有效来源坐标有明确分支。直接打开或旋转后无有效来源时使用短距离托起的降级动画。

舞台打开设置仍保留“不透明原生设置页面实际绘制完成后再交接”的握手。路由栅栏、迟到帧过滤和底层触摸拦截继续负责异步及快速返回的安全性。

### 歌单卡片到详情

真实 SharedTransitionLayout/sharedElement 连接首页歌单卡、最近播放/专辑卡、资料库条目与 MediaDetailHeader；根据实际点击的来源捕获身份和圆角。每个可保存页面项具有独立 ID，即使同一歌单出现多次也不会共用来源。

封面位置、尺寸和圆角连续变化；标题、描述、操作、歌曲列表分层出现。封面槽在曲目加载完成前存在。路由保存有界的共享绑定，嵌套返回恢复对应封面；非匹配操作清除待用绑定，避免其他入口误用上次卡片。原来源已不在组合/滚动离屏时降级为常规页面过渡。

直接播放的推荐入口、没有封面目标的歌手页不伪造共享元素。

### 菜单、抽屉、确认弹窗

TyPanelOverlay 保留关闭中的面板直到动画结束；歌曲菜单从真实触发区域变形到最终菜单区域。优先原生触发坐标，桥接坐标作为兼容来源。底部面板使用弹簧上滑；确认弹窗轻缩放与透明度；设置选择菜单由 LiquidPopup 保留原生 Popup 完成退出。

点击外部、系统返回、重复点击、重新打开使用同一会话状态。菜单内部空白不触发外部关闭。原生菜单支持键盘焦点与 Escape/上下键。Web MobileSheet 具有独立遮罩、焦点限制与恢复、退出完成回调；MobileStageMenu 在真实退出后执行一次操作，重开会取消旧的待执行操作。Web ThemedDialog 使用统一弹簧，Android 静态语义采集层保持静态，避免半透明快照。

## 真实页面与组件覆盖清单

| 页面/组件 | 实现与范围 |
| --- | --- |
| 推荐、资料库、搜索、设置首页 | ComposeChromeHost + NativeMotionPolicy 统一内容转场；原底部导航自身动画保留 |
| 推荐子页、目录、最近/历史、本地音乐、下载 | 原生路由短位移进出；加载内容沿用已有宿主，保持滚动状态 |
| 歌单、专辑详情 | 可匹配封面共享元素 + 详情内容分层；无来源则常规路由 |
| 歌手等其他详情 | 与层级一致的推进/返回 |
| 设置二/三级页 | SettingsFlowPage / TySettings 统一路由与元素反馈 |
| 主题、外观、播放、音源、系统歌词、存储、图形、开发、帮助 | 共用原生设置宿主；包括筛选/偏移、主题/字体/背景编辑、背屏指南、诊断等现有子页 |
| 下拉选择、布局菜单、选项菜单 | LiquidPopup 触发附近展开/退出；选择状态连续变化 |
| 音源切换 | LiquidSourceTabs 单个连续移动指示器 |
| 歌曲更多、普通操作菜单 | TyPanel 触发位置形变、按压反馈、退出保留 |
| 播放队列、定时关闭、音质、音效、歌词工具、支持面板 | 原生弹簧面板，遮罩与内容独立；退出与外部关闭 |
| 收藏、播放模式、设置按钮/开关 | LiquidIcon / ChromeButton 与既有原生状态控件 |
| 队列排序、新增、移除 | 保留惰性列表 animateItem；拖动中跟手，释放后弹簧；减少动态效果禁用布局动画 |
| 浏览器资料库/首页菜单、本地页回退菜单、操作面板 | AnimatePresence + MobileSheet，保留退出生命周期 |
| Web 舞台菜单、确认及富内容对话框 | MobileStageMenu / ThemedDialog，统一弹簧、关闭和减少动态效果 |
| 经典深色、冰川深色、冰川浅色及既有主题 | LiquidPalette 可中断颜色插值；渐变按公共均匀节点重采样，兼容不同节点数；ChromeMaterial surface 颜色动画 |

新搜索结果不对整张长列表逐行高开销入场；保留惰性列表，只在页面/容器和可见操作反馈层使用动画。菜单内容功能、业务顺序和主题最终颜色不变。

## 中断、性能和保护边界

- 路由内容按规范化身份保存；页面宿主禁用不必要的 SizeTransform，避免键盘/内容尺寸改变触发整页尺寸动画。
- 共享封面绑定有界；坐标在放置回调获取，不逐帧测量 DOM。播放器变形走绘制层边界，不逐帧改变整个页面测量约束。
- 不添加逐帧 blur 或 box-shadow；长列表不全量启用 layout 动画。
- 主题切换从当前可见颜色继续插值，快速切换不会先跳回旧起点，不重挂玻璃组件。
- Android 同时响应现有减少动态效果选项与系统动画时长比例；Web 尊重应用减少动态效果/跟随系统选择。原有“跟随系统”默认值不改。
- 减少动态效果时共享位移、弹簧和微交互直接到终点，退出仍正确完成；播放中动态图标采用静态反馈。
- 保留 Folia 舞台核心视觉、逐字动画、歌词时钟、Media3、背屏/灵动岛数据链路。主屏舞台横屏和背屏布局分支不合并。

## 验证与交付

构建命令：npm run build:motion-test。该命令先完整生成并校验 Capacitor 资源，再同步 Android、构建独立的动效测试包；不启用播放诊断模式，不允许混合诊断构建参数。

测试明细、APK 校验和与真机限制见 LIQUID_MOTION_VALIDATION.md。依赖及许可证见 LIQUID_MOTION_NOTICES.md。

本地自动化验证不等同于 Android WebView/GPU 真机性能认证。最终帧率、系统预测返回手势、软键盘、旋转、前后台切换及双屏表现需要安装测试 APK 实测。

## 1.5.6 正式版补全

新增 LiquidPlayerArtwork.kt（封面与画布局部坐标、等比展开）、LiquidChoiceRow.kt（连续选择指示器）。
搜索音源与排序下拉统一使用 LiquidDropdown；搜索分类下划线连续移动；热榜与更多菜单接入减少动态效果。
设置弹窗在退场时保留最后模型；设置顺序控制在稳定 option.value 身份的局部 LookaheadScope 中使用 animateBounds。
歌手简介和搜索历史容器平滑改变高度；普通设置、搜索、背屏控制与错误重试按钮补充按压反馈。
账号登录与切换器统一参数/减少动态效果；账号确认框保留关闭内容，并显式声明为真实 WebView 绘制层，设置表单源仍保持静态。

执行 npm run audit:motion 可检查统一动效合同与 46 个原生相关模块（含绘图 / 模型等明确排除项）；它是源码覆盖审计，不代表真机帧率或全部界面视觉通过。
最新验证与正式版说明见 LIQUID_MOTION_RELEASE_1.5.6.md；此前 motion-test.1 记录保留在 LIQUID_MOTION_VALIDATION.md。

## 1.5.7 参考轨迹修正

极简播放器替换 1.5.6 的整页缩放为分轨外壳 / 实际封面 overlay / 分层控件；Folia 原舞台入口的安全变形降级保留。
极简 ↔ 舞台由一个原生 detour 时钟统一驱动 WebView 和舞台控制条，减少阶段标记过期导致的动画丢失。
完整测量方法、代码入口与验证边界见 SALT_PLAYER_FRAME_AUDIT.md。

## 1.5.317 动效曲线校准

跨端参数明确区分 Soft（大型共享转场，`.22,1,.36,1`）、Standard（普通页面，`.2,0,0,1`）、Quick（短距离状态变化，`.2,.8,.2,1`）、Damped（已有面板/编辑弹窗高阻尼弹簧）、Micro（已有按压反馈高阻尼）和 Gesture（保留手势速度驱动与现有吸附规则）。CSS 短控件继续使用 Quick。

设置子页采用 Quick 以满足早期跟手门槛（1.5.317 历史口径；1.5.331 已把手机设置路由统一为 500ms Miuix NavSettle，一级页签入口仍保留 TAB 200ms），普通路由采用 Standard，舞台/封面共享转场采用 Soft，页签、工具内短切换采用 Quick；通用确认框使用 Standard，编辑弹窗保留 Damped。保留时长、几何、透明度、圆角、手势和歌词内部时钟。按压缩放将动画状态读取放进 graphicsLayer，避免动画值逐帧触发外围组合。

## 1.5.328 Miuix 动效参数对标

固定 Miuix `5acd6ecc63fefdd81686c71989ff90f6944b2497`（Apache-2.0），只提取物理参数，不引入依赖、不替换组件。新增 `TingYuMotion` 的 `Miuix*` token，用于底部抽屉、居中弹窗、锚定菜单、下拉弹层、底部导航指示器和按压缩放/松开；`ChromePress` 保留原有缩放幅度（行级 0.995、紧凑控件 0.93），只替换按下/松开弹簧。1.5.328 首轮页面转场、播放器录制轨迹、歌词、overscroll 和玻璃材质未改；页面转场与开关/滑杆在 1.5.329 第二轮补齐，见下节。

逐项采用/保留理由、Miuix 原始参数与源码路径见 [MOTION_MIUIX_COMPARISON_2026-12-12.md](MOTION_MIUIX_COMPARISON_2026-12-12.md)；许可与来源见 [third_party/miuix/PROVENANCE.md](../../third_party/miuix/PROVENANCE.md)。

## 1.5.329 第二轮：页面转场复核与控件补齐

复核 `miuix-nav` 后修正上一轮误读：程序化 push/pop 不是 `146`，而是 **500ms `NavSettleEasing(response=.8, damping=.95)`**；`146 / 1.0 / .0025` 只是手势 commit/cancel 的 live spring。默认几何为进入页全宽滑入、被覆盖页 25% 视差 + alpha .9，默认 preset 无缩放。普通页面路由和整页面板使用 500ms；但 1.5.330 的手机设置二级/三级**实际没有**走这条 500ms，仍用 `SettingsSpring(1400/.82)` 的 `graphicsLayer.translationX`，1.5.331 才统一；`Navigation` 的前进/后退方向仍由 entering/covered 角色决定。

开关/滑杆补齐 Miuix 参数：开关拇指位置 `.6/329.9`、轨道颜色 `.99/438.6`、按压缩放 1.127 `.6/987`；滑杆拖动 `.9/1755`、松手 `.96/322`、拇指缩放 1.127。4 处 `animateContentSize` 收进 `SizeShortMs/SizeMediumMs/PanelExitMs`，2 处 `animateItem` 保留 Compose 默认。Overscroll 与预测性返回跟手预览因滚动/路由架构原因未在本轮落地，具体障碍与后续范围见对比文档第 7 节。

逐项表、tween 盘点（1.5.329 当时口径：193 处，33 处 token 化，剩余 160 处；后续以 1.5.331 的 162 调用/155 可核对分类为准）和构建发布记录见 [MOTION_MIUIX_COMPARISON_2026-12-12.md](MOTION_MIUIX_COMPARISON_2026-12-12.md)。

## 1.5.330 第三轮：tween A/B 收口与 Overscroll

按“逐处分类、A 类必须进 token、B 类必须写理由”的口径重新扫描：原始 168 处 `tween(`，A 类 132、B 类 36。A 类 119 处已在第一/二轮 token 化；本轮再改 18 个调用点，13 个改弹簧/尺寸弹簧/快照后不再使用 tween，5 个只保留 alpha/品牌时间线的 token tween，A 类裸 duration 为 0。B 类 36 处保留 linear/tween：时钟、进度、旋转、电平、滚动落位、注释，逐处理由见 [MOTION_TWEEN_AB_ROUND3.md](MOTION_TWEEN_AB_ROUND3.md)。

新增 token：`BrandLaunchMs`、`IconMorphMs`、`LyricsControlsFadeMs`、`StandardDpSpring`、`StandardSizeSpring`。Overscroll 以 `TingYuOverscroll.kt` / `TingYuOverscrollSpring.kt` 端口落地，根 provider 覆盖 Compose 滚动容器；WebView 舞台不覆盖，列遗留。预测性返回只出 `SeekableTransitionState` 方案，未改路由；页面转场 500ms 保留待真机确认。

发布：`1.5.330 (546)` 已上 `private_beta`，policyRevision 222，R2/备份双节点完整下载 SHA-256 一致；`stable` 1.5.325(541)/29、`testing` 1.5.84(300)/10 均未动，签名证书 SHA-256 未变。

## 1.5.331 第四轮：设置页转场核查与预测性返回灰度

核查确认 1.5.330 手机设置二级/三级并未使用 500ms `NavSettleEasing`：实际由 `SettingsSpring(1400/.82)` 驱动 `graphicsLayer.translationX`，视觉落定约 150–225ms；`SettingsPageMs=280` 只用于底栏 presence 和刷新延迟。1.5.331 已删除 `SettingsPageMs`、`SettingsSpring`、`SettingsOffsetSpring`，把设置路由 hold、slot 横移、nav presence 统一为 500ms `MiuixNavProgrammaticMs/Easing`；一级页签进入设置索引仍保留 TAB 200ms + `StandardOffsetSpring`。

预测性返回本轮灰度：`SettingsRouteMotion` 改用 `SeekableTransitionState` + `rememberTransition`，`SettingsBackHandler` 在页面允许时消费 `PredictiveBackHandler`；提交动画由 route host 的 `PendingSettingsBack` 完成，避免 `AnimatedContent` 销毁 outgoing slot 时取消手势协程。父页由 `NativeRouteMotion.previous` + `NativePageRetention` 按 key 查找；父页不可保留、WebView overlay、内部 modal、公告详情、蓝牙非 Main 页和平板分栏均不启用预览。

tween 口径：当前扫描 162 个调用（155 个 `tween(` + 7 个 `tween<...>`）；上一轮可核对的 155 个为 A119（全部 token tween，非弹簧）+ B36（14 命名常量 + 22 裸数值）。A 类“已 token 化”不等于“已弹簧化”；“33 处引用 TingYuMotion”是更窄的文件/调用点口径，不能与 119 混用。逐处设置路径、tween 明细和验证边界见 [MOTION_SETTINGS_ROUTE_ROUND4_2026-12-12.md](MOTION_SETTINGS_ROUTE_ROUND4_2026-12-12.md)。

验证：模拟器 Debug 设置页 push/back 3 次，`dumpsys gfxinfo` 392 帧、47 janky（11.99%）、50th 24ms、90th 46ms；未做 120Hz 真机验证，不能作为 Release 帧率结论。全量单测 1979 项、6 失败、1 跳过，均为既有基线；设置路由/返回定向测试通过。1.5.331 已构建 Release 并激活 `private_beta`，版本 `1.5.331 (547)`，policyRevision 223。
