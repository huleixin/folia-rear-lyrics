package io.github.huleixin.tingyu.minimal.immersive

import io.github.huleixin.tingyu.minimal.PlayerPanelState
import androidx.activity.ComponentActivity
import android.graphics.Bitmap
import android.graphics.Canvas
import java.io.File
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.onGloballyPositioned
import io.github.huleixin.tingyu.chrome.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import io.github.huleixin.tingyu.chrome.LocalLiquidReduced
import io.github.huleixin.tingyu.minimal.*
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

// Actual Compose surface smoke test; fixture data tests routing, not upstream visual fidelity.
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "w407dp-h885dp-480dpi")
class ImmersivePlayerSurfaceTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
    private fun visible(matcher: SemanticsMatcher): SemanticsNodeInteraction {
        val nodes = compose.onAllNodes(matcher)
        return nodes.fetchSemanticsNodes().indices.map { nodes[it] }.first { it.isDisplayed() }
    }
    private fun capture(name: String) {
        compose.runOnIdle {
            val view = compose.activity.window.decorView
            val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(bitmap))
            val file = File("build/reports/immersive-surface/$name.png")
            file.parentFile!!.mkdirs()
            file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            bitmap.recycle()
        }
    }
    private fun assertArtworkBelowActions() {
        val artwork = compose.onNodeWithTag("immersive-artwork").fetchSemanticsNode().boundsInRoot
        val collapse = visible(hasContentDescription("收起播放器")).fetchSemanticsNode().boundsInRoot
        assertTrue("Artwork overlaps collapse action: $artwork / $collapse", artwork.top >= collapse.bottom - 1f)
    }

    @Test fun coverLyricsQueueAndStageUseTheExistingCommandBridge() = exerciseSurface("portrait")

    @Test
    @Config(sdk = [34], qualifiers = "w885dp-h407dp-480dpi")
    fun landscapeCoverLyricsQueueKeepActionsClear() = exerciseSurface("landscape")

    @Test
    @Config(sdk = [34], qualifiers = "w700dp-h290dp-land-420dpi")
    fun shortLandscapeLeavesRoomForVolumeAndUntimedLyrics() = exerciseSurface("short-landscape")

    @Test fun actualHostDragHoldsReversesAndReturnsWithoutPlaybackCommands(){
        lateinit var panel: PlayerPanelState
        val actions=mutableListOf<String>()
        val commands=BridgeMinimalCommands(MinimalCommandSender{action,_->actions+=action;true}){true}
        val state=MinimalPlayerState(playback=MinimalPlayback(track=MinimalTrack(key="drag",title="Drag",durationMs=180000),source=MinimalClockSource.BRIDGE,epoch="drag"))
        compose.mainClock.autoAdvance=false
        compose.setContent{
            val scope=rememberCoroutineScope()
            panel=remember{PlayerPanelState(scope).apply{adopt(1f)}}
            val motion=remember{ImmersivePlayerMotion(Rect(10f,2400f,1200f,2600f),Rect(30f,2420f,110f,2500f),mutableStateOf(1f),NativeStageExit(),mutableStateOf(0f),false,panel)}
            CompositionLocalProvider(LocalLiquidReduced provides true,LocalImmersiveMorph provides motion){
                ImmersivePlayerHost(state,MinimalArtwork(),commands,MinimalQueue(),true,0,{},{},{},{},Modifier.fillMaxSize())
            }
        }
        compose.mainClock.advanceTimeBy(1600)
        val art=compose.onNodeWithTag("immersive-artwork")
        art.performTouchInput{down(center);moveBy(Offset(0f,80f))}
        val caught=compose.runOnIdle{assertTrue(panel.dragging);panel.progress}
        compose.mainClock.advanceTimeBy(400)
        compose.runOnIdle{assertEquals(caught,panel.progress,0f)}
        art.performTouchInput{advanceEventTime(300);moveBy(Offset(0f,120f))}
        val lower=compose.runOnIdle{panel.progress}
        assertTrue(lower<caught)
        art.performTouchInput{advanceEventTime(300);moveBy(Offset(0f,-120f));advanceEventTime(300);up()}
        compose.mainClock.advanceTimeBy(1600)
        compose.runOnIdle{assertEquals(1f,panel.progress,0f);assertFalse(panel.collapsePending)}
        assertTrue(actions.isEmpty())
    }

    @Test fun nativeTopInsetKeepsCollapseControlClearOfStatusBar(){
        val state=MinimalPlayerState(playback=MinimalPlayback(track=MinimalTrack(key="inset",title="Inset"),source=MinimalClockSource.BRIDGE,epoch="inset"))
        val commands=BridgeMinimalCommands(MinimalCommandSender{_,_->true}){true}
        compose.setContent {
            CompositionLocalProvider(LocalLiquidReduced provides true) {
                ImmersivePlayerHost(state, MinimalArtwork(), commands, MinimalQueue(), true, 0,
                    {}, {}, {}, {}, Modifier.fillMaxSize(), safeTop = 40f)
            }
        }
        compose.waitForIdle()
        val collapse=compose.onNodeWithContentDescription("收起播放器")
        val root=compose.onRoot().fetchSemanticsNode().boundsInRoot
        val bounds=collapse.fetchSemanticsNode().boundsInRoot
        assertTrue("collapse top=${bounds.top} root=${root.top}", bounds.top >= root.top + 40f)
    }

    @Test fun movingCoverSurvivesExitInteractionShutdown() {
        val entry = mutableStateOf(1f)
        val leaving = mutableStateOf(0f)
        val interaction = mutableStateOf(true)
        val exit = NativeStageExit()
        val motion = ImmersivePlayerMotion(Rect(10f,1700f,930f,1820f), Rect(30f,1720f,110f,1800f), entry,exit,leaving,false)
        val anchor = PlayerArtworkAnchor()
        val bitmap = Bitmap.createBitmap(64,64,Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.MAGENTA) }
        val state = MinimalPlayerState(playback = MinimalPlayback(track=MinimalTrack(key="motion",title="Motion",durationMs=180000),playing=true,source=MinimalClockSource.BRIDGE,epoch="motion"))
        val commands = BridgeMinimalCommands(MinimalCommandSender { _, _ -> true }) { true }
        compose.mainClock.autoAdvance = false
        compose.setContent {
            val enabled by interaction
            CompositionLocalProvider(LocalLiquidReduced provides true, LocalImmersiveMorph provides motion, LocalPlayerArtworkAnchor provides anchor) {
                Box(Modifier.fillMaxSize().onGloballyPositioned { anchor.canvas(it) }) {
                    ImmersivePlayerHost(state,MinimalArtwork(songKey="motion",bitmap=bitmap),commands,MinimalQueue(),enabled,0,{},{},{},{},Modifier.fillMaxSize())
                }
            }
        }
        compose.mainClock.advanceTimeBy(1600)
        val target = compose.runOnIdle { anchor.bounds!! }
        fun assertFrame(name:String) {
            compose.mainClock.advanceTimeBy(32)
            compose.runOnIdle {
                val view=compose.activity.window.decorView
                val frame=Bitmap.createBitmap(view.width,view.height,Bitmap.Config.ARGB_8888)
                view.draw(Canvas(frame))
                var left=frame.width; var top=frame.height;var right=0;var bottom=0
                val pixels=IntArray(frame.width*frame.height);frame.getPixels(pixels,0,frame.width,0,0,frame.width,frame.height)
                pixels.forEachIndexed { i,c -> if(android.graphics.Color.red(c)>248 && android.graphics.Color.blue(c)>248 && android.graphics.Color.green(c)<8) {
                    val x=i%frame.width;val y=i/frame.width;left=minOf(left,x);right=maxOf(right,x);top=minOf(top,y);bottom=maxOf(bottom,y)
                } }
                val file=File("build/reports/immersive-surface/$name.png");file.parentFile!!.mkdirs();file.outputStream().use { frame.compress(Bitmap.CompressFormat.PNG,100,it) };frame.recycle()
                val expected=motion.coverBounds(target)
                assertTrue("Cover disappeared in $name",right>left && bottom>top)
                assertEquals("Cover center X in $name",expected.center.x,(left+right)/2f,12f)
                assertEquals("Cover center Y in $name",expected.center.y,(top+bottom)/2f,12f)
                assertEquals("Cover width in $name",expected.width,(right-left).toFloat(),16f)
            }
        }
        compose.runOnIdle { entry.value=.12f }; assertFrame("entry-near-mini")
        compose.runOnIdle { entry.value=.2f }; assertFrame("entry-mid")
        compose.runOnIdle { entry.value=1f }; assertFrame("entry-finished")
        compose.runOnIdle { entry.value=.7f }; assertFrame("drag-mid")
        compose.runOnIdle { entry.value=1f }; assertFrame("drag-canceled")
        compose.runOnIdle { exit.begin(null,true) {}; interaction.value=false; leaving.value=.3f }; assertFrame("exit-inactive-mid")
        compose.runOnIdle { leaving.value=.65f }; assertFrame("exit-inactive-tail")
    }

    // Exercise real resident layers and command routing at both aspect ratios.
    private fun exerciseSurface(orientation: String) {
        val actions = mutableListOf<String>()
        val commands = BridgeMinimalCommands(MinimalCommandSender { action, _ -> actions.add(action); true }) { true }
        val state = MinimalPlayerState(
            playback = MinimalPlayback(track = MinimalTrack(key="song", title="Surface song", artist="Surface artist", durationMs=180000),
                source=MinimalClockSource.BRIDGE, epoch="epoch"),
            lyrics = MinimalLyrics(songKey="song", epoch="epoch", status=MinimalLyricsStatus.READY,
                lines=listOf(MinimalLyricLine(0.0, 10.0, "Surface lyrics"))))
        val queue = MinimalQueue(version=1, currentIndex=0, currentKey="song", total=1,
            items=listOf(MinimalQueueItem("song#0", "song", "Queue fixture", "Surface artist")))
        compose.mainClock.autoAdvance = false
        compose.setContent {
            CompositionLocalProvider(LocalLiquidReduced provides true) {
                ImmersivePlayerHost(state, MinimalArtwork(), commands, queue, true, 0, {}, {}, {}, {},
                    modifier=Modifier.fillMaxSize())
            }
        }
        compose.mainClock.advanceTimeBy(1500)
        visible(hasText("Surface song")).assertIsDisplayed()
        assertArtworkBelowActions()
        if (orientation != "portrait") {
            val transport = compose.onNodeWithTag("immersive-transport-row").fetchSemanticsNode().boundsInRoot
            val volume = compose.onNodeWithTag("immersive-volume-row").fetchSemanticsNode().boundsInRoot
            assertTrue("Volume must have a distinct row below transport: $transport / $volume",
                volume.top > transport.bottom && volume.height >= 20f)
        }
        capture("${orientation}-cover")
        visible(hasContentDescription("歌词舞台")).performClick()
        assertEquals(listOf(MinimalActions.OPEN_STAGE), actions)
        visible(hasContentDescription("歌词")).performClick()
        compose.mainClock.advanceTimeBy(1500)
        visible(hasContentDescription("歌词")).assertIsSelected()
        compose.onNodeWithText("Surface lyrics", useUnmergedTree = true).assertExists()
        assertArtworkBelowActions()
        if (orientation != "portrait") {
            val artist = visible(hasText("Surface artist")).fetchSemanticsNode().boundsInRoot
            val hint = visible(hasText("歌词暂无时间轴 · 可手动滚动")).fetchSemanticsNode().boundsInRoot
            assertTrue("Untimed lyrics must start below the artist: $artist / $hint", hint.top >= artist.bottom)
        }
        capture("${orientation}-lyrics")
        visible(hasContentDescription("播放队列")).performClick()
        compose.mainClock.advanceTimeBy(1500)
        compose.onNodeWithText("播放队列").assertIsDisplayed()
        visible(hasText("Queue fixture")).assertExists()
        assertArtworkBelowActions()
        capture("${orientation}-queue")
        assertFalse(actions.any { it in listOf(MinimalActions.PLAY, MinimalActions.SEEK, MinimalActions.NEXT) })
    }

    @Test
    @Config(sdk = [34], qualifiers = "w1280dp-h800dp-160dpi")
    fun queueKeepsHostCommandsAvailableWhenTransportFramesExpire() {
        val transportEvents = mutableListOf<String>()
        val queueEvents = mutableListOf<String>()
        val transport = BridgeMinimalCommands(MinimalCommandSender { action, _ -> transportEvents += action; true }) { false }
        val queueCommands = BridgeMinimalCommands(MinimalCommandSender { action, _ -> queueEvents += action; true }) { true }
        val queue = MinimalQueue(version = 1, currentIndex = 0, currentKey = "q", mode = "off", total = 1,
            items = listOf(MinimalQueueItem("q#0", "q", "Queue command fixture", "Artist")))
        compose.mainClock.autoAdvance = false
        compose.setContent {
            CompositionLocalProvider(LocalLiquidReduced provides true, LocalPadWindow provides PadWindow(1280f, 800f)) {
                ImmersivePlayerHost(MinimalPlayerState(), MinimalArtwork(), transport, queue, true, 0, {}, {}, {}, {},
                    Modifier.fillMaxSize(), initialPage = io.github.huleixin.tingyu.minimal.immersive.port.MeloXNowPlayingPage.Queue,
                    queueCommands = queueCommands)
            }
        }
        compose.mainClock.advanceTimeBy(1500)
        val mode = visible(hasContentDescription("播放模式：顺序播放，点击切换"))
        val locate = visible(hasContentDescription("定位当前歌曲"))
        val title = compose.onNodeWithText("播放队列").fetchSemanticsNode().boundsInRoot
        val modeBounds = mode.fetchSemanticsNode().boundsInRoot
        val locateBounds = locate.fetchSemanticsNode().boundsInRoot
        assertTrue(title.right <= modeBounds.left)
        assertTrue(modeBounds.right <= locateBounds.left)
        assertTrue(modeBounds.width < 220f)
        assertTrue(modeBounds.height >= 48f && locateBounds.height >= 48f)
        mode.assertIsEnabled().performClick()
        locate.assertIsEnabled().performClick()
        compose.onNode(hasClickAction() and hasAnyDescendant(hasText("Queue command fixture")) and
            hasAnyDescendant(hasContentDescription("长按调整播放顺序")), useUnmergedTree = true)
            .assertIsEnabled().performSemanticsAction(androidx.compose.ui.semantics.SemanticsActions.OnClick) { it() }
        assertTrue("Queue events: $queueEvents", queueEvents.containsAll(listOf(MinimalActions.QUEUE_OPEN, MinimalActions.PLAYBACK_MODE, MinimalActions.QUEUE_PLAY)))
        assertTrue(transportEvents.isEmpty())
    }

    @Test
    @Config(sdk = [34], qualifiers = "w1280dp-h800dp-160dpi")
    fun tabletQueueHeaderButtonsRemainClickableDuringPageTransition() {
        val queueEvents = mutableListOf<String>()
        val queueCommands = BridgeMinimalCommands(MinimalCommandSender { action, _ -> queueEvents += action; true }) { true }
        val state = MinimalPlayerState(
            lyrics = MinimalLyrics(
                songKey = "q",
                epoch = "transition",
                status = MinimalLyricsStatus.READY,
                lines = listOf(MinimalLyricLine(0.0, 10.0, "Transition lyrics")),
            ),
        )
        val queue = MinimalQueue(
            version = 1,
            currentIndex = 0,
            currentKey = "q",
            mode = "off",
            total = 1,
            items = listOf(MinimalQueueItem("q#0", "q", "Transition queue fixture", "Artist")),
        )
        compose.mainClock.autoAdvance = false
        compose.setContent {
            CompositionLocalProvider(LocalLiquidReduced provides true, LocalPadWindow provides PadWindow(1280f, 800f)) {
                ImmersivePlayerHost(
                    state,
                    MinimalArtwork(),
                    queueCommands,
                    queue,
                    true,
                    0,
                    {},
                    {},
                    {},
                    {},
                    Modifier.fillMaxSize(),
                    initialPage = io.github.huleixin.tingyu.minimal.immersive.port.MeloXNowPlayingPage.Lyrics,
                )
            }
        }
        compose.mainClock.advanceTimeBy(1500)
        visible(hasContentDescription("播放队列")).performClick()
        compose.mainClock.advanceTimeBy(40)

        val mode = visible(hasContentDescription("播放模式：顺序播放，点击切换"))
        val locate = visible(hasContentDescription("定位当前歌曲"))
        val root = compose.onRoot()
        root.performTouchInput { click(mode.fetchSemanticsNode().boundsInRoot.center) }
        root.performTouchInput { click(locate.fetchSemanticsNode().boundsInRoot.center) }

        assertTrue("Queue events: $queueEvents", queueEvents.contains(MinimalActions.PLAYBACK_MODE))
        assertTrue("Queue events: $queueEvents", queueEvents.contains(MinimalActions.QUEUE_OPEN))
    }

    @Test
    fun tabletLandscapeMetricsAdaptProportionallyForSmallAndLargeTablets() {
        val small8Inch = io.github.huleixin.tingyu.minimal.immersive.port.meloXTabletLandscapeMetrics(813.dp, 465.dp)
        val compact800 = io.github.huleixin.tingyu.minimal.immersive.port.meloXTabletLandscapeMetrics(760.dp, 416.dp)
        val medium9Inch = io.github.huleixin.tingyu.minimal.immersive.port.meloXTabletLandscapeMetrics(920.dp, 532.dp)
        val large12Inch = io.github.huleixin.tingyu.minimal.immersive.port.meloXTabletLandscapeMetrics(1240.dp, 732.dp)

        // Small 8" tablet must get a much larger cover than old 120dp floor and wide controls.
        assertTrue("Expected cover > 155dp on 813x465, got ${small8Inch.artworkSize}", small8Inch.artworkSize > 155.dp)
        assertTrue("Expected wide controls >= 285dp on 813x465, got ${small8Inch.controlsWidth}", small8Inch.controlsWidth >= 285.dp)
        assertTrue("Total stack must fit within 465dp height", small8Inch.artworkSize + small8Inch.gap + small8Inch.controlsBlockHeight <= 465.dp)
        assertTrue("Total stack must fit within 416dp height", compact800.artworkSize + compact800.gap + compact800.controlsBlockHeight <= 416.dp)
        assertTrue("Small tablet lyric multiplier should scale down relative to large tablet", small8Inch.lyricFontMultiplier < large12Inch.lyricFontMultiplier)

        // Medium tablet scales smoothly.
        assertTrue(medium9Inch.artworkSize > small8Inch.artworkSize)
        assertTrue(medium9Inch.lyricFontMultiplier > small8Inch.lyricFontMultiplier)

        // Large tablet keeps default 1.10f multiplier and full 351dp controls block.
        assertEquals(1.10f, large12Inch.lyricFontMultiplier, 0.001f)
        assertEquals(351f, large12Inch.controlsBlockHeight.value, 0.01f)
        assertEquals(large12Inch.artworkSize.value, large12Inch.controlsWidth.value, 0.5f)
    }

    @Test
    @Config(sdk = [34], qualifiers = "w853dp-h533dp-160dpi")
    fun smallTabletTwoPaneExpandsCoverAndControlsWithoutClippingOrOverSqueeze() {
        val commands = BridgeMinimalCommands(MinimalCommandSender { _, _ -> true }) { true }
        val state = MinimalPlayerState(
            playback = MinimalPlayback(
                track = MinimalTrack(
                    key = "small-tab",
                    title = "晚风中的星光与海岸线",
                    artist = "Connie Talbot & Featured Ensemble",
                    durationMs = 202_000L,
                ),
                source = MinimalClockSource.BRIDGE,
                epoch = "small-tab",
            ),
            lyrics = MinimalLyrics(
                songKey = "small-tab",
                epoch = "small-tab",
                status = MinimalLyricsStatus.READY,
                lines = listOf(
                    MinimalLyricLine(0.0, 5.0, "并不值得 让你选择放弃"),
                    MinimalLyricLine(5.0, 10.0, "听完这首歌就早点睡"),
                ),
            ),
        )
        val queue = MinimalQueue(
            version = 1,
            currentIndex = 0,
            currentKey = "small-tab",
            total = 1,
            items = listOf(MinimalQueueItem("small-tab#0", "small-tab", "晚风中的星光与海岸线", "Connie Talbot")),
        )
        compose.mainClock.autoAdvance = false
        compose.setContent {
            CompositionLocalProvider(LocalLiquidReduced provides true, LocalPadWindow provides PadWindow(853f, 533f)) {
                ImmersivePlayerHost(
                    state,
                    MinimalArtwork(),
                    commands,
                    queue,
                    true,
                    0,
                    {},
                    {},
                    {},
                    {},
                    Modifier.fillMaxSize(),
                    initialPage = io.github.huleixin.tingyu.minimal.immersive.port.MeloXNowPlayingPage.Lyrics,
                    safeTop = 24f,
                )
            }
        }
        compose.mainClock.advanceTimeBy(1500)

        val artworkBounds = compose.onNodeWithTag("immersive-artwork").fetchSemanticsNode().boundsInRoot
        val artistBounds = compose.onNodeWithText("Connie Talbot & Featured Ensemble").fetchSemanticsNode().boundsInRoot
        val favBounds = visible(hasContentDescription("收藏") and hasClickAction()).fetchSemanticsNode().boundsInRoot
        val lyricsTab = visible(hasContentDescription("歌词")).fetchSemanticsNode().boundsInRoot
        val stageTab = visible(hasContentDescription("歌词舞台")).fetchSemanticsNode().boundsInRoot
        val queueTab = visible(hasContentDescription("播放队列")).fetchSemanticsNode().boundsInRoot

        assertTrue("Artwork collapsed to ${artworkBounds.width}px; expected > 155dp", artworkBounds.width > 155f)
        assertTrue("Artist width ${artistBounds.width}px too narrow", artistBounds.width > 160f)
        assertTrue("Favorite button overlapped artist: fav=${favBounds.left} artist=${artistBounds.right}", favBounds.left >= artistBounds.right)
        assertTrue("Selector tabs clipped or misordered: lyrics=${lyricsTab.right}, stage=${stageTab.left}..${stageTab.right}, queue=${queueTab.left}",
            lyricsTab.right <= stageTab.left && stageTab.right <= queueTab.left)
        assertTrue("Selector bottom ${queueTab.bottom} overflowed 533dp viewport", queueTab.bottom <= 533f)
        capture("small-tablet-853x533")
    }
}
