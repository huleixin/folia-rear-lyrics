package io.github.huleixin.tingyu.stagepro

import java.util.Locale
import kotlin.math.abs
import kotlin.math.ln
import kotlin.random.Random

internal object StageProDecision {
    data class Features(
        val bpm: Double?, val energy: Double?, val genre: String,
        val descriptor: String = "", val source: String = "none",
        val bpmConfidence: Double? = null, val low: Double? = null, val mid: Double? = null, val high: Double? = null,
        val transient: Double? = null, val dynamicRange: Double? = null, val rhythmStability: Double? = null,
        val analysisMs: Long? = null,
    )
    data class Rank(val stage: String, val score: Int)
    data class Choice(
        val style: String, val reason: String, val score: Int = 0,
        val ranked: List<Rank> = emptyList(), val candidateCount: Int = 0, val provisional: Boolean = true,
        val source: String = "none",
    )
    data class Receipt(val track: String, val epoch: String, val lease: String, val generation: Long)
    data class Manual(val receipt: Receipt, val style: String) {
        fun forTrack(current: Receipt, allowed: Collection<String>) =
            style.takeIf { receipt == current && it in allowed }
    }

    fun needsPlaybackFeatures(hasSmartOutput: Boolean, playing: Boolean, terminal: Boolean, hasMeasured: Boolean) =
        hasSmartOutput && playing && !terminal && !hasMeasured

    private val calmLabel = Regex("\\b(acoustic|ballad|lullaby|piano ver(sion)?|lo[ -]?fi|ambient)\\b|原声版|不插电|摇篮曲|钢琴版")
    private val danceLabel = Regex("\\b(dance( mix)?|club mix|hardstyle|drum and bass|dnb|techno|electronic)\\b|舞曲版|电子乐")
    private val romanticLabel = Regex("\\b(wedding ver(sion)?|wedding mix)\\b|婚礼版")
    private fun Double?.unit() = this?.takeIf { it.isFinite() && it in 0.0..1.0 }
    private fun normalized(x: Double, min: Double, max: Double) = ((x - min) / (max - min)).coerceIn(0.0, 1.0)
    private data class Fit(val target: Double, val weight: Double, val visual: StageProStyleProfile.Visual.() -> Double)

