# 听屿 Android · 浮岛导航贡献记录

采用 [Kirito-Jun 的 PR #4](https://github.com/huleixin/folia-rear-lyrics/pull/4) 中的三种浮岛实现，来源提交 45466f1c2250af22fe6a1cc32cbc70f3eac665cc。当前版本由原生宿主负责导航布局，保留独立归屿、平板侧栏和舞台氛围层。以下记录来自该提交。

# 作者与原创归属

本仓库是听屿 **1.5.330** 的源码快照。底栏部分建立在三个上游项目之上，这里把「哪些是移植、哪些是本仓库原创」分开列清楚，避免归属含混。

## 本仓库原创（底栏相关）

### 1. 澎湃（HyperOS）双边缘弹簧的 Compose 实现

`android/app/src/main/java/io/github/huleixin/tingyu/chrome/HyperOsIndicatorMotion.kt`

`HyperOsGesture` / `HyperOsIndicatorMotion` / `HyperOsDragTarget` / `hyperOsDragTarget()` / `hyperOsIndicatorBounds()` / `hyperOsPressScale()` 六处。

MIUIX 提供的是 Kotlin Multiplatform 的 `GlassNavigationBar`，本仓库没有复用其代码，也没有引入 MIUIX 运行期依赖。弹簧时间常数按上游要求对齐后，**手势桥接、双 Animatable 边、拖尾截断、按压几何全部独立实现**。

### 2. 走位范围比渲染范围宽 3dp

`HyperOsMotion.TravelOvershootDp = 3f`

走位与渲染范围相同时，静态挤压量恒为 0——只有两端各留 3dp，慢拖到边缘才会产生挤压回弹，而不是仅靠速度决定拖尾。这个结论与常量是本仓库的分析结果。

### 3. 三套底栏共用的玻璃光学层

`DockGlassOptics.kt`

把液态玻璃 / HyperOS / HarmonyOS 三套样式与迷你播放条的玻璃配方收敛到同一组函数，并提供可传强度的色散封装（kyant0 backdrop 1.0.6 的 `lens()` 只暴露布尔开关，内部把 uniform 写死成 1.0，做不到「比上游小一点但保留一点」）。AGSL 本体源自 kyant0，封装与统一架构为本仓库原创。

### 4. 底栏样式枚举与布局

`GuiyuDock.kt`

`ChromeDockStyle` 三值枚举、`GuiyuDockLayout` 布局常量、旧偏好迁移。

### 5. 手势观察策略

`LiquidNavGestures.kt`

Initial-pass 观察，只在拖拽真正开始时消费事件，普通点击仍交给子项 `clickable`——用于修复 1.5.327「底栏可见但完全点不动」。

### 6. 听屿侧集成层

`DockFloatingStyles.kt` 内的适配代码：原快照底栏矩形由 Web DOM 上报、图标改 SVG 位图管线、主题色改 `ChromeSurface`、玻璃材质降至 backdrop 1.0.6。

## 移植与改编（版权归上游）

| 文件 / 部分 | 上游 | 许可 |
|---|---|---|
| `DockFloatingStyles.kt` 渲染主体、`LiquidInteraction.kt`、`NavigationMaterial.kt` | [ColdP/AuraPlayer](https://github.com/ColdP/AuraPlayer) | AGPL-3.0-or-later |
| `ChromeNavigation.kt`、`LiquidNavMotion.kt`、`LiquidNavPill.kt`、`LiquidNavHighlight.kt` | [Kyant0/AndroidLiquidGlass](https://github.com/Kyant0/AndroidLiquidGlass) | Apache-2.0 |
| `HyperOsMotion` 的弹簧时间常数与按压参数 | [compose-miuix-ui/miuix](https://github.com/miuix-kotlin-multiplatform/miuix) | Apache-2.0 |
| `DockGlassOptics.kt` 的色散 AGSL | [Kyant0/Backdrop](https://github.com/Kyant0/Backdrop) 1.0.6 | Apache-2.0 |
| 三套底栏的样式设计与动效配方 | AuraPlayer / MIUIX | 同上 |

完整署名见 `THIRD-PARTY-NOTICES.md`。

## 本快照的整理与底栏改编

- **Kirito-Jun** — <https://github.com/Kirito-Jun>
