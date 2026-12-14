package io.github.huleixin.tingyu.chrome

import android.os.SystemClock
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.isActive
import kotlin.math.sin

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/PlaylistAffordances.kt
internal val PlaylistAccent get() = InterfacePalette().mediaAccent
internal fun playlistNumberWidth(digits: Int, fontScale: Float): Float =
    (maxOf(2, digits) * 6.8f * fontScale.coerceAtLeast(1f) + 4f).coerceAtLeast(19f)
internal fun playlistBarHeight(phase: Float, bar: Int): Float =
    .24f + .64f * ((sin((phase * 6.283185f + bar * 2.1f).toDouble()) + 1) / 2).toFloat()
@Composable internal fun PlaylistLocateButton(label: String, onClick: () -> Unit) {
    val accent=LocalInterfacePalette.current.mediaAccent
    ChromeButton(label, size=40.dp, onClick=onClick, modifier=Modifier
        .shadow(3.dp,CircleShape).background(LocalInterfacePalette.current.floating,CircleShape)
        .border(.8.dp,accent.copy(alpha=.34f),CircleShape)) {
        Canvas(Modifier.size(21.dp)) {
            val stroke=Stroke(1.65.dp.toPx(),cap=StrokeCap.Round)
            val inset=size.width*.17f
            repeat(4) { drawArc(accent,it*90f+16f,58f,false,
                Offset(inset,inset),Size(size.width-inset*2,size.height-inset*2),style=stroke) }
            drawCircle(accent,size.width*.14f,center)
        }
    }
}

/** The bridge publishes a loaded song window and an explicit, one-shot scroll request. */
@Composable
internal fun BoxScope.NativeTrackLocateOverlay(
    page: NativePage,
    tracks: NativePageSection?,
    list: LazyListState,
    firstTrackIndex: Int,
    coveredTop: Dp,
    action: PageAction,
    onLocate: () -> Unit = {},
) {
    val locator = page.sections.firstOrNull { it.id == "toolbar" }?.items?.firstOrNull { it.id == "locateCurrent" }
    val row = tracks?.let { section -> section.activeIndex.takeIf { it in 0 until section.total } }?.plus(firstTrackIndex)
    val density = LocalDensity.current
    val hostBottom = with(density) { LocalNativePageBottomPx.current.toDp() }
    val topPx by rememberUpdatedState(with(density) { coveredTop.roundToPx() })
    val bottomPx = with(density) { maxOf((page.safeBottom + 62).dp, hostBottom).roundToPx() }
    val targetVisible by remember(list, row, bottomPx) {
        derivedStateOf {
            val info = list.layoutInfo
            row != null && info.visibleItemsInfo.any { item ->
                item.index == row && item.offset + item.size > info.viewportStartOffset + topPx &&
                    item.offset < info.viewportEndOffset - bottomPx
            }
        }
    }
    val dataKey = tracks?.dataKey.orEmpty()
    val revision = tracks?.locateRevision ?: 0L
    // A new filter resets its own list. Switching between the artist's two
    // list states must not reset either tab or replay a consumed locate event.
    var previousDataKey by rememberSaveable(list) { mutableStateOf(dataKey) }
    var consumedRevision by rememberSaveable { mutableLongStateOf(0L) }
    LaunchedEffect(list, dataKey, revision, tracks?.activeKey) {
        if (tracks == null) return@LaunchedEffect
        val dataChanged = previousDataKey != dataKey
        previousDataKey = dataKey
        if (row != null && revision > consumedRevision) {
            consumedRevision = revision
            // Let a filter change replace the LazyColumn items before resolving the destination.
            withFrameNanos { }
            val layout = snapshotFlow { list.layoutInfo }.first { it.totalItemsCount > row }
            val clearance = (topPx - layout.beforeContentPadding).coerceAtLeast(0)
            list.animateScrollToItem(row, -clearance)
        } else if (dataChanged) {
            list.scrollToItem(0)
        }
    }
    if (locator != null && !targetVisible) {
        Box(Modifier.align(Alignment.BottomEnd).padding(end = 18.dp, bottom = maxOf((page.safeBottom + 74).dp, hostBottom + 6.dp))) {
            PlaylistLocateButton(locator.title) {
                onLocate()
                action(locator.action, "", 0.0)
            }
        }
    }
}

/** Only this visible draw node ticks. No audio analysis, bridge traffic or list recomposition. */
@Composable internal fun PlaylistPlaybackIndicator(playing: Boolean) {
    val accent=LocalInterfacePalette.current.mediaAccent
    val phase=remember { mutableFloatStateOf(0f) }
    val rendering=LocalChromeRendering.current
    LaunchedEffect(playing,rendering) {
        phase.floatValue=0f
        if(!rendering || !playing || (coroutineContext[MotionDurationScale]?.scaleFactor ?: 1f)==0f)return@LaunchedEffect
        val start=SystemClock.elapsedRealtime()
        while(isActive){ delay(50);phase.floatValue=(SystemClock.elapsedRealtime()-start)%820/820f }
    }
    // 与 WebView .ml-song-playing 逐参数对齐：4 柱、18×20、820ms 循环、柱间负延迟
    // （0 / -310 / -570 / -180ms）、垂直居中缩放（CSS transform-origin 默认 50%）。暂停时停在 scaleY .4。
    Canvas(Modifier.width(18.dp).height(20.dp)) {
        val delays=floatArrayOf(0f,-310f/820f,-570f/820f,-180f/820f)
        if(playing) repeat(4) { bar ->
            var p=phase.floatValue-delays[bar]
            p-=kotlin.math.floor(p)
            val height=playlistBarHeight(p,bar)
            val x=size.width*(bar+.5f)/4
            val top=size.height*(1f-height)/2f
            drawLine(accent,Offset(x,top),Offset(x,size.height-top),2.dp.toPx(),StrokeCap.Round)
        } else repeat(4) { bar ->
            val x=size.width*(bar+.5f)/4
            val top=size.height*(1f-.4f)/2f
            drawLine(accent,Offset(x,top),Offset(x,size.height-top),2.dp.toPx(),StrokeCap.Round)
        }
    }
}
