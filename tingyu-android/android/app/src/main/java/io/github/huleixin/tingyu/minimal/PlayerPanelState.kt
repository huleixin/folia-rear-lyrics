package io.github.huleixin.tingyu.minimal

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import io.github.huleixin.tingyu.chrome.ClassicPlayerFrame
import io.github.huleixin.tingyu.chrome.SaltPlayerTimeline
import io.github.huleixin.tingyu.chrome.TingYuMotion
import io.github.huleixin.tingyu.minimal.immersive.immersiveSettleSpec
import androidx.compose.runtime.*
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

// android/app/src/main/java/io/github/huleixin/tingyu/minimal/PlayerPanelState.kt
/** One owner for style-specific motion; routing commits only at the mini-player endpoint. */
internal class PlayerPanelState(private val scope: CoroutineScope) {
    var progress by mutableFloatStateOf(1f); private set
    var dragging by mutableStateOf(false); private set
    var collapsePending by mutableStateOf(false); private set
    var initialized by mutableStateOf(false); private set
    var awaitingEntry by mutableStateOf(false); private set
    var classicFrame by mutableStateOf<ClassicPlayerFrame?>(null); private set
    private var classic = false
    private var dragFrame: ClassicPlayerFrame? = null
    private var dragStart = 1f
    private var animation: Job? = null
    private var target = 1f
    private var cancelTarget = 1f
    private var dragRange = 1f

    fun useClassicMotion(value: Boolean) {
        if (classic == value) return
        classic = value
        dragFrame = if (dragging && value) ClassicPlayerFrame.Collapsed.blend(ClassicPlayerFrame.Expanded, progress) else null
        dragStart = progress
        classicFrame = if (value && initialized) ClassicPlayerFrame.Collapsed.blend(ClassicPlayerFrame.Expanded, progress) else null
    }

    fun prepareEntry() {
        if (initialized) return
        adopt(0f)
        awaitingEntry = true
    }

    /** Keep the prepared/dragged pose across the asynchronous route commit and detail visits. */
    fun syncRoute(inPlayer: Boolean, pendingEntry: Boolean, retainedVisit: Boolean) {
        if (!inPlayer && !pendingEntry && !retainedVisit) reset()
    }

    fun open(reduced: Boolean) {
        if (!initialized) adopt(0f)
        if (classic && progress == 0f) animateClassic(opening = true, reduced = reduced)
        else animate(1f, 0f, reduced)
    }

    fun adopt(value: Float) {
        if (initialized) return
        initialized = true
        progress = value
        target = 1f
        classicFrame = if (classic) ClassicPlayerFrame.Collapsed.blend(ClassicPlayerFrame.Expanded, value) else null
    }

    fun beginDrag(cancelTo: Float? = null) {
        cancelTarget = cancelTo ?: target
        animation?.cancel(); awaitingEntry = false; collapsePending = false; dragging = true
        classicFrame?.let {
            // Catch the visual shell position, not the elapsed entry clock.
            progress = it.channels[0]; dragStart = progress; dragFrame = it
        }
    }
    fun dragBy(deltaY: Float, range: Float) {
        if (!dragging) beginDrag()
        dragRange = range.coerceAtLeast(1f)
        progress = (progress - deltaY / dragRange).coerceIn(0f, 1f)
        classicFrame = dragFrame?.dragged(dragStart, progress)
    }
    fun release(velocityY: Float, canceled: Boolean = false, reduced: Boolean = false) {
        val end = if (canceled) cancelTarget else releaseTarget(progress, velocityY)
        animate(end, if (canceled) 0f else -velocityY / dragRange, reduced)
    }
    fun close(reduced: Boolean) {
        adopt(1f)
        if (classic && progress > 0f) animateClassic(false, reduced) else animate(0f, 0f, reduced)
    }
    fun reset() {
        animation?.cancel(); dragging = false; collapsePending = false
        initialized = false; awaitingEntry = false; progress = 1f; target = 1f
        classicFrame = null; dragFrame = null
    }
    fun consumeCollapse() { collapsePending = false }

    /** Clicks keep the recorded independent classic curves; gestures use the captured frame. */
    private fun animateClassic(opening: Boolean, reduced: Boolean) {
        beginSettle(if (opening) 1f else 0f)
        val start = classicFrame ?: ClassicPlayerFrame.Expanded
        animation = scope.launch {
            if (!reduced) {
                val duration = if (opening) SaltPlayerTimeline.ClassicOpenMs else SaltPlayerTimeline.ExitMs
                Animatable(0f).animateTo(1f, tween(duration, easing = LinearEasing)) {
                    val frame = if (opening) {
                        ClassicPlayerFrame.openingAt(value * SaltPlayerTimeline.ClassicOpenMs)
                    } else {
                        start.closing(value)
                    }
                    classicFrame = if (classic) frame else null
                    progress = frame.channels[0].coerceIn(0f, 1f)
                }
            }
            finishSettle(if (opening) 1f else 0f)
        }
    }

    private fun animate(end: Float, velocity: Float, reduced: Boolean) {
        beginSettle(end)
        val startProgress = progress
        val startFrame = classicFrame
        animation = scope.launch {
            if (!reduced) {
                // A late entry interruption may already have full bounds while fades are unfinished.
                if (startFrame != null && kotlin.math.abs(end - startProgress) < .0001f) {
                    val endFrame = if (end == 1f) ClassicPlayerFrame.Expanded else ClassicPlayerFrame.Collapsed
                    Animatable(0f).animateTo(1f, tween(TingYuMotion.ControlFadeMs)) {
                        if (classic) classicFrame = startFrame.blend(endFrame, value)
                    }
                } else {
                    val clock = Animatable(progress)
                    clock.animateTo(end, immersiveSettleSpec(), initialVelocity = velocity) {
                        progress = value.coerceIn(0f, 1f)
                        if (classic) classicFrame = startFrame?.dragged(startProgress, progress)
                            ?: ClassicPlayerFrame.Collapsed.blend(ClassicPlayerFrame.Expanded, progress)
                    }
                }
            }
            finishSettle(end)
        }
    }

    private fun beginSettle(end: Float) {
        animation?.cancel()
        target = end
        awaitingEntry = false
        dragging = false
        collapsePending = false
        dragFrame = null
    }

    private fun finishSettle(end: Float) {
        progress = end
        classicFrame = if (!classic) null else if (end == 1f) ClassicPlayerFrame.Expanded else ClassicPlayerFrame.Collapsed
        collapsePending = end == 0f
    }

    companion object {
        fun releaseTarget(progress: Float, velocityY: Float): Float = when {
            velocityY <= -1200f -> 1f
            velocityY >= 1200f -> 0f
            progress >= .5f -> 1f
            else -> 0f
        }
    }
}
