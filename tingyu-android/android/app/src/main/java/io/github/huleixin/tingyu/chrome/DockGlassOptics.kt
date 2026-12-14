// android/app/src/main/java/io/github/huleixin/tingyu/chrome/DockGlassOptics.kt
// 底栏三套样式与迷你播放条共用的玻璃光学层。
//
// 为什么需要这个文件：
//   1. kyant0 backdrop 1.0.6 的 lens() 只暴露 `chromaticAberration: Boolean`，
//      内部把 uniform `chromaticAberration` 写死成 1.0f，无法调色散强弱。
//      需求是「外框色散比上游小一点，但保留一点」——布尔开关做不到，
//      所以这里按上游同一份 AGSL 源码复刻一份可传强度的版本。
//   2. 迷你播放条原来走 ChromeMaterial.chromeGlass（模糊 5dp / 折射 24dp / 带内阴影与环境反射），
//      底栏走 kyant 配方（模糊 1.33dp / 表面 alpha 0.2 / 无内阴影），两块玻璃画面不一致。
//      这里把三套样式的外框配方收敛成同一组函数，底栏与播放条都调用它。
package io.github.huleixin.tingyu.chrome

// 本文件为听屿原创：三套底栏与迷你播放条的统一光学层、可传强度的色散封装。
// 色散 AGSL 本体源自 kyant0 backdrop 1.0.6（Apache-2.0），仅改 uniform 取值方式。
// 作者 Kirito-Jun <https://github.com/Kirito-Jun>　原创声明见仓库根 AUTHORS.md。

import android.graphics.RenderEffect
import android.os.Build
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.AbsoluteRoundedCornerShape
import androidx.compose.foundation.shape.CornerBasedShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.kyant.backdrop.Backdrop
import com.kyant.backdrop.BackdropEffectScope
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.effects.blur
import com.kyant.backdrop.effects.effect
import com.kyant.backdrop.effects.lens
import com.kyant.backdrop.effects.vibrancy
import com.kyant.backdrop.highlight.Highlight
import com.kyant.backdrop.shadow.Shadow

/**
 * 与 kyant0 backdrop 1.0.6 `RoundedRectRefractionWithDispersionShaderString` 完全同构的 AGSL，
 * 唯一区别是 `chromaticAberration` 由调用方给值（上游写死 1.0）。
 * 色散偏移量 = d * grad * chromaticAberration * (x*y / (halfW*halfH))，
 * 所以这个 uniform 就是「色散强度」的线性倍率：0 = 关闭，1 = 上游原值。
 */
