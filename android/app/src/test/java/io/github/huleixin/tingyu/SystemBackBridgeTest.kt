package io.github.huleixin.tingyu

import android.window.BackEvent
import android.window.OnBackAnimationCallback
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration

// SystemBackBridgeTest.kt: exercise the platform adapter plus competing legacy Activity entries.
@RunWith(RobolectricTestRunner::class)
class SystemBackBridgeTest {
    @Test @Config(sdk=[34]) fun holdAndCancelRejectLegacyKeysAndSystemCommitPopsExactlyOnce() {
        val controller = Robolectric.buildActivity(ComponentActivity::class.java).setup()
        val activity = controller.get()
        var pops = 0
        activity.onBackPressedDispatcher.addCallback(activity,object:OnBackPressedCallback(true) {
            override fun handleOnBackPressed() { pops++ }
        })
        val bridge = SystemBackBridge(activity)
        val system = bridge.platformCallbackForTest() as OnBackAnimationCallback
        bridge.legacyKeyDown(); bridge.legacyKeyUp(false); bridge.legacyBackPressed()
        assertEquals(0,pops) // A modern compatibility key cannot commit before onBackStarted either.
        system.onBackStarted(BackEvent(0f,100f,0f,BackEvent.EDGE_LEFT))
        system.onBackProgressed(BackEvent(250f,100f,1f,BackEvent.EDGE_LEFT))
        bridge.legacyKeyDown(); bridge.legacyKeyUp(false); bridge.legacyBackPressed()
        ShadowSystemClock.advanceBy(Duration.ofSeconds(60))
        assertEquals(0,pops)
        system.onBackCancelled()
        bridge.legacyKeyUp(false); bridge.legacyBackPressed()
        assertEquals(0,pops)
        repeat(2) {
            system.onBackStarted(BackEvent(0f,100f,0f,BackEvent.EDGE_LEFT))
            system.onBackProgressed(BackEvent(200f,100f,.8f,BackEvent.EDGE_LEFT))
            assertEquals(it,pops)
            system.onBackInvoked()
            bridge.legacyKeyUp(false); bridge.legacyBackPressed()
            assertEquals(it+1,pops)
        }
        controller.pause().stop().destroy()
    }

    @Test @Config(sdk=[28]) fun legacyKeysCommitOnlyOnUncancelledRelease() {
        val controller=Robolectric.buildActivity(ComponentActivity::class.java).setup()
        var pops=0
        controller.get().onBackPressedDispatcher.addCallback(object:OnBackPressedCallback(true) {
            override fun handleOnBackPressed() { pops++ }
        })
        val bridge=SystemBackBridge(controller.get())
        bridge.legacyKeyDown(); assertEquals(0,pops)
        bridge.legacyKeyUp(true); assertEquals(0,pops)
        bridge.legacyKeyDown(); bridge.legacyKeyUp(false); assertEquals(1,pops)
        controller.pause().stop().destroy()
    }

    @Test @Config(sdk=[33]) fun systemCommitWithoutPreviewHandlesThreeButtonNavigationOnce() {
        val controller=Robolectric.buildActivity(ComponentActivity::class.java).setup()
        var pops=0
        controller.get().onBackPressedDispatcher.addCallback(object:OnBackPressedCallback(true) {
            override fun handleOnBackPressed() { pops++ }
        })
        val bridge=SystemBackBridge(controller.get())
        bridge.legacyKeyDown(); bridge.legacyKeyUp(false); bridge.legacyBackPressed()
        assertEquals(0,pops)
        bridge.platformCallbackForTest()!!.onBackInvoked()
        bridge.legacyKeyUp(false); bridge.legacyBackPressed()
        assertEquals(1,pops)
        controller.pause().stop().destroy()
    }
}
