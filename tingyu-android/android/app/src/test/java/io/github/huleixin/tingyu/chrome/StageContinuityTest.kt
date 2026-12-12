package io.github.huleixin.tingyu.chrome
import org.junit.Assert.*
import org.junit.Test

class StageContinuityTest {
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
