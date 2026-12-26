# 摘星 Stargazing

Folia / Folium 的「摘星」歌词样式。银心涌出的星尘沿旋臂聚成当前歌词，轨道相机、银盘、星云、星流都来自 **Zilux2 自己的渲染引擎**，不是仿写。

- 模组 id：`zhaixing`
- 版本：`1.0.0`（当前构建含宿主关键词着色与顶部常驻透明开关）
- 上游：Zilux2 v1.3.18（`web/src/ui/zhaixing*.ts`）
- 权限：无。纯渲染端，没有 `main` 入口，不读写宿主存储。除内置引擎外不发网络请求；只有打开「跟随封面」时会用 Folia 已给出的封面地址额外做一次只读的图片/fetch 取色，不访问其它地址。
- 界面语言：`zh-CN` / `zh-TW` / `en` / `in` / `vi`。设置的 `labelOf()` 给样式名提供五语映射，设置面板的分组、标签、选项与错误提示也全部本地化。当前 Folia 1 的样式选择器对模组名可能回退到 `zh-CN`（宿主解析行为）；模组列表里的 `mod.json` 名称/描述仍是单语言字段。

![摘星](preview.jpg)

![透明背景模式：只保留星尘歌词，露出 Folia 自己的背景](preview-transparent.jpg)

## 功能

- **真实银河**：Zilux2 的 `createGalaxy` 在 WebGL 中烘焙旋臂星云、银心光子环、星流与星尘字；镜头带鼠标环视/缩放/平移/双击复位（上游 `galaxyCamera`）。
- **星尘聚字**：每句歌词由粒子汇聚成形，逐字跟唱、关键词放大、下一句预亮，全部由上游引擎完成。
- **配色**：固定四套「星河 / 极光 / 蔷薇 / 鎏金」，或「跟随封面」从 Folia 当前封面提取色相。没有可用封面色时退回所选固定配色。
- **只跟随宿主字体**：始终使用 Folia 当前主题的歌词字体栈（`folium.theme.resolveFontStack`），跟随宿主切换字体；模组不内置字体文件，也不读 Zilux2 的字体偏好。宿主字体栈为空时才退回引擎的后备字族。
- **宿主关键词着色**：读取 Folia 主题的 `wordColors`（`{ word, color }[]`），按 Folia 的 CJK 短语 / 拉丁单词匹配规则找出当前行命中的关键词，把对应星尘字形与墨色字的发光色换成宿主指定的颜色；同一套色板继续跟随逐字显现、重点词放大与星流。主题里改关键词或切换浅/深主题时即时更新，无需重载。
- **歌词与译文**：歌词正文与可选的星尘「下一句」由引擎绘制；译文/罗马音交给 Folia 的共享副字幕层（`hostLayers.subtitles: true`），跟随 Folia 的副字幕内容、显示/隐藏、字号与位置设置。面板的「下一句」只控制引擎的星尘预亮；静态预览只画宿主选中的那一行。
- **减少动态效果**：尊重 `prefers-reduced-motion`，此时停住星流与旋转，逐行显示静止的星尘字形。
- **透明背景（本模组新增）**：开关**常驻设置面板最顶部的醒目卡片**，不藏在任何页签里；默认**关闭**。打开后不画不透明天空、银盘、星云、远星、银心与星流，只保留星尘歌词本身；WebGL 画布带 alpha 清成全透明，Folia 自己选的背景（包括浅色/明亮背景与壁纸）直接透出。
  加色发光星尘在明亮背景上会不够清楚，因此透明模式下由模组容器加一层很淡的深色 `drop-shadow` 描边/投影（不改引擎字形）；常规模式没有这层滤镜，画面和上游一致。开关可播放中即时切换，无需重载。

## 设置（11 项）

面板按 Zilux2 的「银河」「歌词」两页组织，所有原参数都可在自定义面板调整。`settings` schema 同时保留，供 Folia 持久化、恢复默认与视觉配置导入导出。

| 分组 | 键 | 说明 | 默认 / 范围 |
| --- | --- | --- | --- |
| 透明背景 | `transparentBackground` | 只保留星尘歌词，露出 Folia 背景 | 关 |
| 配色 | `followCover` | 配色方式：固定配色 / 跟随封面 | 开 |
| 配色 | `spectrum` | 固定配色：`orion` 星河 / `ice` 极光 / `rose` 蔷薇 / `amber` 鎏金 | `orion` |
| 银盘与星云 | `inclination` | 银盘倾角 | 17，-40…40°，步进 1 |
| 银盘与星云 | `orbit` | 旋转速度 | 100，0…220%，步进 5 |
| 银盘与星云 | `luminance` | 星云亮度 | 100，30…160%，步进 5 |
| 星尘聚字 | `gather` | 飞行/聚字时长 | 1250，550…2000 ms，步进 50 |
| 星尘聚字 | `reveal` | 成字时长 | 760，300…1100 ms，步进 20 |
| 星尘聚字 | `scale` | 歌词大小 | 100，65…150%，步进 5 |
| 歌词 | `emphasis` | 重点词放大 | 开 |
| 歌词 | `next` | 预亮下一句 | 关 |

