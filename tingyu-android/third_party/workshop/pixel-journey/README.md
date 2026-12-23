# 像素旅途 Pixel Journey

Zilux2 v1.3.18 的「像素旅途」歌词效果，原样移植为 Folia / Folium 1 模组。围巾小狐陪你踩过歌词，
在落日海港、萤火森林、云上风车、霓虹雨巷、深海遗迹、星河彼岸六处像素风景间穿行。风景、3D 踩字、
字模、逐字高亮、粒子与镜头全部是上游的真实渲染代码（`pixelWorld` / `pixelScore` / `pixelPrint` /
`pixelLand` / `pixelRoute` / `pixelSpace` / `pixelCrossing`），没有仿写或简化画面。

- **Folia 新增**：`transparentBackground` 透明背景开关（默认关闭），打开后只留像素歌词字与译文，透出 Folia 自己的背景。
- **Folia 关键词着色**：读取 `ctx.getTheme().wordColors`，用宿主给的关键词颜色生成像素渐变字模（平面、透明、3D 踩字都生效），主题改色即时重排。
- **宿主字体**：只用 `folium.theme.resolveFontStack(theme)` 的字体栈叠在引擎默认字族前，不内置任何字体文件。
- **完整参数**：上游 `PixelOptions` 的 15 个参数全部暴露为 Folia 设置，默认值、范围、整数约束与上游一致。
- **五语言**：zh-CN / zh-TW / en / in / vi；可选的设置面板与全部设置文案都有译文。
- **不需要 WebGL、不需要联网**：纯 2D canvas；上游不依赖封面色，所以不请求封面、也不取色。
- **不写 localStorage**：所有值由 Folium 的设置表持久化。

预览：`preview.jpg`（完整像素风景，3D 踩字）与 `preview-transparent.jpg`（透明背景，露出 Folia 自己的背景）。
两张都停在含关键词的第 4 句（14.7s），用主题 `wordColors` 把「霓虹」染成青柠色、「星河」染成粉色。

## 特性

| 能力 | 说明 |
| --- | --- |
| 六处像素风景 | 落日海港、萤火森林、云上风车、霓虹雨巷、深海遗迹、星河彼岸；按「每处停留」与位掩码轮换，入场有交叉淡入。 |
| 三种演出方式 | 踩字冒险（平面字模 + 下划线）、像素爆破（3D 体素字 + 冲击碎片）、世界漫游（斜向 3D 漫游镜头）。可用位掩码多选混用。 |
| 立体踩字 | 3D 体素字沿起伏路线逐字点亮；围巾小狐踩着字块向前跑；浮岛、台座、章节宝石、星爆、拖尾与镜头接力全部保留。 |
| 逐字演出 | 按 Folia 歌词时钟逐字上色（未唱 / 已唱 / 当前 / 漫游四套字模配色）、当前字辉光、下划线、命中缩放/弹跳、长音强调、重复句识别。 |
| 关键词着色 | 跟 Folia 主题 `wordColors`（`{word, color}`）走：中文词按短语、拉丁词按词（忽略大小写）；重叠时更长的目标优先。每个关键词用对应颜色生成一套四态像素渐变字模，当前字辉光也换成关键词色；平面歌词、透明模式与 3D 踩字路径都传色。改主题色即时重建，不需要重新挂载。详见「关键词着色与字体」。 |
| 像素魔法 | 歌词触发星雨、浪花、雨丝、花瓣；句间穿行像素、逐字碎片、镜头光芒；均可调/关闭。 |
| 画面参数 | 歌词大小、背景压暗、复古扫描线、像素密度（240/288/360 三档、始终 16:9 比例）、彩色像素字模。 |
| 译文 | 自绘底部译文（与标题画面的歌手名）；跟 Folia 的「译文 / 罗马音 / 不显示」显示设置与 `pixelOptions.translation` 双重开关。 |
| 透明背景 | 见下一节。 |
| Folia 集成 | 歌词时钟、暂停、静态预览、窗口尺寸变化、字体变化、`prefers-reduced-motion`、`showText`、字幕设置、深/浅主题。卸载时移除 canvas、监听器与观察器。 |
| 自定义面板 | 顶部常驻显著的透明背景卡片（大标题 + switch 大按钮 + 状态「已开启 / 已关闭」）；「演出 / 风景 / 显示」三页；复选框写入 0..63 / 0..7 位掩码，滑杆、开关、选项、分组完整。 |

