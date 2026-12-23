# Stage Pro revision 1 / 本地匹配规则

本文件不随 APK 当资产打包，只作为独立签名数据包规则。标签是默认视觉呈现，不是歌曲流派分类、音质属性或性能保证。
核对点为当前手机版 `src/types/visualizerModes.ts` 和 `src/components/visualizer/<mode>/entry.tsx`（19 款），并阅读对应实际渲染、运动脚本和相关参数。没有为第三方扩展模式或背屏模式另外指派标签。

| 模式 | 标签依据（实际实现） |
| --- | --- |
| cadenza | 画布碎片、编排位置和时间包络（`cadenzaFragments`、`cadenzaPlacements`、`cadenzaEnvelopes`） |
| cappella | 逐句聊天气泡、头像表情和消息交替（`CappellaMessageRow`、`cappellaMessages`、`cappellaReveal`） |
| claddagh | 围绕中心环状布局，逐句推进与发光扫字（`CladdaghRingLine`、`claddaghTimeline`） |
| classic | 流光逐字，默认缓慢呼吸和浮动（`classic/tuning`、`glowWordTiming`） |
| diorama | 镜台镜头轨迹、粒子走廊与景深（`cameraPath`、`DioramaParticleField`、`DioramaScene`） |
| fume | 浮名的文章排版、文字段落跟随和保留（`fumeArticleLayout`、`fumeReadingCamera`） |
| hanabi | 星点、焰火、多场景与鼓点触发（`hanabiSky`、`hanabiBeatFx`、`hanabiTransitions`） |
| nebbia | 窗后天气、薄雾、水面及呼吸（`nebbiaBehind`、`nebbiaFogGl`、`nebbiaSnow`、`nebbiaBreath`） |
| machi | 町景的店铺、车站街区、灯光与天气（`scenes/`、`shownScene`、`liveMotion`） |
| metaphor | 图形压印、线条着色与节拍形变（`metaphorShapes`、`metaphorShaders`、`metaphorBeatFx`） |
| lumiere | 绘光暗色场与节拍控制的逐句布局（`lumiereDarkField`、`lumiereAudio`、`lumiereUnitLayout`） |
| monet | 莫奈的人像交叉过渡、漂浮装饰、歌词轨道（`monetPortraitCrossfade`、`MonetFloatingDecor`、`MonetLyricsRail`） |
| partita | 云阶分层排版，按词错落出现（`partitaLayout`、`PartitaChunk`） |
| pendolo | 时计的旋转齿轮、圆形扫光与字句时序（`pendoloClockworkMotion`、`PendoloActiveLyricSweep`、`pendoloTimeline`） |
| sonnet | 商籁逐字镜头、动力图形与五线谱（`sonnetShotMgKinetic`、`sonnetSceneFrame`、`sonnetStaffNotation`） |
| still | 静止的轻量固定排版（`VisualizerStill`） |
| tempera | 凝彩网点、镜头平移、反色叠层和逐字剪辑（`temperaShotProfiles`、`temperaDifferenceFilter`、`temperaProgram`） |
| tilt | 倾诉的倾斜阅读版式与行布局（`VisualizerTilt`、`tiltReadingFit`） |
| tune | 调谐字符画、像素卷轴与节拍角色动作（`landscape`、`lyricLayer`、`mood`） |

仅以 Folium 市场中 AI 舞台导演的「记住选择/预备下一首」、BPM 导演的「按已有节奏/允许手动接管」、随机池＋的「减少重复」和 K3Panel 的「按舞台扩展参数」为行为参考。第一阶段没搬运模组代码、素材、运行时或参数；未实施 AI 及高级精调。
