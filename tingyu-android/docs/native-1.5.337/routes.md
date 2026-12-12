# 553 设置入口与实际转场

由 settingsRouteInventory.test.ts 遍历 Android 目录、目标、控件、快捷方式、搜索结果和 shell 映射，另以 rearRouteStack.test.ts 校验 8 个背屏目标。下表前 174 行由测试生成，后续补入宿主内部分支和条件直达入口。记录按入口计数，包含同页锚点及能力受限项，不能当成独立页面数或设备通过数。目录按全部能力开启展开，真机还会根据设备能力、版本和账号筛选。旧别名 system-about 解析到 system-support。深度以设置首页为 0，+1 相对于实际父页，外部表示保留原返回目标。

## 路径代号

- P 为手机单栏。settingsRouteStack → pendingPath → recordMotion → settingsScenePath → SettingsLayers.accept → SettingsFrames → graphicsLayer.translationX。确认后前进与返回均取 TingYuMotion.MiuixNavProgrammaticMs 500 ms 和 MiuixNavProgrammaticEasing 即 NavSettle，response 0.8，damping 0.95。新页从右 100% 到 0，父页到左 25%，返回反向，RTL 镜像。表中 P 改为确认后完整 pop，手势过程中不挂父页。切换独立同层目标用相邻绘制层，模型修订不启动切换。中断从当前位置反向。原生设置页保持原有透明度。
- S 为分栏内的 P 目标。PadSettingsDetail 按页面键和歌词模式区分，在右栏裁切范围用 settingsPageTransform，进出同上，父层透明度 1 ↔ 0.9。F 为跨出分栏的编辑器等，settingsLayerTransform 和 rememberSettingsSlotWrapperModifier 共用同一时钟。C 为原生页内 AnimatedContent，使用 settingsPageTransform。以上都尊重减少动态效果。P 的新开始、首次位移、结束、中断和跳过埋点不代表 S、F、C 的实测记录。
- A 是原地锚点、标签或选项，M 是独立弹层，均无页面推入。E 走既有外部交接，舞台保留不透明首帧保护与连续转场，不能把这些入口计作内部 500 ms 推页。播放器列表为同类业务目标，入口可用性取决于当前播放模式。设置搜索直达同页焦点会按命中的分区和焦点键还原搜索页。
- 路由表来自注册数据、实际分发与宿主代码。并非所有组合均做过设备点击。以 SettingsLayersTest 的中间位置、CommittedBackHandlerTest 的取消及确认、设备抽验分别验收。未接背屏硬件。D 编号对应文末完整业务键，非诊断汇总 ID。诊断的 correlationId 由序号、源路径和目标路径的无符号 base36 哈希组成，不含搜索词。skip-model 仅记录一次连续刷新。

