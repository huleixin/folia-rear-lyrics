package io.github.huleixin.tingyu.chrome

import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.toArgb
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

// The native token facade and the WebView payload must use the same resolved roles.
class CustomInterfaceThemeTest {
    @Test fun extremeSeedsRemainReadableInBothModes() {
        for (hex in listOf("#000000","#FFFFFF","#FF0000","#00FF00","#0000FF","#FF00FF","#9575BC","#85858C")) {
            val theme=CustomInterfaceTheme(ThemeSeed(hex,"#0000FF","#00FF00"))
            for (light in listOf(true,false)) {
                val roles=if(light)theme.light else theme.dark
                val values=theme.json().getJSONObject(if(light)"light" else "dark")
                val native=theme.palette(light)
                assertEquals(values.getString("ink"),themeHex(native.ink.toArgb()))
                assertEquals(values.getString("accent"),themeHex(native.accent.toArgb()))
                assertEquals(values.getString("background"),themeHex(native.backgrounds.first().toArgb()))
                for (bg in listOf("background","backgroundEnd","surface","sheet")) {
                    for (fg in listOf("ink","muted","accent")) {
                        assertTrue("$hex $light $fg on $bg", themeContrast(roles.getValue(fg),roles.getValue(bg)) >= 4.5)
                    }
                }
                assertTrue(themeContrast(roles.getValue("button"),roles.getValue("onAccent"))>=4.5)
            }
        }
    }

    @Test fun validatedSeedRoundTripsAndRejectsMalformedColors() {
        val seed=ThemeSeed.parse(JSONObject("""{"primary":"9575bc","secondary":"#BB4E22","accent":"#223344"}"""))
        assertEquals(ThemeSeed("#9575BC","#BB4E22","#223344"),seed)
        assertEquals(seed,ThemeSeed.parse(seed?.json()))
        assertNull(ThemeSeed.parse(JSONObject("""{"primary":"#000000","accent":"var(--danger)"}""")))
        assertNotEquals(CustomInterfaceTheme(ThemeSeed.Default).dark, CustomInterfaceTheme(seed!!).dark)
    }
    @Test fun choiceAndFunctionalColorsRemainLegibleOverTheActiveTheme() {
        val custom = listOf(
            CustomInterfaceTheme(ThemeSeed("#FBF0B3", "#A9C0FF", "#FFFFC0")),
            CustomInterfaceTheme(ThemeSeed("#10100F", "#3B122B", "#161522")),
        )
        for (light in listOf(true, false)) {
            val palettes = listOf(InterfacePalette(light, "classic"), InterfacePalette(light, "glacier")) +
                custom.map { it.palette(light) }
            for (palette in palettes) {
                val field = palette.fieldSurface
                assertTrue(themeContrast(palette.ink.toArgb(), field.toArgb()) >= 4.5)
                if (light && palette.style != "glacier") assertNotEquals(palette.surface, field)
                for (background in palette.backgrounds) {
                    val selected = palette.choiceSurface.compositeOver(background)
                    assertTrue(themeContrast(palette.choiceInk.toArgb(), selected.toArgb()) >= 4.5)
                    assertTrue(themeContrast(palette.hotRankInk.toArgb(), background.toArgb()) >= 4.5)
                    for (function in PageFunctionColor.entries) {
                        val paint = palette.ordinary.function(function)
                        for (fill in listOf(background, paint.surface, paint.highlight, paint.selected, paint.pressed)) {
                            assertTrue("$function $fill $light",
                                themeContrast(paint.ink.toArgb(), fill.toArgb()) >= 4.5)
                        }
                    }
                }
                assertEquals(6, PageFunctionColor.entries.map { palette.ordinary.function(it).surface }.distinct().size)
                for (state in listOf(palette.ordinary.info, palette.ordinary.success, palette.ordinary.warning, palette.ordinary.error)) {
                    assertTrue(themeContrast(state.ink.toArgb(), state.surface.toArgb()) >= 4.5)
                }
            }
        }
    }

}
