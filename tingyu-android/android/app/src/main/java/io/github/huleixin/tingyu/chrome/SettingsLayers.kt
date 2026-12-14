package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
import androidx.compose.runtime.*
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Identities are supplied by the settings store (plus any native-only pushes).
 * A revision of an editor model is not an extra level. */
internal data class SettingsEntry(val path: List<String>, val page: NativePage, val plane: Int = path.lastIndex) {
    val level get() = path.lastIndex
    fun above(parent: SettingsEntry) = level > parent.level && path.take(parent.path.size) == parent.path
}

// Only the three fullscreen flags produce child routes. Dialogs, local
// tabs, form revisions and the history-presence flag stay in the same slot.
internal fun settingsScenePath(path: List<String>, key: String): List<String> {
    if (":editor:" !in key || path.isEmpty() || !key.startsWith(path.last())) return path
    val flags = key.substringAfter(":editor:").split(':', limit = 4)
    return buildList {
        addAll(path)
        if (flags.getOrNull(0) == "true") add("editor:stage")
        if (flags.getOrNull(1) == "true") add("editor:stage-theme")
        if (flags.getOrNull(2) == "true") add("editor:theme-park")
    }
}

internal fun settingsOffset(relativeDepth: Float): Float =
    if (relativeDepth < 0) (-relativeDepth).coerceAtMost(1f) else -.25f * relativeDepth.coerceAtMost(1f)

// SettingsFrames paints the accepted slots. A new route is accepted in SideEffect,
// so for one composition the requested root can disagree with the painted root.
internal enum class SettingsDockPhase(val visible: Boolean, val interactive: Boolean) {
    Covered(false, false), Underlay(true, false), Root(true, true)
}

internal fun settingsDockPhase(firstKey: String?, moving: Boolean, requestedRoot: Boolean): SettingsDockPhase {
    val showingRoot = firstKey?.let { it == "settings:index" } ?: requestedRoot
    return when {
        !showingRoot -> SettingsDockPhase.Covered
        moving || !requestedRoot -> SettingsDockPhase.Underlay
        else -> SettingsDockPhase.Root
    }
}

// Stack depth describes real ancestry. Adjacent visual planes always cover
// exactly one viewport, even for a direct jump or a same-depth replacement.
@Stable
internal class SettingsLayers(
    private val scope: CoroutineScope,
    private val trace: (String, String) -> Unit = { _, _ -> },
) {
    private var confirmed: SettingsEntry? = null
    private var job: Job? = null
    private var sequence = 0L
    private var activeId = ""
    private var loggedRefresh = false
    var slots by mutableStateOf(emptyList<SettingsEntry>())
        private set
    var depth by mutableFloatStateOf(0f)
        private set
    var popping by mutableStateOf(false)
        private set
    val moving get() = slots.size > 1
    val rootBelow get() = moving && slots.first().page.key == "settings:index"
    fun navSelection(fallback: Int) = if (rootBelow) 3 else fallback
    val reveal = derivedStateOf { (1f + (slots.firstOrNull()?.plane ?: 0) - depth).coerceIn(0f, 1f) }

    private fun route(entry: SettingsEntry?) = entry?.path?.hashCode()?.toUInt()?.toString(36) ?: "none"

    fun accept(next: SettingsEntry?, reduced: Boolean, backwards: Boolean = false) {
        val old = confirmed
        if (old === next && (!reduced || !moving)) return
        confirmed = next
        if (old != null && next != null && old.path == next.path && !(reduced && moving)) {
            slots = slots.map { if (it.path == next.path) next.copy(plane = it.plane) else it }
            if (!loggedRefresh) trace("skip-model", "$sequence:${route(next)}")
            loggedRefresh = true
            return
        }
        loggedRefresh = false
        job?.cancel()
        job = null
        if (moving) trace("interrupted", activeId)
        activeId = "${++sequence}:${route(old)}:${route(next)}"
        if (next == null || old == null || reduced || next.page.key == old.page.key) {
            trace(when {
                reduced -> "skip-reduced"
                old != null && next != null -> "skip-same-page"
                else -> "skip-outer"
            }, activeId)
            settle(next)
            return
        }
        popping = old.above(next) || (!next.above(old) && backwards)
        val liveTarget = slots.find { it.path == next.path || it.page.key == next.page.key }
        if (liveTarget != null) {
            // Reverse in place. No jumping to the endpoint on a second Back.
            slots = slots.map { if (it === liveTarget) next.copy(plane = it.plane) else it }
        } else {
            val origin = slots.first { it.path == old.path }.plane
            val destination = origin + if (popping) -1 else 1
            val layer = next.copy(plane = destination)
            slots = if (popping) listOf(layer) + slots.filter { it.plane >= origin }
                    else slots.filter { it.plane <= origin } + layer
        }
        val start = depth
        val end = slots.first { it.path == next.path }.plane.toFloat()
        if (start == end) {
            trace("skip-endpoint", activeId)
            settle(next)
            return
        }
        val id = activeId
        trace(if (popping) "miuix-tween-pop" else "miuix-tween-push", id)
        job = scope.launch {
            var first = true
            animate(start, end, animationSpec = tween(
                TingYuMotion.MiuixNavProgrammaticMs, easing = TingYuMotion.MiuixNavProgrammaticEasing
            )) { value, _ ->
                depth = value
                if (first && start != value) {
                    trace("first-change", id)
                    first = false
                }
            }
            if (id == activeId) {
                settle(confirmed)
                trace("end", id)
            }
        }
    }

    private fun settle(entry: SettingsEntry?) {
        depth = entry?.level?.toFloat() ?: 0f
        slots = listOfNotNull(entry)
        popping = false
    }
}
