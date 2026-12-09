# 听屿 Design System 1.1

柔和的背景，清晰的文字和动作，少量有明确用途的色彩。主题决定页面气质，功能色帮助识别入口，状态色表达真实状态。普通列表保留中性底色，优先将功能色用于快捷卡片、图标、选中的控制和统计数字。

## 0. 架构事实（先读）

听屿是 Capacitor WebView（React 19）+ Kotlin/Compose 双渲染器。实际由两端绘制的同类控件共享主题语义。Android Compose 独占页面的视觉由原生组件负责，React 提供数据与动作。

| 层 | WebView（React/CSS） | Compose（Kotlin） |
|---|---|---|
| 普通界面颜色 | `interfaceThemes.generated.css` 的 `--ty-ui-*`、`--ty-fn-*` | `InterfacePalette` 和 `OrdinaryPageColors` |
| 尺寸与控件 | `--ty-ui-*`、`ThemedDialog`、`OperationPanel` | `InterfaceDesign`、`NativePageDesign`、`TyPanelDims` |
| 玻璃 | `mobileGlass.css`（消费 `--ty-glass-*`） | `chromeGlass` 等材质函数 |
| 动效 | `motionTokens.ts` + `tingyuTokens.css` | `TingYuMotion.kt` |

`src/theme/interfaceThemeSpec.json` 定义主题、六组功能色、混合比例和公共尺寸。运行 `npm run theme:generate` 同步 Kotlin、WebView CSS 和启动色。编辑自定义主题和应用 AI 配色时沿用同一个原生主题引擎。WebView 读原生发布的色板，Compose 缓存当前色板派生值。

## 1. 颜色体系（语义化 Token）

| 用途 | Compose | WebView |
|---|---|---|
| 页面、普通卡片、浮层 | `backgrounds`、`card/surface`、`sheet` | `--ty-ui-page/card/sheet` |
| 正文、说明、弱化、禁用 | `ink`、`muted`、`ordinary.weak`、`disabled` | `--ty-ui-ink/muted/weak/disabled` |
| 分隔、细轮廓、焦点 | `controlDivider`、`controlStroke`、`fieldFocus` | `--ty-ui-line/border/focus` |
| 选中、链接、主操作 | `choiceSurface/choiceInk`、`ordinary.link`、`button/onAccent` | `--ty-ui-selected/accent/button/on-button` |
| 状态 | `ordinary.info/success/warning/error` | `--ty-ui-info/success/warning/danger` 及对应 `-surface` |

冰川浅色从 `#E8EFF5` 过渡到 `#F2F5F8`。普通表面以 `#F9FBFD` 为基色，浮层使用 `#FFFFFF`，正文和辅助文字分别用 `#192E3B` 和 `#526D7D`。经典深海薄荷与其他模式沿用各自的底色。自定义和 AI 配色保留用户主题的基础色，六组功能色各自和当前表面混合。

| 功能 | 颜色 | 典型位置 |
|---|---|---|
| `PLAYBACK` / `playback` | 海屿蓝 | 播放、每日推荐、最近播放、听歌足迹、背屏歌词 |
| `FAVORITE` / `favorite` | 珊瑚粉 | 收藏、喜欢的音乐、心动模式 |
| `AUDIO` / `audio` | 青屿绿 | 音效、私人 FM、平台账号入口和音频格式 |
| `LYRICS` / `lyrics` | 暮光紫 | 歌词舞台、歌词设置、外观入口 |
| `TRENDING` / `trending` | 日落橙 | 热搜、排行榜 |
| `UTILITY` / `utility` | 琥珀金 | 权益、兑换、睡眠定时 |

每组提供前景、容器、较强容器、选中和按压色。正文继续使用主次文字色。普通内容文字与有信息的标签目标为 4.5:1，大字号文字及必要控件边界目标为 3:1。Compose 在生成派生色时一次性校验背景、容器及交互色，并在需要时向高对比端调整前景。用途由文字或图标表达，开关、单选和收藏同时保留真实状态和勾选或填充。

成功用于已完成、已连接或已缓存，警告用于可恢复条件，错误用于失败或危险操作，信息用于加载提示和普通说明。禁用使用控件的实际禁用状态和次级文字。普通分组用表面、留白和轻分隔线组织，细描边只用于必要边界。变更颜色先扩展主题源与映射，再消费语义变量。

## 2. Liquid Glass

材质参数收编为 `--ty-glass-*`（CSS 侧唯一来源）：

- 标准玻璃（底栏/迷你条）：`blur(10px) saturate(1.25)` + `--ty-glass-tint` + `--ty-glass-highlight` 渐变高光。
- 导航栏加深一档：`--ty-glass-tint-nav`。
- soft-glass（播放器面）：`saturate 1.15` + `--ty-glass-tint-strong`。
- 非 Blink 降级：`--ty-glass-tint-fallback`。
- Compose 接管时 WebView 玻璃由 `composeChrome.css` 强制关闭（防双绘），Compose 侧材质在 `ChromeMaterial.kt`。

