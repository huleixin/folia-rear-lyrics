package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.ScrollState
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import kotlinx.coroutines.flow.first
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.withContext

internal val LocalEditorInteraction = staticCompositionLocalOf<EditorInteraction?> { null }

// Observe, never consume. Only the deferred preview job reads these states.
internal class EditorInteraction(private val scroll: ScrollState) {
    private var touching by mutableStateOf(false)
    private var generation by mutableIntStateOf(0)
    val observe = Modifier.pointerInput(this) {
        try {
            awaitPointerEventScope {
                while (true) {
                    val event = awaitPointerEvent(PointerEventPass.Initial)
                    val down = event.changes.any { it.pressed }
                    if (down != touching) { touching = down; generation++ }
                }
            }
        } finally { touching = false }
    }
    suspend fun idleFrame() {
        var before: Int
        do {
            snapshotFlow { !touching && !scroll.isScrollInProgress }.first { it }
            before = generation
            withFrameNanos { }
        } while (touching || scroll.isScrollInProgress || before != generation)
    }
}

internal val LocalEditorStageSlot = staticCompositionLocalOf<@Composable (TySettingNode) -> Unit> {
    { node -> EditorStagePreview(node) }
}

internal data class EditorFrameKey(val payload: String, val size: IntSize, val density: Int, val night: Int, val fontScale: Float, val orientation: Int = 0) {
    val cacheable get() = size.width > 0 && size.height > 0 && size.width.toLong() * size.height <= 2_200_000 && payload.length <= 128_000
}

// One bounded, configuration-exact snapshot. Never retain a WebView, Activity or page.
private object LastEditorFrame {
    var saved: Pair<EditorFrameKey, ImageBitmap>? = null
    fun find(key: EditorFrameKey) = saved?.takeIf { it.first == key }?.second
}

@Composable
internal fun EditorStagePreview(node: TySettingNode) {
    val identity = LocalSettingsTraceIdentity.current
    val owner = LocalLifecycleOwner.current
    val viewport = LocalSettingsPreviewViewport.current
    val origin = LocalSettingsPreviewOrigin.current
    var size by remember { mutableStateOf(IntSize.Zero) }
    var visible by remember { mutableStateOf(false) }
    var foreground by remember { mutableStateOf(false) }
    LaunchedEffect(owner) {
        owner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            foreground = true
            try { awaitCancellation() } finally { foreground = false }
        }
    }
    val active = visible && foreground && identity.liveEnabled && !LocalWebOverlayActive.current
    val configuration = LocalConfiguration.current
    val frame = EditorFrameKey(node.value, size, configuration.densityDpi, configuration.uiMode, configuration.fontScale, configuration.orientation)
    val base = remember(node.hint) {
        runCatching { Color(android.graphics.Color.parseColor(node.hint)).copy(alpha = 1f) }
            .getOrDefault(Color(0xff15231f))
    }
    var attempt by remember { mutableIntStateOf(0) }
    val placeholder = remember(base) {
        Brush.radialGradient(listOf(lerp(base, Color(0xff64748b), .42f), lerp(base, Color(0xff334155), .25f), base))
    }
    Box(Modifier.fillMaxSize().background(base).onGloballyPositioned { coordinates ->
        size = coordinates.size
        val clip = coordinates.boundsInWindow().intersect(viewport.translate(origin?.invoke() ?: Offset.Zero))
        visible = clip.width > 0f && clip.height > 0f
    }) {
        key(attempt) {
            EditorStageContent(frame, node.detail, placeholder, active) { attempt++ }
        }
    }
}

