# 跃字 · Kinetic Type · 听屿原创实现

灵感参考：弹簧诗行（LIZI）。以下来源和许可记录保留原作者信息。

不是 LIZI 原版移植，不声称逐帧或像素级一致。独立使用听屿已审阅宿主契约、Canvas 2D、媒体时钟和程序绘制。本目录未复制 LIZI stage.mjs、bridge.mjs、预览图、字体或 Shader。

参考主题/能力来源：LIZI / liziair 形态 663，原作者 woshi32s；非营利 Folia 适配者 furry-maimai-fork。参考来源 [Folium v1.0.0 上架条目](https://github.com/furry-maimai-fork/lizi-mods/tree/80d2dd5bdd47ddc17e34f97917b9a7512c1039e6/lizi-663-spring-verse)，其 [许可说明](https://github.com/furry-maimai-fork/lizi-mods/blob/80d2dd5bdd47ddc17e34f97917b9a7512c1039e6/README.md#%E8%AE%B8%E5%8F%AF) 明确 Folium 桥接的 AGPL 标记并不解除 LIZI 原版的非营利用途限制（liziair 原 package 字段曾写 MIT，但 README 限制非营利）；作者特许为 Folia 模组及官方市场，不扩张至听屿 Pro。此处只引用功能事实与视觉概念，重新设计原创结构、算法与画面。没有第三方授权的暗示。

## 实现

解析式阻尼弹簧逐字响应、巨大当前唱词焦点与前后小字错落悬浮、移动柔亮流色和轻网格、可选底部双层液态波、完整小行轨迹和字幕。与参考的区别：原创字距、字重、排版、弹簧时序、渐变背景和画面层级；非同一实现。

共同支持：物理画布完整覆盖、歌词/字形独立限制在真实正背屏安全区、真实逐字时间、缺逐字时间按行进度、译文/罗马音、主题字体、单曲时间轴决定动画、暂停冻结、任意 seek 后计算对应状态、歌词文档变化刷新、隐藏暂停随宿主、退出释放。透明背景保留舞台主体，任意外部图片 URL 设置未开放，使用现有宿主背景/实际当前歌曲封面。设置是编译期固定白名单，包不携带可执行代码。

源文件 AGPL-3.0-or-later，参见 LICENSE。共用基础时钟与 Canvas 工具位于同批次 lizi-663-spring-verse/runtime.mjs。

未经真实真机验证不能宣称背屏全部系统路径通过。对照图为合法公开静态参考与自研同一合成时间轴帧，非原版逐帧复现。

## 2026-12-28 visual-reference correction
This independent renderer was rewritten after examining the supplied silent visual frames at 0.25 s intervals. Each sentence has one stable editorial layout: a full large type line or a small context/major phrase/small continuation arrangement. The major phrase is chosen from actual segmented lyric words and timing, not an arbitrary current character. Timed graphemes resolve from a very soft ghost to crisp type and settle via an analytic damped spring. Completed characters stay anchored, with a short hold and controlled outgoing trace; the next line moves to a different precomputed anchor. Layout fits and clips to the host's safe reading area. No generated backdrop, grids, particles, decorative wave, extra whole-line trace, or independent audio pipeline. The host's independent background is always allowed to remain visible. bg toggles text transition ghosts; dim controls ghost opacity; liquid is optional subtle elastic floating of newly forming glyphs, not an invented background wave. Existing font, opacity, stiffness, damping, staggering and micro-glow settings remain operative. The supplied clip's lyrics/recorded audio are not used in implementation or test fixtures.
