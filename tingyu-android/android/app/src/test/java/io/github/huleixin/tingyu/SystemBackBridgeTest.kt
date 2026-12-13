package io.github.huleixin.tingyu

import android.os.Looper
import android.os.SystemClock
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
import org.robolectric.Shadows.shadowOf
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
class SystemBackBridgeTest {
    private fun idle(ms: Long = 40L) { shadowOf(Looper.getMainLooper()).idleFor(ms, TimeUnit.MILLISECONDS) }
    private fun key(bridge: SystemBackBridge, cancelled:Boolean=false):Long {
        val down=SystemClock.uptimeMillis()
        bridge.legacyKeyDown(down,down)
        idle(1)
        bridge.legacyKeyUp(down,SystemClock.uptimeMillis(),cancelled)
        return down
    }
    private fun startGesture(system: OnBackAnimationCallback){
        system.onBackStarted(BackEvent(0f,100f,0f,BackEvent.EDGE_LEFT))
        system.onBackProgressed(BackEvent(200f,100f,.8f,BackEvent.EDGE_LEFT))
    }
    @Test @Config(sdk=[34]) fun holdAndCancelRejectLegacyPartnersAndCommitPopsExactlyOnce() {
        val controller=Robolectric.buildActivity(ComponentActivity::class.java).setup()
        val activity=controller.get();var pops=0
        activity.onBackPressedDispatcher.addCallback(activity,object:OnBackPressedCallback(true){override fun handleOnBackPressed(){pops++}})
        val bridge=SystemBackBridge(activity)
        val system=bridge.platformCallbackForTest() as OnBackAnimationCallback
        startGesture(system)
        val down=SystemClock.uptimeMillis();bridge.legacyKeyDown(down,down)
        bridge.legacyBackPressed()
        idle(60_000)
        assertEquals(0,pops)
        system.onBackCancelled()
        bridge.legacyKeyUp(down,SystemClock.uptimeMillis(),false)
        bridge.legacyBackPressed()
        idle()
        assertEquals(0,pops)
        repeat(2){
            startGesture(system)
            val press=key(bridge)
            bridge.legacyBackPressed()
            assertEquals(it,pops)
            system.onBackInvoked()
            bridge.legacyKeyUp(press,SystemClock.uptimeMillis(),false)
            bridge.legacyBackPressed()
            idle()
            assertEquals(it+1,pops)
        }
        controller.pause().stop().destroy()
    }

    @Test @Config(sdk=[28]) fun pre33KeysCommitOnlyOnUncancelledRelease() {
        val controller=Robolectric.buildActivity(ComponentActivity::class.java).setup();var pops=0
        controller.get().onBackPressedDispatcher.addCallback(object:OnBackPressedCallback(true){override fun handleOnBackPressed(){pops++}})
        val bridge=SystemBackBridge(controller.get())
        val t=SystemClock.uptimeMillis();bridge.legacyKeyDown(t,t);assertEquals(0,pops)
        bridge.legacyKeyUp(t,t,true);assertEquals(0,pops)
        idle(1);key(bridge);assertEquals(1,pops)
        bridge.legacyBackPressed();assertEquals(1,pops)
        idle(1);key(bridge);assertEquals(2,pops)
        controller.pause().stop().destroy()
    }

    @Test @Config(sdk=[33,34,35]) fun legacyOnlyBackOnModernSdkActuallyCommits() {
        val controller=Robolectric.buildActivity(ComponentActivity::class.java).setup();var pops=0
        controller.get().onBackPressedDispatcher.addCallback(object:OnBackPressedCallback(true){override fun handleOnBackPressed(){pops++}})
        val bridge=SystemBackBridge(controller.get())
        key(bridge);assertEquals(0,pops);idle();assertEquals(1,pops)
        key(bridge,true);idle();assertEquals(1,pops)
        // OEMs may deliver only an UP event; it still has a physical key identity.
        val down=SystemClock.uptimeMillis();bridge.legacyKeyUp(down,down,false);idle()
        assertEquals(2,pops)
        controller.pause().stop().destroy()
    }

    @Test @Config(sdk=[33,34,35]) fun pairedModernBeforeOrAfterKeyReleaseNeverPopsTwice() {
        val controller=Robolectric.buildActivity(ComponentActivity::class.java).setup();var pops=0
        controller.get().onBackPressedDispatcher.addCallback(object:OnBackPressedCallback(true){override fun handleOnBackPressed(){pops++}})
        val bridge=SystemBackBridge(controller.get());val system=bridge.platformCallbackForTest()!!
        val first=SystemClock.uptimeMillis()
        bridge.legacyKeyDown(first,first)
        system.onBackInvoked()
        bridge.legacyKeyUp(first,SystemClock.uptimeMillis(),false)
        bridge.legacyBackPressed()
        idle();assertEquals(1,pops)
        key(bridge);system.onBackInvoked();bridge.legacyBackPressed()
        idle();assertEquals(2,pops)
        // Modern callback first, a late compatibility key's actual down time predates it.
        val beganBefore=SystemClock.uptimeMillis();idle(1)
        system.onBackInvoked()
        bridge.legacyKeyDown(beganBefore,SystemClock.uptimeMillis())
        bridge.legacyKeyUp(beganBefore,SystemClock.uptimeMillis(),false)
        bridge.legacyBackPressed()
        idle();assertEquals(3,pops)
        controller.pause().stop().destroy()
    }