    fun choose(
        key: String, preference: String, pool: List<String>, tags: Map<String, Set<String>>,
        feature: Features, fallback: String, recent: List<String>, eco: Boolean = false,
        phaseCapable: Set<String> = emptySet(),
        extensionProfiles: Map<String,StageProStyleProfile.Visual> = emptyMap(),
    ): Choice {
        val profiles=StageProStyleProfile.styles+extensionProfiles.filterKeys{it !in StageProStyleProfile.styles}
        val candidates = pool.distinct().filter { it != "still" && it in tags && it in profiles }
        val reasons = mutableListOf<String>()
        val fits = mutableListOf<Fit>()
        val affinity = mutableSetOf<String>()
        val native = feature.source == "native_pcm"
        val phaseWeights = when (preference) {
            "rhythm" -> Triple(1.15, 1.55, .64)
            "atmosphere" -> Triple(.73, .55, 1.70)
            else -> Triple(1.0, 1.0, 1.0)
        }
        val (energyWeight, rhythmWeight, ambienceWeight) = phaseWeights
        fun fit(target: Double, weight: Double, visual: StageProStyleProfile.Visual.() -> Double) {
            fits += Fit(target.coerceIn(0.0, 1.0), weight, visual)
        }
        val bpm = feature.bpm?.takeIf { it.isFinite() && it in 45.0..230.0 &&
            (!native || feature.bpmConfidence == null || (feature.bpmConfidence.unit() ?: 0.0) >= .36) }
        val energy = feature.energy.unit()
        val onset = feature.transient.unit()
        val range = feature.dynamicRange.unit()
        val stability = feature.rhythmStability.unit()
        val low = feature.low.unit(); val mid = feature.mid.unit(); val high = feature.high.unit()
        val bass = if (low == null || mid == null || high == null || low + mid + high < .001) null else low / (low + mid + high)
        val brightness = if (low == null || mid == null || high == null || low + mid + high < .001) null else high / (low + mid + high)

        if (bpm != null) {
            val speed = normalized(bpm, 68.0, 153.0) * .70 + .14
            val confidence = if (native) feature.bpmConfidence.unit() ?: .80 else .64
            fit(speed, 1.65 * rhythmWeight * confidence) { motion }
            fit(speed, .68 * rhythmWeight * confidence) { beat }
            reasons += when { bpm < 88 -> "舒缓节奏"; bpm < 117 -> "中速节奏"; else -> "明快节奏" }
            affinity += if (bpm >= 117) setOf("rhythmic","dynamic") else if (bpm < 88) setOf("calm","lyrical") else setOf("lyrical","atmospheric")
        }
        energy?.let {
            fit(.14 + it * .8, 2.15 * energyWeight) { intensity }
            fit(.95 - it * .54, .64 * ambienceWeight) { text }
            if (it <= .30) {
                reasons += "低音频能量"
                affinity += setOf("minimal","calm")
            } else if (it >= .64) {
                reasons += "高音频能量"
                affinity += setOf("dynamic","rhythmic")
            } else reasons += "中等音频能量"
        }
        // A smooth bass tone by itself is not percussion. Require an observed attack or steady beat.
        if (onset != null) {
            fit(.20 + onset * .78, 1.55 * rhythmWeight) { beat }
            if (onset >= .45) { reasons += "重音明显"; affinity += setOf("dynamic","rhythmic") }
            if (onset <= .18) { reasons += "起伏平缓"; affinity += setOf("atmospheric","calm") }
        }
        if (bass != null && bass >= .42 && ((onset ?: 0.0) >= .30 || (stability ?: 0.0) >= .55) && (energy ?: 0.0) >= .18) {
            fit(.64 + bass * .30, 1.10 * rhythmWeight) { beat }
            reasons += "低频节拍突出"
            affinity += "rhythmic"
        }
        if (brightness != null && brightness >= .27 && (energy ?: 0.0) >= .28) {
            fit(.57 + brightness * .27, .65 * energyWeight) { intensity }
            reasons += "高频细节明显"
        }
        range?.let {
            fit(.30 + it * .68, 1.15 * ambienceWeight) { dynamics }
            if (it >= .46) { reasons += "强弱变化明显"; affinity += "dynamic" }
            if (it <= .16 && (energy ?: .5) <= .46) fit(.90, 1.20 * ambienceWeight) { atmosphere }
        }
        if (stability != null && bpm != null && stability >= .50) fit(.47 + stability * .40,.72 * rhythmWeight) { beat }
        when {
            calmLabel.containsMatchIn((feature.genre + " " + feature.descriptor).take(384).lowercase(Locale.ROOT)) -> {
                fit(.30, 2.4 * ambienceWeight) { intensity }; fit(.76, 1.30 * ambienceWeight) { atmosphere }
                fit(.88, .85 * ambienceWeight) { text }; reasons += "歌曲标签：舒缓"
                affinity += setOf("calm","lyrical","minimal")
            }
            danceLabel.containsMatchIn((feature.genre + " " + feature.descriptor).take(384).lowercase(Locale.ROOT)) -> {
                fit(.84, 1.8 * ambienceWeight) { intensity }; fit(.85, 1.0 * rhythmWeight) { beat }
                reasons += "歌曲标签：电子或舞曲"; affinity += setOf("rhythmic","dynamic","atmospheric")
            }
            romanticLabel.containsMatchIn((feature.genre + " " + feature.descriptor).take(384).lowercase(Locale.ROOT)) -> {
                fit(.91, 1.65 * ambienceWeight) { atmosphere }; fit(.43, .85 * ambienceWeight) { motion }
                reasons += "歌曲标签：浪漫"; affinity += setOf("romantic","lyrical")
            }
        }
        if (fits.isEmpty()) {
            // No fake BPM, genre, or confidence: start from the user's allowed palette and
            // use only modest scene preference and actual display recency for this basic pick.
            val scored = candidates.map { style ->
                val visual = profiles.getValue(style)
                val preferenceWeight = when (preference) {
                    "atmosphere" -> visual.atmosphere
                    "rhythm" -> visual.beat
                    else -> .5
                }
                style to (.54 + preferenceWeight * .06 - if (eco) visual.cost * .04 else 0.0)
            }
            val choice = weightedChoice(key, preference, scored, recent, width = .11, phaseCapable = phaseCapable)
            return Choice(choice?.first ?: fallback, "缺少可靠歌曲特征，按可用舞台和近期记录基础匹配",
                ranked = scored.sortedWith(compareByDescending<Pair<String, Double>> { it.second }.thenBy { it.first })
                    .take(5).map { Rank(it.first, (it.second * 100 + .5).toInt()) }, candidateCount = candidates.size)
        }
        val total = fits.sumOf { it.weight }
        val scored = candidates.map { style ->
            val visual = profiles.getValue(style)
            val distance = fits.sumOf { criterion ->
                val error = abs(criterion.target - criterion.visual(visual))
                criterion.weight * (error * .60 + error * error * .74)
            } / total
            // Signed pack tags refine fit; they do not dominate the measured sound dimensions.
            val labels = tags.getValue(style)
            val tagMatch = if (affinity.isEmpty()) 0.0 else labels.count { it in affinity }.toDouble() / labels.size.coerceAtLeast(1)
            var result = 1.0 - 1.50 * distance + .045 * tagMatch
            if (eco) result -= .10 * visual.cost
            style to result.coerceIn(0.0, 1.0)
        }.sortedWith(compareByDescending<Pair<String, Double>> { it.second }.thenBy { it.first })
        val ranks = scored.take(5).map { Rank(it.first, (100 * it.second + .5).toInt()) }
        val best = scored.firstOrNull()?.second ?: 0.0
        val scoreFloor = if (native) .58 else .62
        if (best < scoreFloor) return Choice(fallback, "候选舞台与当前歌曲特征不匹配，使用默认舞台",
            ranked = ranks, candidateCount = candidates.size, provisional = !native)
        // Only sample scenes with credible fit. The recent penalty never promotes an
        // unsuitable scene, and singleton / clear winners are permitted to repeat.
        val admissible = scored.filter { it.second >= maxOf(scoreFloor, best - .115) }
        val picked = weightedChoice(key, preference, admissible, recent, width = .115, phaseCapable = phaseCapable)
            ?: return Choice(fallback, "候选舞台不可用", ranked = ranks, candidateCount = candidates.size)
        return Choice(picked.first, reasons.distinct().joinToString(" · "), (100 * picked.second + .5).toInt(),
            ranks, candidates.size, provisional = !native, source = feature.source)
    }

