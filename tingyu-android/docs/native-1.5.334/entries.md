# 实际入口、回退和外部授权

## 551 新增分支与原入口修订

以下变更优先于下方保留的 550 记录。入口按调用分支归类，避免同一控件重复计数。

|真实入口|551 最终路径|边界|
|---|---|---|
|主标签、集合页、搜索返回|MainActivity → ComposeChromeHost.commitBrowsingBack → PhoneRouteBack，mobileRouteCursor 替代 Android 浏览器 push/pop|Android 检查活动页及遮罩。业务游标、恢复数据、首屏列表仍来自 JS。没有独立无 Web 启动证据|
|极简歌词、沉浸歌词 → 舞台|MinimalPlayerRuntime / ImmersivePlayerHost → StageContinuity / StageDrawFence → StageHeader|标准头和更多菜单已原生。舞台内容、会话提交、隐藏栏分支和背景资源仍需 Web|
|舞台更多 → 播放设置、来源排序、定时、播放动画预览|OperationPanel → PlaybackPreferences 或 RelayPreferences → SettingsFlowPage / TySettingsContent|复用原 store、顺序确认、登录门控、原生定时器、停止播放并应用引擎入口。未提交账号或实际更换引擎。关联的脚本管理、离线缓存和响度页单列|
|资料库显示、管理、平台排序|NativeUnifiedLibrary 和 LibraryDisplaySettingsSheet → TyPanel / SettingsOrder|排序、开关走 Compose，业务仍经原状态源。需自定义库和账号实测|
|编辑器普通预览、左下完整试看、暂停|SettingsLayoutPreview → NativeStageSample。主动开启后挂独立 VisualizerRenderer|普通预览按原词表、配色、字体及部分参数动态绘制，非全部模式的等价复刻。表单尚需语义树，实际试看保持原舞台|
|设备性能检测的进行中、失败、结果|StageBenchmarkPanel / TyPanel|实际测试负载保留，启动与取消通过现有 JS，待多档设备核验|
|背屏待机静图、动图、视频裁剪|RearStandbyEditor → StandbyPreview|编辑窗口已移除 WebView。RearHostView 和实际背屏播放、歌词另验|
|诊断构建|VITE_NATIVE_UI_AUDIT=1 对 SettingsModal、MobileSheet 入口主动失败|仅用于测试，不能证明所有 portal 或非可见节点已清除。正式内测构建不拦截，不隐藏功能|
|平台账号、授权及二维码|沿用 550 结果，551 复测列表|Apple Music 及必要第三方授权单列，确认、错误、回调仍需提供方环境|

## 550 宿主与可达分支