    @Test @Config(sdk=[33,34,35]) fun rapidDistinctLegacyAndModernRequestsAreNeverGlobalDebounced() {
        val controller=Robolectric.buildActivity(ComponentActivity::class.java).setup();var pops=0
        controller.get().onBackPressedDispatcher.addCallback(object:OnBackPressedCallback(true){override fun handleOnBackPressed(){pops++}})
        val bridge=SystemBackBridge(controller.get());val system=bridge.platformCallbackForTest()!!
        repeat(5){key(bridge)}
        idle();assertEquals(5,pops)
        idle(121)
        repeat(5){system.onBackInvoked()}
        assertEquals(10,pops)
        idle(1)
        // Bare Activity callbacks in their own right must work, including rapid repetitions.
        bridge.legacyBackPressed();bridge.legacyBackPressed();idle();assertEquals(12,pops)
        controller.pause().stop().destroy()
    }

    @Test @Config(sdk=[34]) fun newPredictiveGestureAfterPendingLegacyIsASeparateActionAndLifecycleCancelsPending() {
        val controller=Robolectric.buildActivity(ComponentActivity::class.java).setup();var pops=0
        controller.get().onBackPressedDispatcher.addCallback(object:OnBackPressedCallback(true){override fun handleOnBackPressed(){pops++}})
        val bridge=SystemBackBridge(controller.get());val system=bridge.platformCallbackForTest() as OnBackAnimationCallback
        key(bridge)
        startGesture(system)
        assertEquals(1,pops)
        system.onBackInvoked();assertEquals(2,pops)
        idle(1);key(bridge)
        controller.pause().stop()
        idle();assertEquals(2,pops)
        controller.restart().start().resume()
        idle(1);key(bridge);idle()
        assertEquals(3,pops)
        controller.pause().stop().destroy()
    }

    @Test @Config(sdk=[34]) fun sameDispatcherKeepsModalPlayerStageThenRootPriority() {
        val controller=Robolectric.buildActivity(ComponentActivity::class.java).setup();val activity=controller.get()
        val handled=mutableListOf<String>()
        activity.onBackPressedDispatcher.addCallback(activity,object:OnBackPressedCallback(true){override fun handleOnBackPressed(){handled+="root-background"}})
        for(layer in listOf("page","stage","player","modal")){
            activity.onBackPressedDispatcher.addCallback(activity,object:OnBackPressedCallback(true){
                override fun handleOnBackPressed(){handled+=layer;isEnabled=false}
            })
        }
        val bridge=SystemBackBridge(activity);val system=bridge.platformCallbackForTest() as OnBackAnimationCallback
        key(bridge);idle();startGesture(system);system.onBackCancelled()
        idle();startGesture(system);system.onBackInvoked()
        idle(1);key(bridge);idle();startGesture(system);system.onBackInvoked()
        idle(1);key(bridge);idle()
        assertEquals(listOf("modal","player","stage","page","root-background"),handled)
        controller.pause().stop().destroy()
    }

    @Test @Config(sdk=[33]) fun legacyBareCallbacksAndIndependentModernConfirmationsShareNoCooldown() {
        val c=Robolectric.buildActivity(ComponentActivity::class.java).setup();var pops=0
        c.get().onBackPressedDispatcher.addCallback(object:OnBackPressedCallback(true){override fun handleOnBackPressed(){pops++}})
        val b=SystemBackBridge(c.get());val modern=b.platformCallbackForTest()!!
        b.legacyBackPressed();idle();assertEquals(1,pops)
        b.legacyBackPressed();modern.onBackInvoked();idle();assertEquals(2,pops)
        modern.onBackInvoked();b.legacyBackPressed();idle();assertEquals(3,pops)
        key(b);idle();assertEquals(4,pops)
        modern.onBackInvoked();assertEquals(5,pops) // fallback finished; a new system confirmation is independent
        modern.onBackInvoked();assertEquals(6,pops) // another system confirmation must not be swallowed
        idle(1);key(b);idle();assertEquals(7,pops)
        c.pause().stop().destroy()
    }
    @Test @Config(sdk=[35]) fun repeatedUpOnlyOemEventsWithNoDownTimestampAreDistinct() {
        val c=Robolectric.buildActivity(ComponentActivity::class.java).setup();var pops=0
        c.get().onBackPressedDispatcher.addCallback(object:OnBackPressedCallback(true){override fun handleOnBackPressed(){pops++}})
        val b=SystemBackBridge(c.get())
        repeat(3){
            idle(1)
            val release=SystemClock.uptimeMillis()
            b.legacyKeyUp(0,release,false)
            b.legacyKeyUp(0,release,false) // an identical mirrored release
        }
        idle();assertEquals(3,pops)
        c.pause().stop().destroy()
    }
}
