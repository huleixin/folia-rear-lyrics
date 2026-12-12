# 手机版 1.5.335 (551) 验证记录

以 1.5.334 (550) d1337a32e 的 418 项已校验文件为基线。沿用 [105 项](../native-1.5.334/coverage.md) 和 [补充入口](../native-1.5.334/entries.md)，[按提交列出源码](files.md)。551 的原生近似小样在用户提供的花火截图中出现排版、字形、特效差异，须由下一版的真实预览取代。这里保留历史判定和原数据，不能将小样的性能当成真实舞台的性能。

## 实际路径和界限

- 移动浏览返回由 PhoneRouteBack、commitBrowsingBack 校验，移除浏览器历史遍历。MobileRouteCursor 仍有 JS 业务状态。直出偏好、资料库管理和性能面板复用原生控件。清单 N4 B9 S21 P2 M35 W2 L1 U13 X18。仍有混合表单、web-panel、web-overlay 等。VITE_NATIVE_UI_AUDIT=1 仅拦截 SettingsModal 和 MobileSheet，尚未全原生。
- 3b492f67f、e521457bd 接入原生 StandardSpring 单进度与预测取消，StageDrawFence 校验 postVisualState 后本地绘制，前景羽化揭示。竖向同歌曲封面配对用 MinimalLyricsPage.Header 或 ImmersivePlayerHost 至 StageHeader 的实测位置，动态画布、无封面等有回退。8674effea 补方向图标，691fb2c91 处理沉浸计时。保留既有 MIUIX 时长与手势。实测 fbstart → fbst1 → fbp3 → fbpsback → fbb3 绕行播放设置再退出舞台会回到极简封面。ComposeChromeHost 的 initialPage=0 与 minimalLastPage 需另查。
- finalB 末版六次进入舞台中激活两次、复用四次、回报绘制六次。仅首页记录一次 53 ms 长任务。直接打开默认舞台与歌词绕行不能代表所有风格。绘制回调不能证明屏幕物理呈现。

## API 35 / 60 Hz 模拟器

十轮 gfxinfo 累计直方图 P95，单位 ms，详见证据包 emulator.csv、timeline.csv。TingyuProbe 无词。RC1 为 8d13092d9，RC2 为 691fb2c91，末版为 63c0cffa3。排除选曲和路径错误的轮次。数值不能换算成物理掉帧率。

|场景|550|551|版本|
|---|---:|---:|---|
|外观|27|26|RC1|
|账号|29|26|RC1|
|编辑器|105|34|RC1 近似小样|
|舞台|27|25|RC2|
|播放设置|34|32|RC2|
|主标签|32|30|RC2|

编辑器 RC1 1680 帧，P99 48 ms，PSS 增约 29 MiB。FrameTimeline P95 42.82 ms，最高 108.17 ms。oldA 三次编辑器 6 次长任务共 1956 ms，峰值 643 ms，LoAF 为 react vendor，强制布局 0–3 ms，缺具体调用栈。finalA 三次无主 Web 长任务，仍有三次语义采集。内容绘制 72、96、112 ms，编辑器最长帧 83.31 ms，设置首页 151.91 ms。

TyMoon 有词 RC2 finalstage、finalps P95 65、89 ms，FrameTimeline ≥100 ms 各 10 和 48。含定位和中断的录屏窗口极简同段 117 → 77 ms，沉浸同段 129 → 93 ms (RC1)，不同段 RC2 105 ms、P99 200 ms。请求到本地绘制极简 102、181、184 ms，沉浸 384、146、158 ms。另有十轮混合导航功能检查和播放、暂停编辑录屏。未证明真机流畅度、内存或功耗达标。

## 发布与复核

typecheck、Vitest 49 文件 313 例、Android 29 类 173 例。550 → RC1 → RC2 → 末版原地覆盖，firstInstallTime 保持，末次冷启 2404 ms。首次出现 Playback Error，重新扫描并导入测试歌词后恢复。未受邀用户关于页走正式通道，未测受邀账号。

63c0cffa329bf4f8daa60463359dca43d3cb3356，56,439,571 字节，SHA-256 beb90f1a0a3c9843f32af31376ff7dd1777d5b7c7ddf8e7670f257b57688a0e0，v2/v3 原证书 a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d。private_beta rev227 可选，min1，两节点完整下载与 Range 校验通过，匿名 401。stable 541 rev29、testing 300 rev10 未变。证据包 tingyu-1.5.335-evidence.zip 内含分项校验。需回退时逆序撤销对应功能提交，保留施工前存档，按新版本重建。