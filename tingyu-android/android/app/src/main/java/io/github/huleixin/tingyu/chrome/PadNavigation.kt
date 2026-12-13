package io.github.huleixin.tingyu.chrome

import android.graphics.drawable.BitmapDrawable
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.kyant.backdrop.Backdrop
import io.github.huleixin.tingyu.glass.GlassNavIcons
import kotlin.math.abs
import kotlin.math.roundToInt

private val PadNavItemHeight = 70.dp
private val PadNavItemGap = 12.dp
private val PadNavSlotPitch = PadNavItemHeight + PadNavItemGap
private val PadGuiyuCornerRadius = 18.dp

// The tablet rail is separate from the unchanged phone liquid-tab animation.
@Composable
internal fun PadNavigation(
    s: ChromeSurface,
    backdrop: Backdrop,
    modifier: Modifier,
    dockStyle: String = ChromeDockStyle.ISLAND,
    action: (String, Double) -> Unit,
) {
    if (dockStyle == ChromeDockStyle.GUIYU) {
        PadGuiyuNavigation(s = s, backdrop = backdrop, modifier = modifier, action = action)
        return
    }
    val palette = LocalInterfacePalette.current
    Column(
        modifier
            .chromeGlass(backdrop, s.light, 24.dp, ChromeGlassPresets.active(), ChromeGlassPresets.NavFill)
            .padding(horizontal = 6.dp, vertical = 22.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("听屿", color = palette.ink, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text("TINGYU", color = palette.muted, fontSize = 9.sp, letterSpacing = 2.sp)
        Spacer(Modifier.height(36.dp))
        listOf("推荐", "资料库", "搜索", "设置").forEachIndexed { index, title ->
            Column(
                Modifier.fillMaxWidth().height(PadNavItemHeight).clip(RoundedCornerShape(18.dp))
                    .background(if (s.selected == index) palette.accent.copy(alpha = .16f) else Color.Transparent)
                    .semantics { selected = s.selected == index }
                    .chromeClickable(enabled = !s.disabled, role = Role.Tab, corner = 18.dp) {
                        action("navigate", index.toDouble())
                    },
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                val context = LocalContext.current
                val px = with(LocalDensity.current) { 24.dp.roundToPx() }
                val bitmap = remember(index, s.light, s.selected == index, px) {
                    (GlassNavIcons.load(context, listOf("recommend", "library", "search", "settings")[index], s.selected == index, s.light, px) as BitmapDrawable).bitmap.asImageBitmap()
                }
                Canvas(Modifier.size(24.dp)) { drawImage(bitmap) }
                Text(title, color = palette.ink, fontSize = 12.sp, modifier = Modifier.padding(top = 5.dp))
            }
            Spacer(Modifier.height(PadNavItemGap))
        }
    }
}

/**
 * 平板「归屿」左侧纵向导航栏：
 * 严格保留原有定位、宽高、Logo 与四入口纵向排布，只将材质替换为轻量高斯磨砂，
 * 并用柔和径向光晕 + 左侧纵向流光短线替代实体胶囊背景；切换 Tab 时复用 LiquidNavMotion
 * 的弹簧节奏同步上下滑行，静止态零循环动画。
 */
@Composable
private fun PadGuiyuNavigation(
    s: ChromeSurface,
    backdrop: Backdrop,
    modifier: Modifier,
    action: (String, Double) -> Unit,
) {
    val palette = LocalInterfacePalette.current
    val ink = palette.ink
    val accent = palette.accent
    val shape = RoundedCornerShape(PadGuiyuCornerRadius)
    val scope = rememberCoroutineScope()
    val motion = remember { LiquidNavMotion(scope, s.selected) }
    val latest by rememberUpdatedState(s)
    val latestAction by rememberUpdatedState(action)
    LaunchedEffect(s.selected, s.reducedMotion) {
        if (s.selected >= 0) motion.select(s.selected, s.reducedMotion)
    }
    LaunchedEffect(s.disabled) {
        if (s.disabled) motion.cancel(s.selected, s.reducedMotion)
    }

    Column(
        modifier
            .testTag("pad-guiyu-nav")
            .guiyuFrosted(backdrop, s.light, shape)
            .clip(shape)
            .padding(horizontal = 6.dp, vertical = 22.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text("听屿", color = ink, fontSize = 22.sp, fontWeight = FontWeight.Bold)
        Text("TINGYU", color = palette.muted, fontSize = 9.sp, letterSpacing = 2.sp)
        Spacer(Modifier.height(36.dp))

        val density = LocalDensity.current
        val pitchPx = with(density) { PadNavSlotPitch.toPx() }
        val touch = Modifier.liquidNavGestures(
            motion = motion,
            vertical = true,
            extent = pitchPx,
            disabled = s.disabled,
            reduced = s.reducedMotion,
            selected = { latest.selected },
            action = { name, value -> latestAction(name, value) },
        )
        Box(Modifier.fillMaxWidth()) {
            val selectedActive = s.selected >= 0 && !s.disabled
            if (selectedActive) {
                Canvas(Modifier.matchParentSize().testTag("pad-guiyu-nav-glow")) {
                    val slotCenterY = motion.value * PadNavSlotPitch.toPx() + (PadNavItemHeight / 2f).toPx()
                    val center = Offset(size.width / 2f, slotCenterY - 9.dp.toPx())
                    val radius = 26.dp.toPx()
                    val glow = Brush.radialGradient(
                        colorStops = arrayOf(
                            0f to accent.copy(alpha = if (s.light) .20f else .28f),
                            .5f to accent.copy(alpha = if (s.light) .085f else .14f),
                            1f to Color.Transparent,
                        ),
                        center = center,
                        radius = radius,
                    )
                    drawCircle(brush = glow, radius = radius, center = center)
                }
                Canvas(Modifier.matchParentSize().testTag("pad-guiyu-nav-indicator")) {
                    val slotCenterY = motion.value * PadNavSlotPitch.toPx() + (PadNavItemHeight / 2f).toPx()
                    val lineWidth = 2.6.dp.toPx()
                    val baseHeight = 24.dp.toPx()
                    // Stretch purely with transition velocity so idle resting state performs zero work.
                    val stretch = motion.energy.coerceIn(0f, 1f) * 6.dp.toPx()
                    val barHeight = baseHeight + stretch
                    val topY = slotCenterY - barHeight / 2f
                    val leftX = 2.5.dp.toPx()
                    val auraWidth = 6.dp.toPx()
                    val aura = Brush.verticalGradient(
                        listOf(Color.Transparent, accent.copy(alpha = if (s.light) .16f else .24f), Color.Transparent),
                        startY = topY - 3.dp.toPx(),
                        endY = topY + barHeight + 3.dp.toPx(),
                    )
                    drawRoundRect(
                        brush = aura,
                        topLeft = Offset((leftX + lineWidth / 2f - auraWidth / 2f).coerceAtLeast(0f), topY - 2.dp.toPx()),
                        size = Size(auraWidth, barHeight + 4.dp.toPx()),
                        cornerRadius = CornerRadius(auraWidth / 2f),
                    )
                    val line = Brush.verticalGradient(
                        listOf(
                            accent.copy(alpha = .78f),
                            accent,
                            accent.copy(alpha = .78f),
                        ),
                        startY = topY,
                        endY = topY + barHeight,
                    )
                    drawRoundRect(
                        brush = line,
                        topLeft = Offset(leftX, topY),
                        size = Size(lineWidth, barHeight),
                        cornerRadius = CornerRadius(lineWidth / 2f),
                    )
                }
            }
            Column(Modifier.fillMaxWidth().then(touch)) {
                val context = LocalContext.current
                val px = with(density) { 24.dp.roundToPx() }
                val muted = if (s.light) palette.muted else ink.copy(alpha = .74f)
                listOf("推荐", "资料库", "搜索", "设置").forEachIndexed { index, title ->
                    val name = listOf("recommend", "library", "search", "settings")[index]
                    val bitmap = remember(index, s.light, px) {
                        (GlassNavIcons.load(context, name, false, s.light, px) as BitmapDrawable).bitmap.asImageBitmap()
                    }
                    val source = remember { MutableInteractionSource() }
                    val active = motion.targetIndex == index && s.selected >= 0
                    fun weight() = if (latest.selected < 0 || latest.disabled) 0f else (1f - abs(motion.value - index)).coerceIn(0f, 1f)
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .height(PadNavItemHeight)
                            .semantics { selected = active }
                            .clickable(
                                interactionSource = source,
                                indication = null,
                                enabled = !s.disabled,
                                role = Role.Tab,
                            ) {
                                motion.select(index, latest.reducedMotion)
                                latestAction("navigate", index.toDouble())
                            },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Canvas(
                            Modifier.size(24.dp).graphicsLayer {
                                val grow = 1f + .045f * weight()
                                scaleX = grow
                                scaleY = grow
                            },
                        ) {
                            drawImage(bitmap, colorFilter = palette.navigationPaint(accent, weight()))
                        }
                        Text(
                            s.label("nav$index", title),
                            color = lerp(muted, accent, weight()),
                            fontSize = 12.sp,
                            fontWeight = FontWeight((450 + 200f * weight()).roundToInt()),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(top = 5.dp),
                        )
                    }
                    Spacer(Modifier.height(PadNavItemGap))
                }
            }
        }
    }
}
