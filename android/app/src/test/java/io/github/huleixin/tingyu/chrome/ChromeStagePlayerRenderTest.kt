package io.github.huleixin.tingyu.chrome

import android.os.SystemClock
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.Canvas as ComposeCanvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import com.kyant.backdrop.backdrops.rememberCanvasBackdrop
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/ChromeStagePlayerRenderTest.kt
@RunWith(RobolectricTestRunner::class)
// Robolectric's desktop Skia cannot compile Kyant's AGSL lens. Verify RenderEffect
// glass here; API 33+ lens rendering is covered by the installed APK smoke check.
@Config(sdk = [32], qualifiers = "w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ChromeStagePlayerRenderTest {

    @get:Rule
    val rule = createAndroidComposeRule<ComponentActivity>()

    private fun saveScreenshot(bitmap: Bitmap, name: String) {
        val directory = System.getenv("TINGYU_LAYOUT_SCREENSHOTS") ?: return
        val file = File(directory, "$name.png")
        file.parentFile?.mkdirs()
        file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun captureScreenshot(): Bitmap {
        val bitmap = Bitmap.createBitmap(373, 96, Bitmap.Config.ARGB_8888)
        rule.runOnIdle {
            rule.activity.findViewById<android.view.View>(android.R.id.content).draw(Canvas(bitmap))
        }
        return bitmap
    }

    @Test
    fun stageAtmosphereHasNoCircularClippingEdge() {
        val palette = resolveStagePlayerPalette(stageSurface(false, "#14100d", "#f3a86b"))
        rule.setContent {
            ComposeCanvas(Modifier.width(373.dp).height(96.dp).background(palette.backdropColor)) {
                drawStageAtmosphereBackdrop(palette)
            }
        }
        val bitmap = captureScreenshot()
        // The old implicit circle radius clipped the broad gradient at x ~= 139.
        for (x in 120..150) {
            val previous = Color(bitmap.getPixel(x - 1, 48))
            val current = Color(bitmap.getPixel(x, 48))
            val jump = maxOf(kotlin.math.abs(current.red - previous.red), kotlin.math.abs(current.green - previous.green), kotlin.math.abs(current.blue - previous.blue))
            assertTrue("Atmosphere must fade smoothly, found a clipped edge at x=$x", jump <= 2f / 255f)
        }
    }

    private fun stageSurface(light: Boolean, backdropColor: String, accent: String): ChromeSurface =
        ChromeSurface.parse(
            JSONObject()
                .put("id", "stage")
                .put("session", "stage-render")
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
                        .put("ink", "#fffdf6")
                        .put("loop", "shuffle")
                        .put("playing", true)
                        .put("canNext", true)
                        .put("canPrevious", true)
                        .put("duration", 260.0)
                        .put("position", 100.0),
                ),
        )

    @Test
    fun darkStagePillRendersDeepTranslucentGlassNotLightWashEvenUnderLightDesignTheme() {
        val surface = stageSurface(light = false, backdropColor = "#14100d", accent = "#f3a86b")
        val actions = mutableListOf<String>()
        val timeline = ChromeTimeline(100.0, 260.0, false, SystemClock.elapsedRealtime())

        rule.setContent {
            val palette = resolveStagePlayerPalette(surface)
            val backdrop = rememberCanvasBackdrop { drawStageAtmosphereBackdrop(palette) }
            // Explicitly wrap inside a light Design System palette to verify stage isolation.
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(light = true, style = "glacier")) {
                Box(Modifier.width(373.dp).height(96.dp).background(Color(0xFF14100D))) {
                    ChromeStagePlayer(surface, timeline, backdrop, Modifier.fillMaxSize()) { action, _ ->
                        actions.add(action)
                    }
                }
            }
        }

        rule.onNodeWithContentDescription("播放模式").assertIsDisplayed().performClick()
        rule.onNodeWithContentDescription("上一首").assertIsDisplayed()
        rule.onNodeWithContentDescription("暂停").assertIsDisplayed().performClick()
        rule.onNodeWithContentDescription("下一首").assertIsDisplayed()
        rule.onNodeWithContentDescription("播放队列").assertIsDisplayed()
        rule.onNodeWithContentDescription("播放进度").assertIsDisplayed()
        assertEquals(listOf("loop", "toggle"), actions)

        val bitmap = captureScreenshot()
        saveScreenshot(bitmap, "stage-glass-dark")
        // Sample clean interior glass region between loop and previous icons (~x=72, y=14).
        val interior = Color(bitmap.getPixel(72.coerceIn(0, bitmap.width - 1), 14.coerceIn(0, bitmap.height - 1)))
        assertTrue("Dark stage capsule must not wash out grey-white, got lum=${interior.luminance()}", interior.luminance() < 0.20f)
    }

    @Test
    fun lightStagePillAdaptsToBrightStageBackground() {
        val surface = stageSurface(light = true, backdropColor = "#f1f3ef", accent = "#246e55")
        val timeline = ChromeTimeline(60.0, 200.0, false, SystemClock.elapsedRealtime())

        rule.setContent {
            val palette = resolveStagePlayerPalette(surface)
            val backdrop = rememberCanvasBackdrop { drawStageAtmosphereBackdrop(palette) }
            Box(Modifier.width(373.dp).height(96.dp).background(Color(0xFFF1F3EF))) {
                ChromeStagePlayer(surface, timeline, backdrop, Modifier.fillMaxSize()) { _, _ -> }
            }
        }

        val bitmap = captureScreenshot()
        saveScreenshot(bitmap, "stage-glass-light")
        val interior = Color(bitmap.getPixel(72.coerceIn(0, bitmap.width - 1), 14.coerceIn(0, bitmap.height - 1)))
        assertTrue("Light stage capsule must adapt to light frosted glass, got lum=${interior.luminance()}", interior.luminance() > 0.50f)
    }
}
