# 舞台工坊第三批：六套原版固定渲染适配

本批已授权实现巨幕、话语、动感波光、跳一跳、摘星和 Cocteau Dreams。用户后续提出烟雨江南和暗房显影并要求直接移植；其来源 `furry-maimai-fork/lizi-mods` 明示上游未声明许可证，尚未取得可用于复制和分发的授权，因此这两套没有复制或伪装为已接入，也没有用独立仿写替代直接移植要求。

## 契约与原版来源

六套资源使用独立 ID，版本为 1.0.0 (1)，要求手机版 host 610+。158 项有限设置来自所审查原版的 schema；远程包始终只有 `manifest.json` 与 `stage.json`。固定渲染器随 APK 和匹配主题内置，不动态安装代码，不提供上游命令、文件授权、存储或播放器写接口。话语的任意头像 URL、头像文本输入没有进入远程协议，shapePool 使用固定审核值。

| ID | 原版版本 | 上游许可 |
| --- | --- | --- |
| ext:tingyu.cinerama | 1.0.1 | AGPL-3.0 |
| ext:tingyu.huayu | 1.3.19 | AGPL-3.0-only |
| ext:tingyu.wave-light | 1.6.0 | MIT |
| ext:tingyu.visualizer-jump | 1.3.0 | AGPL-3.0 |
| ext:tingyu.zhaixing | 1.0.0 | AGPL-3.0-only，Three.js MIT |
| ext:tingyu.cocteau-dreams | 1.0.2 | MIT |

精确上游地址、提交和市场快照固定在 `shared/workshopThirdBatch.mjs`。审查的原始源码和许可位于 `third_party/workshop-third-batch/<slug>/original`，额外的 Zilux2 摘星依赖固定于 v1.3.18 的 `80a23c4b3fe0e8659d929dded66a35d7c9789018`，在 `upstream-supplement` 中保留。巨幕和跳一跳的 AGPL 许可证分别从各自原始 CNB 提交根目录取得。

## 宿主适配

`dev/build/buildWorkshopThirdBatchEngines.mjs` 首先从提供的 TypeScript 源码重建话语和摘星，再把六套本地 ESM 源码编成每次挂载独立的闭包工厂。主屏、预览、Shizuku 背屏与 LSP 固定默认渲染器不共享播放器或字体全局状态。字体、字重、歌词、时间和真实音频只取自宿主。未提供音频时不生成替代节拍；未携带演示歌曲、歌词、预览图、字体或外部素材。

动感波光原生 rAF、CSS 入场动画和定时统计统一接入宿主时钟；暂停停帧，隐藏停止调度。Canvas 延迟 resize 清空位图时只补绘一次。话语补充深色背景下线条歌词的对比度。正背屏参数仍使用既有独立存储，背屏内容使用相机/时钟安全区域。原版的任意图片选择、点播待播列表、输入聊天消息和导出命令没有获得新的本机能力。

## 构建与验证

1. `node dev/build/buildWorkshopThirdBatchEngines.mjs` 重建全部静态渲染代码。
2. `npx vite build --config dev/build/viteWorkshopThirdBatch.config.ts` 构建隔离的真实渲染入口；输出至本机任务目录。
3. 用本地静态服务器在 127.0.0.1:4183 提供构建目录，运行 `node dev/build/verifyWorkshopThirdBatch.mjs <证据目录>`。仅使用静默合成排版文本，禁止外网请求。逐套检查手机竖屏、背屏和缩略图、正反向 seek、暂停像素稳定和禁用后停止渲染，并输出真正截图与 320×200 WebP。再运行 `node dev/build/verifyWorkshopThirdBatchEdges.mjs <边界证据目录>`，检查无歌词和关闭文字时首帧就绪、暂停稳定及歌曲信息的背屏安全区。
4. `node dev/build/buildWorkshopThirdBatch.mjs --source-commit <不可变渲染提交> --preview-dir <实际预览目录> --out <产物目录>` 构建确定性数据包与哈希回执。`--fixture` 只用于本地验证，回执明确为不可发布。

610+ 使用独立 stable-v3 目录，3000000000 起的签名序号及新本地账本；旧 stable-v2 目录和票据不暴露或下载新增固定渲染器。迁移只读旧账本并保留原安装记录。服务端沿用 stable-v2 的独立项目暂存、预览、审核激活、精确版本撤销及统一付费 Pro 下载校验；旧八套的 ZIP、签名目录、参数版本和收费权益保持既有语义。新增 compiled 资源只接受这六个内置 ID、准确版本/设置/renderer 和 host 610+。所有远程操作均独立于本地构建；没有因本次开发自动发布或激活生产目录。

自动化覆盖资源包与恶意能力变更拒绝、JS/Android 参数与版本边界、旧舞台投影、下载与撤销。物理小米背屏、具体 ROM、低性能真机功耗和国内网络体验仍须真机验收；浏览器软件渲染的结果不作为物理屏幕或真机帧率结论。

## 2.0.53 背屏布局修正

六套引擎的绘制面恢复完整物理视口，`safeArea` 仅约束阅读内容。LSP 固定入口使用原有时钟和底部避让；宿主传入的相机偏移只计算一次。巨幕的排字容器、波光的文字层、话语的聊天 UI、跳一跳的文字裁切、摘星的文字投影和 Cocteau 的文字合成分别消费阅读矩形，背景特效保留完整画面。话语同时修复输入条提前恢复外层 Canvas 状态的问题。