## 透明背景（`transparentBackground`，默认 `false`）

打开后：

- canvas 用 2D 上下文 `alpha: true` 创建，并在每帧开头 `clearRect`，**canvas 是真透明**（未画字的像素 alpha 为 0）。
- 跳过所有满屏/场景装饰：`land.paint`（风景、天空、云、雨、萤火、水面、地面）、背景压暗 `contrast`、
  歌词魔法 `magic`（星雨/浪花/花瓣）、镜头光芒 `rays`、标题邮戳 `postcard`、句间穿行粒子 `passage`、
  逐字碎片 `burst`、`act 2` 的地面倒影、围巾小狐、`scan` 扫描线，以及 3D 踩字 `crossing` 里的浮岛、台座、宝石、角色与体素字。
- 只保留**真实的像素歌词字**：同一套 `pixelPrint` 字模与 `compose` 排版、逐字四态上色、当前字辉光、
  `act 0` 下划线、进/出场散字与位移动画，以及底部译文（描边从 3px 加强到 4px，配合字模自带的墨色阴影/描边）。
- 标题帧只保留标题字（`pixelPrint` 渲染）与歌手名，不再画标题邮戳与角色。
- `hostLayers` 为 `{ background: true, subtitles: false }`：宿主背景在画布下方，透明时直接可见。
  面板顶部是一张常驻的透明背景卡片：标题「透明背景（透出 Folia 自己的背景）」+ 右侧 switch 大按钮
  （`role="switch"`、`aria-checked`，状态文字「已开启 / 已关闭」），在任意标签页都能直接切换；运行时切换即时生效。

透明模式下的参数行为（其余参数照常）：

| 参数 | 透明模式下 |
| --- | --- |
| `detail`、`size`、`translation`、`acts`、`motion`、`sparks` | 仍然生效（像素密度、字号、译文、演出样式、散字与入场动画）。 |
| `speed` | 仅影响入场/离场时的横向位移（`shift`），不再滚动风景。 |
| `scenes`、`interval`、`contrast`、`scan`、`fox`、`magic`、`camera`、`depth` | **不生效**：它们只作用于被跳过的风景/镜头/角色/特效。 |
| `transparentBackground = false`（默认） | 走上游完整画面路径，与原版一致。 |

面板与 README 都明确标注了这一点；颜色并未靠整屏暗底补救：浅色、彩色、深色宿主背景都实测可读
（见 `ck/port-build/pixel-work/shots/transparent-*.png`）。

## 关键词着色与字体

### 关键词着色（Folia `ctx.getTheme().wordColors`）

- **来源**：每次 `ctx.onChange`（以及挂载时）读取当前主题的 `wordColors`，只接受 `{ word: string, color: string }`；
  颜色必须是 `#rgb` / `#rrggbb`，其他值忽略。主题没有 `wordColors` 或为空时完全走上游原来的四套配色，不加任何颜色。
- **匹配**：`wordcolors.mjs`（`keywordColorRanges` / `parseHex`，与 Folia 内置 `buildWordColorRanges` 以及
  candy-flight 的 `candyFolia.ts` 同语义）：含中日韩文字的目标按短语在行内查找；拉丁目标拆词、忽略大小写；
  重叠时更长的目标优先，结果不重叠并按起点排序。区间是 **trim 后行文本**上的 UTF-16 偏移。
- **每行的传递**：`client.mjs` 把 `keywordRanges` 附在每行上（`toZuluxSong`）。`pixelScore.plan` 在合并
  60ms 内的相邻行时把后一行的 ranges 平移 `prev.text.length + 1`（合并文本是 `prev + ' ' + next`），
  再在拆句前按 `note.offset` 给每个 syllable/word 标上 `keywordColor`，拆出来的各段自然保留自己的颜色。
