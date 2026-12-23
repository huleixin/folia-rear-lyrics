package io.github.huleixin.tingyu.stagepro

import org.junit.Assert.*
import org.junit.Test
import kotlin.random.Random

class StageProDecisionTest {
    private val tags = mapOf("classic" to setOf("calm","lyrical","minimal"),
        "hanabi" to setOf("dynamic","rhythmic"), "monet" to setOf("romantic","atmospheric"))
    private val pool = tags.keys.toList()
    private fun choose(features: StageProDecision.Features, strategy: String = "balanced", available: List<String> = pool) =
        StageProDecision.choose("track",strategy,available,tags,features,"classic",emptyList())

    @Test fun measuredTempoAndEnergyDriveRealMatching() {
        val fast = choose(StageProDecision.Features(142.0,.9,""))
        val slow = choose(StageProDecision.Features(68.0,.19,""))
        assertEquals("hanabi",fast.style)
        assertTrue(fast.reason.contains("明快节奏"))
        assertEquals("classic",slow.style)
        assertTrue(slow.reason.contains("低音频能量"))
    }

    @Test fun preferencesChooseDifferentlyForConflictingEvidence() {
        val calmButFast = StageProDecision.Features(148.0,.85,"ambient")
        assertEquals("classic",choose(calmButFast,"atmosphere").style)
        assertEquals("hanabi",choose(calmButFast,"rhythm").style)
    }

    @Test fun unknownOrInvalidFeaturesUseSafeFallback() {
        val result = choose(StageProDecision.Features(Double.NaN,1.5,"", "Just A Song"))
        assertTrue(result.style in pool)
        assertEquals(0,result.score)
        assertTrue(result.reason.contains("基础匹配"))
    }

    @Test fun screenedCandidatesCannotBeReintroduced() {
        val result = choose(StageProDecision.Features(140.0,.9,""),available=listOf("classic","monet"))
        assertEquals("classic",result.style)
    }

    @Test fun staleReceiptsCannotCrossSameSongReturnOrOutputRebind() {
        assertTrue(StageProDecision.matchesRearReceipt("songA","epoch-3","lease-1",3,
            "songA","epoch-3","lease-1",3))
        assertFalse(StageProDecision.matchesRearReceipt("songA","epoch-3","lease-1",3,
            "songA","epoch-1","lease-1",1))
        assertFalse(StageProDecision.matchesRearReceipt("songA","epoch-3","lease-2",4,
            "songA","epoch-3","lease-1",3))
        assertFalse(StageProDecision.matchesRearReceipt("songA","epoch-3","lease-1",4,
            "songA","epoch-3","lease-1",3))
        assertFalse(StageProDecision.matchesRearReceipt("songA","","lease-1",3,
            "songA","","lease-1",3))
    }

    @Test fun manualOverrideIsStrictlyForOnePlaybackReceiptAndScreen() {
        val a = StageProDecision.Receipt("songA", "epochA", "lease", 1)
        val b = StageProDecision.Receipt("songB", "epochB", "lease", 2)
        val returned = a.copy(epoch="returned", generation=3)
        val front = StageProDecision.Manual(a, "hanabi")
        val rear = StageProDecision.Manual(a, "monet")
        assertEquals("hanabi", front.forTrack(a, pool))
        assertEquals("monet", rear.forTrack(a, pool))
        assertNull(front.forTrack(b, pool))
        assertNull(front.forTrack(returned, pool))
        assertNull(front.forTrack(a.copy(lease="other"), pool))
        assertNull(front.forTrack(a, listOf("classic", "monet")))
    }

    @Test fun pcmDemandStopsForInactiveOutputsPauseMeasuredOrUnsupportedAudio() {
        assertTrue(StageProDecision.needsPlaybackFeatures(true,true,false,false))
        assertFalse(StageProDecision.needsPlaybackFeatures(false,true,false,false))
        assertFalse(StageProDecision.needsPlaybackFeatures(true,false,false,false))
        assertFalse(StageProDecision.needsPlaybackFeatures(true,true,false,true))
        assertFalse(StageProDecision.needsPlaybackFeatures(true,true,true,false))
    }

    @Test fun randomizedBagIsUniquePerRoundAndAvoidsAdjacentDuplicate() {
        val random = StageProDecision.Shuffle(Random(31))
        val picks = (1..30).map { random.next(pool)!! }
        assertTrue(picks.chunked(pool.size).all { it.toSet() == pool.toSet() })
        assertTrue(picks.zipWithNext().all { (a,b) -> a != b })
        assertEquals("monet",random.next(listOf("monet")))
        assertNull(random.next(emptyList()))
    }

