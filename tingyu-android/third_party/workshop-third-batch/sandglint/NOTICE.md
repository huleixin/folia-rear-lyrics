# 流麻闪粉（Sandglint）· 听屿独立同风格实现

## 源码与许可

本版本由听屿独立编写，作为同风格方案内测，并非原模组的逐像素移植或其原始版本的商业再分发。

- 参考作品：Folia 市场社区模组 Sandglint 1.4.1，furry-maimai-fork，https://github.com/furry-maimai-fork/zilux2-folia ，固定参考提交 `1e4e8d84a0eb7acb4b99fb6afc7a11b033f98561`，路径 `mods/sandglint`。作品说明及公开预览用于观感参考，未引入预览图进应用或测试资源。
- 上游 Zilux2 1.4.0：KaFuuChino2006，https://github.com/KaFuuChino2006/Zilux2 ，提交 `68af644`。其仓库代码为 AGPL 许可，但所含流麻 shader 源码中引用第三方 Tonny Espeset 的 Diamond Dust Mk II（Shadertoy 7Xy3WW），未获得独立、明确的商业再分发授权证据。本实现未读取并移植其 shader，也不使用其 shader、着色器派生代码、字库、图片、歌曲、原版资源或原版运行时。
- 本实现包含全新原创 GLSL 和 JS，采用 AGPL-3.0-only（同听屿仓库对应源码分发义务）。独立源文件在 `src/components/visualizer/workshop/thirdBatch/upstream/sandglint`，构建脚本将固定本地代码编译进宿主，不远程执行资源。此前版本真实包通过已有签名、授权、兼容性机制获取仅数据配置。
- 参数名称和合理区间参考公开功能信息。本版本实现 54 项有效设置（含透明背景），不虚设原版 60 项功能。未引入的设定包括：独立字体/字重（服从宿主字体）、自由拖动视角及触控灵敏度、原版部分镜头细参数。不承诺与原版完整设置或参数数值效果一一等价。

## 核心实现

- 两张有界 RGBA8 GPU 颜料纹理，解析速度场，按歌词时钟反向采样／平流，固定步长细分其增量，新曲目、较大 Seek、尺寸变化时重置；不依赖浮点扩展或任何网络素材。
- 全屏光学 pass 独立微面片分布、变化法线与反射光束、细/粗粒径、颜料染色、视角、焦点景深与音频能量输入。透明模式保留闪粉，不填充场景底色。高低画质切换使用同一算法，按宿主 DPR 和像素预算调整。
- 安全区只作用于独立歌词画布；整屏 GPU 背景绝不套用歌词 safe area。在前屏、背屏和超紧凑尺寸保持背景完整。歌词逐字时间、过渡、关键词着色、宿主字体字重、封面取色均从宿主读取，异常长句折行、间奏保留最近有效歌词。无独立 RAF 或持续后台任务。
- GPU 暂不可用时清晰标记为差异化 Canvas2D 降级（真实低成本光点和颜料场，不宣称等价）。WebGL 资源、订阅、异步封面层卸载时均释放；实际手机三种背屏运行和热/功耗仍须真机验证。

## 验证

可运行 `node src/components/visualizer/workshop/thirdBatch/upstream/sandglint/tests/render.mjs <输出目录>`，使用 Chromium 本地合成文字与数值音频，不访问第三方网站；输出 9 时间点的截图、真实像素检测及报告。测试不涉及真实音频作品。

补充测试：`node src/components/visualizer/workshop/thirdBatch/upstream/sandglint/tests/render.mjs <输出目录> --motion` 比较同一时间轴两组 60 步连续平流（音频能量 0/1）、宿主合成封面取色、透明 alpha、重复暂停帧以及 WebGL context-lost 事件时的可读降级。`node --test src/components/visualizer/workshop/thirdBatch/upstream/sandglint/tests/math.mjs` 核对参数、Unicode 时序、长间奏、相机和配色。
