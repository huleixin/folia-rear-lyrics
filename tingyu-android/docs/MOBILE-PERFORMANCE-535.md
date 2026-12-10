# 听屿 Android 1.5.319 (535) 性能治理记录

基于实际 1.5.318 (534) 工作区，不以旧 Git HEAD 当作发布基线。
本轮不修改布局、运动曲线/时长、舞台画质、音频、主题、Drive 或 R8。

## 已确认的输入证据

- 用户原始报告（534）：API 37，120 Hz，高性能档，堆上限 256 MB，WebView 158。
- 9954 个窗口观测帧中原始系统帧截止预算全部不可信（最大约 25.541 s），不能据此报告零掉帧。动画应用提交帧超显示周期 6000/9954 (60.28%)，最近窗口 2100/4096 (51.27%)。最近 P95 26.155 ms、P99 51.299 ms、最大 151.857 ms。以上是应用帧统计，不是物理显示丢帧。
- 页面合计 9876 个观测帧，差额 78 个未关联；先前每页系统预算无有效样本却可能显示 0，无法正确解读。
- 外观设置首帧均值约 69 ms（3 次），歌词舞台目录 41.4 ms；外观 shell RTT 188.2 / 203.7 ms，hostUntilAck 118 / 123.34 ms，其中包含模型等待和 Draw，不能认定为主线程 CPU 时间。页面解析 4–7 ms，部分目录一次导航有 2–3 个包，主线程排队最长 42.42 ms。
- Web 长任务：设置根目录 2 个共 109 ms、歌词舞台目录 1 个 56 ms、歌词舞台 5 个共 363 ms（最长 87 ms）。没有任务栈，故不能把全部时长归于某一个组件。

## 本轮实现

- 原生 shell 与 page bridge 添加代次、修订、导航身份检查，过时请求在解析前/后和 UI 队列处尽可能停止，最新真实提交才成功回执。重复同修订不用重复应用模型。Web 侧同页至多一份 in-flight + 最新 dirty，新的导航和用户业务命令不延迟、不节流。
- 经典 WebView 舞台的 visual-state callback 不再将仅排队的工作标成功。舞台切换设置需目标原生模型和真实 draw；同导航/目标 shell 刷新复用模型，旧回执明确 superseded；原有 1500ms 兜底保留。诊断拆分真实主线程 hostWork、modelWait、drawWait，等待不充当 CPU。常规 chrome 和 panel 回执不再生成完整诊断快照。
- Web 侧语义采集共享同父节点标签和可见性信息，不反复 clone subtree；设置模型发布、旧工作取消和 commit marker 保护；Harmony 复用同区间状态，歌词预览更新不造成同一歌词行持续 React 重渲染，未改变效果。
- schema5 按实际刷新模式历史核实每帧预算，无法确定则未知，拒绝不可信系统预算；分别统计完整会话/最近样本、近似有界分位数及精确均值最大值、窗口帧未归属和页面有效采样比例。无预算不是零，超周期不是物理掉帧。
- 保留原有功能、音质、歌词动效、后屏及其他模块，不为性能限制用户连续点击。

## 验收

- 使用实际用户入口的 Compose host 状态、WebView visual-state 拦截、实际设置导航与原有动画测试，以及原生播放队列；Web 定向已通过 61 条，诊断真实 React UI 3 条；完整 TypeScript + theme check 通过。Android 12 类 82 项通过；首轮 81/82，新增宿主测试在 Robolectric LEGACY 中不能产生真实 draw 回执，改用仓库既有 NATIVE 图形模式并绘制整个 Activity decor（而非 WebView interop holder），只重跑该项通过。证明实际 Appearance 页面 draw 后才确认最新修订。
- 原报告为异常设备实测，当前新版本没有同机 120 Hz 的等长记录；不能宣称真实帧率提高或低端机功耗改善。需要用户在相同设备演练设置目录/外观/歌词舞台进入返回、切歌和滚动，收集 schema5 报告；全局/页面/最近窗口和原始样本比例应一起判断。

## 发布验收（2026-12-10）

- 原签名 Release 构建成功，包名 io.github.huleixin.tingyu，minSdk 24，ABI 保留 arm64-v8a、armeabi-v7a、x86、x86_64。APK 56,267,755 bytes；SHA-256 `0f15d59b748a06e5e95e4045716935dd41453f9c3acc285ca3657c3c29d8714a`；证书 `a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d` 与原签相同。
- 2047 份 dist 资源逐 SHA-256 核对完全相同，额外仅 Capacitor 生成的两个文件；未发现敏感文件名。
- 测试 AVD Tingyu_UI_35 533→535 原签覆盖安装成功，firstInstallTime 不变。官方启动栅栏实际观测 34.318 秒（3次同PID，无致命启动异常）；打开真实 Settings 根目录可见 Appearance & interaction / Lyrics & stage。继续外观抽查时 Windows AVD ADB 断开，未完成真实设备上的后续细分操作；对应 Compose 路由真实 draw 及回执已在定向测试通过。
- 仅 private_beta 发布与双节点验证成功，policy rev215，minSupportedVersionCode=1，可选更新，匿名访问401。两节点完整下载均 56,267,755 bytes 且 SHA-256 相同。stable 1.5.311 (527)/rev27、testing 1.5.84(300)/rev10 保持原策略；未发布正式版或主题包，未修改 Drive。
- AVD 启动/覆盖安装不是高刷真机性能对比；尚待同机 API37/120Hz 真机报告和实际功耗验收。
