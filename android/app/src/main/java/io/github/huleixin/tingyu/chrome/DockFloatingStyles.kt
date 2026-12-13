// android/app/src/main/java/io/github/huleixin/tingyu/chrome/DockFloatingStyles.kt
// 三套底栏的原生实现，移植自 AuraPlayer (https://github.com/ColdP/AuraPlayer)：
//   · 液态玻璃  ← GlassNavigation.kt 的 LiquidBottomTabs / LiquidBottomTab
//   · HyperOS   ← GlassNavigation.kt 的 HyperFloatingNavigationBar（harmonyFloating = false）
//   · HarmonyOS ← 同上（harmonyFloating = true）
// 动效、手势、材质配方与高光全部沿用上游；仅做听屿侧适配：
//   1. 尺寸：上游自己决定宽高（floatingNavigationWidth + height），
//      听屿的底栏矩形由 Web DOM 上报（ComposeChromeHost 传入 interactivePlacement），
//      因此这里一律填满传入矩形，不再自设高度——否则会被父矩形压扁。
//   2. 图标：上游用 ImageVector，听屿用 GlassNavIcons 的 SVG 位图。
//   3. 主题色：上游用固定色/强调色，听屿用 ChromeSurface 的 ink / accent / light。
//   4. 依赖：kyant0 backdrop 1.0.6（无 mochi、无 foregroundBackdrop、RuntimeShader 自理）。
package io.github.huleixin.tingyu.chrome

import android.graphics.drawable.BitmapDrawable
import android.os.Build
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.EaseOut
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.util.lerp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.fastCoerceIn
import androidx.compose.ui.util.fastRoundToInt
import com.kyant.backdrop.Backdrop
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberCombinedBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import com.kyant.backdrop.effects.blur
import com.kyant.backdrop.effects.lens
import com.kyant.backdrop.effects.vibrancy
import com.kyant.backdrop.highlight.Highlight
import com.kyant.backdrop.shadow.Shadow
import io.github.huleixin.tingyu.glass.GlassNavIcons
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.sign

private val DOCK_TAB_ICONS = arrayOf("recommend", "library", "search", "settings")
private val DOCK_TAB_LABELS = arrayOf("推荐", "资料库", "搜索", "设置")

/** 1.0.6 没有 isRuntimeShaderSupported()；液态折射与高光都依赖 API 33 的 AGSL。 */
private fun shaderSupported(): Boolean = Build.VERSION.SDK_INT >= 33

@Composable
internal fun HyperOsNavigation(
    s: ChromeSurface,
    backdrop: Backdrop,
    modifier: Modifier,
    navigationEnabled: Boolean,
    safeBottom: androidx.compose.ui.unit.Dp,
    action: (String, Double) -> Unit,
) = FloatingDockBar(s, backdrop, modifier, navigationEnabled, action, harmonyFloating = false)

@Composable
internal fun HarmonyOsNavigation(
    s: ChromeSurface,
    backdrop: Backdrop,
    modifier: Modifier,
    navigationEnabled: Boolean,
    safeBottom: androidx.compose.ui.unit.Dp,
    action: (String, Double) -> Unit,
) = FloatingDockBar(s, backdrop, modifier, navigationEnabled, action, harmonyFloating = true)

@Composable
internal fun LiquidGlassNavigation(
    s: ChromeSurface,
    backdrop: Backdrop,
    modifier: Modifier,
    navigationEnabled: Boolean,
    action: (String, Double) -> Unit,
) {
    val material = NavigationMaterialSettings.defaults(ChromeDockStyle.LIQUID_GLASS)
    CompositionLocalProvider(
        LocalNavigationMaterial provides material,
        LocalNavigationCornerShape provides RoundedCornerShape(percent = 50),
    ) {
        LiquidGlassTabs(s, backdrop, modifier, navigationEnabled, action)
    }
}

/** 听屿页签：SVG 位图 + 主题色着色，与上游 ImageVector + ColorFilter.tint 等价。 */
@Composable
private fun DockTabIcon(
    index: Int,
    light: Boolean,
    color: Color,
    size: androidx.compose.ui.unit.Dp,
) {
    val context = LocalContext.current
    val density = LocalDensity.current
    val px = with(density) { size.roundToPx() }
    val bitmap = remember(index, light, px) {
        (GlassNavIcons.load(context, DOCK_TAB_ICONS[index], false, light, px) as BitmapDrawable)
            .bitmap.asImageBitmap()
    }
    Canvas(Modifier.size(size)) {
        drawImage(bitmap, colorFilter = ColorFilter.tint(color))
    }
}

// ───────────────────────── 液态玻璃（LiquidBottomTabs） ─────────────────────────

@Composable
private fun RowScope.LiquidGlassTab(
    onClick: () -> Unit,
    enabled: Boolean,
    content: @Composable ColumnScope.() -> Unit,
) {
    val scale = LocalLiquidBottomTabScale.current
    Column(
        Modifier
            .clip(LocalNavigationCornerShape.current)
            .clickable(
                interactionSource = null,
                indication = null,
                enabled = enabled,
                role = Role.Tab,
                onClick = onClick,
            )
            .fillMaxHeight()
            .weight(1f)
            .graphicsLayer {
                scaleX = scale()
                scaleY = scale()
            },
        verticalArrangement = Arrangement.spacedBy(1.dp, Alignment.CenterVertically),
        horizontalAlignment = Alignment.CenterHorizontally,
        content = content,
    )
}

