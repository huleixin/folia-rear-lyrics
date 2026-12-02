# Jetpack Compose 性能精炼参考（听屿适用子集）

> 来源：`android/skills/jetpack-compose/jetpack-compose-performance` (`7f7b217`) 与 `skydoves/compose-performance-skills` (`1b32f81`)，已针对听屿 **Kotlin 2.3.10 + Compose 1.10.3（默认开启 Strong Skipping）** 去重与适配。

## 1. 状态读取与阶段延迟 (Phase Deferral)

- **高频动画与滚动读状态必须延后到 Layout / Draw**：
  - 透明度、缩放、旋转、颜色插值用 `Modifier.graphicsLayer { alpha = ... }`，不要直接传 `Modifier.alpha(state.value)`。
  - 位移用 `Modifier.offset { IntOffset(x(), y()) }`，避免每次像素变化触发重组。
  - 向下级子组件传递高频变化值时，优先传 lambda `() -> Float` 而非原始 `Float`。
- **禁止 Backwards Writes**：不得在同一次 Composition 过程中先读取某 `State`、随后在同组合或 Layout/Draw 写回同一 `State`（引发首帧跳变或无限重组）。
- **`derivedStateOf` 使用边界**：仅当输入变化频率显著高于输出变化频率（例如 `scrollState.firstVisibleItemIndex > 0`）或用于缓存重计算时才用 `remember { derivedStateOf { ... } }`；简单属性读取直接用 getter，不要给列表 `.size` 套 `derivedStateOf`。
- **宿主流收敛（听屿已有范式）**：参见 `PlayerHostPresentation.kt` —— 高频运行时状态流先投影为低频离散展示模型再 `distinctUntilChanged()`；Flow 收集在 Android 页面使用 `collectAsStateWithLifecycle()`。

## 2. Strong Skipping 模式下的稳定性正确姿势

- **不要盲目给集合模型加 `@Immutable` / `@Stable` 或替换为 `ImmutableList`**：
  - 在 Compose Strong Skipping 下，未标记稳定的类（含标准 `kotlin.collections.List`）按引用相等（`===`）快速跳过；强行标 `@Immutable` 或换用 `ImmutableList` 会迫使每次重组执行 `O(N)` 的 `.equals()`，在大歌单/搜索列表上反而比重组更慢！
  - 纯原始类型/`String` 的扁平 `data class` 已由编译器自动推断稳定，无需冗余标注。
- **跳过（Skipping）只是诊断手段，不是 KPI**：让 Composable 执行本身足够轻量、把变化推迟到 Draw/Layout 阶段，并用真机 `FrameTimingMetric` 验证。

## 3. Lazy 列表（歌单、搜索、曲库）与布局

- **必填 `key` 与 `contentType`**：`LazyColumn` / `LazyRow` / `LazyVerticalGrid` 的 `items` / `itemsIndexed` 必须同时提供原始类型 `key`（`String`/`Long`/`Int`）和 `contentType`，使槽位在异构行间复用。
- **避免 `O(N²)` 查找**：用 `itemsIndexed` 代替在 item 内调用 `list.indexOf(item)`。
- **选择态局部化**：选中态集合使用不可变 `Set` 状态或传递 `isSelected: () -> Boolean` lambda，避免单行勾选引起整个列表父作用域重组。
- **不在 item 内重复读 `CompositionLocal` 或收集共享 `Flow`**：在容器外读取一次并作为参数传入。
- **延迟共享元素过渡**：列表内使用 `sharedElement`/`sharedBounds` 时结合可见性判断（如 `Modifier.onVisibilityChanged`），避免预取离屏项提前创建过渡作用域。
- **减少树深与 Subcomposition**：热路径及 Lazy 项内避免 `BoxWithConstraints` / `SubcomposeLayout` / 嵌套深层 `Intrinsic` 测量 / 冗余包裹 `Box`。
- **自定义绘制与 Modifier**：
  - 高频自定义绘制使用 `Modifier.drawWithCache`，路径复用优先 `Path.rewind()` 而非 `reset()`。
  - `RuntimeShader` 与 `ShaderBrush` 在组合层 `remember`，尺寸 uniform 在 `drawWithCache` 更新，逐帧 uniform 在 `onDrawBehind` 更新。
  - 避免废弃的 `Modifier.composed`，改用 `Modifier.Node` + `ModifierNodeElement`；避免 `onGloballyPositioned` 追坐标再 `offset`（会产生 1 帧滞后）。

## 4. Release 测量与 Baseline Profiles

- **永远不要拿 Debug 构建数据当性能基线**：Debug 含 ART 解释执行与 Live Literals 开销；所有耗时/帧率对比必须在签名的 `Release` 变体下进行。
- **Baseline Profiles 参考**：若后续引入 `:baselineprofile` / `:macrobenchmark` 模块（参考 `android/performance-samples/MacrobenchmarkSample`），Profile 生成脚本必须同时覆盖**冷启动 + 核心列表滚动 + 播放器展开**，配合 `ReportDrawnWhen` 与 `CompilationMode.Partial(BaselineProfileMode.Require)` 验证 `StartupTimingMetric` 与 `FrameTimingMetric`。
