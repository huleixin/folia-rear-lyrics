# 话语 Huayu · Folium 移植

把 **Zilux2 v1.3.18** 的「话语」歌词效果（KaFuuChino2006/Zilux2，AGPL-3.0）移植成可独立安装的 Folium 1 模组
（`mods/huayu`）。整首歌是一段聊天记录：每一句歌词是一条消息，唱到哪句就发到哪边，逐字点亮、头像、引用、
撤回、拆句、会话栏、输入条、镜头与入场/出场动效全部来自 **上游真实的 `createHuayuStage`**，不是重画的仿制品。

- 模组 id：`huayu`；visualizer 本地 id：`huayu`；排序 `order: 492`
- 宿主层：`hostLayers: { background: true, subtitles: false }`（背景交给 Folia；译文由话语自己画在气泡里）
- 最低 Folia 版本：`>=0.8.0`（`mod.json` 的 `folia`）
- 权限：`playback.control` —— 只用于点左侧「待播」列表时调用 `folium.playback.playQueueItem` 切歌
- 不含任何 `localStorage` 读写：设置全部走 Folia 的 `ctx.getSettings()` / `settings.set`

---

## 1. 安装与使用

1. 把整个 `huayu/` 目录放进 Folia 的模组目录（或在模组面板里从文件夹安装；`mod.json` 的 `preview` 指向 `preview.jpg`）。
2. 在「设置 → 模组」启用「话语 Huayu」，在「播放效果」里选择「话语」。
3. 在播放效果设置里点开自定义面板即可调整全部参数（面板见第 5 节）。

> 联系人栏点一行切歌需要 `playback.control` 权限。不授予时点行不会生效，其余功能仍然正常。

### 文件

```
mods/huayu/
  mod.json                 清单（folium 1、id huayu、权限 playback.control）
  client.mjs               Folia 接入：输入转换、关键词 ranges、手动帧驱动、透明背景、主题/封面/字体、队列与点播、清理
  wordcolors.mjs           Folia 主题 wordColors → 每行关键词区间（CJK 短语 / 拉丁词，较长目标优先）
  settings.mjs             57 项 schema、上游默认值、normalize / optionsOf / shapePool 解析
  panel.mjs                自定义设置面板（顶部透明开关 + 5 个页签 + 全部控件 + 五语）
  i18n.mjs                 五语言文案（zh-CN / zh-TW / en / in / vi）
  vendor/huayu-engine.mjs  真实引擎产物（Vite 8 构建，未压缩，target chrome120）
  vendor/build/            AGPL 对应源码：入口、修改/新增的 TS 源、构建配置、相对上游的 patch
  preview.jpg              普通模式（封面背景 + 关键词着色）实机截图 1280×720
  preview-transparent.jpg  透明模式（Folia 彩色背景透出 + 关键词着色）实机截图 1280×720
  LICENSE                  AGPL-3.0 全文（取自 Zilux2）
  README.md
```

---

## 2. 画面与功能（上游真实实现）

`vendor/huayu-engine.mjs` 由 `vendor/build/huayuEngineEntry.ts` 打包，入口直接 `export { createHuayuStage }`，
画面代码几乎逐行来自上游 `src/ui/huayu.ts` 与 `src/ui/huayuMessageMotifs.ts`。保留的功能：

- **消息气泡**：30 种形状（`bubble` 对话气泡 / `pill` 胶囊 / `card` 切角卡片 / `underline` 下划线 / `rail` 侧边线 /
  `elbow` 折线引导 / `orbit` 弧线引导 / `route` 站点引导 / `brackets` 取景框 / `wave` 声波谱 / `ticket` 票根 /
  `receipt` 撕边纸 / `ribbon` 燕尾旗 / `tab` 索引页 / `stack` 叠印卡 / `circuit` 电路引线 / `comet` 彗尾引导 /
  `needle` 唱针引导 / `stitch` 针脚 / `staff` 五线谱 / `ruler` 标尺 / `braid` 双股线 / `morse` 点划电报 /
  `postage` 邮票 / `bookmark` 书签 / `film` 胶片 / `scroll` 卷轴 / `cloud` 云笺 / `folder` 信封 / `awning` 遮阳篷）
- **4 种气泡质感**：`auto` 随曲（按封面主色现算）、`jelly` 海蓝、`cream` 奶霜、`ink` 黑莓
- **逐字跟唱**：已唱实色 / 正在唱高亮 + 辉光 / 未唱压暗，按每个字自己的起止时间连续过渡；`glow` 可关
- **宿主关键词着色（新增）**：读取 Folia 主题的 `wordColors`（`[{ word, color }]`，`#rgb` / `#rrggbb`），按
  「CJK 短语整段匹配 / 拉丁词忽略大小写整词匹配 / 较长目标优先 / 不重叠」算出每行的 UTF-16 区间，精确到**字形**：
  同一词里只染命中的几个字、没有逐词时间时也按区间切开整行；已唱用宿主给的色、正在唱时向白色提亮并参与辉光，
  弹跳/升降/逐字点亮节奏完全不变。改主题 `wordColors` 或换歌即时重建（不重挂载、不重置消息流）。
  译文、引用小字、底部草稿与本地消息保持原样，不会被关键词误染。详见第 6 节。
