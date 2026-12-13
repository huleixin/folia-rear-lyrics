# 听屿手机版 1.5.340（556）专项验证

本轮在主工作区沿用 1.5.339（555），起点 `a0c0a87a4`。只处理手机单栏设置首页、歌手曲目续页和背屏主题模式。沿用已有 MIUIX 转场、播放器、归屿底栏和背屏权益校验。未调整主屏歌词舞台、LSP、Shizuku、Drive 或正式渠道。

## 设置首页

实际路由 `settings:index` 带 `catalog-search-entry`，经 NativePageView 进入 NativeSettingsCatalogPage.kt。一直显示 23sp 固定行和 × 的是这条路径。现在手机单栏根页用与推荐、资料库相同的 UnifiedCollapsingHeader、rememberPlatformHeaderProgress 和字体缩放，32sp 到 22sp。移除了关闭按钮及其占位和语义。列表中可测的标题间距只扣一次，搜索框随内容移动。子页、搜索、平板不变。

Android 35 模拟器 720×1600、280dpi、系统字体比例 1.0。按截图亮色标题字形像素量测，排除状态栏及标签，中文字形和英文字形略有差异。数值为像素，不代表字号。

| 页面 | 展开字形高 | 紧凑字形高 |
|---|---:|---:|
| 推荐 | 54 | 37 |
| Library | 54 | 37 |
| Settings | 53 | 37 |

555 的 Settings 为 37px。556 慢拖中段为 44px，松手保持 44px，反向为 49px。进入搜索、收起键盘并返回仍为 49px。子页和底栏往返保持紧凑，甩回顶部恢复 53px。原 × 热区点击无响应。未逐帧证明所有机型零闪烁。

## 歌手页

- 原 artistModel、artistResource 只取 offset 0 且截取前 10 首。原生 range 只取得已载入数据的 100 行窗口。现将 10 作为单次请求量，歌曲状态和专辑游标分开。artistResource.ts 读取原始 nextOffset，按音源及稳定曲目 ID 去重，丢弃迟到响应，空页、无新增或游标不动时停止。续页失败保留已载入歌曲，可重试。
- useNativeArtistPage.ts 提交游标动作、稳定行标识及末尾状态，MediaDetail.kt 通过真实可见行触发续载，NativePageRows.kt 在标识前缀相同时复用窗口并允许未满块再次请求。MobileArtist.tsx 兜底跟随虚拟列表尾部。筛选时可手动续载。播放全部、随机及入队使用既有已加载曲目范围，追加不改正在播放的队列。
- 首个 556 本地包在歌曲和专辑切换时仍会回顶。PlaylistAffordances.kt 的定位组件把标签变化当成排序或查询变化。改为和对应 LazyListState 一起记忆上一次数据标识。保留明确定位、筛选回顶和旧请求防重放。另对过期标签和越界行操作做校验。
- QQ 音乐线上实查蔡依林，热门接口 sort 5，page 1 至 11，sin 为 0、10、20、30、40、50、60、70、80、90、100。每页返回 10、新增 10，共 110 个独立标识。服务端报告 757 首，人工止于第 11 页。专辑 73 与歌曲数无关。网易云歌手 7219 热门接口 offset 0、10、20，各返回 10、新增 10，more 均为 true，报告 807，人工止于第三页。这两组为线上接口探测。
- QQ 模拟器实测由 Jolin 搜索进入。555 滑到底止于《天空》。556 显示第 11 首《心引力》及合作艺人菜单，第 27 首《今天你要嫁给我 (Live)》可播放，从播放器点歌手返回并高亮。滑至 112 以后，第 101 首《愈慢愈美丽》菜单匹配，定位按钮回到第 27 首，Live 筛选含后续歌曲。未登录 VIP 串流、真实收藏写入未验证。
- 酷狗、飞牛按页码，波点沿用平台适配器。汽水由固定首批改为按账号隔离的已有游标表，模拟响应验证不透明游标。Navidrome 按专辑分组读取，每批至多五张，本地按已有曲库派生、不新增网络请求。除 QQ 和网易云外未做线上完整验证。未用名字搜索拼接作品。

## 背屏 A · 稳态自定义图

对照线上 1.2.23 的包摘要 `3cd6fb0939c6bcde1af35e3daee0e8eacbe1eadcd287612628361433a55dd9ef`，宿主 `tingyu-theme-1.2.23-7a5306a1866c-maml`，内嵌渲染器 `tingyu-theme-1.2.23-6717e047552f-js`，来源记录 1.5.325（541）。历史 1.2.9、1.2.10 涉及全量歌词和分档，1.2.23 处理了 AOD 精简回退。没有背屏真机，无法给出最后确认清晰版、用户实际应用包、设备档位和真实闪变时长。

