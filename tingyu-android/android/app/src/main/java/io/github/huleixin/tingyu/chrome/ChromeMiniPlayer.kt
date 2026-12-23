package io.github.huleixin.tingyu.chrome

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.kyant.backdrop.Backdrop
import io.github.huleixin.tingyu.minimal.MinimalClockSource
import io.github.huleixin.tingyu.minimal.MinimalLyrics
import io.github.huleixin.tingyu.minimal.MinimalPlayback
import io.github.huleixin.tingyu.minimal.MinimalPlayerRuntime
import io.github.huleixin.tingyu.minimal.MinimalPlayerState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlin.math.abs

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/ChromeMiniPlayer.kt
@Composable internal fun ChromeMiniPlayer(s: ChromeSurface, timeline: ChromeTimeline?, backdrop: Backdrop, modifier: Modifier,
    minimal: MinimalPlayerRuntime? = null,
    onExpandDragStart: (() -> Unit)? = null,
    onExpandDrag: (Float) -> Unit = {},
    onExpandDragEnd: (Float, Boolean) -> Unit = { _, _ -> },
    onCoverBounds: (androidx.compose.ui.geometry.Rect)->Unit = {},
    onCoverPositioned: (androidx.compose.ui.layout.LayoutCoordinates)->Unit = {},
    dockStyle: String = ChromeDockStyle.ISLAND,
    embedded: Boolean = false,
    inputEnabled: Boolean = true,
    action: (String,Double)->Unit) {
    val latestExpandStart by rememberUpdatedState(onExpandDragStart)
    val latestExpandDrag by rememberUpdatedState(onExpandDrag)
    val latestExpandEnd by rememberUpdatedState(onExpandDragEnd)
    // Directional touch slop lets horizontal track changes keep their existing behavior.
    // This pointer node remains mounted while the stage route takes over its drawing.
    val hasTrack = !s.disabled && s.trackKey.isNotBlank()
    val expandGesture = if (!inputEnabled || !hasTrack) Modifier else Modifier.pointerInput(onExpandDragStart != null) {
        if (latestExpandStart != null) {
            val tracker = VelocityTracker()
            detectVerticalDragGestures(
                onDragStart = { tracker.resetTracking(); latestExpandStart?.invoke() },
                onDragCancel = { latestExpandEnd(0f, true) },
                onDragEnd = { latestExpandEnd(tracker.calculateVelocity().y, false) },
                onVerticalDrag = { change, dy ->
                    change.consume(); tracker.addPosition(change.uptimeMillis, change.position)
                    latestExpandDrag(dy)
                })
        }
    }
    val playbackFlow = remember(minimal, s.trackKey) {
        minimal?.state?.map { it.playback.forMiniTransport(s.trackKey) }?.distinctUntilChanged()
    }
    // Keep native clock-anchor reads inside the controls that draw progress.
    val playback = playbackFlow?.collectAsState(initial = minimal?.state?.value?.playback?.forMiniTransport(s.trackKey))
    val ink=chromeColor(s.ink);val accent=chromeColor(s.accent)
    val coverPx=with(androidx.compose.ui.platform.LocalDensity.current){56.dp.roundToPx()}
    val lowTier=io.github.huleixin.tingyu.LocalPerformanceTier.current==io.github.huleixin.tingyu.DevicePerformanceTier.LOW
    val cover=pageImage(s.cover,maxSizePx=coverPx,allowRgb565=lowTier)
    val palette=LocalInterfacePalette.current
    // 手机播放器行复用共享归屿底栏的磨砂面，平板播放器有独立面板。
    val guiyuPadShape=RoundedCornerShape(18.dp)
    val surfaceTouchBlocker=remember{MutableInteractionSource()}
    val rootModifier=if(embedded){
        modifier.testTag("guiyu-mini").clipToBounds()
    }else if(dockStyle==ChromeDockStyle.GUIYU){
        modifier.testTag("pad-guiyu-mini")
    }else if(LocalPadWindow.current.expanded || s.vertical) {
        modifier.chromeGlass(backdrop,s.light,28.dp,ChromeGlassPresets.active(),ChromeGlassPresets.MiniFill)
    }else modifier.dockGlassSurface(backdrop,LocalFloatingStyle.current,s.light,28.dp)
    BoxWithConstraints(rootModifier) {
    if(!embedded&&dockStyle==ChromeDockStyle.GUIYU){
        Box(
            Modifier.fillMaxSize()
                .guiyuFrosted(backdrop,s.light,guiyuPadShape)
                .clickable(interactionSource=surfaceTouchBlocker,indication=null){}
        )
    }
    val spacing=miniPlayerSpacing(maxWidth.value)
    val pad=if(embedded)false else LocalPadWindow.current.expanded
    val padSeekWidth=(maxWidth*.34f).coerceIn(200.dp,420.dp)
    Row(
        Modifier.fillMaxSize().padding(
            start=if(embedded)2.dp else 6.dp,
            end=if(embedded)2.dp else 6.dp,
            bottom=if(embedded)0.dp else 3.dp
        ),
        verticalAlignment=Alignment.CenterVertically
    ) {
        val scope=rememberCoroutineScope();val offset=remember{Animatable(0f)}
        var dx by remember{mutableFloatStateOf(0f)};var width by remember{mutableFloatStateOf(1f)}
        val latestAction by rememberUpdatedState(action)
        val drag=if (!inputEnabled) Modifier else Modifier.pointerInput(s.canNext,s.canPrevious,s.disabled,s.trackKey) {
            detectHorizontalDragGestures(onDragStart={dx=0f;width=size.width.toFloat();latestAction("interactionStart",0.0)},onDragCancel={scope.launch{offset.animateTo(0f)};latestAction("interactionEnd",0.0)},onDragEnd={
                val next=dx<0;val allowed=!s.disabled && if(next)s.canNext else s.canPrevious
                val commit=allowed && abs(dx)>minOf(width*.24f,72.dp.toPx())
                scope.launch {
                    if(commit && !s.reducedMotion)offset.animateTo(if(next)-width else width,spring(stiffness=900f))
                    if(commit)latestAction(if(next)"next" else "previous",0.0)
                    offset.snapTo(if(commit && !s.reducedMotion) if(next)width*.18f else -width*.18f else offset.value)
                    if(s.reducedMotion)offset.snapTo(0f) else offset.animateTo(0f,spring(stiffness=650f))
                    latestAction("interactionEnd",0.0)
                }
            }) { change,amount ->
                change.consume();val desired=dx+amount;val allowed=if(desired<0)s.canNext else s.canPrevious
                dx=desired.coerceIn(-width,width);scope.launch { offset.snapTo(if(allowed)dx else dx*.22f) }
            }
        }
        Box(Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(18.dp)).then(expandGesture).then(drag)) {
            val showSwipeHint by remember(offset) { derivedStateOf { abs(offset.value) > 8f } }
            val swipeNext by remember(offset) { derivedStateOf { offset.value < 0f } }
            if(showSwipeHint)Text(s.label(if(swipeNext)"next" else "previous",if(swipeNext)"下一首" else "上一首"),color=if(s.light)ink else ink.copy(alpha=.7f),fontSize=12.sp,maxLines=1,
                modifier=Modifier.align(Alignment.Center).graphicsLayer{translationX=offset.value+(if(offset.value<0)width else -width)})
            Row(Modifier.fillMaxSize().graphicsLayer{translationX=offset.value}.then(if (!inputEnabled) Modifier else Modifier.chromeClickable(enabled=hasTrack,role=Role.Button,corner=18.dp){action("openStage",0.0)}),verticalAlignment=Alignment.CenterVertically) {
                // 左内边距原本加在裁剪容器（18.dp 圆角）之外，封面在这一层里从 x=0 起画，
                // 左上角正好落进圆角被裁掉 —— 看起来就是「封面偏左、缺一角」。
                // 只给封面本体让出 10.dp，不动整条的高度/宽度、玻璃效果、按钮与圆角；
                // padding 放在 size 之前，34.dp 的封面尺寸与 10.dp 圆角保持不变。
                Box(Modifier.padding(start=if(embedded)2.dp else 10.dp).size(if(embedded)42.dp else if(pad)48.dp else 34.dp).onGloballyPositioned { onCoverPositioned(it); onCoverBounds(it.boundsInRoot()) }.clip(RoundedCornerShape(if(embedded)12.dp else MiniPlayerCoverRadiusDp.dp)).background(accent.copy(alpha=.2f)),contentAlignment=Alignment.Center) {
                    ChromeGlyph("music",if(s.light)ink else ink.copy(alpha=.7f))
                    if(s.cover.isNotBlank())AsyncImage(model=cover,contentDescription=null,modifier=Modifier.fillMaxSize(),contentScale=ContentScale.Crop)
                }
                Spacer(Modifier.width(if(embedded)10.dp else spacing.gap.dp))
                MiniPlayerLabel(s, timeline, minimal, ink, embedded, Modifier.weight(1f), inputEnabled, action)
            }
        }
        if(pad)ChromeButton("喜欢 / 取消喜欢",enabled=!s.disabled,size=46.dp,onClick={action("padLike",0.0)}){PageIcon("heart",ink,Modifier.size(23.dp))}
        if(pad)ChromeButton("上一首",enabled=!s.disabled&&s.canPrevious,size=46.dp,onClick={action("previous",0.0)}){ChromeGlyph("previous",ink,Modifier.size(23.dp))}
        MiniPlayButton(s, playback, timeline, embedded, ink, inputEnabled, action)
        if(pad)ChromeButton("下一首",enabled=!s.disabled&&s.canNext,size=46.dp,onClick={action("next",0.0)}){ChromeGlyph("next",ink,Modifier.size(23.dp))}
        ChromeButton(s.label("queue","播放队列"),receiveInput=inputEnabled,size=if(embedded)40.dp else spacing.queue.dp,reduced=s.reducedMotion,onClick={action("queue",0.0)}) {ChromeGlyph("queue",ink,Modifier.size(if(embedded)20.dp else 24.dp))}
        if(pad)Box(Modifier.width(padSeekWidth).padding(horizontal=18.dp)){
            MiniPadSeek(s, playback, timeline, accent, ink, action)
        }
    }
    }
}

