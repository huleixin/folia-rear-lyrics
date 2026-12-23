# 换景 Scene Shift

Folia / Folium 的「换景」歌词样式，把 **Cloudy 律动「换景」的复古纸感组**搬进了 Folia：一首歌被切成段落，每段在**横线纸、线场、剪报拼贴**三套纸景之间换景；一句歌词再切成几镜，字词唱到时逐个落进画面。整套规划与绘制都从 Cloudy 的 Go 源码移植为 Canvas 2D，不是事后仿写。

![换景：剪报拼贴](preview.jpg)

| 横线纸 | 线场 |
| --- | --- |
| ![横线纸](preview-note.jpg) | ![线场](preview-strands.jpg) |

![透明背景：只留字句与拼贴，露出 Folia 自己的背景](preview-transparent.jpg)

- 模组 id：`huanjing`
- 版本：`1.0.0`
- 作者：furry-maimai-fork
- 上游：Cloudy 1.5.2（commit `16a8a44`，2026-12-16）的 `internal/app/stage_scene*.go`、`internal/scene/*.go` 与 `internal/lyrics` 的计时规则
- 权限：无。纯渲染端：没有 `main` 入口，不读写宿主存储，不请求额外网络。只有绘制拍立得 / 半调照片时用 Folia 已经给出的封面地址（和宿主显示封面同一条 URL）；取不到时画内置的夜色山丘。
- 依赖：Folium 1，Folia `>=0.8.0`。
- 界面语言：`zh-CN` / `zh-TW` / `en` / `in` / `vi`。样式名、设置分组、字段、选项、说明、按钮和错误提示全部随 Folia 语言切换。`mod.json` 的 `name` / `description` 是 Folium 1 的单语言字段，模组列表那一行仍为中文。

## 效果

### 一句话如何变成几镜

- 歌词按 Cloudy `internal/scene/sections.go` 的规则切段：第一句起至少 16 秒可切一段，距结尾不足 10 秒不再切。重复出现的歌词行算副歌；没有响度数据时，Cloudy 的歌词保底规则生效：**副歌响、开头静、其余中**。
- 每段先有一镜没有字的 bridge，提前换景、倒数或留白；一句歌词再按词数、中日韩文字宽度切成 1–3 镜，镜头都有自己的推拉、流向、倾斜和主词。
- 镜子按 `sceneEntries` 的入场式落字：横线纸用打字机 / 墨迹 / 方框，线场用墨迹 / 剖开 / 飞散，剪报用重拍 / 剖开 / 飞散。主词会弹一下，唱到的词会按时间放大、漂开或换色。
- 换景按段落角色选择布景：静 → 横线纸，中 → 线场，响 → 剪报拼贴。也可以固定一种、三种轮换。只有布景真的换了才做转场：斜切、抽离、百叶或故障（随段转场取自 Cloudy 复古纸感组的 `wipe / pull / wipe / blinds` 次序）。

### 三套复古纸景

| 布景 | 画面 |
| --- | --- |
| **横线纸** | 横线、装订孔、红色页边一起连续滚动；暖色侧光扫过，纸纤维、复印机尘点和暗角压在上面。胶带、订书针、红笔圈画 / 对勾 / 波浪线、咖啡渍、回形针、修正带、手绘涂鸦、段落页码和折起的页角都会按唱到的时机出现。 |
| **线场** | 十条线束穿过纸面，其中两条红线带叉形记号；镜头切过时在线条后面铺开一块墨色大面板，线束在墨里留下浅色压印。红线穿过图钉连起词句，旁边是拍立得、黄色便签和纸背压出的浅色大字。 |
| **剪报拼贴** | 报纸整页缓慢滚动；五片撕口小纸片沿弧线落到纸上，叠在页面的报纸、半调照片、邮票与邮戳上。主词用从不同纸上剪下来的字拼成（赎金信式），唱到时盖下「已刊」红章。墨色撕纸面板从字后压过。 |

纸面、笔迹、胶带、墨块和照片的互相叠压都来自上游的分层；文字落在面板上时，会按面板的位置再画一遍反色字，并在面板边缘被裁切。

### 跟着 Folia 走

