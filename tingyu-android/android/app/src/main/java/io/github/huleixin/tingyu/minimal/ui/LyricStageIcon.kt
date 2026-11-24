package io.github.huleixin.tingyu.minimal.ui

import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.dp

// LyricStageIcon.kt: the approved starlight lyric SVG, shared by every native stage entrance.
private val StarlightLyrics = ImageVector.Builder("StarlightLyrics", 64.dp, 64.dp, 64f, 64f).apply {
    addPath(PathParser().parsePathString("M12 20 H40 M12 31 H31 M12 42 H24").toNodes(),
        stroke = SolidColor(Color.Black), strokeLineWidth = 3f, strokeLineCap = StrokeCap.Round)
    addPath(PathParser().parsePathString("M47 23 Q47 37 59 37 Q47 37 47 51 Q47 37 35 37 Q47 37 47 23Z").toNodes(),
        stroke = SolidColor(Color.Black), strokeLineWidth = 2.5f, strokeLineCap = StrokeCap.Round)
}.build()

@Composable
fun LyricStageIcon(color: Color, modifier: Modifier = Modifier, contentDescription: String? = null) {
    Icon(StarlightLyrics, contentDescription, modifier, tint = color)
}