@Composable
private fun EditorStageContent(frame: EditorFrameKey, scene: String, base: Brush, active: Boolean, retry: () -> Unit) {
    val interaction = LocalEditorInteraction.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val session = remember(lifecycle) { EditorStageSession(lifecycle) }
    val layer = rememberGraphicsLayer()
    var mounted by remember { mutableStateOf(false) }
    var capture by remember { mutableStateOf(false) }
    val recorded = remember { booleanArrayOf(false) }
    val cover = remember(scene, frame.size, frame.orientation) { Animatable(1f) }
    val cached = remember(frame,active) { LastEditorFrame.find(frame) }
    // Keep Chromium out of the moving layer after a verified frame is available.
    // On gesture cancellation the same document resumes under this static frame.
    val frozen = !active && cached != null
    val drawn = session.drawn

    DisposableEffect(session) { onDispose { session.release() } }
    LaunchedEffect(active, frame, interaction) {
        if (!active || session.gone) {
            session.pause(freeze = frozen)
            if (frozen) cover.snapTo(1f)
            return@LaunchedEffect
        }
        // liveEnabled is owned by the completed MIUIX transition. Yield again to
        // touches/flings before allocating Chromium and before loading the document.
        suspend fun yieldToForm() = interaction?.idleFrame() ?: withFrameNanos { }
        if (!mounted) yieldToForm()
        session.activate(frame.payload, cached != null)
        if (!mounted) {
            mounted = true
            yieldToForm()
        }
        // A parameter edit on a mounted renderer supersedes older tickets immediately.
        withFrameNanos { }
        session.load()
    }
    LaunchedEffect(active,frame,drawn,mounted) {
        if (active && mounted && !session.matches(drawn,frame.payload)) {
            // Failure recovery only. Never force an unconfirmed frame onto the screen.
            kotlinx.coroutines.delay(12000)
            if (!session.matches(session.drawn,frame.payload)) session.timeout()
        }
    }
    if (mounted && !session.gone) {
        // Isolate the actively updating child from the scrolling form display list.
        Box(Modifier.fillMaxSize().drawWithContent {
            if (frozen || !session.paint) return@drawWithContent
            if (capture) {
                layer.record { this@drawWithContent.drawContent() }
                drawLayer(layer)
                recorded[0] = true
            } else drawContent()
        }) {
            AndroidView(factory = { session.create(it) }, modifier = Modifier.fillMaxSize())
        }
    }
    LaunchedEffect(drawn, active, frame) {
        if (!active || !session.matches(drawn,frame.payload)) return@LaunchedEffect
        if (cover.value > 0f) {
            cover.animateTo(0f, tween(if (cached == null) 160 else 120))
            session.mark("revealed")
        }
        // Re-entry already has a verified still for this exact configuration.
        if (!frame.cacheable || cached != null) return@LaunchedEffect
        interaction?.idleFrame()
        // Record only the WebView subtree, never the window, controls, dialogs or other apps.
        try {
            recorded[0] = false
            capture = true
            withFrameNanos { }
            withFrameNanos { }
            if (!recorded[0]) return@LaunchedEffect
            val bitmap = layer.toImageBitmap()
            capture = false
            val valid = withContext(Dispatchers.Default) {
                val pixels = bitmap.toPixelMap()
                val first = pixels[bitmap.width / 4, bitmap.height / 4]
                (1..7).any { i ->
                    val color = pixels[bitmap.width * i / 8, bitmap.height / 2]
                    color.alpha > .1f && color != first
                }
            }
            if (valid && session.matches(drawn,frame.payload)) LastEditorFrame.saved = frame to bitmap
            session.mark("snapshot","valid" to valid)
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { session.mark("snapshot","valid" to false) }
        finally { capture = false }
    }
    LaunchedEffect(scene, frame.size) {
        if (frame.size != IntSize.Zero) session.mark("cover","cached" to (cached != null))
    }
    val covered by remember(cover) { derivedStateOf { cover.value > 0f } }
    if (!covered && !frozen && !session.failed && !session.gone) return
    Box(Modifier.fillMaxSize().graphicsLayer { alpha = if (frozen || session.gone || session.failed) 1f else cover.value }
        .background(base).then(if(session.failed || session.gone) Modifier.padding(top=38.dp) else Modifier), contentAlignment = Alignment.TopCenter) {
        cached?.let { Image(it,null,Modifier.fillMaxSize(), contentScale = ContentScale.FillBounds) }
        if (cached == null && frame.size != IntSize.Zero && !session.failed && !session.gone) {
            EditorWave(active, Modifier.align(Alignment.Center))
        }
        if (session.failed || session.gone) {
            Text("重新加载预览", Modifier.background(Color.Black.copy(alpha = .6f))
                .chromeClickable(enabled = active, onClick = retry).padding(12.dp), color = Color.White)
        }
    }
}

@Composable
private fun EditorWave(active: Boolean, modifier: Modifier) {
    val simple = LocalLiquidReduced.current ||
        io.github.huleixin.tingyu.LocalPerformanceTier.current == io.github.huleixin.tingyu.DevicePerformanceTier.LOW
    val clock = remember { mutableFloatStateOf(0f) }
    if (active && !simple) LaunchedEffect(Unit) {
        val start = withFrameNanos { it }
        while (true) withFrameNanos { clock.floatValue = (it - start) / 1_000_000f }
    }
    Box(modifier.size(36.dp, 24.dp).graphicsLayer().drawWithCache {
        val bars = WaveBars(5, 11.dp.toPx(), 5.5.dp.toPx(), 2.5.dp.toPx())
        onDrawBehind {
            with(bars) { paint(center, clock.floatValue, .94f, Color(0xffc7ebff)) }
        }
    })
}