- 歌词时钟用 `ctx.lyricTime`（已经含用户歌词偏移）。拖进度条时画面跟着歌词时间跳转；暂停时歌词时钟停住，画面也停在原地，不额外走 wall clock。
- 字体与字重都跟随宿主：家族用 `folium.theme.resolveFontStack(theme)`，字重用 `folium.theme.resolveFontWeight(theme, 800)`（默认主题给 500 就是 500，衬线主题也用它自己的 Georgia / SimSun 栈）；字号同时服从 Folia 的 `lyricsFontScale` 和模组的「歌词大小」。
- 关键词着色跟随宿主的 `theme.wordColors`：用 `folium.lyrics.resolveWordColor(..., { cjkMatchMode: 'bidirectional-contains' })` 判定每个词，**唱到**命中的词改用关键词色（没唱到时仍是纸面墨色）；落在深色墨块 / 胶带上的反色字会把关键词色向纸白提亮 30%；剪报的剪字主词也保留关键词色；没有关键词时保持 Cloudy 原配色。换主题或关键词表变化会清掉判定缓存。
- 主题的 `accentColor` 决定纸面小物的点缀色（与 Cloudy 从封面取强调色再限饱和度同一公式）；「朱砂强调色」单独控制主词、批注、胶带与拼贴。
- 译文交给宿主副字幕（`hostLayers.subtitles: true`），显示内容与 Folia 的「译文 / 罗马音 / 不显示」设置一致；`display.showText` 为假时只画布景、不画歌词。
- 静态预览（`ctx.staticMode`）只用选中行后段的一帧，按 `still` 画出无动画的定格；`prefers-reduced-motion: reduce` 时布景停住、入场退化为淡入。
- 透明背景（默认关，或 `ctx.getSurface().transparent` 为真的 OBS / 透明导出）：清空画布，不画不透明的纸面、报纸、底纹、暗角、折角和墨色大面板，只保留字句、拼贴小物与手写批注；深色墨字加一圈纸色柔边，在任意宿主背景上仍读得清。
- 换景会随 `ctx.onChange` 响应换主题、改设置、改字体、改显示设置、改封面；`ctx.onFrame` 与 `ctx.onLyricTime` 共用同一个去重的时间；卸载时停掉所有监听、断开封面加载并移除 DOM。

## 设置（14 项）

**「透明背景」单独置顶**在标题下面（所有页签都看得到，不用去「纸面」里找）；其余 13 项分「换景 / 歌词 / 纸面」三页。独立的分组 `透明背景` 也排在宿主自动表单的最前面。每个值都会被 Folia 存进模组设置，并随视觉配置导入、导出、进入导出窗口；不用自绘面板、只用宿主自动表单同样能改。

| 位置 | 键 | 名称 | 默认 | 取值 / 说明 |
| --- | --- | --- | --- | --- |
| **置顶·独立** | `transparentBackground` | 透明背景 | 关 | 去掉不透明纸面，只留歌词、拼贴和点缀，露出 Folia 背景；`surface.transparent` 时强制开启。 |
| 换景 | `sceneSet` | 布景选择 | `auto` | `auto` 随段换景 / `note` 横线纸 / `strands` 线场 / `clip` 剪报拼贴 / `cycle` 轮番换景。 |
| 换景 | `transitions` | 转场 | `auto` | `auto` 随段转场 / `wipe` 斜切 / `pull` 抽离 / `blinds` 百叶 / `glitch` 故障 / `off` 直接切换。 |
| 换景 | `intensity` | 动画强度 | `normal` | `calm` 平静 0.65 / `normal` 标准 / `chaotic` 混乱 1.35，影响词句松散度、镜头与飘散。 |
| 换景 | `scrollSpeed` | 纸张流速 | `100` | 0…200%，步进 5；横线纸滚动、报页滚动、线场穿行与纸面侧光的时间倍率。 |
| 换景 | `countdown` | 倒数拍 | 开 | 强拍段落到来前显示 3、2、1 与圆环（条件不够做满三拍时自动省略）。 |
| 歌词 | `lyricScale` | 歌词大小 | `100` | 75…130%，步进 5；在 Folia 的 `lyricsFontScale` 之上再缩放换景的字。 |
| 歌词 | `showImpression` | 纸背压痕 | 开 | 歌词身后放大的浅色主字。透明背景时自动不画。 |
| 歌词 | `showMarks` | 手写批注 | 开 | 红笔圈画 / 对勾 / 波浪线、图钉红线、「已刊」印章。 |
| 歌词 | `showFolio` | 段落页码 | 开 | 横线纸页角的 `当前段 / 总段数`。 |
| 纸面 | `showDecor` | 纸面小物 | 开 | 涂鸦、咖啡渍、回形针、修正带、拍立得、便签、剪报纸片、半调照片、邮票。 |
| 纸面 | `showGrain` | 纸面肌理 | 开 | 纸纤维、尘点、颗粒与暗角。 |
| 纸面 | `showLight` | 斜照侧光 | 开 | 横过纸面的暖光与阴影。 |
| 纸面 | `accentColor` | 朱砂强调色 | `#c7362f` | 任意 `#rrggbb`；主词、重点批注、胶带与拼贴的强调色。 |

