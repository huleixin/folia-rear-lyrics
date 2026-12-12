package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.TingYuMotion

import androidx.activity.BackEventCompat
import androidx.activity.compose.PredictiveBackHandler
import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.SeekableTransitionState
import androidx.compose.animation.core.Transition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.rememberTransition
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.staticCompositionLocalOf
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.withContext

// SettingsRouteMotion.kt: one confirmed-route transition for phone and tablet settings.
internal val LocalSettingsNavigationBack = staticCompositionLocalOf { false }
internal val LocalSettingsTransitionBlurPaused = compositionLocalOf { false }
internal typealias SettingsBackSeek = suspend (Flow<BackEventCompat>, () -> Unit) -> Unit
internal val LocalSettingsPredictiveBack = compositionLocalOf<SettingsBackSeek?> { null }

internal data class SettingsRouteMotion(
    val transition: Transition<NativePage?>,
    val isPopping: Boolean,
    val predictiveBack: SettingsBackSeek?,
    private val latestPagesByRoute: Map<String, NativePage> = emptyMap(),
) {
    fun latestPageFor(candidate: NativePage): NativePage =
        latestPagesByRoute[NativeMotionPolicy.pageRouteKey(candidate.key)] ?: candidate
}

private fun settingsMotionRouteKey(page: NativePage?): String? =
    page?.let { NativeMotionPolicy.pageRouteKey(it.key) }

private data class PendingSettingsBack(
    val parent: NativePage,
    val commit: () -> Unit,
)

/**
 * Settings route clock.
 *
 * Miuix's programmatic depth transition is one 500 ms NavSettleEasing clock; the
 * predictive-back preview must be able to drive that same clock into an earlier
 * state without committing the route. [SeekableTransitionState] therefore owns
 * the confirmed destination, and [parentPage] is only the preview target for a
 * gesture. No non-settings route uses this clock.
 */
@Composable
internal fun rememberSettingsRouteMotion(
    page: NativePage?,
    parentPage: NativePage? = null,
    predictiveEnabled: Boolean = false,
): SettingsRouteMotion {
    // The confirmed route is the sole normal animation target. Model revisions
    // keep the route instance and update their live content below; a seek only
    // moves the clock and is committed by the back owner.
    val destination = remember(settingsMotionRouteKey(page)) { page }
    val latestPages = remember { mutableStateMapOf<String, NativePage>() }
    SideEffect { page?.let { latestPages[NativeMotionPolicy.pageRouteKey(it.key)] = it } }
    val seekState = remember { SeekableTransitionState(destination) }
    val transition = rememberTransition(seekState, label = "native-route")
    LaunchedEffect(destination) {
        if (seekState.currentState != destination) seekState.animateTo(destination)
    }

    val latestParent = rememberUpdatedState(parentPage)
    val latestDestination = rememberUpdatedState(destination)
    val pendingBack = remember { mutableStateOf<PendingSettingsBack?>(null) }
    // The release animation must outlive the page-level PredictiveBackHandler:
    // when the seek reaches the parent, AnimatedContent may dispose the outgoing
    // slot, and that disposal cancels the gesture coroutine. Host-owned finish
    // keeps the route clock authoritative and commits after the settle frame.
    LaunchedEffect(pendingBack.value) {
        val request = pendingBack.value ?: return@LaunchedEffect
        try {
            seekState.animateTo(request.parent, TingYuMotion.MiuixNavLiveSpring)
            pendingBack.value = null
            request.commit()
        } catch (cancelled: CancellationException) {
            pendingBack.value = null
            throw cancelled
        }
    }
    val predictiveBack: SettingsBackSeek? = remember(seekState, parentPage, predictiveEnabled) {
        if (!predictiveEnabled || parentPage == null) null else {
            val seek: SettingsBackSeek = { progress, commit ->
                val origin = latestDestination.value
                val parent = latestParent.value
                if (parent == null || origin == null || origin == parent) {
                    commit()
                } else {
                    var hadProgress = false
                    try {
                        progress.collect { event ->
                            hadProgress = true
                            seekState.seekTo(event.progress.coerceIn(0f, 1f), parent)
                        }
                        if (hadProgress) {
                            pendingBack.value = PendingSettingsBack(parent, commit)
                        } else {
                            // A hardware/button back has no gesture progress. Commit
                            // immediately and let the normal 500 ms route clock play,
                            // instead of starting the live gesture spring at zero.
                            pendingBack.value = null
                            commit()
                        }
                    } catch (cancelled: CancellationException) {
                        pendingBack.value = null
                        // The gesture was cancelled: the coroutine is already cancelled,
                        // so the return-to-origin clock must run outside its Job.
                        withContext(NonCancellable) {
                            seekState.animateTo(origin, TingYuMotion.MiuixNavLiveSpring)
                        }
                        throw cancelled
                    }
                }
            }
            seek
        }
    }
    return SettingsRouteMotion(transition, false, predictiveBack, latestPages)
}

