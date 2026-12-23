# 统一管理中心统计口径

统一视图是管理聚合，不把两个产品的安装ID、权益及数据库记录互相合并。全部产品模式下有缺失的指标输出 partial 或 unavailable，部分值不是全平台总量。

| 指标 | Android | Drive | 全产品 |
| --- | --- | --- | --- |
| 近20分钟活跃 | 现有安装ID心跳，且配置窗口确为20分钟才显示 | 目前无等价20分钟心跳 | 仅已测部分，不推断Drive |
| 今日/昨日活跃、新增、累计 | 北京时间心跳独立安装ID；新增为首次观测 | UTC launch 事件去重匿名ID单独展示；非心跳，不能推断新增真实用户 | 不相加，不称真实人数 |
| 下载 | 原遥测与公开镜像计数，官方数据未覆盖时标部分 | Drive 服务完整发送 APK 的次数，列出起算日期及 CNB 和 R2 分项 | 分产品展示，旧下载观测另列 |
| 播放 | 现有有效播放次数/时长，遵守起始覆盖时间 | 暂无等价播放遥测 | Android已测部分 |
| 待处理反馈 | 已提交未过期 pending | 已提交未过期 open | 可加记录数 |
| 附日志报告 | 已提交未过期，含有效日志字段 | 已提交未过期，含有效日志字段 | 可加记录数，不称确诊异常 |
| 曾激活卡密 | 有兑换时间的卡密数 | 曾有绑定历史的独立卡密数 | 可加卡密记录数，非人数 |
| 有效权益 | 当前有效Pro账号（含赠予/测试） | 当前有效设备绑定 | 不相加 |
| 收益 | 现有权益与卡密不能证明实收 | 同左 | 未知，不推算 |
| 最新稳定版采用率 | 原近30日版本分布及原分母 | UTC事件无versionCode | 各产品独立，不平均 |

趋势：Android 日/自然月活跃沿用原历史rollup，不能把每日DAU相加伪作WAU或MAU。Drive UTC启动与下载独立ID日观测另列；无观测日期保留缺失。诊断趋势为筛选范围内仍保留的附日志反馈，使用北京时间分日，不代表实际确诊异常。

查询：产品来源标签、原生状态及规范状态分别保留。跨产品分页按时间、记录ID稳定归并，最大查询前缀5000条，单页上限100条；更深查询需缩小筛选范围，禁止前端把截断当完整结果。一方失败时，另一方依然提供数据，totalExact=false。Drive反馈无结构化机型/OS字段；相应筛选标不支持而非0条。日志详细数据仍从原有各产品鉴权、完整性校验路径读取。

安全：统一读取仅通过已有管理员或只读角色的授权入口；只读仅Android并且不读卡密/权益或公告私域记录。全部产品与Drive必须有已经授予跨产品管理范围的Owner会话。聚合不返回token、hash、用户卡密明文或内部服务认证信息。客户端匿名观测口径保持不变。

### Query fanout / cache validation (isolated SQLite, not D1 billing)

Representative fixture: 100 Android install IDs with current heartbeat/day/listening observations; 100 Drive anonymous IDs across seven days, with download events. Existing Android telemetry aggregate caches are reused (60s response caches, private R2 snapshots and conditional leases up to 10min); Drive caches only anonymous event summaries by UTC day / exact bounded date range for 30s, up to 16 entries per DB binding, bypassed with `fresh=1`. Permission checks precede aggregation; role-specific rights and feedback/list data remain uncached. No shared HTTP browser/CDN caching.

| Request | Android SQL statements | Drive SQL statements | Drive binding calls |
|---|---:|---:|---:|
| all overview cold | 28 | 3 | 1 |
| all overview warm | 3 | 2 | 1 |
| android overview warm (admin) | 3 | 0 | 0 |
| android overview warm (read) | 1 | 0 | 0 |
| drive overview warm | 0 | 2 | 1 |
| all trends warm (same dates) | 0 | 0 | 1 |
| different date range | 23 observed for Android today | 1 | scope-dependent |
| all feedback filtered | 2 | 2 | 1 |
| all diagnostics filtered | 3 | 3 | 1 |

Counts are isolated fixture query statements, not D1 billed rows, actual daily traffic or dollar savings. Android cold overview incurred 2 R2 GET + 4 conditional R2 PUT for existing cache snapshots/leases, warm 0; no D1 writes, public telemetry submit, cleanup, rollup mutation, or app/client requests. Read role does not query rights and does not inherit admin results. Fresh feedback status is observed on immediately following reads; cached anonymous launch aggregates alone may lag up to 30s. No production data/cache/usage metrics were changed or queried by this isolated test.

## 2026-12-10 第二轮：独立 Drive 统计与总览趋势

上一节保留为第一轮基线。现已核实 Drive 旧客户端继承 Android 匿名遥测地址，而旧 Drive 独立 UTC 事件表生产无有效记录。Android 现有遥测中有6条版本名符合 0.5.* 模式，不能可靠归因为具体车机或完整拆分历史；因此旧 Android 来源及新版 Drive 独立数据明确标注口径，不跨产品加总，不迁移或回填历史。

Drive 新增独立匿名心跳、按北京时间自然日的活跃/新增/观测、有效播放次数及时间、已核验应用内更新下载观测和近30日版本分布，仅在新客户端明确同意后上报，默认关闭。一安装有独立随机 ID，服务端只存域分离散列；应用内更新成功观测与服务端发送次数独立展示，不能相加。用户关闭后停发并清除待发送匿名数据，听歌统计仅从同意后的下一完整北京时间自然日开始，避免把同意前听歌总量回传。首次合法记录之前是暂无有效记录，不自动显示0。旧 UTC 数据不与新北京时间数据相加。

Android 90日趋势使用真实已有自然日聚合；下载图由已有快照日增量生成，缺失保留空值、国内镜像官方计数缺失时标部分数据；单日当前未完整标明「截至当前」，昨日只是独立数，不计算误导的跌幅。版本元数据来自当前渠道策略及真实第一发布时间，版本采用率按各自原生观察分母。

第二轮真实隔离成本测试：总览同时请求 overview/trends 冷缓存 Android D1 prepare 51 条；改为总览先加载显示、下屏趋势复用共享缓存后，30条（overview30，trend0；29种SQL），节省21条重复查询。正常刷新只强制刷新一次共享统计；独立 Drive 趋势必要时通过 selective refresh，未强制重算 Android。Drive独立统计+渠道元数据：overview cold7/warm2 SELECT，trend cold3/warm0；统计源未缓存时的实际账单行数仍未测。勿把 SQL 次数等同生产 D1 计费或费用。
## 总览计数与数据服务

- Android 有效 Pro 账号与 Drive 有效绑定均直接取本产品值。只有两个产品均返回有效记录时才合计已兑换或激活卡密。未取得有效记录的指标不填零。
- Drive 有效绑定要求绑定尚未解除、凭据存在、授权未停用且未到期。先按试用台账识别免费试用，剩余按永久、内测、限时分组。同一条绑定只计一次。一台设备可以有多条绑定，卡密和绑定均不能当作付费人数。
- Drive 的累计下载从专用计数表启用时开始，统计通过服务完整发送的公开和内测安装包。未覆盖的历史下载、外部直链、仅分段的传输和客户端更新观测均不计入。读取失败时保留异常状态。
- 数据服务卡汇总当前管理接口读取、接收配置与已有节点检查的正常、异常、需关注、未检测项。未请求和未发布项排除在分母外。读取耗时按产品单独计算，巡检时间、HTTP 状态与延迟仅在有记录时展示。