`optionsOf()` 会把越界/非法输入钳回与 Zilux2 `readGalaxySettings` 一致的合法范围；`followCover` 的优先级和「选固定色板会退出跟随封面」的交互与上游设置面板一致。

## 接入方式

- `ctx.onFrame` 按 `ctx.lyricTime.get() * 1000` 驱动 `createGalaxy.render(...)`；暂停、静态预览、隐藏歌词时停止推进；窗口尺寸变化时按上游的像素比与面积上限重新设置渲染器。
- 只有 `followCover` 打开时才通过模组的 `palette.mjs`（从糖果飞行模组移植的 Zilux2 取色算法）用 `ctx.getCoverUrl()` 取封面色；取色结果过期时丢弃。
- 语言在面板重绘时通过 `panelCtx.locale` 决定；`labelOf()` 给 Folia 的样式列表提供五语言名称。
- `hostLayers: { background: true, subtitles: true }`：背景层由宿主画；摘星引擎只画正文/下一句，译文/罗马音由 Folia 的共享副字幕层叠加，不会重复绘制。
- 卸载时取消帧回调与所有监听、销毁 WebGL 渲染器并移除容器。

## 安装

把 `zhaixing` 文件夹（`mod.json` 所在的那一层）放进 Folia 的用户模组目录（Windows 通常是 `%APPDATA%\Folia\mods\`），重启或到「设置 → 模组」重载并启用；也可以把打包好的 zip 从模组页安装。随后在歌词动画列表选择「摘星 Stargazing」。

本仓库源码版在开发版 Folia 中会从 `mods/` 直接被识别。模组未签名，正式版需打开社区模组开关。

## 验证

- `node dev/folium/check.mjs zhaixing`：无问题（仅提示未签名）。
- 在假 Folia 宿主（1280×720 浅色渐变 `FOLIA · OWN BACKGROUND` 测试底）中用 Chromium + SwiftShader 实测：常规模式真实银河与星尘歌词正常渲染；透明模式可见宿主渐变与斜纹；运行中切换透明背景、改参数、隐藏/恢复歌词、静态 960×540、销毁均无 console error / pageerror。另按 WebGL `clear` 计数核对：暂停/静态下拖拽相机仍持续重绘，负歌词时钟开头也不会冻结银河自转。
- 面板在浏览器中真实挂载：中英文切换、参数改变写入 settings、滑块更新、关闭清理均通过。
- 宿主关键词着色在真实 WebGL 画面中核对：首句「银河」按宿主 `wordColors` 显示为洋红、其余字保持原星尘色；运行中把主题词色改成青色/绿色并增加「摘」后，下一帧已即时换色。
- 未在真实 Folia 桌面安装包里逐项跑完所有参数组合；截图来自假宿主验证环境，不是官方商店预览。

## 重新构建

构建副本与源码在 [`vendor/build`](vendor/build)。把 `vendor/build/zilux2/web/src/ui/` 下修改过的上游文件（`zhaixingGalaxy.ts`、`zhaixingSettings.ts`、`zhaixingVerse.ts`、`lyricFont.ts`）覆盖到 Zilux2 v1.3.18 的 `web/src/ui/`（`lyricFont.ts` 是 Folia 字体替身，不读写 localStorage），把入口与 Vite 配置放到 `web/`，然后：

```sh
node node_modules/vite/bin/vite.js build --config vite.zhaixing.config.ts
# 产物 web/dist-zhaixing/zhaixing-engine.mjs -> 本模组 vendor/zhaixing-engine.mjs
```

上游声明 `three@^0.180.0`；本包使用 Folia 自带可用的 Three.js 0.185.1，由 Vite 8（rolldown）内联打包，运行时不加载任何裸模块。

## 来源与许可

| 来源 | 作者 | 许可证 | 地址 |
| --- | --- | --- | --- |
| Zilux2「摘星」引擎、设置与面板概念（`zhaixing*.ts`，v1.3.18） | KaFuuChino2006 | AGPL-3.0 | https://github.com/KaFuuChino2006/Zilux2 |
| 封面取色（`palette.mjs`，来自本仓库 candy-flight） | furry-maimai-fork / KaFuuChino2006 | AGPL-3.0 | https://github.com/furry-maimai-fork |
| 透明背景模式、Folia 接入、设置面板、五语言 i18n、打包 | furry-maimai-fork | AGPL-3.0 | https://github.com/furry-maimai-fork |

本模组整体以 **GNU Affero General Public License v3.0** 发布，全文见 [LICENSE](LICENSE)，上游对应源码见 [`vendor/build`](vendor/build)，补充声明见 [`vendor/NOTICE.md`](vendor/NOTICE.md)。

Copyright (C) 2026 furry-maimai-fork。

## 已知限制

- 摘星原效果以整屏银河为主体；透明模式为了「透出 Folia 背景」会隐藏银盘与星云，只保留星尘歌词，看起来会比普通模式素很多，这是有意取舍。
- 透明模式为了浅色背景可读性使用 CSS `drop-shadow`，对低端 GPU 有少量额外合成开销；关闭透明背景即恢复上游的纯 WebGL 渲染。
- 不读取也不写入 Zilux2 原版的 localStorage 设置；参数只存在 Folia 的模组设置里。
