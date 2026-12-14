// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NavigationMaterial.kt
// 移植自 AuraPlayer (https://github.com/ColdP/AuraPlayer) 的
// app/src/main/java/btm/m/auraplayer/ui/navigation/NavigationMaterial.kt
// 与上游的差异：上游圆角用 com.kyant.shapes.Capsule（需额外依赖 shapes 库），
// 这里改用 Compose 自带 Shape，避免为三套底栏引入新依赖。
package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape

/** 共享配方倍率；100 表示沿用渲染器各样式的原始默认值。 */
internal data class NavigationMaterial(
    val blur: Int = 100,
    val opacity: Int = 100,
    val refraction: Int = 100,
    val thickness: Int = 100,
    val highlight: Int = 100,
    val dispersion: Boolean? = null,
    val selectionOpacity: Int = 100,
    val pressBoost: Int = 100,
    /**
     * 外框色散强度。kyant0 backdrop 1.0.6 的 lens() 只有布尔开关（内部写死 1.0），
     * 这里通过 DockGlassOptics.lensWithDispersion 复刻同一份着色器，把强度开放出来。
     * 1f = 与上游完全一致；0f = 关闭。**只作用于外框**，内框（长按图标）的色散不受影响。
     */
    val outerDispersion: Float = 1f,
) {
    fun normalized() = copy(
        blur = blur.coerceIn(0, 300),
        opacity = opacity.coerceIn(0, 250),
        refraction = refraction.coerceIn(0, 200),
        thickness = thickness.coerceIn(0, 200),
        highlight = highlight.coerceIn(0, 200),
        selectionOpacity = selectionOpacity.coerceIn(0, 300),
        pressBoost = pressBoost.coerceIn(0, 200),
        outerDispersion = outerDispersion.coerceIn(0f, 2f),
    )

    fun alpha(original: Float): Float = (original * opacity / 100f).coerceIn(0f, 1f)
    fun light(original: Float): Float = (original * highlight / 100f).coerceIn(0f, 1f)
}

/** AuraPlayer 三套样式的原厂材质默认值，改动会直接改变观感。 */
internal object NavigationMaterialSettings {
    fun defaults(style: String): NavigationMaterial = when (style) {
        ChromeDockStyle.HYPER_OS -> NavigationMaterial(
            blur = 244, opacity = 42, refraction = 0, thickness = 0,
            highlight = 160, selectionOpacity = 169, dispersion = false,
            outerDispersion = 0f,
        )
        // 鸿蒙：上游那套 12/20dp 的边缘折射在听屿上观感不对（像多出一圈内框）。
        // 开源鸿蒙底栏没有可对标的折射实现，按需求退回澎湃路线：
        // 无折射、只有高斯模糊，模糊量比澎湃低一档显得更透；表面底色也更透（opacity 96）。
        ChromeDockStyle.HARMONY_OS -> NavigationMaterial(
            blur = 160, opacity = 96, refraction = 0, thickness = 0,
            highlight = 155, dispersion = false,
            outerDispersion = 0f,
        )
        // 液态玻璃按上游 AuraPlayer 的 defaults() 取：上游 NavigationMaterialSettings 只给
        // HYPER_OS_FLOATING / HARMONY_OS_FLOATING / SOFT_GLASS 写了专属值，LIQUID_GLASS 落到
        // `else -> NavigationMaterial()`，即全部为 100。
        //
        // opacity 必须回到 100：上游 LiquidBottomTabs 的容器色是
        //   深色 Color(0xFF121212) @ 0.4 / 浅色 Color(0xFFFAFAFA) @ 0.4，再乘 material.alpha()。
        // opacity = 100 时实际表面 alpha = 0.4 —— 深色压暗、浅色提亮各 40%，这正是官方观感。
        // 之前写成 50（把设置面板「背景不透明度」滑块的中心位置 50 误读成了材质 opacity 数值），
        // 实际表面 alpha 只剩 0.2，压暗/提亮各砍一半，玻璃看起来跟完全透明一样。
        //
        // outerDispersion = 0f：外框彻底关闭色散（需求进化：0.45 仍嫌边缘彩色镶边重）。
        // 只影响外框；长按图标时内框的色散仍按 dispersion = true 走原生 lens()。
        ChromeDockStyle.LIQUID_GLASS -> NavigationMaterial(
            blur = 100, opacity = 100, refraction = 100, thickness = 100,
            highlight = 100, pressBoost = 100, dispersion = true,
            outerDispersion = 0f,
        )
        else -> NavigationMaterial()
    }
}

internal val LocalNavigationMaterial: ProvidableCompositionLocal<NavigationMaterial> =
    staticCompositionLocalOf { NavigationMaterial() }

/** 上游默认 Capsule（两端全圆）；听屿用 CircleShape 等价替代。 */
internal val LocalNavigationCornerShape: ProvidableCompositionLocal<Shape> =
    staticCompositionLocalOf { CircleShape }

internal val LocalLiquidContentColor: ProvidableCompositionLocal<Color> =
    compositionLocalOf { Color.Black }

internal val LocalLiquidBottomTabScale: ProvidableCompositionLocal<() -> Float> =
    compositionLocalOf { { 1f } }

internal val LocalFloatingStyle = compositionLocalOf { ChromeDockStyle.LIQUID_GLASS }
