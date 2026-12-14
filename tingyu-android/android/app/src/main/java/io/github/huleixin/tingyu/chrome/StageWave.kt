package io.github.huleixin.tingyu.chrome

import android.graphics.Paint
import android.graphics.Path
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.dp
import io.github.huleixin.tingyu.DevicePerformanceTier
import io.github.huleixin.tingyu.LocalPerformanceTier
import kotlin.math.*

private fun ease(value: Float): Float {
    val p = value.coerceIn(0f, 1f)
    return p * p * (3f - 2f * p)
}

// Frame time is presentation only. Only the token-checked renderer can authorize promotion.
internal class WaveTimeline {
    // A warm renderer can beat publication by several frames. Do not flash
    // a label between the native draw and the JS presentation acknowledgement.
    var fastDraw = false
    var readyAt = -1f
        private set
    var releaseAt = -1f
        private set
    var cancelAt = -1f
        private set
    val hot get() = fastDraw || readyAt in 0f..122f
    fun ready(ms: Float) { if (readyAt < 0f && cancelAt < 0f) readyAt = ms }
    fun cancel(ms: Float) { if (cancelAt < 0f) cancelAt = ms }
    fun cover(ms: Float): Float {
        val t = if (cancelAt < 0f) ms else min(ms, cancelAt)
        val normal = ease(t / 182f)
        if (readyAt < 0f) return normal
        // Shorten the remaining rise continuously, even for a late first frame.
        return normal + (1f - normal) * ease((t - readyAt) / 46f)
    }
    fun canPromote(ms: Float) = readyAt >= 0f && cancelAt < 0f && cover(ms) >= 1f
    fun reveal(ms: Float) {
        if (releaseAt < 0f && canPromote(ms)) releaseAt = ms
    }
    fun retreat(ms: Float): Float {
        if (releaseAt < 0f) return 0f
        val duration = if (hot) 96f else 118f + 106f * ease((readyAt - 130f) / 122f)
        return ease((ms - releaseAt) / duration)
    }
    fun opacity(ms: Float) = (1f - retreat(ms)) *
        (if (cancelAt < 0f) 1f else 1f - ease((ms - cancelAt) / 116f))
}

internal class StageWaveVisit(
    val request: Long, val session: String, val track: String, val width: Int, val height: Int,
    val start: Long = System.nanoTime(),
) {
    val clock = WaveTimeline()
    var ms by mutableFloatStateOf(0f)
    var rendererCommitted by mutableStateOf(false)
    var drawnAt by mutableFloatStateOf(-1f)
    var promote by mutableStateOf(false)
    var cancelled by mutableStateOf(false)
    fun matches(token: Long, current: String, key: String, w: Int, h: Int) =
        !cancelled && request == token && session == current && track == key && width == w && height == h
}

