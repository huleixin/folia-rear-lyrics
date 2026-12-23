package io.github.huleixin.tingyu.stagepro

import kotlin.math.abs

/** Per-screen, per-playback state. The main choice is not mutated or persisted by a scene change. */
internal class StageProShowScene {
    companion object {
        const val COOLDOWN_MS = 30_000L
        const val MAX_SWITCHES = 2
        val phaseRenderers = StageProStyleProfile.styles.keys
        const val PREPARE_LIMIT_MS = 1_800L
        // Both renderers reveal in 380ms. Keep another 40ms for scheduling the committed frame.
        const val COMMIT_REVEAL_RESERVE_MS = 420L

        fun contrast(main: String, allowed: Collection<String>, preference: String, intensity: Double,
            phase: String = "high", recent: List<String> = emptyList()): String? {
            val base = StageProStyleProfile.styles[main] ?: return null
            val target = when (phase) {
                "release" -> .13 + intensity * .35
                "build" -> .32 + intensity * .46
                else -> .32 + intensity * .60
            }
            fun fit(style: StageProStyleProfile.Visual): Double =
                (1 - abs(style.intensity - target)) * .70 +
                    (when (preference) {
                        "rhythm" -> if (phase == "release") style.atmosphere else style.beat
                        "atmosphere" -> style.atmosphere
                        else -> style.dynamics
                    }) * .20 + style.text * .10
            return allowed.asSequence().distinct().filter { it != main && it in phaseRenderers }
                .mapNotNull { id -> StageProStyleProfile.styles[id]?.let { id to fit(it) } }
                .filter { it.second >= fit(base) + .10 }
                .maxByOrNull { (id, score) -> score - recent.indexOf(id).takeIf { it >= 0 }?.let { .035 / (it + 1) }.orZero() }
                ?.first
        }
        private fun Double?.orZero() = this ?: 0.0
    }
    data class Proposal(val id: Long, val target: String, val returning: Boolean, val positionMs: Long, val phase: String)
    var proposal: Proposal? = null
        private set
    var sceneId: Long = 0L
        private set
    private var fallbackScene: Pair<Long, String?>? = null
    var awaitingPresentation: Boolean = false
        private set
    var style: String? = null
        private set
    var contrast: String? = null
        private set
    var switches: Int = 0
        private set
    private var lastChangeMs = 0L
    private var phaseSince: Pair<String, Long>? = null
    private var contrastPhase: String? = null
    var reason: String = "waiting"
        private set
    private var failed = false

    fun initialCorrected(positionMs: Long) { lastChangeMs = maxOf(lastChangeMs, positionMs) }
    fun discontinuity() { phaseSince = null; cancel("discontinuity") }
    fun cancel(why: String): Boolean {
        if (proposal == null) return false
        proposal = null
        reason = why
        return true
    }
    fun reject() { proposal = null; failed = true; reason = "renderer_failed" }
    fun presented(id: Long): Boolean {
        if (id != sceneId || !awaitingPresentation) return false
        awaitingPresentation = false
        fallbackScene = null
        return true
    }
    fun rejectCommitted(id: Long): Boolean {
        val fallback = fallbackScene?.takeIf { id == sceneId && awaitingPresentation } ?: return false
        style = fallback.second
        sceneId = fallback.first
        awaitingPresentation = false
        fallbackScene = null
        reject()
        return true
    }

    /** A decision never changes what is visible until the target renderer proves its first frame. */
    fun acknowledge(id: Long, expected: String, at: Long): Boolean {
        val pending = proposal?.takeIf { it.id == id && it.target == expected } ?: return false
        if (at < pending.positionMs || at - pending.positionMs > PREPARE_LIMIT_MS) {
            cancel("prepare_timeout")
            return false
        }
        proposal = null
        fallbackScene = sceneId to style
        awaitingPresentation = true
        sceneId = id
        val next = pending.target.takeUnless { pending.returning }
        if (!pending.returning) { contrast = next; contrastPhase = pending.phase }
        return commit(next, at, pending.phase)
    }
    private fun decide(next: String?, main: String, at: Long, requestId: Long, phase: String): Boolean {
        if (requestId <= 0) {
            if (next != null) { contrast = next; contrastPhase = phase }
            return commit(next, at, phase)
        }
        proposal = Proposal(requestId, next ?: main, next == null, at, phase)
        reason = "preparing_first_frame"
        return true
    }

