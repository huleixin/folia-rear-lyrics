package io.github.huleixin.tingyu.stagepro

import org.json.JSONObject
import org.json.JSONArray
import kotlin.math.round

/** Bounded, ephemeral diagnostic summary, owned under the Stage Pro runtime lock. */
internal class StageProMusicDiagnostics {
    private data class Range(var min: Double, var max: Double) {
        fun add(value: Double) { min = minOf(min, value); max = maxOf(max, value) }
        fun json() = JSONArray(listOf(round(min * 1000) / 1000, round(max * 1000) / 1000))
    }
    private class Samples(val generation: Long, val style: String) {
        var sent = 0
        var applied = 0
        var observationToReportMs: Range? = null
        var appliedAt = Long.MIN_VALUE
        val channels = linkedMapOf<String, Range>()
    }
    private val samples = mutableMapOf<String, Samples>()
    private fun forStyle(screen: String, generation: Long, style: String) =
        samples[screen]?.takeIf { it.generation == generation && it.style == style }
            ?: Samples(generation, style).also { samples[screen] = it }

    fun sent(screen: String, generation: Long, style: String) { forStyle(screen, generation, style).sent++ }

    fun applied(screen: String, generation: Long, style: String, values: JSONObject, now: Long, observedAt: Long? = null) {
        val sample = forStyle(screen, generation, style)
        if (sample.sent == 0 || (sample.appliedAt != Long.MIN_VALUE && now - sample.appliedAt < 500)) return
        val permitted = channelsByStage[style].orEmpty()
        var used = false
        for (key in permitted) {
            // Counts and extents retain their actual drawing units. All other receipt
            // channels are normalized and deliberately keep the original range check.
            val max = measuredExtents[key] ?: 1.0
            val number = (values.opt(key) as? Number)?.toDouble()?.takeIf { it.isFinite() && it in 0.0..max } ?: continue
            sample.channels.getOrPut(key) { Range(number, number) }.add(number)
            used = true
        }
        if (used) {
            sample.applied++
            sample.appliedAt = now
            // This is an estimate from the latest native observation to a renderer
            // receipt, not hardware audio-to-display latency or buffer PTS.
            observedAt?.let { (now - it).takeIf { age -> age in 0L..1000L } }?.toDouble()?.let { age ->
                sample.observationToReportMs = sample.observationToReportMs?.also { it.add(age) } ?: Range(age, age)
            }
        }
    }

    fun snapshot(screen: String, generation: Long, style: String): JSONObject {
        val value = samples[screen]?.takeIf { it.generation == generation && it.style == style }
        return JSONObject().put("signalPackets", value?.sent ?: 0)
            .put("rendererReceipts", value?.applied ?: 0)
            .put("estimatedObservationToReportMs", value?.observationToReportMs?.json())
            .put("appliedRanges", JSONObject(value?.channels?.mapValues { it.value.json() }.orEmpty()))
    }

    companion object {
        private val measuredExtents = mapOf(
            "burstRadius" to 1.5, "sparkTail" to 1.5, "sceneryLightGain" to 1.8,
            "geometryOpacity" to 2.0, "chorusRippleRadius" to 4096.0, "chorusRippleGain" to 1.4,
            "existingDewGlint" to 2.0, "existingFog" to 4.0, "existingMotes" to 4.0,
            "existingRain" to 4.0, "existingLamps" to 4.0, "petalInk" to 1.5,
            "originalParticleScale" to 1.5, "driftingBlockScale" to 1.5,
        )
        // Receipts identify existing render parameters. A lyric-only style cannot claim
        // a rhythm capability or keep PCM sampling alive just to draw a marker.
        val channelsByStage = mapOf(
            "hanabi" to setOf("burstRadius", "sparkTail"),
            "tune" to setOf("sceneryLightGain"),
            "tempera" to setOf("driftingBlockScale"),
            "nebbia" to setOf("existingMist", "existingDewGlint"),
            "cadenza" to setOf("chorusRippleRadius", "chorusRippleGain"),
            "cappella" to setOf("bubbleSweepOpacity"),
            "claddagh" to setOf("axisThickness", "axisColorMix"),
            "diorama" to setOf("pointRadius", "pointCloudSwell"),
            "fume" to setOf("geometryOpacity"),
            "machi" to setOf("existingRain", "existingLamps"),
            "metaphor" to setOf("printGrain", "halftoneSpacing"),
            "lumiere" to setOf("existingFog", "existingMotes"),
            "monet" to setOf("petalInk", "petalAlpha"),
            "partita" to setOf("activeGuideHeight"),
            "pendolo" to setOf("hairSpringAngle"),
            "sonnet" to setOf("originalParticleScale"),
        )
    }
}