- **入场 / 出场**：`enter` = auto 混合 / hop 跳豆 / stretch 拉糖 / swing 摇铃，`exit` = gentle 软收 / snappy 脆收；
  过冲、弹性、上浮、滑入、鼓起、晃动角度与快慢、镜头跟随/推近/速度全部可调
- **聊天内容**：引用（`quoteChance`）、撤回（`revokeChance` / `revokeMs`，显示「你/对方撤回了一条消息」）、
  拆词（`splitWords` / `splitChars` / `splitChance`）、左右分侧（随机确定性哈希 / 交替 / 全左 / 全右）
- **头像**：左「话」右「语」可改字（最多 2 字）、可选自定义图片（data URL）、圆/圆角方；左侧无自定义图时用当前歌曲封面
- **会话栏**（`showContacts` / `railScale`）：读取 Folia 播放队列，优先读取包含当前曲目的分页，显示当前曲目前 5 首到之后的一页（最多 200 首），
  点一行调用 `playQueueItem` 切歌；点「待播」标题可收起；滚轮滚动；当前行高亮与「播放中」
- **输入条**（`showComposer`）：透明 textarea 叠在 canvas 输入条上，支持中文输入法、选区、粘贴；草稿逐字打出
  （`draftTyping`）；**回车真的发送**，作为「我方」消息插入当前聊天长卷；右侧圆钮发送；Esc 失焦
- **会话窗**（`chatWindow`）：标题、`x / y 条`、进度条；翻译、双勾、时间戳、正在输入三点、头像等各有开关
- **自动切换会话预留项**：`autoSwitchChat` / `switchGapSec` / `switchMs` 按上游 normalize 保留并出现在面板里；
  上游 1.3.18 的舞台本身并未实现自动切换（这三个键在 `huayu.ts` 里没有读取），本移植保持同样行为，见「已知限制」

---

## 3. Folia 专用：透明背景（`transparentBackground`）

**默认 `true`。** 上游默认 `bgMode: 'off'` 本来就是透明底，所以默认画面与上游一致。

- 打开时 `optionsOf()` **强制把 `bgMode` 映射为 `'off'`**：不画封面底，`.lyrics-stage.is-huayu.is-bg-off` 去掉
  根节点的浅色渐变，画布每帧 `clearRect` 后只画气泡 / 头像 / 文字 / 会话栏 / 输入条；`.huayu-host` 从不铺任何底色。
  Folia 自己的背景（壁纸、渐变、斜纹……）从气泡之间和整个聊天区透出来。
- 关闭时按上游 `bgMode` 走：`cover` = 当前歌曲封面放大 + 上游那层很淡的亮场蒙版（`preview.jpg` 就是这个模式，
  它会把 Folia 的背景和调试标记盖住）；`off` = 仍是透明底。
- 面板顶部最醒目的主开关 **「透明背景 · 透出 Folia 自己的背景」** 常驻：2px 强调色边框 + 加粗大标题 +
  82px 宽的大号「开启 / 关闭」按钮 + 实时状态胶囊（「已开启：Folia 背景直接透出」/「已关闭：按「背景」项显示」）。
  打开时外观页的「背景」项仍可点击保存（供关闭透明后使用），但旁边明确提示「被强制为关闭」。
- 透明模式不会改气泡 / 文字 / 头像 / 输入条本身的实色（这些是主体）；会话栏底板本来是 4.5% 的淡渐变，
  输入条是 97% 白胶囊，都会保留。若 Folia 背景是非常浅的纯色，输入条仍然可读。

`preview-transparent.jpg` 的截图里可以直接看到测试背景的渐变、45° 斜纹和「FOLIA · OWN BACKGROUND」标记；
`preview.jpg` 是同一时刻关闭透明并选「封面」的画面对照。

---

## 4. 全部参数（57 项）

`SETTINGS` 一共 **57** 项 = 上游 `DEFAULT_HUAYU_SETTINGS` 的 **56** 个字段 + Folia 的 `transparentBackground`。
`shapePool` 在 Folia schema 里是逗号分隔文本（30 种形状 id 多选，面板画成 30 个多选按钮），`optionsOf()` 会
归一化成上游的 `HuayuShape[]`；头像图片是 data URL 文本，由面板的选文件 / 粘贴处理。

类型 / 范围 / 步进 / 默认值严格对齐上游 `DEFAULT_HUAYU_SETTINGS` 与 `normalize`（`readNumber` / `readInt` /
`readBool` / `readOneOf` / `readAvatarText` / `readImage` 的兜底差异也照抄：例如 `normalize({})` 的
`randomShapes` 默认 `false`、`shapeChance` 默认 `100`、缺 `shapePool` 时 30 种全选；`optionsOf(DEFAULTS)`
则精确等于上游 `DEFAULT_HUAYU_SETTINGS`）。

