package io.github.huleixin.tingyu.chrome

import android.graphics.drawable.BitmapDrawable
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.material3.LocalTextStyle
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.glass.GlassNavIcons
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/GuiyuNavigation.kt
// 归屿的导航内容保留同一个选中动画，面板和播放进度由共享底栏绘制。
private val GUIYU_TAB_ICONS = arrayOf("recommend", "library", "search", "settings")
private val GUIYU_TAB_LABELS = arrayOf("推荐", "资料库", "搜索", "设置")

@Composable
internal fun GuiyuNavigation(
    s: ChromeSurface,
    modifier: Modifier,
    navigationEnabled: Boolean,
    safeBottom: Dp = 0.dp,
    action: (String, Double) -> Unit,
) {
    val palette = LocalInterfacePalette.current
    val ink = chromeColor(s.ink)
    val accent = chromeColor(s.accent)
    val scope = rememberCoroutineScope()
    val motion = remember { LiquidNavMotion(scope, s.selected) }
    val latest by rememberUpdatedState(s)
    val latestAction by rememberUpdatedState(action)
    LaunchedEffect(s.selected, s.reducedMotion) { if (s.selected >= 0) motion.select(s.selected, s.reducedMotion) }
    LaunchedEffect(s.disabled) { if (s.disabled) motion.cancel(s.selected, s.reducedMotion) }

    BoxWithConstraints(modifier.testTag("guiyu-navigation")) {
        val navHeight = GuiyuDockLayout.NavHeightDp.dp
        val bottomPadding = GuiyuDockLayout.NavBottomPaddingDp.dp
        val navBottom = safeBottom + bottomPadding
        val navBandHeight = navHeight + navBottom
        BoxWithConstraints(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(navBandHeight)
                .padding(start = 10.dp, end = 10.dp, bottom = navBottom),
        ) {
            val density = LocalDensity.current
            val slotWidth = maxWidth / 4
            val extent = with(density) { slotWidth.toPx() }
            val touch = Modifier.liquidNavGestures(
                motion = motion,
                vertical = false,
                extent = extent,
                disabled = !navigationEnabled || s.disabled,
                reduced = s.reducedMotion,
                selected = { latest.selected },
                action = { name, value -> latestAction(name, value) },
            )
            // The selected state is a travelling pair: one radial halo behind the icon and
            // one short underline below the label. Both read the same LiquidNavMotion value,
            // so a tap, a tab drag and a fast re-selection all hand off from the current
            // position instead of drawing four independent fade in/out backgrounds.
            val selectedActive = s.selected >= 0 && !s.disabled
            if (selectedActive) {
                Canvas(Modifier.matchParentSize().testTag("guiyu-nav-glow")) {
                    val center = Offset(extent * (motion.value + .5f), 13.dp.toPx())
                    val radius = 24.dp.toPx()
                    val glow = Brush.radialGradient(
                        colorStops = arrayOf(
                            0f to accent.copy(alpha = if (s.light) .20f else .30f),
                            .48f to accent.copy(alpha = if (s.light) .085f else .15f),
                            1f to Color.Transparent,
                        ),
                        center = center,
                        radius = radius,
                    )
                    drawCircle(brush = glow, radius = radius, center = center)
                }
                Canvas(Modifier.matchParentSize().testTag("guiyu-nav-indicator")) {
                    val centerX = extent * (motion.value + .5f)
                    val lineHeight = 2.4.dp.toPx()
                    val baseWidth = 22.dp.toPx()
                    // Energy is zero at rest and peaks mid-flight. Only the width breathes;
                    // both endpoints stay on the icon/label centre line.
                    val stretch = motion.energy.coerceIn(0f, 1f) * 5.dp.toPx()
                    val width = baseWidth + stretch
                    val centerY = size.height - 4.dp.toPx()
                    val line = Brush.horizontalGradient(
                        listOf(
                            accent.copy(alpha = .82f),
                            accent,
                            accent.copy(alpha = .82f),
                        ),
                        startX = centerX - width / 2f,
                        endX = centerX + width / 2f,
                    )
                    drawRoundRect(
                        brush = line,
                        topLeft = Offset(centerX - width / 2f, centerY - lineHeight / 2f),
                        size = Size(width, lineHeight),
                        cornerRadius = CornerRadius(lineHeight / 2f),
                    )
                }
            }
            Row(Modifier.fillMaxSize().then(touch)) {
                repeat(4) { index ->
                    val context = LocalContext.current
                    val px = with(density) { 20.dp.roundToPx() }
                    val name = GUIYU_TAB_ICONS[index]
                    val bitmap = remember(index, s.light, px) {
                        (GlassNavIcons.load(context, name, false, s.light, px) as BitmapDrawable).bitmap.asImageBitmap()
                    }
                    val muted = if (s.light) palette.muted else ink.copy(alpha = .70f)
                    val source = remember { MutableInteractionSource() }
                    val active = motion.targetIndex == index && s.selected >= 0
                    fun weight() = if (latest.selected < 0 || latest.disabled) 0f else (1f - abs(motion.value - index)).coerceIn(0f, 1f)
                    val labelWeight by remember(index) {
                        derivedStateOf { if (weight() >= .5f) FontWeight.SemiBold else FontWeight.Normal }
                    }
                    Column(
                        Modifier.weight(1f).fillMaxHeight().padding(top = 2.dp, bottom = 6.dp)
                            .semantics { selected = active }
                            .clickable(
                                interactionSource = source,
                                indication = null,
                                enabled = navigationEnabled && !s.disabled,
                                role = Role.Tab,
                            ) {
                                motion.select(index, latest.reducedMotion)
                                latestAction("navigate", index.toDouble())
                            },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Canvas(
                            Modifier.size(20.dp).graphicsLayer {
                                val grow = 1f + .05f * weight()
                                scaleX = grow
                                scaleY = grow
                            },
                        ) {
                            drawImage(bitmap, colorFilter = palette.navigationPaint(accent, weight()))
                        }
                        Spacer(Modifier.height(3.dp))
                        BasicText(
                            s.label("nav$index", GUIYU_TAB_LABELS[index]),
                            style = LocalTextStyle.current.copy(
                                fontSize = 9.5.sp,
                                fontWeight = labelWeight,
                            ),
                            color = { lerp(muted, accent, weight()) },
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun GuiyuDockSurface(
    backdrop: com.kyant.backdrop.Backdrop,
    modifier: Modifier,
    timeline: ChromeTimeline?,
    showProgress: Boolean,
    playerFraction: () -> Float,
    playerOpacity: () -> Float,
) {
    val palette = LocalInterfacePalette.current
    val shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp)
    Box(modifier.testTag("guiyu-dock").guiyuFrosted(backdrop, palette.light, shape)
        .pointerInput(Unit) { detectTapGestures(onTap = {}) }) {
        if (showProgress) {
            GuiyuProgress(
                timeline = timeline,
                accent = palette.accent,
                track = palette.divider.copy(alpha = .24f),
                modifier = Modifier.fillMaxWidth().padding(horizontal = 12.dp)
                    .height(GuiyuDockLayout.ProgressHeightDp.dp)
                    .offset { androidx.compose.ui.unit.IntOffset(0,
                        (GuiyuDockLayout.PlayerTopPaddingDp + GuiyuDockLayout.PlayerHeightDp * playerFraction()).dp.roundToPx()) }
                    .graphicsLayer { alpha = playerOpacity() },
            )
        }
    }
}

@Composable
private fun GuiyuProgress(
    timeline: ChromeTimeline?,
    accent: Color,
    track: Color,
    modifier: Modifier,
) {
    val progress = remember { mutableFloatStateOf(0f) }
    val duration = timeline?.duration?.takeIf { it > 0.0 } ?: 0.0
    LaunchedEffect(timeline?.position, duration, timeline?.playing) {
        if (timeline == null || duration <= 0.0) {
            progress.floatValue = 0f
            return@LaunchedEffect
        }
        fun sample() {
            progress.floatValue = (timeline.at(android.os.SystemClock.elapsedRealtime()) / duration)
                .coerceIn(0.0, 1.0).toFloat()
        }
        sample()
        if (timeline.playing) {
            // 播放期间每帧采样，与 1.5.319 一致。
            // 1.5.325 曾改成 20Hz 定时采样（省一半绘制），1.5.326 按「以 319 为基线」回退。
            // 这一步只影响那根 1dp 进度线的刷新率，不影响底栏点击 —— 底栏点不动的真因是
            // 幽灵迷你条抢走指针事件（见 ChromeMiniPlayer 中同名注释 / VERSION-HISTORY §5.2）。
            while (true) {
                withFrameNanos { sample() }
            }
        }
    }
    Canvas(modifier) {
        val y = size.height / 2f
        val inset = 1.dp.toPx()
        drawLine(track, start = androidx.compose.ui.geometry.Offset(inset, y),
            end = androidx.compose.ui.geometry.Offset(max(inset, size.width - inset), y),
            strokeWidth = 1.dp.toPx())
        val end = (size.width * progress.floatValue).coerceIn(0f, size.width)
        if (end > inset) {
            drawLine(accent, start = androidx.compose.ui.geometry.Offset(inset, y),
                end = androidx.compose.ui.geometry.Offset(end, y), strokeWidth = 1.6.dp.toPx())
        }
    }
}
