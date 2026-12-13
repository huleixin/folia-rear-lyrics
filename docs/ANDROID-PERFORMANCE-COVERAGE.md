# Android 页面性能覆盖与回归

运行时以 `nativeShellRouting.ts` 的路由和 `ComposeChromeHost` 接受的模型为入口。设置分类和二、三级锚点以 `androidSettingsCatalog.ts`、`settingsAnchorModel.ts` 与 `settingsCatalogRoute.ts` 为准。同一类型的歌单、账号和来源使用相同标识，歌单 ID、地址、搜索词和用户输入均不进入性能报告。

| 页面或操作 | 绘制层与入口 | 运行时采集 | 自动化路径 |
| --- | --- | --- | --- |
| 推荐、发现、资料库、搜索 | Compose `NativeHomePage`、`NativeDirectoryPage`、`NativeSearchPage`，React 提供模型 | 推荐/发现共用首页，资料库、搜索单独登记 | 首页启动、资料库、搜索 |
| 歌单、歌手、专辑、榜单与本地歌曲 | Compose `MediaDetail`、`NativeLocalMusicPage`，集合适配器提供模型 | 详情按集合类型聚合，未知类型进入集合兜底分类 | 路由映射契约。长列表、详情进出需要固定资料库样本 |
| 经典、沉浸极简 | Compose `MinimalPlayerPage`、`ImmersivePlayerHost` | 共用原生播放器分类 | 展开、收起及从播放器往返详情待补设备路径 |
| 歌词舞台 | WebView 舞台与 Compose 传输条，独立背屏由专用 Activity 或主题包负责 | 主屏按混合渲染聚合。独立背屏窗口及主题包未接入窗口采样 | 舞台切换、旋转及背屏对比待补设备路径 |
| 迷你播放器、队列、音质、音效、歌词工具 | Compose `ChromeMiniPlayer`、`Minimal*Sheet` | 队列与工具分组。迷你播放器交互随所属页面 | 待补设备路径 |
| 设置首页、二级分类、三级设置及音效、Hi-Fi、AI、权益、购买、兑换、更新 | Compose `NativeSettingsCatalogPage`、`SettingsFlowPage`、`TySettings` 和 `NativeSettingsDestination`，WebView 提供语义模型。实绘预览保持混合 | 分类与锚点由设置路由集中归类。原生独立子页随宿主统计 | 分类覆盖与页面归属契约。设置首页由设备脚本采样 |
| 平台账号、登录二维码、性能检测 | WebView 独立覆盖层，以账号或检测标记从宿主报告归属 | 账号、二维码、性能检测分别统计 | 路由契约。账号登录待人工授权验证 |
| 通用操作面板、WebView 弹窗、系统分享 | Compose `TyPanelHost` 或 WebView `OperationPanel`、原生系统分享 | 原生/网页面板按宿主分组。系统分享期间暂停采样 | 布局与路由契约。独立面板动作基线待补 |
| 背屏歌词设置、壁纸编辑 | Compose `NativeRearControlPage` 与壁纸预览 WebView | 设置路由归类。壁纸弹窗及物理背屏统计待补 | 真机及主题模式待测 |
| 手机、平板、横竖屏 | 共用上述路由。平板由 `PadHomePage`、`PadSettingsPage` 承载 | 设备窗口、屏幕刷新率分别记录，跨规格建立独立基线 | 当前设备脚本仅抽查可访问入口 |

导出文件提供登记列表、访问数、获得窗口帧的页面数。登记列表含支持的类型及设置锚点，具体设备会因功能可用性隐藏部分设置。真机验证单独登记，覆盖矩阵出现的页面不代表已在设备跑过。

主屏歌词舞台的内建注册表包含 `cadenza`、`cappella`、`claddagh`、`classic`、`diorama`、`fume`、`hanabi`、`nebbia`、`machi`、`metaphor`、`lumiere`、`monet`、`partita`、`pendolo`、`sonnet`、`still`、`tempera`、`tilt`。这 18 个舞台共用 `player-stage` 标识，按舞台拆分统计和第三方舞台的单独归属待补。名单取自 `src/types/visualizerModes.ts`，由原有舞台注册表做完整性断言。

## 第二轮统计校准

