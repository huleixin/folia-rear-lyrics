# 听屿 (Tingyu) 多 AI 开发交接记录 (`docs/development/HANDOFF.md`)

## 手机版 2.0.1（560）浮岛与舞台 · 2026-12-13

- feat/library-search-v2，基线 de0bc4614。a423ea87e 选择性适配 Kirito-Jun 的 PR #4（45466f1c2250af22fe6a1cc32cbc70f3eac665cc），保留归屿、竖栏和舞台氛围采样。0290a4308 提升版本。原有工作区改动保留，未合并或关闭 PR，未推远端代码。
- 依用户最新授权仅发布一次非强制 private_beta，rel-private_beta-2.0.1-560 修订 236，最低 1。原签名 APK 共 56618042 字节，SHA-256 为 ac4f128ebbd6fafdc7d8928b28f59cbb032346587e4aee6da076dc32bbf0d617。主备完整下载及 Range 发布前后均通过。未受邀 POST 401。stable 559 修订 30、testing 300 修订 10 未变，未动主题或 Drive。禁止重复发布或自动转正。
- Android 66、Vitest 174 通过。API 35 模拟器从旧归屿 559 升级，验证布局样式独立、终止进程恢复、三种舞台菜单及切歌。一次强停重进后本地曲库显示 0 首并提示播放错误，重扫后正常，再次强停重进保留两首并可播放。改变系统字号重建时出现短暂首页接管提示后自行恢复。待受邀真机确认应用内升级、高刷光效及上述两项。证据和反向补丁在 D:/tingyu/releases/tingyu-2.0.1-island。

## 手机版 2.0.0（559）已正式发布 · 2026-12-13

- 用户确认原包真机验收通过，并授权发布手机版正式更新、确认稿富文本公告及最新背屏主题。本条取代下方 RC1 待转正记录。工作区 D:/tingyu/source/tingyu-repo，feat/library-search-v2，发布前 HEAD 59506e336，保留原有工作区修改，无新增 worktree。未改应用代码、重打或重签。发布 CLI 同步本地 releases/update-manifests/stable.json，原有改动未整体提交。
- 原 541 修订 29 升至 rel-stable-2.0.0-559 修订 30，可选，最低 1。APK SHA-256 为 4a114c0f66d34b85196ffd4ac11a8fba3df6dac9e732ec70b16aaa3d32504459，GitHub v2.0.0 指向 8fd56fb4fe6d63670fd000fdc7b6dc5c14271a08。CNB、GitHub 匿名整包、源码同批回执、两域和 CNB 签名策略、更新日志、版本历史及正式公告均已核验。公告 ann-79c6a6b6-aba1-4ec7-a16b-3b073230fd28 每设备一次。正式背屏主题 1.2.25 已从线上完整下载验哈希，最低 557，需手动重新应用。
- 客户端 JVM 使用线上策略判断 541 与 558 可选更新，559 不重复提示。private_beta 559 修订 235、testing 300 修订 10、内测主题均保持原状，未操作 Drive。全量反馈增量工具遇到 Unknown diagnostic schema，改用版本定向完整分页检查 2.0.0 返回 0 条，没有推进失败的同步检查点。暂无已知发布阻断项，后续关注设备兼容及反馈工具解析。证据与群公告保存在 D:/tingyu/releases/2.0.0。请勿重复推送。

## 手机版 2.0.0（559）候选交接 · 2026-12-13

- 目标为修复宽窗资料库双栏重复横移，冻结可转正的手机版并只激活一次非强制内测。手机主目录 D:/tingyu/source/tingyu-repo，feat/library-search-v2，无新增 worktree。开工 6a0ef1d6b，代码到 c8c36045e。原有 1589 条未提交状态已保留，交接正文下方的历史记录不是本次基线。
- 1c4021283 在 ComposeChromeHost、SettingsRouteMotion 和 NativePageView 复用双栏左侧目录，只在右栏裁剪并切换详情，保留手机共享封面。eb800957c 更新 package.json 与锁文件。c8c36045e 修复 nativeAudioElement 曲终重播并更新测试。实际构建包含已有客户端源码及资源，独立冻结 8fd56fb4fe6d63670fd000fdc7b6dc5c14271a08，原签名 2.0.0（559）SHA-256 为 4a114c0f66d34b85196ffd4ac11a8fba3df6dac9e732ec70b16aaa3d32504459。
- private_beta 已发布 rel-private_beta-2.0.0-559，修订 235，非强制，主备整包与 Range 回验通过。stable 保持 541 修订 29，testing 保持 300 修订 10，未操作 Drive、主题或公告。相关 Android 49、前端 22+23+71、源码规则 1 项通过。API 35 手机和宽屏模拟器分别从 541、558 覆盖成功，抽测重播、设置往返、舞台预览、双栏返回。线上签名策略通过 Release 客户端判断测试，未受邀设备仍走正式渠道。
- 缺少受邀真机，需复核受邀应用内升级、登录权益、高刷和背屏。已有详情栈可能优先于本地音乐快捷入口。先看反馈和 D:/tingyu/releases/tingyu-2.0.0-RC1/2.0.0 正式发布交接单.md。禁止重复发布该候选、预约或自动转正。正式发布须等真机验收及另行授权，按交接单复用原包、同批源码和回执。改包另走 RC2。