@Composable
private fun MiniPlayerLabel(
    s: ChromeSurface, timeline: ChromeTimeline?, minimal: MinimalPlayerRuntime?, ink: Color,
    embedded: Boolean, modifier: Modifier, inputEnabled: Boolean, action: (String, Double) -> Unit,
) {
    Column(modifier) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Text(s.title,color=ink,fontSize=if(embedded)14.sp else 13.sp,fontWeight=FontWeight.SemiBold,maxLines=1,
                overflow=TextOverflow.Ellipsis,modifier=Modifier.weight(1f,fill=false))
            val source = s.label("source", "")
            if (source.isNotBlank()) Text(source, color=ink.copy(alpha=.72f),fontSize=9.sp,maxLines=1,
                overflow=TextOverflow.Ellipsis,modifier=Modifier.padding(start=5.dp).widthIn(max=76.dp)
                    .then(if (!inputEnabled) Modifier else Modifier.chromeClickable(role=Role.Button,corner=6.dp){action("quality",0.0)}).padding(horizontal=3.dp))
        }
        MiniPlayerSubtitle(
            s = s,
            timeline = timeline,
            minimal = minimal,
            color = if(s.light)LocalInterfacePalette.current.muted else ink.copy(alpha=.65f),
            fontSize = if(embedded)11 else 10,
        )
    }
}

