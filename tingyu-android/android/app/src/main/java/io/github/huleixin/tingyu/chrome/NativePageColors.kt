package io.github.huleixin.tingyu.chrome

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.toArgb

internal val InterfacePalette.choiceSurface get() = ordinary.selection
internal val InterfacePalette.choiceInk get() = ordinary.selectionInk
internal val InterfacePalette.fieldSurface get() = ordinary.field
internal val InterfacePalette.fieldFocus get() = ordinary.focus
internal val InterfacePalette.controlDivider get() = ordinary.divider
internal val InterfacePalette.controlStroke get() = ordinary.stroke
internal val InterfacePalette.warningSurface get() = ordinary.warning.surface
internal val InterfacePalette.warningInk get() = ordinary.warning.ink
internal val InterfacePalette.hotRankInk get() = ordinary.function(PageFunctionColor.TRENDING).ink

internal data class FunctionPaint(
    val ink: Color,
    val surface: Color,
    val highlight: Color,
    val selected: Color,
    val pressed: Color,
)

internal data class StatusPaint(val ink: Color, val surface: Color)

/** One resolved palette per interface theme and brightness, shared by pages and ordinary controls. */
internal class OrdinaryPageColors(private val palette: InterfacePalette) {
    private val backgrounds = palette.backgrounds + listOf(palette.surface, palette.sheet)
    val selection = palette.accent.copy(alpha = InterfaceDesign.ThemeSelection)
    val selectionInk by lazy {
        accessible(palette.accent, backgrounds.map { selection.compositeOver(it) })
    }
    val link by lazy { accessible(palette.accent, backgrounds) }
    val focus by lazy { link.copy(alpha = .62f) }
    // Classic and custom light surfaces may approach the page background.
    val field by lazy {
        if (palette.light && palette.style != "glacier") lerp(palette.surface, palette.ink, .06f)
        else palette.surface
    }
    val divider = palette.border.copy(alpha = .14f)
    val stroke = palette.border.copy(alpha = .22f)
    val weak = lerp(palette.backgrounds.first(), palette.muted, .83f)
    val info by lazy { status(palette.accent) }
    val success by lazy { status(palette.statusSuccess) }
    val warning by lazy { status(palette.statusWarning) }
    val error by lazy { status(palette.panelDanger) }

    private val functions by lazy { PageFunctionColor.entries.associateWith(::functionPaint) }
    fun function(role: PageFunctionColor): FunctionPaint = functions.getValue(role)

    private fun functionPaint(role: PageFunctionColor): FunctionPaint {
        val scale = if (palette.light) 1f else InterfaceDesign.DarkScale
        fun tint(weight: Float) = lerp(palette.surface, role.tint, weight * scale)
        val surface = tint(InterfaceDesign.Surface)
        val highlight = tint(InterfaceDesign.Highlight)
        val selected = tint(InterfaceDesign.Selected)
        val pressed = tint(InterfaceDesign.Pressed)
        val seed = if (palette.light) role.lightInk else role.darkInk
        return FunctionPaint(accessible(seed, backgrounds + listOf(surface, highlight, selected, pressed)),
            surface, highlight, selected, pressed)
    }

    private fun status(seed: Color): StatusPaint {
        val surface = lerp(palette.surface, seed, .10f)
        return StatusPaint(accessible(seed, backgrounds + surface), surface)
    }

    private fun accessible(seed: Color, surfaces: List<Color>): Color {
        val colors = surfaces.map { it.toArgb() }
        fun meetsContrast(value: Color): Boolean {
            val argb = value.toArgb()
            return colors.all { themeContrast(argb, it) >= 4.5 }
        }
        if (meetsContrast(seed)) return seed
        val endpoint = if (meetsContrast(palette.ink)) palette.ink else if (palette.light) Color.Black else Color.White
        var low = 0f
        var high = 1f
        repeat(9) {
            val mid = (low + high) / 2
            if (meetsContrast(lerp(seed, endpoint, mid))) high = mid else low = mid
        }
        return lerp(seed, endpoint, high)
    }
}
