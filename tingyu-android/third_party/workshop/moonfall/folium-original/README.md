# 月落星阶 Moonfall

Folia / Folium 1 的「月落星阶」歌词舞台。沿螺旋金阶穿过月相、星海与极光，歌词沿环弧逐字点亮、随唱词起伏并带星火；场景、相机、评分与字形绘制全部来自 **Zilux2 v1.4.0 的真实 `createMoonfallStage`**（纯 Canvas2D，无 Three / WebGL），不是仿写。

- 模组 id：`moonfall`
- 版本：`1.4.0`（对应 Zilux2 v1.4.0 / checkout `68af644`）
- 入口：`client.mjs`（无 `main`、无权限声明）
- 界面：`zh-CN` / `zh-TW` / `en` / `in` / `vi` 五语
- 预览图来自真实 Chromium（1280×720）渲染的假 Folia 宿主；透明预览中的渐变、斜纹与 `FOLIA · OWN BACKGROUND` 是宿主自己的背景，不是模组画的。

![月落星阶 Moonfall](preview.jpg)

![透明背景：只保留歌词、沿线细光与逐字星火，露出 Folia 自己的背景；关键词「银河」洋红、「星」青色](preview-transparent.jpg)

## 功能

- **真实月落星阶舞台**：上游的螺旋金阶、月相/星轨/外圈小月、星海、极光帷幕、星盘、金线扶手/光丝/流光、逐字星火与弧形排字，全部由 `vendor/moonfall-engine.mjs` 调用 `createMoonfallStage(draft)` 绘制；入口只管理字体、设置草稿、歌词/封面/脉冲/时钟与透明模式。
- **全部上游参数**：47 个滑杆 + 21 个枚举 = 68 项，再加 Folia 专属的 `transparentBackground`，共 **69 项**。默认值、范围、步进、枚举、调色板逐项对齐 `moonfallSettings.ts` / `defaults` / `readMoonfallSettings`。自定义面板分 **6 个页签**（镜头 / 歌词 / 阶梯 / 月相 / 星空 / 星海）、36 个分组；Folia `settings` schema 同时提供（共 69 个字段）。
- **顶部常驻透明背景主开关**：大卡片在全部页签之外、面板最顶部，不藏进任何标签页。默认 **关闭**（完整上游画面）。
- **宿主字体优先**：只用 `folium.theme.resolveFontStack(theme)` 的完整栈；不内置字体文件，不读取 Zilux2 的字体偏好。`font`（宋体/黑体/楷体）仅当宿主字体栈为空时作为上游后备字族。宿主字体加载完成、`onChange` 改变主题字体或 `font` 时清空字形/挂载/星火采样缓存并重排。
- **宿主关键词着色**：读取 `ctx.getTheme().wordColors`，按 Folia 的规则（CJK 短语可重复命中、拉丁整词忽略大小写、长词/长目标优先、区间不重叠）给主歌词命中的字/词上色；保留逐字点亮、星火、光浪、进场/退场与折叠。译文/罗马音交给 Folia 共享副字幕层，不会被着色；曲子标题与装饰也不着色。改色、加词、清空或切主题后即时重排/重绘。
- **封面色**：只有 `followCover=1` 时才用 `ctx.getCoverUrl()` 经 `palette.mjs`（从 candy-flight / zhaixing 沿用的 Zilux2 取色算法）取 `CoverColors`；固定配色不请求封面。无可用封面或有 CORS 限制时退回固定调色板。
- **静态预览**：`staticMode` 时只把选中的那一行送入 stage，时间固定在「行末前 50ms」，`playing=false`；不读宿主时钟推进，画面稳定。
- **生命周期**：`ctx.onFrame` 每帧按 `ctx.lyricTime.get()*1000` 驱动（不二次加 lyricOffset）；`isPaused()`/静态模式传 `playing=false`；`showText=false` 时隐藏并停止重绘；`onResize`、文档字体、主题、封面、设置、`wordColors` 变化都会触发更新；`dispose` 销毁 stage、取消全部监听并移除 DOM。错误捕获后用 `folium.log.error` 记录，并按当前界面语言显示本地化错误层。
- **默认不变**：常规模式仍然画完整的、不透明的上游夜空/月相/阶梯/极光/星海，画面与上游一致；透明开关只是运行时可切换的模式。

## 透明背景（Folia 专属，默认关）

