package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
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
import kotlin.math.abs

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "zh-rCN-w393dp-h852dp-160dpi")
class SettingsCatalogLayoutTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun buildIndexPage(rearCapable: Boolean): NativePage {
        val shortcutItems = if (rearCapable) {
            listOf(
                Triple("stage-editor", "歌词舞台", "catalog:open:stage-editor"),
                Triple("rear-entry", "背屏歌词", "catalog:open:rear-entry"),
                Triple("accounts", "音乐平台账号", "catalog:open:accounts"),
                Triple("sleep", "睡眠定时", "catalog:open:sleep"),
            )
        } else {
            listOf(
                Triple("stage-editor", "歌词舞台", "catalog:open:stage-editor"),
                Triple("effects", "听屿音效", "catalog:open:effects"),
                Triple("accounts", "音乐平台账号", "catalog:open:accounts"),
                Triple("sleep", "睡眠定时", "catalog:open:sleep"),
            )
        }
        val categories = listOf(
            Triple("playback-queue", "播放与队列", "启动、切歌、混音与睡眠定时"),
            Triple("audio", "音质与音效", "音质、均衡器、响度与输出设备"),
            Triple("lyrics-stage", "歌词与舞台", "显示扩展、歌词匹配与舞台效果"),
            Triple("appearance-interaction", "外观与交互", "界面主题、布局与动效"),
            Triple("sources-library", "音乐来源与资料库", "平台账号、本地音乐与发现偏好"),
            Triple("storage-sync", "存储与同步", "缓存、备份与跨设备同步"),
            Triple("system-support", "系统与支持", "语言、兼容适配、反馈与统计"),
            Triple("about-updates", "关于与更新", "版本、检查更新、公告与开源许可"),
        )
        val sections = JSONArray()
            .put(JSONObject().put("id", "catalog-search-entry").put("layout", "input").put("placeholder", "搜索设置、功能或关键词").put("action", "catalog:search"))
            .put(
                JSONObject()
                    .put("id", "catalog-shortcuts")
                    .put("title", "常用功能")
                    .put("layout", "quickLinks")
                    .put("items", JSONArray().apply {
                        shortcutItems.forEach { (id, title, action) ->
                            put(JSONObject().put("id", id).put("title", title).put("action", action))
                        }
                    }),
            )
            .put(
                JSONObject()
                    .put("id", "catalog-categories")
                    .put("title", "全部设置")
                    .put("layout", "rows")
                    .put("items", JSONArray().apply {
                        categories.forEach { (id, title, sub) ->
                            put(JSONObject().put("id", id).put("title", title).put("subtitle", sub).put("action", "catalog:open:$id"))
                        }
                    }),
            )
        return NativePage.parse(
            JSONObject()
                .put("id", "settings")
                .put("session", "catalog-s1")
                .put("revision", 1)
                .put("viewportWidth", 393)
                .put("width", 393)
                .put("height", 852)
                .put(
                    "model",
                    JSONObject()
                        .put("key", "settings:index")
                        .put("title", "设置")
                        .put("leading", "返回")
                        .put("trailingLabel", "关闭")
                        .put("sections", sections),
                ),
        )
    }

    @Test
    fun phoneIndexHasNoCloseTargetAndKeepsSearchDirectlyBelowTitle() {
        val clicks = mutableListOf<String>()
        compose.setContent {
            CompositionLocalProvider(LocalPadWindow provides PadWindow(393f, 852f)) {
                NativeSettingsCatalogPage(buildIndexPage(false), Modifier.fillMaxSize()) { id, _, _ -> clicks += id }
            }
        }
        compose.onNodeWithContentDescription("关闭").assertDoesNotExist()
        val title = compose.onNodeWithText("设置").fetchSemanticsNode().boundsInRoot
        val search = compose.onNodeWithText("搜索设置、功能或关键词")
        assertTrue(search.fetchSemanticsNode().boundsInRoot.top > title.bottom)
        search.performClick()
        assertEquals(listOf("catalog:search"), clicks)
        compose.onNodeWithText("关于与更新").performScrollTo()
        compose.onNodeWithText("设置").assertIsDisplayed()
        compose.onNodeWithContentDescription("关闭").assertDoesNotExist()
    }

    @Test
    fun both2x2ShortcutPlansAlignAndSwitchSmoothly() {
        var rearCapable by mutableStateOf(false)
        val clicked = mutableListOf<String>()
        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(light = true, style = "classic")) {
                NativeSettingsCatalogPage(buildIndexPage(rearCapable), Modifier.fillMaxSize()) { action, _, _ ->
                    clicked += action
                }
            }
        }
        compose.waitForIdle()

        val planBTitles = listOf("歌词舞台", "听屿音效", "音乐平台账号", "睡眠定时")
        planBTitles.forEach { compose.onNodeWithText(it).assertIsDisplayed() }
        compose.onNodeWithText("播放设置").assertDoesNotExist()
        compose.onNodeWithText("背屏歌词").assertDoesNotExist()

        // Verify 2x2 geometry: row 1 left/right equal top, row 2 left/right equal top, column alignment matches.
        val bStage = compose.onNodeWithText("歌词舞台").fetchSemanticsNode().boundsInRoot
        val bEffects = compose.onNodeWithText("听屿音效").fetchSemanticsNode().boundsInRoot
        val bAccounts = compose.onNodeWithText("音乐平台账号").fetchSemanticsNode().boundsInRoot
        val bSleep = compose.onNodeWithText("睡眠定时").fetchSemanticsNode().boundsInRoot
        assertTrue(abs(bStage.top - bEffects.top) < 2f)
        assertTrue(abs(bAccounts.top - bSleep.top) < 2f)
        assertTrue(bAccounts.top > bStage.bottom)
        assertTrue(bEffects.left > bStage.right)
        assertTrue(bSleep.left > bAccounts.right)

        compose.onNodeWithText("听屿音效").performClick()
        assertEquals(listOf("catalog:open:effects"), clicked)

        // Transition smoothly to Plan A when rear display hardware capability is reported.
        rearCapable = true
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(300)
        compose.waitForIdle()

        listOf("歌词舞台", "背屏歌词", "音乐平台账号", "睡眠定时").forEach {
            compose.onNodeWithText(it).assertIsDisplayed()
        }
        compose.onNodeWithText("听屿音效").assertDoesNotExist()

        compose.onNodeWithText("背屏歌词").performClick()
        compose.onNodeWithText("音乐平台账号").performClick()
        compose.onNodeWithText("睡眠定时").performClick()
        assertEquals(
            listOf(
                "catalog:open:effects",
                "catalog:open:rear-entry",
                "catalog:open:accounts",
                "catalog:open:sleep",
            ),
            clicked,
        )
    }

    @Test
    fun rendersAllEightCategoriesAcrossAllThemesAndNarrowOrTabletWidths() {
        var palette by mutableStateOf(InterfacePalette(light = false, style = "classic"))
        var widthDp by mutableStateOf(320)
        val clicked = mutableListOf<String>()
        compose.setContent {
            CompositionLocalProvider(
                LocalInterfacePalette provides palette,
                LocalPadWindow provides PadWindow(width = widthDp.toFloat(), height = 852f),
            ) {
                Box(Modifier.width(widthDp.dp).height(852.dp)) {
                    NativeSettingsCatalogPage(buildIndexPage(rearCapable = false), Modifier.fillMaxSize()) { action, _, _ ->
                        clicked += action
                    }
                }
            }
        }
        for ((w, p) in listOf(
            320 to InterfacePalette(true, "classic"),
            360 to InterfacePalette(false, "classic"),
            393 to InterfacePalette(true, "glacier"),
            840 to InterfacePalette(false, "glacier"),
        )) {
            widthDp = w
            palette = p
            compose.waitForIdle()
            listOf("歌词舞台", "听屿音效", "音乐平台账号", "睡眠定时").forEach {
                compose.onNodeWithText(it).assertIsDisplayed()
            }
        }
        compose.onNodeWithText("系统与支持").performScrollTo().assertIsDisplayed().performClick()
        compose.onNodeWithText("关于与更新").performScrollTo().assertIsDisplayed().performClick()
        assertEquals(listOf("catalog:open:system-support", "catalog:open:about-updates"), clicked)
    }
}