- **像素字模**：`pixelPrint.stamp` 收到关键词色时另生成一套 **4 态像素渐变**（未唱压暗、已唱主色、当前最亮、
  漫游次亮，保留原来的 state 层次；边框/墨色阴影与 3D 挤出的暗色行仍用上游共享墨色）。
  `printer.draw` 的缓存 key 含颜色：`base + ':' + color + ':' + text`，所以改色会生成新字模、不会串色。
  当前字辉光用 `keywordGlow` 取同一关键词色的半透明版本；下划线、弹跳、散字等其余演出不变。
- **所有绘制路径都传色**：平面/透明模式的 `pixelWorld` 直接传 `note.keywordColor`；3D 踩字的 `pixelRoute`
  把颜色带进 `Step`，`pixelCrossing.letter` 的挤出层与正面都传 `step.keywordColor`。标题帧与歌手名不参与关键词着色
  （它们不是歌词行）；没有关键词的行保持原配色。
- **即时生效**：`onChange` 比较 `wordColors` 的序列化键（以及译文模式、duration）；改色或清空都会重建 `song`
  并 `invalidate` 排版/字模缓存，下一帧按新颜色绘制，不需要重挂载、也不会重置舞台。
- **测试证据**：新增的 browser 用例在 14.7s（第 4 句「穿过霓虹雨巷去星河彼岸」）分别用空 `wordColors`、
  红色「星河」、青色「星河」渲染并比较像素：透明模式改色差异约 2.9 万像素，3D 路径差异约 1.1 万像素；
  `test-behavior.mjs` 另核对 CJK/拉丁/重叠/非法 hex 与合并平移语义。

### 宿主字体

- 始终把 `folium.theme.resolveFontStack(theme)` 的结果通过 `lyricFont` 替身叠在 Zilux2 默认字族前；
  主题没有字体栈时回退到上游 `"Microsoft YaHei", "Segoe UI", sans-serif` 等系统字族。
  不内置、不下载、不新增任何字体文件。
- 空串边界：旧入口用 `let font = ''` 判断「没变」，当宿主暂时给空字体栈时不会调用替身，会把上一个挂载留下的
  全局字体栈留在引擎里。现在 `pixelEngineEntry` 用 `let font: string | null = null`，并且 `client.mjs`
  在引擎就绪时**无条件**调用 `engine.setFont(fontStack)`（即使是空串），空串会清掉替身；主题字体由空变非空/非空变空
  都会经 `onChange` → `setFont` → `world.invalidate()` 重建排版与字模缓存。`document.fonts.loadingdone/ready`
  仍会触发重排。重挂载时入口再次 `setFont`，不会沿用旧替身。

## 全部设置（16 项：15 个上游参数 + 透明背景）

默认值、范围、整数约束逐项对齐 Zilux2 v1.3.18 的 `pixelSettings.ts`：上游只接受落在 `limits` 内、
`Number.isInteger` 成立的值，否则回落默认。Folia 的 `optionsOf(values)` 用同一规则，再把 15 个字段原样交给引擎。