|入口|源|目标|深度|渲染|553 进出|552 情况|
|---|---|---|---|---|---|---|
|搜索设置|settings:index|settings:catalog:search|1|NativeSettingsCatalogPage|P|普通前进，部分跟手返回|
|播放与队列|settings:index|D1|1|SettingsFlowPage|P|普通前进，部分跟手返回|
|播放与队列|settings:catalog:search|D1|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|播放基础|settings:catalog:search|D2|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|播放基础|D1|anchor:playbackStartup|1|所属页控件|A|保留控件行为|
|playback-startup|settings:catalog:search|D2|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|playback-startup|D1|anchor:playbackStartup|1|所属页控件|A|保留控件行为|
|playback-fade|settings:catalog:search|D3|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|playback-fade|D1|anchor:playbackFade|1|所属页控件|A|保留控件行为|
|智能音源接力|settings:catalog:search|D4|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|智能音源接力|D1|D4|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|队列与切歌|settings:catalog:search|D5|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|队列与切歌|D1|anchor:queueSettings|1|所属页控件|A|保留控件行为|
|queue-add|settings:catalog:search|D6|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|queue-add|D1|anchor:queueAddition|1|所属页控件|A|保留控件行为|
|queue-auto-skip|settings:catalog:search|D7|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|queue-auto-skip|D1|anchor:autoSkipUnplayable|1|所属页控件|A|保留控件行为|
|simultaneous-playback|settings:catalog:search|D8|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|simultaneous-playback|D1|anchor:allowSimultaneousPlayback|1|所属页控件|A|保留控件行为|
|过渡与混音|settings:catalog:search|D9|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|过渡与混音|D1|anchor:transitionSettings|1|所属页控件|A|保留控件行为|
|sleep|settings:catalog:search|panel:sleep|1|原生工具或定时面板|M|保留浮层|
|sleep|settings:index|panel:sleep|0|原生工具或定时面板|M|保留浮层|
|sleep|D1|panel:sleep|1|原生工具或定时面板|M|保留浮层|
|播放记录回传|settings:catalog:search|D10|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|播放记录回传|D1|anchor:scrobbleSettings|1|所属页控件|A|保留控件行为|
|音质与音效|settings:index|D11|1|SettingsFlowPage|P|普通前进，部分跟手返回|
|音质与音效|settings:catalog:search|D11|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|音质偏好与当前歌曲|settings:catalog:search|panel:quality|1|原生工具或定时面板|M|保留浮层|
|音质偏好与当前歌曲|D11|panel:quality|1|原生工具或定时面板|M|保留浮层|
|听屿音效|settings:catalog:search|panel:effects|1|原生工具或定时面板|M|保留浮层|
|听屿音效|settings:index|panel:effects|0|原生工具或定时面板|M|保留浮层|
|听屿音效|D11|panel:effects|1|原生工具或定时面板|M|保留浮层|
|USB 音频输出|settings:catalog:search|settings:native:usbAudio|2|NativeSettingsContent|P|普通前进，部分跟手返回|
|USB 音频输出|D11|settings:native:usbAudio|2|NativeSettingsContent|P|普通前进，部分跟手返回|
|权益与兑换|settings:catalog:search|settings:native:entitlements|2|NativeSettingsContent|P|普通前进，部分跟手返回|
|权益与兑换|settings:index|settings:native:entitlements|1|NativeSettingsContent|P|普通前进，部分跟手返回|
|权益与兑换|D11|settings:native:entitlements|2|NativeSettingsContent|P|普通前进，部分跟手返回|
|音量与响度|settings:catalog:search|D12|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|音量与响度|D11|anchor:replayGainSettings|1|所属页控件|A|保留控件行为|
|歌词与舞台|settings:index|settings:document:lyrics-stage|1|SettingsFlowPage|P|普通前进，部分跟手返回|
|歌词与舞台|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|rear-entry|settings:catalog:search|settings:rear:control|2|NativeRearControlPage|P|普通前进，部分跟手返回|
|rear-entry|settings:index|settings:rear:control|1|NativeRearControlPage|P|普通前进，部分跟手返回|
|rear-entry|settings:document:lyrics-stage|settings:rear:control|2|NativeRearControlPage|P|普通前进，部分跟手返回|
|rear-awake|settings:catalog:search|settings:rear:advanced|2|NativeRearControlPage|P|普通前进，部分跟手返回|
|rear-awake|settings:document:lyrics-stage|settings:rear:advanced|2|NativeRearControlPage|P|普通前进，部分跟手返回|
|desktop-lyrics|settings:catalog:search|settings:native:desktop|2|NativeSettingsContent|P|普通前进，部分跟手返回|
|desktop-lyrics|settings:document:lyrics-stage|settings:native:desktop|2|NativeSettingsContent|P|普通前进，部分跟手返回|
|bluetooth-lyrics|settings:catalog:search|settings:native:bluetooth|2|NativeSettingsContent|P|普通前进，部分跟手返回|
|bluetooth-lyrics|settings:document:lyrics-stage|settings:native:bluetooth|2|NativeSettingsContent|P|普通前进，部分跟手返回|
|stage-renderer|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|stage-renderer|settings:document:lyrics-stage|anchor:lyricsRenderer|1|所属页控件|A|保留控件行为|
|transparent-stage-bg|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|transparent-stage-bg|settings:document:lyrics-stage|anchor:lyricsRenderer|1|所属页控件|A|保留控件行为|
|player-display|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|player-display|settings:document:lyrics-stage|anchor:mobilePlayerDisplay|1|所属页控件|A|保留控件行为|
|歌词获取与匹配|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|歌词获取与匹配|settings:document:lyrics-stage|anchor:autoUseBestLyric|1|所属页控件|A|保留控件行为|
|best-lyric|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|best-lyric|settings:document:lyrics-stage|anchor:autoUseBestLyric|1|所属页控件|A|保留控件行为|
|simplified-lyric|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|simplified-lyric|settings:document:lyrics-stage|anchor:lyricVariantSimplified|1|所属页控件|A|保留控件行为|
|local-lyric-priority|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|local-lyric-priority|settings:document:lyrics-stage|anchor:localLyricPriority|1|所属页控件|A|保留控件行为|
|歌词格式顺序|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|歌词格式顺序|settings:document:lyrics-stage|anchor:lyricFormatOrder|1|所属页控件|A|保留控件行为|
|lyric-source-priority|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|lyric-source-priority|settings:document:lyrics-stage|anchor:lyricMatchPriority|1|所属页控件|A|保留控件行为|
|歌词时间偏移|settings:catalog:search|D13|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|歌词时间偏移|settings:document:lyrics-stage|D13|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|歌词过滤|settings:catalog:search|D13|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|歌词过滤|settings:document:lyrics-stage|D13|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|歌词舞台|settings:catalog:search|D14|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|歌词舞台|settings:index|D14|1|SettingsFlowPage|P|普通前进，部分跟手返回|
|歌词舞台|settings:document:lyrics-stage|D14|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|random-stage-style|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|random-stage-style|settings:document:lyrics-stage|anchor:randomStyleRange|1|所属页控件|A|保留控件行为|
|歌词舞台行为|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|歌词舞台行为|settings:document:lyrics-stage|anchor:stageBehaviorQuick|1|所属页控件|A|保留控件行为|
|lyrics-auto-rotate|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|lyrics-auto-rotate|settings:document:lyrics-stage|anchor:stageLyricsAutoRotateQuick|1|所属页控件|A|保留控件行为|
|keep-screen-on|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|keep-screen-on|settings:document:lyrics-stage|anchor:stageKeepScreenOnQuick|1|所属页控件|A|保留控件行为|
|immersive|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|immersive|settings:document:lyrics-stage|anchor:stageImmersiveQuick|1|所属页控件|A|保留控件行为|
|极简歌词|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|极简歌词|settings:document:lyrics-stage|anchor:minimalLyricsKeepOnQuick|1|所属页控件|A|保留控件行为|
|minimal-lyrics-keep-on|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|minimal-lyrics-keep-on|settings:document:lyrics-stage|anchor:minimalLyricsKeepOnQuick|1|所属页控件|A|保留控件行为|
|stage-quality|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|stage-quality|settings:document:lyrics-stage|anchor:graphicsPerformance|1|所属页控件|A|保留控件行为|
|舞台主题与备份|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|舞台主题与备份|settings:document:lyrics-stage|anchor:themePresets|1|所属页控件|A|保留控件行为|
|stage-theme-presets|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|stage-theme-presets|settings:document:lyrics-stage|anchor:themePresets|1|所属页控件|A|保留控件行为|
|ai-theme-provider|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|ai-theme-provider|settings:document:lyrics-stage|anchor:mobileAiProvider|1|所属页控件|A|保留控件行为|
|appearance-import-export|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|appearance-import-export|settings:document:lyrics-stage|anchor:importExportTitle|1|所属页控件|A|保留控件行为|
|舞台主题编辑器|settings:catalog:search|D14|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|舞台主题编辑器|settings:document:lyrics-stage|D14|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|coloros|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|coloros|settings:document:lyrics-stage|anchor:colorOsLyrics|1|所属页控件|A|保留控件行为|
|video-layer|settings:catalog:search|settings:document:lyrics-stage|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|video-layer|settings:document:lyrics-stage|anchor:videoLayerSettings|1|所属页控件|A|保留控件行为|
|外观与交互|settings:index|D15|1|SettingsFlowPage|P|普通前进，部分跟手返回|
|外观与交互|settings:catalog:search|D15|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|主题与外观|settings:catalog:search|D16|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|主题与外观|D15|anchor:interfaceAppearance|1|所属页控件|A|保留控件行为|
|导航与播放器样式|settings:catalog:search|D17|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|导航与播放器样式|D15|anchor:dockStyle|1|所属页控件|A|保留控件行为|
|interface-layout|settings:catalog:search|D18|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|interface-layout|D15|anchor:playbackEntryView|1|所属页控件|A|保留控件行为|
|动画与交互|settings:catalog:search|D19|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|动画与交互|D15|anchor:graphicsMotion|1|所属页控件|A|保留控件行为|
|reduce-motion|settings:catalog:search|D19|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|reduce-motion|D15|anchor:graphicsMotion|1|所属页控件|A|保留控件行为|
|音乐来源与资料库|settings:index|D20|1|SettingsFlowPage|P|普通前进，部分跟手返回|
|音乐来源与资料库|settings:catalog:search|D20|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|音乐平台账号|settings:catalog:search|settings:document:accounts|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|音乐平台账号|settings:index|settings:document:accounts|1|SettingsFlowPage|P|普通前进，部分跟手返回|
|音乐平台账号|D20|settings:document:accounts|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|音乐来源排序|settings:catalog:search|settings:document:discovery|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|音乐来源排序|D20|settings:document:discovery|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|navidrome|settings:catalog:search|D21|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|navidrome|D20|anchor:navidrome|1|所属页控件|A|保留控件行为|
|local-scan|settings:catalog:search|settings:document:localMusicScan|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|local-scan|D20|settings:document:localMusicScan|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|local-watch|settings:catalog:search|D22|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|local-watch|D20|anchor:localLibraryWatch|1|所属页控件|A|保留控件行为|
|听屿自建歌单|settings:catalog:search|D23|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|听屿自建歌单|D20|anchor:ownedPlaylists|1|所属页控件|A|保留控件行为|
|资料库显示设置|settings:catalog:search|D24|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|资料库显示设置|D20|anchor:homeTabsVisibility|1|所属页控件|A|保留控件行为|
|library-suite|settings:catalog:search|D25|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|library-suite|D20|anchor:librarySuite|1|所属页控件|A|保留控件行为|
|bravais|settings:catalog:search|D26|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|bravais|D20|anchor:bravaisSettings|1|所属页控件|A|保留控件行为|
|推荐设置|settings:catalog:search|settings:document:discovery|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|推荐设置|D20|settings:document:discovery|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|search-preferences|settings:catalog:search|settings:document:search|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|search-preferences|D20|settings:document:search|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|高级来源管理|D20|anchor:sourceExtensions|1|所属页控件|A|保留控件行为|
|存储与同步|settings:index|D27|1|SettingsFlowPage|P|普通前进，部分跟手返回|
|存储与同步|settings:catalog:search|D27|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|缓存与离线数据|settings:catalog:search|D28|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|缓存与离线数据|D27|anchor:androidOffline|1|所属页控件|A|保留控件行为|
|数据同步|settings:catalog:search|D29|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|数据同步|D27|anchor:syncEnable|1|所属页控件|A|保留控件行为|
|导入导出|settings:catalog:search|D30|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|导入导出|D27|anchor:libraryBackup|1|所属页控件|A|保留控件行为|
|系统与支持|settings:index|D31|1|SettingsFlowPage|P|普通前进，部分跟手返回|
|系统与支持|settings:catalog:search|D31|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|language|settings:catalog:search|D32|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|language|D31|anchor:languageSettings|1|所属页控件|A|保留控件行为|
|显示与兼容|settings:catalog:search|D33|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|显示与兼容|D31|anchor:androidPhoneFit|1|所属页控件|A|保留控件行为|
|phone-fit|settings:catalog:search|D33|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|phone-fit|D31|anchor:androidPhoneFit|1|所属页控件|A|保留控件行为|
|关于与更新|settings:index|D34|1|SettingsFlowPage|P|普通前进，部分跟手返回|
|关于与更新|settings:catalog:search|D34|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|版本与更新|settings:catalog:search|D35|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|版本与更新|D34|anchor:helpUpdates|1|所属页控件|A|保留控件行为|
|公告中心|settings:catalog:search|settings:native:announcements|2|NativeSettingsContent|P|普通前进，部分跟手返回|
|公告中心|D34|settings:native:announcements|2|NativeSettingsContent|P|普通前进，部分跟手返回|
|关于与开源|settings:catalog:search|D36|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|关于与开源|D34|anchor:helpAttribution|1|所属页控件|A|保留控件行为|
|问题反馈与诊断|settings:catalog:search|D37|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|问题反馈与诊断|D34|anchor:helpDiagnostics|1|所属页控件|A|保留控件行为|
|性能诊断|settings:catalog:search|D38|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|性能诊断|D34|D38|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|匿名使用统计|settings:catalog:search|D39|2|SettingsFlowPage|P|普通前进，部分跟手返回|
|匿名使用统计|D34|anchor:helpAnonymousTelemetry|1|所属页控件|A|保留控件行为|
|背屏 advanced|settings:rear:control|settings:rear:advanced|2|NativeRearControlPage|P|旧栈缺中间父级，同层替换|
|背屏 diagnostics|settings:rear:control|settings:document:rear-diagnostics|2|SettingsFlowPage|P|旧栈缺中间父级，同层替换|
|背屏 guide|settings:rear:control|settings:document:rear-guide|2|SettingsFlowPage|P|旧栈缺中间父级，同层替换|
|背屏 appearance|settings:rear:control|settings:document:rear-appearance|2|SettingsFlowPage|P|旧栈缺中间父级，同层替换|
|背屏 appearance-theme|settings:document:rear-appearance|settings:document:rear-appearance-theme|3|SettingsFlowPage|P|旧栈缺中间父级，同层替换|
|背屏 appearance-editor|settings:document:rear-appearance|settings:document:rear-appearance-editor|3|SettingsFlowPage|P|旧栈缺中间父级，同层替换|
|背屏 appearance-backup|settings:document:rear-appearance|settings:document:rear-appearance-backup|3|SettingsFlowPage|P|旧栈缺中间父级，同层替换|
|背屏外观直达|命令面板|settings:document:rear-appearance|外部|SettingsFlowPage|E|保留直达，父链补全|
|设置搜索独立入口|设置父页|settings:document:search|+1|SettingsFlowPage|P|普通前进，部分跟手返回|
|发现独立入口|设置父页|settings:document:discovery|+1|SettingsFlowPage|P|普通前进，部分跟手返回|
|本地扫描独立入口|设置父页|settings:document:localMusicScan|+1|SettingsFlowPage|P|普通前进，部分跟手返回|
|账号独立入口|设置父页|settings:document:accounts|+1|SettingsFlowPage|P|普通前进，部分跟手返回|
|音源独立入口|设置父页|settings:document:lxSources|+1|SettingsFlowPage|P|普通前进，部分跟手返回|
|通用分区|设置索引或命令|settings:document:options:general:…|+1 / 外部|SettingsFlowPage|P / E|保留分区入口，按可用能力显示|
|音频分区|设置索引或命令|settings:document:options:audio:…|+1 / 外部|SettingsFlowPage|P / E|保留分区入口，按可用能力显示|
|外观分区|设置索引或命令|settings:document:options:appearance:…|+1 / 外部|SettingsFlowPage|P / E|保留分区入口，按可用能力显示|
|图形分区|设置索引或命令|settings:document:options:graphics:…|+1 / 外部|SettingsFlowPage|P / E|保留分区入口，按可用能力显示|
|播放分区|设置索引或命令|settings:document:options:playback:…|+1 / 外部|SettingsFlowPage|P / E|保留分区入口，按可用能力显示|
|存储分区|设置索引或命令|settings:document:options:storage:…|+1 / 外部|SettingsFlowPage|P / E|保留分区入口，按可用能力显示|
|歌词分区|设置索引或命令|settings:document:options:lyrics:…|+1 / 外部|SettingsFlowPage|P / E|保留分区入口，按可用能力显示|
|关于分区|设置索引或命令|settings:document:help:help:…|+1 / 外部|SettingsFlowPage|P / E|保留分区入口，按可用能力显示|
|隐私分区|设置索引或命令|settings:document:options:privacy:…|+1 / 外部|SettingsFlowPage|P / E|保留分区入口，按可用能力显示|
|反馈分区|设置索引或命令|settings:document:options:feedback:…|+1 / 外部|SettingsFlowPage|P / E|保留分区入口，按可用能力显示|
|desktop|原生设置或关联入口|settings:native:desktop|+1|LyricsSettingsSheet|P|普通前进，部分跟手返回|
|bluetooth|原生设置或关联入口|settings:native:bluetooth|+1|BluetoothLyricsSettingsSheet|P|普通前进，部分跟手返回|
|coffee|原生设置或关联入口|settings:native:coffee|+1|SupportSheets|P|普通前进，部分跟手返回|
|group|原生设置或关联入口|settings:native:group|+1|SupportSheets|P|普通前进，部分跟手返回|
|licenses|原生设置或关联入口|settings:native:licenses|+1|ThirdPartyLicensesPage|P|普通前进，部分跟手返回|
|announcements|原生设置或关联入口|settings:native:announcements|+1|AnnouncementCenterPage|P|普通前进，部分跟手返回|
|discoveryCovers|原生设置或关联入口|settings:native:discoveryCovers|+1|DiscoveryCoverSettingsPage|P|普通前进，部分跟手返回|
|usbAudio|原生设置或关联入口|settings:native:usbAudio|+1|UsbAudioSettingsPage|P|普通前进，部分跟手返回|
|customTheme|原生设置或关联入口|settings:native:customTheme|+1|CustomThemeEditor|P|普通前进，部分跟手返回|
|entitlements|原生设置或关联入口|settings:native:entitlements|+1|EntitlementsSettingsPage|P|普通前进，部分跟手返回|
|车载子页|settings:native:bluetooth|CarLyricsPage.Devices|+1|BluetoothLyricsSettingsSheet|C|既有普通动画|
|车载子页|settings:native:bluetooth|CarLyricsPage.Advanced|+1|BluetoothLyricsSettingsSheet|C|既有普通动画|
|车载子页|settings:native:bluetooth|CarLyricsPage.Help|+1|BluetoothLyricsSettingsSheet|C|既有普通动画|
|公告详情|settings:native:announcements|detail|+1|AnnouncementCenterPage|C|既有普通动画|
|舞台样式与字体|settings:document:lyrics-stage|editor:stage|+1|SettingsFlowPage|P|同业务前缀时缺独立层|
|主题与配色|editor:stage|editor:stage-theme|+1|SettingsFlowPage|P|同业务前缀时缺独立层|
|主题编辑|外观|editor:theme-park|+1|SettingsFlowPage|P|同业务前缀时缺独立层|
|舞台外观|极简|visualizer|外部|SettingsFlowPage|E|保留原有播放器交接|
|播放设置|极简|playback-queue|外部|SettingsFlowPage|E|保留原有播放器交接|
|舞台外观|歌词舞台|visualizer|外部|SettingsFlowPage|E|保留原有播放器交接|
|播放设置|歌词舞台|playback-queue|外部|SettingsFlowPage|E|保留原有播放器交接|
|歌词动画、字幕、滑块|editor:stage|当前页|0|SettingsFlowPage|A|保留局部更新|
|撤销确认、计时、筛选弹窗|宿主页|modal|0|TyPanel / SettingsModal|M|保留弹层|
|横屏分栏目录|设置左栏|右侧目标|右栏|PadSettingsDetail|S|保留详情动画|
|横屏全屏编辑|分栏|editor / native|+1|ComposeChromeHost|F|保留全屏层|

