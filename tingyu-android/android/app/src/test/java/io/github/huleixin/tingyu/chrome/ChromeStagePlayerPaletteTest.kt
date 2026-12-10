package io.github.huleixin.tingyu.chrome

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/ChromeStagePlayerPaletteTest.kt
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ChromeStagePlayerPaletteTest {

    private fun stageSurface(
        light: Boolean = false,
        backdropColor: String = "#071312",
        accent: String = "#f3d17e",
        ink: String = "#fffdf6",
        loop: String = "shuffle",
    ): ChromeSurface = ChromeSurface.parse(
        JSONObject()
            .put("id", "stage")
            .put("session", "stage-test")
            .put("generation", 1L)
            .put("revision", 1L)
            .put("enabled", true)
            .put("viewportWidth", 393.0)
            .put(
                "data",
                JSONObject()
                    .put("light", light)
                    .put("backdropColor", backdropColor)
                    .put("accent", accent)
                    .put("ink", ink)
                    .put("loop", loop),
            ),
    )

    @Test
    fun darkStageUsesDeepSmokyGlassRestrainedBorderAndUnifiedControls() {
        val surface = stageSurface(light = false, backdropColor = "#1a120e", accent = "#f3a86b")
        val resolved = resolveStagePlayerPalette(surface)

        assertFalse(resolved.light)
        assertTrue("Dark stage glass must stay dark, got lum=${resolved.glassSurface.luminance()}", resolved.glassSurface.luminance() < 0.12f)
        assertTrue("Dark stage glass must remain translucent, got alpha=${resolved.glassSurface.alpha}", resolved.glassSurface.alpha in 0.48f..0.64f)
        assertTrue("Dark stage foreground ink must remain bright, got lum=${resolved.ink.luminance()}", resolved.ink.luminance() > 0.80f)
        assertTrue("Dark stage white rim highlight must be softened, got ${resolved.highlightScale}", resolved.highlightScale <= 0.35f)
        assertTrue("Dark stage ambient glare must be restrained, got ${resolved.ambientScale}", resolved.ambientScale <= 0.45f)
        assertEquals("Active playback mode must unify with seek/stage accent", resolved.accent, resolved.activeMode)
    }

    @Test
    fun lightStageOrBrightBackdropAdaptsGlassSurfaceAndControlContrast() {
        val inferredLight = stageSurface(light = false, backdropColor = "#f1f3ef", accent = "#f3d17e", ink = "#fffdf6")
        val resolved = resolveStagePlayerPalette(inferredLight)

        assertTrue("Bright stage background must infer light mode", resolved.light)
        assertTrue("Light stage glass must stay bright frosted, got lum=${resolved.glassSurface.luminance()}", resolved.glassSurface.luminance() > 0.70f)
        assertTrue("Light stage glass opacity must ensure legibility, got alpha=${resolved.glassSurface.alpha}", resolved.glassSurface.alpha in 0.64f..0.78f)
        assertTrue("White ink on light stage must adapt to dark contrast ink, got lum=${resolved.ink.luminance()}", resolved.ink.luminance() < 0.15f)
        assertTrue("Bright pastel accent on light stage must darken for contrast, got lum=${resolved.accent.luminance()}", resolved.accent.luminance() < 0.36f)
        assertEquals(resolved.accent, resolved.activeMode)
    }

    @Test
    fun overlyDarkAccentIsLiftedForVisibilityOnDarkStage() {
        for (accent in listOf("#1a1412", "#000000")) {
            val surface = stageSurface(light = false, backdropColor = "#071312", accent = accent)
            val resolved = resolveStagePlayerPalette(surface)

            assertTrue("Very dark accent on dark glass must lift for legibility, got lum=${resolved.accent.luminance()}", resolved.accent.luminance() >= 0.20f)
            assertEquals(resolved.accent, resolved.activeMode)
        }
    }

    @Test
    fun ordinaryDesignSystemPalettesNeverOverrideStageColors() {
        val stage = stageSurface(light = false, backdropColor = "#141016", accent = "#f3a86b", ink = "#fffdf6")
        val glacierLight = InterfacePalette(light = true, style = "glacier")
        val painted = stage.interfacePaint(glacierLight)

        assertSame(stage, painted)
        assertEquals("#141016", painted.backdropColor)
        assertEquals("#f3a86b", painted.accent)
        assertEquals("#fffdf6", painted.ink)
    }
}