@Composable
internal fun StageWaveOverlay(
    visit: StageWaveVisit, token: Long, ready: Boolean, shown: Boolean, reduced: Boolean,
    valid: () -> Boolean, onCancel: () -> Unit, onFinish: () -> Unit, modifier: Modifier,
    ownsBack: Boolean = true,
) {
    val currentToken by rememberUpdatedState(token)
    val currentReady by rememberUpdatedState(ready)
    val currentShown by rememberUpdatedState(shown)
    val currentValid by rememberUpdatedState(valid)
    val cancel by rememberUpdatedState(onCancel)
    val finish by rememberUpdatedState(onFinish)
    val low = LocalPerformanceTier.current == DevicePerformanceTier.LOW
    val simple = reduced || low
    if (ownsBack) CommittedBackHandler { cancel() }
    LaunchedEffect(visit, reduced) {
        val clock = visit.clock
        var running = true
        while (running) {
            withFrameNanos { nanos ->
                val t = ((nanos - visit.start) / 1_000_000f).coerceAtLeast(0f)
                if (!visit.cancelled && (!currentValid() || currentToken > visit.request || t >= 8400f)) cancel()
                if (visit.cancelled) clock.cancel(t)
                if (visit.drawnAt in 0f..180f) clock.fastDraw = true
                if (currentReady && currentToken == visit.request && !visit.cancelled) {
                    // Distinguish fast native draws from a late presentation ACK.
                    // Never advance the dim ramp until both have arrived.
                    clock.ready(t)
                    if (!visit.promote && (reduced || t < 17f || clock.canPromote(t))) {
                        visit.promote = true
                        settingsTrace("wave-promote", "request" to visit.request, "ms" to t, "hot" to clock.hot)
                    }
                    if (visit.promote && currentShown) {
                        clock.reveal(t)
                        if (reduced || clock.readyAt < 17f) running = false
                    }
                }
                visit.ms = t
                if (clock.opacity(t) <= 0f || (visit.cancelled && reduced)) running = false
            }
        }
        settingsTrace("wave-end", "request" to visit.request, "ms" to visit.ms, "cancelled" to visit.cancelled)
        finish()
    }
    Box(modifier.fillMaxSize().pointerInput(visit) {
        awaitPointerEventScope { while (true) awaitPointerEvent().changes.forEach { it.consume() } }
    }.graphicsLayer().drawWithCache {
        val w = size.width
        val h = size.height
        val cx = w * .5f
        val cy = h * .473f
        val center = Offset(cx, cy)
        val unit = min(1.dp.toPx(), min(w, h) / 320f)
        val blue = Color(0xff29dcff)
        val violet = Color(0xffad73ff)
        val night = Brush.radialGradient(listOf(Color(0xff1a3265), Color(0xff0c1839), Color(0xff040a1c)),
            center, max(w, h) * .54f)
        val left = Brush.radialGradient(listOf(blue, blue.copy(alpha = 0f)), Offset(0f, cy), w * .36f)
        val right = Brush.radialGradient(listOf(violet, violet.copy(alpha = 0f)), Offset(w, cy), w * .36f)
        val pen = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            strokeCap = Paint.Cap.ROUND
            style = Paint.Style.STROKE
        }
        val path = Path()
        val label = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = 0xffd6e5ff.toInt()
            textSize = 13f * unit
            letterSpacing = .18f
            textAlign = Paint.Align.CENTER
        }
        val bars = WaveBars(7, 23f * unit, 7.4f * unit, 4.4f * unit)
        val leftTint = ColorFilter.tint(blue)
        val rightTint = ColorFilter.tint(violet)
        val edge = Brush.verticalGradient(listOf(Color.Transparent, Color.White, Color.Transparent),
            cy - h * .33f, cy + h * .33f)
        onDrawBehind {
            val t = visit.ms
            val clock = visit.clock
            val opacity = clock.opacity(t)
            if (reduced || opacity <= 0f) return@onDrawBehind
            val exit = clock.retreat(t)
            val intensity = ease(t / 86f) * opacity
            val extent = ease((t - 28f) / 160f) * (1f - exit)
            drawRect(night, alpha = clock.cover(t) * opacity)
            if (!simple) {
                drawRect(left, alpha = .28f * intensity)
                drawRect(right, alpha = .26f * intensity)
            }
            val canvas = drawContext.canvas.nativeCanvas
            for (side in 0..1) {
                val x = side * w
                val dir = 1f - 2f * side
                val light = if (side == 0) blue else violet
                val reach = (cx - 29f * unit) * extent
                val amplitude = unit * (15f + 36f * ease(t / 164f)) * (1f - .78f * ease((t - 280f) / 200f))
                val swing = sin(t * .018f + side * .52f - 1.4f)
                path.rewind()
                path.moveTo(x, cy + dir * amplitude * swing)
                path.cubicTo(x + dir * reach * .32f, cy - dir * amplitude * (1f + swing),
                    x + dir * reach * .52f, cy + dir * amplitude * swing * .55f,
                    x + dir * reach, cy + dir * amplitude * (1f - extent) * swing)
                for (i in (if (simple) 4 else 7) downTo 0) {
                    pen.strokeWidth = unit * (if (i == 0) 1.55f else i * 7f)
                    pen.color = when {
                        i == 0 -> 0xffefffff.toInt()
                        i == 1 && side == 1 -> 0xffffbdfd.toInt()
                        else -> light.toArgb()
                    }
                    pen.alpha = ((if (i == 0) 250f else 230f / i) * intensity).toInt()
                    canvas.drawPath(path, pen)
                }
                val edgeStrength = intensity * (1f - extent * .84f)
                drawLine(edge, Offset(x, 0f), Offset(x, h), 4f * unit, alpha = edgeStrength,
                    colorFilter = if (side == 0) leftTint else rightTint)
            }
            val strength = ease((t - 138f) / 72f) * opacity * (1f - ease(exit / .74f))
            if (strength > 0f) {
                with(bars) { paint(center, t, strength, Color.White) }
                if (!simple && !clock.hot) {
                    val ring = ease((t - 135f) / 260f)
                    pen.strokeWidth = unit
                    pen.color = 0xff88baff.toInt()
                    pen.alpha = (44f * strength * (1f - ring)).toInt()
                    if (ring < 1f) canvas.drawCircle(cx, cy, (23f + ring * 160f) * unit, pen)
                }
                if (!clock.hot && t >= 194f) {
                    label.alpha = (236f * strength * ease((t - 194f) / 48f)).toInt()
                    canvas.drawText("歌词舞台", cx, cy + 54f * unit, label)
                }
            }
        }
    })
}
