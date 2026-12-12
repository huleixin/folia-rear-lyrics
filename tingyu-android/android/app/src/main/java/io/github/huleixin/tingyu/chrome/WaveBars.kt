package io.github.huleixin.tingyu.chrome

import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import kotlin.math.sin

// Both hosts draw capsules in one display list. No per-column clocks or layout changes.
internal class WaveBars(count: Int, private val height: Float, private val gap: Float, private val width: Float) {
    private val levels = if (count == 5) floatArrayOf(.32f, .7f, 1f, .58f, .38f)
        else floatArrayOf(.26f, .49f, .86f, .68f, 1f, .56f, .28f)

    fun DrawScope.paint(center: Offset, ms: Float, strength: Float, ink: Color) {
        for (i in levels.indices) {
            val x = center.x + (i - levels.size / 2) * gap
            val half = (height * levels[i] * (.82f + .18f * sin(ms * .008f + i * 1.63f)) - width * .5f)
                .coerceAtLeast(.2f) * strength
            drawLine(ink, Offset(x, center.y - half), Offset(x, center.y + half),
                width, StrokeCap.Round, alpha = strength)
        }
    }
}
