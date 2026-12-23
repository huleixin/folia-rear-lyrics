# 听屿预测性返回改造方案（SeekableTransitionState）

日期：2026-12-12  
状态：**只出方案，未改路由架构**。等确认后实施。  
范围：手机版主路由 + 设置二三级页；底部面板、弹窗、播放器 sheet 继续使用 commit-only，不在本轮改造内。

## 1. 现状与为什么现在不跟手

- `CommittedBackHandler` 只消费 `PredictiveBackHandler` 的 progress，不驱动任何页面位移，见 `chrome/CommittedBackHandler.kt`。
- `SettingsRouteMotion.predictiveBack` 固定为 `null`；`SettingsBackHandler` 直接转给 commit-only 的 `BackHandler`，见 `chrome/SettingsRouteMotion.kt`。
- 主路由用 `updateTransition(destination)` + `AnimatedContent`，只组合 confirmed slot。上一页在手势开始时不是 live composition，因此没有“上一页随手指露出”的画面。
- 第二轮没有用假缩放/遮罩冒充跟手预览，这个结论仍然成立。

## 2. 目标行为

1. 系统返回手势开始时，当前页跟手指右移/缩小，上一页从左侧以 25% 视差和 `alpha=.9` 露出。
2. 松手未过阈值：弹簧回弹到当前页，不提交导航。
3. 松手过阈值：当前页继续走完，提交 pop；提交后不再播放第二次 500ms 页面转场。
4. 设置二三级页、主页面 PUSH/POP 共用同一套 seek 时钟；TAB 切换不接预测性返回。
5. 手势过程中不重新创建 WebView/播放器表面；做不到 live 的页面回退到 commit-only。

## 3. 技术方案

Compose 1.10.3 已提供：

- `androidx.compose.animation.core.SeekableTransitionState<T>`
- `rememberTransition(TransitionState<T>)`
- `Transition<T>.AnimatedContent(...)` 重载

核心结构：

```kotlin
val routeState = remember { SeekableTransitionState<NativePage?>(initialPage) }
val routeTransition = rememberTransition(routeState, label = "native-route-seek")

routeTransition.AnimatedContent(
    contentKey = { page -> pageRouteKey(page) },
    transitionSpec = { /* 复用现有 PUSH/POP/设置几何 */ },
) { page -> /* 现有 routeContent */ }
```

### 3.1 路由状态

新增 `chrome/SeekableRouteMotion.kt`（或并入 `SettingsRouteMotion.kt`）：

```kotlin
class SeekableRouteMotion(
    val state: SeekableTransitionState<NativePage?>,
    val current: NativePage?,
    val parent: NativePage?,
) {
    suspend fun seek(progress: Float, backwards: Boolean)
    suspend fun commit()
    suspend fun cancel()
}
```

- `current` 是 confirmed page，仍由现有 `pages` / `routePage` 决定。
- `parent` 由路由栈 `pages` 的上一项计算；设置页要沿 `NativeSettingsDestination` 的父级解析，不能简单取 list 上一项。
- `seek(progress)` 调 `state.seekTo(progress, targetState = parent)`。`progress` 直接映射 0..1，不再乘 500ms，保证手指与画面 1:1。
- `commit()` 调 `state.animateTo(parent)`；动画结束后才执行现有 `pop` 回调。
- `cancel()` 调 `state.animateTo(current)`；`CancellationException` 分支必须调用，且不能吞掉异常。

### 3.2 手势入口

在 `ComposeChromeHost` 主路由层放**唯一**一个 `PredictiveBackHandler`，不要每个页面各放一个：

```kotlin
PredictiveBackHandler(enabled = routeMotion.canPredictiveBack) { progress ->
    var last = 0f
    try {
        progress.collect { event ->
            last = event.progress
            routeMotion.state.seekTo(last, routeMotion.parent)
        }
        routeMotion.state.animateTo(routeMotion.parent)
        commitPop()                 // 只在这里提交一次
    } catch (c: CancellationException) {
        routeMotion.state.animateTo(routeMotion.current)
        throw c
    }
}
```

- `canPredictiveBack` 排除：stage/WebView 当前页、播放器全屏、`TyPanel` 打开、歌词舞台手势区、`LocalWebOverlayActive`、系统“移除动画”。
- 设置页内部的 `SettingsBackHandler` 不再各自注册 `PredictiveBackHandler`；只保留 `enabled` 查询，把事件交给根层。
- 底部面板/弹窗仍走 `CommittedBackHandler`，因为它们有自己的 drag/dismiss 优先级；根层 handler 要在这些打开时禁用。

### 3.3 转场几何

- 不新建一套曲线：`transitionSpec` 继续调用现有 `settingsPageTransform` / `NativeMotionKind.PUSH/POP` 几何，但 `initialState`/`targetState` 来自 seek state。
- 手势阶段 seek 逐帧设置 fraction，不跑 500ms 时钟；松手 commit/cancel 用 `TingYuMotion.MiuixNavLiveSpring`（`damping=1, stiffness=146, threshold=.0025`），与 Miuix `NavSettleEasing` 的手势 commit/cancel 用法一致。
- 方向：目标页索引小于当前页才允许 seek；TAB 同级切换直接禁用预测性返回，避免左右方向错误。
- 背景遮罩：现有 `alpha=.9` 的 covered page 逻辑保留；跟手阶段也走同一 alpha 插值，不额外加 scrim。

### 3.4 页面 live 化边界

