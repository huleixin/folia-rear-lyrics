package io.github.huleixin.tingyu.minimal.ui

import io.github.huleixin.tingyu.chrome.TingYuMotion

import android.os.Build
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import com.kyant.backdrop.drawBackdrop
import com.kyant.backdrop.effects.blur
import kotlinx.coroutines.delay

private const val CONTROLS_IDLE_MS = 5000L

@Composable
internal fun MinimalLandscapeLyrics(
    trackKey: String,
    active: Boolean,
    playing: Boolean,
    keepControls: Boolean,
    reducedMotion: Boolean,
    modifier: Modifier = Modifier,
    lyrics: @Composable () -> Unit,
    controls: @Composable (Modifier) -> Unit,
) {
    var revealed by remember(trackKey) { mutableStateOf(true) }
    var touchingControls by remember { mutableStateOf(false) }
    val pinned = !playing || keepControls
    val shown = revealed || pinned
    LaunchedEffect(active, pinned, shown, touchingControls, trackKey) {
        if (!active || pinned) {
            revealed = true
        } else if (shown && !touchingControls) {
            delay(CONTROLS_IDLE_MS)
            revealed = false
        }
    }

    val transition = remember { MutableTransitionState(shown) }
    transition.targetState = shown
    val controlsPresent = shown || transition.currentState
    val treatment = animateFloatAsState(
        targetValue = if (shown) 1f else 0f,
        animationSpec = if (reducedMotion) snap() else tween(if (shown) TingYuMotion.ControlFadeMs else TingYuMotion.MediumMs),
        label = "landscape-lyric-treatment",
    )
    val backdrop = rememberLayerBackdrop()
    val capture = active && controlsPresent && Build.VERSION.SDK_INT >= 31 &&
        LocalView.current.isHardwareAccelerated
    var controlsHeight by remember { mutableIntStateOf(0) }
    val softenLyrics = if (!controlsPresent) Modifier else Modifier
        .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
        .drawWithCache {
            val amount = treatment.value
            val overlayTop = size.height - if (controlsHeight > 0) controlsHeight.toFloat() else 149.dp.toPx()
            val fadeStart = (overlayTop - 12.dp.toPx()).coerceAtLeast(0f)
            val fadeEnd = (overlayTop + 30.dp.toPx()).coerceAtLeast(fadeStart + 1f)
            val mask = Brush.verticalGradient(
                colors = listOf(Color.Black, Color.Black.copy(alpha = 1f - amount)),
                startY = fadeStart, endY = fadeEnd,
            )
            onDrawWithContent {
                drawContent()
                if (amount > 0f) drawRect(mask, blendMode = BlendMode.DstIn)
            }
        }

    val revealOnTap = if (shown || !active) Modifier else Modifier
        .semantics {
            customActions = listOf(CustomAccessibilityAction("显示播放控制") {
                revealed = true
                true
            })
        }
        .pointerInput(Unit) {
            awaitEachGesture {
                val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                var moved = false
                while (true) {
                    val event = awaitPointerEvent(PointerEventPass.Initial)
                    val change = event.changes.firstOrNull { it.id == down.id } ?: break
                    moved = moved || event.changes.count { it.pressed } > 1 ||
                        (change.position - down.position).getDistance() > viewConfiguration.touchSlop
                    if (!change.pressed) {
                        if (!moved) {
                            // A reveal tap must not also seek to the lyric it touches.
                            change.consume()
                            revealed = true
                        }
                        break
                    }
                }
            }
        }
    Box(modifier) {
        Box(Modifier.fillMaxSize().then(revealOnTap).then(softenLyrics)
            // Capture the text inside the sharp-text mask. The cover and ambience are not in this layer.
            .then(if (capture) Modifier.layerBackdrop(backdrop) else Modifier)) {
            // The lyric viewport and focus stay identical through the fade.
            CompositionLocalProvider(LocalMinimalLyricBottomOverlay provides 142.dp) {
                lyrics()
            }
        }
        AnimatedVisibility(
            visibleState = transition,
            modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth(),
            enter = fadeIn(if (reducedMotion) snap() else tween(TingYuMotion.ControlFadeMs)),
            exit = fadeOut(if (reducedMotion) snap() else tween(TingYuMotion.MediumMs)),
        ) {
            Box {
                if (capture) {
                    Box(Modifier.matchParentSize()
                        .graphicsLayer {
                            alpha = .36f
                            compositingStrategy = CompositingStrategy.Offscreen
                        }
                        .drawWithCache {
                            val feather = Brush.verticalGradient(
                                0f to Color.Transparent, .32f to Color.Black, 1f to Color.Black,
                            )
                            onDrawWithContent {
                                drawContent()
                                drawRect(feather, blendMode = BlendMode.DstIn)
                            }
                        }
                        .drawBackdrop(
                            backdrop, shape = { RectangleShape }, effects = { blur(16.dp.toPx()) },
                            highlight = null, shadow = null, innerShadow = null,
                        ))
                }
                controls(Modifier.onSizeChanged { controlsHeight = it.height }
                    .padding(top = 7.dp)
                    .testTag("minimal-landscape-controls")
                    .pointerInput(Unit) {
                        awaitEachGesture {
                            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                            touchingControls = true
                            try {
                                do {
                                    val pointer = awaitPointerEvent(PointerEventPass.Initial)
                                        .changes.firstOrNull { it.id == down.id }
                                } while (pointer?.pressed == true)
                            } finally {
                                touchingControls = false
                            }
                        }
                    })
            }
        }
    }
}
