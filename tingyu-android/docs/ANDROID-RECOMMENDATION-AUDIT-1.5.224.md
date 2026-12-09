# Android 全平台推荐来源与续填审计 · 1.5.225

这张表描述 Android 包的注册能力及调用链。平台接口已在源码中核对。登录后的真实曲目、平台更新时点与在不同设备上长时间后台切歌，仍需账号和真机验证。所有现存平台适配器的音频播放仍由原播放入口处理，推荐归属由歌曲的原始来源身份确定。

| 来源 | 心动模式与实际输入 | 平台推荐接口与账号 | 刷新、缓存、自动续填 | 已发现的问题与本次处理 |
| --- | --- | --- | --- | --- |
| 听屿综合 | 听屿排序与混合。已启用来源的日推、FM 或榜单，结合近期播放、收藏、本地曲库（启用时）与收听偏好。已知未登录的账号来源被过滤。 | 无单一平台接口，无额外付费服务。 | 主动开始使用新会话随机种子。首批最多 20 首，余量 ≤8 首时优先消费候选池，按需追加最多 15 首。缺候选时按来源轮换读取真实 FM、分批搜索熟悉歌手或获取榜单新分页。 | 原先按自然日固定混排，续填会同时读多个平台 FM 和同一批日推。改为每会话起队、按来源轮换、保留熟悉与探索比例、有限退避；普通列表循环与随机绕回不再参与心动播放。 |
| 网易云音乐 | 听屿单来源心动使用网易云日推、收听和收藏候选；私人 FM 单独使用网易云返回的歌曲。Android 未接入网易云官方心动专用入口。 | 日推桥接 /recommend/songs → /api/v3/discovery/recommend/songs；私人 FM /personal_fm 与 /personal/fm/mode，场景失败时现有适配器回退默认 FM；需要有效账号。 | 日推按日期与账号缓存；私人 FM 每次开播或低余量分批实时请求、按源身份去重。 | 同一日推曾被续填反复读取，FM 取不到新歌时能落入普通列表回绕。心动续填改走 FM 与歌手候选，FM 尾部与提前补歌共用任务并遵循退避。 |
| QQ 音乐 | 听屿单来源心动用 QQ 日推、历史及同平台候选；私人 FM 用 QQ「猜你喜欢」。 | user_daily_songs、user_guess_you_like 分别由 Android bridge 调用对应实现，亦有服务端 /user/daily-songs、/user/guess-you-like 路由映射；需要 QQ 会话。推荐歌单可匿名读取。 | 同一天的日推按日缓存；实时 FM 批量较小，续填有限分批。422 无数据或旧接口不支持由适配器处理为空。 | 修复公共回绕、跨批重复与重复续填问题。服务端不支持指定下一组日推，换一换只展示确有变化的候选。 |
| 酷狗音乐 | 听屿单来源心动用酷狗日推和历史，独立 FM 用酷狗电台。发现页已有推荐卡片不等价于心动会话。 | everyday_recommend → /everyday_song_recommend，personal_fm → persnfm 服务，日推历史来自 /everyday/api/v1/get_history；个性化入口需要账号。 | 日推与历史维持已有周期；FM 有每批和总次数限制，实时请求。 | 同样消除普通队列回绕与重复日推续填。无数据时保留当前歌、给出重试提示。 |
| 汽水音乐 | 听屿单来源心动可用汽水 FM 样本及同平台候选；独立 FM 使用真实汽水流，场景电台使用场景资料与标识。无日推方法。 | feed(queue=fm) → /feed/song-tab/；场景目录来自 /feed/mode/，默认 FM 允许访客。场景与个性化受实际账号、可用场景和服务返回限制。 | 首页短期快照与实际 FM 分开。私人 FM 不从展示缓存起队或补歌，按照汽水 limit 与批次配置请求。 | 匹配到相同批次只接收新曲，补歌失败时不回绕。场景卡、账号及播放适配器保持现有语义。 |
| 波点音乐 | 听屿单来源心动可用波点 FM 样本与同平台候选。私人 FM 使用波点歌曲列表。无日推方法。 | personal_fm → service/music/recommendList；默认入口允许访客。推荐歌单另走现有 recommendations / discover。 | 首页 FM 样本短缓存；实际 FM 与续填实时请求，处理重复与空结果。 | 无平台游标可供调用方强制换一批；有限续填且不重播旧队列，更多候选来自同平台歌手搜索。 |
| Apple Music | Android 心动由听屿从 Apple 榜单、该平台的历史和收藏生成。Apple Music 的推荐收藏独立展示。 | Android 注册 charts 与 collections，使用 /v1/catalog/{storefront}/charts、/v1/me/recommendations 及 catalog search。账号和订阅条件由 Apple 适配器处理。 | 分页榜单和歌手搜索有短缓存；不把个人电台资源当作可取的下一批曲目。 | Android 没有接入可用于续填的原生私人 FM 或每日推荐。会话保留 Apple 歌曲归属，继续走已有音源接力。 |
| 本地音乐 | 听屿可用常听、本地推荐、收听记录和本地曲库。 | 无账号及在线推荐端点。 | 消费当前候选池，耗尽后停止；重开时近期曲目靠后，小曲库仍可再次推荐。 | 不再把同一份本地候选重新请求并当作新数据。 |
| 酷我、咪咕及内置 LX 来源 | 酷我、咪咕由 lx-kw / lx-mg 提供；内置 LX 来源当前只注册搜索、播放和歌词。 | 没有独立推荐适配器、日推或 FM 接口。扩展 Provider 若实现推荐方法，由 Omni 按实际运行时能力探测。 | 内置 LX 不进入动态推荐来源闭环。 | 不用热门、搜索结果或固定歌单冒充平台私人 FM。 |
| 飞牛音乐 | 独立曲库与收藏接入，未注册发现页推荐能力。 | fnmusicProvider 标记 recommendations=false。 | 无心动与 FM 续填。 | 平台能力限制；普通曲库照常使用。 |
| Navidrome / Subsonic | 自建服务入口可读随机音乐、收藏或服务端集合，独立于 Omni 的推荐平台。 | Subsonic getRandomSongs；需要配置服务器与账号。 | 随机音乐是集合浏览和普通队列，未注册 FM / 心动续填。 | 无伪装动态推荐的入口。 |