- 系统截止时间与显示间隔分别呈现。当前实现只将不超过四个实时显示间隔的正数系统截止时间纳入评估，并记录异常报告数量。该上限是保守的可比性规则。超出范围的慢帧继续参与耗时分布、显示间隔对照和慢帧明细。系统有效样本不足时不显示超限率。
- 采集区分 Compose 内容绘制、原生模型交接、窗口完成帧及 WebView 长任务。屏幕实际呈现与动画结束仍需 FrameTimeline 或更细的生命周期证据。统计同时记录会话总数和有界最近样本，浏览器交互按 Chromium interactionId 汇总，回调晚到时按事件开始时对应的路由归属。
- 关于与更新只保留诊断入口。独立诊断中心使用现有 Compose 语义设置页，记录由应用级采集器持有。仅页面在前台且正在记录时按四秒刷新，启动覆盖和清空需确认。
- 离线缓存打开时，按作用域判断是否需要 IndexedDB 分类统计。分批扫描每次最多加载 32 条记录，只对实际归类的值取尺寸。设备数据中 549 ms 长任务的最终归因和改善幅度仍需同设备对照。

## 采样与回归

- 在「设置 → 关于与更新 → 全局性能诊断」开始记录。停止后可查看上一次会话。每次记录最多 30 分钟，数据保留在应用进程内，由用户主动导出。采集器随 Activity 暂停与 WebView 可见性卸载。
- `FrameMetrics` 使用每帧系统截止时间。显示间隔来自当前显示模式单独统计，模式改变后更新；系统未提供截止时间的帧仍参与耗时分布。P50/P90/P95/P99 描述最近窗口的应用帧耗时。原生模型交接、Compose 内容绘制、窗口完成帧与屏幕呈现各自记录。窗口帧和 WebView 的 Event Timing、Long Task 独立呈现。
- 在签名 Release 安装后运行 `python dev/build/androidPerformanceBaseline.py collect --adb <adb> --serial <设备> --output <结果.json>`。自动使用系统 `am start -W`、UIAutomator、`dumpsys gfxinfo` 和 `meminfo`。用 `compare <基线> <本次>` 比较同设备、同分辨率、同密度和同刷新设置的有效样本。每项至少五个有效样本，在实测基线最大值与中位数＋三倍中位绝对偏差的较宽边界上提示回归。样本不足按未建立阈值记录。
- 下一轮覆盖真机低端和高刷设备，并从受控歌单及授权账号补齐详情、大列表、播放器到详情、弹窗、播放中导航、后台切换和背屏对照。用 Perfetto FrameTimeline 分析掉帧及线程调度，用 power rails 或 Power Profiler 核验功耗。Compose 重组与 WebView compositor 细分需要外部工具，内置报告目前提供窗口布局/绘制耗时、WebView 长任务和 renderer 异常。Macrobenchmark 和物理背屏结果单独归档。