    private fun weightedChoice(key: String, preference: String, scored: List<Pair<String, Double>>,
        recent: List<String>, width: Double, phaseCapable: Set<String>): Pair<String, Double>? {
        val best = scored.maxOfOrNull { it.second } ?: return null
        val prior = recent.firstOrNull()
        val excludePrior = prior != null && scored.any { (style, quality) -> style != prior && best - quality <= .07 }
        return scored.asSequence().filter { it.second >= best - width && (!excludePrior || it.first != prior) }
            .minWithOrNull(compareBy<Pair<String, Double>> { (style, quality) ->
                val index = recent.take(5).indexOf(style)
                val repeatWeight = if (index < 0) 1.12 else .34 + .14 * index
                val capability = if (preference == "rhythm" && style in phaseCapable && best - quality <= .05) 1.22 else 1.0
                val weight = capability * repeatWeight * (1.0 + 18.0 * (quality - best + width))
                val u = (mix("$key\u0000$preference\u0000$style").ushr(11).toDouble() + 1.0) / 9007199254740993.0
                -ln(u) / weight
            }.thenBy { it.first })
    }

    private fun mix(key: String): Long {
        var hash = -3750763034362895579L
        key.forEach { hash = (hash xor it.code.toLong()) * 1099511628211L }
        hash = (hash xor (hash ushr 33)) * -49064778989728563L
        hash = (hash xor (hash ushr 33)) * -4265267296055464877L
        return hash xor (hash ushr 33)
    }

    // Track ID alone is insufficient when the same title re-enters a playlist or its output lease is replaced.
    fun matchesRearReceipt(
        currentTrack: String, currentEpoch: String, currentLease: String, currentGeneration: Long,
        selectedTrack: String, selectedEpoch: String, selectedLease: String, selectedGeneration: Long,
    ) = currentTrack.isNotEmpty() && currentEpoch.isNotEmpty() && currentLease.isNotEmpty() &&
        currentTrack == selectedTrack && currentEpoch == selectedEpoch && currentLease == selectedLease &&
        currentGeneration == selectedGeneration

    class Shuffle(private val random: Random = Random.Default) {
        private var signature = emptySet<String>()
        private var bag = ArrayDeque<String>()
        private var last: String? = null
        fun next(pool: List<String>): String? {
            val next = pool.toSet()
            if (next != signature) { signature = next; bag.clear() }
            if (bag.isEmpty()) {
                val shuffled = next.shuffled(random).toMutableList()
                if (shuffled.size > 1 && shuffled.first() == last) {
                    shuffled[0] = shuffled[1].also { shuffled[1] = shuffled[0] }
                }
                bag = ArrayDeque(shuffled)
            }
            return bag.removeFirstOrNull()?.also { last = it }
        }
        fun invalidate() { signature = emptySet(); bag.clear() }
    }
}
