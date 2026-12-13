# 听屿 Android 车载歌词专项报告（1.5.156 / 372）

日期：2026-11-26  
分支：`feat/folia-492-selective-port`  
工作区：`D:\tingyu\source\tingyu-settings-1.5.127\tingyu-android`  
发布渠道：`private_beta` 个人内测（不发布 stable、不激活正式更新）

## 一、结论摘要

原有“车载蓝牙歌词”效果不佳的主因不是单一的车机协议限制，而是听屿自身实现缺陷与协议限制叠加：

1. **主因：媒体会话队列当前项与 metadata 不同步。** 旧实现先发布歌词标题，再无条件写入仍带原歌名的队列项。AOSP 蓝牙栈会比较队列当前项的标题、歌手与 metadata；不一致时会进入约 2 秒的超时路径，期间的歌词更新被丢弃或延迟。这是实测与 NeriPlayer 源码注释都记录过的机制。
2. **同一首歌反复双重发布。** 旧路径先发布原始 metadata，再异步发布歌词投影，造成闪烁、竞态和无意义刷新。
3. **AVRCP 本身没有标准歌词字段。** 只能改写标题、歌手、专辑，部分车机只在切歌时刷新，部分车机完全不接受中途更新；这一点无法由听屿单方面消除。
4. **设备识别过于粗糙。** 旧实现只依赖 A2DP 连接与用户选择，并使用全局 `isBluetoothA2dpOn` 判断路由，任何 A2DP 设备（包括耳机）都可能让已选车机被误判为“仍在输出”。
5. **没有专用通道。** vivo JoviInCar / ucar 未实现；HiCar 与 Android Auto 也没有审计和边界说明。
6. **诊断信息不足。** 旧实现只有一条状态字符串，无法区分“没有歌词”“内部异常”“手机已提交但车机未确认”“协议不可用”。
7. **通知栏/锁屏共用同一 MediaSession。** 听屿自己的通知仍使用真实歌名，但系统媒体卡片和锁屏可能读到歌词。这是平台层共用会话的限制，不能声称已完全隔离。
8. **旧测试覆盖不足。** 只验证 metadata 字段保持 3 秒，没有 LRC、偏移、设备选择、降级和诊断测试。

本次建立 `CarLyricsManager` 统一输出层，复用听屿现有歌词投影与播放时钟，不新增歌词请求、不新增解析链、不建立第二个播放器。AVRCP 只改标题/歌手/专辑；vivo 专用通道按公开协议键独立实现，并明确标注未实车验证；HiCar 与 Android Auto 不做虚假实现。

## 二、现有实现审计

审计对象：`lyrics/A2dpLyricsDevices.kt`、`BluetoothLyricsController.kt`、`BluetoothLyricsMetadata.kt`、`LyricsFeatureHost.kt`、`LyricsPreferences.kt`、`chrome/BluetoothLyricsSettingsSheet.kt`、`FoliaPlaybackService.java` 及旧测试。

| 现象 | 实际原因 | 归类 |
| --- | --- | --- |
| 歌词只偶尔出现、频繁回退歌名 | 队列当前项标题/歌手与 metadata 不一致，蓝牙栈 2 秒丢弃 | 听屿实现缺陷（主因） |
| 同一首歌卡片闪烁、更新延迟 | canonical 原 metadata 与歌词投影各发布一次 | 听屿实现缺陷 |
| 部分车机只在切歌时刷新 | AVRCP 无标准歌词字段，车机自行决定刷新策略 | 协议限制 |
| 耳机连接也会触发/保持车载歌词 | 全局 A2DP 路由判断 + 设备未分类 | 听屿实现缺陷 |
| 无法区分设备、无设备级偏移 | 只有单一 `device` 字段 | 听屿实现缺陷 |
| vivo 车机无歌词 | 未实现 ucar/vivomusicmix 通道 | 功能缺失 |
| 诊断只有 `status` 字符串 | 无原因枚举、降级记录、确认状态 | 听屿实现缺陷 |
| 锁屏/系统媒体卡片显示歌词 | 共用 MediaSession metadata；系统层无法只对车机暴露 | 平台限制 |

## 三、开源项目调研与许可证

