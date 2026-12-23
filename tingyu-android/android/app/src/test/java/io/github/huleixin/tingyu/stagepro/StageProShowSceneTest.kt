package io.github.huleixin.tingyu.stagepro

import org.junit.Assert.*
import org.junit.Test

class StageProShowSceneTest {
    private val pool = listOf("classic", "hanabi", "tune")
    private fun StageProShowScene.at(phase: String, ms: Long, safe: Boolean = true,
        pool: List<String> = this@StageProShowSceneTest.pool, replayed: Boolean = false,
        confidence: Double = .93) =
        observe(phase, ms, confidence, .96, safe, "classic", pool, "rhythm", replayed)

    @Test fun onlySustainedContrastAndRealGapThenReturnWithoutThirdSwitch() {
        val state = StageProShowScene()
        assertFalse(state.at("high",32_000))
        assertFalse(state.at("high",34_100,false))
        assertEquals("waiting_for_lyric_gap",state.reason)
        assertTrue(state.at("high",34_200))
        assertEquals("hanabi",state.style)
        assertFalse(state.at("release",54_000))
        assertTrue(state.at("calm",65_000))
        assertNull(state.style)
        assertFalse(state.at("high",96_000))
        assertFalse(state.at("high",100_000))
        assertEquals(2,state.switches)
    }

    @Test fun singleStyleNoEvidenceAndSeekDoNotInventScenes() {
        val state = StageProShowScene()
        assertFalse(state.at("high",31_000,confidence=.3))
        state.discontinuity()
        assertFalse(state.at("high",63_000))
        assertFalse(state.at("high",66_000,replayed=true))
        assertFalse(state.at("calm",68_000))
        assertFalse(state.at("high",73_000,pool=listOf("classic")))
        assertFalse(state.at("high",77_000,pool=listOf("classic")))
        assertEquals(0,state.switches)
    }

    @Test fun startupCorrectionSharesMediaCooldown() {
        val state = StageProShowScene()
        state.initialCorrected(17_000)
        assertFalse(state.at("high",31_000))
        assertFalse(state.at("high",46_999))
        assertTrue(state.at("high",47_001))
    }

    @Test fun frameAckIsTransactionalAndRejectionKeepsLastVisibleStage() {
        val state = StageProShowScene()
        fun at(phase: String, time: Long, id: Long) =
            state.observe(phase, time, .96, .96, true, "classic", pool, "rhythm", requestId = id)
        assertFalse(at("high", 32_000, 1))
        assertTrue(at("high", 34_200, 1))
        val target = state.proposal!!.target
        assertNull(state.style)
        assertEquals(0, state.switches)
        assertFalse(state.acknowledge(99, target, 34_250))
        assertTrue(state.acknowledge(1, target, 34_250))
        assertTrue(state.presented(1))
        assertEquals(target, state.style)
        assertTrue(at("calm", 65_000, 2))
        assertEquals(target, state.style)
        assertTrue(state.acknowledge(2, "classic", 65_050))
        assertNull(state.style)
        assertTrue(state.rejectCommitted(2))
        assertEquals(target, state.style)
        assertFalse(at("high", 95_000, 3))
    }

    @Test fun staleProposalCannotSurviveABoundaryPauseOrResourceTimeout() {
        for ((why, revise) in listOf<Pair<String, (StageProShowScene) -> Unit>>(
            "phase" to { it.observe("calm", 34_400, .95, .1, true, "classic", pool, "rhythm", requestId = 2) },
            "seek" to { it.discontinuity() },
            "pause" to { it.cancel("paused") },
            "timeout" to { it.observe("high", 36_100, .95, .95, true, "classic", pool, "rhythm", requestId = 2) },
        )) {
            val state = StageProShowScene()
            assertFalse(state.observe("high", 32_000, .95, .95, true, "classic", pool, "rhythm", requestId = 1))
            assertTrue(state.observe("high", 34_200, .95, .95, true, "classic", pool, "rhythm", requestId = 1))
            val target = state.proposal!!.target
            revise(state)
            assertNull(why, state.proposal)
            assertFalse(why, state.acknowledge(1, target, 34_500))
            assertEquals(why, 0, state.switches)
        }
    }