| 键 | 标签（zh-CN） | 类型 / 范围 | 默认 | 说明 / 上游语义 |
| --- | --- | --- | --- | --- |
| `transparentBackground` | 透明背景 | 布尔 | `false` | Folia 专用；打开后只画歌词字与译文，露出宿主背景。 |
| `scenes` | 沿途风景 | 整数 0–63（位掩码） | `0` | 0 = 自动/全部；位 0–5 依次为落日海港 `1`、萤火森林 `2`、云上风车 `4`、霓虹雨巷 `8`、深海遗迹 `16`、星河彼岸 `32`。例如 `5` = 海港 + 风车，`63` = 全部。 |
| `acts` | 演出方式 | 整数 0–7（位掩码） | `0` | 0 = 自动/全部；位 0–2 依次为踩字冒险 `1`、像素爆破 `2`、世界漫游 `4`。例如 `3` = 冒险 + 爆破。 |
| `speed` | 景物移动速度 | 整数 0–200（步进 5） | `100` | 景物随歌词推进的移动速度（%）。 |
| `motion` | 跳跃与运镜 | 整数 0–150（步进 5） | `100` | 跳跃、入场与运镜幅度（%）；0 关闭动作。 |
| `fox` | 围巾小狐 | 整数 0–1 | `1` | 是否画围巾小狐（0 关 / 1 开）；透明模式下不画。 |
| `size` | 歌词大小 | 整数 65–140（步进 5） | `100` | 像素歌词字整体大小（%）。 |
| `translation` | 译文 | 整数 0–1 | `1` | 是否画译文（0 关 / 1 开）；标题画面始终显示歌手。 |
| `sparks` | 像素碎片 | 整数 0–180（步进 5） | `100` | 逐字碎片与散字幅度（%）。 |
| `scan` | 复古扫描线 | 整数 0–60（步进 5） | `0` | 扫描线强度（%）；0 关闭。 |
| `contrast` | 背景压暗 | 整数 0–75（步进 5） | `15` | 风景上的深色压暗（%）；0 关闭。 |
| `interval` | 每处停留 | 整数 10–60（步进 1） | `24` | 每处风景停留的秒数。 |
| `magic` | 歌词触发星雨、花瓣与浪花 | 整数 0–1 | `1` | 歌词触发的像素魔法（0 关 / 1 开）；透明模式下不画。 |
| `detail` | 像素密度 | 整数 0–2 | `1` | 0 粗颗粒（240）、1 标准（288）、2 细腻（360）；实际像素画布宽度 = 密度 × 宽高比。 |
| `camera` | 立体镜头 | 整数 0–3 | `0` | 0 自动接力、1 侧向跟拍、2 斜后追逐、3 高空俯瞰。 |
| `depth` | 透视深度 | 整数 0–150（步进 5） | `100` | 镜头透视深度（%）；0 关闭透视。 |

> `scenes` / `acts` 在 Folia schema 里是标量整数（位掩码），因为 Folia 设置 schema 只收标量。
> 自定义面板把它们画成与上游 `worldSettingsPanel.ts` 相同的「自动 + 可多选项」按钮，**直接写入同一个掩码**，
> 不引入第二种编码；引擎拿到的就是上游 `PixelOptions` 的数值。Folia 自动表单里它们会显示成数值滑杆，
> 推荐用本模组的设置面板操作。

**位掩码从现有数值的映射**：`mask === 0` → 面板高亮「自动」，引擎的 `indices()` 返回全部；`mask !== 0` →
面板按 `mask & (1 << i)` 高亮对应项。点某一项执行 `mask ^= bit`（与上游相同），点「自动」写 `0`。
因此 `scenes = 32`、`acts = 2` 之类的已有值能正确回显；把已选项全部取消也会回到 `0`（自动/全部）。

**字幕**：`translation=1` 且 Folia 未被隐藏时，底部画当前句译文；Folia 的 `subtitleContentMode` 为
`romanization` 时画罗马音，为 `none`、`hideTranslationSubtitle` 或 `showSubtitleTranslation=false` 时不画；
`translation=0` 时非标题行不画译文。标题画面的歌手名来自 `pixelScore` 的标题行，和上游一致。

## 设置面板

- 顶部常驻**透明背景卡片**（不在任何页签里）：粗体标题「透明背景（透出 Folia 自己的背景）」+ 完整说明 +
  右侧 switch 大按钮（`role="switch"`、`aria-checked`，按钮上直接写「已开启 / 已关闭」；开启时整张卡片与按钮用 accent
  高亮）。点卡片任意处不会误触，只有按钮切换。
- 「演出」：演出方式（自动 + 踩字冒险 / 像素爆破 / 世界漫游）、立体镜头、围巾小狐、歌词触发星雨、花瓣与浪花、
  旅途节奏（跳跃与运镜、透视深度、景物移动速度、像素碎片）。
