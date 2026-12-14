package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.key
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

internal data class NativeStatusToastState(
    val type: String,
    val text: String,
    val token: Long,
    val persistent: Boolean = false,
    val favorite: Boolean = false,
    val durationMs: Int = 0,
    val stageSession: String? = null,
    val lyricTop: Float = -1f,
    val lyricBottom: Float = -1f,
)

@Composable
internal fun NativeStatusToastHost(
    state: NativeStatusToastState?,
    light: Boolean,
    safeTopDp: Float,
    safeBottomDp: Float = 0f,
    stage: ChromeSurface? = null,
    menuOpen: Boolean = false,
    onDismiss: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    var displayed by remember { mutableStateOf(state) }
    if (state != null) {
        displayed = state
    }

    LaunchedEffect(state?.token, state?.persistent, state?.type) {
        val current = state ?: return@LaunchedEffect
        if (!current.persistent) {
            delay(current.durationMs.takeIf { it > 0 }?.toLong() ?: if (current.type == "error") 3200L else 2200L)
            onDismiss(current.token)
        }
    }

    val shown = displayed
    if (shown != null && shown.stageSession != null) {
        val glass = LocalStageGlass.current
        if (stage == null || stage.session != shown.stageSession || glass == null) {
            LaunchedEffect(shown.token) { onDismiss(shown.token); displayed = null }
            return
        }
        key(shown.token) {
            StageFeedback(shown, stage, glass, state != null, safeTopDp, safeBottomDp, menuOpen, modifier)
        }
        return
    }
    if (stage != null && state != null && state.favorite) {
        LaunchedEffect(state.token) { onDismiss(state.token) }
        return
    }
    Box(
        modifier = modifier
            .fillMaxSize()
            .padding(top = (safeTopDp + 14f).dp, start = 20.dp, end = 20.dp),
        contentAlignment = Alignment.TopCenter,
    ) {
        AnimatedVisibility(
            visible = state != null && state.text.isNotBlank(),
            enter = slideInVertically(initialOffsetY = { -it }) + fadeIn(),
            exit = slideOutVertically(targetOffsetY = { -it }) + fadeOut(),
        ) {
            val active = displayed ?: return@AnimatedVisibility
            val bgColor = if (light) Color(0xF5FFFFFF) else Color(0xF21D232C)
            val borderColor = if (light) Color(0x14000000) else Color(0x22FFFFFF)
            val inkColor = if (light) Color(0xFF1F2329) else Color.White
            val iconColor = when (active.type) {
                "error" -> if (light) Color(0xFFDC2626) else Color(0xFFF87171)
                "success" -> if (light) Color(0xFF16A34A) else Color(0xFF4ADE80)
                else -> if (light) Color(0xFF2563EB) else Color(0xFF60A5FA)
            }
            val shape = RoundedCornerShape(999.dp)
            Row(
                modifier = Modifier
                    .testTag("native-status-toast")
                    .semantics { liveRegion = LiveRegionMode.Polite }
                    .widthIn(max = 360.dp)
                    .shadow(8.dp, shape, clip = false)
                    .background(bgColor, shape)
                    .border(0.75.dp, borderColor, shape)
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                NativeStatusToastIcon(type = active.type, color = iconColor)
                Text(
                    text = active.text,
                    color = inkColor,
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = if (active.type == "error") Int.MAX_VALUE else 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun NativeStatusToastIcon(type: String, color: Color) {
    Canvas(Modifier.size(16.dp)) {
        val stroke = 1.8.dp.toPx()
        val r = size.minDimension / 2f - stroke / 2f
        val cx = size.width / 2f
        val cy = size.height / 2f
        drawCircle(color = color, radius = r, style = Stroke(width = stroke))
        when (type) {
            "error" -> {
                drawLine(color, Offset(cx, cy - r * 0.42f), Offset(cx, cy + r * 0.12f), strokeWidth = stroke, cap = StrokeCap.Round)
                drawCircle(color, radius = stroke * 0.55f, center = Offset(cx, cy + r * 0.44f))
            }
            "success" -> {
                val p = Path().apply {
                    moveTo(cx - r * 0.42f, cy + r * 0.02f)
                    lineTo(cx - r * 0.08f, cy + r * 0.36f)
                    lineTo(cx + r * 0.46f, cy - r * 0.30f)
                }
                drawPath(p, color = color, style = Stroke(width = stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
            }
            else -> {
                drawCircle(color, radius = stroke * 0.55f, center = Offset(cx, cy - r * 0.36f))
                drawLine(color, Offset(cx, cy - r * 0.06f), Offset(cx, cy + r * 0.42f), strokeWidth = stroke, cap = StrokeCap.Round)
            }
        }
    }
}

// Prefer the space below the header. In the absence of DOM lyrics (Canvas /
// WebGL), reserve the center of the scene. No position polling or frame clock.
internal fun stageFeedbackY(height: Float, top: Float, bottom: Float, space: Float, menuBottom: Float,
                            wordTop: Float, wordBottom: Float): Float? {
    val low = minOf(height * .34f, if (wordTop >= 0f) wordTop * height else height)
    val high = maxOf(height * .66f, wordBottom * height)
    if (menuBottom <= 0f && top + space <= minOf(low, bottom)) return top
    val above = bottom - space
    return above.takeIf { it >= maxOf(top, high, menuBottom + 8f) }
}

@Composable
private fun StageFeedback(message: NativeStatusToastState, stage: ChromeSurface, glass: StageGlassLayout,
                          visible: Boolean, safeTop: Float, safeBottom: Float, menuOpen: Boolean, modifier: Modifier) {
    val view = LocalView.current
    // A suppressed success still gets the same single accessibility announcement.
    @Suppress("DEPRECATION")
    LaunchedEffect(message.token) { if (visible) view.announceForAccessibility(message.text) }
    val density = LocalDensity.current
    val motion = remember { MutableTransitionState(false) }
    motion.targetState = visible
    BoxWithConstraints(modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        val hidden = stage.controlsHidden
        val top = if (hidden) safeTop + 10f else maxOf(safeTop, glass.headerBottom) + 10f
        val bottom = if (hidden) maxHeight.value - safeBottom - 10f else
            NativeFooterLayout.rect("stage", maxWidth.value, maxHeight.value, safeTop, safeBottom, false).top - 10f
        val menu = if (menuOpen && glass.menuBottom <= 0f) maxHeight.value else glass.menuBottom
        val available = stageFeedbackY(maxHeight.value, top, bottom, 20f + 20f * density.fontScale,
            menu, message.lyricTop, message.lyricBottom)
        val y = available ?: if (message.favorite) return@BoxWithConstraints else top
        val shape = RoundedCornerShape(999.dp)
        val move = with(density) { 3.dp.roundToPx() }
        AnimatedVisibility(visibleState = motion, modifier = Modifier.offset(y = y.dp),
            enter = fadeIn() + slideInVertically { -move },
            exit = fadeOut() + slideOutVertically { -move }) {
            Row(Modifier.testTag("stage-feedback").padding(horizontal = 16.dp)
                .widthIn(max = 360.dp).background(Color(0xD52B2726), shape)
                .border(.7.dp, Color(0x26FFFFFF), shape).padding(horizontal = 14.dp, vertical = 7.dp),
                horizontalArrangement = Arrangement.spacedBy(7.dp), verticalAlignment = Alignment.CenterVertically) {
                NativeStatusToastIcon(message.type, when (message.type) {
                    "error" -> Color(0xFFFF9898)
                    "success" -> Color(0xFF86E79A)
                    else -> Color(0xFFAAD4FF)
                })
                Text(message.text, color = Color.White, fontSize = 13.sp, fontWeight = FontWeight.Medium)
            }
        }
    }
}