rearStageEditorAssets 保存原图至独立 rear-stage 配置，经 useRearLyricsPublisher、RearLyricsState、ThemeRearData 投影，ThemeRearProvider 按 8KiB 分块传输，主题 transport 恢复图片，舞台实际消费清晰图和氛围图。128px AOD 封面走独立路径。旧投影限制 Base64 文本 8MiB，与上传允许的 10MiB 原图不匹配，且长边上限 976，竖图横向覆盖时需再放大。旧投影还会把源对象中的 URL 改成资源引用。

现从原始副本计算横屏覆盖或包含比例和缩放，考虑 976×596 与 904×572，限制原图尺寸、4096 长边、约 8MP 输出和 2MiB 传输预算。保留账号权益和自动、省电及 AOD 策略。单个当前派生图防止被切歌淘汰，分块复用不可变字节校验。高噪声或超大素材受预算限制，原图已丢失不能凭空恢复。

Robolectric API 35 原生图形后端，同一张 1200×1600 细线文字测试图，cover 模式。旧派生图 732×976，横向有效宽 732，放大到 976 需 1.33 倍。新派生图 976×1301，横向有效宽 976，2 倍缩放保留原始 1200×1600。覆盖自动和原画输入、重复投影、资源淘汰及清理派生资源后重建。保留原图时更新 APK 即可重建，无需清缓存或重新选图。若旧配置只有低清副本，需重新选择原图。

## 背屏 B · 双击与恢复

双击息屏或唤醒由系统和机型决定。主题响应可见性及 enterAod、pause、exitAod、resume，未在 manifest 发现自定义双击电源操作。模拟宿主 976×596 → 隐藏且视口归零 → 先恢复再收到有效尺寸。旧包 host.js 写入 1×1 和 scale(0,0)，在恢复回调后仍为 1×1。新包忽略隐藏或无效尺寸，恢复时重读，十轮测试及 904×572 切换通过。加载时以现有生命周期代次过滤迟到回调，当前图片保留，变化图解码有效后才提交，失效 URL 回收。没有修改电源时序、时钟、精简歌词兜底或加入固定等待。

只确认了宿主尺寸和异步交接风险，未确认用户设备双击会触发同一条件。系统过渡快照、真实 Canvas 和 WebGL 首帧、AOD 双向切换、快速重复双击、自动和原画的同图对照、默认封面及切歌均待背屏真机验证。

本地主题 1.2.24，宿主 `tingyu-theme-1.2.24-836f1133366f-maml`，渲染器 `tingyu-theme-1.2.24-1a1c7eee1bef-js`，协议 2，最低 1.5.262（478）。包长 10,306,111 字节，SHA-256 `9fe91c6a39b6d160e760ef53be6d3c57a897de049f2d9d78e2dc2582a12f5acc`。已核验 ZIP、manifest 实际入口、host.js 字节、renderer 脚本标识、721 项来源哈希及 18 舞台，视觉改写 0。仅本地交付。B 的修正需替换并重新应用本地主题，APK 不会自动把线上共用主题改成此版本。

## 验证记录

- 最终 Android 13 个测试类共 69 项通过，零跳过。新增实测两套列表切换各保留位置、筛选重置、跨百行请求、细线背景图和重建。前端 14 个测试文件共 246 项通过，包含页面归属、列表定位、QQ、汽水游标、舞台电源和图片生命周期。类型检查通过。
- 扩展跑测时，既有 qishuiColdStartRecovery1575 在 Node 环境缺 document，换 jsdom 后其旧文案断言要求“恢复中”，当前页面为“校验中”。该账号测试不计入上述通过数，账号逻辑及断言均未改。QQ 超时用例在强制 jsdom 时失败，回到项目默认环境通过。旧列表定位测试缺当前排序和行键模型，已补齐并用现有条目标识重跑。
- 首包只在本机验收，未上传。原签名由 555 覆盖到 556，首次安装时间保持 2026-12-12 13:32:59。重打沿用 556，授权仅发布一次。模拟器不具备受邀账号或实体背屏，不能代替真机升级或观感验收。

## 修正版复验与交付

修正版构建提交 `adb31999c`。模拟器实际签名包再次覆盖成功，冷启动 Status ok，首次安装时间未变。重打包前后 classes4.dex 及 MobileArtist 模块确有变化。最终包包含 catalog-title-gap、artist-song-tail、artist-songs、ThemeBackgroundImage 和自定义图裁切路径。构建过程出现过 D8 Kotlin 元数据告警和 Gradle 弃用提示，Release 构建、lintVital 和签名校验成功。