| key | 面板标签 | 类型 / 范围 / 步进 | 默认值 |
|---|---|---|---|
| **布局** | | | |
| `fontScale` | 字号 | number · 0.7–1.7 · step 0.02 | 1 |
| `visibleCount` | 同屏条数 | number · 3–14 · step 1 | 6 |
| `baseRatio` | 落点高度 | number · 0.45–0.92 · step 0.01 | 0.755 |
| `widthRatio` | 气泡宽度 | number · 0.3–0.82 · step 0.01 | 0.56 |
| `radius` | 圆角 | number · 0.15–1.3 · step 0.05 | 1 |
| `sideMode` | 分侧方式 | select：`random` 随机 / `alternate` 交替 / `left` 全左 / `right` 全右 | `random` |
| `quoteChance` | 引用概率 | number · 0–1 · step 0.02 | 0.34 |
| `splitWords` | 拆词 | boolean | true |
| `splitChars` | 拆词字数 | number · 4–20 · step 1 | 6 |
| `splitChance` | 拆句概率 | number · 0–1 · step 0.05 | 0.75 |
| **界面** | | | |
| `chatWindow` | 会话窗口 | boolean | true |
| `showContacts` | 待播列表 | boolean | true |
| `railScale` | 会话栏宽度 | number · 0.7–1.6 · step 0.05 | 0.9 |
| `autoSwitchChat` | 自动切换会话 | boolean（保留项，见限制） | true |
| `switchGapSec` | 切换停顿 | number · 2–20 · step 1（秒；保留项） | 2 |
| `switchMs` | 切换过渡 | number · 140–900 · step 10（毫秒；保留项） | 320 |
| `showComposer` | 输入框 | boolean | true |
| `draftTyping` | 草稿打字 | boolean | true |
| **外观** | | | |
| `bgMode` | 背景 | select：`cover` 封面 / `off` 关闭 | `off` |
| `shape` | 消息形状 | select（30 项，见上） | `bubble` |
| `randomShapes` | 逐句随机形状 | boolean | true |
| `shapeChance` | 整体触发概率（%） | number · 0–100 · step 1 | 100 |
| `shapePool` | 参与随机的形状（可多选） | text（逗号分隔 id） | `underline,rail,elbow,orbit,route,brackets,wave` |
| `bubbleStyle` | 气泡外观 | select：`auto` 随曲 / `jelly` 海蓝 / `cream` 奶霜 / `ink` 黑莓 | `auto` |
| `bubbleAlpha` | 气泡浓度 | number · 0.25–1 · step 0.01 | 1 |
| `unlitOpacity` | 未唱字亮度 | number · 0.1–0.75 · step 0.01 | 0.4 |
| `glow` | 辉光强度 | number · 0–2 · step 0.05 | 1 |
| `tilt` | 气泡倾角 | number · 0–2 · step 0.05 | 1 |
| `sendGrowMs` | 发送撑开 | number · 80–700 · step 10 | 260 |
| `revokeMs` | 撤回时长 | number · 120–900 · step 10 | 340 |
| `revokeChance` | 撤回概率 | number · 0–1 · step 0.02 | 0.12 |
| `showTranslation` | 显示译文 | boolean | true |
| `showTicks` | 已读双勾 | boolean | true |
| `showTime` | 时间戳 | boolean | true |
| `showAvatar` | 头像 | boolean | true |
| **头像** | | | |
| `avatarShape` | 头像外框 | select：`circle` 圆形 / `squircle` 圆角方 | `circle` |
| `avatarLeftText` | 左侧头像字 | text（最多 2 字，空 → 默认「话」） | `话` |
| `avatarRightText` | 右侧头像字 | text（最多 2 字，空 → 默认「语」） | `语` |
| `avatarLeftImage` | 左侧头像图片 | text（`data:image/…`，≤ 900 000 字符） | （空） |
| `avatarRightImage` | 右侧头像图片 | text（`data:image/…`，≤ 900 000 字符） | （空） |
| **动效** | | | |
| `enter` | 入场动画 | select：`auto` 混合 / `hop` 跳豆 / `stretch` 拉糖 / `swing` 摇铃 | `auto` |
| `exit` | 出场动画 | select：`gentle` 软收 / `snappy` 脆收 | `gentle` |
| `cameraStrength` | 镜头跟随 | number · 0–1 · step 0.05 | 1 |
| `cameraZoom` | 镜头推近 | number · 0–1 · step 0.02 | 0 |
| `cameraZoomSpeed` | 推近速度 | number · 0.15–3 · step 0.05 | 2.25 |
| `enterMs` | 入场时长 | number · 100–700 · step 10 | 700 |
| `enterRise` | 上浮距离 | number · 0–3 · step 0.05 | 2 |
| `enterDrift` | 滑入距离 | number · 0–3 · step 0.05 | 3 |
| `overshoot` | 入场行程 | number · 0–2.2 · step 0.02 | 2.2 |
| `elasticity` | 弹出弹性 | number · 0–2 · step 0.02 | 0.88 |
| `enterElastic` | 入场弹性 | number · 0–2 · step 0.02 | 0.74 |
| `popDepth` | 鼓起幅度 | number · 0–0.5 · step 0.01 | 0.5 |
| `swayAngle` | 晃动角度 | number · 0–12 · step 0.1 | 12 |
| `swaySpeed` | 晃动快慢 | number · 0.4–2.2 · step 0.05 | 0.55 |
| `riseSpeed` | 滚动速度 | number · 4–28 · step 0.5 | 13 |
| `showTyping` | 正在输入 | boolean | true |
| **Folia 扩展（面板顶栏）** | | | |
| `transparentBackground` | 透明背景 · 透出 Folia 自己的背景 | boolean；打开时强制 `bgMode='off'` | true |

枚举中文名与说明（如 30 种形状名 + 一句话描述、4 种气泡质感、入场/出场、头像外框、背景）都在面板里做成了
按钮，`title`/`aria-label` 带完整说明；`transparentBackground` 在 schema 里排第一，面板顶栏单独一组。

