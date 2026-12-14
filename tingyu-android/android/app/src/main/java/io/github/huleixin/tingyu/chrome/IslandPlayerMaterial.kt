package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import com.kyant.backdrop.Backdrop
import io.github.huleixin.tingyu.minimal.MinimalPlayerRuntime

/** All weights are functions of geometry. Reversing a drag must give exactly the same pixels. */
internal object IslandPlayerMaterial {
    // Approximate the flowing renderer's own luma correction and lower control scrim
    // using the mean already computed by the artwork worker. No bitmap readback.
    fun songField(average: Color): List<Color> {
        val brightness = average.red * .2126f + average.green * .7152f + average.blue * .0722f
        val gain = 1f - ((brightness - .28f) * .65f).coerceIn(0f, .38f)
        fun tone(shade: Float): Color {
            val scale = gain * (1f - shade)
            return Color(average.red * scale, average.green * scale, average.blue * scale)
        }
        return listOf(tone(.04f), tone(.28f), tone(.48f))
    }

    fun expansion(origin: Rect, bounds: Rect, height: Float): Float =
        ((bounds.height - origin.height) / (height - origin.height).coerceAtLeast(1f)).coerceIn(0f, 1f)

    private fun smooth(p: Float, start: Float, end: Float): Float {
        val t = ((p - start) / (end - start)).coerceIn(0f, 1f)
        return t * t * (3f - 2f * t)
    }

    fun glass(p: Float) = 1f - smooth(p, .038f, .19f)
    fun controls(p: Float) = 1f - smooth(p, .046f, .16f)
    fun flow(p: Float): Float {
        val remaining = 1f - (p / .48f).coerceIn(0f, 1f)
        return 1f - remaining * remaining
    }
}

/** Lives only during the handoff. Never owns gestures, the artwork or a second playback session. */
internal class IslandTransfer(
    val origin: Rect,
    val canvas: Size,
    val bounds: () -> Rect,
    val surface: ChromeSurface,
    val timeline: ChromeTimeline?,
    val backdrop: Backdrop,
    val runtime: MinimalPlayerRuntime,
) {
    fun progress() = IslandPlayerMaterial.expansion(origin, bounds(), canvas.height)
}

internal val LocalIslandTransfer = compositionLocalOf<IslandTransfer?> { null }

/** Drawn inside the moving clip, over the opaque song field and below the only artwork.
 * The optical surface samples a bar-sized texture. The icons never inherit its scaling. */
@Composable
internal fun IslandTransferRow() {
    val row = LocalIslandTransfer.current ?: return
    val nearDock by remember(row) { derivedStateOf { row.progress() < .19f } }
    if (!nearDock) return
    val origin = row.origin
    val density = LocalDensity.current
    val bar = with(density) { Modifier.requiredSize(origin.width.toDp(), origin.height.toDp()) }.minimalBackground()
    Box(bar.graphicsLayer {
        val bounds = row.bounds()
        val p = IslandPlayerMaterial.expansion(origin, bounds, row.canvas.height)
        transformOrigin = TransformOrigin(0f, 0f)
        // Vertical stretch otherwise exposes crescents at the corners. Overscan only
        // the optical texture under the existing shell clip, never the actual row.
        val inset = ((bounds.height - origin.height) * .09f).coerceIn(0f, origin.height * .18f)
        translationX = bounds.left - inset
        translationY = bounds.top
        scaleX = (bounds.width + inset * 2f) / size.width.coerceAtLeast(1f)
        scaleY = bounds.height / size.height.coerceAtLeast(1f)
        alpha = IslandPlayerMaterial.glass(p)
    }.dockGlassSurface(row.backdrop, LocalFloatingStyle.current, row.surface.light, 28.dp))
    MiniTransferForeground(row, bar.clearAndSetSemantics {}.graphicsLayer {
        val bounds = row.bounds()
        val p = IslandPlayerMaterial.expansion(origin, bounds, row.canvas.height)
        translationX = origin.left
        translationY = bounds.top + (bounds.height - origin.height) * .38f
        alpha = IslandPlayerMaterial.controls(p)
    })
}
