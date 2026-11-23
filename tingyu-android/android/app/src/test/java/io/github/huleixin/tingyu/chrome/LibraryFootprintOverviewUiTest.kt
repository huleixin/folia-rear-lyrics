package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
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
class LibraryFootprintOverviewUiTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun buildLibraryPacket(
        todayDuration: String = "2小时36分",
        todaySongs: String = "32 首",
        monthDuration: String = "38.4小时",
    ): NativePage {
        val packet = JSONObject()
            .put("id", "home")
            .put("session", "lib-footprint")
            .put("generation", 1L)
            .put("revision", 1L)
            .put("enabled", true)
            .put("left", 0.0)
            .put("top", 0.0)
            .put("width", 393.0)
            .put("height", 852.0)
            .put("viewportWidth", 393.0)
            .put("safeTop", 24.0)
            .put("safeBottom", 24.0)
            .put(
                "model",
                JSONObject()
                    .put("key", "library:unified:all")
                    .put("title", "资料库")
                    .put("trailing", "manage")
                    .put(
                        "sections",
                        JSONArray()
                            .put(
                                JSONObject()
                                    .put("id", "library-sources")
                                    .put("layout", "chips")
                                    .put(
                                        "items",
                                        JSONArray()
                                            .put(JSONObject().put("id", "all").put("title", "综合").put("action", "source:all").put("selected", true))
                                            .put(JSONObject().put("id", "qq").put("title", "QQ音乐").put("action", "source:qq")),
                                    ),
                            )
                            .put(
                                JSONObject()
                                    .put("id", "personal-shortcuts")
                                    .put("layout", "quickLinks")
                                    .put(
                                        "items",
                                        JSONArray()
                                            .put(JSONObject().put("id", "likes").put("title", "我喜欢的音乐").put("subtitle", "221 首").put("image", "heart").put("action", "likes"))
                                            .put(JSONObject().put("id", "recent").put("title", "最近播放").put("subtitle", "440 首").put("image", "clock").put("action", "recent"))
                                            .put(JSONObject().put("id", "local").put("title", "本地音乐").put("subtitle", "14 首").put("image", "smartphone").put("action", "local")),
                                    ),
                            )
                            .put(
                                JSONObject()
                                    .put("id", "footprint-overview")
                                    .put("title", "听歌足迹")
                                    .put("layout", "footprintCard")
                                    .put("more", "footprint")
                                    .put("moreLabel", "查看报告")
                                    .put(
                                        "items",
                                        JSONArray()
                                            .put(JSONObject().put("id", "today-duration").put("title", "今日时长").put("subtitle", todayDuration))
                                            .put(JSONObject().put("id", "today-songs").put("title", "今日歌曲").put("subtitle", todaySongs))
                                            .put(JSONObject().put("id", "month-duration").put("title", "本月时长").put("subtitle", monthDuration)),
                                    ),
                            )
                            .put(
                                JSONObject()
                                    .put("id", "library-categories")
                                    .put("layout", "chips")
                                    .put(
                                        "items",
                                        JSONArray()
                                            .put(JSONObject().put("id", "playlists").put("title", "歌单").put("action", "playlists").put("selected", true))
                                            .put(JSONObject().put("id", "albums").put("title", "收藏专辑").put("action", "albums").put("selected", false)),
                                    ),
                            ),
                    ),
            )
        return NativePage.parse(packet)
    }

    @Test
    fun footprintOverviewCardParsesRendersInExactSlotAcrossThemesAndFiresAction() {
        var palette by mutableStateOf(InterfacePalette(true, "glacier"))
        var page by mutableStateOf(buildLibraryPacket())
        val fired = mutableListOf<String>()

        // Verify NativePage.parse did not drop footprintCard!
        val parsedSection = page.sections.firstOrNull { it.id == "footprint-overview" }
        assertNotNull("footprint-overview section must survive NativePage.parse", parsedSection)
        assertEquals("footprintCard", parsedSection!!.layout)

        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides palette, LocalLiquidReduced provides true) {
                Box(Modifier.width(393.dp).height(852.dp).background(palette.surface)) {
                    NativeDirectoryPage(page, Modifier.fillMaxSize()) { action, _, _ ->
                        fired.add(action)
                    }
                }
            }
        }

        for (style in listOf("glacier", "classic")) {
            for (light in listOf(true, false)) {
                compose.runOnIdle { palette = InterfacePalette(light, style) }
                compose.waitForIdle()

                compose.onNodeWithTag("library-footprint-overview-card").assertIsDisplayed()
                compose.onNodeWithText("听歌足迹").assertIsDisplayed()
                compose.onNodeWithText("查看报告 ›").assertIsDisplayed()
                compose.onNodeWithText("2小时36分").assertIsDisplayed()
                compose.onNodeWithText("32 首").assertIsDisplayed()
                compose.onNodeWithText("38.4小时").assertIsDisplayed()

                val shortcutsBounds = compose.onNodeWithText("我喜欢的音乐").fetchSemanticsNode().boundsInRoot
                val cardBounds = compose.onNodeWithTag("library-footprint-overview-card").fetchSemanticsNode().boundsInRoot
                val categoriesBounds = compose.onNodeWithText("歌单").fetchSemanticsNode().boundsInRoot
                assertTrue("Card must sit below quick cards", cardBounds.top > shortcutsBounds.bottom)
                assertTrue("Card must sit above playlists/albums tabs", categoriesBounds.top > cardBounds.bottom)
            }
        }

        compose.onNodeWithTag("library-footprint-overview-card").performClick()
        compose.waitForIdle()
        assertEquals(listOf("footprint"), fired)

        // Verify zero-state still renders the card
        compose.runOnIdle {
            page = buildLibraryPacket("0分钟", "0 首", "0分钟")
        }
        compose.waitForIdle()
        compose.onNodeWithTag("library-footprint-overview-card").assertIsDisplayed()
    }
}