|入口|源码和实际状态|仍需核实或迁移|
|---|---|---|
|普通启动、恢复、播放通知|AndroidManifest → MainActivity（BridgeActivity），FoliaPlaybackService 通过 PendingIntent 回主 Activity。ComposeChromeHost 负责合成，App 和 nativeShellRouting 仍发布目的地|不能证明禁用 WebView 后冷启动。通知恢复、横屏双栏、分屏、断网、杀进程重建待验|
|安全模式|SafeModeActivity 创建 Android ScrollView 等控件|恢复路径和错误提示待设备验|
|外部链接|清单内查询 https 和 mqqapi 包可见性不等同于入站 VIEW 路由。SupportLinks 包含跳转，MainActivity 保留平台窗口和方向优先返回|未验证系统浏览器回调和通知冷启动，不能称全部深链原生|
|web|nativeShellRoute 在非设置、非 player、非搜索、非集合、非 home 时兜底。和 nativeShellWebOverlay 的 sheet / blocking 分开判定|需按实际 view 与窗口归属补测。没有证据把 web 视为独立页面|
|web-panel / web-overlay|nativeShellWebOverlay 读取 data-folia-keyboard-window，排除 nativePage 和 nonblocking 后，按 nativeChromeOverlay 分支判断。OperationPanel 在新包走 TyPanel，普通 MobileSheet 仍可能直绘|下表逐文件列出候选，插件和门户待动态隔离|
|collection-other|collection.ts、onlineMusic.ts、nativeShellRouting.ts、performanceSurfaces.ts。online 的 radio、cloud 以及未列举 type，Navidrome 的 random、favorites 都可落 other。playlist、localPlaylist、artist、album、ranking、chart、toplist、folder、local 有独立归属|共享 MediaDetailScaffold，独立本地页走 NativeLocalMusicPage。分类是开放字符串，音源扩展无法静态穷举。需按来源和空数据、分页、失败、断网分别验|
|播放器入口和样式|MinimalPlayerRuntime、MinimalPlayerPage、MinimalQueue、MeloXQueuePanel、ChromeMiniPlayer、ChromeStagePlayer，主播放器和详情交接仍有 JS 发布|极简、歌词、共享封面、播放工具需分别验，不能把浏览器内的普通菜单计入舞台豁免|
|平台账号|SettingsDialogHost 安卓分支只挂平台数据适配器，NativePageView → SettingsFlowPage → ProviderRow → TyDialogFrame。账号页禁止 NativePageRetention 跨访问复用。会话密钥不在控件包内，二维码仅用于显示|始发地、QR 过期、断网、登出、真实绑定需授权环境。账号和二维码不按 Web 遮罩发布|
|网易云、酷狗、波点、汽水、QQ 和微信扫码|沿用 omni 的会话与轮询，停止及迟到检查仍在 PlatformAccountsPage。二维码本地 SVG 交 NativeSettingsSvg，其他图片 Coil。未向外部二维码生成服务发送内容|只验证酷狗呈现、刷新、取消及 QQ 方式选择。未扫码或提交身份信息|
|飞牛自建音乐服务|ServerConnection 仅在 Compose 内临时编辑，不用 rememberSaveable 保存秘密，IO 上调用原 FoliaFnMusicPlugin。表单只回状态码|未连接自建服务器。登录持久化规则仍由原插件决定|
|Apple Music|FoliaAppleMusicPlugin.ensureWebView 装载 MusicKit，使用 AuthWebViewContainer。外部授权窗口和原后台业务仍存在|尚未转为 SDK 或浏览器回调。平台自身业务不能随意删除|
|背屏和待机|RearLyricsActivity、RearHostView 有独立 WebView。RearStandbyEditor.kt 通过 AndroidView 加载 standby/preview.html 和 surface.js|仅背屏歌词实际渲染可能豁免。待机编辑预览是明确的非舞台 Web 依赖|
|歌词编辑和主题|SettingsModal 省去被全屏编辑器覆盖的父表单。VisPlayground、ThemeParkPreview 仍有真实 Web 预览，SettingsLayoutPreview 控制开孔，歌词过滤和偏移保留原模型|仍需原生预览、原生输入及单独进出真实舞台，不用简化稿覆盖原效果|
|设备性能检测|PerfCheckApp 渲染真实测试负载，PerfCheckOverlay 和结果仍为 Web|保留实际测量，待移植控制和结果，不能和性能诊断中心合并|
|更新、公告、权益和工具|UpdateManager、AnnouncementUi、NativeSettingsDestination、openNativeTools、UsbAudioSettingsPage、LyricsSettingsSheet 各有原生入口。关于、反馈、音源、导入导出仍包含 SettingsModal、LxSourceDialog 或独立 portal|逐个审计弹窗、编辑、回退。不得因宿主原生而判整体完成|
|授权敏感操作|本轮只在独立模拟器使用本地测试曲目，未登录、扫码、解绑、兑换或付费|真机验证需用户授权态和真实外设|

## 目录、搜索和独立入口

下列条目来自 androidSettingsCatalog.ts。目录搜索与分类点击共用 useAndroidSettingsCatalog。section 会打开父分类并滚动到锚点，standalone 走独立页，action 交给分派器。部分受运行能力门控，登记 ID 与页面并非一一对应。