- 「风景」：沿途风景（自动 + 六处风景，带上游渐变色点）、换景（每处停留）。
- 「显示」：像素密度、译文、画面（歌词大小、背景压暗、复古扫描线）。
- 所有值都经 `panelCtx.settings.get / set / onChange` 读写；同时支持 `settings.set(patch)` 与 `settings.set(key, value)`。
- 无障碍：标签页 `role=tab/tablist/tabpanel`，左右方向键切换；每组选项有 `aria-label`，按钮有 `aria-pressed`，滑杆有 `aria-valuetext`。
- 主题：只用 `currentColor`、`color-mix()` 与 `var(--folium-accent, var(--st-accent, #8b7bff))`；浅色与深色主题都继承宿主文字色。
- 每个标签页的可见文字都走 i18n（`t()` / `format()`）；切换语言后（重挂载）整块面板随之切换。

## i18n

- 语言：`zh-CN`、`zh-TW`、`en`、`in`（印尼语）、`vi`（越南语）。
- 键是中文原文；`translate(key, locale)` 缺失时回退英文再回退原文；`labelOf(key)` 生成 Folia 的 label/group/description 多语言对象。
- 覆盖：注册 label、全部 16 项的 label / group / description、所有选项（6 处风景、3 种演出、4 种镜头、3 档密度、关闭/开启、自动）、
  面板的标签页 / 分组标题 / 提示 / 数值单位，以及失败提示。
- 自动检查见 `test-behavior.mjs`：遍历 `SETTINGS` 的 label/group/description/options 与 `panel.mjs`、`settings.mjs`
  中所有中文字面量；要求 en/in/vi 译文非空且不含中文字符；同时核对 `STRINGS` 每个键的 4 个译文。

## 安装

1. 把整个 `pixel-journey/` 目录复制到 Folia 的模组目录（开发版放在仓库的 `mods/` 下；安装版放
   `userData/mods`，或把目录打成 zip 在「设置 → 模组」里安装）。
2. 在「设置 → 模组」启用「像素旅途 Pixel Journey」并确认（未签名模组会显示「未验证」，属于正常现象）。
3. 到歌词样式里选择「像素旅途」；设置卡片打开上述自定义面板。
4. 不需要额外权限、不需要联网、没有 main 入口，也没有实验接口。

`mod.json` 声明 `folium: 1`、`client: "client.mjs"`、`preview: "preview.jpg"`、`folia: ">=0.8.0"`。

## 文件

| 文件 | 作用 |
| --- | --- |
| `mod.json` | Folium 清单。 |
| `client.mjs` | 默认导出 `activate(folium)`：注册 visualizer `pixel-journey`（`order: 490`，`hostLayers: { background: true, subtitles: false }`），把 Folia 的歌词 / 时钟 / 字体 / 字幕 / 设置接到引擎。 |
| `settings.mjs` | 16 项 schema、上游 `PIXEL_DEFAULTS` / `LIMITS`、`optionsOf()`、i18n 提示。 |
| `panel.mjs` | 自定义设置面板。 |
| `i18n.mjs` | 五种语言文案与 `labelOf` / `translate` / `format`。 |
| `wordcolors.mjs` | Folia `wordColors` → 每行关键词区间（`keywordColorRanges` / `parseHex`；客户端使用，不进引擎包）。 |
| `vendor/pixel-engine.mjs` | 由上游真实 pixel* 源码打出的独立引擎（ES module，约 69 KB，未压缩）。 |
| `vendor/build/` | 引擎入口、改过的上游源码与其余参与打包的上游源码（AGPL 对应源码）；`README.md` 记录改动与构建方式。 |
| `preview.jpg` / `preview-transparent.jpg` | 1280×720 真实渲染截图（Chromium + 真实引擎）。 |
| `LICENSE` | AGPL-3.0 全文（复制自 Zilux2）。 |
| `README.md` | 本文件。 |

## 来源与许可

- 上游：**Zilux2 v1.3.18** — <https://github.com/KaFuuChino2006/Zilux2>，作者 KaFuuChino2006，许可证 **AGPL-3.0-only**。
- 本模组的 `vendor/pixel-engine.mjs` 是上游 `pixelWorld` / `pixelScore` / `pixelPrint` / `pixelLand` / `pixelArt` /
  `pixelRoute` / `pixelSpace` / `pixelCrossing` / `candyScore` / `candyPhrasing` 等代码的打包产物，按 AGPL-3.0 同样授权。
  完整许可证见 `LICENSE`；对应源码见 `vendor/build/`（改动清单也写在那里）。
