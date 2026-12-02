# 听屿 (Tingyu) 跨 AI 共享任务与技术债追踪 (`TASKS.md`)

> 本清单仅记录经源码/文档/交接记录核实的长期技术债与后续阶段任务，不包含臆测功能或未验证结论。

---

## 1. 工程与 Git 收尾任务

- [ ] **手机主工作区改动审查与分模块提交**：`D:\tingyu\source\tingyu-repo` 当前存在 554 项未提交业务修改与新增文件（含 `1.5.229` 权益/AI 配色/自建歌单/Apple Music/LX QuickJS 隔离等），需由开发者确认节点后按模块清理 `.release-work` 临时产物并分批提交。
- [ ] **跨 AI 客户端实机首跑验证**：在已安装的 Codex、Claude Code 客户端中打开 `D:\tingyu\source\tingyu-repo` 实机验证自动发现与触发（本机命令行当前无 `codex` / `claude` 二进制，当前状态标记为「待实机验证」）。

---

## 2. 性能优化下一阶段（优先级队列）

- [ ] **P0 · 建立真机可量化基准与 Baseline Profiles**：在真机（含低端机）采集冷启动、首页/歌单/设置滚动及播放器展开/收起基线（`FrameWindowStats` + `Perfetto` + `dumpsys gfxinfo`）；评估引入 `:baselineprofile` / `:macrobenchmark`（参考 `android/performance-samples`）并验证 R8 规则边界。
- [ ] **P1 · 冷启动与首屏 JS / 类初始化瘦身**：排查 `Application.onCreate`、`MainActivity.onCreate` 主线程首次初始化，进一步缩减 React 启动同步 chunk 与设置隐藏语义捕获开销。
- [ ] **P1 · Compose 热点重组与长列表优化**：针对 `MediaDetail`、`NativeSearchPage`、`NativeHomePage` 核查 Lazy 列表 `key`/`contentType`、lambda 延迟读取及图片解码缓存。
- [ ] **P2 · 动态背景、毛玻璃与低性能设备分级**：结合实测帧耗时为不同算力手机及车机建立清晰的渲染质量分级（`TopGlassBar` 模糊、粒子/舞台分辨率），确保音频播放与逐字歌词优先级最高。
- [ ] **P2 · 长时播放内存泄漏与资源释放审计**：排查 `FoliaPlaybackService`、WebView 舞台、纹理池、协程作用域与监听器清理对称性。

---

## 3. 已知测试基础设施与历史债务

- [ ] `tingyu-android/test/unit/theme/interfaceRegistry.test.ts`：`mobileLibrary.css` 与 `mobileRecommendations.css` 存在 2 项既有声明哈希不匹配（记录于根目录 `HANDOFF.md`）。
- [ ] `tingyu-android/test/component/collectionMorph.spec.ts`：11 项测试引用已移除的旧 `collectionMorph` 探针（记录于 `TINGYU_PERFORMANCE_AUDIT.md`）。
- [ ] `tingyu-android/test/unit/command-palette/commandRegistryContract.test.ts`：需 `--environment jsdom` 运行，因 `useLibraryStore.ts` 顶层读取 `localStorage`。
- [ ] **车机端 (`D:\tingyu-drive`)**：Snapdragon 6155 实车 GPU 兼容性、驻车信号接入、在线 Omni 受控最小桥接及 iCAR 03 实车路测待推进（详见 `D:\tingyu-drive\DRIVE_PROGRESS.md`）。