参考 [Android JankStats](https://developer.android.com/topic/performance/jankstats)、[Macrobenchmark](https://developer.android.com/topic/performance/benchmarking/macrobenchmark-overview)、[Perfetto](https://perfetto.dev/)、[WebView 调试](https://developer.chrome.com/docs/devtools/remote-debugging/webviews/) 和 [Power Profiler](https://developer.android.com/studio/profile/power-profiler)。

## 第三轮统计校准

- 导出协议 3 单列系统不支持、系统未返回、时钟异常、缺少显示间隔和跨周期截止时间。普通有效样本沿用四个显示周期内的口径。诊断中心分别展示最近窗口、全会话及逐页的有效预算覆盖；未获取有效预算的页面标记样本不足。最大原始截止时间附带显示间隔、VSync 延迟和可用时的 FrameTimeline ID。
- 桥接异常以发起页面归属。使用关联 ID 连接 WebView 往返、原生排队、宿主回执及提交点。原生时钟与 WebView 的关联带有往返误差上界；提交、回执与真实屏幕呈现保留各自含义。
- 舞台至外观设置的同一导航代际以一条在途模型请求交接，测试覆盖旧回执、目标变更和实际绘制确认。测试覆盖与真机复测分开记录。

## 第四轮分档与跨端回归

| 配置 | 验证内容 | 设备证据 |
| --- | --- | --- |
| SDK 35、60 Hz 平板模拟器 | 原签名 Release 冷热启动和资料库、搜索、设置路径；独立诊断与报告导出 | 比较同一 AVD 的窗口数据，Perfetto 单独验证呈现轨 |
| 低档 / 均衡 / 高档 | 测试固定本地封面批次的并发上限分别为 1 / 2 / 4，检查首张封面更新、缓存命中及重试 | 档位测试由固定输入驱动，设备帧耗时和功耗待真机 |
| SDK 37、120 Hz 真机 | 对照原始预算、实际与意图 VSync 及 FrameTimeline ID；重复同一主题、歌曲与路径 | 已有第三轮用户报告，第四轮同条件轨迹待补 |
| 60 / 90 / 120 Hz 真机，低内存及热降频 | 在各自设备重复五轮关键交互，记录刷新率、WebView、内存、节能及热状态 | 低档、均衡档独立基线及 AOD/背屏待补 |

- 诊断协议 4 为页面供数增加请求关联、WebView 几何准备、原生解析、队列、宿主响应。最终内容绘制仍独立记录。保留系统预算、显示刷新间隔和物理呈现的区别，禁止对缺少有效系统预算的窗口计算掉帧率。

## 第五轮回归场景

同一轮固定设备、屏幕方向、主题、档位和 WebView 版本。用无隐私的测试曲目及固定歌单，记录条目数、播放或暂停状态、当前舞台、节能配置、诊断开关和采样时长。建议把这些条件写成一个 `--fixture` 标识。冷启动、导航短采样和长时间运行各自建立基线。

| 场景 | 起点与操作 | 数据、采样范围和结束凭据 |
| --- | --- | --- |
| 冷启动到首页 | 首次安装后的初始化完成，列表内容已准备。结束进程并启动 | 固定本地曲库，暂停播放。采集系统 COLD 启动和首页首帧，首页可操作后结束 |
| 首页到外观再返回 | 首页固定位置，打开设置和外观，再依次返回 | 固定主题与预览图。设置入口和外观入口分别采样，返回首页后的首帧收尾 |
| 首页、极简和舞台往返 | 暂停在同一首歌，点击迷你播放器和舞台，再返回 | 固定封面和舞台，保留动画。结束条件为首页复现且迷你播放器可操作 |
| 舞台、设置和舞台往返 | 舞台播放同一测试曲目，打开外观并返回 | 固定同一歌词与播放位置，从点击到设置内容绘制、返回舞台和歌词恢复 |
| 资料库到歌单详情 | 从首页进入资料库，打开固定歌单并返回 | 固定排序和条目数，记录模型交接、内容绘制、帧耗时与路径结束后 PSS |
| 搜索与结果返回 | 从首页打开搜索，输入固定测试词，打开结果后返回 | 固定搜索来源与可重放的数据，采集首个结果和返回后的内容绘制。网络不可比时仅取本地结果 |
| 队列和操作面板 | 从固定两首队列打开，打开并关闭歌曲面板 | 固定页内歌曲。采样面板进出和遮罩，关闭后队列及底栏可操作时结束 |
| 背屏与 AOD | 保持同一首歌，按相同顺序开背屏、AOD 并操作前台 | 实体设备分别记录三种 AOD 模式和前后台切换，结束于关闭后的待机状态 |
| 快速连续导航 | 从首页连续进入搜索、设置、资料库并快速返回 | 固定操作间隔，采样从第一次点击至最后回到首页，中间页和返回目标必须可核验 |
| 长列表与大歌单 | 打开固定大歌单，以固定速度滚动，再返回资料库 | 固定实际条目数及加载状态，记录连续慢帧和滚动后的内存。歌单仍完整才计入有效样本 |

已有设备脚本可自动采集冷启动、恢复前台、资料库入口、搜索入口、设置首页与外观入口。其余端到端场景以实际页面和设备证据判定，单测或测试定义的存在不等于通过设备验证。背屏、AOD 和功耗需要实体设备。

```powershell
python dev/build/androidPerformanceBaseline.py affected src/hooks/useNativePage.ts
python dev/build/androidPerformanceBaseline.py collect --serial <设备> --iterations 5 --scenario settings-and-search --paths settings appearance search --fixture <固定条件> --revision <构建来源> --output <当前记录.json>
python dev/build/androidPerformanceBaseline.py compare <历史记录.json> <当前记录.json> --paths settings appearance search --strict
```

内测交付前对命中的路径运行比较；定期对全部场景回归。脚本退出码 0 表示选中指标在同条件历史范围，1 表示至少一个指标越界，2 表示样本不足。无有效帧预算须保留窗口耗时，Chrome/WebView 和 Perfetto 呈现单独记录。源码根因、轨迹和后续验证放入发布报告，禁止将“样本不足”作为通过。

采集发布候选时传入安装包的 `--apk-sha256`。内测发布可启用 `release-private-beta --perf-baseline <基线.json> --perf-current <本次.json> --perf-paths settings,appearance,search`，脚本先核对包版本、SHA-256 和严格比较结果，再准备上传。

原生页面正常回执限于受理状态、会话和原因。启动快照仍从显式探测入口读取。Perfetto 可分别观察 `Tingyu.shell.dispatch`、`Tingyu.page.prepare` 和 `Tingyu.page.commit`。窗口慢帧事件身份使用纳秒 VSync、时长和可用的 FrameTimeline ID，保留全量帧统计。
