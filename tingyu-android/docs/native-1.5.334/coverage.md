# 手机版 105 项核查表 · 1.5.334 → 1.5.335 → 1.5.336（仅第 14 项）

原始登记顺序取 16:38 报告。前两列次数分别取无版本号的 15:11 记录与 1.5.333 的 16:38 记录。两次合并只见 21 个标识，零次不等于不可达。此表按入口列出当前实现，不按页数计算完成率。 右侧三列增补 551。路径未变时沿用左侧组件，按 551 责任列判断所有者。B/S/P 仍有桥，不能算成可断开 WebView 的页面。新 S 仅涵盖已支持的明确范围。

目标为界面、首次可用状态、输入、测量、转场及可恢复栈均归 Android。552 允许播放舞台核心和设置页顶部实时舞台画面保留 Web 渲染。第 14 项覆盖 551 的预览结论，主表其余各项沿用原证据。所有条目仍待同机 120 Hz 真机验证。下文的状态码给出各行的状态来源、测量、导航和剩余 Web 责任。未注明实测均仅静态追踪。

- **N** 原生｜Android 状态、窗口、交互，数据命令仍可能跨桥，逐入口检查恢复
- **B** 原生带桥｜JS store 和列表模型 → NativePageView，Android 测量、滚动和绘制，路由及业务栈仍依赖 JS
- **S** 原生带桥｜结构化状态直接进 Compose，原生布局和返回手势，最终业务提交仍回 store
- **P** 原生带桥｜业务模型和动作，原生面板栈及关闭，投递异常使用 Android 重试
- **M** 混合｜含 DOM 表单、采集、预览或多路分派，Compose 绘像素不足以验收
- **W** Web 直绘或网页聚合路径｜布局或控件仍由浏览器承担
- **L** 真实舞台混合路径｜画布保留，需继续核对外围工具栏和交接
- **U** 登记别名或可达性未定｜不计为通过
- **X** 手机不适用或受平台门控｜不为凑数开放桌面功能

