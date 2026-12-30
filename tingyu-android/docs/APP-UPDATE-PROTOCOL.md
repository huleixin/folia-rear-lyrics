# 听屿软件内安全更新协议规范（Schema v1）与紧急解除操作指南

本文档定义听屿正式静态更新配置协议（`Schema v1`）、ECDSA-P256-SHA256 规范化签名算法、多节点优先级裁决规则、过期与离线宽限矩阵，以及暂停更新与紧急解除强制更新的标准作业流程。

---

## 1. 更新配置地址与渠道隔离

| 渠道 (`channel`) | 节点角色 | 真实访问地址 |
| :--- | :--- | :--- |
| **`stable`**（正式用户渠道） | 1. CNB 国内高速静态源 | `https://cnb.cool/tingyu-2026/releases/-/git/raw/main/stable.json` |
| **`stable`**（正式用户渠道） | 2. Cloudflare 实时签名镜像 | `https://feedback.20262000.xyz/api/public/update/stable` |
| **`stable`**（正式用户渠道） | 3. Cloudflare 备用域名镜像 | `https://tingyu-feedback-api.2473297053.workers.dev/api/public/update/stable` |
| **`stable`**（正式用户渠道） | 4. GitHub 静态兜底源 | `https://raw.githubusercontent.com/huleixin/folia-rear-lyrics/feat/library-search-v2/tingyu-android/releases/update-manifests/stable.json` |
| **`testing`**（测试与预演渠道） | CNB / Cloudflare 测试通道 | `https://cnb.cool/tingyu-2026/releases/-/git/raw/main/channels/testing.json`<br>`https://feedback.20262000.xyz/api/public/update/testing` |

> **隔离原则**：开发期的连通性验证文件 `testing.json` 绝不参与正式客户端决策；正式客户端严格固定只认 `channel === "stable"`。

---

## 2. 完整 JSON 字段定义（Schema v1）

```json
{
  "schemaVersion": 1,
  "appId": "io.github.huleixin.tingyu",
  "channel": "stable",
  "policyRevision": 1,
  "policyAction": "normal",
  "updateEnabled": true,
  "latestVersionName": "1.5.79",
  "latestVersionCode": 294,
  "minSupportedVersionCode": 294,
  "releaseId": "rel-stable-1.5.79-294",
  "gitCommit": "48511843",
  "releaseNotes": "1. 新增原生软件内安全更新机制\n2. 优化本地音乐独立子页面体验",
  "publishedAt": "2026-11-18T11:00:00.000Z",
  "publishedAtEpochMs": 1794970800000,
  "policyExpiresAt": "2026-12-18T11:00:00.000Z",
  "policyExpiresAtEpochMs": 1797562800000,
  "offlineGraceHours": 168,
  "apkSizeBytes": 58485998,
  "sha256": "e26b0812b3d6da734c2af0c2f7816ecdaa6a31127618d141a814af164c7d1469",
  "apkCertSha256": "a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d",
  "minSdk": 24,
  "supportedAbis": ["arm64-v8a", "armeabi-v7a"],
  "downloadUrls": [
    {
      "id": "cnb-primary",
      "label": "CNB 国内高速主节点",
      "url": "https://cnb.cool/tingyu-2026/releases/-/releases/download/v1.5.79/tingyu-1.5.79-release.apk",
      "priority": 1
    },
    {
      "id": "github-backup",
      "label": "GitHub 备用节点",
      "url": "https://github.com/huleixin/folia-rear-lyrics/releases/download/v1.5.79/tingyu-1.5.79-release.apk",
      "priority": 2
    }
  ],
  "signatureAlgorithm": "ECDSA-P256-SHA256",
  "keyId": "tingyu-policy-2026-k1",
  "signature": "MEUCIQ..."
}
```

---

## 3. 规范化签名与跨语言验签规则

签名实现位于 `shared/updateProtocol.mjs`（Node / Cloudflare WebCrypto）与 `UpdatePolicy.kt`（Android Java `SHA256withECDSA`），双向字节级一致：