|分类|入口|指向|源码行|
|---|---|---|---:|
|playback-queue|playback-basics|section → playback|64|
|playback-queue|playback-startup|section → playback|66|
|playback-queue|playback-fade|section → playback|67|
|playback-queue|source-relay|standalone → playback|70|
|playback-queue|queue-behavior|section → playback|71|
|playback-queue|queue-add|section → playback|73|
|playback-queue|queue-auto-skip|section → playback|74|
|playback-queue|simultaneous-playback|section → playback|75|
|playback-queue|mixing|section → playback|78|
|playback-queue|sleep|action → sleep|79|
|playback-queue|scrobble|section → playback|80|
|audio|quality|action → quality|95|
|audio|effects|action → effects|96|
|audio|usb-audio|action → usb-audio|97|
|audio|entitlements|action → entitlements|98|
|audio|loudness|section → playback|99|
|lyrics-stage|rear-entry|action → rear|130|
|lyrics-stage|rear-awake|action → rear-awake|131|
|lyrics-stage|desktop-lyrics|action → desktop|132|
|lyrics-stage|bluetooth-lyrics|action → bluetooth|133|
|lyrics-stage|stage-renderer|section → appearance|134|
|lyrics-stage|transparent-stage-bg|section → appearance|136|
|lyrics-stage|player-display|section → appearance|139|
|lyrics-stage|lyric-match|section → playback|140|
|lyrics-stage|best-lyric|section → playback|142|
|lyrics-stage|simplified-lyric|section → playback|143|
|lyrics-stage|local-lyric-priority|section → playback|144|
|lyrics-stage|lyric-formats|section → playback|145|
|lyrics-stage|lyric-source-priority|section → playback|146|
|lyrics-stage|lyric-offset|standalone → globalLyricOffset|149|
|lyrics-stage|lyric-filter|standalone → lyricFilter|150|
|lyrics-stage|stage-editor|standalone → visualizer|151|
|lyrics-stage|random-stage-style|section → appearance|153|
|lyrics-stage|stage-behavior|section → appearance|156|
|lyrics-stage|lyrics-auto-rotate|section → appearance|158|
|lyrics-stage|keep-screen-on|section → appearance|159|
|lyrics-stage|immersive|section → appearance|160|
|lyrics-stage|minimal-lyrics|section → appearance|163|
|lyrics-stage|minimal-lyrics-keep-on|section → appearance|165|
|lyrics-stage|stage-quality|section → graphics|168|
|lyrics-stage|theme-management|section → appearance|169|
|lyrics-stage|stage-theme-presets|section → appearance|171|
|lyrics-stage|ai-theme-provider|section → appearance|172|
|lyrics-stage|appearance-import-export|section → appearance|173|
|lyrics-stage|theme-editor|standalone → themePark|176|
|lyrics-stage|coloros|section → integration|177|
|lyrics-stage|video-layer|section → appearance|178|
|appearance-interaction|interface-theme|section → appearance|194|
|appearance-interaction|dock-style|section → appearance|195|
|appearance-interaction|interface-layout|section → general|196|
|appearance-interaction|motion|section → graphics|197|
|appearance-interaction|reduce-motion|section → graphics|199|
|sources-library|accounts|standalone → accounts|225|
|sources-library|music-source-order|standalone → discovery|226|
|sources-library|navidrome|section → integration|227|
|sources-library|local-scan|standalone → localMusicScan|228|
|sources-library|local-watch|section → storage|229|
|sources-library|owned-playlists|section → general|230|
|sources-library|library-display|section → general|231|
|sources-library|library-suite|section → general|232|
|sources-library|bravais|section → general|233|
|sources-library|discovery|standalone → discovery|234|
|sources-library|search-preferences|standalone → search|235|
|sources-library|advanced-source|section → integration|236|
|storage-sync|cache|section → storage|255|
|storage-sync|sync|section → storage|256|
|storage-sync|data-backup|section → storage|257|
|system-support|language|section → general|272|
|system-support|compatibility|section → general|273|
|system-support|phone-fit|section → general|275|
|about-updates|version|section → help|298|
|about-updates|announcements|action → announcements|299|
|about-updates|about|section → help|300|
|about-updates|diagnostics|section → help|301|
|about-updates|performance-diagnostics|对象配置或条件入口，检查下行|302|
|about-updates|privacy|section → help|304|

## 弹层调用点索引

仅将命中下列组件或 portal 的源码列入反查，不将命中数视为实际可达数。行号基于本地构建工作树。类型 W 的确认、许可、风险、输入和条款弹窗不得临时删去。

