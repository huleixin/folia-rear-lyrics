package io.github.huleixin.tingyu.chrome

import androidx.activity.BackEventCompat
import androidx.compose.animation.core.animate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.Flow
import kotlin.math.sqrt
import androidx.compose.animation.core.tween
import androidx.compose.runtime.*
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Identities are supplied by the settings store (plus any native-only pushes).
 * A revision of an editor model is not an extra level. */
internal data class SettingsEntry(val path: List<String>, val page: NativePage) {
    val level get() = path.lastIndex
    fun above(parent: SettingsEntry) = level > parent.level && path.take(parent.path.size) == parent.path
}

internal fun settingsOffset(relativeDepth: Float): Float =
    if (relativeDepth < 0) (-relativeDepth).coerceAtMost(1f) else -.25f * relativeDepth.coerceAtMost(1f)

internal fun settingsReleaseVelocity(remaining: Float, velocity: Float): Float {
    val limit = sqrt(TingYuMotion.MiuixNavLiveSpring.stiffness) * remaining.coerceAtLeast(0f)
    return velocity.coerceIn(-limit, 0f)
}

/** A single depth coordinate for all visible phone settings slots. Keep departing
 * entries until the driver settles, including when a new command interrupts it. */
@Stable
internal class SettingsLayers(
    private val scope: CoroutineScope,
    private val onReturn: (String, Long, SettingsEntry) -> Unit = { _,_,_ -> },
    private val traceMotion: (String) -> Unit = {},
) {
    private var confirmed: SettingsEntry? = null
    private var job: Job? = null
    var slots by mutableStateOf(emptyList<SettingsEntry>())
        private set
    var depth by mutableFloatStateOf(0f)
        private set
    var popping by mutableStateOf(false)
        private set
    val moving get() = slots.size > 1
    val rootBelow get() = moving && slots.first().page.key == "settings:index"
    fun navSelection(fallback: Int) = if (rootBelow) 3 else fallback
    val reveal = derivedStateOf { (1f - depth).coerceIn(0f, 1f) }

    // Retain only the confirmed ancestry. Previews never visit the business
    // trail, mutate the saved-page history or publish a route.
    private val parents = mutableMapOf<List<String>, SettingsEntry>()
    private var awaiting: SettingsEntry? = null
    private var owner = 0L
    private var dragging = false

    fun parentOf(entry: SettingsEntry) = parents[entry.path.dropLast(1)]

    suspend fun back(origin: SettingsEntry, events: Flow<BackEventCompat>, commit: () -> Unit) {
        val parent = parentOf(origin)
        val ticket = ++owner
        fun traceReturn(phase:String) = onReturn(phase,ticket,origin)
        traceReturn("start")
        var anchor: Float? = null
        var lastAt = 0L
        var velocity = 0f
        fun current() = ticket == owner && confirmed?.path == origin.path && awaiting == null
        try {
            events.collect { event ->
                if (!current() || parent == null) return@collect
                val g = event.progress.coerceIn(0f, 1f)
                if (anchor == null) {
                    if (g == 0f) return@collect
                    job?.cancel()
                    traceMotion("motion-settings-drag")
                    anchor = depth
                    dragging = true
                    popping = true
                    slots = listOf(parent) + slots.filter { it.above(parent) }
                }
                val now = (System.nanoTime() / 1_000_000L)
                val position = (anchor - g).coerceAtLeast(parent.level.toFloat())
                if (lastAt != 0L && now > lastAt) velocity = (position - depth) * 1000f / (now - lastAt)
                depth = position
                lastAt = now
            }
            currentCoroutineContext().ensureActive()
        } catch (cancelled: CancellationException) {
            if (current() && dragging) {
                traceReturn("cancel")
                traceMotion("motion-settings-cancel")
                dragging = false
                popping = false
                runTo(origin, interrupted = true)
            }
            throw cancelled
        }
        if (!current()) return
        traceReturn("commit")
        if (parent != null && anchor != null) {
            dragging = false
            traceMotion("motion-settings-commit")
            awaiting = parent
            val seed = if ((System.nanoTime() / 1_000_000L) - lastAt > 100L) 0f else velocity
            runTo(parent, interrupted = true, velocity = settingsReleaseVelocity(depth - parent.level, seed))
        }
        // A zero-event back dispatches immediately. For a gesture the host
        // owns the remaining motion, even if the leaving handler is disposed.
        commit()
    }

    fun accept(next: SettingsEntry?, reduced: Boolean) {
        val old = confirmed
        // The host also commits unrelated footer and playback changes. Only a new
        // model or a reduced-motion override needs to reconcile the path again.
        if (old === next && !reduced) return
        if (next == null || reduced || old?.path != next.path) {
            if (dragging) traceMotion("motion-settings-superseded")
            owner++
            dragging = false
        }
        confirmed = next
        if (next == null) parents.clear() else {
            parents.keys.removeAll { it != next.path.take(it.size) }
            parents[next.path] = next
        }
        if (next == null || old == null || reduced) {
            awaiting = null
            rest(next)
            return
        }
        if (next.path == old.path) {
            slots = slots.map { if (it.path == next.path) next else it }
            return
        }
        val expected = awaiting
        awaiting = null
        if (expected?.path == next.path) {
            // Confirmation updates the live model only. The release animation
            // might have finished already or still be moving.
            slots = slots.map { if (it.path == next.path) next else it }
            return
        }
        // A replacement at the same depth is not a new back-stack entry.
        if (!next.above(old) && !old.above(next)) {
            rest(next)
            return
        }
        val interrupted = moving
        popping = old.above(next)
        slots = if (popping) listOf(next) + slots.filter { it.above(next) }
                else slots.filter { next.above(it) } + next
        runTo(next, interrupted)
    }

    private fun rest(entry: SettingsEntry?) {
        job?.cancel()
        job = null
        depth = entry?.level?.toFloat() ?: 0f
        slots = listOfNotNull(entry)
        popping = false
    }

    private fun runTo(target: SettingsEntry, interrupted: Boolean, velocity: Float = 0f) {
        job?.cancel()
        val end = target.level.toFloat()
        val start = depth
        if (start == end) {
            traceMotion("motion-settings-at-endpoint")
            return rest(target)
        }
        job = scope.launch {
            traceMotion(when {
                interrupted && popping -> "motion-settings-live-spring-pop"
                interrupted -> "motion-settings-live-spring-forward"
                popping -> "motion-settings-miuix-tween-pop"
                else -> "motion-settings-miuix-tween-push"
            })
            animate(start, end, initialVelocity = velocity, animationSpec = if (interrupted) TingYuMotion.MiuixNavLiveSpring
                else tween(TingYuMotion.MiuixNavProgrammaticMs, easing = TingYuMotion.MiuixNavProgrammaticEasing)
            ) { value, _ -> depth = value }
            depth = end
            slots = listOf(slots.firstOrNull { it.path == target.path } ?: target)
            popping = false
        }
    }
}