---

## 5. 自定义设置面板

- **顶部**：「话语设置」+「Folia 扩展」徽标 + 说明；**透明背景 · 透出 Folia 自己的背景** 主卡片：15px 加粗标题、
  2px 强调色边框 + 阴影、82px 宽大号「开启 / 关闭」按钮、实时状态胶囊和完整提示；当前被覆盖时的说明。
- **五个页签**（按上游 `huayuSettingsPanel.ts` 的分组）：布局 / 界面 / 外观 / 头像 / 动效；键盘 ←/→ 可换页。
- **全部 57 项**都能操作：
  - 滑杆：32 个，`input[type=range]`，实时写值；右侧显示带单位的数值（`1.25×`、`75.5%`、`320 ms`、`2 秒`、`12.0°`、`6 条`、`6 字`）
  - 开关：12 个（外加顶栏透明开关）
  - 单选 / 多选：`sideMode`、`bgMode`、`bubbleStyle`、`enter`、`exit`、`avatarShape`；**30 种 `shape` 单选**与
    **30 种 `shapePool` 多选**各一组按钮（`aria-pressed` / 计数「已选 n 项」）；`randomShapes` 关闭时两个形状区
    变淡但仍可编辑（提示用户需要打开才会随机）
  - 文本：`shapePool` 的 30 个按钮即多选控件；头像字 2 个（最多 2 字，空 → 默认字）；头像图片 2 组
- **头像图片**：
  - 「选图片…」打开隐藏的 `input[type=file] accept="image/*"`，用 `FileReader.readAsDataURL` 读成 data URL；
    校验 `data:image/` 前缀与 **900 000 字符**上限（与上游 `readImage` 一致），超限/非法会给出当前语言的错误提示，不改值；
  - 显示 38×38 预览缩略图（`object-fit: cover`）、`已设置/未设置` 状态；「清除」清空并隐藏缩略图；
  - 另有「粘贴 data URL」输入框 + 「应用 data URL」按钮（回车也可应用）；也会校验并显示同样的错误。
- **同步**：宿主 `settings.onChange` / 外部 `settings.set` 后面板立即回读（不抢输入焦点）；面板写入会立刻驱动舞台。
- **恢复默认**：底部按钮写入 `DEFAULTS`（上游默认值 + `transparentBackground: true`），并提示「已恢复为上游默认值」。
- **兼容两种宿主**：`settings.set.length >= 2` 时按 `set(key, value)` 调用，否则按 `settings.set({ key: value })`；
  恢复默认在两种模式下都逐项/整包正确写入。
- **样式**：`color: inherit` + `color-mix(in srgb, currentColor …)`，强调色取 `--folium-accent` / `--st-accent` 回退，
  浅色与深色主题都可读；`focus-visible` 有可见焦点环；`aria-label` / `role=group|radiogroup|tablist` / `aria-live` 齐全。

---

## 6. Folia 接入细节

| Folia 输入 | 用法 |
|---|---|
| `ctx.lines` / `ctx.song` | 转成上游 `LumiereSongInput`：`trackKey`、`title/artist/album`、`coverUrl`、`durationMs`、`lyricOffsetMs: 0`（Folia 的 `lyricTime` 已含用户偏移，不再二次偏移）、逐行 `timeMs`/`durationMs`/`text: fullText`/`translation`/`words(startMs,endMs,spaceBefore)` |
| 译文 | 跟随 Folia 副字幕模式（`subtitleContentMode`：translation / romanization / none；`hideTranslationSubtitle` / `showSubtitleTranslation`）。是否在气泡内显示仍由话语的 `showTranslation` 决定，所以 translated 文本在非 none 模式下始终传入 |
| `ctx.lyricTime.get()` | `* 1000` 作为歌词时钟（毫秒） |
| `ctx.staticMode` / `staticLineIndex` | 只送选中那一行，时钟固定在该行 `timeMs + durationMs - 50`；入场/镜头/草稿先收敛到稳态再定格 |
| `ctx.isPaused()` | 暂停时先收敛再冻结时间；固定时刻按同一帧重绘（封面/取色等异步资源、输入与队列变化仍可见），恢复后继续 |
| `ctx.onFrame` | 引擎以 `manual: true` 创建，**不自己起 `requestAnimationFrame`**；宿主回调里调用 `stage.render(frameNow)` |
| `ctx.onResize` + `ResizeObserver` | 舞台自带的 `ResizeObserver` 更新 `viewWidth/viewHeight/dpr/canvas`；客户端的 observer 标记下一帧按新尺寸重排并重绘（暂停/静态时同样生效） |
| `ctx.onChange` | 同步设置（`settingsKeyOf` 比较）、主题、**`theme.wordColors`**、封面、`showText`、副字幕模式、播放队列（`queueChanged` / `songChanged` 事件） |
| `ctx.getDisplay().showText` | 为 `false` 时 `host.style.visibility='hidden'` 并暂停绘制；恢复时重新收敛 |
| `ctx.getTheme()` | 主色 `primaryColor/accentColor/secondaryColor/backgroundColor` 传上游 `setTheme`；`wordColors` 经 `wordColorsOf` 净化后交给 `keywordColorRanges` 生成每行 `keywordRanges`；`folium.theme.resolveFontStack(theme)` 解析后的完整字体栈通过 `fontFamilyStack` 传入（`setTheme` 里包成完整 CSS 栈）；字体加载完成后重新排版 |
| 主题关键词 `wordColors` | 每次 `toZiluxSong` 时对每行 `fullText` 调 `keywordColorRanges(text, wordColors)` 得非重叠区间（`startOffset/endOffset` 为 UTF-16 偏移）附到 `song.lines[].keywordRanges`；`wordColorsKeyOf` 变化（换主题 / 改词 / 改色 / 清空）时重建 `song` 并 `stage.setSong()`，保留消息流位置、清 `layoutCache` 与长卷累计高度缓存。**不请求任何新数据**，只用当前主题 |
| `ctx.getCoverUrl()` | 传入 `coverUrl`；封面色 `coverColorsOfUrl`（上游算法移植，`<img crossOrigin>` → 40×40 采样 → 量化）驱动 `bubbleStyle='auto'`；封面迟到/换封面时用令牌防止旧结果覆盖新的 |
| Folia 播放队列 | `folium.playback.getQueue({limit:200})` 喂给舞台的「待播」栏；`currentIndex` 不在这一页时按它重新取一页，`currentIndex === -1` 时把 `ctx.song` 作为末尾临时当前项，不会误高亮队列第一首；当前曲目以 `ctx.song` + `ctx.getCoverUrl()` 兜底（`kind==='stage'` 或无播放服务时只列当前曲目）；点行 → `playQueueItem(index)` |
| `ctx.audio` | 话语的动效完全由歌词时钟驱动，不直接读音频能量 |
| 清理 | 返回的 disposer：`offFrame/offResize/offChange`、事件订阅、`ResizeObserver.disconnect`、`document.fonts` 监听、`stage.deactivate()+dispose()`（清 rAF/timer/listeners/DOM）、`host.remove()`、复位全局适配层与点播回调 |

