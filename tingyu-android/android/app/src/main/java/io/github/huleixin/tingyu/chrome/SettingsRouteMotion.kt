package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.TingYuMotion

import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.Transition
import androidx.compose.animation.core.SeekableTransitionState
import androidx.compose.animation.core.rememberTransition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf

// SettingsRouteMotion.kt: one confirmed-route transition for phone and tablet settings.
internal val LocalSettingsNavigationBack = staticCompositionLocalOf { false }
internal val LocalSettingsTransitionBlurPaused = compositionLocalOf { false }

internal data class SettingsRouteMotion(
    val transition: Transition<NativePage?>,
    val layers: SettingsLayers,
    private val latestPagesByRoute: Map<String, NativePage> = emptyMap(),
    private val liveLibraryPage: NativePage? = null,
) {
    fun latestPageFor(candidate: NativePage): NativePage =
        if (liveLibraryPage != null && candidate.key.startsWith("library:")) liveLibraryPage
        else latestPagesByRoute[NativeMotionPolicy.pageRouteKey(candidate.key)] ?: candidate
}

private fun settingsMotionRouteKey(page: NativePage?): String? =
    page?.let { NativeMotionPolicy.pageRouteKey(it.key) }

// The outer transition continues to own tabs, external entry and the tablet.
// Phone settings use one content slot with stable, keyed children. No second
// EnterExit animation runs on the depth axis.
@Composable
internal fun rememberSettingsRouteMotion(
    page: NativePage?,
    entry: SettingsEntry?,
    reduced: Boolean,
    backwards: Boolean,
    libraryDirectory: NativePage? = null,
): SettingsRouteMotion {
    // A split library occupies one outer slot, including while it exits. Feed
    // that slot the latest actual page, without aliasing any business keys.
    val anchor = libraryDirectory ?: page
    val destination = remember(settingsMotionRouteKey(anchor)) { anchor }
    val latestPages = remember { mutableStateMapOf<String, NativePage>() }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val layers = remember {
        SettingsLayers(scope) { phase, id ->
            if (NavigationTiming.enabled()) NavigationTiming.settingsTransition(phase, id)
        }
    }
    SideEffect {
        if (page != null && anchor != null) latestPages[NativeMotionPolicy.pageRouteKey(anchor.key)] = page
        layers.accept(entry, reduced, backwards)
    }
    val seekState = remember { SeekableTransitionState(destination) }
    val transition = rememberTransition(seekState, label = "native-route")
    LaunchedEffect(destination) {
        if (seekState.currentState != destination || seekState.targetState != destination) {
            seekState.animateTo(destination)
        }
    }
    // A stable shell can skip its subtree if the only new value arrives in
    // SideEffect. Pass the current detail directly, keeping the map for exits.
    return SettingsRouteMotion(transition, layers, latestPages, if (libraryDirectory != null) page else null)
}

/** Settings depth changes share the page clock. Outside settings the existing footer owns motion. */
@Composable
internal fun SettingsRouteMotion.navPresence(
    fallback: State<Float>,
    reduced: Boolean,
    settingsFooterEligible: Boolean,
): State<Float> {
    // Phone layers already expose the clip boundary. Do not register a
    // parallel, unused transition animation for these slots.
    if (!settingsFooterEligible) return fallback
    val presence = transition.animateFloat(
        transitionSpec = {
            if (!reduced && initialState?.id == "settings" && targetState?.id == "settings")
                tween(TingYuMotion.MiuixNavProgrammaticMs, easing = TingYuMotion.MiuixNavProgrammaticEasing) else snap()
        },
        label = "settings-nav-presence",
    ) { if (it?.key == "settings:index") 1f else 0f }
    return if (transition.currentState?.id == "settings" &&
        transition.targetState?.id == "settings") presence else fallback
}

/** Full-size opaque pages move in opposite directions without changing their measured bounds. */
@Composable internal fun nativeRouteDirection(): Int =
    if (androidx.compose.ui.platform.LocalLayoutDirection.current == androidx.compose.ui.unit.LayoutDirection.Rtl) -1 else 1

internal fun AnimatedContentTransitionScope<*>.settingsPageTransform(back: Boolean, reduced: Boolean, direction: Int): ContentTransform {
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
        (slideInHorizontally(slide) { -direction * it / 4 } + fadeIn(fade, initialAlpha = .9f) togetherWith
            slideOutHorizontally(slide) { direction * it })
            .apply { targetContentZIndex = -1f }
    } else {
        slideInHorizontally(slide) { direction * it } togetherWith
            (slideOutHorizontally(slide) { -direction * it / 4 } + fadeOut(fade, targetAlpha = .9f))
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

@Composable
internal fun SettingsBackHandler(enabled: Boolean = true, onBack: () -> Unit) {
    BackHandler(enabled = enabled, onBack = onBack)
}

// Keep slots stable on reversal. The scene z-index determines draw order.
@Composable
internal fun SettingsFrames(
    slots: List<SettingsEntry>,
    outer: NativePage?,
    split: Boolean,
    content: @Composable (SettingsEntry?, NativePage?) -> Unit,
) {
    val frames = if (slots.isEmpty()) listOf(null) else slots.asReversed()
    for (frame in frames) {
        val page = frame?.page ?: outer
        androidx.compose.runtime.key(if (!split && page?.id == "settings") page.key else null) {
            content(frame, page)
        }
    }
}

// Share the existing route clock. The browsing model held under a full player
// is not the visual parent of an editor opened directly from that player.
@Composable
internal fun SettingsRouteMotion.stageCoverage(active: Boolean, reduced: Boolean): State<Float> =
    transition.animateFloat(
        transitionSpec = {
            if (active && !reduced) tween(TingYuMotion.MiuixNavProgrammaticMs, easing = TingYuMotion.MiuixNavProgrammaticEasing)
            else snap()
        }, label = "stage-settings-cover",
    ) { if (it?.id == "settings") 1f else 0f }