|序|登记 ID 和入口|15:11|16:38|550 状态|550 实际绘制路径|550 范围或未验项|550 改动|551 状态|551 责任与依赖|551 路径变更及验证（第 14 项更新至 552）|
|---:|---|---:|---:|---|---|---|---|---|---|---|
|1|`home` 推荐|2|2|B|NativeDiscoveryHome → NativeHomePage|推荐与底栏返回已测，冷启动仍依赖 BridgeActivity|d54df2458|B|Compose 测量与绘制，JS 数据、首模和业务游标。根页面退出由 Activity 分发，既有服务完成提交，启动仍需 JS|复用前列绘制器，PhoneRouteBack 校验当前页，mobileRouteCursor 不再遍历浏览器历史 d6b3ba69f。冷启动及切页|
|2|`library` 资料库|7|0|B|NativeUnifiedLibrary → NativeDirectoryPage|模拟器 10 轮，实际歌单内容及恢复另验|d54df2458|B|Compose 测量与绘制，JS 数据、首模和业务游标。Android 判定浏览返回，既有服务完成提交，启动仍需 JS|复用前列绘制器，PhoneRouteBack 校验当前页，mobileRouteCursor 不再遍历浏览器历史 d6b3ba69f。本地目录|
|3|`search` 搜索|1|0|B|useNativeSearchPage → NativeSearchPage|模拟器 10 轮为空搜索，真实结果、键盘另验|d54df2458|B|Compose 测量与绘制，JS 数据、首模和业务游标。Android 判定浏览返回，既有服务完成提交，启动仍需 JS|复用前列绘制器，PhoneRouteBack 校验当前页，mobileRouteCursor 不再遍历浏览器历史 d6b3ba69f。搜索入口和热搜，未输入查询|
|4|`collection-playlist` 歌单|0|0|B|MediaDetailScaffold|喜欢的歌曲空集合 10 轮，尚无实歌单样本|d54df2458|B|Compose 测量与绘制，JS 数据、首模和业务游标。Android 判定浏览返回，既有服务完成提交，启动仍需 JS|复用前列绘制器，PhoneRouteBack 校验当前页，mobileRouteCursor 不再遍历浏览器历史 d6b3ba69f。喜欢的歌曲空集合返回资料库|
|5|`collection-album` 专辑|0|0|B|MediaDetailScaffold|按集合来源和状态分别验|d54df2458|B|Compose 测量与绘制，JS 数据、首模和业务游标。Android 判定浏览返回，既有服务完成提交，启动仍需 JS|复用前列绘制器，PhoneRouteBack 校验当前页，mobileRouteCursor 不再遍历浏览器历史 d6b3ba69f。|
|6|`collection-artist` 歌手|0|0|B|MediaDetailScaffold|按集合来源和状态分别验|d54df2458|B|Compose 测量与绘制，JS 数据、首模和业务游标。Android 判定浏览返回，既有服务完成提交，启动仍需 JS|复用前列绘制器，PhoneRouteBack 校验当前页，mobileRouteCursor 不再遍历浏览器历史 d6b3ba69f。|
|7|`collection-chart` 排行榜|0|0|B|MediaDetailScaffold|按集合来源和状态分别验|d54df2458|B|Compose 测量与绘制，JS 数据、首模和业务游标。Android 判定浏览返回，既有服务完成提交，启动仍需 JS|复用前列绘制器，PhoneRouteBack 校验当前页，mobileRouteCursor 不再遍历浏览器历史 d6b3ba69f。|
|8|`collection-local` 本地音乐|0|0|B|NativeLocalMusicPage 或 MediaDetailScaffold|按集合来源和状态分别验|d54df2458|B|Compose 测量与绘制，JS 数据、首模和业务游标。Android 判定浏览返回，既有服务完成提交，启动仍需 JS|复用前列绘制器，PhoneRouteBack 校验当前页，mobileRouteCursor 不再遍历浏览器历史 d6b3ba69f。本地测试曲目，恢复后曾需重扫|
|9|`collection-other` 集合详情|4|0|B|MediaDetailScaffold|含 favorites、random 等，见扩展入口|d54df2458|B|Compose 测量与绘制，JS 数据、首模和业务游标。Android 判定浏览返回，既有服务完成提交，启动仍需 JS|复用前列绘制器，PhoneRouteBack 校验当前页，mobileRouteCursor 不再遍历浏览器历史 d6b3ba69f。|
|10|`settings-index` 设置首页|12|15|S|MobileSettingsLanding → NativeSettingsCatalogPage|首页、底栏、连续返回|9bfa47977|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|外观、编辑器、账号往返|
|11|`settings-other` 其他设置|0|0|U|NativePageView 的 settings 分支|需按实际 key 分解|—|U|未建立独立控件或独立返回归属，按真实目标复核|不同 key 共用的其余设置归类，需按具体子页查证|
|12|`settings-rear` 背屏设置|1|0|M|NativeRearControlPage，RearStandbyEditor 另嵌 WebView|需有背屏设备|—|M|Android 编辑和返回，媒体解码走 Android。背屏宿主另有 WebView|RearStandbyEditor → StandbyPreview，图片、动图、视频预览及裁剪已脱离 WebView。独立背屏运行层另查，硬件待测 4577b29f8|
|13|`settings-web-preview` 设置实时预览|0|0|M|ThemeParkPreview、偏移预览、背屏预览|编辑、撤销、应用待验|131c1d3db|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|待机预览已迁移。ThemeParkPreview 和偏移预览仍有 Web 内容，需拆开验证|
|14|[552 修正](../native-1.5.336/README.md) `settings-lyric-animation` 舞台样式与字体|2|0|M|VisPlayground → SettingsLayoutPreview 和 VisualizerRenderer|新诊断明确 3 次预览、6 次长任务，预览及表单仍需迁移|131c1d3db|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|551 曾用 NativeStageSample。552 已撤下近似小样，Compose 槽位在转场后自动加载独立 WebView 与原版 VisualizerRenderer。表单语义、保存和部分弹层仍依赖 VisPlayground。716994147，流光与花火各 10 轮及另 3 次诊断。长帧仍待处理|
|15|`platform-accounts` 音乐平台账号|0|2|S|PlatformAccountsPage → AccountControls.ProviderRow|10 轮列表和 QQ 选择往返，未执行真实授权或解绑|061e9180f|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|账号列表十轮|
|16|`platform-accounts-qr` 扫码登录|0|0|S|AccountQr → NativeSettingsSvg 或 Coil|酷狗 SVG 显示、刷新和取消已测，其他提供方待验|d1337a32e|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|复用前列实现，本轮静态复核。未独立操作|
|17|`device-performance-check` 设备性能检测|0|0|W|PerfCheckOverlay → PerfCheckApp → PerfCheckResults|独立设备检测，非诊断中心|131c1d3db|P|TyPanel 展示和返回，PerfCheckApp 执行真实 Web 舞台及统计|StageBenchmarkPanel 负责进度、错误及结果，真实负载保留 PerfCheckApp，模型与结束命令仍经 JS。编译及单测，待设备跑分 4437b33aa|
|18|`performance-center` 性能诊断|2|2|S|NativeDiagnostics → SettingsFlowPage|直接记录、停止、导出并校验 550，独立设备检测另列|59b15502a|S|原生数据、设置控件、窗口与采集，命令和导航仍经桥|记录、停止和导出|
|19|`player-minimal` 极简播放器|4|5|N|MinimalPlayerPage / MinimalPlayerRuntime|极简与舞台往返测试，实际歌词与外部音源待测|131c1d3db|N|Android 控件、局部状态及返回。曲目或操作可跨桥，应用冷启未独立|极简及沉浸共用 StageContinuity，播放业务与目标准备经桥。检查实际访问日志 3b492f67f / 691fb2c91。同段录屏及无封面样本|
|20|`player-stage` 歌词舞台|8|5|L|ChromeStagePlayer + PlayerScene → VisualizerRenderer|往返及播放中进入子设置已测，外围交接仍有 JS|131c1d3db / f4650ec88|L|Compose 进度与手势，JS 确认目标，Web 绘制歌词场景|默认工具栏 StageHeader 与菜单 TyPanel。目标 WebView 经 StageDrawFence，隐藏栏变体及非标准覆盖仍需验 e521457bd / 8674effea。同段录屏、快速反向及子设置|
|21|`mini-player` 迷你播放器|0|0|N|ChromeMiniPlayer / MinimalPlayerMorph|底栏和共享封面|—|N|Android 控件、局部状态及返回。曲目或操作可跨桥，应用冷启未独立|迷你播放器启动与返回|
|22|`native-panel` 原生操作面板|2|0|P|OperationPanel → TyPanelHost → TyPanelLayer|含拒收重试，异常注入待验|59b15502a|P|TyPanel 输入与关闭，原业务适配器执行命令并确认销毁，模型经桥|资料库显示与排序、舞台菜单、性能检测使用原生面板。混合弹窗另列，未穷举失败路径 e2240f5d7 / 4437b33aa|
|23|`web-panel` 网页操作面板|0|0|W|nativeShellWebOverlay(sheet) → MobileSheet 等|见入口表，不代表均可达|—|W|网页布局或门户，JS 动作和弹层关闭，Android 先判断返回优先级|资料库及舞台常用菜单已分流，MobileSheet 及旧包回退仍在。审计构建可拦截 50d915203|
|24|`web-overlay` 网页弹窗|0|0|W|nativeShellWebOverlay(blocking) → portal 或第三方授权|见入口表，需分开归属|—|W|网页布局或门户，JS 动作和弹层关闭，Android 先判断返回优先级|自有阻塞窗口与授权容器分别验证，Apple Music 的 MusicKit 页面依赖第三方，尚不能去掉容器|
|25|`player-queue` 播放队列|0|0|N|ComposeChromeHost.openNativeQueue → MinimalQueueSheet|各样式及队列持续播放待验|—|N|Android 控件、局部状态及返回。曲目或操作可跨桥，应用冷启未独立|复用前列实现，本轮静态复核。未独立操作|
|26|`player-tools` 播放器工具|3|1|N|ComposeChromeHost.openNativeTools|音质、音效、歌词等入口待全验|—|N|Android 控件、局部状态及返回。曲目或操作可跨桥，应用冷启未独立|歌词工具导入 LRC|
|27|`web` 网页|0|0|U|nativeShellRoute 非 home/player 分支|聚合回退，逐路由识别|—|U|未建立独立控件或独立返回归属，按真实目标复核|nativeShellRoute 兜底标识。没有独立原生栈证据，需按当前 view 拆分|
|28|`settings-catalog-playback-queue` 播放与队列|0|0|M|androidSettingsCatalog → SettingsModal → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|PlaybackPreferences → TySettingsContent，七组目录无 DOM，390 / 1024 dp 断言及舞台入口复测 32f7386e2|
|29|`settings-catalog-audio` 音质与音效|0|0|M|androidSettingsCatalog → SettingsModal → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|30|`settings-catalog-lyrics-stage` 歌词与舞台|4|0|S|LyricsStageSettingsPage → SettingsLayoutView|目录点击与搜索直达需区分|061e9180f|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|进入样式页及多级返回|
|31|`settings-catalog-appearance-interaction` 外观与交互|0|0|S|DirectSettings → PreferenceCards|10 次外观，零预览挂载和语义采集，仍经 JS 状态桥|9bfa47977|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|独立十轮 oldA / newA|
|32|`settings-catalog-sources-library` 音源与资料库|0|0|M|androidSettingsCatalog → SettingsModal → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|33|`settings-catalog-storage-sync` 存储与同步|0|0|M|androidSettingsCatalog → SettingsModal → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|34|`settings-catalog-system-support` 系统与支持|0|0|S|DirectSettings → TySettings|目录点击与搜索直达需区分|9bfa47977|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|复用前列实现，本轮静态复核。未独立操作|
|35|`settings-catalog-about-updates` 关于与更新|0|0|M|androidSettingsCatalog → SettingsModal → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|36|`settings-catalog-search` 设置搜索|0|0|S|useAndroidSettingsCatalog → NativeSettingsCatalogPage|目录点击与搜索直达需区分|d54df2458|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|复用前列实现，本轮静态复核。未独立操作|
|37|`settings-section-appearance` 外观设置|3|5|M|DirectSettings 或 SettingsModal → SettingsFlowPage|旧版聚合外观和编辑器，新版分开归因。非目录路径仍待验|9bfa47977 / 131c1d3db|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|外观目录走 DirectSettings，主题预设、AI、视频层和无范围旧入口仍混合|
|38|`settings-section-general` 通用设置|3|2|M|DirectSettings 或 SettingsModal → SettingsFlowPage|关于与更新路径 2 次，仍采集表单。语言与适配见直连分支|9bfa47977 / 131c1d3db|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|通用七组沿用直接模型，关于及其他分区仍有表单|
|39|`settings-section-audio` 音质与音效|0|0|U|section 字典标识，SettingsSubviewId 无同名子页|另核真实 catalog / support / native 入口|—|U|未建立独立控件或独立返回归属，按真实目标复核|旧分区字典项，当前 SettingsSubviewId 无同名独立目的地。关联功能按真实目录检查|
|40|`settings-section-playback` 播放设置|1|1|M|SettingsModal → captureSemanticSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|播放与队列目录已直连，响度、歌词及无范围子页仍混合|
|41|`settings-section-graphics` 显示与性能|0|0|M|SettingsModal → captureSemanticSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|降低动态效果已直连，性能与背景仍有 DOM|
|42|`settings-section-membership` 权益|0|0|U|section 字典标识，SettingsSubviewId 无同名子页|另核真实 catalog / support / native 入口|—|U|未建立独立控件或独立返回归属，按真实目标复核|旧分区字典项，当前 SettingsSubviewId 无同名独立目的地。关联功能按真实目录检查|
|43|`settings-section-help` 帮助|0|0|M|SettingsModal → captureSemanticSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|手机触控帮助已直连，完整帮助页未验|
|44|`settings-section-lyrics` 歌词|0|0|U|section 字典标识，SettingsSubviewId 无同名子页|另核真实 catalog / support / native 入口|—|U|未建立独立控件或独立返回归属，按真实目标复核|旧分区字典项，当前 SettingsSubviewId 无同名独立目的地。关联功能按真实目录检查|
|45|`settings-section-integration` 系统集成|0|0|M|SettingsModal → captureSemanticSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|46|`settings-section-onlinesources` 在线音源|0|0|U|section 字典标识，SettingsSubviewId 无同名子页|另核真实 catalog / support / native 入口|—|U|未建立独立控件或独立返回归属，按真实目标复核|旧分区字典项，当前 SettingsSubviewId 无同名独立目的地。关联功能按真实目录检查|
|47|`settings-section-sources` 音乐来源|0|0|U|section 字典标识，SettingsSubviewId 无同名子页|另核真实 catalog / support / native 入口|—|U|未建立独立控件或独立返回归属，按真实目标复核|旧分区字典项，当前 SettingsSubviewId 无同名独立目的地。关联功能按真实目录检查|
|48|`settings-section-lxsources` 洛雪音源|0|0|M|SettingsModal → captureSemanticSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|49|`settings-section-search` 搜索设置|0|0|S|SearchSettingsPage → SettingsFlowPage|确认弹窗走 TyPanel，业务写操作未验|59b15502a|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|复用前列实现，本轮静态复核。未独立操作|
|50|`settings-section-discovery` 发现设置|0|0|S|DiscoverySettingsPage → SettingsFlowPage|确认弹窗走 TyPanel，业务写操作未验|59b15502a|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|复用前列实现，本轮静态复核。未独立操作|
|51|`settings-section-localmusicscan` 本地音乐扫描|0|0|S|LocalMusicScanSettingsPage → SettingsFlowPage|确认弹窗走 TyPanel，业务写操作未验|59b15502a|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|复用前列实现，本轮静态复核。未独立操作|
|52|`settings-section-personalization` 个性化|0|0|U|section 字典标识，SettingsSubviewId 无同名子页|另核真实 catalog / support / native 入口|—|U|未建立独立控件或独立返回归属，按真实目标复核|旧分区字典项，当前 SettingsSubviewId 无同名独立目的地。关联功能按真实目录检查|
|53|`settings-section-feedback` 问题反馈|0|0|U|section 字典标识，SettingsSubviewId 无同名子页|另核真实 catalog / support / native 入口|—|U|未建立独立控件或独立返回归属，按真实目标复核|旧分区字典项，当前 SettingsSubviewId 无同名独立目的地。关联功能按真实目录检查|
|54|`settings-section-privacy` 隐私|0|0|U|section 字典标识，SettingsSubviewId 无同名子页|另核真实 catalog / support / native 入口|—|U|未建立独立控件或独立返回归属，按真实目标复核|旧分区字典项，当前 SettingsSubviewId 无同名独立目的地。关联功能按真实目录检查|
|55|`settings-section-data` 数据管理|0|0|U|section 字典标识，SettingsSubviewId 无同名子页|另核真实 catalog / support / native 入口|—|U|未建立独立控件或独立返回归属，按真实目标复核|旧分区字典项，当前 SettingsSubviewId 无同名独立目的地。关联功能按真实目录检查|
|56|`settings-section-storage` 存储设置|0|0|M|SettingsModal → captureSemanticSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|57|`settings-anchor-randomstylerange` 随机歌词样式范围|0|0|M|appearance / randomStyleRange → SettingsFlowPage|歌词分类直连与普通分区采集需分开验|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|58|`settings-anchor-mobileplayerdisplay` 播放页显示|0|0|M|appearance / mobilePlayerDisplay → SettingsFlowPage|歌词分类直连与普通分区采集需分开验|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|59|`settings-anchor-lyricsrenderer` 歌词动画|0|0|M|appearance / lyricsRenderer → SettingsFlowPage|歌词分类直连与普通分区采集需分开验|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|60|`settings-anchor-themepresets` 配色主题预设|0|0|M|appearance / themePresets → SettingsFlowPage|歌词分类直连与普通分区采集需分开验|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|61|`settings-anchor-mobileaiprovider` AI主题|0|0|M|appearance / mobileAiProvider → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|62|`settings-anchor-stagetrackpill` 歌曲信息卡片|0|0|X|settingsAnchorModel.stageTrackPill|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|63|`settings-anchor-grid3dcardstyle` 歌单卡片样式|0|0|X|settingsAnchorModel.grid3dCardStyle|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|64|`settings-anchor-latticesettings` 拼贴墙外观|0|0|X|settingsAnchorModel.latticeSettings|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|65|`settings-anchor-gridviewcardsettings` 网格卡片|0|0|X|settingsAnchorModel.gridViewCardSettings|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|66|`settings-anchor-videolayersettings` 视频层|1|0|M|appearance / videoLayerSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|67|`settings-anchor-importexporttitle` 备份与导入|0|0|M|appearance / importExportTitle → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|68|`settings-anchor-languagesettings` 语言|1|0|S|DirectSettings → TySettings|已覆盖声明式分区，深链另验|9bfa47977|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|复用前列实现，本轮静态复核。未独立操作|
|69|`settings-anchor-ownedplaylists` libraryV2.ownedPlaylistSetting|0|0|M|general / ownedPlaylists → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|70|`settings-anchor-hometabsvisibility` 顶部胶囊入口|0|0|M|general / homeTabsVisibility → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|71|`settings-anchor-rememberhomecardposition` 记住主页卡片位置|0|0|X|settingsAnchorModel.rememberHomeCardPosition|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|72|`settings-anchor-playbackentryview` 播放后进入的视图|0|0|S|DirectSettings → TySettings|已覆盖声明式分区，深链另验|9bfa47977|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|复用前列实现，本轮静态复核。未独立操作|
|73|`settings-anchor-librarysuite` 资料库界面|0|0|U|general / librarySuite → SettingsFlowPage|套件能力门控，按发行变体核实|d54df2458（窗口）|U|未建立独立控件或独立返回归属，按真实目标复核|requiresLibrarySuiteChoice 仅有套件选择能力时，需对应变体|
|74|`settings-anchor-bravaissettings` Bravais 墙面|0|0|U|general / bravaisSettings → SettingsFlowPage|套件能力门控，按发行变体核实|d54df2458（窗口）|U|未建立独立控件或独立返回归属，按真实目标复核|requiresBravaisSuite 依赖具体套件，需对应变体|
|75|`settings-anchor-bottomuisettings` 播放页控制栏|0|0|X|settingsAnchorModel.bottomUiSettings|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|76|`settings-anchor-pinnedcommands` 快捷命令|0|0|X|settingsAnchorModel.pinnedCommands|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|77|`settings-anchor-playbackstartup` 播放启动|2|5|M|playback / playbackStartup → SettingsFlowPage|从舞台进入播放与队列 10 轮，仍有表单投影|d54df2458（窗口）|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|启动开关、引擎选择和明确应用。独立或已支持的范围用原生直接模型，其他混合组合保留全表单。未改变底层业务，分支实操待补 32f7386e2|
|78|`settings-anchor-queuesettings` 播放队列|0|0|M|playback / queueSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|插入位置、自动跳过、随机及共存。独立或已支持的范围用原生直接模型，其他混合组合保留全表单。未改变底层业务，分支实操待补 32f7386e2|
|79|`settings-anchor-sourcerelay` 智能音源接力|0|0|M|playback / sourceRelay → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|RelayPreferences 平台选择、排序及回退。独立或已支持的范围用原生直接模型，其他混合组合保留全表单。未改变底层业务，分支实操待补 32f7386e2|
|80|`settings-anchor-scrobblesettings` 听歌打卡|0|0|M|playback / scrobbleSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|回传开关及登录门控。独立或已支持的范围用原生直接模型，其他混合组合保留全表单。未改变底层业务，分支实操待补 32f7386e2|
|81|`settings-anchor-transitionsettings` 听屿智能过渡|0|0|M|playback / transitionSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|混音策略、时长、能力门控及动画预览。独立或已支持的范围用原生直接模型，其他混合组合保留全表单。未改变底层业务，分支实操待补 32f7386e2|
|82|`settings-anchor-replaygainsettings` 响度均衡（ReplayGain）|0|0|M|playback / replayGainSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|83|`settings-anchor-lyrics` 歌词|0|0|M|playback / lyrics → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|84|`settings-anchor-audiooutputsettings` 播放设备|0|0|M|playback / audioOutputSettings → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|USB 配置入口及淡入淡出。独立或已支持的范围用原生直接模型，其他混合组合保留全表单。未改变底层业务，分支实操待补 32f7386e2|
|85|`settings-anchor-gridactionbutton` 海报墙操作按钮|0|0|X|settingsAnchorModel.gridActionButton|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|86|`settings-anchor-gridpalettehotkey` 海报墙上用 S 键打开命令窗口|0|0|X|settingsAnchorModel.gridPaletteHotkey|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|87|`settings-anchor-customshortcut` 自定义快捷键|0|0|X|settingsAnchorModel.customShortcut|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|88|`settings-anchor-coloroslyrics` ColorOS / 系统锁屏歌词|0|0|M|integration / colorOsLyrics → SettingsFlowPage|ColorOS 能力门控，需相应设备|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|仅 ColorOS 能力开启时验证入口及锁屏，仍需表单迁移|
|89|`settings-anchor-navidrome` Navidrome 设置|0|0|M|integration / navidrome → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|90|`settings-anchor-cachedetails` 缓存详情|0|0|M|storage / cacheDetails → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|91|`settings-anchor-androidoffline` 离线缓存|1|0|M|storage / androidOffline → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|92|`settings-anchor-r2sync` 同步服务|0|0|M|storage / r2Sync → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|93|`settings-anchor-locallibrarywatch` 本地文件夹监视|0|0|M|storage / localLibraryWatch → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|94|`settings-anchor-localmusicscan` 本地音乐扫描设置|0|0|M|LocalMusicScanSettingsPage 与存储入口|独立路由已直连，存储锚点另验|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|独立扫描设置已直连，存储中的同名锚点另验|
|95|`settings-anchor-mediacache` 媒体缓存|0|0|M|storage / mediaCache → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|96|`settings-anchor-desktoptraybehavior` 桌面窗口行为|0|0|X|settingsAnchorModel.desktopTrayBehavior|electronOnly，另核桌面分区|—|X|手机目录未生成此锚点，无独立输入或返回|electronOnly，桌面限定|
|97|`settings-anchor-wallpapermode` 壁纸模式|0|0|X|settingsAnchorModel.wallpaperMode|electronOnly，另核桌面分区|—|X|手机目录未生成此锚点，无独立输入或返回|electronOnly，桌面限定|
|98|`settings-anchor-updatecheck` 更新检查|0|0|X|settingsAnchorModel.updateCheck|electronOnly，另核桌面分区|—|X|手机目录未生成此锚点，无独立输入或返回|electronOnly，桌面限定|
|99|`settings-anchor-electronsettings` AI主题设置|0|0|X|settingsAnchorModel.electronSettings|electronOnly，另核桌面分区|—|X|手机目录未生成此锚点，无独立输入或返回|electronOnly，桌面限定|
|100|`settings-anchor-graphicsperformance` 性能与背景|0|0|M|graphics / graphicsPerformance → SettingsFlowPage|仍需移除表单投影，验证直达和返回|d54df2458（窗口）|M|Compose 控件与手势，React 表单提供状态及动作，设置栈回写 JS。仍有 DOM 或 Web 预览|复用前列实现，本轮静态复核。仍需替换表单和输入适配|
|101|`settings-anchor-graphicsmotion` 降低动态效果|0|0|S|DirectSettings → TySettings|已覆盖声明式分区，深链另验|9bfa47977|S|Compose 排版输入，JS 状态与动作。Android 分发手势，设置目的地由 store 确认，仍需模型桥|复用前列实现，本轮静态复核。未独立操作|
|102|`settings-anchor-modsystem` 模组系统|0|0|X|settingsAnchorModel.modSystem|electronOnly，另核桌面分区|—|X|手机目录未生成此锚点，无独立输入或返回|electronOnly，桌面限定|
|103|`settings-anchor-modlist` 模组管理|0|0|X|settingsAnchorModel.modList|electronOnly，另核桌面分区|—|X|手机目录未生成此锚点，无独立输入或返回|electronOnly，桌面限定|
|104|`settings-anchor-labplayerui` 播放页界面|0|0|X|settingsAnchorModel.labPlayerUi|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|
|105|`settings-anchor-labwindowandtools` 窗口与工具|0|0|X|settingsAnchorModel.labWindowAndTools|androidHidden 阻止手机锚点路由|—|X|手机目录未生成此锚点，无独立输入或返回|androidHidden，当前手机配置门控。将来解锁需重新验收|

550 状态分布为 N 4，B 9，S 14，P 1，M 42，W 3，L 1，U 13，X 18。其中有跨路径聚合和重复入口，不能相加换算为待重写页面数。

见 [实际入口与旁路](entries.md) 及 [回归结果](README.md)。

551 按相同主入口口径为 N 4，B 9，S 21，P 2，M 35，W 2，L 1，U 13，X 18。检测界面转为 P，播放目录及六个控制范围转为 S。背屏条目保守留在 M，因另有运行层。详见 [551 实证与剩余工作](../native-1.5.335/README.md)。
