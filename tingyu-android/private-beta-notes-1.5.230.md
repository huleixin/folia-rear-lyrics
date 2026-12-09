# 听屿 Android 1.5.230 (446) 内测更新说明

- **统一设备性能分级**：基于物理内存、`isLowRamDevice`、堆预算、CPU 核心数与 `MEDIA_PERFORMANCE_CLASS` 统一分级（`low` / `balanced` / `high`），接入原生 `DevicePerformanceTier`、沉浸播放后台帧率/质量策略及 WebView 舞台默认分辨率档位，低配设备自动走轻量渐隐与低开销管线，高配设备保持完整视效。
- **冷启动与内存压力治理**：升级后首次启动将 WebView 陈旧缓存改为“原子重命名 + 后台低优先级清理”，避免阻塞 `MainActivity.onCreate` 主线程；为 Coil `NativeArtworkCache` 与 `NativeArtworkRepository` 接入 `onTrimMemory` / `onLowMemory` 分级回收及低内存档位收紧。
- **Compose 列表与页面渲染优化**：为首页、资料库、媒体详情及平板首页列表补充 `contentType`，将首页发现卡片背景渐变化为 `drawWithCache` 缓存并提升恒定遮罩与 `WindowManager` 查找，低性能档位减少顶栏与歌单详情全屏离屏模糊开销。
- **WebView / 原生桥接减负**：首页推荐仅预热首屏前 4 个已缓存歌单，跳过非本地源状态下多余的 600 首本地队列计算与播放历史查询；封面缩略图全命中缓存时跳过重复微任务派发，`useNativePage` / `useComposeChrome` 优先直读内联安全区变量并避免无意义全 DOM 选择器扫描。
- **ART 启动基线配置**：新增 `baseline-prof.txt` 编译打包 Release `baseline.prof` 以加速应用冷启动与核心页面/播放器预热路径。
