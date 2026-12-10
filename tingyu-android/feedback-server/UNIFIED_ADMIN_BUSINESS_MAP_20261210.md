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
