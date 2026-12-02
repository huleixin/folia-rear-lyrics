# GEMINI.md — 听屿 (Tingyu) Antigravity / Gemini CLI 统一协作入口

开始任何开发、排查或构建任务前，请先阅读仓库根目录唯一核心规范 [`AGENTS.md`](AGENTS.md)。

- **项目级共享 Skills 目录**：[`.agents/skills/`](.agents/skills/)（遵循 Agent Skills 开放标准，按任务按需加载，严禁全量加载）。
- **子工程细粒度 Skills**：[`tingyu-android/skills/`](tingyu-android/skills/)（详见 [`tingyu-android/AGENTS.md`](tingyu-android/AGENTS.md)）。
- **共享工程文档与交接记录**：[`docs/development/`](docs/development/) 与 [`HANDOFF.md`](HANDOFF.md)。
- **若当前客户端或会话未自动触发 Skill**：根据根目录 `AGENTS.md` 第 7 节触发矩阵，直接读取对应的 `.agents/skills/<skill-name>/SKILL.md`。
