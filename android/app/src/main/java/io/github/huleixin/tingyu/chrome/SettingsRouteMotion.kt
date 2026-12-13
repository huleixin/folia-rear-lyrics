package io.github.huleixin.tingyu.chrome

import androidx.activity.BackEventCompat
import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.Transition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.snap
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import kotlinx.coroutines.flow.Flow

// SettingsRouteMotion.kt: one confirmed-route transition for phone and tablet settings.
internal val LocalSettingsNavigationBack = staticCompositionLocalOf { false }
internal val LocalSettingsTransitionBlurPaused = compositionLocalOf { false }
internal typealias SettingsBackSeek = suspend (Flow<BackEventCompat>, () -> Unit) -> Unit
internal val LocalSettingsPredictiveBack = staticCompositionLocalOf<SettingsBackSeek?> { null }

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

/** Let Compose finish or undo a seek while the bridge confirms the destination. */
@Composable
internal fun rememberSettingsRouteMotion(page: NativePage?): SettingsRouteMotion {
    // The confirmed route is the sole animation target. Compose owns cancellation
    // and retargeting; no seek coroutine or delayed recovery can overwrite it.
    // Change the clock in the same composition as the confirmed page and footer.
    // Model revisions keep their route instance and update its live content below.
    val destination = remember(settingsMotionRouteKey(page)) { page }
    val latestPages = remember { mutableStateMapOf<String, NativePage>() }
    SideEffect { page?.let { latestPages[NativeMotionPolicy.pageRouteKey(it.key)] = it } }
    val transition = androidx.compose.animation.core.updateTransition(destination, label = "native-route")
    return SettingsRouteMotion(transition, false, null, latestPages)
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
                tween(TingYuMotion.SettingsPageMs, easing = TingYuMotion.Emphasized) else snap()
        },
        label = "settings-nav-presence",
    ) { if (it?.key == "settings:index") 1f else 0f }
    return if (settingsFooterEligible && transition.currentState?.id == "settings" &&
        transition.targetState?.id == "settings") presence else fallback
}

/** Full-size opaque pages move in opposite directions without changing their measured bounds. */
internal fun AnimatedContentTransitionScope<*>.settingsPageTransform(back: Boolean, reduced: Boolean): ContentTransform {
    if (reduced) return (EnterTransition.None togetherWith ExitTransition.None).using(null)
    val motion = tween<androidx.compose.ui.unit.IntOffset>(TingYuMotion.SettingsPageMs, easing = TingYuMotion.Emphasized)
    return (if (back) {
        (slideInHorizontally(motion) { -it / 4 } togetherWith slideOutHorizontally(motion) { it })
            .apply { targetContentZIndex = -1f }
    } else {
        slideInHorizontally(motion) { it } togetherWith slideOutHorizontally(motion) { -it / 4 }
    }).using(null)
}

/** Pure-layer settings transition: holds both route slots alive for SettingsPageMs while graphicsLayer owns translationX. */
internal fun AnimatedContentTransitionScope<*>.settingsLayerTransform(back: Boolean, reduced: Boolean): ContentTransform {
    if (reduced) return (EnterTransition.None togetherWith ExitTransition.None).using(null)
    val hold = tween<Float>(TingYuMotion.SettingsPageMs, easing = LinearEasing)
    return (scaleIn(hold, initialScale = 1f) togetherWith scaleOut(hold, targetScale = 1f))
        .apply { if (back) targetContentZIndex = -1f }
        .using(null)
}

/** Modal dismissals keep their own priority; only a real page pop seeks the shared route clock. */
@Composable
internal fun SettingsBackHandler(enabled: Boolean = true, predictive: Boolean = true, onBack: () -> Unit) {
    // All settings mechanisms use the same commit-only boundary. At progress 1 a
    // seek preview could fully expose the parent before release, and mounts its
    // state hosts; neither is necessary for the existing confirmed pop animation.
    BackHandler(enabled = enabled, onBack = onBack)
}