@Composable
private fun MiniPlayerTransportFace(
    playback: MinimalPlayback?, timeline: ChromeTimeline?, glyph: String, ink: Color, embedded: Boolean,
) {
    if (!embedded) ChromeProgressRing(playback?.miniTransportTimeline() ?: timeline,
        Modifier.size(34.dp), ink)
    ChromeGlyph(glyph, ink, Modifier.size(if (embedded) 20.dp else 19.dp))
}

/** Same foreground as the live bar, without a second BoxWithConstraints, gesture detectors,
 * artwork request, press springs or new transport collection in the player's first layout. */
@Composable
internal fun MiniTransferForeground(row: IslandTransfer, modifier: Modifier) {
    val s = row.surface
    val ink = chromeColor(s.ink)
    val spacing = miniPlayerSpacing(with(androidx.compose.ui.platform.LocalDensity.current) { row.origin.width.toDp().value })
    val playback = row.runtime.state.value.playback.forMiniTransport(s.trackKey)
    val glyph = if (playback?.playing ?: s.playing) "pause" else "play"
    Row(modifier.padding(start = 6.dp, end = 6.dp, bottom = 3.dp), verticalAlignment = Alignment.CenterVertically) {
        Spacer(Modifier.width(44.dp + spacing.gap.dp))
        Box(Modifier.weight(1f).clipToBounds()) {
            MiniPlayerLabel(s, row.timeline, row.runtime, ink, false, Modifier.fillMaxWidth().graphicsLayer {
                translationX = row.canvas.width * .68f * row.progress()
            }, false) { _, _ -> }
        }
        Box(Modifier.size(42.dp), contentAlignment = Alignment.Center) {
            MiniPlayerTransportFace(playback, row.timeline, glyph, ink, false)
        }
        Box(Modifier.size(spacing.queue.dp), contentAlignment = Alignment.Center) {
            ChromeGlyph("queue", ink, Modifier.size(24.dp))
        }
    }
}

