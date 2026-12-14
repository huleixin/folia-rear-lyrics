package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

// PadSettingsDetailTest.kt: detail identity, saved state and full-pane motion across model updates.
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w1280dp-h800dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.LEGACY)
class PadSettingsDetailTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private fun page(key: String, sections: JSONArray = JSONArray()) = NativePage.parse(JSONObject()
        .put("id", "settings").put("session", "pad-detail-test").put("viewportWidth", 1280)
        .put("width", 1280).put("height", 800)
        .put("model", JSONObject().put("key", key).put("title", "Settings").put("sections", sections)))

    @Test fun scopedAndLegacyEditorFlagsKeepTheirMeaning() {
        for (tab in listOf("options", "help")) {
            val prefix = "settings:document:$tab:playback"
            val destination = "$prefix:destination:%5B%5B%22audio%22%5D%2C%22quality%22%5D:"
            assertFalse(page(destination).isFullscreenSettingsEditor())
            assertFalse(page(destination).isDeeperSettingsSubpage())
            for (enabled in -1..7) {
                val flags = (0..7).joinToString(":") { (it == enabled).toString() }
                for (key in listOf("$prefix:$flags", "${destination}editor:$flags")) {
                    assertEquals(key, enabled in 0..2, page(key).isFullscreenSettingsEditor())
                    assertEquals(key, enabled >= 0, page(key).isDeeperSettingsSubpage())
                }
            }
        }
        assertTrue(page("settings:document:rear-appearance-editor").isFullscreenSettingsEditor())
        assertTrue(page("settings:document:accounts:login").isDeeperSettingsSubpage())
        assertTrue(page("settings:document:localMusicScan").isDeeperSettingsSubpage())
    }

    @Test fun revisionsStayMountedAndDestinationsRestoreIndependentSaveableState() {
        val first = page("settings:catalog:playback-queue")
        val second = page("settings:catalog:audio")
        var current by mutableStateOf(first)
        var mode by mutableStateOf<String?>(null)
        val mounts = mutableMapOf<String, Int>()
        compose.setContent {
            CompositionLocalProvider(LocalLiquidReduced provides true) {
                PadSettingsDetail(current, mode) { shown, shownMode ->
                    val key = settingsDetailKey(shown.key, shownMode)
                    var edits by rememberSaveable { mutableIntStateOf(0) }
                    DisposableEffect(key) {
                        mounts[key] = (mounts[key] ?: 0) + 1
                        onDispose { }
                    }
                    Text("${shown.revision}:$edits", Modifier.testTag("detail-value").clickable { edits++ })
                }
            }
        }
        compose.onNodeWithTag("detail-value").performClick()
        compose.runOnIdle { current = first.copy(revision = 2) }
        compose.onNodeWithTag("detail-value").assertTextEquals("2:1")
        assertEquals(1, mounts[settingsDetailKey(first.key, null)])

        compose.runOnIdle { current = second }
        compose.onNodeWithTag("detail-value").assertTextEquals("${second.revision}:0")
        compose.runOnIdle { current = first.copy(revision = 3) }
        compose.onNodeWithTag("detail-value").assertTextEquals("3:1")

        compose.runOnIdle { mode = "desktop" }
        compose.onNodeWithTag("detail-value").assertTextEquals("3:0").performClick()
        compose.runOnIdle { mode = "bluetooth" }
        compose.onNodeWithTag("detail-value").assertTextEquals("3:0")
        compose.runOnIdle { mode = "desktop" }
        compose.onNodeWithTag("detail-value").assertTextEquals("3:1")
        compose.runOnIdle { mode = null }
        compose.onNodeWithTag("detail-value").assertTextEquals("3:1")
    }

    @Test fun legacyDirectoryScrollStaysMountedAcrossLyricsModeSwaps() {
        val root = page("settings:index", JSONArray().apply {
            repeat(30) { index ->
                put(JSONObject().put("id", "directory-$index").put("layout", "message").put("text", "Directory $index"))
            }
        })
        var mode by mutableStateOf<String?>(null)
        compose.setContent {
            CompositionLocalProvider(LocalPadWindow provides PadWindow(1280f, 800f), LocalLiquidReduced provides true) {
                NativePageView(root, Modifier.fillMaxSize(), settingsRootPage = root, splitLyricsMode = mode) { _, _, _ -> }
            }
        }
        compose.onNodeWithTag("pad-settings-directory").performScrollToIndex(15)
        compose.onNodeWithText("Directory 15").assertIsDisplayed()
        compose.onNodeWithText("Directory 0").assertDoesNotExist()
        for (nextMode in listOf("desktop", "bluetooth", null)) {
            compose.runOnIdle { mode = nextMode }
            compose.onNodeWithText("Directory 15").assertIsDisplayed()
            compose.onNodeWithText("Directory 0").assertDoesNotExist()
        }
    }

    @Test fun pushAndPopUseFullPaneBoundsAndOutgoingSnapshots() {
        val current = page("settings:catalog:playback-queue")
        var mode by mutableStateOf<String?>(null)
        var back by mutableStateOf(false)
        compose.mainClock.autoAdvance = false
        compose.setContent {
            CompositionLocalProvider(LocalSettingsNavigationBack provides back, LocalLiquidReduced provides false) {
                Box(Modifier.size(600.dp, 400.dp)) {
                    PadSettingsDetail(current, mode, Modifier.testTag("detail-pane")) { shown, shownMode ->
                        // A narrow child must not reduce the distance travelled by the whole pane.
                        Text(shownMode ?: shown.title, Modifier.width(180.dp).testTag(shownMode ?: "normal"))
                    }
                }
            }
        }
        compose.runOnIdle { mode = "desktop" }
        // LEGACY must flush snapshot/recomposition work before the paused animation clock advances.
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(64)
        compose.onNodeWithTag("detail-pane").assertWidthIsEqualTo(600.dp).assertHeightIsEqualTo(400.dp)
        val outgoing = compose.onNodeWithTag("normal").fetchSemanticsNode().positionInRoot.x
        val incoming = compose.onNodeWithTag("desktop").fetchSemanticsNode().positionInRoot.x
        assertTrue("Outgoing page parallax", outgoing < 0f)
        assertTrue("Incoming page uses pane width", incoming > 0f)
        assertEquals("Quarter-width parallax", 600f, incoming - 4f * outgoing, 2f)
        compose.mainClock.advanceTimeBy(500) // Miuix Nav programmatic clock: 500ms
        compose.onNodeWithTag("normal").assertDoesNotExist()

        compose.runOnIdle { back = true; mode = null }
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(64)
        compose.onNodeWithTag("detail-pane").assertWidthIsEqualTo(600.dp).assertHeightIsEqualTo(400.dp)
        val returning = compose.onNodeWithTag("normal").fetchSemanticsNode().positionInRoot.x
        val leaving = compose.onNodeWithTag("desktop").fetchSemanticsNode().positionInRoot.x
        assertTrue("Back destination enters from left", returning < 0f)
        assertTrue("Back source leaves right", leaving > 0f)
        assertEquals("Pop uses the full pane", 600f, leaving - 4f * returning, 2f)
        compose.mainClock.advanceTimeBy(500) // Miuix Nav programmatic clock: 500ms
        compose.onNodeWithTag("desktop").assertDoesNotExist()
    }
}