|代码位置|调用点与行号|Android 路径核查|
|---|---|---|
|src/components/app/AddToPlaylistHost.tsx|OperationPanel 167|结构化桥 → TyPanel，逐业务功能未验|
|src/components/app/dialogs/AppDialogs.tsx|createPortal 31，ConfirmDialog 80|Web 或语义采集候选，待验触发条件|
|src/components/app/search/SearchResultRow.tsx|MobileSheet 55|独立 MobileSheet 含 Web 直绘风险，检查 Android 路径|
|src/components/app/search/SearchWorkspace.tsx|OperationPanel 587,588|结构化桥 → TyPanel，逐业务功能未验|
|src/components/app/SongOperationsHost.tsx|OperationPanel 93|结构化桥 → TyPanel，逐业务功能未验|
|src/components/audio-tools/LxInspectionSheet.tsx|OperationPanel 7|结构化桥 → TyPanel，逐业务功能未验|
|src/components/audio-tools/LxManagerControls.tsx|OperationPanel 67|结构化桥 → TyPanel，逐业务功能未验|
|src/components/audio-tools/LxRiskDialog.tsx|createPortal 17，ThemedDialog 17|Web 或语义采集候选，待验触发条件|
|src/components/audio-tools/LxSourceDialog.tsx|createPortal 141，ConfirmDialog 144|Web 或语义采集候选，待验触发条件|
|src/components/audio-tools/QualityDialog.tsx|ThemedDialog 130|Web 或语义采集候选，待验触发条件|
|src/components/command-palette/CommandPaletteInlineFrame.tsx|createPortal 53|Web 或语义采集候选，待验触发条件|
|src/components/mobile-player/MobileLyricMatcher.tsx|createPortal 21|Web 或语义采集候选，待验触发条件|
|src/components/mobile-player/MobilePlayerSheet.tsx|createPortal 38|Web 或语义采集候选，待验触发条件|
|src/components/modal/AutomixModelReminder.tsx|ThemedDialog 53|Web 或语义采集候选，待验触发条件|
|src/components/modal/feedback/FeedbackPanel.tsx|createPortal 131|Web 或语义采集候选，待验触发条件|
|src/components/modal/LyricFilterSettingsModal.tsx|ThemedDialog 309|Web 或语义采集候选，待验触发条件|
|src/components/modal/playback-entry-view/LatticeFmNotice.tsx|createPortal 33|Web 或语义采集候选，待验触发条件|
|src/components/modal/ReleaseNotesDialog.tsx|createPortal 51|Web 或语义采集候选，待验触发条件|
|src/components/modal/settings/AudioCacheTasks.tsx|OperationPanel 51|结构化桥 → TyPanel，逐业务功能未验|
|src/components/modal/settings/AutomixModelsSection.tsx|ThemedDialog 343，ConfirmDialog 392|含平台条件，须区分手机和桌面可达性|
|src/components/modal/settings/DiscoverySettingsPage.tsx|OperationPanel 110，createPortal 129|新手机版走原生。保留浏览器分支|
|src/components/modal/settings/GraphicsSettingsSubview.tsx|ThemedDialog 185|含平台条件，须区分手机和桌面可达性|
|src/components/modal/settings/ImportConfirmDialog.tsx|ThemedDialog 380|Web 或语义采集候选，待验触发条件|
|src/components/modal/settings/LocalMusicScanSettingsPage.tsx|OperationPanel 546，createPortal 553|新手机版走原生。保留浏览器分支|
|src/components/modal/settings/MobileSettingsLanding.tsx|createPortal 83|普通首页已无 portal。背屏编辑和指南另查|
|src/components/modal/settings/PlatformAccountsPage.tsx|MobileSheet 622,806,956,1000，createPortal 662|新手机版走原生。保留浏览器分支|
|src/components/modal/settings/SearchSettingsPage.tsx|OperationPanel 39，createPortal 42|新手机版走原生。保留浏览器分支|
|src/components/modal/settings/SourceExtensionSettings.tsx|createPortal 21，ThemedDialog 21|Web 或语义采集候选，待验触发条件|
|src/components/modal/SleepTimerSheet.tsx|createPortal 26|Web 或语义采集候选，待验触发条件|
|src/components/modal/UnavailableReplacementDialog.tsx|ThemedDialog 88|Web 或语义采集候选，待验触发条件|
|src/components/panelTab/AudioEqualizerDialog.tsx|createPortal 209，ThemedDialog 210|Web 或语义采集候选，待验触发条件|
|src/components/panelTab/LyricFileDialog.tsx|createPortal 112，ThemedDialog 113|Web 或语义采集候选，待验触发条件|
|src/components/panelTab/QueueTab.tsx|TextInputDialog 292|Web 或语义采集候选，待验触发条件|
|src/components/perfCheck/PerfCheckOverlay.tsx|createPortal 50|Web 直绘|
|src/components/shared/ConfirmDialog.tsx|ThemedDialog 55|Web 或语义采集候选，待验触发条件|
|src/components/shared/ConsoleLogPanel.tsx|createPortal 152|Web 或语义采集候选，待验触发条件|
|src/components/shared/CustomSelect.tsx|createPortal 259|Web 或语义采集候选，待验触发条件|
|src/components/shared/DraggableDebugWindow.tsx|createPortal 109|Web 或语义采集候选，待验触发条件|
|src/components/shared/MobileSheet.tsx|createPortal 82|独立 MobileSheet 含 Web 直绘风险，检查 Android 路径|
|src/components/shared/ObsCopyUrlButton.tsx|createPortal 127|Web 或语义采集候选，待验触发条件|
|src/components/shared/OperationPanel.tsx|MobileSheet 188|新手机版走原生。保留浏览器分支|
|src/components/shared/PlaylistSelectionDialog.tsx|ThemedDialog 52|Web 或语义采集候选，待验触发条件|
|src/components/shared/SongMetadataMatchPanel.tsx|OperationPanel 60|结构化桥 → TyPanel，逐业务功能未验|
|src/components/shared/TextInputDialog.tsx|ThemedDialog 63|Web 或语义采集候选，待验触发条件|
|src/components/UnifiedPanel.tsx|MobilePlayerSheet 125|Web 或语义采集候选，待验触发条件|
|src/components/visualizer/tempera/TemperaImageLayerDialog.tsx|createPortal 178，ThemedDialog 179|Web 或语义采集候选，待验触发条件|
|src/library/suites/mobile/account/GridAccountSurface.tsx|createPortal 169,169,170，ConfirmDialog 171|Web 或语义采集候选，待验触发条件|
|src/library/suites/mobile/MobileArtist.tsx|OperationPanel 163|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/MobileCollection.tsx|MobileSheet 187|独立 MobileSheet 含 Web 直绘风险，检查 Android 路径|
|src/library/suites/mobile/MobileCollectionMenu.tsx|OperationPanel 449|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/MobileHome.tsx|createPortal 159|Web 或语义采集候选，待验触发条件|
|src/library/suites/mobile/MobileHomeOverview.tsx|MobileSheet 310|独立 MobileSheet 含 Web 直绘风险，检查 Android 路径|
|src/library/suites/mobile/MobileHomeSources.tsx|OperationPanel 86|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/native/discovery/DiscoveryHistoryPanel.tsx|OperationPanel 35|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/native/discovery/NativeDiscoveryHome.tsx|OperationPanel 752,760,777,779,786|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/native/LibraryDisplaySettingsSheet.tsx|MobileSheet 188|独立 MobileSheet 含 Web 直绘风险，检查 Android 路径|
|src/library/suites/mobile/native/ListeningFootprintPage.tsx|createPortal 187|Web 或语义采集候选，待验触发条件|
|src/library/suites/mobile/native/LocalLibraryManagementPanel.tsx|OperationPanel 94|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/native/LocalSongActionSheet.tsx|OperationPanel 96|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/native/NativeHomeOverview.tsx|OperationPanel 121|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/native/NativeLocalLibrary.tsx|MobileSheet 157|独立 MobileSheet 含 Web 直绘风险，检查 Android 路径|
|src/library/suites/mobile/native/NativeLocalMusicSubpage.tsx|createPortal 481，OperationPanel 547|同时含原生模型与其他分支，不能合并判定|
|src/library/suites/mobile/native/NativeUnifiedLibrary.tsx|OperationPanel 745,786，MobileSheet 849,881,893|同时含原生模型与其他分支，不能合并判定|
|src/library/suites/mobile/native/OwnedPlaylistImportPanel.tsx|OperationPanel 1369，createPortal 1455|同时含原生模型与其他分支，不能合并判定|
|src/library/suites/mobile/native/OwnedPlaylistManagePanel.tsx|OperationPanel 135|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/native/OwnedPlaylistSelectionPage.tsx|OperationPanel 173|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/native/PlatformPlaylistManagePanel.tsx|OperationPanel 44|结构化桥 → TyPanel，逐业务功能未验|
|src/library/suites/mobile/native/SmartRuleEditor.tsx|MobileSheet 309|独立 MobileSheet 含 Web 直绘风险，检查 Android 路径|
|src/library/suites/mobile/native/useLibraryInsights.tsx|OperationPanel 159,353,410，MobileSheet 194|同时含原生模型与其他分支，不能合并判定|

目录定义 76 处，弹层候选文件 69 个。索引不包括所有别名、运行时注入和第三方 SDK 内部窗口。实际残余需按照机型、业务状态和动作路径再测。


## 552 对预览边界的修正

551 的左下角完整试看和原生近似小样已撤下。**实时歌词舞台预览**与播放舞台核心均属允许的 WebView 画面。设置页、按钮、分区、滑块、预览暂停和返回均由原生 UI 操作。表单语义树仍存在，预览例外不豁免它。主表第 14 项保留 M。其余 104 项沿用原记录，本次没有重测或上调。见 [原版渲染复核](../native-1.5.336/README.md)。