其他实现要点：

- **手动驱动**：上游 `renderFrame()` 的 `now` 默认取 `performance.now()`；手动模式下由客户端累积单调 `frameNow`（内部基准从 1000ms 起，避免引擎把 `lastFrameAt=0` 当成首帧而反复推进静态画面）。
  进入暂停/静态或换歌/重置消息流时用**临时时钟**步进 96 帧把入场/镜头/草稿推到稳态，之后输入、滑杆、尺寸等更新只需 64 帧短收敛；临时时钟不会永久推进共享的 `frameNow`，所以暂停时打字发送不会把本地消息的入场动画提前走完。手动发出的本地消息 `bornAt`
  也取同一时钟（上游原来用 `performance.now()`），保证暂停时发送也能正常入场。
- **封面主色延迟加载**（Folia 适配）：只在 `bubbleStyle='auto'` 时取封面色；同一首歌换封面会重新取；旧请求用令牌丢弃。
- **关键词着色（Folia 适配，新增）**：
  - `Glyph` 增加可选 `color`；`glyphsOf` 先按顺序在 `line.text` 里找每个 word 的起始偏移（找不到时回退再找一次，仍找不到则该词不染色、排版照旧），用关键词区间边界把 word 切成 pieces，每段带 `color`，时间按字符长度在词的原 `[startMs,endMs]` 内线性插值；
  - `line.words.length === 0` 时整行仍是字形来源，但若有关键词则按区间切段（不再整行一个 glyph），时间在行 `[timeMs, timeMs+durationMs]` 内按字符比例插值，绝不会把只命中一部分的整句染掉；
  - `splitWideGlyph`（超宽词按字拆）复制 `color`，`wrapGlyphs` 的 trim 用对象展开自然保留 `color`；`paintBubble` 只对 `layout.rows` 走 `drawGlyphRow`，译文行 / 引用块 / `paintLocals` 的 glyph 都不带 color，保持原样；
  - `drawGlyphRow`：`glyph.color` 存在时 `body = glyph.color`，`hot = blendColor(glyph.color, '#ffffff', 0.42)`；已唱用宿主色，正在唱在 body→hot 间按 heat 混合并用于 `shadowColor` 辉光；未唱亮度、抬升、缩放、逐字 ramp 一律沿用上游公式；
  - `splitSong` 拆句时把原句关键词区间映射到分段：按词在原文中的位置得到分段每个字符的原文偏移，跨拆句边界的关键词两边各自保留属于自己的一段；`splitWideGlyph` / 换行因此可能改变行高，`setSong` 同 key 分支会清 `layoutCache` 并重置 `spanKey`，`resetStream` 也清 `spanKey`；
  - 主题的 `wordColors` 变化只走 `setSong`（不 `resetStream`），所以当前气泡 / 镜头 / 输入草稿不被打断；暂停 / 静态时下一帧按固定时钟重绘即可看到新色。
- **宿主字体（确认）**：`client.mjs` 只通过 `folium.theme.resolveFontStack(theme)` 解析 Folia 当前歌词字体栈，包成 `fontFamilyStack: [stack]` 交给上游 `setTheme`；上游 `setTheme` 用它拼 `fontFamily`，`ctx.font = fontOf(...)` 时即完整宿主栈。模组**没有内置任何字体文件**、没有 `@font-face` / `new FontFace`、没有自定义字体设置项；上游的 `DEFAULT_FONT_STACK` 仅在 `resolveFontStack` 拿不到时兜底。`document.fonts` 加载完成后按新字形重排。浏览器测试用切换 `resolveFontStack` 验证画面随宿主字体变化。
- **「待播」标题点击**：上游在没有注入 `settings` 时直接写 localStorage；Folia 不允许从舞台上下文写设置，因此加
  `onHideContacts` 回调，只收起当前挂载的会话栏（不落盘），面板里的「待播列表」仍是持久开关。任何设置刷新都会
  重新按 `showContacts` 应用；想持久关闭请用面板开关。