五个仓库均已实际浅克隆并阅读源码，不以 README 推断功能。

| 项目 | 许可证 | 调研提交 | 关键源码 | 本次结论 |
| --- | --- | --- | --- | --- |
| [NeriPlayer](https://github.com/cwuom/NeriPlayer) | GPL-3.0 | `4fc637d4570b7377e288cfb41eeffeb2053b948e`（2026-11-25） | `modules/playback/runtime/src/main/java/moe/ouom/neriplayer/core/player/metadata/ExternalBluetoothLyrics.kt`；`.../service/presentation/PlaybackServicePresentationOwner.kt` | 参考“队列先于 metadata 发布”、单曲稳定 mediaId、240 字载荷与翻译处理；未复制代码 |
| [Bodian Music](https://github.com/guqlule/bodian-music) | 无 LICENSE 文件 | `3e88f5c9e555033491cd194b7ba4d3ccd399e68e`（2026-10-02） | `android/app/src/main/kotlin/com/lxmusic/lx_music_flutter/MediaSessionHelper.kt` | 许可证不允许复用；只独立实现公开协议键。源码确认 `LYRICS_WHOLE`、`LYRICS_STATUS=0`、`support_event=31`、`meidia` 拼写、先 extras 后 metadata、`meidia_id` 为 `title\|artist` |
| [Lyrics Companion](https://github.com/zuo-qirun/Lyrics-Companion) | GPL-3.0 | `54aed64661c2a2a24068256572a136860fdcc979`（2026-11-10） | `app/src/main/java/com/zuoqirun/lyricscompanion/LyricsDisplayService.java` | 仅验证副屏/悬浮歌词可行性；本阶段不实现独立车机版，不做低版本适配 |
| [Fahrmony](https://github.com/nexen33/Fahrmony) | CC BY-NC 4.0 | `8df02adeaec9601192d3f890171de4dbd2905edd`（2026-11-15） | `android/app/src/main/java/com/fahrmony/app/nativebridge/FahrmonyMediaManager.kt` | 禁止商业使用，与听屿许可证冲突；仅参考 Android Auto 媒体卡片行为，不复用 |
| [Speculonic](https://github.com/lwp2070809/speculonic-android) | AGPL-3.0 | `094fb536b82acd43250269a3be5ec88b82e26dec`（2026-11-25） | `app/src/main/java/de/lwp2070809/speculonic/playback/BluetoothCarDeviceDetector.kt`；`.../BluetoothLyricsManager.kt` | 许可证兼容；只参考蓝牙 Class + 名称弱提示、节流与真实标题保留思路，未复制代码 |

许可证判断：

- NeriPlayer GPL-3.0、Lyrics Companion GPL-3.0 与听屿 AGPL-3.0 方向兼容，但本次没有复制源码。
- Bodian Music 无 LICENSE，默认保留所有权利，**禁止复用代码**；协议键属于公开实现事实，按独立实现处理。
- Fahrmony CC BY-NC 4.0 禁止商业使用，**不兼容**，未复用。
- Speculonic AGPL-3.0 兼容，但只参考设备分类思路。

## 四、统一输出层架构

数据流：

```text
MinimalPlayerRuntime -> LyricsProjectionSource -> CarLyricsManager
                                                   |-> CarLyricsTimeline（只读现有播放时钟）
                                                   |-> CarLyricsAvrcpMetadata（标题/歌手/专辑投影）
                                                   |-> CarLyricsLrc（整首 LRC，专用通道）
                                                   |-> CarLyricsDiagnostics（状态/原因/降级）
                                                   -> CarLyricsSessionSink -> FoliaPlaybackService MediaSession
```

新增/重写文件：

| 文件 | 职责 |
| --- | --- |
| `lyrics/CarLyricsManager.kt` | 设备选择、协议选择、生命周期、节流、边界任务、降级、恢复 |
| `lyrics/CarLyricsProtocol.kt` | `CarLyricsProtocol`、`CarLyricsContent`、vivo 协议键、环境检测、偏移时间轴 |
| `lyrics/CarLyricsAvrcpMetadata.kt` | AVRCP 字段投影、文本清洗、签名、测试投影、匹配校验 |
| `lyrics/CarLyricsLrc.kt` | UTF-8 字节预算内生成 CRLF LRC、时间戳、翻译/双语、清理内嵌标记 |
| `lyrics/CarLyricsDiagnostics.kt` | 原因枚举、诊断状态、推送/测试时间、人工确认、JSON 快照 |
| `lyrics/A2dpLyricsDevices.kt` | A2DP 设备监听、Class/名称弱分类、路由保持、设备 ID 哈希 |
| `lyrics/LyricsFeatureHost.kt` | 生命周期编排；无 manager 时直接发布原始 metadata |
| `FoliaPlaybackService.java` | 唯一 MediaSession 所有者；队列与 metadata 同一调用发布 |
| `feedback/CloudDiagnosticSnapshot.java` | 反馈快照增加 `carLyrics` |
| `chrome/BluetoothLyricsSettingsSheet.kt` | 现有车载歌词入口内的统一设置、设备管理与诊断 |

关键设计：

- `CarLyricsManager` 只接收 `LyricsProjectionSource` 的现有状态，不取词、不解析、不重排时间轴；偏移只做一次额外平移。
- `CarLyricsTimeline` 直接使用 `state.playback.lyricSecAt(now)` 与 `state.lyrics.activeIndex()`，不建立新时钟。
- `canonical()` 不再先发布原始 metadata；由 manager 决定投影或基线。
- `publishMetadata` 的 sink 先写入队列当前项，再写入 metadata；两者标题/歌手完全一致。
- 每首歌每行用签名去重；AVRCP 默认 1500 ms 节流，可配置至 5000 ms；vivo 整首 LRC 每曲只发一次。
- 关闭、断开、协议切换、测试结束都会停止 boundary/pending 任务并恢复原始 metadata。
- 所有 MediaSession 写入都限定在服务主线程；失败只记录异常类名，不记录歌名或歌词正文。

## 五、协议实现与边界

### 5.1 普通蓝牙 AVRCP

已实现：

- 标题/歌手/专辑字段投影，保留 mediaId、时长、封面、vendor extras。
- 五种布局：`title`、`title_song`、`artist`、`album`、`two_lines`。
- 原文、优先翻译、原文＋翻译同句。
- 队列当前项与 metadata 同步，先队列后 metadata，避免 2 秒丢弃。
- 相同内容签名去重；1500–5000 ms 节流；按歌词边界调度刷新。
- 暂停、恢复、切歌、进度跳转由现有播放状态驱动；暂停不强行清空当前行。
- 关闭/断开/协议不可用/测试结束恢复原始 metadata。
- 用户可手动选择“蓝牙兼容（AVRCP）”。

明确限制：AVRCP 没有标准独立歌词字段。听屿只能改写标题、歌手、专辑；不能保证所有车机在中途刷新，也不能确认车机实际显示。诊断中“手机端已提交”与“车机已确认”严格分开。

### 5.2 vivo JoviInCar / ucar（实验）

独立实现以下公开协议键：

- `ucar.media.metadata.LYRICS_WHOLE`：整首 LRC。
- `ucar.media.metadata.LYRICS_STATUS = 0L`。
- `vivomusicmix.media.metadata.support_event = 31L`。
- `vivomusicmix.meida.extra.key.action = vivomusicmix.extra.lrc_change`。
- `vivomusicmix.extra.key.meidia_id`：`title|artist`（不是 MediaSession mediaId）。
- `vivomusicmix.extra.key.lyric`：整首 LRC。

关键约束：

- **绝不写 `ucar.media.metadata.LYRICS_LINE`**；调研记录显示写入后车机可能永久降级为单行。
- 先写 session extras，再写 metadata；Jovi 可能在 `onMetadataChanged` 中读取 extras。
- 整首 LRC 每曲只发一次；逐行 tick 不重复写 extras，避免重置车机进度条或重复行。
- 切歌时用上一首的 `title|artist` 发送空歌词事件，清掉旧缓存。
- 仅当设备厂商为 vivo/iQOO 且检测到 `com.vivo.car.networking`、`com.vivo.musicwidgetmix` 或 `com.vivo.car.vs` 时可用；不可用自动降级 AVRCP，并在诊断中记录降级。
- 没有添加 `com.vivo.musicwidgetmix.support.service` action：听屿服务不是 `MediaBrowserService`，调研中 Bodian 也未声明该 action；本次只走车机 session extras。
- 该通道依赖车联版本、车型白名单和厂商实现，**未实车验证**，设置中明确标注实验性质。

### 5.3 华为 HiCar

不实现。Android 端 HiCar 未向第三方音乐应用开放歌词字段；公开资料只显示华为音乐/QQ 音乐等白名单应用具备歌词能力。听屿不伪装标题为 HiCar 专用协议，也不在设置中显示为可用选项。

### 5.4 Android Auto

- 听屿当前没有 `MediaBrowserService`/`CarAppService`，Android Auto 不会列出听屿作为可浏览媒体源。
- 官方媒体卡片没有第三方歌词字段；本次不新增 AA 浏览服务，不实现未经支持的歌词界面。
- 检测到 `UiModeManager.currentModeType == UI_MODE_TYPE_CAR` 时，停止 AVRCP 标题投影，避免把歌词塞进 AA 媒体卡片。
- 仅审计媒体信息、播放控制与会话连接；没有声称 AA 歌词可用。

### 5.5 安卓车机扩展

Lyrics Companion 的 `LyricsDisplayService` 通过 `DisplayManager` 查找副屏，再用副屏 `createDisplayContext()` 的 `WindowManager` 添加 `TYPE_APPLICATION_OVERLAY` 视图；无副屏时安排重试。该方案可作为后续“副屏/本机悬浮歌词”的可行性依据。

本阶段只做技术验证与架构预留：`CarLyricsSessionSink`/`CarLyricsProtocol` 可作为未来本机显示适配器的接入点；未开发独立车机版，未做低版本 Android 专项适配，未扩大施工范围。

### 5.6 其他国产车联

小米 CarWith、OPPO/ICCOA Carlink 等没有检索到可靠的公开歌词协议或签名依据，本次不实现、不宣称支持。

## 六、设备识别与兼容策略

- 监听 A2DP 连接、播放状态、蓝牙开关、音频设备增删与权限变化。
- 强车机 Class：`AUDIO_VIDEO_CAR_AUDIO (1056)`。
- 明确耳机 Class：`AUDIO_VIDEO_WEARABLE_HEADSET (1028)`、`AUDIO_VIDEO_HEADPHONES (1048)`；即使用户设备名含“车”，也按 Class 判为耳机，允许手动覆盖。
- 模糊 Class：`LOUDSPEAKER (1044)`、`HANDSFREE (1032)`、`PORTABLE_AUDIO (1052)`、`HIFI_AUDIO (1064)` 结合名称关键词弱提示；名称不作为绝对依据。
- 自动选择只挑“车机”类型，优先正在输出的车机；未知设备必须手动指定，避免耳机误触发。
- 设备 ID 为包名 + 蓝牙地址的 SHA-256 前 24 位，不持久化原始 MAC。
- 每台设备可记忆类型覆盖、协议、偏移和歌词内容；未连接时仍可配置。
- 路由判断不再使用全局 `isBluetoothA2dpOn` 单独决定：优先当前设备 `isA2dpPlaying`，结合最近输出设备、其他设备是否正在输出和全局 A2DP 路由。
- 专用协议不可用时降级 AVRCP；诊断显示降级原因。

## 七、设置界面

入口仍是现有 `LyricsSettingsSheet` 的 `mode == "bluetooth"`，未新增重复入口。沿用现有 Compose 设置体系与 `SettingsGroup/SettingsItem/SettingsSwitch/SettingsSelect/SettingsAction` 视觉规范。

包含：

- 连接状态：当前设备、类型、协议、歌词状态。
- 启用车载歌词与蓝牙权限。
- 适配模式：智能识别、蓝牙兼容、vivo 实验（仅在可用时显示）。
- 能力说明与协议限制说明。
- 歌词内容：原文、翻译、原文＋翻译；AVRCP 字段布局。
- 全局同步偏移（-2000..+2000，步长 250 ms）。
- 车载设备管理：当前设备、类型覆盖、设备级协议/偏移/内容、已记忆未连接设备、刷新。
- 诊断与推送测试：设备/协议/时间轴/最近推送/元数据提交/人工确认/复制摘要。
- 兼容性与隔离边界：AVRCP 限制、通知/锁屏共用、HiCar/AA 未开放、回归保护。

设置项按实际协议动态显隐，不显示未实现功能。

## 八、诊断系统

新增 `CarLyricsReason`：

`DISABLED`、`PERMISSION_MISSING`、`NO_DEVICE`、`WAITING_ROUTE`、`NO_LYRICS`、`LYRICS_LOADING`、`LYRICS_NOT_STARTED`、`UNSYNCED_LYRICS`、`PROTOCOL_UNAVAILABLE`、`ANDROID_AUTO_LIMITATION`、`INTERNAL_ERROR`、`SUBMITTED_UNCONFIRMED`。

对应五类判断：

1. 未连接车载设备：`NO_DEVICE` / `WAITING_ROUTE` / `PERMISSION_MISSING`。
2. 当前歌曲没有歌词：`NO_LYRICS` / `LYRICS_LOADING` / `UNSYNCED_LYRICS`。
3. 听屿内部输出异常：`INTERNAL_ERROR`。
4. 手机已提交但无法确认车机显示：`SUBMITTED_UNCONFIRMED`，`metadataSubmitted=true`，`vehicleConfirmed=null`。
5. 协议不可用/兼容限制：`PROTOCOL_UNAVAILABLE` / `ANDROID_AUTO_LIMITATION` / `degradation` 字段。

快照字段（`CloudDiagnosticSnapshot` 的 `carLyrics`）：

`enabled`、`deviceConnected`、`deviceIdHash`、`deviceKind`、`protocol`、`protocolAvailable`、`lyricsStatus`、`lineIndex`、`lineCount`、`offsetMs`、`lastPushAtMs`、`lastPushAgeMs`、`lastTestAtMs`、`metadataSubmitted`、`vehicleConfirmed`、`reason`、`detail`、`degradation`、`updatedAtMs`。

隐私：只写哈希设备 ID、类型、协议、状态和异常类名，不写真实歌名、歌手、歌词正文、蓝牙 MAC。

## 九、性能与稳定性

- 不重构 Media3 核心播放引擎；不改变原生/兼容播放通道。
- 不影响 AutoMix、音效 Pro、均衡器及音频处理。
- 不改真实歌名、听歌历史、收藏、内部播放队列和统计；AVRCP 只改 MediaSession 的展示 metadata。
- 不新建歌词请求/解析/播放引擎；只读 `LyricsProjectionSource` 和 `MinimalPlayback` 时钟。
- 无高频轮询：source 状态驱动 + 单行 boundary 任务；AVRCP 1500 ms 起节流；vivo 每曲一次。
- 关闭、断开、切歌、协议切换、测试结束都会取消 boundary/pending/test 任务；`close()` 释放设备监听与协程。
- 后台播放、锁屏、进程恢复、蓝牙重连沿用现有播放服务生命周期。
- 兼容现有 minSdk 24；保留旧 `bluetooth`、`device`、`btMode`、`btContent`、`btIntervalMs`、`btMaxChars` 设置，旧 `carContent` 忽略并由 `btContent` 继承。
- 通知栏/锁屏/桌面组件/背屏歌词无法与 AVRCP 完全隔离：共用 MediaSession metadata；听屿自己的通知使用真实歌名，但系统媒体卡片与锁屏可能显示歌词。已在设置中明确说明，不声称解决。

## 十、测试结果

命令：

```text
cd android
gradlew.bat :app:testDebugUnitTest
```

结果：**1664 个测试全部通过，0 失败，0 跳过**（298 个测试类）。其中车载歌词专项 27 个：

| 测试类 | 数量 | 覆盖 |
| --- | --- | --- |
| `CarLyricsAvrcpMetadataTest` | 6 | 字段投影、五种布局、翻译回退、代理对截断、匹配校验、清洗 |
| `CarLyricsLrcTest` | 7 | CRLF LRC、时间戳、正偏移、翻译/双语、长音频分钟、字节预算、清理、无时间轴 |
| `CarLyricsTimelineTest` | 4 | 偏移取行、播放速率、边界延迟、暂停、越界、范围钳制 |
| `CarLyricsProtocolTest` | 6 | vivo 键、`title\|artist`、事件拼写、能力矩阵、旧设置迁移、设备记忆上限 |
| `CarLyricsDiagnosticsTest` | 4 | 提交/确认分离、人工确认保留、失败测试原因、降级协议与提交状态分离 |

UI 回归：

- `DesktopLyricsRenderTest` 三种主题下打开新设置页、滚动到推送测试与 AVRCP 限制，通过。
- `PadAdaptive20Test` 平板目录仍保留“车载蓝牙歌词”入口，打开后显示“车载歌词”统一页，通过。
- 通知栏、背屏、桌面歌词、普通播放相关既有测试全部通过。

### 待实车验证

没有真实车机/车联环境，以下项目**未验证**，不得视为已兼容：

- 普通蓝牙车机连接/断开、多蓝牙设备切换。
- 原生与兼容播放通道下的真实 AVRCP 刷新。
- 在线音乐/本地音乐、普通歌词/逐字歌词/无歌词歌曲。
- 暂停、恢复、切歌、拖动进度在真实车机上的表现。
- 后台播放、锁屏、蓝牙重连、连续切歌。
- 关闭车载歌词后车机媒体卡片恢复。
- vivo JoviInCar 各版本、各车型白名单行为。
- Android Auto 车机上的实际媒体卡片表现。
- 长时间播放的资源占用与车机稳定性。

## 十一、版本与发布

- 版本：`1.5.156`
- `androidVersionCode`：`372`
- 构建：`npm run build` → `npm run build:android:release`（现有正式签名）；最终 `:app:testDebugUnitTest :app:assembleRelease` **BUILD SUCCESSFUL**
- APK：`android/app/build/outputs/apk/release/app-release.apk`
- 文件大小：`61,305,297` 字节
- SHA-256：`189d50766faa7d1875ff9723bbc58f9c5ade300826dfafbaf51053a0fd15ec9b`
- 签名证书 SHA-256：`a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d`（CN=Tingyu）
- 支持 ABI：`arm64-v8a`、`armeabi-v7a`、`x86`、`x86_64`；minSdk 24，targetSdk 36
- 发布 ID：`rel-private_beta-1.5.156-372`
- 渠道：`private_beta` 个人内测（禁止 stable、禁止正式公告）
- 线上策略：private_beta **1.5.156 (372)**，policy revision **64**，`updateEnabled=true`，`forceUpdate=true`，`minSupportedVersionCode=372`
- 下载入口：`https://feedback.20262000.xyz/api/beta/download`，仅接受内测设备短期签名凭据；未授权请求返回 401
- 远程校验：主节点与备用节点均完整下载 `61,305,297` 字节，SHA-256 一致；断点续传校验通过
- 隔离核验：stable 仍为 **1.5.151 (367)**，policy revision **13**，未发生变化
- 应用内更新链路：服务端签名策略、短期下载凭据、完整 APK 下载链路已验证；真实授权内测设备上的“检查更新→下载→安装”流程**尚未实测**，标记为待设备验证
- 本地交付目录：`D:\tingyu\releases\1.5.156\`，含 APK、发布信息、富文本/纯文本更新日志与 `SHA256SUMS.txt`

## 十二、未实现功能与技术限制

- AVRCP 没有标准歌词字段；不能保证所有蓝牙车机显示歌词，也不能确认车机实际渲染。
- 系统媒体卡片/锁屏与 AVRCP 共用 MediaSession，无法只向车机暴露歌词。
- vivo 通道依赖厂商白名单/车联版本，未实车验证；不可用时只能降级 AVRCP。
- HiCar 未向第三方开放歌词接口，不实现。
- Android Auto 官方媒体卡片无第三方歌词字段，不实现歌词界面；听屿没有 MediaBrowserService。
- 小米 CarWith、OPPO/ICCOA Carlink 等没有可靠公开协议，不实现。
- 设备类型识别为启发式；未知设备必须手动指定。
- 本阶段不开发独立车机版，不实现副屏/悬浮歌词，不做低版本 Android 专项适配。
- 没有真实车机测试条件，所有实车项目均标记为待验证。