> 跨 AI 工具（Codex / Claude Code / Google Antigravity 等）接手开发前，**必须先读取本文件、根目录 [`HANDOFF.md`](../../HANDOFF.md) 及真实 `git status` / `git worktree list`**。严禁仅凭旧聊天上下文推断状态或覆盖其他 AI 的未提交修改。

- **最后更新**：`2026-12-02 22:20 (UTC+8)`
- **更新执行方**：Google Antigravity（多 AI 共享开发体系施工）

---

## 1. 当前工作区与分支全景

| 工作区路径 | 所属端别 | Git 分支 | HEAD 提交 | 工作区状态 |
| --- | --- | --- | --- | --- |
| `D:\tingyu\source\tingyu-repo` | **手机端主工作区 + 共享后端** | `feat/library-search-v2` | `8742a0130` | **存在大量未提交业务开发改动（约 554 项变更/新增，含 `1.5.229` 权益、AI 配色、Apple Music、自建歌单、LX QuickJS 隔离等）**——严禁回滚、clean 或覆盖 |
| `D:\tingyu-drive` | **车机端独立 Worktree** | `feat/tingyu-drive` | `e4fa65497` | **独立进行中（Drive `0.4.0` / `versionCode 12` 视觉与原生舞台施工，含约 161 项变更/新增）**——与手机端隔离 |

> 历史内测发布基线补充：
> - 根目录 [`HANDOFF.md`](../../HANDOFF.md) 记录了 `1.5.179 (395)` 的详细交付交接；工作区顶层另有 `D:\tingyu\private-beta-1.5.220-notes.md`、`1.5.221`、`1.5.222` 及 `tingyu-android/private-beta-notes-1.5.225.md`，`package.json` 当前源码版本为 `1.5.229` (`androidVersionCode = 445`)。
> - 车机端详细进度位于 `D:\tingyu-drive\DRIVE_PROGRESS.md`（已记录 `0.1.0` → `0.3.2` 及 `0.4.0` 独立 Drive Worker `tingyu-drive-api` 进展）。

---

## 2. 本轮已完成事项（多 AI 共享开发体系施工）

1. **开源 Skills 审查与来源记录**：实际浅克隆并逐一审查了 `android/skills`、`skydoves/compose-performance-skills`、`AmolPardeshi99/android-performance-skills`、`android/performance-samples`、`vercel-labs/agent-skills`、`anthropics/skills/skill-creator`、`vercel-labs/skills`、`agentskills.io` 及 `openai/plugins`（核实 `plugins/test-android-apps/skills/android-performance` 已失效并记录替代来源），沉淀于 [`SKILL_SOURCES.md`](SKILL_SOURCES.md)。
2. **跨 AI 统一规范入口落地**：更新根目录 `AGENTS.md`（保留全部既有铁律与 UI 规范），新增根目录 `CLAUDE.md`、`GEMINI.md` 及 `tingyu-android/` 对应索引指针，避免多套冲突规则。
3. **8 个听屿专项 Skills 落地**：在 `.agents/skills/`（权威源）创建 `tingyu-performance`（含 3 份精炼参考文档）、`tingyu-ui`、`tingyu-architecture`、`tingyu-lyrics`、`tingyu-feedback`、`tingyu-release`、`tingyu-handoff`、`tingyu-car`，并在 `.claude/skills/` 建立 Windows 无符号链接薄转发指针，通过 `.agents/scripts/verify-skills.mjs` 校验。
4. **共享开发文档落地**：建立 `docs/development/` 下的 `ARCHITECTURE.md`、`PERFORMANCE.md`、`DESIGN.md`、`HANDOFF.md`、`TASKS.md`、`SKILL_SOURCES.md`。

---

## 3. 未完成事项与施工边界确认

- 本轮严格遵守施工边界：**未修改任何业务代码、UI、版本号或签名**；**未构建 APK、未推送 `private_beta` / `stable`、未部署 Worker、未触碰远程分支**。
- 手机端既有 554 项未提交业务改动（`1.5.229` 等）保持原样未动，待后续专题提交或继续开发时由开发者按模块审查提交。

---

## 4. 下一步明确交接指令（给下一个接手的 AI）

1. **接手手机端日常开发 / Bug 修复 / 性能优化**：
   - 在 `D:\tingyu\source\tingyu-repo` 中先运行 `git status -s` 与 `python tingyu-android/tools/feedback.py handoff`（如需处理反馈）。
   - 严禁对未提交改动执行 `git reset --hard` / `git checkout --` / `git clean`。
   - 涉及性能专项时，按 `PERFORMANCE.md` 与 `tingyu-performance` 从「真机基准/Perfetto/冷启动诊断」入手，不编造性能数据。
2. **接手车机端 (`Tingyu Drive`) 开发**：
   - 切换工作区至 `D:\tingyu-drive`（分支 `feat/tingyu-drive`），先阅读 `D:\tingyu-drive\DRIVE_PROGRESS.md` 与 `tingyu-car` Skill。
3. **跨客户端验证提醒**：
   - 本机已验证 `.agents/skills/` 与 `.claude/skills/` 结构及前端脚本校验；由于当前命令行环境未安装 `codex` / `claude` CLI 可执行文件，Codex 与 Claude Code 的自动加载需在对应桌面/CLI 客户端首次启动时实机确认一次。
