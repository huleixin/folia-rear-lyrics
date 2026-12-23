package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34],qualifiers="w393dp-h852dp-mdpi")
class PlayerSettingsMotionTest {
    private val ui=createAndroidComposeRule<ComponentActivity>()
    @get:Rule val rules=releaseComposeHost(ui)

    @Test fun firstRevealMidpointAndReversalKeepParentBehindTheChild() {
        val cache=NativeShellCache(ui.activity)
        val source=cache.page("home",393f,852f,0f)
        val child=cache.page("settings",393f,852f,0f).copy(key="settings:document:options:playback")
        var open by mutableStateOf(false)
        lateinit var clock:State<Float>
        ui.mainClock.autoAdvance=false
        ui.setContent {
            val motion=rememberSettingsRouteMotion(if(open) child else source,null,false,!open)
            val coverage=motion.stageCoverage(true,false)
            clock=coverage
            Box(Modifier.size(320.dp)) {
                Box(Modifier.size(320.dp).stageSettingsParent(coverage).testTag("player"))
                Box(Modifier.size(320.dp).playerSettingsChild(coverage).testTag("settings"))
            }
        }
        fun x(tag:String)=ui.onNodeWithTag(tag).fetchSemanticsNode().positionInRoot.x
        fun move(ms:Long) { repeat((ms/16).toInt()) { ui.mainClock.advanceTimeByFrame();ui.waitForIdle() } }
        fun assertOverlap() {
            val edge=x("settings")
            assertTrue("child edge $edge coverage=${clock.value}",edge>0f && edge<320f)
            assertEquals(320f*(1f-clock.value),edge,1f)
            assertTrue(x("player")<=0f && x("player")+320f>=edge)
        }
        move(32)
        assertEquals(320f,x("settings"),.1f)
        ui.runOnIdle {open=true};move(144);assertOverlap()
        move(600);assertEquals(0f,x("settings"),.1f)
        ui.runOnIdle {open=false};move(80);assertOverlap()
        ui.runOnIdle {open=true};move(112);assertOverlap()
        ui.runOnIdle {open=false};move(720)
        assertEquals(320f,x("settings"),.1f)
        assertEquals(0f,x("player"),.1f)
    }
}