    /** Position is the audible media clock, not wall time. No safe boundary, no renderer change. */
    fun observe(
        phase: String, positionMs: Long, confidence: Double, intensity: Double, safe: Boolean,
        main: String, allowed: Collection<String>, preference: String, replayed: Boolean = false,
        requestId: Long = 0L, recent: List<String> = emptyList(),
    ): Boolean {
        val eligiblePhase = phase in setOf("build", "high", "release")
        if (!eligiblePhase || confidence < .64 || replayed) phaseSince = null
        else if (phaseSince?.first != phase) phaseSince = phase to positionMs
        val returnPhase = phase == "calm" || phase == "release" && contrastPhase != "release" ||
            phase == "high" && contrastPhase == "release"
        proposal?.let { pending ->
            val expired = positionMs - pending.positionMs > PREPARE_LIMIT_MS
            val stale = positionMs < pending.positionMs || confidence < .64 || replayed ||
                pending.target !in allowed || (pending.returning && !returnPhase) ||
                (!pending.returning && phase != pending.phase)
            if (expired) { reject(); reason = "prepare_timeout"; return true }
            if (stale) return cancel("section_or_target_changed")
            return false
        }
        reason = when {
            failed -> "renderer_failed"
            confidence < .64 -> "low_confidence"
            switches >= MAX_SWITCHES -> "switch_budget"
            positionMs - lastChangeMs < COOLDOWN_MS -> "cooldown"
            allowed.distinct().size < 2 -> "single_stage"
            returnPhase && style != null -> {
                if (!safe) "waiting_for_lyric_gap" else return decide(null, main, positionMs, requestId, phase)
            }
            !eligiblePhase || positionMs - (phaseSince?.second ?: positionMs) < 2_000 -> "holding_main"
            style != null || contrast != null -> "holding_contrast"
            else -> {
                val next = contrast(main, allowed, preference, intensity, phase, recent)
                if (next == null) "no_better_stage"
                else if (!safe) "waiting_for_lyric_gap"
                else return decide(next, main, positionMs, requestId, phase)
            }
        }
        return false
    }

    private fun commit(next: String?, at: Long, phase: String): Boolean {
        style = next
        switches++
        lastChangeMs = at
        reason = if (next == null) "return_to_main" else "sustained_$phase"
        return true
    }
}

/** Immutable, bounded, de-identified projection of the existing lyric authority. */
internal class StageProShowGaps(
    private val starts: LongArray, private val ends: LongArray, private val noLyrics: Boolean,
    private val plainLines: Boolean = false,
) {
    fun safeAt(positionMs: Long, reserveMs: Long = 325, boundaryWindowMs: Long = 180): Boolean {
        if (noLyrics) return true
        if (starts.isEmpty()) return false
        val found = starts.binarySearch(positionMs)
        if (found >= 0) return false
        val next = -found - 1
        val enoughRoom = next == starts.size || starts[next] - positionMs >= reserveMs
        if (!enoughRoom) return false
        if (next == 0 || positionMs >= ends[next - 1] + 70) return true
        // Plain LRC has no known end. Its projection may cover the entire interval to the next line.
        // Use only the settled start of a new line, never invent an interior gap or cut a timed word.
        val line = next - 1
        return plainLines && line > 0 && ends[line - 1] == starts[line] &&
            positionMs - starts[line] in 45L..boundaryWindowMs
    }
}