private const val DISPERSION_SHADER = """
uniform shader content;
uniform float2 size;
uniform float2 offset;
uniform float4 cornerRadii;
uniform float refractionHeight;
uniform float refractionAmount;
uniform float depthEffect;
uniform float chromaticAberration;

float radiusAt(float2 coord, float4 radii) {
    if (coord.x >= 0.0) {
        if (coord.y <= 0.0) return radii.y;
        else return radii.z;
    } else {
        if (coord.y <= 0.0) return radii.x;
        else return radii.w;
    }
}

float sdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    float outside = length(max(cornerCoord, 0.0)) - radius;
    float inside = min(max(cornerCoord.x, cornerCoord.y), 0.0);
    return outside + inside;
}

float2 gradSdRoundedRect(float2 coord, float2 halfSize, float radius) {
    float2 cornerCoord = abs(coord) - (halfSize - float2(radius));
    if (cornerCoord.x >= 0.0 || cornerCoord.y >= 0.0) {
        return sign(coord) * normalize(max(cornerCoord, 0.0));
    } else {
        float gradX = step(cornerCoord.y, cornerCoord.x);
        return sign(coord) * float2(gradX, 1.0 - gradX);
    }
}

float circleMap(float x) {
    return 1.0 - sqrt(1.0 - x * x);
}

half4 main(float2 coord) {
    float2 halfSize = size * 0.5;
    float2 centeredCoord = (coord + offset) - halfSize;
    float radius = radiusAt(coord, cornerRadii);

    float sd = sdRoundedRect(centeredCoord, halfSize, radius);
    if (-sd >= refractionHeight) {
        return content.eval(coord);
    }
    sd = min(sd, 0.0);

    float d = circleMap(1.0 - -sd / refractionHeight) * refractionAmount;
    float gradRadius = min(radius * 1.5, min(halfSize.x, halfSize.y));
    float2 grad = normalize(gradSdRoundedRect(centeredCoord, halfSize, gradRadius) + depthEffect * normalize(centeredCoord));

    float2 refractedCoord = coord + d * grad;
    float dispersionIntensity = chromaticAberration * ((centeredCoord.x * centeredCoord.y) / (halfSize.x * halfSize.y));
    float2 dispersedCoord = d * grad * dispersionIntensity;

    half4 color = half4(0.0);

    half4 red = content.eval(refractedCoord + dispersedCoord);
    color.r += red.r / 3.5;
    color.a += red.a / 7.0;

    half4 orange = content.eval(refractedCoord + dispersedCoord * (2.0 / 3.0));
    color.r += orange.r / 3.5;
    color.g += orange.g / 7.0;
    color.a += orange.a / 7.0;

    half4 yellow = content.eval(refractedCoord + dispersedCoord * (1.0 / 3.0));
    color.r += yellow.r / 3.5;
    color.g += yellow.g / 3.5;
    color.a += yellow.a / 7.0;

    half4 green = content.eval(refractedCoord);
    color.g += green.g / 3.5;
    color.a += green.a / 7.0;

    half4 cyan = content.eval(refractedCoord - dispersedCoord * (1.0 / 3.0));
    color.g += cyan.g / 3.5;
    color.b += cyan.b / 3.0;
    color.a += cyan.a / 7.0;

    half4 blue = content.eval(refractedCoord - dispersedCoord * (2.0 / 3.0));
    color.b += blue.b / 3.0;
    color.a += blue.a / 7.0;

    half4 purple = content.eval(refractedCoord - dispersedCoord);
    color.r += purple.r / 7.0;
    color.b += purple.b / 3.0;
    color.a += purple.a / 7.0;

    return color;
}
"""

/** 与上游 lens() 相同的圆角取值：四边角半径按 layoutDirection 归位，并夹到半短边以内。 */
private fun cornerRadiiOf(scope: BackdropEffectScope): FloatArray? {
    val size: Size = scope.size
    val half = size.minDimension / 2f
    fun clamp(value: Float): Float = value.coerceIn(0f, half)
    val ltr = scope.layoutDirection == LayoutDirection.Ltr
    // AbsoluteRoundedCornerShape 是 CornerBasedShape 的子类，走同一个分支即可；
    // 听屿底栏与播放条一律用 RoundedCornerShape，不需要单独处理绝对圆角。
    val shape = scope.shape as? CornerBasedShape ?: return null
    return floatArrayOf(
        clamp((if (ltr) shape.topStart else shape.topEnd).toPx(size, scope)),
        clamp((if (ltr) shape.topEnd else shape.topStart).toPx(size, scope)),
        clamp((if (ltr) shape.bottomEnd else shape.bottomStart).toPx(size, scope)),
        clamp((if (ltr) shape.bottomStart else shape.bottomEnd).toPx(size, scope)),
    )
}

/**
 * 色散强度可调的折射。
 *
 * @param dispersion 0 = 无色散（等同 lens(..., chromaticAberration = false)）；
 *                   1 = 与上游完全一致；0~1 之间按线性倍率收敛。
 */
internal fun BackdropEffectScope.lensWithDispersion(
    refractionHeight: Float,
    refractionAmount: Float,
    depthEffect: Boolean = false,
    dispersion: Float = 1f,
) {
    if (Build.VERSION.SDK_INT < 33) return
    if (refractionHeight <= 0f || refractionAmount <= 0f) return
    if (dispersion <= 0f) {
        lens(refractionHeight, refractionAmount, depthEffect, false)
        return
    }
    if (padding > 0f) {
        padding = (padding - refractionHeight).coerceAtLeast(0f)
    }
    val radii = cornerRadiiOf(this) ?: run {
        // 形状不是圆角矩形时退回官方实现，避免抛 SDF 异常。
        lens(refractionHeight, refractionAmount, depthEffect, true)
        return
    }
    val shader = obtainRuntimeShader("RefractionWithDispersionScaled", DISPERSION_SHADER)
    shader.setFloatUniform("size", size.width, size.height)
    shader.setFloatUniform("offset", -padding, -padding)
    shader.setFloatUniform("cornerRadii", radii)
    shader.setFloatUniform("refractionHeight", refractionHeight)
    shader.setFloatUniform("refractionAmount", -refractionAmount)
    shader.setFloatUniform("depthEffect", if (depthEffect) 1f else 0f)
    shader.setFloatUniform("chromaticAberration", dispersion)
    effect(RenderEffect.createRuntimeShaderEffect(shader, "content"))
}

