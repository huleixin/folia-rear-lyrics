package io.github.huleixin.tingyu.chrome

import android.view.View
import android.view.ViewGroup
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class TyPanelImeSheetTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun createPlaylistSheet(session: String): TyPanel = TyPanel.parse(
        JSONObject()
            .put("id", "create-playlist")
            .put("session", session)
            .put("revision", 1)
            .put("enabled", true)
            .put("kind", "sheet")
            .put("title", "新建歌单")
            .put("subtitle", "创建属于你的歌单")
            .put("blocks", JSONArray().put(
                JSONObject()
                    .put("kind", "form")
                    .put("id", "create-playlist-form")
                    .put("submitLabel", "创建歌单")
                    .put("fields", JSONArray()
                        .put(JSONObject().put("id", "name").put("label", "歌单名称").put("placeholder", "例如：深夜循环").put("required", true))
                        .put(JSONObject().put("id", "description").put("label", "简介（选填）").put("multiline", true)),
                    ),
            )),
    )

    private fun renameInputSheet(session: String, value: String = "原歌单"): TyPanel = TyPanel.parse(
        JSONObject()
            .put("id", "rename-playlist")
            .put("session", session)
            .put("revision", 1)
            .put("enabled", true)
            .put("kind", "sheet")
            .put("title", "重命名歌单")
            .put("blocks", JSONArray().put(
                JSONObject()
                    .put("kind", "input")
                    .put("id", "rename-input")
                    .put("label", "歌单名称")
                    .put("value", value)
                    .put("confirmLabel", "保存"),
            )),
    )

    private fun dismissPacket(panel: TyPanel): TyPanel = TyPanel.parse(
        JSONObject()
            .put("id", panel.id)
            .put("session", panel.session)
            .put("revision", panel.revision + 1)
            .put("enabled", false),
    )

    private fun firstInput(): SemanticsNodeInteraction =
        compose.onAllNodes(hasSetTextAction(), useUnmergedTree = true)[0]

    private fun dispatchImeInset(imePx: Int) {
        val content = compose.activity.findViewById<ViewGroup>(android.R.id.content)
        val rootView: View = content.getChildAt(0) ?: content
        val insets = WindowInsetsCompat.Builder()
            .setInsets(WindowInsetsCompat.Type.ime(), Insets.of(0, 0, 0, imePx))
            .setVisible(WindowInsetsCompat.Type.ime(), imePx > 0)
            .build()
        ViewCompat.dispatchApplyWindowInsets(rootView, insets)
    }

    @androidx.compose.runtime.Composable
    private fun BackgroundMockList(footerHidden: () -> Boolean, onCompose: () -> Unit) {
        val hidden = footerHidden()
        SideEffect { onCompose() }
        Column(Modifier.fillMaxSize()) {
            LazyColumn {
                items(20) { idx -> Text("曲目 $idx · footerHidden=$hidden") }
            }
        }
    }

    @Test
    fun createPlaylistSheetAnimatesOpenAndCloseWithoutSceneRecompositionOrResize() {
        val host = TyPanelHost()
        var imeAnimating by mutableStateOf(false)
        var sceneRecompositions = 0
        var backgroundListRecompositions = 0

        compose.setContent {
            CompositionLocalProvider(LocalLiquidReduced provides false) {
                Box(Modifier.fillMaxSize()) {
                    SideEffect { sceneRecompositions++ }
                    BackgroundMockList({ imeAnimating }) { backgroundListRecompositions++ }
                    TyPanelLayer(host = host, light = true)
                }
            }
        }
        compose.waitForIdle()
        val contentRoot = compose.activity.findViewById<View>(android.R.id.content)
        val initialSceneCount = sceneRecompositions
        val initialBgCount = backgroundListRecompositions

        compose.mainClock.autoAdvance = false
        compose.runOnUiThread {
            host.update(createPlaylistSheet("s1"))
            imeAnimating = true
        }
        var mountFrames = 0
        while (
            mountFrames < 5 &&
            compose.onAllNodes(hasText("创建歌单"), useUnmergedTree = true).fetchSemanticsNodes().isEmpty()
        ) {
            compose.mainClock.advanceTimeByFrame()
            mountFrames++
        }
        assertTrue("Sheet should mount within 3 frames, took $mountFrames", mountFrames in 1..3)

        val sceneBeforeImeFrames = sceneRecompositions
        val bgBeforeImeFrames = backgroundListRecompositions
        val buttonTops = mutableListOf<Float>()
        val sheetHeights = mutableListOf<Float>()
        val openFrameNanos = mutableListOf<Long>()
        val steps = 16
        val targetImePx = (310 * compose.activity.resources.displayMetrics.density).toInt()
        for (step in 1..steps) {
            val t0 = System.nanoTime()
            compose.runOnUiThread { dispatchImeInset((targetImePx * step) / steps) }
            compose.mainClock.advanceTimeBy(16)
            openFrameNanos += (System.nanoTime() - t0)
            assertEquals("android.R.id.content must never resize during Compose IME", 0, contentRoot.paddingBottom)
            val bounds = compose.onNodeWithText("创建歌单", useUnmergedTree = true)
                .fetchSemanticsNode().boundsInRoot
            buttonTops += bounds.top
            val headerTop = compose.onNodeWithText("新建歌单", useUnmergedTree = true)
                .fetchSemanticsNode().boundsInRoot.top
            sheetHeights += (bounds.bottom - headerTop)
        }
        val sceneAfterOpenFrames = sceneRecompositions
        val bgAfterOpenFrames = backgroundListRecompositions
        assertEquals(
            "Scene root must not recompose during 16 IME open progress frames",
            sceneBeforeImeFrames,
            sceneAfterOpenFrames,
        )
        assertEquals(
            "Background library list must not recompose during 16 IME open progress frames",
            bgBeforeImeFrames,
            bgAfterOpenFrames,
        )

        compose.runOnUiThread { imeAnimating = false }
        compose.mainClock.autoAdvance = true
        compose.waitForIdle()

        for (i in 1 until buttonTops.size) {
            assertTrue(
                "Sheet button jumped backward/downward between step ${i - 1} (${buttonTops[i - 1]}) and step $i (${buttonTops[i]})",
                buttonTops[i] <= buttonTops[i - 1] + 2f,
            )
        }
        assertTrue(
            "Sheet height changed discontinuously mid-open: min=${sheetHeights.min()}, max=${sheetHeights.max()}",
            (sheetHeights.max() - sheetHeights.min()) <= 6f,
        )
        firstInput().assertIsFocused()

        // Measure closing frames (sheet exit + IME closing concurrently).
        compose.mainClock.autoAdvance = false
        val currentPanel = host.panel!!
        compose.runOnUiThread {
            imeAnimating = true
            host.update(dismissPacket(currentPanel))
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
        }
        compose.mainClock.advanceTimeBy(16)
        compose.mainClock.advanceTimeBy(16)
        val closeBeforeFrames = sceneRecompositions
        val closeBgBeforeFrames = backgroundListRecompositions
        val closeFrameNanos = mutableListOf<Long>()
        for (step in 1..14) {
            val t0 = System.nanoTime()
            val imePx = (targetImePx * (14 - step)) / 14
            compose.runOnUiThread { dispatchImeInset(imePx) }
            compose.mainClock.advanceTimeBy(16)
            closeFrameNanos += (System.nanoTime() - t0)
        }
        val closeAfterFrames = sceneRecompositions
        val closeBgAfterFrames = backgroundListRecompositions
        assertEquals("Scene root must not recompose during IME close frames", closeBeforeFrames, closeAfterFrames)
        assertEquals("Background list must not recompose during IME close frames", closeBgBeforeFrames, closeBgAfterFrames)
        compose.runOnUiThread { imeAnimating = false }
        compose.mainClock.autoAdvance = true
        compose.waitForIdle()
        assertTrue(
            "Baseline recomposition counts captured cleanly (init=$initialSceneCount, bgInit=$initialBgCount)",
            openFrameNanos.isNotEmpty() && closeFrameNanos.isNotEmpty(),
        )
        println(
            "IME_PERF openAvgMs=${"%.2f".format(openFrameNanos.average() / 1_000_000.0)} " +
                "openMaxMs=${"%.2f".format(openFrameNanos.max() / 1_000_000.0)} " +
                "closeAvgMs=${"%.2f".format(closeFrameNanos.average() / 1_000_000.0)} " +
                "closeMaxMs=${"%.2f".format(closeFrameNanos.max() / 1_000_000.0)} " +
                "sceneDeltaOpen=${sceneAfterOpenFrames - sceneBeforeImeFrames} " +
                "sceneDeltaClose=${closeAfterFrames - closeBeforeFrames}",
        )
    }

    @Test
    fun dismissClearsFocusImmediatelyAndReopenSessionResetsDraftAndRefocuses() {
        val host = TyPanelHost()
        compose.setContent {
            CompositionLocalProvider(LocalLiquidReduced provides false) {
                Box(Modifier.fillMaxSize()) {
                    TyPanelLayer(host = host, light = true)
                }
            }
        }

        val first = createPlaylistSheet("s1")
        compose.runOnUiThread { host.update(first) }
        compose.waitForIdle()
        firstInput().assertIsFocused()
        firstInput().performTextInput("深夜歌单")

        compose.mainClock.autoAdvance = false
        compose.runOnUiThread { host.update(dismissPacket(first)) }
        compose.mainClock.advanceTimeByFrame()
        compose.mainClock.advanceTimeByFrame()
        firstInput().assertIsNotFocused()

        compose.mainClock.autoAdvance = true
        compose.runOnUiThread { host.update(createPlaylistSheet("s2")) }
        compose.waitForIdle()
        firstInput().assertIsFocused()
        val staleNodes = compose.onAllNodes(
            SemanticsMatcher.expectValue(SemanticsProperties.EditableText, AnnotatedString("深夜歌单")),
            useUnmergedTree = true,
        ).fetchSemanticsNodes()
        assertTrue("Reopened session should reset previous unsaved draft", staleNodes.isEmpty())
    }

    @Test
    fun inputRowSheetAutofocusesAndReopensCleanly() {
        val host = TyPanelHost()
        compose.setContent {
            CompositionLocalProvider(LocalLiquidReduced provides false) {
                Box(Modifier.fillMaxSize()) {
                    TyPanelLayer(host = host, light = true)
                }
            }
        }

        val first = renameInputSheet("r1", value = "旧名")
        compose.runOnUiThread { host.update(first) }
        compose.waitForIdle()
        firstInput().assertIsFocused()

        compose.runOnUiThread { host.update(dismissPacket(first)) }
        compose.runOnUiThread { host.update(renameInputSheet("r2", value = "新默认")) }
        compose.waitForIdle()
        firstInput().assertIsFocused()
    }
}