实现不是外层 CSS 假透明，而是在真实 stage 的 `frame()` / `drawStairs()` 里分流：

| 透明模式隐藏 | 透明模式保留 |
| --- | --- |
| 整屏夜空、nebula/星尘/地平线/薄雾纹理、压暗/提亮、星盘/星座、前景黄铜装饰 | 主歌词（弧形排字、逐字点亮、唱词光浪/辉光、折叠光迹） |
| 极光帷幕、深空星盘、全部阶梯踏板及其双线扶手/交织光丝/沿线流光（`runners`）、主月亮/星月、外圈小月相 | 沿环细光（`inscription()` 内嵌的固定 rail 线，不受「双线扶手」开关控制） |
| 星海/换句光环、飘落星尘、流光带 | 逐字星火爆发（`ocean=1`、`sparks>0` 时）、歌词的 `bloom` 辉光 |

- Canvas 创建参数改为 `alpha:true`；透明模式下每帧 `clearRect` 整个 surface，再只合成歌词 `light` 层；容器 `background:transparent`。常规模式仍先画不透明天空，所以没有透明边缘。
- **可读性**：歌词绘制时先加一圈深色圆角描边和软阴影（`lineWidth = max(1.5, px*0.13)`），再画原来的亮字和关键词颜色；不是整屏滤镜。已实测浅色渐变、彩色渐变、深色径向三种宿主背景下，背景都真实透出，歌词同时保留亮字与深色轮廓。
- **取舍与局限**：透明模式有意去掉月相、星阶、极光等场景主体，因此画面会比常规模式素很多，只保留歌词弧线、细光、星火与辉光；若把 `sparks`/`highlight`/`bloom` 调到 0，歌词仍可读但会仅剩文字和细线。透明模式下不再有可见效果的上游参数：`sky`、`stars`、`dust`、`decor`、`constellation`、`astrolabe`、`aurora`、`echo`、`showEcho`、`showAstrolabe`、`bass`、`rail`、`line`、`threads`、`runners`、`runnerSpeed`、`base`、`strength`、`breadth`、`spacing`、`waveDirection`、`mainMoon`、`satellites`、`smallMoons`、`moonSize`、`moonPhase`、`lunarSpeed`、`orbitRadius`、`moonOrbit`、`moonHalo`、`smallSize`、`smallSpeed`（仍可调、切回常规模式即恢复；`ocean`、`sparks`、`bloom`、`lyricColor`、`followCover`/`palette` 以及所有排字/运镜/歌词几何/进出场参数仍影响保留层）。在极亮且颜色与描边接近的复杂壁纸上，细字仍可能不如常规模式醒目；可增大字号或打开 `text backing glow` 相关参数。透明模式下 `createFlight` 分支虽也做了同样门控，但上游当前硬编码 `createDescent`，该分支未做画面验证。

## 宿主字体与关键词

### 字体

- 引擎入口先把 `folium.theme.resolveFontStack(theme)` 的结果交给 `setFoliaFontStack`。
- 字体替身 `lyricFont.ts` 的 `lyricFontStack(fallback, …)` 在宿主栈非空时 **只返回宿主栈**；为空才返回上游 `fonts[settings.font]`（宋体/黑体/楷体三套后备字族，均不携带字体文件）。
- `setFoliaFontStack` / `invalidateLyricFont` 会通知 `moonfallStage` 的 `fontsChanged`：清空字形测量、弧线挂载、星火采样缓存后重排。星火采样的 `strokePoints` 也改用同一 `lyricFontStack`，不会在宿主字体生效时偷偷用后备字形。
- 宿主字体加载完成后客户端会主动 `engine.invalidateFonts()` 并重绘，暂停/静态时也能及时换字体。

### 关键词