1. **剥离与保留字段**：复制待签名对象，仅删除顶层 `signature` 字段；**保留 `signatureAlgorithm` 与 `keyId`** 参与签名，杜绝算法降级或密钥 ID 替换攻击。
2. **递归字典序规范化**：对所有对象键按 UTF-16 码元升序递归排序，数组保持原始顺序，输出无空白 UTF-8 JSON 字符串。
3. **ECDSA-P256-SHA256 编码**：
   - WebCrypto 默认产出 64 字节 IEEE P1363 (`r || s`)，由 `p1363ToDer()` 编码为标准 **ASN.1 DER** 后进行 Base64 编码写入 `signature`；
   - Android 客户端通过 `KeyFactory.getInstance("EC")` 加载内置 SPKI 公钥（`UpdateTrustAnchors.kt`），调用标准 `Signature.getInstance("SHA256withECDSA")` 直接验证 DER 签名；任何字段被篡改 1 比特即刻拒绝。

---

## 4. 多节点裁决、防重放、过期与离线宽限矩阵

客户端 `UpdateApi.kt` 与 `UpdatePolicy.kt` 执行如下确定性裁决：

1. **多节点择新与防重放**：并发请求配置源，丢弃任何 HTTP 异常、HTML 响应、JSON 损坏、签名无效、`channel` 不匹配、`policyExpiresAtEpochMs <= now` 或 `policyRevision < 本地已记录最高序列号` 的响应；在所有合法响应中选择 **`policyRevision` 最大**的一份作为唯一权威策略。
2. **版本判断统一基于整数 `versionCode`**：`versionName` 仅用于界面展示，彻底避免字符串比较歧义。
3. **过期与离线宽限规则矩阵**：

| 场景 | 客户端行为 | 设计目的 |
| :--- | :--- | :--- |
| 首次安装离线启动（无本地缓存策略） | **正常进入全部功能** | 绝不因断网误锁新用户 |
| `currentVersionCode < minSupportedVersionCode` 且距上次联网验签 `<= offlineGraceHours` (默认 168h) | **激活强制更新门 (`FORCE_UPDATE`)** | 保障默认强制更新策略严格生效 |
| 曾命中强制更新，但设备连续离线超过 `offlineGraceHours` | **自动降级为可关闭的普通提醒 (`OPTIONAL_UPDATE`)** | 防止飞机/偏远无网环境永久锁死播放器 |
| 策略自然超过 `policyExpiresAtEpochMs`（默认 30 天）且未拉取到新策略 | **策略自动失效 (`NONE`)** | 防止陈旧缓存策略无限期拦截用户 |

---

## 5. 「暂停更新推送」与「紧急解除强制更新」的区别及操作指南

### 5.1 核心语义对比

| 操作名称 | `policyAction` | `updateEnabled` | `minSupportedVersionCode` | 对客户端的实际效果 |
| :--- | :--- | :--- | :--- | :--- |
| **暂停更新推送 (`pause`)** | `"pause"` | `false` | 保持原值 | 尚未触发强更的用户不再收到新版本弹窗；适合发现非致命小瑕疵、先停止继续放量。 |
| **紧急解除强制更新 (`unlock`)** | `"emergency_unlock"` | `false` | **立即降回 `1`** | **递增 `policyRevision`**，所有已被强更弹窗拦截的旧版用户点击弹窗内「重新检查更新」或重启 App 后，**立即解除拦截恢复正常听歌**，无需重新打包发版！ |

### 5.2 手机端 30 秒紧急解除操作步骤（无需电脑在场）

1. 在手机浏览器或已安装的「听屿管理」PWA 打开 `https://feedback.20262000.xyz/admin` 并登录管理员会话。
2. 点击底部导航 **「版本」** -> 顶部子标签 **「更新策略」**。
3. 目标渠道选择 **`正式稳定渠道 (stable)`**，填写紧急原因，输入独立发布确认密钥（`RELEASE_PUBLISH_SECRET`）。
4. 点击红色按钮 **「紧急解除强制更新限制」**。
5. 云端立即签发更高 `policyRevision` 的 `emergency_unlock` 策略，所有客户端实时拉取生效；后续回到电脑旁可再运行 `node tools/release-cli.mjs sync-manifests` 将相同签名文件镜像至 CNB 静态分支。