## 业务键索引

- D1 `settings:document:options:playback:destination:%5B%5B%22playbackStartup%22%2C%22playbackFade%22%2C%22queueSettings%22%2C%22sourceRelayQuick%22%2C%22transitionSettings%22%2C%22sleepTimerQuick%22%2C%22scrobbleSettings%22%5D%2C%22%22%5D:`
- D2 `settings:document:options:playback:destination:%5B%5B%22playbackStartup%22%2C%22playbackFade%22%2C%22queueSettings%22%2C%22sourceRelayQuick%22%2C%22transitionSettings%22%2C%22sleepTimerQuick%22%2C%22scrobbleSettings%22%5D%2C%22playbackStartup%22%5D:`
- D3 `settings:document:options:playback:destination:%5B%5B%22playbackStartup%22%2C%22playbackFade%22%2C%22queueSettings%22%2C%22sourceRelayQuick%22%2C%22transitionSettings%22%2C%22sleepTimerQuick%22%2C%22scrobbleSettings%22%5D%2C%22playbackFade%22%5D:`
- D4 `settings:document:options:playback:destination:%5B%5B%22sourceRelay%22%5D%2C%22sourceRelay%22%5D:`
- D5 `settings:document:options:playback:destination:%5B%5B%22playbackStartup%22%2C%22playbackFade%22%2C%22queueSettings%22%2C%22sourceRelayQuick%22%2C%22transitionSettings%22%2C%22sleepTimerQuick%22%2C%22scrobbleSettings%22%5D%2C%22queueSettings%22%5D:`
- D6 `settings:document:options:playback:destination:%5B%5B%22playbackStartup%22%2C%22playbackFade%22%2C%22queueSettings%22%2C%22sourceRelayQuick%22%2C%22transitionSettings%22%2C%22sleepTimerQuick%22%2C%22scrobbleSettings%22%5D%2C%22queueAddition%22%5D:`
- D7 `settings:document:options:playback:destination:%5B%5B%22playbackStartup%22%2C%22playbackFade%22%2C%22queueSettings%22%2C%22sourceRelayQuick%22%2C%22transitionSettings%22%2C%22sleepTimerQuick%22%2C%22scrobbleSettings%22%5D%2C%22autoSkipUnplayable%22%5D:`
- D8 `settings:document:options:playback:destination:%5B%5B%22playbackStartup%22%2C%22playbackFade%22%2C%22queueSettings%22%2C%22sourceRelayQuick%22%2C%22transitionSettings%22%2C%22sleepTimerQuick%22%2C%22scrobbleSettings%22%5D%2C%22allowSimultaneousPlayback%22%5D:`
- D9 `settings:document:options:playback:destination:%5B%5B%22playbackStartup%22%2C%22playbackFade%22%2C%22queueSettings%22%2C%22sourceRelayQuick%22%2C%22transitionSettings%22%2C%22sleepTimerQuick%22%2C%22scrobbleSettings%22%5D%2C%22transitionSettings%22%5D:`
- D10 `settings:document:options:playback:destination:%5B%5B%22playbackStartup%22%2C%22playbackFade%22%2C%22queueSettings%22%2C%22sourceRelayQuick%22%2C%22transitionSettings%22%2C%22sleepTimerQuick%22%2C%22scrobbleSettings%22%5D%2C%22scrobbleSettings%22%5D:`
- D11 `settings:document:options:playback:destination:%5B%5B%22audioQualityQuick%22%2C%22audioEffectsQuick%22%2C%22replayGainSettings%22%5D%2C%22%22%5D:`
- D12 `settings:document:options:playback:destination:%5B%5B%22audioQualityQuick%22%2C%22audioEffectsQuick%22%2C%22replayGainSettings%22%5D%2C%22replayGainSettings%22%5D:`
- D13 `settings:document:options:playback:destination:%5B%5B%5D%2C%22%22%5D:`
- D14 `settings:document:options:appearance:destination:%5B%5B%5D%2C%22%22%5D:`
- D15 `settings:document:options:appearance:destination:%5B%5B%22interfaceAppearance%22%2C%22dockStyle%22%2C%22playbackEntryView%22%2C%22graphicsMotion%22%5D%2C%22%22%5D:`
- D16 `settings:document:options:appearance:destination:%5B%5B%22interfaceAppearance%22%2C%22dockStyle%22%2C%22playbackEntryView%22%2C%22graphicsMotion%22%5D%2C%22interfaceAppearance%22%5D:`
- D17 `settings:document:options:appearance:destination:%5B%5B%22interfaceAppearance%22%2C%22dockStyle%22%2C%22playbackEntryView%22%2C%22graphicsMotion%22%5D%2C%22dockStyle%22%5D:`
- D18 `settings:document:options:appearance:destination:%5B%5B%22interfaceAppearance%22%2C%22dockStyle%22%2C%22playbackEntryView%22%2C%22graphicsMotion%22%5D%2C%22playbackEntryView%22%5D:`
- D19 `settings:document:options:appearance:destination:%5B%5B%22interfaceAppearance%22%2C%22dockStyle%22%2C%22playbackEntryView%22%2C%22graphicsMotion%22%5D%2C%22graphicsMotion%22%5D:`
- D20 `settings:document:options:general:destination:%5B%5B%22accountsQuick%22%2C%22musicSourceOrderQuick%22%2C%22navidrome%22%2C%22localMusicQuick%22%2C%22localLibraryWatch%22%2C%22homeTabsVisibility%22%2C%22ownedPlaylists%22%2C%22librarySuite%22%2C%22bravaisSettings%22%2C%22discoveryQuick%22%2C%22searchQuick%22%2C%22sourceExtensions%22%5D%2C%22%22%5D:`
- D21 `settings:document:options:general:destination:%5B%5B%22accountsQuick%22%2C%22musicSourceOrderQuick%22%2C%22navidrome%22%2C%22localMusicQuick%22%2C%22localLibraryWatch%22%2C%22homeTabsVisibility%22%2C%22ownedPlaylists%22%2C%22librarySuite%22%2C%22bravaisSettings%22%2C%22discoveryQuick%22%2C%22searchQuick%22%2C%22sourceExtensions%22%5D%2C%22navidrome%22%5D:`
- D22 `settings:document:options:general:destination:%5B%5B%22accountsQuick%22%2C%22musicSourceOrderQuick%22%2C%22navidrome%22%2C%22localMusicQuick%22%2C%22localLibraryWatch%22%2C%22homeTabsVisibility%22%2C%22ownedPlaylists%22%2C%22librarySuite%22%2C%22bravaisSettings%22%2C%22discoveryQuick%22%2C%22searchQuick%22%2C%22sourceExtensions%22%5D%2C%22localLibraryWatch%22%5D:`
- D23 `settings:document:options:general:destination:%5B%5B%22accountsQuick%22%2C%22musicSourceOrderQuick%22%2C%22navidrome%22%2C%22localMusicQuick%22%2C%22localLibraryWatch%22%2C%22homeTabsVisibility%22%2C%22ownedPlaylists%22%2C%22librarySuite%22%2C%22bravaisSettings%22%2C%22discoveryQuick%22%2C%22searchQuick%22%2C%22sourceExtensions%22%5D%2C%22ownedPlaylists%22%5D:`
- D24 `settings:document:options:general:destination:%5B%5B%22accountsQuick%22%2C%22musicSourceOrderQuick%22%2C%22navidrome%22%2C%22localMusicQuick%22%2C%22localLibraryWatch%22%2C%22homeTabsVisibility%22%2C%22ownedPlaylists%22%2C%22librarySuite%22%2C%22bravaisSettings%22%2C%22discoveryQuick%22%2C%22searchQuick%22%2C%22sourceExtensions%22%5D%2C%22homeTabsVisibility%22%5D:`
- D25 `settings:document:options:general:destination:%5B%5B%22accountsQuick%22%2C%22musicSourceOrderQuick%22%2C%22navidrome%22%2C%22localMusicQuick%22%2C%22localLibraryWatch%22%2C%22homeTabsVisibility%22%2C%22ownedPlaylists%22%2C%22librarySuite%22%2C%22bravaisSettings%22%2C%22discoveryQuick%22%2C%22searchQuick%22%2C%22sourceExtensions%22%5D%2C%22librarySuite%22%5D:`
- D26 `settings:document:options:general:destination:%5B%5B%22accountsQuick%22%2C%22musicSourceOrderQuick%22%2C%22navidrome%22%2C%22localMusicQuick%22%2C%22localLibraryWatch%22%2C%22homeTabsVisibility%22%2C%22ownedPlaylists%22%2C%22librarySuite%22%2C%22bravaisSettings%22%2C%22discoveryQuick%22%2C%22searchQuick%22%2C%22sourceExtensions%22%5D%2C%22bravaisSettings%22%5D:`
- D27 `settings:document:options:storage:destination:%5B%5B%22androidOffline%22%2C%22cacheDetails%22%2C%22syncEnable%22%2C%22syncConfiguration%22%2C%22syncActions%22%2C%22libraryBackup%22%2C%22syncStatus%22%5D%2C%22%22%5D:`
- D28 `settings:document:options:storage:destination:%5B%5B%22androidOffline%22%2C%22cacheDetails%22%2C%22syncEnable%22%2C%22syncConfiguration%22%2C%22syncActions%22%2C%22libraryBackup%22%2C%22syncStatus%22%5D%2C%22androidOffline%22%5D:`
- D29 `settings:document:options:storage:destination:%5B%5B%22androidOffline%22%2C%22cacheDetails%22%2C%22syncEnable%22%2C%22syncConfiguration%22%2C%22syncActions%22%2C%22libraryBackup%22%2C%22syncStatus%22%5D%2C%22syncEnable%22%5D:`
- D30 `settings:document:options:storage:destination:%5B%5B%22androidOffline%22%2C%22cacheDetails%22%2C%22syncEnable%22%2C%22syncConfiguration%22%2C%22syncActions%22%2C%22libraryBackup%22%2C%22syncStatus%22%5D%2C%22libraryBackup%22%5D:`
- D31 `settings:document:options:general:destination:%5B%5B%22languageSettings%22%2C%22androidPhoneFit%22%2C%22mobilePlaybackHelp%22%5D%2C%22%22%5D:`
- D32 `settings:document:options:general:destination:%5B%5B%22languageSettings%22%2C%22androidPhoneFit%22%2C%22mobilePlaybackHelp%22%5D%2C%22languageSettings%22%5D:`
- D33 `settings:document:options:general:destination:%5B%5B%22languageSettings%22%2C%22androidPhoneFit%22%2C%22mobilePlaybackHelp%22%5D%2C%22androidPhoneFit%22%5D:`
- D34 `settings:document:options:general:destination:%5B%5B%22helpCurrentVersion%22%2C%22helpUpdates%22%2C%22helpReleaseNotes%22%2C%22announcementsQuick%22%2C%22helpAttribution%22%2C%22helpDiagnostics%22%2C%22performanceEntry%22%2C%22helpAnonymousTelemetry%22%2C%22helpVersion%22%5D%2C%22%22%5D:`
- D35 `settings:document:options:general:destination:%5B%5B%22helpCurrentVersion%22%2C%22helpUpdates%22%2C%22helpReleaseNotes%22%2C%22announcementsQuick%22%2C%22helpAttribution%22%2C%22helpDiagnostics%22%2C%22performanceEntry%22%2C%22helpAnonymousTelemetry%22%2C%22helpVersion%22%5D%2C%22helpUpdates%22%5D:`
- D36 `settings:document:options:general:destination:%5B%5B%22helpCurrentVersion%22%2C%22helpUpdates%22%2C%22helpReleaseNotes%22%2C%22announcementsQuick%22%2C%22helpAttribution%22%2C%22helpDiagnostics%22%2C%22performanceEntry%22%2C%22helpAnonymousTelemetry%22%2C%22helpVersion%22%5D%2C%22helpAttribution%22%5D:`
- D37 `settings:document:options:general:destination:%5B%5B%22helpCurrentVersion%22%2C%22helpUpdates%22%2C%22helpReleaseNotes%22%2C%22announcementsQuick%22%2C%22helpAttribution%22%2C%22helpDiagnostics%22%2C%22performanceEntry%22%2C%22helpAnonymousTelemetry%22%2C%22helpVersion%22%5D%2C%22helpDiagnostics%22%5D:`
- D38 `settings:document:options:general:destination:%5B%5B%22performanceDiagnostics%22%5D%2C%22performanceDiagnostics%22%5D:`
- D39 `settings:document:options:general:destination:%5B%5B%22helpCurrentVersion%22%2C%22helpUpdates%22%2C%22helpReleaseNotes%22%2C%22announcementsQuick%22%2C%22helpAttribution%22%2C%22helpDiagnostics%22%2C%22performanceEntry%22%2C%22helpAnonymousTelemetry%22%2C%22helpVersion%22%5D%2C%22helpAnonymousTelemetry%22%5D:`
