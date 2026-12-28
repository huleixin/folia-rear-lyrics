# 深渊标本 · 听屿原创同风格实现

不是 LIZI 原版移植，不声称逐帧或像素级一致。独立使用听屿已审阅宿主契约、Canvas 2D、媒体时钟和程序绘制。本目录未复制 LIZI stage.mjs、bridge.mjs、预览图、字体或 Shader。

参考主题/能力来源：LIZI / liziair 形态 664，原作者 woshi32s；非营利 Folia 适配者 furry-maimai-fork。参考来源 [Folium v1.0.0 上架条目](https://github.com/furry-maimai-fork/lizi-mods/tree/80d2dd5bdd47ddc17e34f97917b9a7512c1039e6/lizi-664-deep-specimen)，其 [许可说明](https://github.com/furry-maimai-fork/lizi-mods/blob/80d2dd5bdd47ddc17e34f97917b9a7512c1039e6/README.md#%E8%AE%B8%E5%8F%AF) 明确 Folium 桥接的 AGPL 标记并不解除 LIZI 原版的非营利用途限制（liziair 原 package 字段曾写 MIT，但 README 限制非营利）；作者特许为 Folia 模组及官方市场，不扩张至听屿 Pro。此处只引用功能事实与视觉概念，重新设计原创结构、算法与画面。没有第三方授权的暗示。

## 实现

稀疏彩光 HUD、微型定位仪中数学闭合轮廓与切片透视的矿物标本、实际歌曲封面切片（不可用时生成程序标本）、影像模式、扫描线、尘粒、注册框、可调运镜及独立纵向唱词条。与参考区别：原创程序标本和安全区纵向歌词条、微型扫描层与现代档案构图。

共同支持：物理画布完整覆盖、歌词/字形独立限制在真实正背屏安全区、真实逐字时间、缺逐字时间按行进度、译文/罗马音、主题字体、单曲时间轴决定动画、暂停冻结、任意 seek 后计算对应状态、歌词文档变化刷新、隐藏暂停随宿主、退出释放。透明背景保留舞台主体，任意外部图片 URL 设置未开放，使用现有宿主背景/实际当前歌曲封面。设置是编译期固定白名单，包不携带可执行代码。

源文件 AGPL-3.0-or-later，参见 LICENSE。共用基础时钟与 Canvas 工具位于同批次 lizi-663-spring-verse/runtime.mjs。

未经真实真机验证不能宣称背屏全部系统路径通过。对照图为合法公开静态参考与自研同一合成时间轴帧，非原版逐帧复现。