- QQ 蔡依林歌曲页滚动到同时可见标签和第 11 首，切入专辑再切回。复验截图的歌曲区域 x 为 0 至 625，y 为 455 至 1419，计 626×965 像素，前后差异 0。再上滑跨过第 100 首，101 行菜单显示《愈慢愈美丽》，点击定位回到第 27 首。
- 点播第 32 首《我是谁》，播放位置从 00:01 走到 00:02。队列显示 110 首，并选中第 32 首。从播放器点歌手回到对应列表和高亮位置。最后暂停播放。新版设置标题字形高度再次测得 53、44、37px。
- 原签名 APK 位于 `D:/tingyu/tmp/artist-556/tingyu-1.5.340-release.apk`，包名 `io.github.huleixin.tingyu`。大小 56,531,825 字节，SHA-256 `08cf9a3450da191a9732c3ac15ea719f77cfeabe74d2702d94283d47c9ff9c6a`。V2、V3 均通过，证书 SHA-256 `a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d`。安装后的 base.apk 摘要相同。
- 本地主题包位于 `D:/tingyu/releases/theme-visual-1.2.24/tingyu-theme-1.2.24.zip`。线上主题复查仍为 1.2.23，大小 10,305,172 字节，摘要与发布前一致。
- 授权内仅发布一次 `rel-private_beta-1.5.340-556`，非强制，最低版本码 1。主备节点完整下载 HTTP 200，长度和摘要与本地相同，均通过 Range 回验。未授权访问策略返回 401，未受邀模拟器在应用内显示 stable 及“当前已是最新版本”，没有受邀账号升级证据。

| 渠道 | 发布前 | 发布后 | 修订号 |
|---|---|---|---|
| private_beta | 1.5.339（555） | 1.5.340（556） | 231 → 232 |
| stable | 1.5.325（541） | 1.5.325（541） | 29 |
| testing | 1.5.84（300） | 1.5.84（300） | 10 |

## 文件与复核

代码和测试提交为 `d42794420`、`e130ccf4f`、`6fa04e887`、`8debf0968`、`310a5f864`、`adb31999c`。package.json 和 package-lock.json 仅升版一次。构建同时使用已有未提交工作区。保留了施工前的所有脏路径，未把此前整份文件纳入本轮提交。

七个文件在施工前已有大幅改动或尚未跟踪，本轮改动已写入实际源码并参与构建。它们的本轮差异单独保存在同目录的 `workspace-only.patch`，已通过基于现工作区的反向检查。基准是本轮开始时的工作区，仅凭 HEAD 不能复现构建。当前工作区已含这些修改，切勿重复应用。原始截图、完整专项补丁和测试输出在本机 `D:/tingyu/tmp/artist-556`，其中 `evidence-556.zip` 仅含选取的验收截图与脱敏数据。

| 源码或测试 | 本轮差异 |
|---|---|
| `android/app/src/main/java/io/github/huleixin/tingyu/chrome/MediaDetail.kt` | 工作区补丁 |
| `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageRows.kt` | Git 提交 |
| `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsCatalogPage.kt` | Git 提交 |
| `android/app/src/main/java/io/github/huleixin/tingyu/chrome/PlaylistAffordances.kt` | Git 提交 |
| `android/app/src/main/java/io/github/huleixin/tingyu/ThemeBackgroundImage.java` | Git 提交 |
| `android/app/src/main/java/io/github/huleixin/tingyu/ThemeRearData.java` | 工作区补丁 |
| `android/app/src/main/java/io/github/huleixin/tingyu/ThemeRearProvider.java` | 工作区补丁 |
| `android/app/src/test/java/io/github/huleixin/tingyu/chrome/MediaDetailSearchTest.kt` | Git 提交 |
| `android/app/src/test/java/io/github/huleixin/tingyu/chrome/NativeRowsCacheTest.kt` | Git 提交 |
| `android/app/src/test/java/io/github/huleixin/tingyu/chrome/SettingsCatalogLayoutTest.kt` | Git 提交 |
| `android/app/src/test/java/io/github/huleixin/tingyu/ThemeBackgroundImageTest.java` | Git 提交 |
| `dev/probes/libraryBehavior/fixtureRules.ts` | Git 提交 |
| `src/library/core/contracts/artist.ts` | Git 提交 |
| `src/library/core/model/artistModel.ts` | Git 提交 |
| `src/library/core/services/artistResource.ts` | Git 提交 |
| `src/library/suites/mobile/MobileArtist.tsx` | 工作区补丁 |
| `src/library/suites/mobile/native/useNativeArtistPage.ts` | 工作区补丁 |
| `src/nativeBridge/api/qishui.js` | Git 提交 |
| `test/unit/hooks/nativeArtistPaging.test.ts` | Git 提交 |
| `test/unit/hooks/nativePlaylistLocate.test.ts` | Git 提交 |
| `test/unit/library/core/artistModel.test.ts` | Git 提交 |
| `test/unit/library/core/artistResource.test.ts` | Git 提交 |
| `test/unit/onlineMusic/qishuiArtistPages.test.ts` | Git 提交 |
| `test/unit/services/themeProjectedImages.test.ts` | Git 提交 |
| `theme-stage/maml-host.js` | 工作区补丁 |
| `theme-stage/projectedImages.ts` | Git 提交 |
| `theme-stage/transport.ts` | 工作区补丁 |