**性能红线**：父子容器不得同时执行 backdrop-filter（当前由 `[data-native-glass]`/`[data-glass-engine]` 开关链保证）；新增玻璃层前先确认没有嵌套模糊。`useLiquidGlass`（光学折射引擎）目前无引用处于休眠状态——启用属新决策，不属本规范默认。

## 2.1 Top Glass Bar（沉浸式毛玻璃顶栏）

固定顶栏本身是半透明高斯玻璃：滚动内容全幅进入顶栏后方，透过玻璃被模糊观察；玻璃强度
在底部 32dp 平滑衰减到透明（无横带、无分界线）。详见 [TOP_GLASS_BAR.md](./TOP_GLASS_BAR.md)。要点：

- 参数：`--ty-glass-top-blur 10 / --ty-glass-top-tail 32`（与 TS `TY_GLASS_TOP`、Kotlin `TyTopGlass` 三端对齐，门禁锁定）。
- 玻璃是**顶栏的材质**，不是内容侧特效；第一轮内容侧 scrim（两条横带根因）已删除并被契约测试禁止复活。
- 图层：页面背景 → 全幅滚动内容（捕获层，含对齐底色/封面氛围副本）→ 单一玻璃面 → 清晰的顶栏内容。
- 材质与底栏 Liquid Glass 同族（vibrancy+blur+同色系 tint），参数独立（顶栏 10dp 无 lens）；
  底栏材质不受影响。降级（SDK<31 或 `TOP_GLASS_BLUR=false`）= 同形状半透明底色层。

## 3. 排版

- 字体栈：`src/utils/fontStacks.ts` 与 `index.css @theme` 保持一致（唯一事实源）。
- 字号 token：`--ty-text-2xs(10) / xs(11) / sm(13) / md(15) / lg(17) / xl(20)`。**新增文字不得使用 Tailwind 任意值字号**（存量 `text-[9px]~[13px]` 逐步迁移）。
- 字重：常规 medium 500 / 半粗 semibold 600 / 粗体 bold 700；**禁止使用 `550/650` 非标准字重**（歌名/设置条目标题统一 `600`，板块标题与页面大标题使用 `700`）。
- 截断：单行 `truncate`；两行以上用 `line-clamp-2`；歌名/歌单名/歌手名超长一律截断加省略，禁止换行撑高或重叠。
- Compose 侧字号以 sp 内联（CSS 像素对齐由 `Density(cssScale)` 保证），新增原生文字优先复用 `NativePageDesign`、`TySettings`、`TyPanel` 的既有规格；主功能与确认按钮统一使用实心 `palette.button` + `palette.onAccent` 语义配色。

## 4. 布局

- 圆角等级：`--ty-radius-xs 8 / s 12 / m 16 / l 19 / xl 24 / pill 999`。迷你条裁剪容器固定 19px（与 Compose 对齐，勿改）。
- 间距：`--ty-space-1..6`（4/8/12/16/22/28）；页面左右边距 `--ty-space-5`（22px = `NativePageDesign.HomeInset`）。
- 列表行高：目录行 68dp，封面 52dp（`NativePageDesign`）。保留不同内容详情已有的宽高比例及平板栏宽。
- 底部安全区：统一消费 `--folia-main-inset-*`（原生测量值）；**禁止新代码直接用 `env(safe-area-inset-*)`**（存量 7 处迁移中）。

## 5. 图标

- 唯一图标库 lucide-react（239 处）；播放控制自绘图标（`PlaybackModeIcon`/`PlayerControlIcon`）与底栏自有 SVG 资产（`TingyuNavIcon`，深浅色双份切图）是**有意保留**的例外。
- 描边：默认 1.8，选中态 2（底栏由 CSS 统一改写，组件不要再各写 stroke-width）。
- 触控热区：≥48dp（图标本身可 24px，热区由按钮撑）。

## 6. 状态组件（新增约束）

普通列表提示复用 Compose `PageNotice`。页面接管失败使用 `NativePageFallbackPanel` 和原有重试动作。空态写明缺少哪类内容。有真实失败原因时显示故障和可执行的重试或恢复操作。加载继续复用已有进度组件，弹出反馈通过现有 toast 投影真实状态。

## 7. 设置页与普通控件的长期约束