private fun MinimalPlayback.forMiniTransport(trackKey: String): MinimalPlayback? = takeIf {
    trackKey.isNotBlank() && track.key == trackKey && source != MinimalClockSource.NONE
}

private fun MinimalPlayback.miniTransportTimeline() = ChromeTimeline(
    anchorPositionMs / 1000.0, track.durationMs / 1000.0, playing, anchorElapsedMs, this,
)

@Composable
private fun MiniPlayButton(
    surface: ChromeSurface, playback: State<MinimalPlayback?>?, timeline: ChromeTimeline?,
    embedded: Boolean, ink: Color, inputEnabled: Boolean, action: (String, Double) -> Unit,
) {
    val nativePlaying by remember(playback, surface.trackKey) {
        derivedStateOf { playback?.value?.forMiniTransport(surface.trackKey)?.playing }
    }
    val playing = nativePlaying ?: surface.playing
    val glyph = if (playing) "pause" else "play"
    ChromeButton(surface.label(glyph, if (playing) "暂停" else "播放"), enabled = !surface.disabled, receiveInput = inputEnabled,
        size = if (embedded) 40.dp else 42.dp, reduced = surface.reducedMotion, onClick = { action("toggle", 0.0) }) {
        MiniPlayerTransportFace(playback?.value?.forMiniTransport(surface.trackKey), timeline, glyph, ink, embedded)
    }
}

@Composable
private fun MiniPadSeek(
    surface: ChromeSurface, playback: State<MinimalPlayback?>?, timeline: ChromeTimeline?,
    accent: Color, ink: Color, action: (String, Double) -> Unit,
) {
    val current = playback?.value?.forMiniTransport(surface.trackKey)
    ChromeSeek(surface, current?.miniTransportTimeline() ?: timeline, accent, ink, action)
}

internal data class MiniLyricProjection(
    val playback: MinimalPlayback = MinimalPlayback(),
    val lyrics: MinimalLyrics = MinimalLyrics(),
)

internal fun Flow<MinimalPlayerState>.miniLyricProjections(): Flow<MiniLyricProjection> =
    map { MiniLyricProjection(it.playback, it.lyrics) }.distinctUntilChanged()

/**
 * 计算迷你播放条长句歌词的横向跟随滚动位移（px，>= 0）。
 * 短句（未超出容器宽度）固定返回 0；长句在唱过阅读锚点后平滑左移，句尾贴齐右边界后停止。
 */