    @Test fun weightedNearFitsSpreadAcrossStylesWithoutUnrelatedCandidates() {
        val styles = StageProStyleProfile.styles.keys.toList()
        val signedTags = styles.associateWith { setOf("atmospheric") }
        val sound = StageProDecision.Features(112.0,.51,"",source="native_pcm",
            bpmConfidence=.82, low=.42, mid=.42, high=.16, transient=.36, dynamicRange=.46, rhythmStability=.58)
        val recent = mutableListOf<String>()
        val picks = (0 until 60).map { id ->
            val choice = StageProDecision.choose("test-$id","balanced",styles,signedTags,sound,"classic",recent)
            assertTrue(choice.ranked.isNotEmpty())
            assertTrue(choice.score >= choice.ranked.first().score - 12)
            assertTrue(choice.score >= 58)
            recent.add(0,choice.style)
            if (recent.size > 6) recent.removeLast()
            choice.style
        }
        assertTrue(picks.groupingBy { it }.eachCount().toString(),picks.toSet().size >= 4)
        assertTrue(picks.groupingBy { it }.eachCount().values.max() <= 28)
    }

    @Test fun bandsAndAttacksMatterEvenWhenBpmAndEnergyAreEqual() {
        val styles = StageProStyleProfile.styles.keys.toList()
        val signedTags = styles.associateWith { emptySet<String>() }
        val quiet = StageProDecision.Features(105.0,.42,"",source="native_pcm",bpmConfidence=.79,
            low=.16,mid=.70,high=.14,transient=.08,dynamicRange=.11,rhythmStability=.24)
        val pulsing = quiet.copy(low=.60,mid=.27,high=.13,transient=.68,dynamicRange=.72,rhythmStability=.79)
        fun choose(f: StageProDecision.Features) =
            StageProDecision.choose("same-bpm-and-rms","rhythm",styles,signedTags,f,"classic",emptyList())
        assertNotEquals(choose(quiet).ranked.map { it.stage },choose(pulsing).ranked.map { it.stage })
        assertTrue(choose(pulsing).reason.contains("低频节拍突出"))
        assertFalse(choose(quiet).reason.contains("低频节拍突出"))
    }

    @Test fun candidateMustBeInInstalledRulesAndWeightedPickIsQueueStable() {
        val styles = StageProStyleProfile.styles.keys.toList()
        val signedTags = mapOf("monet" to setOf("atmospheric"), "still" to setOf("minimal"))
        val sound = StageProDecision.Features(66.0,.2,"",source="native_pcm",
            bpmConfidence=.8,low=.19,mid=.76,high=.05,transient=.04,dynamicRange=.08,rhythmStability=.2)
        fun choose(order: List<String>) = StageProDecision.choose("same","atmosphere",order,signedTags,sound,"still",emptyList())
        val a = choose(styles)
        assertEquals(a,choose(styles.reversed()))
        assertTrue(a.style in signedTags)
        assertTrue(a.ranked.all { it.stage in signedTags })
        assertEquals(1,a.candidateCount)
        assertEquals("monet",a.style)
        assertFalse(a.provisional)
    }

    @Test fun metadataMatchDoesNotAssertAnUnreliableMeasuredTempo() {
        val meta = choose(StageProDecision.Features(75.0,null,"ambient",source="metadata"))
        assertTrue(meta.score > 0)
        assertTrue(meta.provisional)
        val observed = choose(StageProDecision.Features(155.0,.44,"",source="native_pcm",bpmConfidence=.2))
        assertFalse(observed.reason.contains("明快节奏"))
        assertFalse(observed.provisional)
    }
    @Test fun firstListenWithoutFeaturesDoesNotCollapseOntoDefaultOrStatic() {
        val styles = StageProStyleProfile.styles.keys.toList()
        val signedTags = styles.associateWith { emptySet<String>() }
        for (screen in listOf("front","rear")) for (seed in listOf(7,31,77)) {
            val recent = ArrayDeque<String>()
            val names = (1..120).map { id ->
                val choice = StageProDecision.choose("song-$seed-$id-$screen","balanced",styles,signedTags,
                    StageProDecision.Features(null,null,""),"classic",recent.toList(),eco=screen == "rear")
                assertEquals(0,choice.score)
                recent.remove(choice.style)
                recent.addFirst(choice.style)
                if (recent.size > 5) recent.removeLast()
                choice.style
            }
            val counts = names.groupingBy { it }.eachCount()
            val topThree = counts.values.sortedDescending().take(3).sum()
            println("stage-diversity screen=$screen seed=$seed baseline=120/120 default candidateTop3=$topThree picks=$counts")
            assertTrue(counts.toString(),counts.size >= 14)
            assertFalse("still" in counts)
            assertTrue(names.zipWithNext().none { (a,b) -> a == b })
            assertTrue(counts.toString(),topThree <= 38)
        }
    }

    @Test fun strongSingleCandidateMayRepeatAndCannotTurnIntoUniformRoundRobin() {
        val compatible = listOf("hanabi")
        val known = StageProDecision.Features(145.0,.90,"dance",source="native_pcm")
        repeat(7) { n ->
            val choice = StageProDecision.choose("dense-$n","rhythm",compatible,tags,known,"hanabi",listOf("hanabi"))
            assertEquals("hanabi",choice.style)
            assertEquals(1,choice.candidateCount)
        }
    }

}