「布景选择」「转场」「动画强度」「流速」等是这次移植新增的 Folia 控制；Cloudy 只有「动画强度」和按段落/歌曲的自动选择。数值经 `optionsOf()` 统一钳制、取整到步进、拒绝未知选项；颜色只接受六位 hex（小写）。

## 接入方式

- `client.mjs` 注册一个 `visualizers` 条目（id `huanjing`，排序 470），`hostLayers: { background: true, subtitles: true }`。
- `scene.mjs` 纯函数：`spreadWords`、`sceneWordsOf`、`shotCuts`、`sectionsOf`、`rolesOf`、`planScene`。不碰 DOM / Canvas，可在 Node 里直接测。
- `engine.mjs` 的 `createSceneEngine(canvas, hooks)`：Canvas 2D；所有贴图、纸片、撕口路径、报纸、半调屏与文字宽度按尺寸 / 字体缓存；`setSize` / `update` / `setCover` / `render(t, { still })`。
- `settings.mjs`：14 个字段的声明式 schema + 默认值 + 归一化；`transparentBackground` 在 schema 里排第一、独立成组。`panel.mjs` 自绘「置顶透明背景 + 三页」面板，但读写仍走 `panelCtx.settings.get / set / reset / onChange`，schema 是唯一真源。
- `i18n.mjs`：60 条文案 × 5 语言，`labelOf()` 生成 Folium 多语言标签，`translate()` 用于面板、错误提示与剪报上的「已刊」印章（Published / Terbit / Đã in）。
- 封面图只在拍立得与半调照片里用 `ctx.getCoverUrl()` 的地址；`Image` 加载成功就画照片，失败退回内置的 320×192 夜色山丘，不会发第二个请求。

## 安装

本仓库根目录就是模组目录（`mod.json` 所在的那一层）。在 Folia 的「设置 → 模组」里点「打开模组目录」，把整个 `huanjing` 文件夹放进去（Windows 通常是 `%APPDATA%\Folia\mods\huanjing\`），重启或在模组面板里重载并启用；也可以下载 Release 里的 zip 从模组页安装。随后到歌词动画设置里选择「换景 Scene Shift」。

开发版 Folia 的源码目录 `mods/` 也可直接放本目录。模组未签名，正式版需要打开「社区模组」开关并由用户逐项确认。

## 验证

- 静态检查：`node dev/folium/check.mjs huanjing` → “no problem found”（只有未签名提示，符合预期）。
- 规划与设置单测（本地开发工作区）：11 项全过：分段 / 副歌判定 / 角色 / 镜头切分 / 词时 / 单字铺开 / 标点合并 / 设置钳制 / 五语言完整性。
- 浏览器全量套件（本地开发工作区里的假 Folia 宿主 + Chromium 153 headless，不在本模组目录内）：**70 张截图、12/12 断言通过，0 page / console / host / request 错误，0 warning**。
  - 时间扫描 12 个点 × 不透明 / 透明：不透明全幅 `transparentRatio = 0`；透明 0.677–0.973（露出宿主渐变与 `FOLIA · OWN BACKGROUND`）。
  - 固定布景 `note / strands / clip / cycle` 各 4 个时间，三套纸景和轮番换景都出图。
  - 静态预览：取选中行后段的一帧；5 行 × 透明开/关，画布尺寸 1280×720，无报错。
  - `prefers-reduced-motion: reduce`：布景静止、入场退化；在专用页面截图 12.5s / 49.5s。
  - 缩放到 960×540：canvas 与 CSS 尺寸一起变；暂停 / 隐藏：歌词时钟与画面停住；换主题与改设置走 `onChange`；身份稳定的空操作不触发通知；卸载后容器 0 子节点、dispose 计数 1。
  - 设置面板：五语言 × 三页签共 15 张 + 点击置顶的「透明背景 · 开启」后设置真的写入（`transparentBackground: false → true`）；文本哈希五种语言互不相同。每页都能看到置顶的透明背景框。
- 额外手动探测（本地测试脚本，不在本模组目录内）：
  - 宿主字体与字重：同一时间点，daylight 主题用微软雅黑 500，night 主题切到 Georgia / SimSun 衬线栈 600；两种主题的渲染字体、字重明显不同，均无报错。
  - 宿主关键词：harness 的 daylight 主题给了 `换 → #f59e0b`、`风景 → #d946ef`、`night → #38bdf8`。「换」显示为琥珀色、剪字主词「风景」为洋红、`night` 为蓝色；night 主题换成 `风景 → #c084fc` 后跟着变色。`preview.jpg` 与 `preview-note.jpg` 也能看到这些关键词色。
  - 置顶透明背景：所有页签顶部都有独立高亮框；逐个点了置顶开关和其余 13 个字段，14/14 都写入成功，`恢复默认` 后与默认值逐项一致。
  - 转场全部查看：随段 `wipe` / `blinds`，以及 `glitch` / `pull` 在 `cycle` 下逐帧出图。
  - 计数拍：用自造的 60 秒歌词在 22.2 / 22.8 / 23.5s 看到 **3 / 2 / 1** 与圆环；`countdown=false` 时不出现。
  - 极端参数：`intensity=chaotic` + `lyricScale=130` + `scrollSpeed=200` + `cycle` + `glitch` + 蓝强调色，以及 `calm` + 75% + 各装饰全关、流速 0，六个时间点均无异常。
  - 封面：`setCover` 指向一张 1280×720 图，拍立得与半调照片都能取到该图；`cover=null` 时退回内置夜色山丘。
