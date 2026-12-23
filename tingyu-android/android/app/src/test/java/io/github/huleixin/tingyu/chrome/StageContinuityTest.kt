package io.github.huleixin.tingyu.chrome
import org.junit.Assert.*
import org.junit.Test

class StageContinuityTest {
    @Test fun webStageSettingsCannotRevealTheCoverWhenShellRouteChanges() {
        val live = object : androidx.compose.runtime.State<Float> { override val value = .2f }
        assertSame(live, settingsDetourContinuity(false, true, live))
        assertNull(settingsDetourContinuity(false, false, live))
        for (detour in listOf(true, false, true)) {
            val coverage = settingsDetourContinuity(true, detour, live)
            assertNotNull(coverage)
            assertEquals(0f, sourceInk(coverage!!.value), 0f)
        }
    }
    @Test fun directEntryAndInterruptedBackHaveOnlyOneHandoff() {
        for (peak in listOf(.05f, .14f, .55f, .86f, 1f)) {
            var last = 0f
            var arrivals = 0
            for (step in 0..200) {
                val p = peak * (if (step <= 100) step else 200 - step) / 100f
                val alpha = directMiniOpacity(p)
                assertEquals(0f, alpha * stageControls(p), 0f)
                assertEquals(0f, alpha * stageInk(p), 0f)
                if (step > 100) {
                    assertTrue(alpha >= last)
                    if (last == 0f && alpha > 0f) arrivals++
                }
                last = alpha
            }
            assertEquals(if (peak >= .12f) 1 else 0, arrivals)
            assertEquals(1f, last, 0f)
        }
    }

    @Test fun onlyAVisibleMeasuredLyricThumbnailCanMove() {
        fun bounds(w:Float,h:Float=w)=androidx.compose.ui.geometry.Rect(20f,40f,20f+w,40f+h)
        assertTrue(canPairStageCover(bounds(92f),92,2f))
        assertFalse(canPairStageCover(bounds(92f,82f),92,2f))
        assertFalse(canPairStageCover(bounds(0f),92,2f))
        assertFalse(canPairStageCover(bounds(610f),610,2f))
    }
    @Test fun foregroundNeverDuplicatesOrLeavesBoundsOnReversal() {
        for(i in -20..120){
            val p=i/100f
            assertEquals(0f,sourceInk(p)*stageInk(p))
            assertTrue(stageControls(p) in 0f..1f)
            assertTrue(stageInk(p) in 0f..1f)
            assertTrue(sourceInk(p) in 0f..1f)
        }
        assertEquals(1f,sourceInk(0f))
        assertEquals(1f,stageInk(1f),.0001f)
        assertEquals(1f,stageControls(1f),.0001f)
    }
}