/**
 * 底栏导航请求去重闸门。
 *
 * 底栏上同时挂着两套点击入口：最上层 dragAnimation 的 pointerInput（onTap / onDragStopped）
 * 和 Row 里每个页签的 clickable。pointerInput 用 `awaitFirstDown(requireUnconsumed = false)`
 * 且全程不消费事件，所以一次点击**两条路径都会命中**，同一个 navigate 会被发两次。
 * 第二次落在路由转场途中（routeTransition 正在跑），会被路由层当作过期导航丢弃，
 * 真机表现就是「点了没反应，要再点一遍」。
 *
 * 这里按「同一目标 index + 120ms 窗口」去重：一次物理点击只放行一条 navigate。
 * 窗口取 120ms —— 大于单次点击两条路径的间隔（同一事件帧内，微秒级），
 * 小于用户连点两下不同页签的间隔（通常 >150ms），不会吞掉真实的快速切换。
 */
private class DockNavGate {
    private var lastIndex = Int.MIN_VALUE
    private var lastUptime = 0L

    fun allow(index: Int): Boolean {
        val now = android.os.SystemClock.uptimeMillis()
        if (index == lastIndex && now - lastUptime < 120L) return false
        lastIndex = index
        lastUptime = now
        return true
    }
}

@Composable
private fun LiquidGlassTabs(
    s: ChromeSurface,
    backdrop: Backdrop,
    modifier: Modifier,
    navigationEnabled: Boolean,
    action: (String, Double) -> Unit,
) {
    val material = LocalNavigationMaterial.current
    val cornerShape = LocalNavigationCornerShape.current
    val isLightTheme = s.light
    val accentColor = chromeColor(s.accent)
    val contentColor = if (isLightTheme) Color.Black else Color.White
    val tabsCount = 4
    val advancedMaterial = shaderSupported()
    val tabsBackdrop = rememberLayerBackdrop()
    val materialBackdrop = rememberLayerBackdrop()
    val canInteract = navigationEnabled && !s.disabled
    val latest by rememberUpdatedState(s)
    val latestAction by rememberUpdatedState(action)
    // 外框光学配方统一走 DockGlassOptics.dockGlassEffects：迷你播放条用的是同一组函数，
    // 两块玻璃的画面（模糊 / 折射 / 色散 / 表面 alpha）因此完全一致。
    // 液态内部模糊在上游原值 (3 * 8 / 18 ≈ 1.33dp) 上再提 10%，外框色散收敛到 0.45。

    BoxWithConstraints(modifier.testTag("liquid-glass-navigation"), contentAlignment = Alignment.CenterStart) {
        val density = LocalDensity.current
        // 上游几何：外层 64dp、内圈 56dp，四边各留 4dp —— 内外圈必须等距，否则内圈会顶满外圈。
        // 听屿的底栏矩形由 Web DOM 上报，高度不固定，所以按「外层填满矩形、内圈四周内缩 4dp」还原上游比例。
        val inset = 4.dp
        val innerHeight = (maxHeight - inset * 2).coerceAtLeast(0.dp)
        val tabWidth = with(density) {
            (constraints.maxWidth.toFloat() - 8.dp.toPx()).coerceAtLeast(1f) / tabsCount
        }
        val offsetAnimation = remember { Animatable(0f) }
        val offsetSpring = remember { spring(1f, 300f, 0.5f) }
        val panelOffset by remember(density, constraints.maxWidth) {
            derivedStateOf {
                val fraction = (offsetAnimation.value / constraints.maxWidth.coerceAtLeast(1))
                    .fastCoerceIn(-1f, 1f)
                with(density) {
                    // 上游是 4.dp；听屿底栏几乎贴屏幕左右边缘，同样的 4dp 在长按拖动时
                    // 会把外框推出屏幕，这里收到 2.dp 并按拖动量收敛，避免越界。
                    2.dp.toPx() * fraction.sign * EaseOut.transform(abs(fraction))
                }
            }
        }
        val isLtr = LocalLayoutDirection.current == LayoutDirection.Ltr
        val animationScope = rememberCoroutineScope()
        val selectedIndex = s.selected.coerceIn(0, tabsCount - 1)
        // 单次物理点击会同时命中 pointerInput 的 onTap 与页签 clickable，两条路径都发 navigate。
        // 用 DockNavGate 去重，避免第二条落在转场途中被路由层丢弃（表现为「点好几遍才有反应」）。
        val navGate = remember { DockNavGate() }
        val currentOnTabSelected by rememberUpdatedState<(Int) -> Unit> { index ->
            if (index != latest.selected && navGate.allow(index)) latestAction("navigate", index.toDouble())
        }
        val currentSelectedIndex by rememberUpdatedState(latest.selected.coerceIn(0, tabsCount - 1))
        val dragAnimation = remember(animationScope, tabsCount, tabWidth, isLtr) {
            var offsetRelease: kotlinx.coroutines.Job? = null
            fun releasePanel() {
                offsetRelease?.cancel()
                offsetRelease = animationScope.launch {
                    offsetAnimation.animateTo(0f, offsetSpring)
                }
            }
            DampedDragAnimation(
                animationScope = animationScope,
                initialValue = selectedIndex.toFloat(),
                valueRange = 0f..(tabsCount - 1).toFloat(),
                visibilityThreshold = 0.001f,
                initialScale = 1f,
                // 上游 78f / 56f ≈ 1.393；按需求再放大 1.5% 让内外框比例更协调。
                pressedScale = 78f / 56f * 1.015f,
                onDragStopped = {
                    val target = targetValue.fastRoundToInt().fastCoerceIn(0, tabsCount - 1)
                    if (target != currentSelectedIndex) currentOnTabSelected(target)
                    animateToValue(target.toFloat())
                    releasePanel()
                },
                onDrag = { _, amount ->
                    updateValue(
                        (targetValue + amount.x / tabWidth * if (isLtr) 1f else -1f)
                            .fastCoerceIn(0f, (tabsCount - 1).toFloat())
                    )
                    animationScope.launch {
                        offsetAnimation.snapTo(offsetAnimation.value + amount.x)
                    }
                },
            )
        }
        LaunchedEffect(dragAnimation, selectedIndex) {
            if (dragAnimation.targetValue != selectedIndex.toFloat()) {
                dragAnimation.animateToValue(selectedIndex.toFloat())
            }
        }
        val interactiveHighlight = remember(animationScope, isLtr, tabWidth) {
            InteractiveHighlight(animationScope) { size, _ ->
                Offset(
                    if (isLtr) (dragAnimation.value + 0.5f) * tabWidth + panelOffset
                    else size.width - (dragAnimation.value + 0.5f) * tabWidth + panelOffset,
                    size.height / 2f,
                )
            }
        }

        val solidContainer = if (isLightTheme) Color(0xFFF5F5F5) else Color(0xFF242424)
        val tabContent: @Composable RowScope.() -> Unit = {
            repeat(tabsCount) { index ->
                LiquidGlassTab(
                    onClick = {
                        dragAnimation.animateToValue(index.toFloat())
                        if (index != latest.selected && navGate.allow(index)) latestAction("navigate", index.toDouble())
                    },
                    enabled = canInteract,
                ) {
                    // 28dp：官方底栏图标墨迹 41px、1.5.322 是 35px，比值 1.17 → 24dp × 1.17 ≈ 28dp。
                    DockTabIcon(index, isLightTheme, LocalLiquidContentColor.current, 28.dp)
                    BasicText(
                        text = latest.label("nav$index", DOCK_TAB_LABELS[index]),
                        style = TextStyle(
                            color = LocalLiquidContentColor.current,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Medium,
                            textAlign = TextAlign.Center,
                        ),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }

        CompositionLocalProvider(LocalLiquidContentColor provides contentColor) {
            Row(
                Modifier
                    .graphicsLayer { translationX = panelOffset }
                    .then(
                        if (advancedMaterial) {
                            Modifier.drawLiquidGlassBackdrop(
                                backdrop = backdrop,
                                shape = { cornerShape },
                                exportedBackdrop = materialBackdrop,
                                effects = { dockGlassEffects(ChromeDockStyle.LIQUID_GLASS, material) },
                                highlight = {
                                    Highlight.Default.copy(
                                        alpha = dockHighlightAlpha(ChromeDockStyle.LIQUID_GLASS, isLightTheme, material)
                                    )
                                },
                                shadow = { Shadow.Default },
                                layerBlock = {
                                    val progress = dragAnimation.pressProgress
                                    // 按压外扩总量 6dp（每侧 3dp）：底栏离屏幕左右各 25dp、离底 22dp
                                    // （官方实测），外扩后仍留 22dp / 19dp，胶囊角点不会越出屏幕圆角弧线。
                                    val scale = lerp(1f, 1f + 6.dp.toPx() / size.width.coerceAtLeast(1f), progress)
                                    scaleX = scale
                                    scaleY = scale
                                },
                                onDrawSurface = {
                                    drawRect(dockSurfaceColor(ChromeDockStyle.LIQUID_GLASS, isLightTheme, material))
                                },
                            )
                        } else {
                            Modifier.shadow(6.dp, cornerShape, clip = false)
                                .clip(cornerShape)
                                .background(solidContainer, cornerShape)
                        }
                    )
                    .then(interactiveHighlight.modifier)
                    .fillMaxSize()
                    .padding(4.dp),
                verticalAlignment = Alignment.CenterVertically,
                content = tabContent,
            )
        }

        if (advancedMaterial) {
            CompositionLocalProvider(
                LocalLiquidBottomTabScale provides { lerp(1f, 1.2f, dragAnimation.pressProgress) },
                LocalLiquidContentColor provides contentColor,
            ) {
                Row(
                    Modifier
                        .clearAndSetSemantics { }
                        .alpha(0f)
                        .layerBackdrop(tabsBackdrop)
                        .graphicsLayer { translationX = panelOffset }
                        // 与内圈同高（上游 56dp）：这层是内圈折射的取色源，高度错位会让内圈折射取色偏移。
                        .height(innerHeight)
                        .fillMaxWidth()
                        .padding(horizontal = inset)
                        .graphicsLayer(colorFilter = ColorFilter.tint(accentColor)),
                    verticalAlignment = Alignment.CenterVertically,
                    content = tabContent,
                )
            }
        }

        Box(
            Modifier
                .padding(horizontal = inset)
                .graphicsLayer {
                    translationX = if (isLtr) {
                        dragAnimation.value * tabWidth + panelOffset
                    } else {
                        size.width - (dragAnimation.value + 1f) * tabWidth + panelOffset
                    }
                }
                .then(if (canInteract) interactiveHighlight.gestureModifier else Modifier)
                .then(if (canInteract) dragAnimation.modifier else Modifier)
                .then(
                    if (advancedMaterial) {
                        Modifier.drawLiquidGlassBackdrop(
                            backdrop = rememberCombinedBackdrop(materialBackdrop, tabsBackdrop),
                            shape = { cornerShape },
                            effects = {
                                val progress = dragAnimation.pressProgress
                                lens(
                                    10.dp.toPx() * progress * material.pressBoost / 100f * material.thickness / 100f,
                                    14.dp.toPx() * progress * material.pressBoost / 100f * material.refraction / 100f,
                                    chromaticAberration = material.dispersion ?: true,
                                )
                            },
                            highlight = {
                                Highlight.Default.copy(alpha = material.light(dragAnimation.pressProgress))
                            },
                            shadow = { Shadow.Default },
                            layerBlock = {
                                scaleX = dragAnimation.scaleX
                                scaleY = dragAnimation.scaleY
                                val velocity = dragAnimation.velocity / 10f
                                scaleX /= 1f - (velocity * 0.75f).fastCoerceIn(-0.2f, 0.2f)
                                scaleY *= 1f - (velocity * 0.25f).fastCoerceIn(-0.2f, 0.2f)
                            },
                            onDrawSurface = {
                                val progress = dragAnimation.pressProgress
                                drawRect(
                                    if (isLightTheme) Color.Black.copy(alpha = 0.1f)
                                    else Color.White.copy(alpha = 0.1f),
                                    alpha = 1f - progress,
                                )
                                drawRect(Color.Black.copy(alpha = 0.03f * progress))
                            },
                        )
                    } else {
                        val indicatorTint = (if (isLightTheme) Color.Black.copy(alpha = 0.08f) else Color.White.copy(alpha = 0.16f))
                            .let { it.copy(alpha = (it.alpha * material.selectionOpacity / 100f).coerceIn(0f, 1f)) }
                        Modifier.clip(cornerShape).background(indicatorTint, cornerShape)
                    }
                )
                // 上游内圈固定 56dp（外层 64dp），这里按矩形高度内缩 4dp 还原等距；
                // 用 fillMaxHeight 会让内圈顶满外层，上下没有间隙。
                .height(innerHeight)
                .fillMaxWidth(1f / tabsCount)
        )
    }
}

// ─────────────────── HyperOS / HarmonyOS 悬浮（HyperFloatingNavigationBar） ───────────────────

@Composable
private fun FloatingDockBar(
    s: ChromeSurface,
    backdrop: Backdrop,
    modifier: Modifier,
    navigationEnabled: Boolean,
    action: (String, Double) -> Unit,
    harmonyFloating: Boolean,
) {
    val style = if (harmonyFloating) ChromeDockStyle.HARMONY_OS else ChromeDockStyle.HYPER_OS
    val material = NavigationMaterialSettings.defaults(style)
    val capsule = RoundedCornerShape(percent = 50)
    val density = LocalDensity.current
    val animationScope = rememberCoroutineScope()
    val tabCount = 4
    val canInteract = navigationEnabled && !s.disabled
    val latest by rememberUpdatedState(s)
    val latestAction by rememberUpdatedState(action)
    val initialIndex = s.selected.coerceIn(0, tabCount - 1)
    // 单次物理点击会同时命中 pointerInput 的 onTap 与页签 clickable，两条路径都发 navigate。
    // 用 DockNavGate 去重，避免第二条落在转场途中被路由层丢弃（表现为「点好几遍才有反应」）。
    val navGate = remember { DockNavGate() }
    val currentOnTabSelected by rememberUpdatedState<(Int) -> Unit> { index ->
        if (index != latest.selected && navGate.allow(index)) latestAction("navigate", index.toDouble())
    }
    val currentSelectedIndex by rememberUpdatedState(latest.selected.coerceIn(0, tabCount - 1))
    // OS4 悬浮条整体压缩一档；上游用 0.82 同时驱动高度、图标与字号。
    val floatingScale = 0.82f

    val isDarkTheme = !s.light
    val contentColor = if (isDarkTheme) Color.White else Color.Black
    val selectedContentColor = if (harmonyFloating) chromeColor(s.accent) else contentColor
    val selectedSurface = if (isDarkTheme) Color.White.copy(alpha = 0.18f) else Color.Black.copy(alpha = 0.08f)
    val shadowColor = Color.Black.copy(alpha = 0.35f)
    val advancedMaterial = shaderSupported()

    BoxWithConstraints(
        modifier.testTag(if (harmonyFloating) "harmony-os-navigation" else "hyper-os-navigation"),
        contentAlignment = Alignment.CenterStart,
    ) {
        val innerPadding = 4.dp * floatingScale
        val innerPaddingPx = with(density) { innerPadding.toPx() }
        val innerWidthPx = with(density) { (maxWidth - innerPadding * 2).toPx().coerceAtLeast(0f) }

        // 鸿蒙光效：画在整个外框上（鸿蒙没有内框/选中块），由 dragAnimation 的手势回调驱动。
        // 不再单独挂 InteractiveHighlight.gestureModifier —— 那层 pointerInput 盖在整条底栏最上面，
        // 会把点击事件全部截走，整条底栏就点不动了。
        val interactiveHighlight = remember(animationScope, tabCount, innerPaddingPx) {
            InteractiveHighlight(
                animationScope = animationScope,
                // 只亮三分之一：光斑半径 = 外框宽度 / 6，高斯 σ = 半径 × 0.5 = 宽度 / 12，
                // 可见范围约 ±2σ ≈ 外框宽度的 1/3，不再把整条底栏都提亮。
                radius = { size -> size.width / 6f },
                // 去掉整面提亮：整面泛白会让「只亮 1/3」无从谈起。
                surfaceAlpha = 0f,
                falloffMultiplier = 0.5f,
                // 光停在最后触点位置淡出，不滑回按下时的起点（华为原版行为）。
                returnToStartOnRelease = false,
                // 曝光在 0.45 基础上再 +50% → 0.675：触点处接近过曝，光晕向外弥漫到 0。
                exposure = 0.675f,
                position = { size, offset ->
                    // 手势坐标相对内框（内缩 innerPadding），光效画在外框上，这里换算过去。
                    Offset(
                        (offset.x + innerPaddingPx).coerceIn(0f, size.width),
                        (offset.y + innerPaddingPx).coerceIn(0f, size.height),
                    )
                },
            )
        }
        var harmonyPointer by remember { mutableStateOf(Offset.Zero) }

        // ── 澎湃：MIUIX GlassNavigationBar 的双边缘指示器（见 HyperOsIndicatorMotion.kt）──
        // 鸿蒙没有选中块，仍然走 dragAnimation 的单值弹簧；澎湃改用两条边各自一个弹簧。
        val viewConfiguration = LocalViewConfiguration.current
        val hyperIndicator = remember(animationScope) { HyperOsIndicatorMotion(animationScope) }
        val hyperGesture = remember { HyperOsGesture() }
        val hyperPressedIndex = remember { mutableIntStateOf(-1) }
        val hyperDragging = remember { mutableStateOf(false) }
        // 松手后触发一次「核对归位」，对应上游 finally 里的 settleGeneration++。
        val hyperSettleTick = remember { mutableIntStateOf(0) }

        val dragAnimation = remember(tabCount, animationScope, interactiveHighlight) {
            DampedDragAnimation(
                animationScope = animationScope,
                initialValue = initialIndex.toFloat(),
                valueRange = 0f..(tabCount - 1).toFloat(),
                visibilityThreshold = 0.001f,
                initialScale = 1f,
                // OS4 按住时胶囊先收紧，松手立刻弹回。
                pressedScale = 0.9f,
                onDragStopped = {
                    if (harmonyFloating) {
                        val target = targetValue.fastRoundToInt().fastCoerceIn(0, tabCount - 1)
                        animateToValue(target.toFloat())
                        if (target != currentSelectedIndex) currentOnTabSelected(target)
                        interactiveHighlight.onRelease()
                    } else {
                        // 澎湃：松手才提交最终目的地（按下/拖动期间只是预览）。
                        // 状态清理放在最前面，对应上游的 finally —— 尺寸异常时也不能把指示器
                        // 留在按压态（否则填充加深与 0.9 缩放会一直挂着）。
                        hyperPressedIndex.intValue = -1
                        hyperDragging.value = false
                        hyperIndicator.setPressed(false)
                        hyperSettleTick.intValue++
                        val slot = hyperGesture.width / tabCount.coerceAtLeast(1)
                        if (slot > 0f) {
                            val target = (hyperGesture.selectionX / slot).toInt()
                                .fastCoerceIn(0, tabCount - 1)
                            hyperIndicator.animateTo(target * slot, (target + 1) * slot)
                            if (target != currentSelectedIndex) currentOnTabSelected(target)
                        }
                    }
                },
                onDrag = { size, amount ->
                    if (harmonyFloating) {
                        val slotWidth = size.width.toFloat() / tabCount.coerceAtLeast(1)
                        if (slotWidth > 0f) {
                            updateValue((targetValue + amount.x / slotWidth).fastCoerceIn(0f, (tabCount - 1).toFloat()))
                        }
                        harmonyPointer += amount
                        interactiveHighlight.onMove(harmonyPointer)
                    } else {
                        val width = size.width.toFloat()
                        val slot = width / tabCount.coerceAtLeast(1)
                        if (slot > 0f) {
                            val delta = amount.x
                            hyperGesture.selectionX += delta
                            if (hyperGesture.grabOffset.isNaN()) {
                                if (abs(hyperGesture.selectionX - hyperGesture.downX) < viewConfiguration.touchSlop) {
                                    // 还没越过 touchSlop：只更新按下项，指示器不动。
                                    hyperPressedIndex.intValue = (hyperGesture.selectionX / slot).toInt()
                                        .fastCoerceIn(0, tabCount - 1)
                                } else {
                                    // 保留按下时的锚点，而不是未完成动画的滞后位置。
                                    hyperGesture.grabOffset = hyperGesture.downX - hyperGesture.current * slot
                                }
                            }
                            if (!hyperGesture.grabOffset.isNaN()) {
                                // 走位范围比渲染范围各宽 TravelOvershootDp（上游 3dp）：
                                // 走位 [−overshoot, width + overshoot]，渲染仍夹在 [0, width]。
                                // 手指推过最外侧目的地时，弹簧目标继续往外走，渲染边被
                                // hyperOsIndicatorBounds 夹住 → 胶囊被压扁；弹簧不停，松手回弹。
                                // 这段与速度无关，慢速长按拖到边缘同样有挤压
                                // （1.5.329 把两边都设成 [0, width]，静态挤压量 = 0，
                                //   只剩与速度成正比的拖尾被夹住，所以快拖有、慢拖没有）。
                                val overshoot = HyperOsMotion.TravelOvershootDp * density.density
                                val maxLeft = (width + overshoot - slot).coerceAtLeast(-overshoot)
                                val chipLeft = (hyperGesture.selectionX - hyperGesture.grabOffset)
                                    .fastCoerceIn(-overshoot, maxLeft)
                                val next = (hyperGesture.selectionX / slot).toInt()
                                    .fastCoerceIn(0, tabCount - 1)
                                val target = hyperOsDragTarget(
                                    left = chipLeft,
                                    width = slot,
                                    minLeft = -overshoot,
                                    maxRight = width + overshoot,
                                    delta = delta,
                                    changedItem = next != hyperGesture.current,
                                )
                                hyperIndicator.animateTo(
                                    target.left,
                                    target.right,
                                    target.leftSpring,
                                    target.rightSpring,
                                )
                                hyperGesture.current = next
                                hyperPressedIndex.intValue = next
                            }
                        }
                    }
                },
                // OS4 松手即恢复按压缩放。
                awaitTargetBeforeRelease = false,
                followFingerImmediately = true,
                // 上游在 onDragStarted（手指按下那一刻）就 updateValue 到手指位置，
                // 导致「点一下」时内框先瞬移到点击处再回弹，视觉上像中途消失再出现。
                // 鸿蒙保持这个旧行为；澎湃改走上游 MIUIX 的「按下即预览」——
                // 指示器用弹簧滑到触点所在格（不是瞬移），松手才提交，所以不会回弹。
                onDragStarted = { size, position ->
                    if (harmonyFloating) {
                        harmonyPointer = position
                        interactiveHighlight.onPress(position)
                    } else {
                        val width = size.width.toFloat()
                        val slot = width / tabCount.coerceAtLeast(1)
                        if (slot > 0f) {
                            hyperGesture.width = width
                            hyperGesture.height = size.height.toFloat()
                            hyperGesture.downX = position.x
                            hyperGesture.selectionX = position.x
                            hyperGesture.grabOffset = Float.NaN
                            val current = (position.x / slot).toInt().fastCoerceIn(0, tabCount - 1)
                            hyperGesture.current = current
                            hyperPressedIndex.intValue = current
                            hyperDragging.value = true
                            hyperIndicator.animateTo(current * slot, (current + 1) * slot)
                            hyperIndicator.setPressed(
                                true,
                                hyperOsPressScale(size.height.toFloat(), density.density),
                            )
                        }
                    }
                },
                onTap = { size, position ->
                    if (harmonyFloating) {
                        val slotWidth = size.width.toFloat() / tabCount
                        if (slotWidth > 0f) {
                            val target = (position.x / slotWidth).toInt().fastCoerceIn(0, tabCount - 1)
                            animateToValue(target.toFloat())
                            currentOnTabSelected(target)
                        }
                        interactiveHighlight.onRelease()
                    } else {
                        // 澎湃：点按（未越过 touchSlop）—— 同样先清按压态，再落到触点所在格。
                        hyperPressedIndex.intValue = -1
                        hyperDragging.value = false
                        hyperIndicator.setPressed(false)
                        hyperSettleTick.intValue++
                        val slot = size.width.toFloat() / tabCount.coerceAtLeast(1)
                        if (slot > 0f) {
                            val target = (position.x / slot).toInt().fastCoerceIn(0, tabCount - 1)
                            hyperIndicator.animateTo(target * slot, (target + 1) * slot)
                            if (target != currentSelectedIndex) currentOnTabSelected(target)
                        }
                    }
                },
                onDragCancelled = {
                    if (harmonyFloating) {
                        animateToValue(currentSelectedIndex.toFloat())
                        interactiveHighlight.onRelease()
                    } else {
                        // 手势取消：退回已提交的选中项，不触发回调。
                        hyperPressedIndex.intValue = -1
                        hyperDragging.value = false
                        hyperIndicator.setPressed(false)
                        val slot = hyperGesture.width / tabCount.coerceAtLeast(1)
                        if (slot > 0f) {
                            hyperIndicator.animateTo(
                                currentSelectedIndex * slot,
                                (currentSelectedIndex + 1) * slot,
                            )
                        }
                    }
                },
                // 鸿蒙没有内框，选中靠内容色，沿用上游的临界阻尼。
                valueSpringDamping = if (harmonyFloating) 1f else 0.68f,
                valueSpringStiffness = if (harmonyFloating) 1000f else 250f,
                // 速度形变已移除，不再需要 trackDirectVelocity 追速度。
                // 不传时保持上游默认值 false，行为与原版完全一致。
                // 澎湃的指示器已改用双边缘弹簧，这里的单值弹簧只服务鸿蒙；
                // 保留 provider 以免改动鸿蒙手感。
                valueSpringFor = if (harmonyFloating) null else { distance ->
                    val t = (distance / (tabCount - 1).coerceAtLeast(1).toFloat()).coerceIn(0f, 1f)
                    androidx.compose.animation.core.spring(
                        dampingRatio = lerp(0.84f, 0.64f, t),
                        stiffness = lerp(300f, 240f, t),
                        visibilityThreshold = 0.001f,
                    )
                },
            )
        }
        val visualPressProgress = dragAnimation.pressProgress
        LaunchedEffect(dragAnimation, s.selected) {
            if (harmonyFloating && !dragAnimation.isDragging) {
                dragAnimation.animateToValue(s.selected.coerceIn(0, tabCount - 1).toFloat())
            }
        }
        // 澎湃：外部选中项变化（返回手势、路由回写）时，指示器归位到那一格。
        // 拖动中不抢控制权；首次布局直接 snap，不从 0 滑过来。
        LaunchedEffect(hyperIndicator, s.selected, innerWidthPx) {
            if (harmonyFloating || hyperDragging.value) return@LaunchedEffect
            val slot = innerWidthPx / tabCount.coerceAtLeast(1)
            if (slot <= 0f) return@LaunchedEffect
            val index = s.selected.coerceIn(0, tabCount - 1)
            if (hyperIndicator.unplaced) {
                hyperIndicator.snapTo(index * slot, (index + 1) * slot)
            } else {
                hyperIndicator.animateTo(index * slot, (index + 1) * slot)
            }
        }
        // 澎湃：松手后核对一次。松手时指示器已经滑到手指所在格并发了 navigate，
        // 但 s.selected 由 Web/host 异步回写 —— 万一 navigate 被路由层丢弃（转场途中、
        // 同一页重复点击），s.selected 不会变，上面那个 effect 也就不会重启，
        // 指示器会永远停在手指那一格，与实际页面对不上。
        // 上游用 finally 里的 settleGeneration++ 解决，这里延后一拍再核对，避免抢在回写之前。
        LaunchedEffect(hyperSettleTick.intValue) {
            if (harmonyFloating || hyperSettleTick.intValue == 0) return@LaunchedEffect
            kotlinx.coroutines.delay(260)
            if (hyperDragging.value) return@LaunchedEffect
            val slot = innerWidthPx / tabCount.coerceAtLeast(1)
            if (slot <= 0f) return@LaunchedEffect
            val index = latest.selected.coerceIn(0, tabCount - 1)
            hyperIndicator.animateTo(index * slot, (index + 1) * slot)
        }
        val pressedIndex by remember(dragAnimation, tabCount) {
            derivedStateOf {
                if (dragAnimation.pressProgress > 0.001f) {
                    dragAnimation.value.fastRoundToInt().fastCoerceIn(0, tabCount - 1)
                } else -1
            }
        }

        // ── 鸿蒙按压放大：不在包裹层做，改由 drawBackdrop 的 layerBlock 承担 ──
        // ⚠️ 上一版把 scale 挂在包裹层（Modifier.graphicsLayer）上，结果玻璃里的画面
        // 被放大并整体偏移。原因：drawBackdrop 内部按「未缩放的布局坐标」采样 backdrop，
        // 外层再叠一个 graphicsLayer，采样源与绘制目标就落在两个坐标系里 —— 采到的是
        // 错位区域的背景，再被外层放大，正好是实测截图里的现象。
        // 现在外框缩放走 drawBackdrop 自己的 layerBlock（与液态外框同一处、同一公式），
        // 库内部把采样与缩放放在同一坐标系；光效层不采样 backdrop，用同公式的
        // graphicsLayer 缩放即可让裁剪边界与外框严格重合。
        Box(Modifier.fillMaxSize()) {
            Box(
                Modifier
                    .fillMaxSize()
                    .shadow(6.dp, capsule, clip = false, ambientColor = shadowColor, spotColor = shadowColor)
                    .then(
                        if (advancedMaterial) {
                            Modifier.drawLiquidGlassBackdrop(
                                backdrop = backdrop,
                                shape = { capsule },
                                // 外框配方与迷你播放条共用（见 DockGlassOptics），两块玻璃画面保持一致。
                                effects = { dockGlassEffects(style, material, visualPressProgress) },
                                highlight = {
                                    Highlight.Default.copy(
                                        alpha = dockHighlightAlpha(style, s.light, material, visualPressProgress)
                                    )
                                },
                                shadow = { Shadow.Default },
                                layerBlock = {
                                    // 按压外扩总量 6dp（每侧 3dp），与液态外框完全同一公式。
                                    // 放在 layerBlock 里而不是外层：这一层位于 drawBackdrop 内部，
                                    // backdrop 采样与缩放共用同一坐标系，不会再出现画面偏移。
                                    if (harmonyFloating) {
                                        val pressScale = 1f +
                                            6.dp.toPx() / size.width.coerceAtLeast(1f) * dragAnimation.pressProgress
                                        scaleX = pressScale
                                        scaleY = pressScale
                                    }
                                },
                                onDrawSurface = {
                                    drawRect(dockSurfaceColor(style, s.light, material))
                                },
                            )
                        } else {
                            val solidBar = if (isDarkTheme) Color(0xFF242424) else Color(0xFFF5F5F5)
                            Modifier.clip(capsule).background(solidBar, capsule)
                        }
                    )
            )
            Box(Modifier.fillMaxSize().padding(innerPadding)) {
                // 选中块画在文字下层。单独包一层「外框圆角裁剪」的容器：
                // 澎湃的弹簧是欠阻尼（0.62），滑到位会过冲，之前内框会直接滑到外框外面去；
                // 原版是超出部分被外框圆角裁掉，块贴边仍可见，而不是整块跑出去。
                if (!harmonyFloating) {
                    Box(Modifier.fillMaxSize().clip(capsule)) {
                        Box(
                            Modifier
                                .fillMaxSize()
                                // 直接画圆角矩形，不走 clip + background：
                                // 内框在动画期间每帧重绘，省掉一次 path 裁剪能明显减轻底栏的帧负担。
                                .drawBehind {
                                    // 双边缘弹簧（见 HyperOsIndicatorMotion.kt）：左右两条边各跑一个弹簧，
                                    // 前缘快（0.7/0.4s）、后缘慢（0.75/0.5s），行程中胶囊被自然拉长成水滴形，
                                    // 收住时两端各自回弹。形变由**速度差**产生，不再按剩余距离手工拉伸。
                                    val bounds = hyperOsIndicatorBounds(
                                        left = hyperIndicator.left,
                                        right = hyperIndicator.right,
                                        containerWidth = size.width,
                                        // 听屿内框只留 3.28dp 内边距，没有 MIUIX 那 8dp 的内容内边距，
                                        // 再加 overhang 会让首末格被夹掉一侧，所以这里不内缩。
                                        inset = 0f,
                                    )
                                    val rawWidth = bounds.y - bounds.x
                                    if (rawWidth <= 0.5f) return@drawBehind
                                    // 按压缩放走**尺寸**而不是 canvas scale：圆角始终按实际高度算，两端保持正圆弧。
                                    val pressScale = hyperIndicator.scale
                                    val w = rawWidth * pressScale
                                    val h = size.height * pressScale
                                    val restAlpha = (selectedSurface.alpha * material.selectionOpacity / 100f)
                                        .coerceIn(0f, 1f)
                                    val pressDelta = if (isDarkTheme) {
                                        HyperOsMotion.PressFillDeltaDark
                                    } else {
                                        HyperOsMotion.PressFillDeltaLight
                                    }
                                    drawRoundRect(
                                        color = selectedSurface.copy(
                                            alpha = (restAlpha + pressDelta * hyperIndicator.fill).coerceIn(0f, 1f)
                                        ),
                                        topLeft = Offset(
                                            bounds.x + (rawWidth - w) / 2f,
                                            (size.height - h) / 2f,
                                        ),
                                        size = androidx.compose.ui.geometry.Size(w, h),
                                        cornerRadius = CornerRadius(h / 2f, h / 2f),
                                    )
                                }
                                .testTag("hyper-os-nav-capsule")
                        )
                    }
                }
                Row(Modifier.fillMaxSize(), verticalAlignment = Alignment.CenterVertically) {
                    repeat(tabCount) { index ->
                        // 鸿蒙：按下项内容换成强调色，沿用 pressProgress 驱动。
                        val pressedProgress = if (harmonyFloating && pressedIndex == index) {
                            dragAnimation.pressProgress
                        } else {
                            0f
                        }
                        val color = if (harmonyFloating) {
                            if (index == s.selected || pressedProgress > 0f) selectedContentColor
                            else contentColor.copy(alpha = 0.58f)
                        } else {
                            // OS4 用悬浮胶囊表达选中，不换内容色；
                            // 按下也不再变灰 —— 上游 GlassNavigationBarItemContent 只降透明度。
                            contentColor
                        }
                        // 澎湃按压反馈：整项透明度降到 0.6，150ms cubic-bezier(0.33, 0, 0.67, 1)。
                        // 图标不缩放、不变灰（上游行为）。鸿蒙恒为 1f，不受影响。
                        val contentAlpha by animateFloatAsState(
                            targetValue = if (!harmonyFloating && hyperPressedIndex.intValue == index) {
                                HyperOsMotion.PressedAlpha
                            } else {
                                1f
                            },
                            animationSpec = tween(
                                durationMillis = HyperOsMotion.ContentFadeMs,
                                easing = HyperOsMotion.ContentEasing,
                            ),
                            label = "hyperOsNavContentAlpha",
                        )
                        Column(
                            Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .semantics { selected = index == s.selected }
                                .graphicsLayer {
                                    // 两套样式都不缩放图标：
                                    // 鸿蒙原版点击时图标纹丝不动，位置变化只由触点光效表达；
                                    // 澎湃上游也只降透明度 —— 缩放会显得像多了一层「内框」。
                                    alpha = contentAlpha
                                }
                                .clickable(
                                    interactionSource = null,
                                    indication = null,
                                    enabled = canInteract,
                                    role = Role.Tab,
                                ) {
                                    if (index != latest.selected && navGate.allow(index)) latestAction("navigate", index.toDouble())
                                },
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            // 30.5 × 0.82 = 25dp：官方图标墨迹 41px vs 1.5.322 的 35px。
                            DockTabIcon(index, s.light, color, 30.5.dp * floatingScale)
                            BasicText(
                                text = latest.label("nav$index", DOCK_TAB_LABELS[index]),
                                style = TextStyle(
                                    color = color,
                                    fontSize = 15.sp * floatingScale,
                                    fontWeight = FontWeight.Medium,
                                    textAlign = TextAlign.Center,
                                ),
                                modifier = Modifier.padding(top = 2.dp * floatingScale),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
                if (canInteract) {
                    Box(Modifier.fillMaxSize().then(dragAnimation.modifier))
                }
            }
            // 鸿蒙光效：画在整个外框最上层（鸿蒙没有内框/选中块），只挂绘制层、不挂手势层。
            // 上游只挂了 .modifier，没挂 .gestureModifier —— pressAnimation 恒为 0，光效永远不出现；
            // 上一版补了手势层，结果那层 pointerInput 盖在整条底栏最上面，把点击全部截走，整条底栏点不动。
            // 现在光效由 dragAnimation 的 onDragStarted / onDrag / onTap / onDragStopped 驱动。
            //
            // 这一层不采样 backdrop（只画光斑），可以安全地单独缩放：
            // 用与外框 layerBlock 完全相同的公式，裁剪边界就始终等于外框边界，
            // 不会再出现「光效圆弧落在外框内部」的发光内框。
            if (harmonyFloating) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            val pressScale = 1f +
                                6.dp.toPx() / size.width.coerceAtLeast(1f) * dragAnimation.pressProgress
                            scaleX = pressScale
                            scaleY = pressScale
                        }
                        .clip(capsule)
                        .then(interactiveHighlight.modifier)
                )
            }
        }
    }
}
