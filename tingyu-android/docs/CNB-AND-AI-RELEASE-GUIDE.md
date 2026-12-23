# CNB 发布工具链与本地 AI 标准化发布协作说明

> 当前个人内测只使用 private_beta，文中旧 testing 示例不适用于内测。testing 仅承接旧版迁移，内测不得改 stable/testing 或同步公开清单。

## private_beta 交付门槛（2026-12-01 起永久执行）

个人内测执行：源码排查 → 根因分析 → 最小必要修复 → 编译 → 相关自动化测试 → 必要运行抽样 → 提升版本号 → 原签名 Release APK → 上传并激活 private_beta → 用户真机验收。

编译及相关必要测试通过、APK 正式签名正确、可安装启动，且无已知严重数据损坏、安装失败、启动崩溃等阻断风险后，应完成已获授权的个人内测交付。模拟器无法复现、录屏不可靠，或动画/流畅度/兼容性及真机体验无法完整验证时，明确标记「待用户真机验证」并继续构建、发布；不得因缺少动画视觉证据长期阻塞或以无内测包结束任务。允许交付待验证修复，但不得宣称已彻底修复。

不要求全量模拟器遍历、反复录屏、逐帧分析、穷举页面或重复无关测试。此门槛仅适用于 private_beta，不降低 stable 严格验收标准，不扩大发布授权；必须使用原签名，不改 stable/testing 策略，不公开内测 APK。

使用 `node tools/release-cli.mjs release-private-beta --notes-file <说明文件>` 完成上传、下载回验、审核、激活及策略核验；必须先完成本地签名构建与必要测试。

存在测试设备时，发布前对实际签名APK执行 `node dev/build/verifyAndroidStartup.mjs --apk <APK路径> --serial <明确的测试设备序列号>`。该步骤会覆盖安装、启动并持续采样进程及崩溃日志，生成绑定APK SHA256的回执。`adb install` 或 `am start` 返回成功不能代替启动回验；本地无设备时必须明确记录未实测，不得声称已验证稳定启动。发现 `VerifyError` 等启动故障时暂停对应内测推送，修复并验证新版本后再恢复。

本文档说明听屿基于 CNB 官方 CLI + `tools/release-cli.mjs` 的标准化构建、候选准备、预发布上传、完整性回验与多节点同步流程，以及面向本地 AI 工具（Codex / WorkBuddy）的自然语言指令映射与硬安全边界。

---

## 1. 前置环境核查

开发者电脑需保持以下本地工具就绪（均不涉及云端付费资源）：

- **CNB CLI 登录态**：运行 `cnb status` 应显示 `✅ 已登录`（凭据仅存本机 `~/.cnb/token`，`release-cli.mjs` 通过 `git -c credential.helper="!cnb git-credential"` 在内存调用，永不写入仓库配置）。
- **系统安全凭据库 (DPAPI)**：运行 `python tools/release_credentials.py --status` 确认 `read`、`admin`、`release_prepare`、`release_publish`、`policy_signing_k1`、`policy_signing_k2_backup` 六个槽位均为 `true`。
- **JDK 21 与 Android SDK Build-Tools**：用于 Gradle Release 构建及 `apksigner` / `aapt2` 二进制核验。

---

## 2. `tools/release-cli.mjs` 命令参考

### 正式版的对应源码

将实际用于正式版构建的改动提交到经审核的 Git 提交。构建机通过 `TINGYU_RELEASE_KEYSTORE_PROPERTIES` 指向源码目录外的签名配置绝对路径，其中 `storeFile` 也使用绝对路径。指定 JDK 21、Android SDK/NDK 和 Node 工具链后，执行：

```powershell
node tools/release-cli.mjs build --channel stable --source-ref <commit>
```

发布工具先归档固定提交，再从归档解包、按锁文件安装依赖并构建。保留输出的 `tingyu-<版本>-release.apk`、`tingyu-<版本>-corresponding-source.zip` 和 `stable-build.json`。回执绑定 APK SHA-256、归档 SHA-256、源码提交和版本。检查归档内的依赖许可、构建说明及凭据和个人数据。检查通过后，把 GitHub 标签设在该提交，先把源码 ZIP 上架到同一 GitHub Release，正文列出公开直链和归档 SHA-256。可从归档中的 `tingyu-android` 目录执行 `npm ci` 和 `npm run build:android:release`，使用自己的签名，或生成未签 APK。

历史 APK 按当时的构建回执和版本追溯。逐文件哈希用于匹配原始文件。若旧标签只指向 Git 基线，保留发布记录并在 Release 说明差异。只能补发已核实的对应源码。

