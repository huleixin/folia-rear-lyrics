package io.github.huleixin.tingyu.chrome

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.core.view.drawToBitmap
import androidx.test.core.app.ApplicationProvider
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/GuiyuDockTest.kt
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [32], qualifiers = "w393dp-h852dp-420dpi")
class GuiyuDockTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val prefs get() = context.getSharedPreferences("tingyu_interface_appearance_v1", 0)

    @Test fun migrateSingleFieldAndKeepLayoutAcrossAllSixCombinations() {
        val styles = listOf("liquid_glass", "hyper_os", "harmony_os")
        for (old in listOf(null, "island", "guiyu", "classic", "unknown") + styles) {
            prefs.edit().clear().putString("dock",old).putBoolean("other",true).commit()
            val choice = ChromeDockStyle.read(context)
            assertEquals(if (old == "guiyu") "guiyu" else "island", choice.layout)
            assertEquals(if (old in styles) old else "liquid_glass", choice.floating)
            assertEquals(choice, ChromeDockStyle.read(context))
            assertTrue(prefs.getBoolean("other",false))
        }
        prefs.edit().clear().putString("dockLayout","guiyu").putString("dock","hyper_os")
            .putString("islandStyle","harmony_os").commit()
        assertEquals(ChromeDockStyle.Selection("guiyu","harmony_os"), ChromeDockStyle.read(context))
        for (layout in listOf("guiyu", "island")) for (style in styles) {
            ChromeDockStyle.update(context,layout,null)
            ChromeDockStyle.update(context,null,style)
            assertEquals(ChromeDockStyle.Selection(layout,style), ChromeDockStyle.read(context))
            ChromeDockStyle.save(context,if (layout == "island") "guiyu" else "island")
            assertEquals(style, ChromeDockStyle.read(context).floating)
        }
    }

    @Test fun onlyIslandDispatchesToTheThreeFloatingBars() {
        val layout = mutableStateOf("island")
        val floating = mutableStateOf("liquid_glass")
        val selected = mutableIntStateOf(0)
        val events = mutableListOf<Int>()
        compose.setContent {
            CompositionLocalProvider(LocalFloatingStyle provides floating.value) {
                ChromeNavigation(surface(selected.intValue), rememberLayerBackdrop(),
                    Modifier.width(393.dp).height(56.dp),dockStyle = layout.value) { name, value ->
                    if (name == "navigate") { events.add(value.toInt()); selected.intValue=value.toInt() }
                }
            }
        }
        val tags = mapOf("liquid_glass" to "liquid-glass-navigation", "hyper_os" to "hyper-os-navigation",
            "harmony_os" to "harmony-os-navigation")
        for ((style,tag) in tags) {
            compose.runOnIdle { floating.value=style; layout.value="island"; selected.intValue=0; events.clear() }
            compose.onNodeWithTag(tag).assertExists()
            compose.onNodeWithText("搜索").performTouchInput { click() }
            compose.waitForIdle()
            compose.onNodeWithText("搜索").assertIsSelected()
            assertEquals(style,listOf(2),events)
            compose.runOnIdle { layout.value="guiyu" }
            compose.onNodeWithTag(tag).assertDoesNotExist()
            compose.onNodeWithText("搜索").assertExists()
        }
    }

    @Test fun harmonyScalesBothAxesByTheSameSixDpWidthGain() {
        for (density in listOf(1f,1.75f,3f)) for (width in listOf(240f,390f,640f)) {
            for (press in listOf(0f,.25f,.5f,1f,.3f,0f)) {
                val scale = harmonyFrameScale(width * density, 6f * density, press)
                assertEquals(width + 6f * press, width * scale, .0001f)
                assertTrue(56f * scale < 58f)
            }
        }
    }

    @Test fun stageMenuHasOneHigherOpacityRecipeThanBothBars() {
        for (light in listOf(false, true)) for (style in listOf("liquid_glass","hyper_os","harmony_os")) {
            val recipe = NavigationMaterialSettings.defaults(style)
            fun spec(region: StageRegion) = stageMaterial(style,resolveStagePlayerPalette(null,region),region)
            fun tint(m: StageMaterial) = dockSurfaceTint(m.style,light,recipe,m.menu)
            val menu = spec(StageRegion.Menu)
            assertEquals(style,menu.style)
            for (region in listOf(StageRegion.Header,StageRegion.Player)) {
                val controls = spec(region)
                assertEquals(style,controls.style)
                assertEquals(dockSurfaceColor(style,light,recipe), tint(controls))
                assertTrue(tint(menu).alpha - tint(controls).alpha > .15f)
                assertEquals(controls.press,menu.press,0f)
            }
        }
    }

    private fun surface(selected: Int = 0, light: Boolean = true) = ChromeSurface.parse(JSONObject()
        .put("id", "nav").put("session", "test").put("viewportWidth", 393)
        .put("data", JSONObject().put("selected", selected).put("light", light)))

    @Test fun defaultIsIslandAndGuiyuSurvivesFreshContext() {
        prefs.edit().clear().commit()
        assertEquals(ChromeDockStyle.ISLAND, ChromeDockStyle.style(context))
        ChromeDockStyle.save(context, ChromeDockStyle.GUIYU)
        assertEquals(ChromeDockStyle.GUIYU, ChromeDockStyle.style(context))
        ChromeDockStyle.save(context, "unsupported")
        assertEquals(ChromeDockStyle.ISLAND, ChromeDockStyle.style(context))
    }

    @Test fun dockCollapsesFrom110To56WithoutMovingNavBottom() {
        val expanded = GuiyuDockLayout.dockRect(393f, 852f, 0f, 1f)
        val collapsed = GuiyuDockLayout.dockRect(393f, 852f, 0f, 0f)
        assertEquals(110f, expanded.height, .01f)
        assertEquals(56f, collapsed.height, .01f)
        assertEquals(expanded.top + expanded.height, collapsed.top + collapsed.height, .01f)
        assertEquals(0f, expanded.left, .01f)
        assertEquals(393f, expanded.width, .01f)
        val player = GuiyuDockLayout.playerRect(expanded, 1f)
        assertEquals(52f, player.height, .01f)
        assertEquals(expanded.top + 4f, player.top, .01f)
    }

    @Test fun dockCoversPhysicalBottomAndReservesSafeInset() {
        val dock = GuiyuDockLayout.dockRect(393f, 852f, 24f, 1f)
        assertEquals(134f, dock.height, .01f)
        assertEquals(852f, dock.top + dock.height, .01f)
        assertEquals(393f, dock.width, .01f)
    }

    @Test fun sharedPanelKeepsPlayerAndNavigationSeparatedThroughoutBothDirections() {
        val frames = (0..100).map { step ->
            val progress = step / 100f
            val panel = GuiyuDockLayout.panelRect(393f, 852f, 24f, 1f, progress)
            val player = GuiyuDockLayout.movingPlayerRect(panel, 1f)
            val nav = GuiyuDockLayout.navigationRect(393f, 852f, 24f, progress)
            assertEquals(852f, panel.top + panel.height, .01f)
            assertEquals(52f, player.height, .01f)
            assertEquals(12f, player.left, .01f)
            assertTrue(nav.top >= player.top + player.height)
            player.top to nav.top
        }
        assertEquals(760f, frames.first().first, .01f)
        assertEquals(722f, frames.last().first, .01f)
        val backwards = frames.zipWithNext()
        assertTrue(backwards.all { (previous, next) -> next.first < previous.first && next.second < previous.second })
        assertTrue(frames.asReversed().zipWithNext().all { (previous, next) -> next.first > previous.first && next.second > previous.second })
    }

    @Test fun guiyuNavKeepsFourEntriesAndEmitsOneNavigation() {
        val selected = androidx.compose.runtime.mutableIntStateOf(0)
        val events = mutableListOf<Int>()
        compose.setContent {
            ChromeNavigation(
                s = surface(selected.intValue),
                backdrop = rememberLayerBackdrop(),
                modifier = androidx.compose.ui.Modifier.width(393.dp).height(110.dp),
                dockStyle = ChromeDockStyle.GUIYU,
                action = { name, value -> if (name == "navigate") { events.add(value.toInt()); selected.intValue = value.toInt() } },
            )
        }
        compose.onNodeWithTag("guiyu-navigation").assertExists()
        compose.onNodeWithTag("guiyu-nav-glow").assertExists()
        compose.onNodeWithTag("guiyu-nav-indicator").assertExists()
        compose.onNodeWithTag("guiyu-nav-selected").assertDoesNotExist()
        compose.onNodeWithText("推荐").assertExists()
        compose.onNodeWithText("资料库").performClick()
        compose.waitForIdle()
        assertEquals(listOf(1), events)
        compose.onNodeWithText("资料库").assertExists()
        compose.onNodeWithText("搜索").assertExists()
        compose.onNodeWithText("设置").assertExists()
    }

    @Test fun islandKeepsItsOwnDockAndDoesNotRenderGuiyuTag() {
        compose.setContent {
            ChromeNavigation(
                s = surface(),
                backdrop = rememberLayerBackdrop(),
                modifier = androidx.compose.ui.Modifier.width(393.dp).height(56.dp),
                dockStyle = ChromeDockStyle.ISLAND,
                action = { _, _ -> },
            )
        }
        compose.onNodeWithText("推荐").assertExists()
        compose.onNodeWithTag("guiyu-dock").assertDoesNotExist()
    }

    @Test fun padGuiyuNavRendersGlowAndStreakWithoutSolidCapsule() {
        val selected = androidx.compose.runtime.mutableIntStateOf(0)
        val events = mutableListOf<Int>()
        val padSurface = ChromeSurface.parse(JSONObject()
            .put("id", "nav").put("session", "test-pad").put("viewportWidth", 1280)
            .put("data", JSONObject().put("selected", selected.intValue).put("light", true).put("vertical", true)))
        compose.setContent {
            androidx.compose.runtime.CompositionLocalProvider(LocalPadWindow provides PadWindow(1280f, 800f)) {
                ChromeNavigation(
                    s = padSurface.copy(selected = selected.intValue),
                    backdrop = rememberLayerBackdrop(),
                    modifier = androidx.compose.ui.Modifier.width(80.dp).height(740.dp),
                    dockStyle = ChromeDockStyle.GUIYU,
                    action = { name, value -> if (name == "navigate") { events.add(value.toInt()); selected.intValue = value.toInt() } },
                )
            }
        }
        compose.onNodeWithTag("pad-guiyu-nav").assertExists()
        compose.onNodeWithTag("pad-guiyu-nav-glow").assertExists()
        compose.onNodeWithTag("pad-guiyu-nav-indicator").assertExists()
        compose.onNodeWithTag("guiyu-dock").assertDoesNotExist()
        compose.onNodeWithText("听屿").assertExists()
        compose.onNodeWithText("TINGYU").assertExists()
        compose.onNodeWithText("资料库").performClick()
        compose.waitForIdle()
        assertEquals(listOf(1), events)
        compose.onNodeWithText("搜索").assertExists()
        compose.onNodeWithText("设置").assertExists()
    }

    @Test fun padIslandNavDoesNotRenderPadGuiyuTag() {
        val padSurface = ChromeSurface.parse(JSONObject()
            .put("id", "nav").put("session", "test-pad-island").put("viewportWidth", 1280)
            .put("data", JSONObject().put("selected", 0).put("light", true).put("vertical", true)))
        compose.setContent {
            androidx.compose.runtime.CompositionLocalProvider(LocalPadWindow provides PadWindow(1280f, 800f)) {
                ChromeNavigation(
                    s = padSurface,
                    backdrop = rememberLayerBackdrop(),
                    modifier = androidx.compose.ui.Modifier.width(80.dp).height(740.dp),
                    dockStyle = ChromeDockStyle.ISLAND,
                    action = { _, _ -> },
                )
            }
        }
        compose.onNodeWithText("听屿").assertExists()
        compose.onNodeWithTag("pad-guiyu-nav").assertDoesNotExist()
    }

    @Test fun padGuiyuMiniPlayerKeepsPadControlsAndAppliesGuiyuTag() {
        val miniSurface = ChromeSurface.parse(JSONObject()
            .put("id", "mini").put("session", "test-pad-mini").put("viewportWidth", 1280)
            .put("data", JSONObject().put("title", "测试歌曲").put("artist", "测试歌手").put("playing", false).put("light", true).put("duration", 200.0).put("position", 40.0)))
        compose.setContent {
            androidx.compose.runtime.CompositionLocalProvider(LocalPadWindow provides PadWindow(1280f, 800f)) {
                ChromeMiniPlayer(
                    s = miniSurface,
                    timeline = ChromeTimeline(40.0, 200.0, false, 0),
                    backdrop = rememberLayerBackdrop(),
                    modifier = androidx.compose.ui.Modifier.width(1132.dp).height(62.dp),
                    dockStyle = ChromeDockStyle.GUIYU,
                    embedded = false,
                    action = { _, _ -> },
                )
            }
        }
        compose.onNodeWithTag("pad-guiyu-mini").assertExists()
        compose.onNodeWithText("测试歌曲").assertExists()
        compose.onNodeWithContentDescription("喜欢 / 取消喜欢").assertExists()
        compose.onNodeWithContentDescription("上一首").assertExists()
        compose.onNodeWithContentDescription("播放").assertExists()
        compose.onNodeWithContentDescription("下一首").assertExists()
        compose.onNodeWithContentDescription("播放队列").assertExists()
    }

    @Test fun guiyuEmbeddedMiniPlayerShowsLiveLyricsFallsBackAndPreservesAcrossDockSwitch() {
        val songKey = "test:guiyu-lyric"
        val noLyricKey = "test:guiyu-no-lyric"
        io.github.huleixin.tingyu.playback.UnifiedLyricsStore.get(context).put(
            songKey,
            "ok",
            JSONObject().put("lyric", "[00:00.00]第一句归屿歌词\n[00:10.00]第二句归屿歌词\n").toString(),
            false, false, "test", "test", false, "default",
        )
        val runtime = io.github.huleixin.tingyu.minimal.MinimalPlayerRuntime.get(context)
        runtime.start()
        runtime.onBridgeFrame(
            JSONObject()
                .put("session", "guiyu-lyrics")
                .put("trackKey", songKey)
                .put("title", "归屿曲")
                .put("artist", "原唱歌手")
                .put("playing", true)
                .put("position", 1.5)
                .put("duration", 120.0),
        )
        val deadline = System.currentTimeMillis() + 5000L
        while (!runtime.state.value.lyrics.ready && System.currentTimeMillis() < deadline) {
            org.robolectric.shadows.ShadowLooper.idleMainLooper()
            Thread.sleep(20)
        }
        org.junit.Assert.assertTrue("Lyrics failed to become ready", runtime.state.value.lyrics.ready)

        compose.mainClock.autoAdvance = false
        val dockStyle = androidx.compose.runtime.mutableStateOf(ChromeDockStyle.GUIYU)
        val activeKey = androidx.compose.runtime.mutableStateOf(songKey)
        compose.setContent {
            val style = dockStyle.value
            val key = activeKey.value
            val mini = ChromeSurface.parse(
                JSONObject()
                    .put("id", "mini")
                    .put("session", "guiyu-lyrics")
                    .put("viewportWidth", 393)
                    .put("data", JSONObject()
                        .put("trackKey", key)
                        .put("title", "归屿曲")
                        .put("artist", "原唱歌手")
                        .put("playing", true)
                        .put("light", true)
                        .put("duration", 120.0)
                        .put("position", 1.5)),
            )
            ChromeMiniPlayer(
                s = mini,
                timeline = ChromeTimeline(1.5, 120.0, true, android.os.SystemClock.elapsedRealtime()),
                backdrop = rememberLayerBackdrop(),
                modifier = androidx.compose.ui.Modifier.width(377.dp).height(52.dp),
                minimal = runtime,
                dockStyle = style,
                embedded = style == ChromeDockStyle.GUIYU,
                action = { _, _ -> },
            )
        }
        compose.mainClock.advanceTimeBy(250)
        compose.onNodeWithText("第一句归屿歌词").assertExists()

        // Switching GUIYU <-> ISLAND keeps live lyrics without re-loading.
        compose.runOnIdle {
            dockStyle.value = ChromeDockStyle.ISLAND
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
        }
        compose.mainClock.advanceTimeBy(250)
        compose.onNodeWithText("第一句归屿歌词").assertExists()
        compose.runOnIdle {
            dockStyle.value = ChromeDockStyle.GUIYU
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
        }
        compose.mainClock.advanceTimeBy(250)
        compose.onNodeWithText("第一句归屿歌词").assertExists()

        // Track without lyrics falls back to artist name.
        compose.runOnIdle {
            activeKey.value = noLyricKey
            androidx.compose.runtime.snapshots.Snapshot.sendApplyNotifications()
        }
        compose.mainClock.advanceTimeBy(250)
        compose.onNodeWithText("原唱歌手").assertExists()
    }

    @Test fun guiyuMiniOnlyDockCoversFullBottomConsumesTouchesAndClearsMediaDetailBottom() {
        val miniOnly = GuiyuDockLayout.miniOnlyRect(393f, 852f, 0f)
        assertEquals(0f, miniOnly.left, .01f)
        assertEquals(393f, miniOnly.width, .01f)
        assertEquals(72f, miniOnly.height, .01f)
        assertEquals(780f, miniOnly.top, .01f)

        val underlayClicks = mutableIntStateOf(0)
        val miniSurface = ChromeSurface.parse(
            JSONObject()
                .put("id", "mini")
                .put("session", "guiyu-detail")
                .put("viewportWidth", 393)
                .put("data", JSONObject()
                    .put("trackKey", "test:detail-mini")
                    .put("title", "爱你一万年")
                    .put("artist", "歌手")
                    .put("playing", true)
                    .put("light", true)
                    .put("duration", 200.0)
                    .put("position", 20.0)),
        )
        val detailPage = NativePage.parse(
            JSONObject()
                .put("id", "collection")
                .put("session", "detail-session")
                .put("viewportWidth", 393)
                .put("safeTop", 0)
                .put("safeBottom", 0)
                .put("model", JSONObject()
                    .put("key", "collection:playlist:test")
                    .put("title", "测试歌单")
                    .put("leading", "back")
                    .put("trailing", "menu")
                    .put("bottomClearance", 16)
                    .put("sections", org.json.JSONArray()
                        .put(JSONObject().put("id", "intro").put("layout", "rows").put("items", org.json.JSONArray().put(JSONObject().put("id", "cover").put("title", "测试歌单"))))
                        .put(JSONObject().put("id", "tracks").put("layout", "rows").put("total", 2).put("offset", 0).put("items", org.json.JSONArray()
                            .put(JSONObject().put("id", "0:t1").put("title", "座位").put("subtitle", "于冬然").put("number", "24").put("duration", "03:28"))
                            .put(JSONObject().put("id", "1:t2").put("title", "温泉").put("subtitle", "许嵩").put("number", "25").put("duration", "04:42"))
                        ))
                    )),
        )

        compose.setContent {
            val backdrop = rememberLayerBackdrop()
            val density = LocalDensity.current
            val pageBottomPx = with(density) { (miniOnly.height + 12f).dp.toPx() }
            CompositionLocalProvider(LocalNativePageBottomPx provides pageBottomPx) {
                Box(Modifier.width(393.dp).height(852.dp)) {
                    Box(Modifier.fillMaxSize().layerBackdrop(backdrop)) {
                        MediaDetailScaffold(detailPage, Modifier.fillMaxSize(), action = { _, _, _ -> })
                        Box(
                            Modifier
                                .align(Alignment.BottomCenter)
                                .width(393.dp)
                                .height(20.dp)
                                .testTag("underlay-bottom-strip")
                                .background(androidx.compose.ui.graphics.Color.Red)
                                .clickable { underlayClicks.intValue += 1 },
                        )
                    }
                    GuiyuDockSurface(backdrop,
                        Modifier.align(Alignment.BottomStart).width(miniOnly.width.dp).height(miniOnly.height.dp),
                        ChromeTimeline(20.0, 200.0, false, 0), true, { 1f }, { 1f })
                    ChromeMiniPlayer(
                        s = miniSurface,
                        timeline = ChromeTimeline(20.0, 200.0, true, 0),
                        backdrop = backdrop,
                        modifier = Modifier.align(Alignment.BottomStart).padding(start = 12.dp, bottom = 16.dp)
                            .width((miniOnly.width - 24f).dp).height(52.dp),
                        dockStyle = ChromeDockStyle.GUIYU,
                        embedded = true,
                        action = { _, _ -> },
                    )
                }
            }
        }
        compose.waitForIdle()
        compose.onNodeWithTag("guiyu-dock").assertExists()
        compose.onNodeWithText("爱你一万年").assertExists()
        val dockBounds = compose.onNodeWithTag("guiyu-dock").fetchSemanticsNode().boundsInRoot
        assertEquals(0f, dockBounds.left, 1f)
        assertEquals(compose.density.density * 393f, dockBounds.right, 2f)
        assertEquals(compose.density.density * 72f, dockBounds.height, 2f)

        // Tap bottom empty inset inside dock -> must NOT pass through to underlay!
        compose.onNodeWithTag("guiyu-dock").performTouchInput {
            click(androidx.compose.ui.geometry.Offset(width * 0.5f, height - 4f))
        }
        compose.waitForIdle()
        assertEquals(0, underlayClicks.intValue)

        // Render decorView bitmap to verify frosted dock covers red underlay cleanly without transparent hole
        val decor = compose.activity.window.decorView
        val bitmap = decor.drawToBitmap(Bitmap.Config.ARGB_8888)
        val probeY = (decor.height - 6).coerceAtLeast(0)
        val probeX = (decor.width / 2).coerceAtLeast(0)
        val pixel = bitmap.getPixel(probeX, probeY)
        org.junit.Assert.assertTrue("Dock bottom pixel alpha must be opaque/frosted, got ${Color.alpha(pixel)}", Color.alpha(pixel) >= 200)
        org.junit.Assert.assertTrue("Red underlay must not bleed crisply through dock surface (r=${Color.red(pixel)} g=${Color.green(pixel)} b=${Color.blue(pixel)})", Color.red(pixel) - Color.green(pixel) < 120)
    }

    @Test fun nativeStatusToastRendersMessageAndImmersiveLikeDispatchesWhenDisabled() {
        val visible = mutableStateOf(NativeStatusToastState("error", "收藏失败 (网络异常)", 1L))
        compose.setContent {
            NativeStatusToastHost(
                state = visible.value,
                light = false,
                safeTopDp = 24f,
                onDismiss = {},
            )
        }
        compose.onNodeWithTag("native-status-toast").assertExists()
        compose.onNodeWithText("收藏失败 (网络异常)").assertExists()

        val dispatchedActions = mutableListOf<String>()
        val commands = io.github.huleixin.tingyu.minimal.BridgeMinimalCommands(
            sender = io.github.huleixin.tingyu.minimal.MinimalCommandSender { action, _ ->
                dispatchedActions.add(action)
                true
            },
            availability = { true },
        )
        val state = io.github.huleixin.tingyu.minimal.immersive.MeloXPlaybackUiState(
            playback = io.github.huleixin.tingyu.minimal.MinimalPlayback(),
            lyrics = null,
            lyricsLoading = false,
            artworkBitmap = null,
            seek = {},
            controls = io.github.huleixin.tingyu.minimal.MinimalControls(liked = false, likeDisabled = true),
            commands = commands,
        )
        state.like()
        assertEquals(listOf(io.github.huleixin.tingyu.minimal.MinimalActions.LIKE), dispatchedActions)
    }
}