`node dev/build/verifyWorkshopThirdBatchLsp.mjs <证据目录>` 通过真实 `FixedThirdBatch` 入口检查六套的全幅绘制、LSP 阅读边界、长句、无歌词、关闭文字、暂停稳定和正反向 seek。可附加舞台 slug 只复核受影响引擎。配套主题 1.2.34 的最低宿主为 2.0.53（612），准确构建三元组分别在本机主题回执和原生投影中绑定；不重写已发布数据包的参数版本或 ZIP 哈希。

## 2.0.54 连续播放及小视口修正

适配层保持等价主题快照的对象身份，避免巨幕每帧销毁已编译文字层；歌词文档在同一首歌内晚到或修订时刷新引擎，等价状态刷新保留实例。根透明度转场使用从创建时起的歌词时钟，避免换句时整层透明度归零。宿主字体服务消费原始主题，防止把完整 CSS 字体列表再次转义为单个字体名。

话语前景在紧凑设计坐标内排版，完整背景仍按物理视口绘制；等价 resize 不再清空位图。线条消息支持 rgb() 深色背景的可读色，输入条在自己的浅底上保持深色文字，字体倍率与宿主设置同步。跳一跳的格子遵守原版解算的取景预算，不再用桌面 26px 下限覆盖小背屏的解；译文按实际背景保持可读对比度。

话语的组合字号还受当前阅读视口的宽高预算约束，给标题、输入条和多行消息留出空间，避免全局大字号将小背屏的阅读区挤空。

`node dev/build/verifyWorkshopThirdBatchMotion.mjs <证据目录>` 使用静默合成文本、手动权威时钟和真实原始引擎，在正屏393×852、LSP306×185、LSP765×462三个布局逐帧检查歌词晚到、等价状态刷新和换句，并输出9组共945张连续帧及HTML索引。另检查深浅主题与字体变化。浏览器证据不替代小米实体背屏呈现。

## 浅底可读性与巨幕交叉丝带的独立背屏构图

Cocteau Dreams 的透明合成在浅底上使用高对比文字，并以字形覆盖率而非颜色亮度计算文字透明度，保留背景粒子、材质和色彩。WebGL2 不可用时，DOM/Canvas 后备路径采用同一可读色，并按实际 DOM 文字表面报告就绪。

巨幕的 `ribbon-collage` 交叉丝带效果使用完整背屏容器与对应尺寸解算。带外框的排版将四边环形字框和上下滚动字带铺在完整物理背屏，中间主要字幕单独使用既有相机、时钟与底部避让阅读区；外框与字幕分别读取全屏和阅读区尺寸，仍由同一行槽位及原转场时钟驱动。正屏构图不变。

`node dev/build/verifyWorkshopSurfaceContrast.mjs <证据目录>` 检查正常/接近白字白底/深底、WebGL 与后备路径，以及交叉丝带全幅、其他排版的安全区和正屏保持原构图。连续帧脚本可追加 `cinerama` 仅验证受影响的巨幕。

`node dev/build/verifyCineramaRearFurniture.mjs <证据目录>` 检查四边框/上下字带在正屏和两种背屏尺寸的真实几何、字幕避让区、等价快照不重建、转场不缩放外框且不叠加两圈文字，以及暂停像素稳定、seek和resize。交叉丝带仍由独立全幅宿主绘制，不受外框拆分影响。

本地可交付数据 ZIP 固定至渲染源码提交 `233a4700cab73352fa535506f9ed69e585c764b1`；六个实际 ZIP 同时保存在 Android 测试资源中，用于经过仓库安装、LSP 精确哈希筛选、Pro 权益变化、撤销和重新打包拒绝的完整测试。LSP 默认渲染只接受对应版本与 ZIP 哈希，主屏和 Shizuku 仍使用既有可调参数路径。


## 2.0.59 (618) private-beta v4 / theme 1.2.39

Six opt-in fixed renderer resources (letterpress, stellar-stub, sandglint, lizi-665-color-gazette, lizi-663-spring-verse, lizi-664-deep-specimen) use host ABI2 and exact min host 618. The Letterpress adaptation retains the AGPL source and modified source. Stellar Stub retains the licensed generic program but uses independent neutral scenes; unsupported third-party game material and desktop-only manual timeline controls are excluded. Sandglint and the three LIZI-inspired painters are separately implemented same-style alternatives, not exact upstream imports; restricted source/assets are excluded. See individual NOTICE files under public/licenses/workshop/ and the corresponding preferred source.

The v4 private catalogue combines the original 14 stable-v3 signed entries without modifying their original package URLs or entitlement path. Its six additions are released as an atomic immutable set in the separately bound isolated service; the legacy beta global catalogue state is never changed by v4. Every new package requires the current release-scoped beta credential plus separate fresh Beta and paid-full-Pro proofs of possession, independently verified by the fixed official beta verify and Pro status endpoints. The beta authenticated device hash must match the signed release grant, and both signed requests agree on the exact grant digest, package, version and Pro installation. This denies a stolen bearer paired with another proof; distinct authorized keyholders who actively cooperate are not a physical-device attestation. Raw credentials and responses are never logged or persisted by the isolated service. Nothing changes on the stable service or production authorization service. No executable payload is downloaded. The private catalogue contains only reviewed manifest settings and previews. LSP retains fixed-default exact pins; Shizuku/Theme support bounded settings.

Build the six source-linked resource ZIPs using node dev/build/buildWorkshopThirdBatch.mjs --fourth --source-commit <reviewed-commit> --preview-dir <real-preview-directory> --out <candidate-directory> after final renderer source freeze. The original 14 are not rebuilt or uploaded. Theme 1.2.39 and its corresponding source use the same reviewed renderer inputs, scoped only to this private-beta release. Physical rear-display and real mainland paid-user download acceptance are not inferred from browser tests.
