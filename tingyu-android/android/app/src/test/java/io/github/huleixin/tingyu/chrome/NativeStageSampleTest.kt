package io.github.huleixin.tingyu.chrome

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class NativeStageSampleTest {
    @Test fun pauseAndBackgroundDoNotAdvanceSampleOrReplayMissedFrames() {
        val clock = SampleClock()
        assertEquals(0f, clock.frame(1_000_000_000, 4f))
        assertEquals(1f, clock.frame(2_000_000_000, 4f))
        clock.suspendClock()
        assertEquals(1f, clock.frame(40_000_000_000, 4f))
        assertEquals(.25f, clock.frame(43_250_000_000, 4f))
    }

    @Test fun staleReadinessCannotExposeUnrequestedSurface() {
        val data = JSONObject().put("ready",true).put("session",39).put("duration",0)
        assertFalse(StageSample(data).ready)
        assertEquals(1f,StageSample(data).duration)
        assertTrue(StageSample(data.put("audition",true)).ready)
    }
}