/** 液态玻璃内部模糊在原厂值上的累计提升：1.1 × 1.2 × 1.2 = 1.584（原厂 1.33dp → 约 2.11dp）。 */
private const val LIQUID_BLUR_BOOST = 1.584f

/**
 * 高斯模糊的省功耗处理。
 *
 * 底栏玻璃每帧都要把 backdrop 重新跑一遍模糊，模糊开销 ∝ 像素数 × σ²。澎湃/鸿蒙的外框
 * σ ≈ 4.3–4.7dp，在 3x 屏上约 13–14px。Android 的 RenderEffect **没有** scale 滤镜
 * （createScaleEffect 不存在），所以「先降采样再模糊」这条链在 RenderEffect 里走不通；
 * 可用的是按密度给 σ 封顶：3x 屏的 σ 比 2x 屏大 1.5 倍、开销大 2.25 倍，但高斯模糊没有
 * 高频细节，σ 12px 与 14px 在 48dp 高的底栏上几乎看不出差别。
 * 所以 σ 按 [BLUR_SIGMA_REFERENCE_DENSITY] 密度的等效值封顶，高密度设备每帧少算约 15–20% 采样。
 */
private const val BLUR_SIGMA_REFERENCE_DENSITY = 2.75f

/** 与 kyant `blur()` 等价，但按设备密度给 σ 封顶。 */
internal fun BackdropEffectScope.blurSampled(sigmaPx: Float) {
    if (Build.VERSION.SDK_INT < 31) return
    if (sigmaPx <= 0f) return
    val density = this.density
    val capped = if (density > BLUR_SIGMA_REFERENCE_DENSITY) {
        sigmaPx * BLUR_SIGMA_REFERENCE_DENSITY / density
    } else sigmaPx
    blur(capped)
}

/**
 * 三套样式的**外框**光学配方。底栏外框与迷你播放条共用，保证两块玻璃画面一致。
 *
 * 数值全部来自 AuraPlayer 上游（详见 DockFloatingStyles.kt 注释），这里只做收敛：
 *   · 液态：AuraRoot 传 blurRadius = 3，LiquidBottomTabs 再按 (3 * 8 / 18).dp 换算 ≈ 1.33dp；
 *   · 澎湃：blurRadius = 18 × 0.24，只有高斯模糊，refraction/thickness 均为 0 → 无折射；
 *   · 鸿蒙：blurRadius = 18 × 0.26，边缘折射 26dp / 30dp，按压时增强高光。
 */
internal fun BackdropEffectScope.dockGlassEffects(
    style: String,
    material: NavigationMaterial,
    pressProgress: Float = 0f,
) {
    vibrancy()
    when (style) {
        ChromeDockStyle.LIQUID_GLASS -> {
            blur((3f * 8f / 18f).dp.toPx() * material.blur / 100f * LIQUID_BLUR_BOOST)
            // 折射高度（边缘折射带的宽度）24dp → 22dp：iOS 26 液态玻璃的边缘折射带很窄，
            // 只在胶囊最外一圈把背景往里收，24dp 时背景被挤得太多、玻璃显得发胖。
            // 折射量（玻璃厚度感）24dp → 26.4dp（+10%）：抵消收窄后变薄的感觉，玻璃更有厚度。
            lensWithDispersion(
                refractionHeight = 22.dp.toPx() * material.thickness / 100f,
                refractionAmount = 26.4.dp.toPx() * material.refraction / 100f,
                depthEffect = false,
                dispersion = if (material.dispersion != false) material.outerDispersion else 0f,
            )
        }
        ChromeDockStyle.HARMONY_OS -> {
            // Kirito-Jun, e4777c28. Keep Harmony's frost and independent dispersion preference.
            blurSampled(18.dp.toPx() * material.blur / 100f * 0.26f)
            lensWithDispersion(
                refractionHeight = 26.dp.toPx(),
                refractionAmount = 30.dp.toPx(),
                depthEffect = false,
                dispersion = if (material.dispersion != false) material.outerDispersion else 0f,
            )
        }
        else -> {
            // 澎湃：只有高斯模糊，没有折射。lens(0, 0) 会被上游直接 return，等价于不调用。
            blurSampled(18.dp.toPx() * material.blur / 100f * 0.24f)
            if (material.thickness > 0 && material.refraction > 0) {
                lens(
                    refractionHeight = 16.dp.toPx() * material.thickness / 100f,
                    refractionAmount = 32.dp.toPx() * material.refraction / 100f,
                    depthEffect = true,
                    chromaticAberration = material.dispersion ?: false,
                )
            }
        }
    }
}

