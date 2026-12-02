# CLAUDE.md — 听屿 (Tingyu) Claude Code 统一协作入口

开始任何开发、排查或构建任务前，请先阅读仓库根目录唯一核心规范 [`AGENTS.md`](AGENTS.md)（含单工作区铁律、三通道隔离、全局 UI 规范、开发文档索引及 8 个专项 Skills 自动触发矩阵）。

## Claude Code Skill 发现说明

- 本仓库项目级共享 Skills 唯一权威源位于 [`.agents/skills/`](.agents/skills/)。
- 为兼容 Claude Code 自动发现机制且不在 Windows 下依赖特权符号链接，[`.claude/skills/`](.claude/skills/) 中维护了对应 `SKILL.md` 的薄转发指针；读取后请以指向的 `.agents/skills/<skill-name>/SKILL.md` 为准。
- Android 子工程的既有细粒度 Skills 与页面归属见 [`tingyu-android/AGENTS.md`](tingyu-android/AGENTS.md) 与 [`tingyu-android/skills/`](tingyu-android/skills/)。
- 接手开发或切换会话前，必先核对 [`HANDOFF.md`](HANDOFF.md)、[`docs/development/HANDOFF.md`](docs/development/HANDOFF.md) 及真实 `git status`。
