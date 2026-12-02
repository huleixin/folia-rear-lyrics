---
name: tingyu-architecture
description: Guard Tingyu module boundaries, Kotlin Compose vs React WebView ownership, native migration rules, dependency management, playback/business state, lifecycle cleanup, data persistence, component reuse, third-party dependencies, and selective Folia upstream porting. Trigger whenever migrating features between WebView and Compose, adding dependencies, refactoring core state/modules, integrating upstream Folia changes, or changing playback/data architecture.
license: AGPL-3.0
metadata:
  author: tingyu
  version: "1.0.0"
  scope: architecture-and-boundaries
  sources: "tingyu-android/docs/ANDROID-PAGE-OWNERSHIP.md, FOLIA_ANDROID_MERGE_REPORT.md, skills/codebase-navigation, skills/online-song-omni-routing"
---

# tingyu-architecture｜架构保护与开发规范

**保护听屿双渲染器协同、三端/双端工程边界、用户数据兼容性与 AGPL-3.0 开源合规。**

## 适用场景与不适用场景

- **适用**：划分 React WebView 与 Kotlin Compose 职责边界、将 WebView 界面原生化迁移至 Compose、重构跨模块依赖与公共服务、调整播放队列/业务状态持久化、新增第三方依赖及许可证审核、从上游 Folia 选择性合并功能。
- **不适用**：纯视觉微调（用 `tingyu-ui`）、纯性能瓶颈分析（用 `tingyu-performance`）、仅在车机工作区改座舱逻辑（主用 `tingyu-car`）。

## 执行流程

1. **三层定位与边界核查**：先读 `tingyu-android/docs/CODEMAP.md`（符号级用 `rg` 或 `node dev/mcp/ts-code-map/cli.mjs`），核对 [`docs/development/ARCHITECTURE.md`](../../../docs/development/ARCHITECTURE.md) 与 `tingyu-android/docs/ANDROID-PAGE-OWNERSHIP.md`。
2. **确认数据与渲染归属**：
   - React 负责业务数据、路由决策、Omni 在线音乐调用（`src/services/onlineMusic/omni.ts`）、本地状态持久化与向 Compose 下发不可变语义模型；Compose 负责正式页面 UI 绘制。
   - 在线歌曲、搜索、播放、歌词、歌单、账号一律经 `omni.ts`；新增配置项须遵循 `settings-feature-integration`（视觉入导入导出，功能入命令面板）。
3. **上游合并与依赖审查**：
   - 上游 Folia 合并必须按文件/按特征选择性移植（参照 `FOLIA_ANDROID_MERGE_REPORT.md`），先审计对等机制是否已存在，保留听屿原生导航、Media3、背屏与品牌启动实现。
   - 引入第三方库前必须核查其许可证与 AGPL-3.0 兼容性（禁止引入无许可证或非商用限制代码，如 `CC BY-NC`）及与当前 Kotlin 2.3.10 / Compose 1.10.3 / Capacitor 8 的兼容性。
4. **门禁验证**：运行 `npm run typecheck`、`npm run check:android-ui`、`npm run codemap:check` 及相关单测。

## 必须遵守的规则

- **单一正式 UI 原则**：Android 正式页面只有一个渲染权威实现，旧 React DOM 分支必须挂在 `NATIVE_FIRST` 编译期门控上；接管失败展示 `NativePageFallbackPanel`，禁止静默回退。
- **根因优先**：优先定位并解决结构性根因，不允许层层叠加临时补丁或硬编码特判掩盖契约不一致。
- **数据兼容**：升级或重构必须保证现有用户设置、歌单、自建歌单、播放历史、本地音频索引与缓存结构向后兼容（必要时提供幂等迁移）。
- **保留注释与许可证**：严禁擅自删除或翻译 `@note` 注释；新增/引用开源代码必须保留必要许可证与 `THIRD-PARTY-NOTICES.md` 声明。

## 禁止事项

- **禁止**未经开发者明确授权的大规模重构或擅自改变产品定位与既有模块分工。
- **禁止**将已完成 Compose 原生化的页面或模块无理由迁回 WebView（例如将 `!NATIVE_FIRST` 改成运行时可变标志）。
- **禁止**在仓库内重复造轮子（新增前先查 `tingyu-android/skills/reuse-project-utilities/SKILL.md`）。
- **禁止**盲目覆盖听屿现有代码以整仓合并上游 Folia（`Folia-rust` / `Folia Desktop` 等）。
- **禁止**让 `provider` 差异硬编码泄漏到 UI 行组件（必须经能力对象 `capabilities` 表达）。

## 验收要求

- `npm run typecheck`、`npm run check:android-ui` 必须通过；若变更白名单绘制面，须同步更新 `docs/ANDROID-PAGE-OWNERSHIP.md` §3 与 `dev/build/androidWebUiOwnership.json`。
- 若修改了公共接口或数据持久化格式，必须附带对应迁移/兼容性单测。

## 真实源码位置与检索入口

- 页面归属与门控：`tingyu-android/docs/ANDROID-PAGE-OWNERSHIP.md`、`dev/build/androidWebUiOwnership.json`、`test/unit/architecture/androidPageOwnership.test.ts`
- 在线音乐与播放内核：`src/services/onlineMusic/omni.ts`、`src/services/nativeShellRouting.ts`、`src/services/nativeQueueSupervisor.ts`、`android/.../FoliaPlaybackService.java`、`playback/NativeAudioEngine.java`、`resolver/*`
- 数据持久化：`src/services/appDatabase.ts`、`src/stores/*`、`android/.../playback/PlaybackSessionPersistence.java`

## 关联参考与开源来源

- `docs/development/ARCHITECTURE.md`、`tingyu-android/docs/CODEMAP.md`、`tingyu-android/FOLIA_ANDROID_MERGE_REPORT.md`
- 既有协同 skills：`tingyu-android/skills/android-page-ownership/SKILL.md`、`codebase-navigation/SKILL.md`、`file-modularization/SKILL.md`、`online-song-omni-routing/SKILL.md`、`reuse-project-utilities/SKILL.md`、`settings-feature-integration/SKILL.md`
- 开源参考：`vercel-labs/agent-skills/skills/composition-patterns` @ `5a37a63` (MIT，仅采纳客户端 React 19 组合模式与避免布尔 props 泛滥，剔除 SSR/Next.js)