- 对上游的最小修改：`pixelWorld.ts`（`alpha: true` + `transparent` 可选参数 + 关键词传色/辉光）、
  `pixelScore.ts`（合并平移 `keywordRanges`、给 syllable 标 `keywordColor`）、`pixelPrint.ts`
  （关键词渐变字模/缓存 key/`keywordGlow`）、`pixelRoute.ts` / `pixelCrossing.ts`（3D 踩字传色）、
  `pixelEngineEntry.ts`（引擎入口 + 字体空串修复）、`lyricFont.ts`（Folia 字体替身，不读写 localStorage）。
  其余上游源码未改。
- 模组外壳（`client.mjs` / `settings.mjs` / `panel.mjs` / `i18n.mjs` / `wordcolors.mjs`）由本移植新增，同样以 AGPL-3.0 发布。

## 已知限制

- **透明模式是平面歌词**：为了保证「只有歌词字」，透明时停用 3D 踩字与全部风景/角色/魔法；
  `scenes`、`interval`、`contrast`、`scan`、`fox`、`magic`、`camera`、`depth` 在透明模式下没有可见效果；
  `speed` 只剩进出场位移。想要 3D 踩字与风景就关闭透明背景。README 与面板说明均已写明。
- 透明模式不画 `burst` 逐字碎片与 `passage` 句间粒子（它们属于场景装饰）；`sparks` 仍控制散字与入场程度。
- 字幕选择依赖 Folia 传入的 `getDisplay()` 字段；如果宿主不提供 `subtitleContentMode`（旧版本），按
  `showSubtitleTranslation` / `hideTranslationSubtitle` 回退到译文开关。
- 静态预览只取 `staticLineIndex` 选中行，显示该行约 62% 处（最多 4.2 秒）的歌词状态；没有选中行时退回标题帧。
- `reduced-motion` 与上游一致走 `quiet`：不运镜、不闪粒子、不触发魔法，逐字点亮仍随歌词时钟推进。
- 字体变化时通过 `document.fonts` 的 `loadingdone` 与 `ready` 重排并清字模缓存；若宿主字体是网络字体，
  首次加载完成前的极短时间会用回退字族渲染。
- 没有封面取色（上游 pixelWorld 不读封面色，因此本模组不调用 `getCoverUrl`、不发网络请求）。
- 关键词着色只作用于主歌词行：标题帧、歌手名不参与；颜色只接受 `#rgb` / `#rrggbb` 十六进制（Folia 的
  `wordColors` 本身也是主题色值）；关键词匹配按 Folia 的 CJK 短语 / 拉丁词规则，不做模糊匹配。
  主题 `wordColors` 变化会重建 song 并清排版缓存（对当前句是一次重排，不重挂载）。
- 只用 2D canvas；如果宿主环境连 2D context 都创建不了，会显示本地化的失败提示。
- 浏览器验证是在本仓库自带的 Chromium 副本 harness（`ck/port-build/pixel-work/harness/`）上完成的，
  未启动实际 Folia 桌面版；harness 提供了与 `folium.d.ts` 一致的舞台 ctx 字段与尺寸/设置/显示变化回调。

## 构建（从源码重新生成引擎）

独立构建副本在 `D:\folia\ck\port-build\pixel-work\web`；`src` 是上游 `web/src` 的副本，`src/ui/lyricFont.ts`
已被 Folia 替身覆盖，`pixelWorld.ts` / `pixelScore.ts` / `pixelPrint.ts` / `pixelRoute.ts` / `pixelCrossing.ts`
含上述关键词与透明相关改动，`src/pixelEngineEntry.ts` 是本移植新增的入口。

```powershell
cd D:\folia\ck\port-build\pixel-work\web
node D:\folia\folia-major\node_modules\vite\bin\vite.js build --config vite.pixel.config.ts
# 产物 dist-pixel/pixel-engine.mjs -> 复制为 mods\pixel-journey\vendor\pixel-engine.mjs
```

