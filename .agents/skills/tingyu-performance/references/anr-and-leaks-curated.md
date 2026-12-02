# Android 主线程阻塞、ANR 审计与内存泄漏参考（听屿适用子集）

> 来源：`android/skills/performance/anr-audit-and-fix` (`7f7b217`) 与 `AmolPardeshi99/android-performance-skills` (`57617b6`)，已剔除 Dagger/Hilt、Koin、RxJava 与 Fragment/ViewBinding 内容。

## 1. ANR 风险静态审计四步法（Path A）

排查代码是否存在 ANR 风险时，必须逐条核实以下四项才可定性为问题：
1. **证明执行线程**：确认调用是否发生在主线程（`Activity`/`Service` 生命周期、`BroadcastReceiver.onReceive`、Composable 函数体、`lifecycleScope` 默认主线程、`Capacitor` 插件非 `@PluginMethod` 异步线程的回调等）。无法确认线程的应追查调用链或排除。
2. **证明确实阻塞**：区分“挂起（suspend）”与“阻塞”。检查是否存在主线程磁盘 I/O（`SharedPreferences.commit()`、`FileInputStream`、SQLite 读写）、`BinderProxy.transact` 同步跨进程（Shizuku/系统服务同步查询）、`runBlocking` / `CountDownLatch.await` / `Future.get()` 同步等待后台结果。
3. **检查 Sync Barrier Leak / 首次类初始化**：非主线程操作已附着的 View 可能触发 Sync Barrier 泄漏导致主线程假死；冷启动路径注意首次触发重型静态初始化（`<clinit>`、大型 `SimpleDateFormat`/ICU、反射、同步构建 `WebView`）。
4. **优先删除无用工作，其次合理异步**：
   - 关闭状态的诊断/埋点不要在后台空跑。
   - **禁止**用 `runBlocking`、`Thread.sleep` 或在主线程加锁 wait 后台线程作为“修复”。
   - 若将工作移至后台，必须验证主线程不会立即阻塞等它完成。

## 2. ANR Trace 诊断归因（Path B）

- 读取 `"main"` 线程栈顶与锁持有链（`waiting to lock ... held by thread N`），区分：
  - `APP_DEFECT`：应用自身主线程阻塞或锁竞争（可修代码）。
  - `APP_OVERLOAD`：大量短任务堆满主线程消息队列，导致输入事件无法及时调度（需合并/延后/削峰）。
  - `EXTERNAL`：系统服务或厂商冻结（不可伪装为客户端根因修复）。

## 3. 内存泄漏与长时播放驻留审计清单

音乐播放器常驻后台长时间运行，审查以下长生命周期持有者（`FoliaPlaybackService`、单例 `object`、静态字段、后台 `CoroutineScope`、`Handler`、广播接收器、`LxSandboxService`）：
1. **Context 泄漏**：长生命周期单例、`Playback` 服务或缓存对象不得持有 `Activity` Context（必须使用 `applicationContext`，仅弹窗/主题绘制等必须依赖界面的短生命对象可用 Activity）。
2. **注册/注销对称性**：凡 `registerReceiver`、`addListener`、`observe`、`AudioManager` 回调、`Shizuku` 绑定、`DisplayManager.registerDisplayListener`、`Surface` / `MediaController` 监听，必须在配对生命周期（`onStop`/`onDestroy`/`DisposableEffect.onDispose`）中严格移除。
3. **WebView 与歌词舞台资源**：`RearLyricsActivity`、LSP `RearHostView`、`Visualizer` 的 Pixi/WebGL 上下文、纹理、离屏 Bitmap 与 `Typeface` 缓存必须设置容量上限（有界 LRU）并在销毁/退台时释放（遵循 `NebbiaGl` 非阻塞回收范式）。
4. **协程与 Handler 清理**：禁止未绑定生命周期的 `GlobalScope`；`Handler` 回调在 `onDestroy` 时执行 `removeCallbacksAndMessages(null)`；避免使用 `WeakReference` 掩盖缺失的显式清理。
5. **缓存膨胀 vs 泄漏**：可达但无限增长的音频/封面/日志内存缓存属于内存浪费（Memory Waste），须检查 `ResourceDiskBudget`、图片采样尺寸（`PlaybackArtworkSizing.java`）与诊断环形缓冲上限。

## 4. 真机常用无侵入诊断命令（仅在设备连接且必要时运行）

- 窗口帧时间分布：`adb shell dumpsys gfxinfo io.github.huleixin.tingyu framestats`
- 内存与 Activity 残留检查：`adb shell dumpsys meminfo io.github.huleixin.tingyu`
- 结合听屿内置「冷启动诊断 / 导航与设置诊断」导出与 `Perfetto` 系统 trace 做同条件对比。
