---
name: tingyu-release
description: Manage Tingyu Android version numbers, release signing verification, personal private_beta APK builds and delivery, stable release publishing, Chinese rich-text release announcements/changelogs, download integrity verification, and release failure triage. Trigger whenever the user asks to bump version, build an APK, push private_beta, prepare/publish a release, check release status, or write update announcements.
license: AGPL-3.0
metadata:
  author: tingyu
  version: "1.0.0"
  scope: build-and-release
  sources: "tingyu-android/docs/CNB-AND-AI-RELEASE-GUIDE.md, APP-UPDATE-PROTOCOL.md, AGENTS.md"
---

# tingyu-release｜构建与发布

**严格隔离 `private_beta`、`testing` 与 `stable` 三大渠道，严守原签名与零凭据泄露红线。**

## 适用场景与不适用场景

- **适用**：版本号管理（`package.json` `version` / `androidVersionCode`）、原签名 Release APK 构建与复用、个人内测 `private_beta` 上传激活与下载回验、`stable` 正式版发布流程、面向普通用户的全中文富文本更新公告与日志撰写、发布失败排查。
- **不适用**：车机端（Tingyu Drive）专属构建与 `tingyu-drive-api` 发布（必须先加载 `tingyu-car`，使用 `D:\tingyu-drive\tingyu-android\drive\tools\Build-Drive.ps1`）、普通业务代码 Bug 修复（先修复再进入发布）。

## 执行流程

1. **确认授权级别与渠道边界**：
   - 区分「仅本地构建（`build`）」、「个人内测（`private_beta`）」、「候选准备（`prepare`）」与「正式版发布（`stable`）」。
   - `testing` 渠道永久仅用于承接 `<= v1.5.83` 旧测试用户的正式迁移，严禁向 `testing` 推送新内测包。
2. **前置检查与复用既有产物**：
   - 检查 `package.json` 版本号、`BuildConfig` 与当前构建环境（Windows 下 Gradle 需指定 **JDK 21**，如 `C:\Users\DELL\.jdks\jdk-21.0.13+9`）。
   - 若当前源码已有已构建且经 `apksigner` / SHA-256 验签通过、版本及 `BuildConfig` 匹配的可用 APK，**优先复用，禁止无意义重复构建**。
3. **执行 `private_beta` 个人内测交付**（需任务授权）：
   - 先保证编译、相关自动化测试通过及必要抽样可用。
   - 递增版本号后构建原签名 Release APK（正式证书 SHA-256：`a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d`）。
   - 使用 `node tools/release-cli.mjs release-private-beta --notes-file <说明文件>` 上传私有 R2、完成下载与 `Range` 断点续传双节点回验并激活 `private_beta`；不触碰 `stable` / `testing`。
4. **执行 `stable` 正式发布**（仅在用户已真机验收并明确下达指定正式版本号的发布指令时）：
   - 遵循 `AGENTS.md` 中的 `stable` 流程：核对版本、包名、原签名、升级兼容性、Git 标签、`prepare` / `upload --channel stable` / `verify --channel stable` 与 `publish --confirm`。
   - 撰写**面向普通用户的全中文富文本更新公告与日志**（剔除调试日志、内部类名、脚本路径与施工过程细节）。
5. **发布失败排查**：按 `release-cli.mjs` / `feedback-server/src/releases.mjs` 真实 HTTP 状态码与错误信息定位，绝不虚报成功。

## 必须遵守的规则

- 严格区分个人内测（`private_beta`）与正式发布（`stable`）。
- 仅使用受保护本机安全存储（Windows DPAPI `C:\Users\DELL\AppData\Local\TingyuFeedback\*.dpapi`、`~/.cnb/token`、`private/signing/`）通过官方脚本调用，不人工拆解读取。
- 正式版更新公告与更新日志必须为**全中文富文本**，语言清晰克制、面向普通听众用户。
- 已构建并验签的同源码可用 APK 优先复用。

## 禁止事项

- **禁止**未经明确授权将内测版本发布至 `stable` 或 `testing` 公开渠道，或把 `stable` 渠道 `updateEnabled` 设为 `true`。
- **禁止**未经明确授权修改生产发布配置、Cloudflare Worker 生产路由或 D1 结构。
- **禁止**更换现有应用正式签名证书或提交任何 keystore / 口令 / DPAPI / Token 到仓库或日志。
- **禁止**在正式更新公告中出现内部类名（如 `.kt`/`.java`）、调试日志、Git commit、构建脚本等内部施工信息。
- **禁止**跳过远程完整下载 SHA-256 回验即宣布发布成功，或隐瞒发布错误。

## 验收要求

- `apksigner verify --print-certs` 验证原签名指纹一致；`aapt2` 验证包名 `io.github.huleixin.tingyu`、`versionName`、`versionCode`。
- `node tools/release-cli.mjs status` 确认目标渠道 `policyRevision` 与目标版本一致，且未受影响渠道（如 `stable`、`testing`）策略未发生意外漂移。

## 真实源码位置与检索入口

- 构建与版本脚本：`tingyu-android/package.json`、`tingyu-android/android/app/build.gradle`、`dev/build/bumpAndroidVersion.mjs`、`dev/build/verifyCapacitorAssets.mjs`、`dev/build/verifyFeedbackOverlay.mjs`
- 发布与公告：`tingyu-android/tools/release-cli.mjs`、`tools/release_credentials.py`、`feedback-server/src/releases.mjs`、`src/announcements.mjs`、`android/.../update/*`
- 流程文档：`tingyu-android/docs/CNB-AND-AI-RELEASE-GUIDE.md`、`docs/APP-UPDATE-PROTOCOL.md`、`docs/DEVELOPER-CONSOLE-ARCHITECTURE.md`
