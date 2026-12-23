# NOTICE

`moonfall-engine.mjs` 是 Zilux2「月落星阶 / Moonfall」舞台的 Folium 移植构建。

- Upstream: https://github.com/KaFuuChino2006/Zilux2 — v1.4.0 release（`89dd6d5`，本地 checkout `68af644`，含默认配方修复）
- Copyright (c) 2026 KaFuuChino2006, licensed under GNU AGPL-3.0-only.
- Folium modifications: alpha Canvas2D surface、`transparentBackground` 透明模式（去掉不透明天空/月相/阶梯/极光/星盘/星尘/流光，只保留歌词与星火并加深色描边）、`keywordRanges → colors` 关键词着色、Folia 字体替身与入口。完整修改源文件与 patch 见 [`build/`](build/)。
- No third-party runtime libraries are bundled: the stage is pure Canvas2D (`moonfallStage.ts`, `moonfallCamera.ts`, `moonfallPalette.ts`, `moonfallScore.ts`, `moonfallSettings.ts` 及其 Folia 修改). No fonts, images, or code from other projects are included.
- The whole mod is distributed under GNU AGPL-3.0-only.

`LICENSE` 是 Zilux2 仓库中未修改的 AGPL-3.0 全文（35,184 字节）；其版权属于 FSF，引擎与舞台的版权仍属于原作者。AGPL 对应源码在 `vendor/build/`，其中 `upstream-original/` 是修改前原件，`src/` 是实际构建所用版本，`patches/moonfall-folia.patch` 是统一 diff。