`vite.pixel.config.ts`：`build.lib`（ES、entry `src/pixelEngineEntry.ts`）、`outDir: dist-pixel`、
`minify: false`（esbuild 未安装）、`publicDir: false`、`target: chrome120`。没有动态 import，不需要
`inlineDynamicImports`。Vite 8.4.2 构建成功，没有为打包器/依赖版本改动上游代码。

## 验证记录

在本机工作副本上实际执行：

| 命令 | 结果 |
| --- | --- |
| `node dev/folium/check.mjs pixel-journey`（在 `D:\folia\folia-major`） | `no problem found`（仅「未签名」提示）。 |
| `node test-behavior.mjs`（`pixel-work`） | **14/14**：原 11 项 + 新增 wordColors 区间（CJK/拉丁/重叠/非法 hex/合并平移）、关键词源码与构建产物覆盖、显著透明卡片与五语新键。 |
| `node --check` × 6（client / settings / panel / i18n / wordcolors / vendor 引擎） | 全部通过；Node 静态 import 五个模块也通过。 |
| `node run-browser-tests.mjs`（`pixel-work`，Playwright Chromium 1280×720） | **20/20**（原 19 项回归 + 新增关键词着色 1 项）。详见下。 |
| 仅用 `vendor/build/` 的源码 + 配置重新 `vite build` | 产物与 `vendor/pixel-engine.mjs` **SHA-256 完全相同**（`0f2e809a…983717`），对应源码可重建。 |

浏览器验证覆盖：

- 正常模式：canvas 512×288（默认 `detail=1`、16:9）真实绘制、100% 不透明、截图非全黑非空；
  `preview.jpg` 为 14.7s 第 4 句（带主题关键词色）的真实渲染。
- 透明模式：canvas 角点 alpha=0、83.9% 像素为全透明、仍有约 2.3 万个歌词像素；
  在浅色 / 彩色 / 深色宿主背景上分别隐藏 canvas 对照截图，确认背景像素完全等于宿主背景、歌词像素覆盖其上方，
  截图见 `shots/transparent-light|color|dark.png`。
- 运行中切换 `transparentBackground`（开→关）即时改变画布 alpha 与画面，无错误。
- 字幕：`subtitleContentMode=romanization/none`、`hideTranslationSubtitle`、`translation=0/1` 均改变画面；
  `showText=false/true` 隐藏与恢复宿主；字体从雅黑切到宋体触发重排重绘。
- **关键词着色**（新增）：14.7s 第 4 句「穿过霓虹雨巷去星河彼岸」上，空 `wordColors` → 红色「星河」→ 青色「星河」
  三张定格截图两两不同；透明平面路径改色差异约 2.9 万像素，切回普通模式 3D 踩字路径后改色差异约 1.1 万像素
  （`shots/keyword-red|cyan-transparent.png`、`keyword-red-normal.png`），全程无 console error/pageerror。
- resize：1280×720 → 800×600 → 回 1280×720，canvas 由 512×288 → 384×288 → 512×288，host 始终铺满。
- 全部 15 个参数同时写入引擎（`scenes=32, acts=2, detail=0, …`）：canvas 变为 427×240，场景/镜头/密度确实改变，无错误。
- 静态预览（`static=1`）：选中行静止渲染，连续两次截图逐字节一致；透明 + 静态亦可。
- `prefers-reduced-motion: reduce`：正常渲染、暂停后稳定，无错误。
- dispose：`__harness.dispose()` 后 canvas 与 host 被移除（只剩 harness 标记），没有 pageerror / console.error。
- 设置面板：五种语言均完整显示；en/in/vi 文本无中文残留；透明开关、三个标签页、多选掩码（1→3→7→自动、
  1→33→自动）、8 个滑杆、镜头/密度/译文、顶部透明卡片的 `role=switch` / `aria-checked` / 状态文字、
  外部 `settings.set` 同步、dispose 后不再响应、只支持 `set(patch)`
  的宿主、深色主题继承文字色，全部通过。

截图与测试脚本在 `D:\folia\ck\port-build\pixel-work\`（`shots/`、`run-browser-tests.mjs`、`test-behavior.mjs`、
`make-previews.mjs`、`harness/`）；引擎预览文件已复制到本目录根。