- `wordcolors.mjs` 按 Folia `buildWordColorRanges` 的规则生成 `keywordRanges`：CJK 目标按短语在行内查找（可出现多次）；非 CJK 目标按空白拆词、`toLowerCase().replace(/[^\w]/g,'')` 规范化，在行内用 `/\w+/g` 做整词匹配；优先级为目标长度/最长词长度，长词优先，重叠只保留一个，最终按原文起点排序。颜色接受任意非空 CSS 颜色字符串（不只是 `#rrggbb`）。
- 客户端把区间附在该行 `keywordRanges` 上；`moonfallScore` 把它映射到 trim、分页、合并后的每个码点；`moonfallStage` 在绘制命中字形时把渐变中间色换成宿主色、两端做同色系提亮/压暗，阴影色也换成宿主色，保留原有 `rise` 逐字点亮、波峰 glint、折叠光迹和进出场。
- 实测：在「银河里每一颗星都为你亮起」上，仅「银河」两字被染绿，其余字形不变，绿色像素包围盒宽 40px；改为青色后旧绿色消失、青色即时出现；清空后恢复原渐变；拉丁行 `Moonlight falls on the galaxy` 用 `wordColors: [{ word: 'moonlight', color: '#00ff00' }]` 整词忽略大小写命中。
- 译文/罗马音不参与关键词匹配也不由本引擎绘制（`hostLayers.subtitles: true`），因此不会被误染；如果需要显示译文，由 Folia 自己的副字幕设置控制。

## 安装与使用