---

## 6. 私有内测体系 (`private_beta`) 与三层发布架构

### 6.1 渠道隔离与权限边界

| 渠道 | 可见性 | 策略分发与鉴权 | APK 存储与下载 | 用途 |
| :--- | :--- | :--- | :--- | :--- |
| **`stable`** | 面向全体用户，设置页隐藏切换开关 | `/api/public/update/stable` + CNB `stable.json` | 公开 CNB / GitHub Release | 正式稳定版本发布 |
| **`private_beta`** | 仅通过「关于与使用说明」版本卡连续点击 7 次并验证邀请码激活后可见 | `POST /api/beta/policy`（需 `deviceToken` + Android Keystore ECDSA P-256 PoP 签名），禁止公开接口与 CNB 镜像 | Cloudflare R2 私有对象 (`beta-apks/...`)，15 分钟有效 HMAC 签名票据 `GET /api/beta/download?token=...`（支持 HTTP `Range 206`） | 开发者及受邀内测人员私有内测 |
| **`testing`**（历史兼容） | 新版客户端中对所有用户彻底移除入口 | 冻结新版本发布，仅用于向 `<= v1.5.83 (299)` 旧测试版用户下发双通道迁移清单 | 与 `stable` 指向同一迁移版安装包，支持 `renew` 续期策略防止 30 天过期 | 旧版测试通道自动迁移回 `stable` |

### 6.2 邀请码、设备绑定与撤销机制

1. **单次邀请码**：格式为 `TYB-XXXX-XXXX-XXXX`，后端仅保存加盐 SHA-256 哈希，原子化 `UPDATE ... WHERE ... RETURNING *` 兑换，支持 `developer`（长期有效直至撤销）与 `tester`（默认 30 天，可延期/撤销）。
2. **设备绑定与 PoP**：客户端生成独立 `beta_install_id` 与硬件级 Keystore ECDSA P-256 密钥对，`deviceToken` 经 Keystore AES-GCM 加密落盘。
3. **撤销与断网语义**：服务端返回明确 `401/403` 时客户端立即撤回资格、切回 `stable`、清理 `private_beta` 缓存与强更状态；离线或网络异常仅在本地保留已有状态，绝不阻断播放或自动降级已安装的更高版本。

### 6.3 三层发布流程

1. **本地测试层**：仅在 `BuildConfig.DEBUG` 构建下允许通过 Gradle 属性 `-PtingyuLocalUpdateTestBaseUrl` / `-PtingyuLocalUpdateTestSpki` 指向本地测试 Worker；Release 构建若检测到非空测试覆盖项将直接拒绝打包。
2. **私有内测层**：`node tools/release-cli.mjs prepare --channel private_beta --register` → `upload --channel private_beta`（仅上传至私有 R2，不推送公开仓库）→ 后台审核并发布 `private_beta` 策略。
3. **正式发布与双通道迁移层**：`stable` 与（在存在旧测试用户过渡期内的）`testing` 均指向上游稳定迁移安装包，必要时使用 `node tools/release-cli.mjs renew --channel testing --confirm` 续签 `testing` 策略有效期。

### 6.4 三通道永久隔离强约束（不可绕过）

1. 发布 `private_beta` 时，服务端与 `release-cli.mjs` 严禁修改 `stable` 与 `testing` 的更新策略，严禁同步至任何公开 CNB 静态分支或 GitHub Release。
2. 旧版 `testing` 迁移通道仅允许引用 D1 中**已处于 `published` 状态的同 `versionCode` + `sha256` 的 `stable` 正式版本**，并强制禁止包含 `/api/beta/download` 地址。
3. 正式发布后的版本可作为 `testing` 迁移目标，但不得暴露任何私有内测下载凭据；`release-cli.mjs` 在执行 `private_beta` 发布前后自动校验公开 `stable` 与 `testing` 策略未发生未经授权的变更。