| 页面 | 是否 live 预览 | 说明 |
|---|---|---|
| 设置首页/二三级原生页 | 是 | 纯 Compose，状态可复用 |
| 首页/资料库/搜索原生页 | 是 | 已有 `SaveableStateProvider`，父页可组合 |
| 歌词舞台（WebView） | 否，commit-only | 避免复制 WebView/音频会话；手势只做当前页跟手，父页不 live |
| 全屏播放器/沉浸播放器 | 否，commit-only | Surface/共享元素生命周期复杂，先不接 |
| `TyPanel`/弹窗/队列 sheet | 否，commit-only | 保持现有 drag 优先级 |

## 4. 改动文件清单

| 文件 | 改动 |
|---|---|
| `chrome/SeekableRouteMotion.kt`（新增） | `SeekableTransitionState` 封装、父页解析、seek/commit/cancel |
| `chrome/SettingsRouteMotion.kt` | 移除 `SettingsBackSeek` 占位；`rememberSettingsRouteMotion` 接入 seek state；保留几何函数 |
| `chrome/ComposeChromeHost.kt` | `rememberSettingsRouteMotion` 内部 `updateTransition` → `rememberTransition(seekState)`；`AnimatedContent` 改用 Transition 重载；保留现有 `SharedTransitionLayout` 包裹；根层 `PredictiveBackHandler` |
| `chrome/CommittedBackHandler.kt` | 保留 commit-only；新增 `predictiveEnabled` 查询或拆出 `CommitBackHandler`，避免与根层重复注册 |
| `chrome/SettingsFullScreenFrame.kt` | `predictiveBack` 参数改为查询根层能力，不再自注册 |
| `chrome/ComposeChromeHost.kt` 路由栈 | 暴露 `parentOf(current)`，区分设置父级/主路由父级 |
| `chrome/NativePageRetention.kt` | 复用 `NativeRouteMotion.previous(key)` 与 `NativePageRetention.find` 计算 live 父页；不改现有 LRU 上限 |
| `chrome/NativeMotionPolicy.kt` | 增加 `canPredictiveBack(from,to)` 与方向判断，TAB/ stage 排除 |
| `android/app/src/test/.../SeekableRouteMotionTest.kt`（新增） | 纯状态测试：seek 0/0.5/1、cancel、commit、TAB 禁用 |
| `docs/ui-system/PREDICTIVE_BACK_SEEKABLE_PLAN_2026-12-12.md` | 本方案 |

## 5. 风险评估

| 风险 | 等级 | 说明与缓解 |
|---|---|---|
| 父页 live 组合导致双份 WebView/Surface | 高 | 只对原生页开启 live；stage/player 直接 `canPredictiveBack=false`，回退 commit-only |
| 设置页父级解析错误（split pane / 二级页） | 中 | 用 `NativeSettingsDestination` 父级表，不用 list 相邻项；加单测覆盖 split/phone |
| 手势中提交导航导致双重 pop | 中 | 根层只注册一个 handler；`commit()` 完成后置 `consumed=true`，`SettingsBackHandler` 不再触发 |
| `SeekableTransitionState.seekTo` 与模型 key 变化冲突 | 中 | 用 route key（`pageRouteKey`）而不是 model key；seek 期间冻结 `latestPages` 更新 |
| 预测性返回与 `TyPanel`/lyrics 手势抢事件 | 中 | `enabled` 统一由根层查询；面板打开/歌词手势区/播放器全屏时禁用 |
| `SharedTransitionLayout` 共享元素在 seek 中重复配对 | 中 | 当前 route `AnimatedContent` 已被 `SharedTransitionLayout` 包裹；seek 期间保留同一 layout，只对原生页开启 live，封面/播放器共享元素页禁用预测性返回 |
| `settings:split` / `settingsDualPane` contentKey 与 seek 目标不一致 | 中 | seek 的 target 用 `pageRouteKey` 而非 model key；split 双栏时先禁用预测性返回，等单栏灰度通过后再评估 |
| API 行为差异（Compose 1.10.3） | 低 | 已核对 `SeekableTransitionState`、`rememberTransition(TransitionState)`、`Transition.AnimatedContent` 均存在；先在设置页灰度 |
| 系统未启用 `enableOnBackInvokedCallback` | 低 | 检查 Manifest/Activity；未启用时自动退回 commit-only，不影响功能 |
| 低端机 live 父页增加内存 | 中 | 仅原生页；父页复用 `savedPages`；在设置页先观察 PSS/帧时间 |

## 6. 实施顺序（确认后）

1. 只做设置页二三级：新增 seek state + 根层 handler，stage/player 全部禁用；跑单测与模拟器手势。
2. 扩展到主页面 PUSH/POP；TAB 保持现有动画。
3. 真机验证方向、阈值、回弹、WebView 页面不闪；再决定是否覆盖更多路由。
4. 每步独立提交，可单独回滚；不改 500ms 页面时钟，直到用户真机确认。

## 7. 本轮结论

- 1.5.331 已按本方案在设置页二三级灰度实现 `SeekableTransitionState` + `PredictiveBackHandler`，未改全路由。
- 实际实现与方案的差异：提交 settle 由 route host 的 `PendingSettingsBack` 完成，不放在页面级手势协程；因为 `AnimatedContent` 到达父页时可能先销毁 outgoing slot，页面级 handler 的 dispose 会取消协程，导致 `commit()` 不执行。
- 父页不靠深度猜测，使用 `NativeRouteMotion.previous(currentKey)` + `NativePageRetention` 按 key 查找；父页不可保留时禁用预览并退回 commit-only。
- 无手势 progress 的硬件/按钮返回直接 `commit()`，让正常 500ms 路由时钟播放；真实侧滑才走 `MiuixNavLiveSpring` 收尾。
- 灰度边界：设置索引根页、无父页、WebView overlay、内部 modal、公告详情、蓝牙非 Main 页、平板分栏均不启用 route seek。