    @Test fun traverseAllRegisteredDirectedPairsOnBothProjectedScreenPools() {
        val universe = StageProStyleProfile.styles.keys.toList()
        assertEquals(19, universe.size)
        for (screen in listOf("front", "rear")) {
            var pairs = 0
            var eligibleUnderSomeTestedEvidence = 0
            val seenEntering = mutableSetOf<String>()
            val seenReturning = mutableSetOf<String>()
            for (start in universe) for (target in universe.filter { it != start }) {
                pairs++
                var entered = false
                for (phase in listOf("build", "high", "release"))
                    for (strategy in listOf("balanced", "atmosphere", "rhythm"))
                        for (intensity in listOf(.12, .35, .62, .86, .99)) {
                            val allowed = listOf(start, target)
                            val wanted = StageProShowScene.contrast(start, allowed, strategy, intensity, phase)
                            val scene = StageProShowScene()
                            assertFalse(scene.observe(phase, 32_000, .94, intensity, true, start, allowed, strategy, requestId = 1))
                            assertEquals("$screen $start $target $phase $strategy $intensity",
                                wanted != null, scene.observe(phase, 34_100, .94, intensity, true, start, allowed, strategy, requestId = 1))
                            assertNull(scene.style)
                            if (wanted == null) {
                                assertEquals("no_better_stage", scene.reason)
                                continue
                            }
                            assertEquals(target, scene.proposal?.target)
                            assertTrue(scene.acknowledge(1,target,34_200))
                            assertTrue(scene.presented(1))
                            assertEquals(target, scene.style)
                            assertTrue(scene.observe("calm", 65_000, .94, .08, true, start, allowed, strategy, requestId = 2))
                            assertTrue(scene.acknowledge(2,start,65_100))
                            assertTrue(scene.presented(2))
                            assertNull(scene.style)
                            assertEquals(2, scene.switches)
                            entered = true
                        }
                if (entered) {
                    eligibleUnderSomeTestedEvidence++
                    seenEntering += target
                    seenReturning += start
                }
            }
            assertEquals(342, pairs)
            assertEquals(universe.toSet(), seenEntering + seenReturning)
            println("Directed pairs $screen: $pairs; evidence-selected $eligibleUnderSomeTestedEvidence; " +
                "no improvement under tested signals ${pairs - eligibleUnderSomeTestedEvidence}; " +
                "entered directly ${seenEntering.size}, returned to ${seenReturning.size}, failures 0")
        }
    }

    @Test fun plainLrcMayUseSettledLineBoundaryButNeverFakesAnInteriorTimedWordGap() {
        val starts = longArrayOf(2_000, 5_000, 8_000)
        val ends = longArrayOf(5_000, 8_000, 12_000)
        val plain = StageProShowGaps(starts, ends, false, plainLines = true)
        val timed = StageProShowGaps(starts, ends, false)
        assertFalse(plain.safeAt(4_900, 825))
        assertFalse(plain.safeAt(5_000, 825))
        assertTrue(plain.safeAt(5_100, 825))
        assertFalse(plain.safeAt(5_550, 825))
        assertTrue(plain.safeAt(5_550, 500, boundaryWindowMs=650))
        assertFalse(timed.safeAt(5_100, 825))
    }

    @Test fun postReadyWindowUsesRealRevealDurationAndNoTimedWordOverlap() {
        val gaps = StageProShowGaps(longArrayOf(35_000, 40_000),longArrayOf(37_650,42_650),false)
        val reserve = StageProShowScene.COMMIT_REVEAL_RESERVE_MS
        assertTrue(gaps.safeAt(39_528,reserve))
        assertTrue(gaps.safeAt(39_580,reserve))
        assertFalse(gaps.safeAt(39_581,reserve))
        assertFalse(gaps.safeAt(37_500,reserve))
        assertFalse(gaps.safeAt(40_000,reserve))
        assertEquals(1_800L,StageProShowScene.PREPARE_LIMIT_MS)
    }

    @Test fun lyricGapsConservativeAndNoLyricsIsNotUnknown() {
        val known = StageProShowGaps(longArrayOf(2_000, 5_000),longArrayOf(4_000,8_000),false)
        assertFalse(known.safeAt(2_001))
        assertFalse(known.safeAt(4_050))
        assertTrue(known.safeAt(4_500))
        assertFalse(known.safeAt(4_800))
        assertFalse(known.safeAt(5_000))
        assertTrue(known.safeAt(8_150))
        assertFalse(StageProShowGaps(longArrayOf(),longArrayOf(),false).safeAt(8_150))
        assertTrue(StageProShowGaps(longArrayOf(),longArrayOf(),true).safeAt(8_150))
    }
}