- 独立复核：port-reviewer 对照 Cloudy 的 Go 源码后判定无阻塞缺陷；它指出的 4 项已修：负歌词时钟（正歌词偏移时不再钳到 0）、`paperTime` 的强度倍率、面板对缺省键的回退、对勾下划线几何。i18n-reviewer 核过五语言键值；另把剪报上的「已刊」印章本地化为 Published / Terbit / Đã in，并按印章框宽缩放，英文不再溢出。
- 未在官方签名的 Folia 安装包里逐个 GPU、逐个系统字体跑完所有参数组合；截图来自假宿主验证环境，不是官方商店预览。无头 Chromium 用 SwiftShader 合成，rAF 帧率不代表真实硬件上的表现；引擎的 `engine.render` 纯 JS 调用在 1280×720 下约 1–2 ms/帧，实际合成开销未在独显 / 核显上测量。

## 来源与许可

| 来源 | 作者 | 许可证 | 地址 |
| --- | --- | --- | --- |
| Cloudy「换景」的场景规划、布局、入场、纸景与拼贴绘制（`stage_scene.go`、`stage_scene_shot.go`、`stage_scene_paper.go`、`stage_scene_paper_marks.go`、`stage_scene_paper_motion.go`、`stage_scene_sets.go`、`internal/scene/`，v1.5.2 @ `16a8a44`） | nya-owo | AGPL-3.0 | https://github.com/nya-owo/cloudy |
| Canvas 2D 移植、Folia 接入、参数与面板、五语言 i18n、透明背景、截图 | furry-maimai-fork | AGPL-3.0 | https://github.com/furry-maimai-fork |

本模组整体以 **GNU Affero General Public License v3.0** 发布，全文见 [LICENSE](LICENSE)。Copyright (C) 2026 furry-maimai-fork。上游的版权与许可保留在各自项目中。

## 已知限制与 Cloudy 的差别

- 上游 1.5.2 只开放了「复古纸感」这一组（`sceneOpen = {1: true}`）；碎屑场、窗景、雨窗、天空大字、透视网格、波普等其他组并未开放，本模组也只移植了横线纸 / 线场 / 剪报拼贴。
- Cloudy 用解码后的响度曲线（以及 wiki / 封面 / 歌词密度）决定段落角色和歌曲分组；Folium 不提供响度曲线，所以这里按上游的**歌词保底**规则定角色（副歌响、开头静、其余中），且只有复古纸感一组可选。要固定某套纸景或让三套轮番出现，可用「布景选择」。
- Cloudy 的歌曲 / 歌手级「这首用」偏好、hot comment 淡出、菜单和 wiki 判类没有搬来；对应的是 Folia 的设置面板与逐项开关。
- 播放中暂停时画面停在当前歌词时间（不会用墙钟继续晃动）；这符合 Folia 歌词时钟的约定，与 Cloudy 的 `motionOff` 不算同一种设置。
- 透明背景会省略纸面、报纸、暗角和墨色大面板，只留字句与拼贴小物；它不是上游的功能，是为 Folia 宿主背景做的扩展。
- Canvas 2D 的字体栅格化、抗锯齿和字宽度量由浏览器 / 当前字体决定，与 Cloudy 的 MyGo GPU 渲染不保证逐像素相同；版式、时机、入场与构图按上游规则移植。
- 模组未做签名；本仓库的 `mods/` 源码目录在开发版里可直接加载，正式版需打开社区模组开关并确认。