1. 把 `moonfall` 文件夹（`mod.json` 所在层）放进 Folia 的用户模组目录（Windows 通常 `%APPDATA%\Folia\mods\`），或在 Folia「设置 → 模组」里从 zip 安装；本仓库源码版在开发版 Folia 中会直接从 `mods/` 被识别。
2. 在「设置 → 模组」启用「月落星阶 Moonfall」，然后到歌词动画/舞台列表选择它。模组未签名，界面会显示「未验证」；正式版需按 Folia 的社区模组开关流程启用。
3. 设置面板中顶部就是 **透明背景** 大卡片；下面六个页签按上游分组调整全部 68 项。面板底部是「恢复默认」。
4. 默认 `followCover=1`，没有封面或取色失败时自动使用「月金」固定配色；想固定用某套色板可点「场景配色」的任一色块（会自动把配色方式切回固定配色）。

无权限声明、无 `main`、无网络权限。除 `followCover` 打开时对 Folia 提供的封面地址做只读取色外，不请求网络；不读写 Zilux2 的 localStorage 设置，也不读写 Folia 设置以外的存储。

## 设置总览（69 项）

- 页签/分组：**镜头**（渲染质量、镜头模式、移动方向、视角、沿轴移动、开场穿入、自由运镜）；**歌词**（显示歌词、歌词沿边位置、备用字体、歌词颜色、沿弧排字、沿环换句、唱词光浪、文字光影）；**阶梯**（螺旋阶梯、光浪方向、光浪、双线扶手、线条）；**月相**（主月亮、月亮星轨、主月亮光影、外圈小月相、外圈月相）；**星空**（配色方式、场景配色、边角星盘、星座连线、夜空与辉光）；**星海**（星海光影、换句光环、中心星盘、换句涟漪、深空星盘、极光与律动）。
- 顶部常驻：`transparentBackground`（boolean，默认 `false`；`true` 时走透明模式，见上）。
- Folia 的 `select` 只能存字符串，因此 21 个数值枚举在宿主值与 `SETTINGS[].defaultValue` 中存为 `'0'…'n-1'`，`options` 的 `value` 也是字符串索引；`UPSTREAM_DEFAULTS` 保存与上游 `defaults` 完全一致的数值，`optionsOf()` 同时接受数字和字符串，缺值/null/非法值回退默认，滑杆越界钳到范围。`optionsOf()` 输出的 68 个上游值是数字，直接喂 stage。
- 自定义面板与 schema 共用同一份元数据；`SETTINGS[].group` 是所属页签，`label/description/options` 全部五语。
- 面板写设置同时兼容 Folia 的 `settings.set(patch)` 和 `settings.set(key, value)`；`onChange` 会同步控件、隐藏组与顶部开关。缺值/null/非法值（例如 `camera:null`、`descent:null`）在面板回显时也回退 `DEFAULTS`。写失败时显示本地化错误，不改变状态。
- 依赖联动：`camera=1` 隐藏移动方向/沿轴移动/开场穿入，`camera=2` 才显示自由运镜；`mainMoon=0` 隐藏月亮星轨与主月亮光影；`smallMoons=0` 隐藏外圈月相；`ocean=0` 隐藏换句光环/中心星盘/换句涟漪/深空星盘/极光与律动；`showEcho=0`/`showAstrolabe=0` 分别隐藏对应滑杆。**与上游面板的刻意差异**：场景配色与歌词颜色始终显示（上游在跟随封面时隐藏）；点任意场景色板会自动退出跟随封面，使「配色联动」始终可用。

### 47 个滑杆（顺序与上游一致）

| 键 | 面板文案（zh-CN） | 默认 | 范围 | 步进 | 单位 |
| --- | --- | --- | --- | --- | --- |
| `descent` | 移动速度 | 60 | 0 … 140 | 5 | % |
| `roll` | 镜头旋转 | 0 | -8 … 8 | 0.5 | °/秒 |
| `zoom` | 镜头远近 | 100 | 72 … 140 | 2 | % |
| `tilt` | 俯视偏角 | 0 | -14 … 14 | 1 | ° |
| `eccentricity` | 绕轴半径 | 0 | 0 … 100 | 5 | % |
| `sweep` | 绕轴速度 | 45 | 0 … 150 | 5 | % |
| `sway` | 左右摇摆 | 0 | 0 … 100 | 5 | % |
| `bank` | 侧倾起伏 | 0 | 0 … 100 | 5 | % |
| `breath` | 推拉幅度 | 0 | 0 … 100 | 5 | % |
| `spin` | 阶梯旋转 | 4 | -10 … 10 | 0.5 | °/秒 |
| `rise` | 阶梯起伏 | 65 | 0 … 100 | 5 | % |
| `width` | 阶梯宽度 | 100 | 65 … 140 | 5 | % |
| `speed` | 波浪速度 | 100 | 0 … 200 | 5 | % |
| `strength` | 波峰亮度 | 95 | 0 … 160 | 5 | % |
| `breadth` | 光带宽度 | 95 | 25 … 180 | 5 | % |
| `spacing` | 波峰间距 | 105 | 55 … 180 | 5 | % |
| `base` | 阶梯底光 | 52 | 10 … 100 | 2 | % |
| `line` | 金线粗细 | 90 | 40 … 160 | 5 | % |
| `threads` | 交织光丝 | 70 | 0 … 130 | 5 | % |
| `runners` | 沿线流光 | 75 | 0 … 100 | 5 | % |
| `runnerSpeed` | 流光速度 | 85 | 0 … 180 | 5 | % |
| `fontSize` | 歌词大小 | 100 | 65 … 135 | 5 | % |
| `letterGap` | 字距 | 100 | 0 … 200 | 5 | % |
| `inset` | 距内沿 | 100 | 30 … 170 | 5 | % |
| `arc` | 弧线跨度 | 100 | 65 … 125 | 5 | % |
| `highlight` | 唱词辉光 | 80 | 0 … 150 | 5 | % |
| `contrast` | 文字衬光 | 90 | 0 … 100 | 5 | % |
| `slide` | 沿环滑行幅度 | 100 | 0 … 150 | 5 | % |
| `entrance` | 滑入时间 | 780 | 100 … 1500 | 20 | ms |
| `exit` | 滑出时间 | 840 | 100 … 1500 | 20 | ms |
| `moonSize` | 主月亮大小 | 75 | 35 … 150 | 5 | % |
| `orbitRadius` | 公转半径 | 100 | 0 … 140 | 5 | % |
| `moonPhase` | 初始月相 | 125 | 0 … 360 | 5 | ° |
| `lunarSpeed` | 月相变化速度 | 80 | 0 … 200 | 5 | % |
| `moonOrbit` | 月亮公转速度 | 45 | 0 … 170 | 5 | % |
| `moonHalo` | 月晕亮度 | 75 | 0 … 150 | 5 | % |
| `smallSize` | 小月相大小 | 100 | 45 … 160 | 5 | % |
| `smallSpeed` | 小月相变化速度 | 90 | 0 … 180 | 5 | % |
| `stars` | 星空密度 | 75 | 0 … 100 | 5 | % |
| `dust` | 星尘密度 | 55 | 0 … 100 | 5 | % |
| `bloom` | 整体辉光 | 80 | 0 … 150 | 5 | % |
| `sky` | 背景亮度 | 100 | 10 … 150 | 5 | % |
| `aurora` | 极光帷幕 | 65 | 0 … 150 | 5 | % |
| `astrolabe` | 星盘亮度 | 75 | 0 … 150 | 5 | % |
| `echo` | 光环强度 | 80 | 0 … 150 | 5 | % |
| `sparks` | 逐字星火 | 75 | 0 … 150 | 5 | % |
| `bass` | 低频律动 | 65 | 0 … 150 | 5 | % |

### 21 个枚举（Folia 里存索引字符串，默认与上游数值一致）

| 键 | 面板文案 | 默认（数值=文案） | 选项（索引=文案） |
| --- | --- | --- | --- |
| `quality` | 渲染质量 | 1（均衡） | 0=省电 / 1=均衡 / 2=精细 |
| `camera` | 镜头模式 | 0（平稳移动） | 0=平稳移动 / 1=固定镜头 / 2=自由运镜 |
| `travelDirection` | 移动方向 | 0（向前推进） | 0=向前推进 / 1=向后拉远 |
| `intro` | 开场穿入 | 0（关闭） | 0=关闭 / 1=开启 |
| `showLyrics` | 显示歌词 | 1（开启） | 0=关闭 / 1=开启 |
| `ocean` | 星海光影 | 1（开启） | 0=关闭 / 1=开启 |
| `showEcho` | 换句光环 | 1（开启） | 0=关闭 / 1=开启 |
| `showAstrolabe` | 中心星盘 | 1（开启） | 0=关闭 / 1=开启 |
| `waveDirection` | 光浪方向 | 0（向下） | 0=向下 / 1=向上 |
| `mainMoon` | 主月亮 | 1（开启） | 0=关闭 / 1=开启 |
| `satellites` | 月亮星轨 | 1（开启） | 0=关闭 / 1=开启 |
| `smallMoons` | 外圈小月相 | 1（开启） | 0=关闭 / 1=开启 |
| `followCover` | 配色方式 | 1（跟随封面） | 0=固定配色 / 1=跟随封面 |
| `palette` | 场景配色 | 0（月金） | 0=月金 / 1=冰蓝 / 2=蔷薇 / 3=翡翠 |
| `arcSide` | 歌词沿边位置 | 0（自动选弧） | 0=自动选弧 / 1=上弧 / 2=下弧 |
| `font` | 备用字体 | 1（黑体） | 0=宋体 / 1=黑体 / 2=楷体 |
| `lyricColor` | 歌词颜色 | 0（月白） | 0=月白 / 1=雾紫 / 2=珊瑚 / 3=跟随场景 |
| `lyricWave` | 唱词光浪 | 1（开启） | 0=关闭 / 1=开启 |
| `rail` | 双线扶手 | 1（开启） | 0=关闭 / 1=开启 |
| `decor` | 边角星盘 | 1（开启） | 0=关闭 / 1=开启 |
| `constellation` | 星座连线 | 1（开启） | 0=关闭 / 1=开启 |

调色板：月金（gold `255,211,108`，pale `255,243,190`，sky `#01041b`，nebula `24,61,150`）、冰蓝（`115,211,255` / `228,250,255` / `#020e1b` / `4,92,124`）、蔷薇（`255,151,177` / `255,231,209` / `#16081c` / `98,37,112`）、翡翠（`89,228,192` / `230,255,201` / `#011514` / `9,95,87`）。