- **修复的上游运行时缺陷**：运行中把 `showContacts` 关掉时 `railW` 立刻归零而 `railAlpha` 还在淡出，上游会拿负宽度
  调 `roundRect` → `arcTo` 抛 `IndexSizeError` → 整帧失败、舞台 `.is-failed` 隐藏。Folia 构建副本在 `paintRail`
  加了 `railW <= 0` 的保护（见 `vendor/build/huayu.ts.patch`）。在窗口宽度从 ≥760 缩到 <760 时也会触发，同样修复。
- **不改写内容**：气泡、形状、动画、拆句/引用/撤回抽签、分侧哈希、镜头公式都来自上游；修改只限导入替身、
  手动渲染入口、本地化文案、封面迟到/负宽度保护、待播标题回调、关键词字形分段与着色。

---

## 7. 五语言 i18n

- 语言：`zh-CN` / `zh-TW` / `en` / `in`（印尼语）/ `vi`（越南语）；`normalizeLocale` 把 `zh_CN`、`zh-HK`、`id`、`vi-VN` 等归一。
- 覆盖：
  - 注册 label「话语」、面板标题/徽标/页签、恢复默认/提示/错误、按钮（选图片/清除/粘贴/应用…）
  - 顶部主开关新增可见文案：**「透明背景 · 透出 Folia 自己的背景」** 标题，以及状态胶囊
    「已开启：Folia 背景直接透出」「已关闭：按「背景」项显示」（五语齐备，`en/in/vi` 无中文）
  - 全部 57 个设置的 `label`、`description`、`group`
  - 所有枚举选项名称 + 说明：4 种分侧、2 种背景、30 种形状、4 种气泡外观、4 种入场、2 种出场、2 种头像外框
  - 舞台上直接画的文案：待播 / 播放中 / 未知歌手 / 发消息… / 话语 / 你撤回了一条消息 / 对方撤回了一条消息 /
    话语输入（aria-label）/「条」「字」「秒」单位 / 渲染失败提示
- 文案键是中文原文（缺译回退英文再回退原文）；`labelOf()` 给 Folia schema 输出五语 `FoliumLabel`。
- 舞台语言在每帧通过 `document.documentElement.lang`（回退 `navigator.language`）读取；面板用 `panelCtx.locale`
  （回退 `document.documentElement.lang`）。
- **默认头像字「话 / 语」是上游数据默认值**（`DEFAULT_HUAYU_SETTINGS.avatarLeftText/RightText`），在五种语言下都保持
  这两个字，以保证默认画面与上游一致；它们之外的所有界面文案在 `en/in/vi` 中都不含中文（校验脚本会检查全部
  `STRINGS`、schema 文案、面板 `textContent` / `title` / `placeholder`）。

---

## 8. 验证

