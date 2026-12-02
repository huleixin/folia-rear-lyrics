# 开源 Skills 与技术参考引入审计记录 (`SKILL_SOURCES.md`)

- **最后审查时间**：`2026-12-02`
- **适用规范**：[Agent Skills Open Standard](https://agentskills.io/)
- **强制维护原则**：
  1. 外部资源仅作为知识提炼来源或按需参考，**禁止直接整仓合并示例项目（如 `performance-samples`）**。
  2. **禁止未经审查自动更新外部 Skill**（禁止无人工审核运行 `npx skills update` 覆盖本地规则）。
  3. 不适用于听屿架构的规则（Next.js、SSR/RSC、Vercel 部署、Dagger/Hilt/Koin、RxJava、HotSwan、不适用车机分类规则）已显式剔除或隔离标注。

---

## 1. 已获取并审查的开源资源总表

| 资源仓库 / 标准 | 审查 Commit / 版本 | 许可证 | 维护状态 | 引入决策 | 处理方式与理由 |
| --- | --- | --- | --- | --- | --- |
| [`android/skills`](https://github.com/android/skills) | `7f7b21730a605d112ca9f79b6e40105ce7b670ee` (`v1.0.24`, 2026-11-23) | Apache-2.0 | 官方活跃维护 | **核心采用（精选）** | 提炼 `jetpack-compose-performance`（含 Strong Skipping、Phase Deferral、`Modifier.Node`、`RuntimeShader`、`Path.rewind()`）与 `anr-audit-and-fix` 至 `tingyu-performance`；参考 `android-profiler`、`adaptive`、`edge-to-edge`；排除 `cars/android-for-cars-parked-apps`（官方明确不适用于音频媒体播放应用）、XR/Wear/Glance/Play Billing/AGP 9 升级等无关 skill。 |
| [`openai/plugins` (`plugins/test-android-apps/skills/android-performance`)](https://github.com/openai/plugins) | `981b02c0c44058b595f3b4180002c3ae3c806d40` (2026-11-18) | N/A | **路径已失效/移除** | **未采用（记录失效）** | 实际克隆 `openai/plugins` 主分支后确认 `plugins/test-android-apps/` 目录在当前 `main` 中已不存在。严禁编造其内容，已用官方 `android/skills`、`skydoves/compose-performance-skills` 及 `AmolPardeshi99/android-performance-skills` 替代。 |
| [`skydoves/compose-performance-skills`](https://github.com/skydoves/compose-performance-skills) | `1b32f81724c0d71fe9ef093ca44697f559fdab6e` (2026-06-17) | Apache-2.0 | 社区活跃维护 | **选择性采用（去重）** | 采纳 `Measure → Diagnose → Fix → Verify` 四阶段闭环、Release+R8 测量铁律、Baseline Profile / Macrobenchmark 工作流与 `collectAsStateWithLifecycle()`；与 Google 官方 `jetpack-compose-performance` 重叠部分已去重（Strong Skipping 下 `@Immutable`/`ImmutableList` 取舍以 Google 官方为准）；剔除 HotSwan (`hot-reload/*`) 相关 skill。 |
| [`AmolPardeshi99/android-performance-skills`](https://github.com/AmolPardeshi99/android-performance-skills) | `57617b6b1d5a706144cf1f6c8aba6409b22e97c6` (2026-11-20) | Apache-2.0 | 社区活跃维护 | **选择性采用（去重）** | 采纳 `anr-and-jank-prevention` 与 `memory-leak-prevention` 中的主线程/OOM/内存泄漏对称清理清单（监听注销、Handler/WebView/Bitmap/CoroutineScope 生命周期、"优先删除无用工作而非仅移至后台"）；剔除 Dagger/Hilt、Koin、RxJava、Fragment/ViewBinding 示例。第三方诊断脚本仅作人工参考，未盲目执行。 |
| [`android/performance-samples`](https://github.com/android/performance-samples) | `05c8130adfd2d7e35d4cd25033cb4f89b1008c1f` (2026-10-23) | Apache-2.0 | 官方示例库 | **仅作技术参考** | 严禁合并整仓。在 `docs/development/PERFORMANCE.md` 与 `tingyu-performance` 中引用其 `MacrobenchmarkSample`（`BaselineProfileRule`、`StartupTimingMetric`、`FrameTimingMetric`）、`JankStatsSample` 与 `RecompositionTracing` 模式，供后续按需建设 `:baselineprofile` / `:macrobenchmark` 模块参考。 |
| [`vercel-labs/agent-skills`](https://github.com/vercel-labs/agent-skills) | `5a37a6329fbad3666c3207392a6a7c0110e92efb` (2026-11-20) | MIT（见各 skill `SKILL.md`） | 官方活跃维护 | **强过滤后采用** | 仅提取 `react-best-practices` 中适用于客户端 React 19 / Capacitor WebView 的规则（`rerender-*`、`async-parallel`、`client-passive-event-listeners`、`rendering-content-visibility`、`js-*`）及 `composition-patterns`（避免布尔 props 泛滥、React 19 无 `forwardRef`）。**彻底剔除**所有 `server-*` (RSC/SSR/Server Actions)、Next.js (`next/dynamic` 等)、`deploy-to-vercel`、`vercel-*`、`react-native-skills` 与 `react-view-transitions`；`web-design-guidelines` 不覆盖听屿自有 `TINGYU_DESIGN_SYSTEM.md`。 |
| [`anthropics/skills` (`skills/skill-creator`)](https://github.com/anthropics/skills/tree/main/skills/skill-creator) | `6e83444ffacecd38b93d1be8381967de84a427f6` (2026-12-01) | Apache-2.0 (`LICENSE.txt`) | 官方活跃维护 | **采用为编写方法论** | 采纳渐进式披露（`SKILL.md` 控制精简、按需读取 `references/`）、高命中率 `description` 触发写法、祈使句指令与清晰适用/不适用边界。未直接将通用 `skill-creator` 装入项目日常触发列表以节省上下文。 |
| [`vercel-labs/skills`](https://github.com/vercel-labs/skills) | `e097e34892e30a76539f93a228a84a321321c2f7` (2026-12-02) | MIT | 官方活跃维护 | **采用其跨 AI 目录规范** | 依据 `docs/agents.md` 实测支持的发现路径设计双入口无符号链接方案：`.agents/skills/`（Codex、Antigravity、Cursor、Gemini CLI、GitHub Copilot）+ `.claude/skills/`（Claude Code 薄转发指针）。未引入 `find-skills` 至项目日常触发目录。 |
| [Agent Skills 开放标准](https://agentskills.io/) | 现行规范（2026-12-02 核验） | 开放标准 | 官方规范 | **全面采用** | 所有项目 Skill 严格遵守 `name`（小写字母/数字/连字符，与目录名一致，1–64 字符）、`description`（1–1024 字符）、渐进式披露及可选 `license`/`metadata`/`references/` 结构。 |

---

## 2. 安全、兼容性与去重说明

1. **无自动更新风险**：所有提炼规则均固化在 Git 受控目录 `.agents/skills/` 中，不依赖运行时远程拉取外部 Markdown 或未经审计的第三方 shell 脚本。
2. **Windows 与 Worktree 兼容**：不使用需管理员/开发者模式的 NTFS 符号链接；`.claude/skills/tingyu-*/SKILL.md` 采用同 frontmatter 薄转发指针指向 `.agents/skills/tingyu-*/SKILL.md`，并通过 `.agents/scripts/verify-skills.mjs` 做一致性校验。
3. **存量项目 Skills 保留**：`tingyu-android/skills/` 原有 13 个专项 skill（如 `android-page-ownership`、`frontend-runtime-guardrails`、`codebase-navigation`、`online-song-omni-routing` 等）完整保留并建立索引映射，避免重复造轮子或规则冲突。