## 源码索引

- 注册与方法探测：`src/services/onlineMusic/providerRegistry.ts`、`omni.ts`。
- 平台适配器：`neteaseProvider.ts`、`qqRecommendations.ts`、`kugouProvider.ts`、`bodianProvider.ts`、`qishui/qishuiRecommendations.ts`、`appleMusic/appleMusicProvider.ts`、`fnmusic/fnmusicProvider.ts`、`lxProviders.ts`。
- 真实请求映射：`src/nativeBridge/api/folia.js`、`qishui.js`、`kugou.js`、`qq.js`、`bodian.js`。
- 首页会话与刷新：`src/services/discovery/service.ts`、`roaming.ts`、`ranking.ts`、`homeRecommendationPool.ts`、`src/hooks/useDiscoveryFeed.ts`。首页结果按来源、账号、日期隔离，日推 TTL 6 小时，其他展示结果 15 分钟；实时续填绕开展示快照。首页换一换优先读取未曝光的候选，再按需补充。候选不足时提示暂无更多推荐。
- 去重与播放：`src/services/musicIdentity.ts` 归并保留版本、歌手、专辑和时长依据的跨平台同一录音。心动会话优先避开本会话已入队或已播放曲目，重开时对最多 80 首、6 小时以内的近期曲目降序。私人 FM 则按原平台曲目身份去重，队列窗口由原控制器维护。
- 队列到 Android：`src/services/onlineMusic/personalFmSession.ts`、`src/hooks/usePlaybackQueueController.ts`、`src/hooks/useNativeQueuedPlayback.ts`、`src/services/nativeQueueSupervisor.ts`。续填追加到唯一逻辑队列，原生仍持有正常解析窗口。心动退出使用既有机制保留当前歌曲、恢复进入前的队列。正式播放源解析、歌词、聚合歌单和 Apple Music 适配器不在本次改动内。

## 历史反馈

只读同步覆盖服务端近 30 天的 158 条反馈。关键词命中三条并复核了附带诊断。1.5.134 的「听屿漫游不自动播放下一首」出现原生队列等待，日志缺少推荐返回与授权决议，无法断定是平台重复、耗尽还是旧会话错误。1.5.170 的「猜你想听换一换无变化」缺少推荐请求证据，按独立展示问题记录。1.5.83 的漫游报告描述播放器收起时海报延迟，是不同的视觉问题。没有足够证据把这些报告合并为同一原因，也没有发现可归因到某一平台授权失败或上游重复的日志。生产反馈状态未更新。

## 补充：心动入口与听屿漫游状态（1.5.225）

推荐首页的综合、平台及本地「心动模式」快捷入口此前均调用 roamFamiliar，继而启动 startDiscoveryRoaming。因此心动和听屿漫游复用了同一候选排序、队列写入及续填机制，也被同一个 active/providerScope/mode UI 状态代表；这属于入口接线与会话归属错误，非单纯卡片显示错误。两功能当前没有两套推荐算法：心动以 familiar 排序开启动态推荐会话，听屿漫游则支持 balanced/familiar/explore 并可从首页卡片切换策略。

修复为会话增加 heart / roaming 用途标记。心动仍使用原共享候选、播放队列和动态续填，不显示漫游卡片运行态或策略栏；漫游入口与策略切换只识别漫游会话。私人 FM 仍通过 provider 的 getPersonalFm 或对应平台 FM collection 启动，走独立 FM 状态和队列续填；FM 状态切换会结束既有漫游会话，未发现 FM 入口调用漫游启动动作。原生漫游卡片在实际漫游状态下显示退出图标。

这一处补丁不改变上表的各 provider 推荐数据源、缓存或刷新实现。心动与漫游算法及队列高度共享是现状，本次为隔离 UI 与用途所需；是否进一步合并入口属于产品决策，本次未删除任何入口。
