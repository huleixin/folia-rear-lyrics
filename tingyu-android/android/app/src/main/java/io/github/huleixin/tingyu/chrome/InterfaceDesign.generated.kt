package io.github.huleixin.tingyu.chrome

import androidx.compose.ui.graphics.Color

// Generated from interfaceThemeSpec.json.
internal enum class PageFunctionColor(val lightInk: Color, val darkInk: Color, val tint: Color) {
    PLAYBACK(Color(0xFF23588F), Color(0xFFA9D2FF), Color(0xFF64A8E8)),
    FAVORITE(Color(0xFF943257), Color(0xFFFFADCA), Color(0xFFE482A6)),
    AUDIO(Color(0xFF12665A), Color(0xFF93DAC9), Color(0xFF58BAA3)),
    LYRICS(Color(0xFF634295), Color(0xFFD9BFFF), Color(0xFFAD8BD9)),
    TRENDING(Color(0xFF944619), Color(0xFFFFC18F), Color(0xFFEAA267)),
    UTILITY(Color(0xFF745415), Color(0xFFF6D585), Color(0xFFD9B563)),
}

internal object InterfaceDesign {
    const val Surface = 0.2f
    const val Highlight = 0.29f
    const val Selected = 0.35f
    const val Pressed = 0.41f
    const val DarkScale = 0.72f
    const val ThemeSelection = 0.23f
    const val FieldHeight = 48
    const val FieldRadius = 16
    const val CardRadius = 12
    const val CoverRadius = 10
    const val Icon = 22
    const val SmallIcon = 18
    const val TouchTarget = 44
    const val Body = 15
    const val Supporting = 12
    const val SectionTitle = 18
    const val PageInset = 22
    const val GroupGap = 16
    const val SheetRadius = 22
    const val DialogRadius = 20
    const val SheetInset = 20
    const val SheetBottom = 22
    const val ActionRow = 48
    const val HandleWidth = 36
    const val HandleHeight = 4
}
