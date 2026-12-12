package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.core.animate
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

/** A single depth coordinate for all visible phone settings slots. Keep departing
 * entries until the driver settles, including when a new command interrupts it. */
@Stable
internal class SettingsLayers(private val scope: CoroutineScope) {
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

    fun accept(next: SettingsEntry?, reduced: Boolean) {
        val old = confirmed
        confirmed = next
        if (next == null || old == null || reduced) {
            rest(next)
            return
        }
        if (next.path == old.path) {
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

    private fun runTo(target: SettingsEntry, interrupted: Boolean) {
        job?.cancel()
        val end = target.level.toFloat()
        val start = depth
        if (start == end) return rest(target)
        job = scope.launch {
            animate(start, end, animationSpec = if (interrupted) TingYuMotion.MiuixNavLiveSpring
                else tween(TingYuMotion.MiuixNavProgrammaticMs, easing = TingYuMotion.MiuixNavProgrammaticEasing)
            ) { value, _ -> depth = value }
            depth = end
            slots = listOf(slots.firstOrNull { it.path == target.path } ?: target)
            popping = false
        }
    }
}
