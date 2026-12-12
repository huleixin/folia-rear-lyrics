package io.github.huleixin.tingyu.chrome
import org.junit.Assert.*
import org.junit.Test

class StageContinuityTest {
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
