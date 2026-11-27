package io.github.huleixin.tingyu.chrome

import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import com.kyant.backdrop.Backdrop
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.effects.blur

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/GuiyuMaterial.kt
// 归屿只需要背景高斯模糊 + 半透明主题蒙层；不套用浮岛的折射、镜面高光和厚阴影。
// 复用项目已有的 Backdrop 渲染链，避免再建一套离屏渲染。
@Composable
internal fun Modifier.guiyuFrosted(backdrop: Backdrop, light: Boolean, shape: Shape): Modifier {
    val palette = LocalInterfacePalette.current
    // API<31 没有 RenderEffect：直接提高主题底色不透明度，保证文字可读。
    if (Build.VERSION.SDK_INT < 31) {
        val fallback = palette.panelSurface.copy(alpha = if (light) .96f else .95f)
        return clip(shape).background(fallback)
    }
    val density = LocalDensity.current
    val blurPx = with(density) { 22.dp.toPx() }
    val top = palette.panelSurface.copy(alpha = if (light) .90f else .86f)
    val bottom = palette.panelSurface.copy(alpha = if (light) .96f else .92f)
    return drawBackdrop(
        backdrop = backdrop,
        shape = { shape },
        effects = {
            blur(blurPx)
            padding = blurPx
        },
        highlight = null,
        shadow = null,
        innerShadow = null,
        onDrawSurface = {
            drawRect(brush = Brush.verticalGradient(listOf(top, bottom)))
            // 只留一道极轻的顶缘受光，不做整圈描边。
            drawRect(
                brush = Brush.verticalGradient(
                    listOf(Color.White.copy(alpha = if (light) .12f else .07f), Color.Transparent),
                    endY = 18.dp.toPx(),
                ),
            )
        },
    )
}
