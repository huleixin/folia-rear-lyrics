package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "zh-rCN-w393dp-h852dp-160dpi")
class MultiPlatformChartsPanelTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun buildChartsPanelJson(): String = """
        {
          "id": "discovery-charts",
          "session": "charts-s1",
          "revision": 1,
          "enabled": true,
          "kind": "sheet",
          "title": "排行榜",
          "subtitle": "发现此刻正在流行的音乐",
          "headerAction": {"id": "charts:refresh", "label": "刷新", "icon": "refresh-cw", "spinning": false},
          "blocks": [
            {
              "kind": "tabs",
              "id": "charts:platform",
              "items": [
                {"id": "qq", "label": "QQ 音乐", "selected": true},
                {"id": "netease", "label": "网易云", "selected": false},
                {"id": "kugou", "label": "酷狗", "selected": false},
                {"id": "qishui", "label": "汽水", "selected": false},
                {"id": "kuwo", "label": "酷我", "selected": false}
              ]
            },
            {
              "kind": "cards",
              "id": "charts:cards",
              "groupKey": "qq",
              "items": [
                {"id": "chart:qq-hot", "title": "热歌榜", "subtitle": "QQ音乐热歌排行", "badge": "每日更新 · 300 首", "icon": "list-ordered"},
                {"id": "chart:qq-new", "title": "新歌榜", "subtitle": "每日新歌发现", "badge": "每日更新 · 100 首", "icon": "list-ordered"},
                {"id": "chart:qq-soar", "title": "飙升榜", "subtitle": "热度飙升单曲", "badge": "每日更新 · 100 首", "icon": "list-ordered"}
              ]
            }
          ]
        }
    """.trimIndent()

    @Test
    fun parsesAndRendersFivePlatformTabsAndCardsAcrossThemesPhoneAndTablet() {
        val parsed = TyPanel.parse(JSONObject(buildChartsPanelJson()))
        assertEquals("charts:refresh", parsed.headerAction?.id)
        val tabs = parsed.blocks[0] as TyPanelBlock.Tabs
        assertEquals(5, tabs.items.size)
        val cards = parsed.blocks[1] as TyPanelBlock.Cards
        assertEquals(3, cards.items.size)

        var palette by mutableStateOf(InterfacePalette(true, "classic"))
        var padWindow by mutableStateOf(PadWindow(393f, 852f))
        val events = mutableListOf<Pair<String, String>>()

        compose.setContent {
            CompositionLocalProvider(
                LocalInterfacePalette provides palette,
                LocalPadWindow provides padWindow,
            ) {
                Box(Modifier.fillMaxSize().background(palette.panelSurface)) {
                    TyPanelHostView(
                        panel = parsed,
                        light = palette.light,
                        onAction = { action, text, _ -> events += action to text },
                        onClose = {},
                    )
                }
            }
        }

        for (style in listOf("classic", "glacier")) {
            for (light in listOf(true, false)) {
                for (w in listOf(393f to 852f, 900f to 1200f)) {
                    compose.runOnIdle {
                        palette = InterfacePalette(light, style)
                        padWindow = PadWindow(w.first, w.second)
                    }
                    compose.waitForIdle()
                    compose.onNodeWithText("排行榜").assertIsDisplayed()
                    compose.onNodeWithText("发现此刻正在流行的音乐").assertIsDisplayed()
                    compose.onNodeWithTag("ty-panel-tab:qq").assertIsSelected()
                    compose.onNodeWithTag("ty-panel-card:chart:qq-hot").assertIsDisplayed()
                }
            }
        }

        compose.onNodeWithTag("ty-panel-tab:netease").performClick()
        assertTrue(events.contains("set:charts:platform" to "netease"))
        compose.onNodeWithTag("ty-panel-card:chart:qq-hot").performClick()
        assertTrue(events.contains("act:chart:qq-hot" to ""))
    }

    @Test
    fun rendersEmptyUnsupportedAndRetryStatesCleanly() {
        val parsed = TyPanel.parse(JSONObject("""
            {
              "id": "discovery-charts",
              "session": "charts-s2",
              "kind": "sheet",
              "title": "排行榜",
              "subtitle": "发现此刻正在流行的音乐",
              "blocks": [
                {"kind": "cards", "id": "charts:cards", "groupKey": "qishui", "items": [], "emptyText": "暂未提供官方排行榜接口", "retryActionId": "charts:retry", "retryLabel": "重试"}
              ]
            }
        """.trimIndent()))
        val events = mutableListOf<String>()
        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(false, "glacier")) {
                TyPanelHostView(parsed, false, onAction = { action, _, _ -> events += action }, onClose = {})
            }
        }
        compose.waitForIdle()
        compose.onNodeWithTag("ty-panel-cards-empty").assertIsDisplayed()
        compose.onNodeWithText("重试").performClick()
        assertEquals(listOf("act:charts:retry"), events)
    }

    @Test
    fun rendersMediaDetailChartTracksWithRankNumbersAndRefreshActionContract() {
        val page = NativePage.parse(JSONObject("""
            {
              "id": "collection",
              "session": "col-s1",
              "viewportWidth": 393,
              "model": {
                "key": "collection:online:qq:chart:26",
                "title": "热歌榜",
                "leading": "back",
                "trailing": "menu",
                "trailingLabel": "⋯",
                "refreshAction": "reload",
                "refreshing": false,
                "sections": [
                  {"id": "toolbar", "layout": "chips", "items": [
                    {"id": "back", "title": "返回", "action": "back"},
                    {"id": "menu", "title": "更多", "action": "menu"}
                  ]},
                  {"id": "intro", "layout": "rows", "description": "QQ 音乐热歌榜", "creator": "QQ音乐", "items": [
                    {"id": "cover", "title": "热歌榜", "subtitle": "2 首", "action": "playAll"}
                  ]},
                  {"id": "controls", "layout": "chips", "items": [
                    {"id": "play", "title": "播放全部", "action": "playAll"}
                  ]},
                  {"id": "tracks", "layout": "rows", "total": 2, "offset": 0, "request": "range", "items": [
                    {"id": "0:song1", "title": "第一名歌曲", "number": "01", "duration": "03:10", "subtitle": "歌手A", "action": "play:0:song1", "secondary": "menu:0:song1"},
                    {"id": "1:song2", "title": "第二名歌曲", "number": "02", "duration": "03:45", "subtitle": "歌手B", "action": "play:1:song2", "secondary": "menu:1:song2"}
                  ]}
                ]
              }
            }
        """.trimIndent()))
        assertEquals("reload", page.refreshAction)
        val events = mutableListOf<String>()
        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(true, "classic")) {
                MediaDetailScaffold(page, Modifier.fillMaxSize(), action = { id, _, _ -> events += id })
            }
        }
        compose.waitForIdle()
        compose.onNodeWithText("热歌榜").assertIsDisplayed()
        compose.onNodeWithText("01").assertIsDisplayed()
        compose.onNodeWithText("第一名歌曲").assertIsDisplayed()
        compose.onNodeWithText("02").assertIsDisplayed()
        compose.onNodeWithText("第二名歌曲").assertIsDisplayed()
        compose.onNodeWithText("播放全部").performClick()
        assertTrue(events.contains("playAll"))
    }
}