- 设置行与快捷入口使用统一尺寸、统一描边的普通图标，默认不添加重复的圆形或胶囊形图标背景。品牌、导航、播放和特色功能图标保留各自合理差异。
- 设置页通过分组标题、留白、细分隔线与轻量容器建立层级。普通设置分组使用柔和表面和组内分隔线，分组内部优先使用列表。用户操作的选择、焦点和警告分别使用独立主题语义。
- 选中、未选中、禁用和按压状态必须具有可辨识差异。平台和分类胶囊共用 `choiceSurface`、`choiceInk`、36dp 高度和半高圆角。设置单选复用填充与文字语义，用勾选区分状态。
- 普通页面优先复用现有筛选栏、`NativePageInput`、`TyPrimaryButton`、`NativeSettingsRow` 和现有图标映射。Compose 派生语义集中在 `NativePageColors.kt`。
- 搜索框共用 48dp 高度、16dp 圆角和 20dp 图标。静息态使用 `fieldSurface`，聚焦时加 `fieldFocus`。组内分隔用 `controlDivider`，浮层细轮廓用 `controlStroke`。
- 少量固定功能可用集中定义的功能色，前景和柔和底色分别计算。功能色随活动主题调和并核对对比度。缓存警告可加图标和柔和语义底色，兼容性说明用普通辅助文字。
- 评审先核对实际页面归属，再对冰川浅色关键场景截图进行前后对比，同时抽样经典、深色、自定义及 AI 配色和手机、平板布局。

## 8. 弹层、适配与新增界面

- 普通原生操作使用 `TySheetFrame`、`TyDialogFrame`、`TyActionRow` 和 `TyPrimaryButton`。WebView 白名单内容使用 `ThemedDialog` 或 `OperationPanel`，跟随相同浮层底色与主次操作。不改拖拽、动画和返回机制。
- 普通底部弹层使用 22dp 顶圆角、20dp 横向间距和 36×4dp 拖拽提示。居中弹窗用 20dp 圆角。底部安全区继续消费当前宿主测量值，普通菜单保留勾选及危险动作样式。
- 手机与平板共用令牌。保留横屏布局、双栏导航及平板独立显示逻辑。内容在小屏或字体放大时允许换行、缩略或使用既有紧凑规格。
- 播放器主体、歌词舞台、背屏或极简歌词像素、特色底栏、封面取色、雷达封面和漫游主视觉沿用各自现有实现。性能检测的测试舞台保留既定渲染负载，普通报告面板服从主题。
- 新页面先读本规范与 [页面归属表](../ANDROID-PAGE-OWNERSHIP.md)，优先扩展现有组件。新增跨端令牌时更新主题源和本文，并运行 `npm run theme:check` 与相关语义测试。保留静态颜色、缓存计算和已有刷新频率。新增复杂持续动画、模糊或阴影需要产品功能本身的依据。

## 9. 三级色彩表现与页面衔接

Design System 1.1 将普通功能界面分为三层色彩表现。三层共享同一套主题生成链路和功能语义映射，不得在页面内另建颜色表。

### 9.1 核心功能容器

重要快捷入口、资料库三张功能卡、设置首页常用功能和具有较高操作价值的功能入口可以使用完整功能色容器。容器使用对应功能色的 surface，图标和重点文字使用 ink，按压和选中使用主题生成的 pressed、selected 语义。同级卡片必须具有一致的背景层级、图标尺寸、标题层级和内部间距。功能色面积需要保持柔和，不能扩展为整页彩色背景。

### 9.2 普通功能列表

设置分类、管理入口和高密度操作区域继续使用中性分组容器。列表图标可以使用小面积圆角方形语义容器，容器使用对应功能色的 surface，图标使用 ink。高密度二级设置页可以只使用彩色图标。禁止为每一行添加大面积彩色卡片，禁止恢复无语义的统一灰色圆形背景。

### 9.3 内容与状态强调

统计数字、选中标签、真实功能状态、文字链接、热搜排名和重要操作使用局部功能色或状态色。普通正文、歌曲名称、说明文字和密集内容列表保持中性色。功能色表达产品语义，成功、警告、错误、禁用和加载状态继续使用独立的状态色，不能用功能色替代业务状态。

### 9.4 页面衔接规则

页面上方的核心功能容器、中部统计和筛选区域、下方列表图标需要沿用同一功能语义映射。页面向下滚动后，普通区域通过图标、统计数字、选中标签或真实状态延续上方的色彩节奏，同时保持内容密度和阅读清晰度。封面本身已经提供内容色时，不再给歌曲、歌单或专辑额外添加彩色背景。不得只优化首屏而让下方内容回退到另一套视觉语言。

播放器、歌词舞台、听屿漫游、雷达封面、特色底栏和平板独立布局保留各自的成熟视觉规范。普通页面需要通过公共组件自然完成衔接，只有独立实现未覆盖时才做最小必要补齐。

## 10. 我的歌单与音乐来源

聚合歌曲行使用公共副标题。歌手文字可省略，来源文字保留专用位置，并与音质标签分享有限宽度。来源使用产品名称，例如 QQ音乐、网易云音乐和本地音乐。无法确认来源时显示「未知来源」。单平台详情页可省略重复来源。

自建歌单的歌曲行展示保存的主播放来源。多个来源使用「+N 来源」，选择面板通过勾选及文字说明标记主来源。关联记录的播放状态初始为未验证。播放器展示当前实际解析的来源。

导入、合并预览、来源选择及删除确认使用 OperationPanel 和 Compose TyPanel。多选始终有文字及选中态反馈。导入显示已读取数量和实际阶段，平台返回总量时才展示总量。删除和合并使用明确确认，来源链接与功能状态沿用各自的主题语义。
