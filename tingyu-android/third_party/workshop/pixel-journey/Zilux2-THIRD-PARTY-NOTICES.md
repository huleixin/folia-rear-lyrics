# 第三方代码与许可说明（Third-Party Notices）

Zilux2 自本许可变更提交起，**整体**按 **GNU Affero General Public License v3.0（AGPL-3.0）** 发布，许可全文见仓库根目录 [`LICENSE`](LICENSE)。该许可覆盖仓库源码、`web/` 前端构建产物、便携版目录以及安装包中分发的全部内容。

> 在此前版本中按 MIT 许可发布的代码，其已发布版本继续适用当时的 MIT 许可（MIT 不可撤销）；本文件描述的是当前仓库与后续分发物的许可状态。

## web/src/ui/lumiere-folia/ —— 来自 Folia

- 上游：<https://github.com/chthollyphile/folia-major>
- 快照版本：**v0.7.21**
- 版权：Copyright (c) 2026 chthollyphile 及其贡献者
- 许可：**AGPL-3.0**（上游 `package.json` 的 `license` 字段为 `AGPL-3.0`；许可全文保存在 `web/src/ui/lumiere-folia/LICENSE`）

该目录保留了部分移植或改编的代码，包括 `components/visualizer/lumiere/`、`components/visualizer/sonnet/`、`services/`、`shims/`、`types/`、`utils/lyrics/`、`pixi/` 等。目录内各源文件保留上游版权头。

「纯字」及其设置模块仍与该目录共同编译、打包、运行在同一个前端程序中，因此 **`web/` 前端整体按 AGPL-3.0 发布**，不按 AGPL-3.0 第 5 条末段的「独立程序合集（aggregate）」处理。包含该前端构建的便携版与安装包同样按 AGPL-3.0 分发。

当前「纯字」档仍在调用 `createLumiereStage({ textOnly: true })`，底层使用该目录的 `LumierePixiRuntime` 与 `compileLumiereProgram`。

## 基于 Folia 改写的目录外文件

以下文件改编自 Folia v0.7.21，版权归原作者所有，按 AGPL-3.0 发布，并已在文件头保留版权、许可与修改说明：

| 文件 | 上游来源 | 修改说明 |
| --- | --- | --- |
| `web/src/ui/lumiere.ts` | `src/components/visualizer/lumiere/VisualizerLumiere.tsx` | 改写为原生 TypeScript 适配层，接入 Zilux2 歌词模型、播放时钟与频谱 |
| `web/src/ui/lumiereSettings.ts` | `src/utils/lumiereTuning.ts` | 参数范围与归一化逻辑改编 |
| `web/src/ui/textSettingsPanel.ts` | `src/components/visualizer/lumiere/LumiereSettingsPanel.tsx` | 滑块范围表改编 |

历史版本的 `flowScene.ts` 和 `flowSettings.ts` 曾分别改编自 Folia 的 `VisualizerTempera.tsx` 和 `DEFAULT_TEMPERA_TUNING`。当前「拼合」使用 `web/src/ui/collage/` 绘制，场景与设置已重写，旧的 `components/visualizer/tempera/` 目录已从工作区移除。保留原有构图编号和存档字段供旧设置使用。项目整体许可不变。

「重合」和「文闪」已改用 `web/src/ui/letterStage/`，沿用 Zilux2 在原移植目录中新增的视觉效果。两种模式的独立构建不再导入上游运行时。迁出的代码仍需逐项复核来源，当前许可不变。

历史版本的 `web/src/online/lrc.ts` 中，`pairByTime` 曾改编自 Folia v0.7.21 的 `src/utils/lyrics/parserCore.ts`（`findTranslationsForSortedStartTimes`）。现已改为按时间戳分组、按时间差分桶匹配。

## 分轨分离模型（推理权重）

Zilux2 的人声分离 / 六轨分离使用开源模型权重，模型文件本身以各自上游许可分发，不受本项目 AGPL-3.0 覆盖：

| 模型文件 | 来源 | 上游许可 |
| --- | --- | --- |
| `htdemucs_6s_fp32.onnx`（六轨） | [StemSplitio/htdemucs-6s-onnx](https://huggingface.co/StemSplitio/htdemucs-6s-onnx)，HTDemucs 六分轨权重的 ONNX 转换 | MIT |
| `htdemucs-dft-fp16-transparent.onnx`（人声/伴奏） | 由本项目分发，源自 [Demucs](https://github.com/facebookresearch/demucs) v4 `htdemucs` 权重 | MIT |

- HTDemucs / Demucs v4 版权归 Meta AI Research（`facebookresearch/demucs`）及其贡献者所有，许可为 MIT。
- 模型转换与推理由 [ONNX Runtime](https://github.com/microsoft/onnxruntime) 完成（MIT）。可选安装的 GPU 组件包含 NVIDIA CUDA / cuDNN 运行库，遵循 NVIDIA 各自的许可条款，仅在用户主动下载时获取，不随安装包分发。
- 模型权重仅用于音频分轨推理，不包含训练数据集；模型输出（分离后的音轨）仅供本地播放使用。

## SakuraTown/ —— 「樱川放映局」3D 小镇场景

`web/src/ui/sakuraScene.ts` 在构建时把 `SakuraTown/` 里的三个脚本与场景脚本以 `?raw` 内联成一个 HTML 字符串，交给 `web/src/ui/sakura.ts` 通过 iframe `srcdoc` 运行；内联后的整段 HTML 会进入 `web/dist` 的 `sakuraScene-*.js` 分块，随应用一起分发。

- `SakuraTown/three.min.js`：three.js r15x（构建版）。版权归 three.js authors 所有，**MIT**，许可全文见 `SakuraTown/LICENSE`；`web/src/ui/sakuraScene.ts` 会把该许可原文作为注释一并内联，运行时生成的 `srcdoc` 里可读到。
- `SakuraTown/` 下的场景脚本（`town.js`、`district.js`、`canal.js`、`banks.js`、`vines.js`）、`SakuraTown/index.html` 与贴图素材由项目所有者提供，文件本身不含第三方版权头。**对外分发前需要所有者确认这批素材的来源与许可，并在此处补齐来源与许可字段。**
- 该效果只在用户选择「播放效果 → 樱川放映局」时触发动态 `import()`；未选择时不会加载该分块。
- `SakuraTown/` 里未被构建引用的文件（`hanami.html`、`hanami-standalone.html`、`SakuraTown.zip`、`preview.jpg` 及若干 `.jpg` 贴图）不参与打包，提交前可移出仓库。

## 其他参考项目（未复制其源代码或界面资源）

- Rhine Music Windows（MIT）—— 架构与工程方法参考
- Mineradio（GPL-3.0）—— 设计思路参考

## 分发与对应源码

- 对应源码：<https://github.com/KaFuuChino2006/Zilux2>
- `tools/publish.ps1` 会把根目录 `LICENSE` 与本文件复制进 `dist/Zilux2/`，安装包随 payload 一并分发；安装后的程序目录内可查阅。
- 如果你分发修改版，或通过网络向用户提供修改版的功能，请按 AGPL-3.0 第 4、5、6、13 条保留版权声明、标注修改日期，并提供完整对应源码。
