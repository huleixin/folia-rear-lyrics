# 听屿统一管理中心 · 业务视图映射（第二轮）

现有 Android / Drive Worker、数据表、APK 包名、签名与渠道规则保持独立。本表记录实际页面及业务来源；“全部”针对共用运营入口展示两个现有产品的直接业务视图，不增加一个空的跳转层。所有修改动作必须明确产品。

| 页面 | Android 真实模块 | Drive 真实模块 |
|---|---|---|
| 卡密与权益 | `view-pro`（`/api/admin/pro/cards`、`pro/products`、`pro/accounts` 等），原多权益组合、AI 次数、商品规格、恢复诊断及批量操作 | `licenses`（`/api/admin/drive/licenses`），正式永久/正式限时/内测限时、设备及恢复诊断 |
| 版本管理 | `view-releases`（已有发布候选与记录） | `releases`（`/api/admin/drive/releases`，版本、APK、状态，已发布内测下载） |
| 版本发布 | `view-publish`（实际候选登记、上传/验证、人工审批） | `publish`（Drive 候选及 APK 草稿、补传；正式/内测分开） |
| 更新策略 | `view-policy`（已有真实策略操作） | `policy`（`/api/admin/unified/release-ops?product=drive&view=policies`） |
| 下载节点 | `view-nodes`（已有实际地址、节点探测） | `nodes`（同 read-model 的 `view=nodes`，实际地址及既有存储校验状态） |
| 发布记录 | `view-audit`（真实发布操作审计） | `audit`（read-model 的 `view=history`，实际记录，不补造历史） |
| 内测管理 | `view-beta`（现有邀请/资格/候选） | `grants`（read-model 的 `view=beta` + `/api/admin/drive/beta/grants` 原授予/撤销） |
| AI 协作、安全、系统 | 现有 `view-ai` / `view-security` / `view-settings`，不转接旧管理后台 | 若无对应独立业务，明确说明不支持，而非复制 Android 对象 |
| Drive 激活首发运营 | 无（产品独立） | 既有 `activationOps`，不改运营配置及扫码、开发者联系方式 |

## 授权维度兼容
- Drive 正式永久=permanent / 正式限时=limited / 内测限时=beta；默认正式永久、单台、1 张。当前服务器不支持永久 beta 卡，不伪造新类型；OTA 私有内测资格仍由 grants 管理。
- Android 画质、音效、Hi-Fi、组合权益沿用现有实际类型、期限、商品 ID 与权限；AI 次数卡不承诺永久会员，内部测试卡是测试权益，不等于 OTA 内测邀请。新增 authorizationChannel / validityType 是与真实商品、kind 一致的明确契约，不改变旧授权。
- 两产品并存时保持独立分页、列表和写入目标；旧授权及数据不迁移、既有正常卡密继续可用。

## 安全与限制
- 最终 APK 发布仍由本机现有可信 CLI 验签及检查签名/哈希/包名，不增加浏览器绕过校验的发布入口。
- Drive 暂无独立策略、节点写 API；展示真实读取结果，配置和最终发布仍沿用现有可信流程。无正式发行记录是合法状态，不改稳定渠道。
- 版本/节点/发布历史不伪造；缺失值不作零、未提供验证不作成功。管理页不输出既有完整恢复码、授权散列或鉴权令牌。
- 浏览器专项 fixture 仅隔离 GET 数据、选择状态及页面渲染，不创建真实卡密、发布版本、修改政策或撤销授权。

## 支持、统计与全局导航的实际入口

| 页面 | Android | Drive |
|---|---|---|
| 总览 / 运营指标 | `/api/admin/unified/overview`，7项按实际定义及覆盖期，今日未完整明确标记 | 同一聚合路由只读Drive真实匿名采集，未覆盖或历史混合不合计 |
| 趋势 | `/api/admin/unified/trends`，实际日活/新增/收听/有效播放定义与时区 | 仅可比同口径/同覆盖时合计；缺失不写0 |
| 用户反馈 | `/api/admin/unified/feedback`，原Android详情、状态、版本关联 | 原Drive反馈及现有管理状态/内部处理备注 |
| 诊断日志 | `/api/admin/unified/diagnostics`，仅有真实诊断附件，原报告路径下载 | 独立真实附件记录，不把附件数量当故障次数 |
| 问题聚合 | `/api/admin/unified/issues`，真实人工问题或可靠重复指纹组，关联真实反馈；既有问题备注/状态编辑 | 尚无可靠聚合来源，明确未支持，未知总数不是0 |
| 公告 | 统一真实公告列表、既有编辑并明确产品 | 同一列表与独立Drive实际草稿/发布 |
| 服务状态 | `overview.products.android.serviceStatus` 已有巡检/配置/实际读取 | `overview.products.drive.serviceStatus` 真实保存的节点校验及服务读取，不凭空探测或写入 |
| 社区 / AI协作 / 安全 / 系统 | 各自已有的真实Android业务页面直接进入，维持权限 | 无对应功能明确显示未提供；激活与首发运营为Drive独立入口 |

版本读模型 `/api/admin/unified/release-ops` 的view分为policies/nodes/history/beta，发布前校验仍使用本地可信CLI；节点地址显示删除签名/查询凭据后的实际路由，不把历史校验误报为实时探测。Drive独立发布记录源为签名策略revision行，没有单独撤回或失败账本，不虚构。全部产品合并读取，明确部分不可用；版本管理保留实际构建commit及渠道状态。卡密列表authorizationChannel/validityType按旧真实字段派生，不改兑换、授权、恢复或客户端协议。

产品切换/前进后退/刷新：取消旧路由请求及移除旧页面或弹窗后恢复真实目标，history.state仅非敏感页面/范围/目标/返回页，不扩大非owner权限。敏感写入仅合成隔离验收，生产管理用户、卡密、授权、APK/发布、公告/购买均不作试写。