## 7. APK 增量更新（向后兼容的 Schema v1 扩展）

- 增量是完整 APK 的传输优化，不是热更新，也不是动态执行代码。首次支持版本 Build 623 仍通过完整 APK 安装；后续版本可根据实际发布记录生成差分。
- 可选 `deltaPackages` 数组参与既有 ECDSA-P256 规范化签名及候选审批摘要。每条绑定产品渠道、基线 releaseId / versionCode / SHA-256 / 文件长度、目标 releaseId / versionCode / SHA-256、差分算法、SHA-256、长度及下载节点。字段异常、缺失、协议未知时仅忽略差分，完整包策略仍可用。正式、内测及历史 testing 通道互不借用基线。
- Android 仅使用当前已安装的原始 `ApplicationInfo.sourceDir`，拒绝 split APK 或无法精确命中哈希的基线；不扫描用户文件、不修改已安装 APK。HDiffPatch v5.1.3 MIT 的 HDIFFSF20/zlib 单线程解码器从已固定源代码编译，限制差分 32 MiB、目标 APK 512 MiB、步进工作区 512 KiB、I/O 缓冲 4 MiB、目标输出长度和剩余磁盘空间；差分过大（超过完整包 70%）不使用。
- 下载后验证签名清单规定的差分 SHA-256，再次校验原始 APK SHA-256，合成临时 APK，验证完整目标 SHA-256、APK 包名、versionCode、原签名证书、SDK/ABI 和大小，然后复用现有安装器覆盖安装。失败清除失败差分及临时输出并下载完整包；取消不触发全量，私有票据失效走原 PoP 刷新，明确授权拒绝不会绕道公开节点。
- 标准 `release-cli.mjs upload` 在上传完整包后，自动寻找最近三条同渠道已发布且代码 ≥623 的实际本地签名包。找不到匹配原包、差分工具不可达、比率不合适、合成 SHA-256 不一致或远端完整下载/Range 读回失败均跳过差分，不阻断完整包发布。`--delta-base-dir` 可指定本地历史 APK 档案根目录；`--no-delta` 显式仅发完整包。
- 正式差分可使用 CNB 主节点公开附件（仅正式基线与正式目标），备用为同一 Worker 的 R2 公共路由。私有差分保存在私有 R2，通过已授权的 `POST /api/beta/policy` 发放仅 15 分钟有效、用途固定为 beta_delta 的短票，下载时重新检查设备有效状态和当前签名发布策略。
- 内测国内 CNB 传输：现有 `sync-beta-vault` 同时为当前已验证完整包及本地可用差分生成独立随机 AES-256-CTR 加密附件，验证远端密文 SHA-256 / Range 后才将密钥、IV、密文摘要及原始目标/基线摘要写入经过**当前策略签名密钥**签名的设备专用 transport policy，再放入既有 ECDH-P256/HKDF/AES-GCM 加密 envelope。公开 CNB 不存明文私有差分或密钥。客户端必须先在线 PoP 成功，再读取并验签同设备、同版本、同一 policyRevision、同 SHA-256 的 envelope；启动下载时再次在线校验。旧 envelope 不能作为离线授权；传输密钥仅在内存使用，存储仍保留原在线签名策略。缺失或无法验证的 CNB 差分不会启用，回退授权 R2 差分及完整 APK；已获授权并已取得密钥的传输无法通过静态 CDN 事后撤回，这是与原加密仓一致的物理边界。
- D1 增量迁移 `0024_release_delta_objects.sql` 仅创建差分元数据表，现有授权和发布记录不改。只有候选状态允许上传，后台保护读回完整/Range 验证确认后纳入审批和签名；正式获取时校验当前已发布版本。私有 R2 差分对象按渠道保留最近两批已发布目标及所有审查中的候选，旧对象退役后清理；完整 APK 的既有保留机制不变。独立云端一键转正流程没有可用本地差分生成器时保留全量更新。
