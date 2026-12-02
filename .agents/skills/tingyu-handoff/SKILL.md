---
name: tingyu-handoff
description: Resume work across AI tools (Codex, Claude Code, Google Antigravity), recover from quota exhaustion or lost sessions, switch worktrees/devices, or write standardized handoff records. Trigger whenever starting a continuation session, switching AI clients, checking current progress/uncommitted changes, or preparing a milestone handoff.
license: AGPL-3.0
metadata:
  author: tingyu
  version: "1.0.0"
  scope: cross-ai-handoff
  sources: "AGENTS.md, HANDOFF.md, docs/development/HANDOFF.md"
---

# tingyu-handoff｜多 AI 开发交接

**先核查真实磁盘源码、Git 状态与交接文档，绝不凭旧聊天记忆猜测进度或破坏其他 AI 的未提交工作。**

## 适用场景与不适用场景

- **适用**：更换 AI 工具（Codex ↔ Claude Code ↔ Antigravity）、额度耗尽续接、会话丢失恢复、在手机主工作区与车机 worktree 之间切换、在重要开发里程碑节点更新跨 AI 交接记录。
- **不适用**：微小的单次代码修改（无需每次微小编辑都写冗余交接文档）、与开发进度无关的纯概念问答。

## 执行流程

1. **接手核查三步走（只读先行）**：
   - 第一步：读取 [`docs/development/HANDOFF.md`](../../../docs/development/HANDOFF.md)、根目录 [`HANDOFF.md`](../../../HANDOFF.md)（若在车机端则读 `D:\tingyu-drive\DRIVE_PROGRESS.md`）及 [`docs/development/TASKS.md`](../../../docs/development/TASKS.md)。
   - 第二步：在对应工作区执行 `git status -s`、`git branch -vv`、`git worktree list`、`git log -n 5 --oneline`，核实真实分支、HEAD commit 与未提交变更归属。
   - 第三步：若涉及用户反馈轮次，运行 `python tingyu-android/tools/feedback.py handoff` 核查本机私有认领记录。
2. **确认隔离与所有权**：
   - 手机端唯一主工作区为 `D:\tingyu\source\tingyu-repo`（`feat/library-search-v2`）；车机端独立 worktree 为 `D:\tingyu-drive`（`feat/tingyu-drive`）。
   - 如需多 AI 并行隔离，仅在开发者明确授权下使用隔离分支或 worktree，并明确合并责任人；**禁止擅自新建 worktree**。
3. **里程碑更新交接记录**：
   - 仅在重要开发节点（功能闭环、版本构建/发布、阶段性调试阻塞或准备移交另一 AI 时）更新 `docs/development/HANDOFF.md`（手机）或 `DRIVE_PROGRESS.md`（车机）。
   - 交接条目必须完整包含以下 **13 项要素**：
     1. 当前任务及目标
     2. 实际工作区路径
     3. 当前分支及 Git Commit
     4. worktree 状态
     5. 已完成事项
     6. 未完成事项
     7. 已修改文件（关键文件范围）
     8. 未提交修改状态
     9. 已执行测试及真实结果
     10. 当前阻碍
     11. 下一步明确操作
     12. 是否已经构建或发布（含版本号 / SHA-256 / 渠道）
     13. **不允许重复进行的已完成工作**（防止下一任 AI 从头重做或重复发包）

## 必须遵守的规则

- 新 AI 接手前**必须**核对交接记录、真实源码与 Git 状态，三者冲突时以真实磁盘源码与 Git 状态为准并记录差异。
- 交接内容不得依赖某一个 AI 的聊天历史、云端记忆或本机未同步临时缓存才能理解。
- 涉及私有凭据或用户原反馈原文的细节严禁写入 Git 跟踪的交接文档（仅保留脱敏技术状态与文件路径）。

## 禁止事项

- **禁止**仅根据旧聊天记录推断代码已经修改、测试已经通过或包已发布。
- **禁止**未经核实就推翻前序 AI 成果从头重做。
- **禁止**擅自删除、覆盖或 `checkout`/`restore` 其他 AI 的未提交修改。
- **禁止**擅自执行 `git reset --hard`、`git clean -fdx`、强制推送（`git push --force`）等破坏性 Git 操作。
- **禁止**每次微小改动都产出大量冗余文档噪音。

## 验收要求

- 交接记录中所有文件路径、分支名、Commit SHA、测试通过数与构建产物 SHA-256 均经当次工具输出核实。
- 若存在已构建并验收通过的成果，明确标注「禁止重复执行」边界。

## 真实源码与交接入口

- 跨 AI 共享交接与任务：`docs/development/HANDOFF.md`、`docs/development/TASKS.md`
- 历史/特定版本交接：`HANDOFF.md`、`D:\tingyu\private-beta-1.5.*-notes.md`、`D:\tingyu-drive\DRIVE_PROGRESS.md`
- 反馈私有认领：`tingyu-android/tools/feedback.py`