## 验证

所有验证都在本机真实运行，没有改共享 harness 或 dist；测试脚本与报告留存在 `D:\folia\ck\port-build\moonfall-work\tests\`（不属于模组交付包）。

1. **`node dev/folium/check.mjs moonfall`**（在 `D:\folia\folia-major` 执行）：无 problem；仅提示 `not signed`（预期，未签名）。输出见交付报告。
2. **Node 静态核对**（`tests/verify-static.mjs`，26 组断言通过）：
   - 上游 47 滑杆/21 枚举逐项对齐：key 顺序、label、默认、min/max/step、单位、枚举选项与 `defaults`；`UPSTREAM_DEFAULTS` 与上游 `defaults` 深比较相等；四套 palette 完全一致。
   - Folia schema 69 项、无重复、无遗漏；select 字符串索引与上游数值一一对应；所有 schema label/group/description/options 五语非空；en/in/vi 无 CJK/全角残留。
   - `optionsOf`：空/缺值/null/非法值/越界/字符串索引/数字索引全部回退或钳制；`transparentBackground` 仅布尔。
   - `wordcolors`：CJK 短语、重复、重叠长词优先、拉丁整词忽略大小写/标点/不匹配部分词、CSS 颜色、空输入、区间有序不重叠。
   - i18n 140 个键五语非空，en/in/vi 无 CJK；三份源文件中全部中文字符串均被词典覆盖（日志前缀除外）。
   - bundle 字节扫描：`localStorage` 0、`sessionStorage` 0、字体文件引用 0、`fetch(` 0；包含 `createMoonfallStage`/`moonfallScore`/`keywordRgb`/`transparentBackground`/`invalidateFonts`。无任何字体二进制文件。
3. **真实 Chromium 运行**（Playwright 1.63 + headless Chromium + SwiftShader；1280×720，私有 4177 harness；`tests/test-runtime.mjs`，12 组通过，全流程无 console error / pageerror）：
   - 常规模式：canvas 1280×720 全不透明、真实场景非空（bright/dark 像素充足）。
   - 关键词：绿色 `#00ff00` 只染中「银河」两字（绿色像素 391，包围盒 `x=541…580, y=416…454`，宽 40px；基线 0）；改青色 `#00ffff` 后旧绿归零、青色像素 428；清空后恢复基线；拉丁 `moonlight` 忽略大小写命中 3501 绿色像素，未命中其他字。
   - 字体：切换宿主字体栈后 canvas 像素哈希改变；宿主栈为空时切换 `font` 0/1/2 会重排；宿主栈非空时切换 `font` 不改变结果（星火采样也遵循宿主栈）。
   - 暂停：固定帧两次取图逐字节相同；`showText=false` 后容器 `visibility:hidden`，即使时间变化画布不变；恢复显示会按当前时间重绘。
   - 参数：`palette`、`camera` 改变后画面像素哈希改变；把全部 68 个上游参数一次性写成合法非默认值（`transparentBackground` 保持 false）无报错、场景仍渲染；恢复默认无报错。
   - 透明模式（`playing` 状态下运行中切换）：canvas 完全透明像素 874,589 / 921,600（94.9%），非空像素 47,011；宿主容器 inline `background: transparent`、computed `rgba(0,0,0,0)`；亮字 11,130 像素、深色轮廓/阴影 23,019 像素。分别截图浅色渐变、彩色渐变、深色径向宿主背景：背景采样色确实不同（浅 `[179,208,217]`、彩色 `[246,92,139]`、深 `[23,38,56]`），中央歌词区域均检测到大量与背景形成反差的像素（14152 / 13812 / 5229）和亮字像素（110272 / 2278 / 2199）。切回关闭后 alpha=0 像素归零、全部像素不透明、宿主底色恢复；重新绘制的常规画面正常。以上证明背景真实透出、歌词仍可读，不是只隐藏默认字幕。
   - `dispose`：canvas 移除；onFrame/onResize/onChange 监听数均归零；无错误。
   - 静态预览（960×540）：只送选中行，固定行末前 50ms；连续帧哈希相同、宿主时钟从 8.4 改为 25.0 画面不变、隐藏/恢复不影响；切换选中行（第 2 行 vs 第 4 行）画面哈希不同；dispose 干净。截图见 `tests/out/static-line2.png` / `static-line4.png`。
4. **真实面板**（`tests/test-panel.mjs`，14 组通过；同页启动真实 Folia 模组后停掉舞台再挂 `def.settingsPanel`）：
   - DOM：6 tabs、47 range、21 choices、68 `[data-key]` 且集合与 `PANEL_KEYS` 相等、36 groups、50 个选项按钮；每个 range 的 min/max/step 与上游一致；顶部 switch `role=switch`、不在 `.mf-section` 内、位于 tabs 之前且可见。
   - 交互：透明主开关写值/改状态/切页后仍在；六页签标题与分组与上游一致；镜头模式写入并正确切换动态 hint 与隐藏组；滑杆写 `120` / 宿主范围值 135 与 aria 文本；字体枚举写字符串索引；点色板联动退出跟随封面并高亮，再点跟随时仅取消高亮仍可再点色板；月亮/星海/换句/星盘依赖组正确显隐；外部改值触发 `onChange` 后控件与隐藏组同步；重置调用 `settings.reset()`（或回退写全部默认）并同步全部控件。
   - 兼容 `set(patch)`（Folia）与 `set(key,value)` 两种 mock；缺值/null/`bogus` 全部回退 DEFAULTS 展示；写失败时显示本地化英文的错误条、控件和 state 保持原值。
   - 五语：每语都渲染全部结构；所有预期译文（顶部标题、状态、镜头提示、reset、页脚）实际出现；`en`/`in`/`vi` 的可见文本与 aria-label/title 无任何 CJK/全角字符；`zh-TW` 使用「鏡頭 / 階梯 / 歌詞」等繁体。
   - 浅色（`#f8fafc` 底、`#1e293b` 字）与深色（`#0f172a` 底、`#f1f5f9` 字）主题下 panel/title/group/button 的 computed color 均继承宿主 currentColor；panel 背景 transparent；截图 `tests/out/panel-light.png` / `panel-dark.png` / `panel-error-en.png`。
5. **预览**：`preview.jpg`、`preview-transparent.jpg` 均为 1280×720 真实 Chromium 截图转 JPEG（93 质量），取自上述验证时的真实 canvas 合成画面（关键词默认「银河」洋红 `#ff4fd8`、「星」青色 `#37e6ff`），未 P 图、未用假画面占位。

已知未覆盖：没有在正式打包的 Folia 桌面安装包里逐项点测（本机以假 Folia 宿主 + 真实 Chromium 验证）；未对透明模式下的所有 68 参数组合做全矩阵视觉验收（只全量写入无报错 + 关键项与场景截图）；未做超长歌/超高刷新率/低端 GPU 性能基准。Canvas2D 的透明模式在 1280×720 headless SwiftShader 上可运行，但真实桌面性能仍以用户机器为准。

## 来源与许可

| 来源 | 作者 | 许可证 | 地址 |
| --- | --- | --- | --- |
| Zilux2「月落星阶」引擎、设置、相机与调色板（`moonfall*.ts`，v1.4.0 checkout `68af644`，含 release `89dd6d5`） | KaFuuChino2006 | AGPL-3.0-only | https://github.com/KaFuuChino2006/Zilux2 |
| 封面取色（`palette.mjs`，沿用本仓库 candy-flight / zhaixing 的版本） | furry-maimai-fork / KaFuuChino2006 | AGPL-3.0-only | https://github.com/furry-maimai-fork |
| 透明模式、关键词着色桥、字体替身、Folia 接入、面板与五语 i18n、Folia 打包与验证 | furry-maimai-fork | AGPL-3.0-only | https://github.com/furry-maimai-fork |

本模组整体以 **GNU Affero General Public License v3.0** 发布；全文见 [`LICENSE`](LICENSE)（从 Zilux2 原样复制，35,184 字节），补充声明见 [`vendor/NOTICE.md`](vendor/NOTICE.md)。AGPL 对应源码、上游原件与 patch 见 [`vendor/build`](vendor/build/README.md)。

Copyright (C) 2026 furry-maimai-fork。

## 已知限制与说明

- **透明模式是取舍而非无损**：只保留歌词与星火层，所有场景主体都被隐藏；这是为了真正露出 Folia 背景。若需要完整月落星阶氛围，请关闭透明背景。
- **透明模式可读性依赖深色描边**：浅色/彩色背景已实测可读，但会在亮字周围看到一圈深色轮廓，风格与常规模式不同；可使用 `contrast`（文字衬光）或字号微调。
- **译文由 Folia 副字幕层负责**：Moonfall 不画译文/罗马音，因此 `hostLayers.subtitles` 为 true；关键词只作用在主歌词的绘制字形上。若宿主副字幕关闭，则不会看到译文。
- **枚举在 Folia 设置里存索引字符串**：这是 Folia `select` 类型的要求；`UPSTREAM_DEFAULTS` 保留上游数值，`optionsOf` 两者都接受。与 Zilux2 原版 `readMoonfallSettings` 的差别仅在此存储表示和不再碰浏览器存储。
- **面板的配色/歌词颜色项始终可见**：为了「所有参数可调」与配色联动，与上游在跟随封面时隐藏它们的行为略有差异；点击场景色板会自动切回固定配色。
- **静态预览固定在行末前 50ms**：这是需求指定的稳定画面；对很短的行，最后几个字可能落在上游的退场渐隐区，看起来略淡；仅预览如此，正常播放按整首时间轴走。
- **未改共享 harness / dist**：验证用的私有 harness 与脚本都在 `D:\folia\ck\port-build\moonfall-work\`，共享 `ck\port-build\harness` 未修改；未生成或改动任何发布 zip、dist，也未开 issue 或发送任何对外消息。
- **仅本地可测模组**：未签名，未提交到模组市场；等待用户本地测试后再决定发布。
