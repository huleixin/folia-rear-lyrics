# 深潜 · Deep Scan · 听屿原创实现

灵感参考：深渊标本（LIZI）。以下来源和许可记录保留原作者信息。

不是 LIZI 原版移植，不声称逐帧或像素级一致。独立使用听屿已审阅宿主契约、Canvas 2D、媒体时钟和程序绘制。本目录未复制 LIZI stage.mjs、bridge.mjs、预览图、字体或 Shader。

参考主题/能力来源：LIZI / liziair 形态 664，原作者 woshi32s；非营利 Folia 适配者 furry-maimai-fork。参考来源 [Folium v1.0.0 上架条目](https://github.com/furry-maimai-fork/lizi-mods/tree/80d2dd5bdd47ddc17e34f97917b9a7512c1039e6/lizi-664-deep-specimen)，其 [许可说明](https://github.com/furry-maimai-fork/lizi-mods/blob/80d2dd5bdd47ddc17e34f97917b9a7512c1039e6/README.md#%E8%AE%B8%E5%8F%AF) 明确 Folium 桥接的 AGPL 标记并不解除 LIZI 原版的非营利用途限制（liziair 原 package 字段曾写 MIT，但 README 限制非营利）；作者特许为 Folia 模组及官方市场，不扩张至听屿 Pro。此处只引用功能事实与视觉概念，重新设计原创结构、算法与画面。没有第三方授权的暗示。

## 实现（12 月 28 日对照录像纠偏）

实际参考为开发者提供的 1064×694、20fps、41.5 秒录像。以 0.25 秒采样与 1 秒接触片核实：左侧小型白底反字条、左右交替竖排薄框、中央跨幅大字、左下框内疏字距，共四种按歌词行变化的布局；逐字符实际时序填色、换句短暂衔接。独立宿主隐现背景不属于深渊标本，**不重绘该背景**。深渊仅在物理画布上叠透明薄格线、微尘、扫描线，标题/HUD、档案状态与歌词限制在正背屏读取安全区。有宿主背景或透明请求时不填充底色；仅独立无宿主背景时使用现有主题底色。

实际当前歌曲封面成功解码和像素读回后才计算小型亮度、边缘梯度和密度切片，并标记 COVER SAMPLE；缺封面、读取中或访问失败时分别明确标记，不生成假标本冒充封面。程序样本仅在主体设置明确选为程序样本时绘制。封面回调受请求身份和生命周期约束，失败/切歌不能乘虚刷新旧样本。成像模式（透视、负片、网点、轮廓）、切片数量、框线密度、尘粒、取色、运镜与微震均有实际作用。

独立背景与字幕读取区域分开，保留真实逐字时序、暂停冻结、Seek、间奏持有最近有效行，读区长句必要时换行不截字，缩小背屏时采用专用字号和省略非必要 HUD。无有版权歌曲/录音/参考视频像素进代码。源文件 AGPL-3.0-or-later（参见 LICENSE）；所复用的听屿已审阅基础时钟与 Canvas 工具位于同批次 lizi-663-spring-verse/runtime.mjs。

验证可执行 `node src/components/visualizer/workshop/thirdBatch/upstream/lizi-664-deep-specimen/tests/visual.mjs <输出目录>`；同分辨率静默实际渲染录像加 `--video`，仅使用原创合成歌词、数值音频与独立模拟暖色宿主背景。未宣称原版授权、原版逐像素一致或真实背屏已验收；真机验证仍需进行。

### Second time-axis verification
The independently authored scanner moves downward across the upper half, one cycle every 3.2 seconds. Lyric layouts remain anchored rather than sliding; adjacent readings briefly crossfade at line boundaries. The archive status stays centered on large displays (compact center lyrics receive extra clearance). Previous-line HUD remains separate from the host translation fallback. The synthetic test fixture can run a matched timing-only sequence with fresh text, no music or original assets. Reference source indexing/cover was not demonstrably successful, so the renderer tests real cover data, unavailable, absent and explicit program sample separately. No claim of pixel-identical rendering or physical-device acceptance is made.