/** Settings depth changes share the page clock. Outside settings the existing footer owns motion. */
@Composable
internal fun SettingsRouteMotion.navPresence(
    fallback: State<Float>,
    reduced: Boolean,
    settingsFooterEligible: Boolean,
): State<Float> {
    val presence = transition.animateFloat(
        transitionSpec = {
            if (!reduced && initialState?.id == "settings" && targetState?.id == "settings")
                tween(TingYuMotion.MiuixNavProgrammaticMs, easing = TingYuMotion.MiuixNavProgrammaticEasing) else snap()
        },
        label = "settings-nav-presence",
    ) { if (it?.key == "settings:index") 1f else 0f }
    return if (settingsFooterEligible && transition.currentState?.id == "settings" &&
        transition.targetState?.id == "settings") presence else fallback
}

/** Full-size opaque pages move in opposite directions without changing their measured bounds. */
internal fun AnimatedContentTransitionScope<*>.settingsPageTransform(back: Boolean, reduced: Boolean): ContentTransform {
    if (reduced) return (EnterTransition.None togetherWith ExitTransition.None).using(null)
    // Miuix MiuixDefault (miuix-nav/.../transition/NavTransitions.kt): entering page
    // full-width, covered page 25% parallax + alpha .9. The 500 ms NavSettleEasing
    // curve (NavSettleEasing.kt) is the depth clock, not a second easing on top.
    val slide = tween<androidx.compose.ui.unit.IntOffset>(
        durationMillis = TingYuMotion.MiuixNavProgrammaticMs,
        easing = TingYuMotion.MiuixNavProgrammaticEasing,
    )
    val fade = tween<Float>(
        durationMillis = TingYuMotion.MiuixNavProgrammaticMs,
        easing = TingYuMotion.MiuixNavProgrammaticEasing,
    )
    return (if (back) {
        (slideInHorizontally(slide) { -it / 4 } + fadeIn(fade, initialAlpha = .9f) togetherWith
            slideOutHorizontally(slide) { it })
            .apply { targetContentZIndex = -1f }
    } else {
        slideInHorizontally(slide) { it } togetherWith
            (slideOutHorizontally(slide) { -it / 4 } + fadeOut(fade, targetAlpha = .9f))
    }).using(null)
}

/** Pure-layer settings transition: both slots share the 500 ms route clock; graphicsLayer owns translationX. */
internal fun AnimatedContentTransitionScope<*>.settingsLayerTransform(back: Boolean, reduced: Boolean): ContentTransform {
    if (reduced) return (EnterTransition.None togetherWith ExitTransition.None).using(null)
    // Miuix uses one programmatic NavSettle clock for depth. The hold must not be
    // a second spring or the outgoing slot is disposed before translation lands.
    val hold = tween<Float>(
        durationMillis = TingYuMotion.MiuixNavProgrammaticMs,
        easing = TingYuMotion.MiuixNavProgrammaticEasing,
    )
    return (scaleIn(hold, initialScale = 1f) togetherWith scaleOut(hold, targetScale = 1f))
        .apply { if (back) targetContentZIndex = -1f }
        .using(null)
}

/**
 * Settings page back boundary.
 *
 * Predictive back is only offered by the route-owned current page (the
 * provider is non-null only for that slot). When the page opts out, or the
 * system gesture is unavailable, the existing commit-only behavior remains.
 */
@Composable
internal fun SettingsBackHandler(enabled: Boolean = true, predictive: Boolean = true, onBack: () -> Unit) {
    val seek = if (predictive) LocalSettingsPredictiveBack.current else null
    if (seek != null) {
        val latestOnBack = rememberUpdatedState(onBack)
        PredictiveBackHandler(enabled = enabled) { progress ->
            seek(progress) { latestOnBack.value() }
        }
    } else {
        BackHandler(enabled = enabled, onBack = onBack)
    }
}