在 `tingyu-android/` 目录下执行：

```bash
# 1. 仅本地打包正式签名 APK（不升版本号、不上传、不改任何线上配置）
node tools/release-cli.mjs build

# 2. 解析本地 APK 七项元信息 + 最近 Git 提交，生成候选草稿并登记至后台待审池
node tools/release-cli.mjs prepare --channel stable --apk <正式APK> --source-receipt <stable-build.json> --register

# 3. 将候选 APK 上传至 CNB (tingyu-2026/releases) 预发布附件（--prerelease，不触发用户更新）
node tools/release-cli.mjs upload --channel testing

# 3b. 正式版双源上传（同时创建 CNB 正式 Release 与 GitHub Release 备用节点）
node tools/release-cli.mjs upload --channel stable --tag v1.5.81 --formal-release --with-github

# 4. 从远程 CNB 与 GitHub 下载直链完整拉取整个 APK 文件，核验非 HTML 二进制流、字节大小与完整 SHA-256
node tools/release-cli.mjs verify --channel stable

# 5. 只读查看线上服务状态、反馈统计、各渠道当前策略版本与节点同步状态
node tools/release-cli.mjs status

# 6. 只读查看防篡改哈希链发布审计历史
node tools/release-cli.mjs history

# 7. 将云端已验签的最新渠道策略同步镜像至 CNB 静态分支与本地备份目录
node tools/release-cli.mjs sync-manifests
```

### 高权限管理员受控命令（AI 默认禁止自动执行）

以下命令必须由开发者本人明确授权并显式附带 `--confirm`，内部读取独立 `release_publish` 槽位完成二次鉴权：

```bash
# 正式发布已在后台完成审核确认（状态为 approved）的候选版本
node tools/release-cli.mjs publish --id rel-stable-1.5.79-294 --confirm

# 暂停指定渠道新版本更新推送
node tools/release-cli.mjs pause --channel stable --confirm --reason "暂停放量观察"

# 紧急解除指定渠道的强制更新拦截
node tools/release-cli.mjs unlock --channel stable --confirm --reason "紧急解除旧版本拦截"
```

---

## 3. AI 标准化自然语言指令对照表

在 Codex 或 WorkBuddy 中，开发者可直接发送以下自然语言指令：

| 开发者口头指令 | AI 标准执行动作 | 是否会影响正式线上用户 |
| :--- | :--- | :--- |
| **「帮我打包一个测试版」** | 升版本号（如需要）或运行 `node tools/release-cli.mjs build`，输出本地 APK 路径、体积与 SHA-256 | **否**（纯本地构建） |
| **「准备发布新版本」** | 通过冻结源码构建产出同批 APK、源码 ZIP 和回执，按上文公开并核对源码，再运行 `prepare`、`upload --channel stable` 及 `verify --channel stable` | **否**（`stable.json` 保持原状，未审核确认不可发布） |
| **「上传候选版本但不要正式推送」** | 运行 `upload --channel testing && verify --channel testing` | **否** |
| **「检查线上发布和节点状态」** | 运行 `node tools/release-cli.mjs status` 与 `history` | **否**（纯只读） |
| **「检查最近的用户反馈并准备修复计划」** | 运行 `python tools/feedback.py pull --hours 48 && python tools/feedback.py summary`，结合源码调用链给出修复方案 | **否**（纯只读排查） |
| **「把云端最新策略同步到 CNB 静态文件」** | 运行 `node tools/release-cli.mjs sync-manifests`（自动先做本地 ECDSA 公钥验签） | 仅镜像管理员已签发的合法策略 |

---

## 4. AI 自动化六条硬安全红线

1. **绝不越权推正式版**：无论代码测试多么顺利，AI 不得在未获开发者针对该具体版本号明确发布指令的情况下执行 `publish --confirm`。
2. **绝不跳过远程完整回验**：上传 CNB 后必须执行 `verify` 完整下载二进制流核对 `size` 与 `sha256`，严禁仅凭网页返回 200 就宣布下载源可用。
3. **绝不混用反馈状态**：AI 完成源码修改并通过单测后，后台状态最多更新至 `verification`（待验证）/ `pending_test`（待测试），严禁直接改成 `fixed` / `verified_resolved`。
4. **绝不泄露任何凭据**：禁止读取或输出 `C:\Users\DELL\AppData\Local\TingyuFeedback\*.dpapi` 解密内容、`~/.cnb/token` 或 `private/signing/` 签名口令。
