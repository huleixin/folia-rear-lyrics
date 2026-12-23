# 主题模式生产接入与验收

基于 P5-20261203-824b930f（协议 2）用户真机成功反馈接入。P5 APK/ZIP 已按 artifact-manifest.json 校验，原 research/theme-mode-poc/deliverables/phase5 保留不覆盖。没有将测试播放器、模拟歌曲、测试歌词或压力测试入口移入生产。

## 架构与数据

持久键 rear_lyrics/backend 新增 theme，旧值 lsp/shizuku 及默认 shizuku 不迁移；必须先关闭再切换。旧后端底层不改，只在共同入口阻止主题模式进入窗口/电源控制路径，包括快捷指令。设置仍由 NativeRearControlPage.kt 绘制。

ThemeRearData 使用 RearNativeTrack、RearLyricsState、UnifiedLyricsStore/RearNativeLyricLines、NativeArtworkRepository。原生歌曲身份和真实时钟优先，无新播放器、网络取词器或特权服务。新歌曲不继承旧歌词/控制 capability；完整 config/歌词不可变缓存、分块校验，正常播放只查询时间锚点。原生交付行模型已应用用户偏移，不再重复减偏移；前端原始模型才使用单独偏移。

18 个内建 Web 舞台从当前原组件只读导入，构建与注册表及原生 stage 顺序比对；保持视觉组件不改。公共依赖去重，按需挂载；保留旧画面冻结副本，不长期运行两个舞台；字体、布局与 Pixi 就绪后再显示。构建拒绝 App.tsx、资料库、在线音乐服务和主播放 store 泄入舞台依赖图。

既有音量/频段稀疏投影，没有额外 FFT 采集或连续频谱帧，音频响应频率不等同于前台。网页 URL 背景、视频层、投稿模组不随 ZIP 导出，使用内建回退。自定义图片和已有封面缓存经最大边 976 压缩，按不可变资源分块交付；不代理私有文件或任意网络 URL。图片失败不阻断舞台。字体离线，CSP 保留。

## 生命周期与 AOD

亮屏运行当前 Web 舞台；enterAod/pause 停止网页动画和查询，卸载运行舞台。MAML 原生莫奈氛围/极简按句更新、短刷新后降到 0 帧。深度息屏由系统冻结，无新增 WakeLock。exitAod/resume 获取最新快照、完整歌词、舞台和图片；重复 resume 合并。

AOD 默认关闭并明确标为实验性。原生按下一句边界安排 notifyChange；Binder vigilant 保留。AOD 查询次数、行版本与 MAML 生命周期独立记录，不把通知/查询成功当成物理刷新证据。各 ROM 的持续更新、双击恢复、功耗和防烧屏仍需验收。未经逐项证明的 AOD 封面/自定义图片选项未开放。

## 安全、版本与导出

Provider authority 为 io.github.huleixin.tingyu.theme，仅本 UID 或安装为系统应用的小米背屏宿主/主题管理器可访问。路由、列、SQL 参数、数据体积均有界；只导出视觉白名单和必要播放数据，过滤认证字段/私有路径。无 openFile、任意 URL 或系统操作接口。

控制只有 previous/next/play/pause/toggle/seek，校验 session/generation/nonce、去重、限速及 seek 范围；主线程执行前再校验模式与歌曲身份。关闭时旋转 nonce、清资源、移除 observer/AOD 定时。独立 signal Binder 通知待机主题重新启用。

状态区分未启用、等待读取、连接、渲染回执、休眠、不兼容、异常。开关不证明连接，休眠不超时判错，首帧回执仅说明 Web 层可见。MAML/HTML/JS 各有构建号，与 APK 内期望值及协议比较。

npm run theme:rear 清空 dist 后从当前源码生成版本化资源。sourceFingerprint 覆盖源、桥、字体、打包器、依赖锁；Gradle preBuild 核对源码指纹、ZIP SHA256 与原生常量。最终 Release 不跳过新鲜度校验。APK 内置 ZIP 与本地 ZIP 字节一致才可交付。

通过系统 ACTION_CREATE_DOCUMENT 离线导出到用户选择的位置，返回版本与 SHA256；不自动写其他应用目录。本次不新增后台分发服务，更新检查核对运行主题与 APK 内置兼容版本。外观和随机舞台复用既有模型，外观 JSON 可包含 AOD 样式，不恢复/改变后端选择。

## 真机使用及验收

1. 覆盖安装生产 private_beta APK。关闭背屏歌词，再选主题模式；旧独立 PoC APK 和 ZIP 不兼容新 authority，需替换本轮生产 ZIP。
2. 设置中导出 ZIP 到下载目录。备份当前系统背屏主题。
3. 生成并应用 AI 背屏壁纸，用当前 ROM 已支持的文件管理方式找到 Android/data/com.android.thememanager/files/MIUI/.ai_wallpaper/maml/新目录/rearscreen。先备份，将导出 ZIP 改名 rearscreen（无 .zip）手动替换并重新应用。若系统拒绝访问，停止并恢复备份；不要求额外特权工具。
4. 开启歌词，在线曲和本地曲各播放一次。检查实际主题/渲染器构建号与内置期望号，获得连接及首帧回执。缓存未更新先重新应用主题，不依据原始舞台源码版本判断生效。
5. 切流光、镜台、花火、绘光、商籁、凝彩及其余舞台；检查首帧、封面、背景、独立/跟随外观、随机舞台，快速切歌、暂停和 seek。
6. AOD 实验选项自愿开启后，检查两种外观及真实行更新；息屏期间换歌、舞台、背景，双击后应恢复最新状态。日志通知/查询不代替实际观察。
7. 关闭主题模式后应待机且不再导出有效播放数据；关闭后恢复 LSP/Shizuku 验证原设置保留。通过现有诊断/反馈提交机型、HyperOS/WebView、实际构建号及故障阶段。

本轮没有连接真实小米设备。生产 APK 的实际音乐来源、物理背屏、AOD 持续刷新/功耗、后台稳定性及旧后端真机回归均待用户验收。P5 总体反馈不等于逐项通过。

## 代码与证据

- 原生 ThemeRearData / Provider / Runtime / Build，FoliaNativePlugin 的模式入口；RearLyricsCoordinator 仅追加主题后端 wanted 排除。
- src/components/modal/settings 的 rearControlModel、themeRearSettings、useRearSettingsController、RearLyricsGuide；主题模式使用原生页面模型与现有主题样式。
- theme-stage 的桥、时钟、布局适配与独立入口，dev/build 的 buildThemeStage、packageThemeStage、verifyThemePackage、themeSourceFingerprint。
- ThemeRearProviderTest、themeRearMode、rearLyricsControl、rearPublisherPower 及原后端政策测试；构建/测试/发布证据位于 .release-work/theme-mode。
- 逐舞台状态见 THEME-MODE-COMPATIBILITY.md；发布产物信息见 THEME-MODE-RELEASE.json。
