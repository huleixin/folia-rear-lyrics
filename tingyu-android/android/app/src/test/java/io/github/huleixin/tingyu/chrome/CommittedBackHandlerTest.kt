package io.github.huleixin.tingyu.chrome

import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

// CommittedBackHandlerTest.kt: system progress, hold, cancel, commit and overlay precedence.
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CommittedBackHandlerTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    @Test fun progressAndHoldNeverPopAndCancelledGestureKeepsPage() {
        var pops = 0
        ui.setContent { CommittedBackHandler { pops++ } }
        ui.runOnUiThread {
            val dispatcher = ui.activity.onBackPressedDispatcher
            dispatcher.dispatchOnBackStarted(BackEventCompat(0f, 100f, 0f, 0))
            listOf(.1f, .5f, 1f, .4f).forEach {
                dispatcher.dispatchOnBackProgressed(BackEventCompat(100f, 100f, it, 0))
            }
        }
        ui.mainClock.advanceTimeBy(10_000)
        ui.waitForIdle()
        assertEquals(0, pops)
        ui.runOnUiThread { ui.activity.onBackPressedDispatcher.dispatchOnBackCancelled() }
        ui.waitForIdle()
        assertEquals(0, pops)
        ui.runOnUiThread {
            ui.activity.onBackPressedDispatcher.dispatchOnBackStarted(BackEventCompat(0f, 100f, 0f, 0))
            ui.activity.onBackPressedDispatcher.onBackPressed()
        }
        ui.waitForIdle()
        assertEquals(1, pops)
    }

    @Test fun overlayConsumesOneCommitAndLegacyBackThenPopsOnePage() {
        val overlay = mutableStateOf(true)
        var pages = 0
        var dismissals = 0
        ui.setContent {
            CommittedBackHandler { pages++ }
            CommittedBackHandler(enabled = overlay.value) { dismissals++; overlay.value = false }
        }
        ui.runOnUiThread { ui.activity.onBackPressedDispatcher.onBackPressed() }
        ui.waitForIdle()
        assertEquals(1, dismissals)
        assertEquals(0, pages)
        ui.runOnUiThread { ui.activity.onBackPressedDispatcher.onBackPressed() }
        ui.waitForIdle()
        assertEquals(1, pages)
    }

    @Test fun stageProgressStaysFixedWhileGestureIsPendingAndAfterCancellation() {
        var pops = 0
        lateinit var stage: androidx.compose.runtime.State<Float>
        ui.setContent { stage = rememberPlayerDetourProgress(true, true, false, 8L, true, { pops++ }) }
        val dispatcher = ui.activity.onBackPressedDispatcher
        ui.runOnUiThread {
            dispatcher.dispatchOnBackStarted(BackEventCompat(0f, 10f, 0f, 1))
            dispatcher.dispatchOnBackProgressed(BackEventCompat(100f, 10f, .85f, 1))
        }
        ui.waitForIdle()
        assertEquals(1f, stage.value, 0f)
        ui.runOnUiThread { dispatcher.dispatchOnBackCancelled() }
        ui.waitForIdle()
        assertEquals(1f, stage.value, 0f)
        assertEquals(0, pops)
        ui.runOnUiThread { dispatcher.onBackPressed() }
        ui.waitForIdle()
        assertEquals(1, pops)
    }

    @Test fun settingsPageWaitsForConfirmationEvenAtFullProgress() {
        var pops=0
        ui.setContent { SettingsBackHandler { pops++ } }
        ui.runOnUiThread {
            val d=ui.activity.onBackPressedDispatcher
            d.dispatchOnBackStarted(BackEventCompat(0f,100f,0f,0))
            d.dispatchOnBackProgressed(BackEventCompat(200f,100f,1f,0))
        }
        ui.mainClock.advanceTimeBy(60_000);ui.waitForIdle()
        assertEquals(0,pops)
        ui.runOnUiThread{ui.activity.onBackPressedDispatcher.dispatchOnBackCancelled()}
        ui.waitForIdle();assertEquals(0,pops)
        ui.runOnUiThread{ui.activity.onBackPressedDispatcher.onBackPressed()}
        ui.waitForIdle();assertEquals(1,pops)
    }
}