internal fun miniLyricScrollOffsetPx(
    textWidthPx: Int,
    containerWidthPx: Int,
    sungFraction: Float,
    anchorFraction: Float = 0.36f,
): Float {
    if (textWidthPx <= 0 || containerWidthPx <= 0 || textWidthPx <= containerWidthPx) return 0f
    val overflow = (textWidthPx - containerWidthPx).toFloat()
    val progress = sungFraction.coerceIn(0f, 1f)
    val sungX = progress * textWidthPx.toFloat()
    val anchorX = containerWidthPx.toFloat() * anchorFraction.coerceIn(0.1f, 0.9f)
    return (sungX - anchorX).coerceIn(0f, overflow)
}

/**
 * 迷你播放条第二行：有实时歌词时显示当前唱到的那句歌词（长句按演唱进度平滑横向滚动），
 * 前奏、加载中或无歌词时回退显示歌手名，切歌立即复位。
 */
/** Anchors, seeks and new lyrics restart the effect; static text only needs the next line boundary. */
internal fun nextMiniLyricWakeMs(lyrics: MinimalLyrics, currentSec: Double, rate: Float): Long? {
    if (!currentSec.isFinite() || !rate.isFinite() || rate <= 0f) return null
    val idx = lyrics.activeIndex(currentSec)
    val nextStart = lyrics.lines.getOrNull(idx + 1)?.startSec ?: return null
    return kotlin.math.ceil((nextStart - currentSec) * 1000.0 / rate).toLong().coerceAtLeast(1L)
}

