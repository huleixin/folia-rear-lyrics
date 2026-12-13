// android/app/src/main/java/io/github/huleixin/tingyu/chrome/LiquidGlassBackdrop.kt
// 移植自 AuraPlayer (https://github.com/ColdP/AuraPlayer) 的
// app/src/main/java/btm/m/auraplayer/ui/MochiGlassMaterial.kt 中 drawLiquidGlassBackdrop 的 kyant 分支。
//
// 与上游的差异：
//   · 去掉 mochi（ui.feice.mochi）分支及其 exportedMochiLayer/thick/glassAlpha 参数——
//     听屿不引入 mochi-compose，液态玻璃一律走 kyant0 backdrop；
//   · 去掉 foregroundBackdrop——听屿的 backdrop 1.0.6 尚未提供该参数；
//   · 其余参数与上游一一对应，effects/highlight/shadow 的配方完全保留。
package io.github.huleixin.tingyu.chrome

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.GraphicsLayerScope
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.DrawScope
import com.kyant.backdrop.Backdrop
import com.kyant.backdrop.BackdropEffectScope
import com.kyant.backdrop.backdrops.LayerBackdrop
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.highlight.Highlight
import com.kyant.backdrop.shadow.InnerShadow
import com.kyant.backdrop.shadow.Shadow

@Composable
internal fun Modifier.drawLiquidGlassBackdrop(
    backdrop: Backdrop,
    shape: () -> Shape,
    effects: BackdropEffectScope.() -> Unit,
    highlight: (() -> Highlight?)? = { Highlight.Default },
    shadow: (() -> Shadow?)? = { Shadow.Default },
    innerShadow: (() -> InnerShadow?)? = null,
    layerBlock: (GraphicsLayerScope.() -> Unit)? = null,
    exportedBackdrop: LayerBackdrop? = null,
    onDrawSurface: (DrawScope.() -> Unit)? = null,
): Modifier = drawBackdrop(
    backdrop = backdrop,
    shape = shape,
    effects = effects,
    highlight = highlight,
    shadow = shadow,
    innerShadow = innerShadow,
    layerBlock = layerBlock,
    exportedBackdrop = exportedBackdrop,
    onDrawSurface = onDrawSurface,
)
