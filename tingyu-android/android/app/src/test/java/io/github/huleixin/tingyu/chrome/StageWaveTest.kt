package io.github.huleixin.tingyu.chrome

import org.junit.Assert.*
import org.junit.Test

class StageWaveTest {
    @Test fun readyByItselfCannotRevealAnUnpromotedStage() {
        val wave = WaveTimeline()
        assertFalse(wave.canPromote(7600f))
        assertEquals(1f, wave.cover(7600f), 0f)
        wave.ready(7620f)
        assertTrue(wave.canPromote(7620f))
        assertEquals(0f, wave.retreat(7930f), 0f)
        wave.reveal(7940f)
        assertEquals(0f, wave.opacity(8200f), 0f)
    }

    @Test fun hotSurfaceSkipsTheLongTailAndNeverRestarts() {
        val wave = WaveTimeline()
        val before = wave.cover(53f)
        wave.ready(53f)
        wave.ready(340f)
        assertTrue(wave.hot)
        assertEquals(before, wave.cover(53f), .001f)
        assertTrue(wave.canPromote(100f))
        wave.reveal(114f)
        wave.reveal(163f)
        assertEquals(0f, wave.opacity(216f), .001f)
    }

    @Test fun aFastDrawStillNeedsTheMatchingPresentationBeforeReveal() {
        val wave = WaveTimeline().apply { fastDraw = true }
        assertFalse(wave.canPromote(200f))
        wave.ready(204f)
        assertTrue(wave.canPromote(204f))
        wave.reveal(220f)
        assertEquals(0f, wave.opacity(320f), 0f)
    }

    @Test fun cancellingBeforeReadyCannotIncreaseDimOrPromote() {
        val wave = WaveTimeline()
        wave.cancel(64f)
        wave.ready(65f)
        assertFalse(wave.canPromote(350f))
        assertEquals(wave.cover(64f), wave.cover(100f), 0f)
        assertEquals(0f, wave.opacity(180f), 0f)
    }

    @Test fun fullRevealIsMonotonicAndInterruptible() {
        val wave = WaveTimeline()
        wave.ready(250f)
        wave.reveal(267f)
        assertFalse(wave.hot)
        val prior = wave.opacity(310f)
        wave.cancel(310f)
        assertEquals(prior, wave.opacity(310f), .001f)
        for (i in 311..520) assertTrue(wave.opacity(i.toFloat()) <= wave.opacity(i - 1f))
        assertEquals(0f, wave.opacity(520f), 0f)
    }

    @Test fun sameTrackSessionGenerationAndGeometryAreRequired() {
        val v = StageWaveVisit(3L,"session","track",720,1600)
        assertTrue(v.matches(3,"session","track",720,1600))
        assertFalse(v.matches(1,"session","track",720,1600))
        assertFalse(v.matches(3,"old","track",720,1600))
        assertFalse(v.matches(3,"session","other",720,1600))
        assertFalse(v.matches(3,"session","track",1600,720))
        v.cancelled = true
        assertFalse(v.matches(3,"session","track",720,1600))
    }
}