所有验证都在构建工作区 `D:\folia\ck\port-build\huayu-work\` 完成（不随模组分发，也不修改共享 harness）：

| 命令 | 覆盖 |
|---|---|
| `node dev/folium/check.mjs huayu`（在 `folia-major` 下） | 清单/文件/权限/API 文本检查：**0 problem** |
| `node --check client.mjs settings.mjs panel.mjs i18n.mjs wordcolors.mjs vendor/huayu-engine.mjs` | 全部语法通过 |
| `node verify.mjs`（huayu-work） | **51 项断言**：57 键 = 上游 56 + 透明；默认/范围/步进/整数/枚举与上游一致；**500 组 fuzz 输入与真实引擎导出的 `normalizeHuayuSettings` 逐项 deepEqual**；边界/整数/图片 data URL/头像字/shapePool；`optionsOf` 透明强制映射；五语文案全覆盖/CJK 泄漏/面板键/literal 扫描；`formatSlider` 单位；客户端导出；**关键词桥 `keywordColorRanges`（相邻中文短语 / 多出现 / 重叠较长优先 / 拉丁整词忽略大小写 / 非法色过滤）、`wordColorsOf` 净化与 key 变化、client 接入点、宿主字体（`resolveFontStack`、无 `@font-face`/无字体文件）** |
| `node browser-test.mjs`（huayu-work，需 `harness/server.mjs` 起在 127.0.0.1:4176） | **53 项断言全部通过**（`EXIT=0`，真 Chromium 1280×720，**覆盖第 1–9 节**）：默认挂载与透明模式、运行时切透明/封面强制、视觉设置逐项改变画面（哈希/像素统计）、57 项逐一写入、静态预览定格 + showText + resize、暂停冻结与恢复、输入条真实输入/回车发送、待播栏点播与标题收起、设置面板（五语、结构、滑杆单位、30+30 形状、文件 → FileReader data URL、缩略图、900 KB 超限、粘贴、清除、恢复默认、两种 `set` 签名）、dispose 清理；**新增第 9 节：主题 `wordColors` 精确着色（相邻两色 / 无逐词时间的整行只染 3 字 / 多字词只染「明天」/ 关闭拆词仍精确）、改色与清空即时生效、新关键词即时生效、宿主字体切换改变画面且无内置 `@font-face`**；全程无 console.error / pageerror |
| 预览 | `make-previews.mjs` 真实渲染后转 JPG：`preview.jpg`（透明关 + 封面）与 `preview-transparent.jpg`（透明开，Folia 背景透出），均 1280×720 |

> 预览截图在本地测试 harness 上拍摄：测试背景是浅色渐变 + 45° 斜纹 +「FOLIA · OWN BACKGROUND」标记（模拟
> Folia 自己的背景）；歌曲、队列、六张封面是 harness 注入的测试数据；`sideMode` 设为 `alternate` 以便同屏看到
> 左右两侧；其余为上游默认值（透明模式默认开启）。本轮预览使用 harness 的 `?kw=1` 关键词测试歌单，所以能看到
> 「那句」(蓝)「歌词」(紫) 与「备忘录」(红) 的宿主关键词着色；`preview.jpg` 用同一时刻的封面背景做对照。

`browser-test.mjs` 的测试用 harness（`huayu-work/harness/harness.html`）是共享 harness 的副本，另加了：
Folia 播放队列/点播/事件、六张专辑封面测试图、暂停/时间/开关/设置面板宿主、`set(key,value)` 与 `set(patch)` 两种
访问器及写入日志、`setWordColors()`（改主题 `wordColors`）、`setFont()`（改宿主字体栈与 `resolveFontStack`），以及
`?kw=1` 的关键词测试歌单（第 3 句无 `words`；第 8 句按「晚安 / ， / 明天见」分组，用来验证无逐词时间整行与多字词的精确切分）。
默认页面保持原 8 句 / 14 段结构，不影响既有断言。共享 harness 未被改动。

---

## 9. 来源与许可

- **上游**：KaFuuChino2006/Zilux2，版本 **v1.3.18**，`web/src/ui/huayu.ts`、`huayuSettings.ts`、`huayuMessageMotifs.ts`、
  `huayuSettingsPanel.ts`（仅作分组/文案参考）、`src/styles/app.css` 中 `.lyrics-stage.is-huayu` 相关规则。
- **许可**：AGPL-3.0（见 `LICENSE`，取自 Zilux2 仓库）。本模组是衍生作品，同样以 AGPL-3.0 发布。
  对应源码见 `vendor/build/`：
  - `src/huayuEngineEntry.ts`（新入口）、`src/ui/huayuFoliaAdapter.ts`（新适配层）、`src/ui/huayu.ts`（修改）、
    `src/ui/huayuSettings.ts`（末尾导出 normalize）、`src/ui/huayuMessageMotifs.ts`（原样）、`src/ui/lyricFont.ts`（Folia 字体替身，来自移植工作区）、
    `vite.huayu.config.ts` / `package.json` / `tsconfig.json`
  - 相对上游的 diff：`huayu.ts.patch`、`huayuSettings.ts.patch`、`lyricFont.ts.patch`
  - 复现构建：把 `src/` 覆盖到 Zilux2 v1.3.18 的 `web/src/`（其余上游文件保持不变），执行
    `node <vite>/bin/vite.js build --config vite.huayu.config.ts`（Vite 8，`minify:false`、`publicDir:false`、
    `lib es`、`inlineDynamicImports`、`target chrome120`）。产物即 `vendor/huayu-engine.mjs`。
- **移植/新增部分**：`client.mjs`、`settings.mjs`、`panel.mjs`、`i18n.mjs`、`wordcolors.mjs`、`README.md`、适配层与入口、上述最小修补，
  以及 `vendor/build/` 的构建配置。
- 字体：沿用 Folia 当前歌词字体栈（`folium.theme.resolveFontStack`）；没有字体时退回上游默认字族；
  **不新增、不内置任何字体文件**，无 `@font-face` / `FontFace`，也没有字体设置项。
- 关键词桥 `wordcolors.mjs`：算法同 Folia 内置 `buildWordColorRanges` 语义，也与 `candy-flight` 的 `candyFolia` 桥一致
  （CJK 短语 / 拉丁词、较长目标优先、非重叠、按起点排序），纯函数、不读取其它数据。
- 封面取色算法：与 `mods/candy-flight/palette.mjs` 同源的 Zilux2 `coverColors.ts` 纯前端部分（已在适配层内联，
  不依赖其他模组）。

---

## 10. 已知限制 / 行为说明

1. **`autoSwitchChat` / `switchGapSec` / `switchMs` 不产生自动切换**：上游 1.3.18 的 `huayu.ts` 没有读取这三个键
   （只在 `huayuSettings.ts` 里定义/归一化），本移植原样保留并在面板中提供与诚实提示。实际播报始终按歌词时间轴连续进行；
   切歌请点左侧「待播」列表，或由 Folia 自己的切歌控制。
2. **Folia 播放队列的歌曲没有时长**：待播栏每行的时长小字（`clockText(track.durationMs)`）在拿不到时长时不画，避免
   `NaN:NaN`（上游在 Zilux2 里有 `durationMs`）。「播放中」和封面色块仍显示。
3. **待播栏只取当前曲目前后一页（最多 200 首）**：先取 `getQueue({limit:200})`，当前曲目不在其中时按 `currentIndex` 以它为中心重新取一页；极长队列不会一次全列。当前曲目不在队列（`currentIndex === -1`）时把它作为末尾临时项展示，不把它当成队列第一首。
4. **点「待播」标题收起不是持久设置**：只作用于当前挂载；下一次任何设置刷新或重新打开后按 `showContacts` 恢复。
   要永久关闭请用面板里的「待播列表」开关。
5. **`showContacts` 的实时关闭**：已在本移植修复上游的负宽度崩溃（见第 6 节）；如果关闭瞬间还有淡出动画，本移植会直接
   归零并停止绘制会话栏，不保留收缩过渡（上游的过渡实际也因宽度归零而不可见）。
6. **静态预览**：固定在当前行末 `-50ms`；若该行的撤回抽签命中，按时间公式此时可能已开始/处于撤回状态（显示小字而不是
   气泡），这是上游的时间学行为，不是静态模式的问题。静态/暂停期间每帧仍以固定时钟重绘（不推进动画），以便封面、
   取色、输入等异步/交互变化立即可见；这比完全停帧多一些绘制开销。
7. **封面取色依赖 CORS 可读**：跨域且无 CORS 头的封面会让 `getImageData` 受污染，取不到主色时 `auto` 退回 Folia 主题强调色；
   左侧默认封面头像若同源/可加载仍会显示。
8. **字体**：`document.fonts` 加载完成后会按新字体重新排版；若宿主在挂载后换了字体但既没有触发 `ctx.onChange` 也没有
   触发 `loadingdone`，舞台不会自动重排（Folia 正常会重挂载/触发 onChange）。
9. **`prefers-reduced-motion`**：上游舞台自己读 `window.matchMedia('(prefers-reduced-motion: reduce)')` 来缩短入场/关镜头，
   本移植未覆盖；Folia 主题的 `animationIntensity` 上游舞台也不读取。默认入场仍按设置执行。
10. **默认 `shapePool` 是 7 种线条形状**（上游默认）：默认随机抽到的都是下划线 / 路线 / 括号等线条样式，实心气泡需要把
    `randomShapes` 关掉用固定 `shape`（默认 `bubble`），或把实心形状加入池子。这是上游默认的观感，不是丢参数。
11. **正常模式「封面」很淡**：上游在封面上压了 84–92% 的亮场蒙版（`preview.jpg` 可见），不是本移植的改动；想要纯 Folia
    背景请保持透明背景开启或选 `off`。
12. **输入条**：回车发送的本地消息只存在于当前舞台的聊天流里（不写入任何持久数据、不改变播放队列）；它按「我方」
    右对齐气泡插入当前长卷，切歌/重建后消失。输入法候选/组合由原生 textarea 处理，舞台仍用 canvas 重绘草稿。
13. **`auto` 气泡外观**实际是「随曲」：按当前封面主色现算一套配色（收信极浅纸色、发信同色压深一档），同一首歌固定；
    封面取色失败或无封面时退回 Folia 主题强调色（与上游代码一致）。上游设置提示里「按歌名从三种质感里抽一种」与
    代码不符，本移植的面板提示已改成实际行为；预设质感仍由 `jelly / cream / ink` 三套色板提供。
14. **播放控制权限**：若用户拒绝 `playback.control`，待播栏仍显示队列但点击不会切歌（客户端会捕获并忽略拒绝）。
15. **模组只在 Folia 客户端渲染进程运行**；导出窗口/无播放服务的预览里，队列退化为只列当前曲目；`ctx.getCoverUrl()` 为空时
    左侧头像退回渐变字头像、背景 `cover` 退回浅色渐变底。
16. **关键词着色范围**：只作用于气泡主歌词的字形；译文、引用块、草稿、本地发送消息、待播栏、标题都不染色（按需求保持原样）。
    关键词只认主题 `wordColors` 里的 `#rgb` / `#rrggbb`（其它写法被过滤）；中文目标按 `line.fullText` 原样子串匹配，
    拉丁目标按 `\w+` 整词匹配（不匹配词中片段）。`wordColors` 与 `line.fullText` 对不上（源文本被改写）时对应词不着色，
    排版不受影响。没有逐词时间 / 歌词源与 `fullText` 词表不一致时，着色时间只能按字符比例插值（近似），动画公式不变。
    宿主给的色直接用作已唱正文色；在 `jelly`（深色）等气泡底上是否足够对比取决于 Folia 主题配色，本移植不自动改色，
    仅在「正在唱」时向白色提亮并参与辉光。**字体**同理：完全按 Folia 当前字体栈渲染，不在模组内替换/打包字体。

---

## 11. 构建与测试环境（开发机记录）

- 构建工作区：`D:\folia\ck\port-build\huayu-work\`（`web/` 为 Zilux2 `web/src` 的副本 + 修改；`dist-huayu/` 为产物；
  `harness/` 为测试 harness 副本与测试图片；`shots/` 为中间截图；`verify.mjs` / `browser-test.mjs` / `make-previews.mjs` 为验证脚本）。
- Vite：`D:\folia\folia-major\node_modules\vite`（v8.4.2）；引擎包 113.50 kB（未压缩，gzip ≈ 36.4 kB）。
- 构建产物 SHA-256 与 `vendor/huayu-engine.mjs` 一致；`check.mjs` 只读文件夹，不会改其他模组或仓库。
- 最终引擎：`huayu-engine.mjs` 113 505 bytes，SHA-256 `ADFD5D998346EB15B9B7BA4D217558A67563CD5F9D5CBC5CCC76F0D390488532`。