/** 外框高光 alpha：三套样式各自的原厂值，按压时鸿蒙会更亮。 */
internal fun dockHighlightAlpha(
    style: String,
    light: Boolean,
    material: NavigationMaterial,
    pressProgress: Float = 0f,
): Float = when (style) {
    ChromeDockStyle.LIQUID_GLASS -> material.light(Highlight.Default.alpha)
    ChromeDockStyle.HARMONY_OS -> {
        val base = if (light) 0.96f else 0.78f
        material.light((base * (0.72f + 0.28f * pressProgress)).coerceIn(0f, 1f))
    }
    else -> material.light(if (light) 0.96f else 0.78f)
}

/**
 * 外框表面底色（已乘材质不透明度倍率）。底栏外框与迷你播放条共用，
 * 避免两块玻璃一个通透一个发白。
 */
internal fun dockSurfaceColor(style: String, light: Boolean, material: NavigationMaterial): Color {
    val base = when (style) {
        ChromeDockStyle.LIQUID_GLASS ->
            if (light) Color(0xFFFAFAFA).copy(alpha = 0.4f) else Color(0xFF121212).copy(alpha = 0.4f)
        ChromeDockStyle.HARMONY_OS ->
            if (light) Color(0xFFF5F5F5).copy(alpha = 0.40f) else Color.Black.copy(alpha = 0.30f)
        else ->
            if (light) Color(0xFFF5F5F5).copy(alpha = 0.42f) else Color.Black.copy(alpha = 0.30f)
    }
    return base.copy(alpha = material.alpha(base.alpha))
}

/**
 * 迷你播放条玻璃表面：与当前底栏样式**完全同一套配方**（模糊 / 折射 / 色散 / 高光 / 表面底色 / 投影）。
 *
 * 原来播放条走 ChromeMaterial.chromeGlass（模糊 5dp、折射 24dp、带内阴影与环境反射），
 * 底栏走 kyant 配方（模糊 1.33dp、表面 alpha 0.2、无内阴影），所以两块玻璃画面不一致。
 */
@Composable
internal fun Modifier.dockGlassSurface(
    backdrop: Backdrop,
    style: String,
    light: Boolean,
    radius: Dp,
    menu: Boolean = false,
): Modifier {
    val resolved = ChromeDockStyle.material(style)
    val material = NavigationMaterialSettings.defaults(resolved)
    val shape = RoundedCornerShape(radius)
    if (!dockOpticsSupported()) {
        val solid = if (light) Color(0xFFF5F5F5) else Color(0xFF242424)
        return clip(shape).background(solid, shape)
    }
    return drawBackdrop(
        backdrop = backdrop,
        shape = { shape },
        effects = { dockGlassEffects(resolved, material) },
        highlight = { Highlight.Default.copy(alpha = dockHighlightAlpha(resolved, light, material)) },
        shadow = { Shadow.Default },
        onDrawSurface = { drawRect(dockSurfaceTint(resolved, light, material, menu)) },
    )
}

// A local veil for the menu's eight text rows, preserving dock hue and optics.
internal fun dockSurfaceTint(style: String, light: Boolean, material: NavigationMaterial, menu: Boolean): Color {
    val surface = dockSurfaceColor(style, light, material)
    return if (menu) surface.copy(alpha = surface.alpha + (1f - surface.alpha) * .56f) else surface
}