@Composable
private fun MiniPlayerSubtitle(
    s: ChromeSurface,
    timeline: ChromeTimeline?,
    minimal: MinimalPlayerRuntime?,
    color: Color,
    fontSize: Int,
) {
    if (minimal == null) {
        Text(s.artist, color = color, fontSize = fontSize.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        return
    }
    val projectionFlow = remember(minimal) { minimal.state.miniLyricProjections() }
    val projection by projectionFlow.collectAsState(
        initial = MiniLyricProjection(minimal.state.value.playback, minimal.state.value.lyrics),
    )
    val lyrics = projection.lyrics
    val playback = projection.playback
    val hasReadyLyrics = s.trackKey.isNotEmpty() && lyrics.songKey == s.trackKey && lyrics.ready
    val motionAllowed = !s.reducedMotion && !LocalLiquidReduced.current
    val usesPlayback = playback.track.key == s.trackKey && playback.source != MinimalClockSource.NONE
    val clock = if (usesPlayback) playback else timeline?.playback
    val advancing = clock?.let { it.playing && !it.buffering } ?: (timeline?.playing == true)
    val clockActive = hasReadyLyrics && LocalChromeRendering.current && advancing
    val now = remember { mutableLongStateOf(android.os.SystemClock.elapsedRealtime()) }
    var marqueeActive by remember(s.trackKey) { mutableStateOf(false) }
    fun resolveSec(elapsedMs: Long): Double = when {
        usesPlayback -> playback.lyricSecAt(elapsedMs)
        timeline != null -> timeline.at(elapsedMs)
        else -> 0.0
    }
    LaunchedEffect(
        clockActive,
        marqueeActive && motionAllowed,
        s.trackKey,
        lyrics,
        clock,
        timeline,
    ) {
        now.longValue = android.os.SystemClock.elapsedRealtime()
        if (!clockActive) return@LaunchedEffect
        if (marqueeActive && motionAllowed) {
            while (true) {
                withFrameNanos { now.longValue = android.os.SystemClock.elapsedRealtime() }
            }
        } else {
            while (true) {
                val delayMs = nextMiniLyricWakeMs(lyrics, resolveSec(now.longValue), clock?.playbackRate ?: 1f) ?: break
                kotlinx.coroutines.delay(delayMs)
                now.longValue = android.os.SystemClock.elapsedRealtime()
            }
        }
    }
    val activeLineIndex by remember(hasReadyLyrics, lyrics, playback, timeline, s.trackKey) {
        derivedStateOf {
            if (!hasReadyLyrics) -1 else lyrics.activeIndex(resolveSec(now.longValue))
        }
    }
    val activeLine = if (activeLineIndex >= 0) lyrics.lines.getOrNull(activeLineIndex) else null
    val lyricText = activeLine?.text?.trim().orEmpty()
    val showingLyric = activeLine != null && lyricText.isNotEmpty()
    val displayText = if (showingLyric) lyricText else s.artist

    var lastLineIndex by remember(s.trackKey) { mutableIntStateOf(activeLineIndex) }
    val lineProgress = remember(s.trackKey) { Animatable(1f) }
    LaunchedEffect(s.trackKey, activeLineIndex, motionAllowed) {
        if (activeLineIndex != lastLineIndex) {
            lastLineIndex = activeLineIndex
            if (motionAllowed) {
                lineProgress.snapTo(0f)
                lineProgress.animateTo(1f, tween(180))
            } else {
                lineProgress.snapTo(1f)
            }
        }
    }

    var containerWidthPx by remember { mutableIntStateOf(0) }
    var textWidthPx by remember(s.trackKey, activeLineIndex, displayText) { mutableIntStateOf(0) }
    val currentLine = activeLine
    val overflows = motionAllowed && currentLine != null && lyricText.isNotEmpty() && textWidthPx > containerWidthPx && containerWidthPx > 0
    SideEffect { if (marqueeActive != overflows) marqueeActive = overflows }

    Box(
        Modifier
            .fillMaxWidth()
            .clipToBounds()
            .onSizeChanged { containerWidthPx = it.width }
            .then(
                if (overflows) {
                    Modifier
                        .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
                        .drawWithContent {
                            drawContent()
                            val scrollPx = miniLyricScrollOffsetPx(
                                textWidthPx,
                                containerWidthPx,
                                currentLine.sungFraction(resolveSec(now.longValue)),
                            )
                            val fadePx = 10.dp.toPx().coerceAtMost(size.width * 0.22f)
                            if (fadePx > 1f) {
                                if (scrollPx > 1f) {
                                    drawRect(
                                        brush = Brush.horizontalGradient(
                                            0f to Color.Transparent,
                                            1f to Color.Black,
                                            startX = 0f,
                                            endX = fadePx,
                                        ),
                                        topLeft = Offset.Zero,
                                        size = Size(fadePx, size.height),
                                        blendMode = BlendMode.DstIn,
                                    )
                                }
                                val maxScroll = (textWidthPx - containerWidthPx).toFloat()
                                if (scrollPx < maxScroll - 1f) {
                                    drawRect(
                                        brush = Brush.horizontalGradient(
                                            0f to Color.Black,
                                            1f to Color.Transparent,
                                            startX = size.width - fadePx,
                                            endX = size.width,
                                        ),
                                        topLeft = Offset(size.width - fadePx, 0f),
                                        size = Size(fadePx, size.height),
                                        blendMode = BlendMode.DstIn,
                                    )
                                }
                            }
                        }
                } else Modifier,
            ),
        contentAlignment = Alignment.CenterStart,
    ) {
        if (currentLine != null && lyricText.isNotEmpty()) {
            Text(
                text = displayText,
                color = color,
                fontSize = fontSize.sp,
                maxLines = 1,
                softWrap = false,
                overflow = TextOverflow.Clip,
                onTextLayout = { textWidthPx = it.size.width },
                modifier = Modifier
                    .wrapContentWidth(unbounded = true, align = Alignment.Start)
                    .graphicsLayer {
                        val scrollPx = if (overflows) {
                            miniLyricScrollOffsetPx(
                                textWidthPx,
                                containerWidthPx,
                                currentLine.sungFraction(resolveSec(now.longValue)),
                            )
                        } else 0f
                        translationX = -scrollPx
                        alpha = lineProgress.value
                        translationY = 3.dp.toPx() * (1f - lineProgress.value)
                    },
            )
        } else {
            Text(
                text = displayText,
                color = color,
                fontSize = fontSize.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier
                    .fillMaxWidth()
                    .graphicsLayer {
                        alpha = lineProgress.value
                        translationY = 3.dp.toPx() * (1f - lineProgress.value)
                    },
            )
        }
    }
}
