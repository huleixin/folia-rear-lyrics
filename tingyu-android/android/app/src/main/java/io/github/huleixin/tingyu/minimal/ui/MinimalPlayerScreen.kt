package io.github.huleixin.tingyu.minimal.ui

import io.github.huleixin.tingyu.chrome.MinimalCoverOverlay
import io.github.huleixin.tingyu.chrome.minimalSection
import io.github.huleixin.tingyu.chrome.minimalBackground
import io.github.huleixin.tingyu.chrome.IslandTransferRow
import io.github.huleixin.tingyu.chrome.LiquidIcon
import io.github.huleixin.tingyu.chrome.LocalLiquidReduced
import io.github.huleixin.tingyu.chrome.TingYuMotion
import android.os.SystemClock
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.PagerDefaults
import androidx.compose.foundation.pager.rememberPagerState
import io.github.huleixin.tingyu.chrome.detourSource
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import io.github.huleixin.tingyu.chrome.CommittedBackHandler as BackHandler
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.unit.sp
import androidx.compose.ui.draw.clip
import androidx.compose.material3.Text
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.border
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.movableContentOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import io.github.huleixin.tingyu.chrome.liquidPlayerContent
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.foundation.layout.*
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import io.github.huleixin.tingyu.minimal.MinimalArtwork
import io.github.huleixin.tingyu.minimal.MinimalClockSource
import io.github.huleixin.tingyu.minimal.MinimalPlayback
import io.github.huleixin.tingyu.minimal.MinimalPlayerCommands
import io.github.huleixin.tingyu.minimal.MinimalPlayerState
import io.github.huleixin.tingyu.minimal.buildMinimalPalette
import io.github.huleixin.tingyu.minimal.cover.CoverStackArtwork
import io.github.huleixin.tingyu.minimal.cover.CoverStackController
import io.github.huleixin.tingyu.minimal.cover.CoverStackState
import io.github.huleixin.tingyu.minimal.cover.DragDirection
import io.github.huleixin.tingyu.minimal.cover.StackPhase
import kotlinx.coroutines.launch
import kotlin.math.abs

// android/app/src/main/java/io/github/huleixin/tingyu/minimal/ui/MinimalPlayerScreen.kt
//
// 极简播放页的外壳：顶栏 + 横向 pager（封面 / 歌词）+ 共用进度、传输与工具栏。
//
// 结构与 `MinimalStage.tsx` 一一对应：两个页面共用**一条**传输条和**一套**状态，
// 翻页只改 pager 位置，不重建任何组件 —— 所以播放、歌词进度、背景颜色都是连续的。
//
// 时钟：整个页面只有这里持有"现在"这个帧值；两个页面、进度条、逐字高亮读的是同一个数。
// 它不是计时器，是锚点外推的取样时刻。

private const val PAGE_COUNT = 2

/**
 * 封面动画跑完、命令也发了，但播放状态还没换歌的宽限期。
 *
 * 在线源要现取地址，几百毫秒到两秒都正常；超过这个时限就认为这次切歌失败，
 * 封面必须退回真实正在播的那一首 —— 绝不能停在错误的歌曲上。
 */
private const val COMMIT_CONFIRM_TIMEOUT_MS = 2_500L

/**
 * 页面时钟的目标采样间隔。60Hz 对进度/逐字填充足够，且避免在 120Hz 屏幕上
 * 让 [rememberMinimalClock] 的 State 按显示器刷新率逐帧失效。
 */
private const val MINIMAL_CLOCK_SAMPLE_NANOS = 16_000_000L

@Composable
fun MinimalPlayerScreen(
    state: MinimalPlayerState,
    artwork: MinimalArtwork,
    commands: MinimalPlayerCommands,
    /** 队列投影。JS 推来的，抽屉只读。 */
    queue: io.github.huleixin.tingyu.minimal.MinimalQueue = io.github.huleixin.tingyu.minimal.MinimalQueue(),
    /** 打开宿主的队列抽屉。极简页自己不再持有抽屉状态。 */
    onOpenQueue: () -> Unit = {},
    onOpenStyle: () -> Unit = {},
    /** 打开宿主的工具页："quality" | "effects" | "lyrics"。不再发 JS 开 WebView 弹窗。 */
    onOpenTools: (String) -> Unit = {},
    /** 打开宿主的原生定时面板；未接入时禁用入口，不发 JS 弹窗动作。 */
    onOpenSleep: (() -> Unit)? = null,
    sleepActive: Boolean = false,
    sleepLabel: String = "定时关闭",
    onSleepAnchor: ((androidx.compose.ui.geometry.Rect) -> Unit)? = null,
    /** 页面重建时恢复的 pager 页。宿主持有这个值，进出设置、后台回来都不丢。 */
    initialPage: Int = 0,
    /** 新会话令牌：每次从浏览页进入播放器 +1。用 key() 包住 pager 状态，
     *  新会话**首次组合**就落在 initialPage，不会先闪出上次的歌词页再滑回来
     *  （只改 initialPage 而不重建状态是无效的：rememberPagerState 只认第一次）。 */
    resetToken: Int = 0,
    /**
     * 封面堆叠的动画器。默认在这一页里 remember；宿主（或诊断页）需要观察/保留同一份动画状态时
     * 可以传进来 —— 动画进度、卡片层位、当前速度都在里面。
     */
    coverStack: CoverStackState? = null,
    /** 宿主级封面位图缓存：跨进出保留已解码的堆叠位图，冷启动首帧直接命中。 */
    coverArtwork: CoverStackArtwork? = null,
    /** pager 停留页变化时上报宿主。 */
    onPageChanged: (Int) -> Unit = {},
    light: Boolean,
    safeTop: Float,
    safeBottom: Float,
    detour: Boolean,
    sourceVisible: Boolean = !detour,
    continuity: State<Float>? = null,
    onCollapse: () -> Unit,
    onOpenStage: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val lyricScroll = androidx.compose.foundation.lazy.rememberLazyListState()
    val lyricsSideBySide = io.github.huleixin.tingyu.chrome.LocalPadWindow.current.landscape
    // 顺访舞台时保留同一份 pager/封面控制器，由宿主把它放在 WebView 舞台下面。

    val playback = state.playback
    // Playback and bitmap are separate flows; never paint a bitmap from another selection.
    val displayArtwork = artwork.takeIf { it.songKey == playback.track.key }
        ?: remember(playback.track.key) { MinimalArtwork(songKey = playback.track.key) }
    // 主题只有一个来源：桥上说的（和 palette 同源）。桥还没说话时才用宿主给的界面主题。
    val dark = !(state.controls.light ?: light)
    val ink = remember(dark) { minimalInk(!dark) }
    // 配色优先用 JS 送来的那一份（`buildMinimalPalette` 的输出，和 WebView 页面逐字节一致）；
    // 只有桥上还没有配色时，才用原生这份移植兜底。
    val local = remember(displayArtwork.colors, displayArtwork.songKey, dark) {
        buildMinimalPalette(displayArtwork.colors, !dark)
    }
    val palette = state.palette ?: local
    val clock = rememberMinimalClock(playback,sourceVisible)
    val liveLyrics by rememberUpdatedState<@Composable (Boolean, Boolean) -> Unit> { visible, pagerBusy ->
        MinimalLyricsPage(state, displayArtwork, palette, ink, clock, active = visible && sourceVisible,
            pagerBusy = pagerBusy, onSeek = { commands.seekTo(it) }, scroll = lyricScroll)
    }
    // Keep manual scroll hold and the lyric timeline while moving out of the portrait pager.
    val lyrics = remember { movableContentOf<Boolean, Boolean> { visible, busy -> liveLyrics(visible, busy) } }
    // 系统关闭动画时不跑背景漂移与封面浮动；页面仍然完整可读（与 prefers-reduced-motion 对齐）。
    val context = androidx.compose.ui.platform.LocalContext.current
    // 与导航、迷你播放器共用已解析的偏好，开关及系统变化均可即时生效。
    val still = LocalLiquidReduced.current
    val minimalMotion = io.github.huleixin.tingyu.chrome.LocalMinimalMorph.current
    val panel = io.github.huleixin.tingyu.chrome.LocalPlayerPanelState.current?.takeIf { minimalMotion != null }
    val density = LocalDensity.current
    val windowTop = WindowInsets.statusBars.getTop(density) / density.density
    val topInset = maxOf(safeTop, windowTop)
    val screenHeight = LocalConfiguration.current.screenHeightDp.toFloat()
    val interactiveRange = minimalMotion?.panel?.top?.takeIf { it > 0f } ?: screenHeight * density.density * .86f
    val latestReduced = rememberUpdatedState(still)
    val latestReveal = rememberUpdatedState(io.github.huleixin.tingyu.chrome.LocalPlayerReveal.current)
    fun beginPanelDrag() {
        val current = panel?.takeIf { it.initialized }?.progress ?: latestReveal.value.value
        panel?.adopt(current); panel?.beginDrag()
    }
    fun dragPanel(dy: Float) {
        panel?.dragBy(dy, interactiveRange)
    }
    fun settlePanel(velocity: Float, canceled: Boolean = false) {
        panel?.release(velocity, canceled, latestReduced.value)
    }
    // Top chrome and the empty margins around content use the same reversible panel.
    // The cover stack keeps horizontal song switching; only vertical movement reaches here.
    // One owner for the vertical pull. While the gesture has not committed, the child
    // (cover stack / pager / lyric list) sees events first; only motion it leaves unconsumed
    // starts the collapse. Once the panel owns the drag, Initial-pass consumption stops the
    // lyric list from scrolling underneath the moving shell, so reversing the finger moves
    // the shell back instead of fighting the list.
    val panelGesture = Modifier.pointerInput(panel, interactiveRange, detour) {
        if (panel == null || detour) return@pointerInput
        val tracker = VelocityTracker()
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false)
            var total = 0f
            var lastY = down.position.y
            var vertical = false
            tracker.resetTracking()
            tracker.addPosition(down.uptimeMillis, down.position)
            try {
                while (true) {
                    if (vertical) {
                        val early = awaitPointerEvent(PointerEventPass.Initial)
                        val change = early.changes.firstOrNull { it.id == down.id } ?: break
                        if (!change.pressed) {
                            vertical = false
                            settlePanel(tracker.calculateVelocity().y); break
                        }
                        tracker.addPosition(change.uptimeMillis, change.position)
                        val dy = change.position.y - lastY
                        lastY = change.position.y
                        dragPanel(dy); change.consume()
                        continue
                    }
                    val event = awaitPointerEvent(PointerEventPass.Main)
                    val change = event.changes.firstOrNull { it.id == down.id } ?: break
                    if (!change.pressed) break
                    tracker.addPosition(change.uptimeMillis, change.position)
                    val dy = change.position.y - lastY
                    lastY = change.position.y
                    total += dy
                    if (change.isConsumed) break
                    if (total > viewConfiguration.touchSlop &&
                        abs(total) > abs(change.position.x - down.position.x) * 1.25f) {
                        vertical = true
                        beginPanelDrag()
                        dragPanel(total); change.consume()
                    }
                }
            } finally {
                if (vertical && panel.dragging) settlePanel(0f, canceled = true)
            }
        }
    }
    val pagerState = androidx.compose.runtime.key(resetToken) {
        rememberPagerState(initialPage = initialPage.coerceIn(0, PAGE_COUNT - 1)) { PAGE_COUNT }
    }
    val pageForScroll by rememberUpdatedState(pagerState.currentPage)
    val panelScroll = remember(panel, detour, interactiveRange, lyricsSideBySide) {
        object : NestedScrollConnection {
            override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
                if (panel == null || detour || source != NestedScrollSource.UserInput || !panel.dragging) return Offset.Zero
                dragPanel(available.y); return Offset(0f, available.y)
            }
            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (panel == null || detour || source != NestedScrollSource.UserInput ||
                    (!lyricsSideBySide && pageForScroll != 1) || available.y <= 0f || consumed.y > 0f) return Offset.Zero
                if (!panel.dragging) beginPanelDrag()
                dragPanel(available.y); return Offset(0f, available.y)
            }
            override suspend fun onPreFling(available: Velocity): Velocity {
                if (panel == null || !panel.dragging) return Velocity.Zero
                settlePanel(available.y); return available
            }
        }
    }

    // 抽屉与工具页归宿主所有；这里只把入口按钮接到它们的开门动作上。
    // 之前这里裸用 `commands`，于是底部的列表按钮走的是另一条路 —— 同一个页面两套行为。
    // 第 11 轮：菜单的音质/效果器/歌词也改开原生工具页 —— 走 JS 开 WebView 弹窗会把
    // 原生页埋掉，还要触发一次让位/回退的抖动。
    val sheetCommands = remember(commands, onOpenQueue, onOpenTools) {
        object : MinimalPlayerCommands by commands {
            override fun openQueue(): Boolean {
                onOpenQueue()
                return true
            }
            override fun openAudioQuality(): Boolean {
                onOpenTools("quality")
                return true
            }
            override fun openAudioEffects(): Boolean {
                onOpenTools("effects")
                return true
            }
            override fun openLyricsPanel(): Boolean {
                onOpenTools("lyrics")
                return true
            }
        }
    }

    // 停留页由宿主持有（进出设置不丢）；这里只在重建时读一次初值，之后随滑动上报。
    LaunchedEffect(pagerState) {
        snapshotFlow { pagerState.currentPage }.collect { page -> onPageChanged(page) }
    }
    val scope = rememberCoroutineScope()
    val page = pagerState.currentPage
    var menuOpen by remember { mutableStateOf(false) }
    var moreAnchor by remember { mutableStateOf(Rect.Zero) }
    // 保留弹窗直到退场动画完成；封面和歌词页共用同一个菜单。
    var menuClosing by remember { mutableStateOf(false) }
    val dismissMenu = { menuClosing = true; menuOpen = false }

    // ---- 封面堆叠：动画器 + 位图缓存 + 唯一的过渡控制器 ----
    //
    // 这一层只做装配。四个切歌入口（左滑 / 右滑 / 上一首 / 下一首）与"播放器自己切歌"
    // 全部走同一个 controller，所以不会出现两套手感，也不会一次切歌发两条命令。
    val coverCaches = remember(context, coverArtwork) { coverArtwork ?: CoverStackArtwork(context) }
    DisposableEffect(coverCaches, coverArtwork) { onDispose { if (coverArtwork == null) coverCaches.release() } }
    SideEffect { coverCaches.seed(artwork.songKey, artwork.bitmap, artwork.url) }
    val coverStackState = remember(coverStack) { coverStack ?: CoverStackState() }
    // 控制器**必须**跨重组保持同一个实例：它持有"这次切歌等的是哪一首"这类动画状态，
    // 一旦被重建就会忘掉，动画跑到终点时找不到该推进哪张卡片。
    // 命令出口用 rememberUpdatedState 转发，所以 commands 换了对象也不用重建控制器。
    val latestCommands = rememberUpdatedState(commands)
    val coverController = remember(coverStackState, coverCaches) {
        CoverStackController(
            state = coverStackState,
            artwork = coverCaches,
            sendNext = { requestId -> latestCommands.value.next(requestId) },
            sendPrevious = { requestId -> latestCommands.value.previous(requestId) },
        ).also {
            if (coverStackState.cards.isEmpty() && playback.track.key.isNotEmpty()) {
                it.sync(playback.track, queue)
            }
        }
    }
    // 动画逐帧推进。相位变了才起循环；一帧一次 graphicsLayer 写入，不进重组。
    LaunchedEffect(coverStackState, coverStackState.phase) {
        if (coverStackState.phase == StackPhase.IDLE) return@LaunchedEffect
        var last = 0L
        while (true) {
            val now = withFrameNanos { it }
            val elapsed = if (last == 0L) 16.7f else (now - last) / 1_000_000f
            last = now
            if (!coverStackState.step(elapsed)) break
        }
    }
    // 系统关闭动画时：拖动仍然 1:1 跟手，松手后直接落到终态（不补间、不回弹、无残影）。
    LaunchedEffect(coverStackState, still) { coverStackState.motionEnabled = !still }
    // 切歌事务：封面动画完成到播放状态确认之间，歌曲信息以哪一首为准由它裁定。
    // 读一次就完成订阅（mutableStateOf），事务推进时这一页自动重组。
    val skipTransaction = coverController.transaction
    // 三层预览与真实播放队列对齐：换歌、队列编辑、随机计划推进都会经过这里。
    LaunchedEffect(coverController, playback.track.key, state.revision) {
        coverController.sync(playback.track, queue)
    }
    // 命令发出去了但播放状态没跟上（解析失败、桥断开）：宽限期后如实退回当前曲。
    val topCoverKey = coverStackState.cards.firstOrNull()?.songKey.orEmpty()
    LaunchedEffect(coverController, topCoverKey, playback.track.key) {
        if (topCoverKey.isEmpty() || playback.track.key.isEmpty() || topCoverKey == playback.track.key) {
            return@LaunchedEffect
        }
        kotlinx.coroutines.delay(COMMIT_CONFIRM_TIMEOUT_MS)
        coverController.sync(playback.track, queue, force = true)
    }

    MinimalCoverOverlay {
    Box(modifier.fillMaxSize().nestedScroll(panelScroll).then(panelGesture)) {
        // 渲染来源角标（临时诊断，验收后删）：看到 "Compose" 就说明这一屏是原生画的。
        if (state.controls.diag) {
            Text(
                "Compose",
                color = Color(0xFFB8FFE3),
                fontSize = 11.sp,
                modifier = Modifier
                    .align(Alignment.TopStart)
                    .padding(start = 10.dp, top = (topInset + 6f).dp)
                    .background(Color(0xDD09251C), RoundedCornerShape(999.dp))
                    .padding(horizontal = 8.dp, vertical = 2.dp),
            )
            // 帧耗时探针：真机验收用。长按底部更多打开 diag 后，这里实时给出
// 最近约 3 秒的帧均值/卡顿帧占比/最差帧，不接 adb 也能读数。
            val frameProbe = rememberFrameProbeText()
            if (frameProbe.isNotEmpty()) {
                Text(
                    frameProbe,
                    color = Color(0xFFB8FFE3),
                    fontSize = 10.sp,
                    modifier = Modifier
                        .align(Alignment.TopStart)
                    .padding(start = 10.dp, top = (topInset + 34f).dp)
                        .background(Color(0xDD09251C), RoundedCornerShape(6.dp))
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                )
            }
        }
        MinimalAmbience(
            colors = paletteColors(palette),
            light = !dark,
            paused = !playback.playing || !sourceVisible,
            still = still,
            modifier = Modifier.fillMaxSize().minimalBackground().background(Color(palette.base)),
        )
        IslandTransferRow()

        Box(
            Modifier.fillMaxSize()
                .detourSource(continuity)
                .then(if (lyricsSideBySide) {
                    Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
                } else Modifier)
                .padding(top = topInset.dp, bottom = safeBottom.dp)
        ) {
            // Cover and lyrics share the same column widths, but the cover centers in the
            // full safe height while the right column starts below its own header.
            if (lyricsSideBySide) {
                Row(Modifier.fillMaxSize()) {
                    MinimalCoverPage(
                        state, displayArtwork, palette, ink, !dark, clock, !detour, still, coverStackState, coverCaches,
                        onOpenLyrics = {},
                        coverGesture = Modifier.coverStackDrag(coverStackState, coverController),
                        modifier = Modifier.weight(1f),
                        visiblePage = true,
                        coverOnly = true,
                    )
                    Spacer(Modifier.weight(1.3f))
                }
            }

            Column(Modifier.fillMaxSize()) {
                TopBar(
                    ink = ink,
                    liked = state.controls.liked,
                    likeDisabled = state.controls.likeDisabled,
                    trackKey = playback.track.key,
                    onLyricsPage = lyricsSideBySide || page == 1,
                    commands = commands,
                    onCollapse = onCollapse,
                    onOpenStage = onOpenStage,
                    tvCastEnabled = sourceVisible && !detour,
                    modifier = Modifier.minimalSection("header"),
                    landscapeMetadata = if (lyricsSideBySide) {
                        {
                            MinimalSongMetadata(
                                state, coverStackState, skipTransaction, ink, 20.sp, still,
                                onOpenArtist = { commands.openArtist(it) },
                                onOpenSource = { onOpenTools("quality") },
                                compact = true,
                            )
                        }
                    } else null,
                )

                if (lyricsSideBySide) {
                    Row(Modifier.fillMaxWidth().weight(1f)) {
                        Spacer(Modifier.weight(1f))
                        MinimalLandscapeLyrics(
                            trackKey = playback.track.key,
                            active = sourceVisible,
                            playing = playback.playing,
                            keepControls = playback.buffering || state.controls.disabled || menuOpen || menuClosing,
                            reducedMotion = still,
                            modifier = Modifier.weight(1.3f).fillMaxHeight(),
                            lyrics = { lyrics(true, false) },
                        ) { controlModifier ->
                            MinimalTransport(
                                playback = playback, controls = state.controls, clock = clock, ink = ink,
                                accent = Color(palette.accent), commands = sheetCommands, light = !dark,
                                onOpenQuality = { onOpenTools("quality") },
                                onOpenSleep = onOpenSleep, sleepActive = sleepActive, sleepLabel = sleepLabel,
                                onSleepAnchor = onSleepAnchor, onMoreAnchor = { moreAnchor = it },
                                onOpenMore = { menuOpen = true; menuClosing = false },
                                onPrevious = { coverController.skip(DragDirection.PREV) },
                                onNext = { coverController.skip(DragDirection.NEXT) },
                                modifier = controlModifier.minimalSection("controls"),
                                compact = true,
                            )
                        }
                    }
                } else HorizontalPager(
                    state = pagerState,
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f)
                        .then(if(page==1)Modifier.minimalSection("lyrics")else Modifier)
                        // 封面拖动 / 切歌动画期间，把 pager 提到共用底栏之上 ——
                        // 正在移动的封面拖进进度条、播放按钮区域时能自然遮挡它们。
                        // 只影响绘制顺序；pager 内容都在自身边界内，实际越界的只有移动中的封面。
                        .zIndex(if (coverStackState.phase != StackPhase.IDLE) 1f else 0f),
                    beyondViewportPageCount = 1,
                    key = { it },
                    // 固定一版 280ms 的吸附曲线（不再是平台默认弹黄）：拖动跟手不变，
                    // 松手后的归位节奏稳定在 260~300ms —— 掉帧的"快慢不一"从根上消掉。
                    flingBehavior = PagerDefaults.flingBehavior(
                        pagerState,
                        snapAnimationSpec = TingYuMotion.StandardSpring,
                    ),
                ) { index ->
                    if (index == 0) {
                        MinimalCoverPage(
                            state = state,
                            artwork = displayArtwork,
                            palette = palette,
                            ink = ink,
                            light = !dark,
                            clock = clock,
                            active = page == 0 && !detour,
                            visiblePage = page == 0,
                            still = still,
                            stack = coverStackState,
                            covers = coverCaches,
                            skipTransaction = skipTransaction,
                            onOpenLyrics = { scope.launch { pagerState.animateScrollToPage(1) } },
                            // 歌手名点击 → 动作总线 artistOpen（value = 歌手串里的序号），由 JS 开歌手页。
                            onOpenArtist = { index -> commands.openArtist(index) },
                            onOpenSource = { onOpenTools("quality") },
                            // 拖动时封面向反方向漂一点点（CSS 的 parallax），只动图层不重画。
                            parallax = {
                                if (pagerState.currentPage == 0) -pagerState.currentPageOffsetFraction * 22f else 0f
                            },
                            // 只有这块封面在手势里：从别处开始的滑动仍归 pager。
                            coverGesture = Modifier.coverStackDrag(coverStackState, coverController),
                        )
                    } else {
                        // Smooth lyric follow waits for the horizontal pager to settle.
                        lyrics(page == 1, pagerState.isScrollInProgress)
                    }
                }

                if (!lyricsSideBySide) MinimalTransport(
                    playback = playback,
                    controls = state.controls,
                    clock = clock,
                    ink = ink,
                    accent = Color(palette.accent),
                    commands = sheetCommands,
                    light = !dark,
                    onOpenQuality = { onOpenTools("quality") },
                    onOpenSleep = onOpenSleep,
                    sleepActive = sleepActive,
                    sleepLabel = sleepLabel,
                    onSleepAnchor = onSleepAnchor,
                    onMoreAnchor = { moreAnchor = it },
                    onOpenMore = { menuOpen = true; menuClosing = false },
                    moreMenu = {},
                    // 与手势共用同一个过渡控制器：先跑封面动画，动画里的那一次命令由它发。
                    onPrevious = { coverController.skip(DragDirection.PREV) },
                    onNext = { coverController.skip(DragDirection.NEXT) },
                    modifier = Modifier.padding(top = 2.dp).minimalSection("controls"),
                )
            }
        }
        if (menuOpen || menuClosing) {
            MoreMenu(
                qualityMode = state.controls.qualityMode,
                effectsOn = state.controls.effectsOn,
                shown = menuOpen,
                safeBottom = safeBottom,
                safeTop = safeTop,
                anchor = moreAnchor.takeIf { it.width > 0f },
                backdrop = Color(palette.base),
                sleepStatus = sleepLabel.takeIf { sleepActive }.orEmpty(),
                onExited = { menuClosing = false },
                onDismiss = dismissMenu,
                onPick = { pick ->
                    dismissMenu()
                    when (pick) {
                        -1 -> onOpenStyle()
                        0 -> sheetCommands.openAudioQuality()
                        1 -> sheetCommands.openAudioEffects()
                        2 -> sheetCommands.openLyricsPanel()
                        3 -> onOpenSleep?.invoke()
                        5 -> commands.songOperations(playback.track.key)
                        else -> commands.openPlaybackSettings()
                    }
                },
            )
        }

    }
    }
}

/**
 * 页面时钟：只在正在出声时跟着帧走，暂停时立刻停。
 *
 * 这不是独立计时器 —— 它读的是 {@link MinimalPlayback} 的锚点，自己不持有任何播放事实。
 * 暂停/后台时 `withFrameNanos` 不再被调度，页面自然静止。
 */
@Composable
private fun rememberMinimalClock(playback: MinimalPlayback,active:Boolean): State<Long> {
    val now = remember { mutableLongStateOf(SystemClock.elapsedRealtime()) }
    LaunchedEffect(playback.source, playback.playing, playback.anchorElapsedMs,active) {
        now.longValue = SystemClock.elapsedRealtime()
        if (active && playback.playing && playback.source != MinimalClockSource.NONE) {
            // 2026-12-11：页面时钟按 60Hz 取样，而不是跟着 120Hz 显示器每帧写一次。
            // 进度条和歌词填充只需要连续的视觉采样；120Hz 写 State 会让 SeekRow、
            // 语义树和活动歌词行每秒各失效 120 次，收益远小于开销。
            // 若以后确实需要 120Hz 逐字歌词，另开独立高频通道，不要把这个全局时钟提速。
            var lastSampleNanos = 0L
            while (true) {
                withFrameNanos { frameNanos ->
                    if (lastSampleNanos == 0L ||
                        frameNanos - lastSampleNanos >= MINIMAL_CLOCK_SAMPLE_NANOS) {
                        lastSampleNanos = frameNanos
                        now.longValue = SystemClock.elapsedRealtime()
                    }
                }
            }
        }
    }
    return now
}

@Composable
private fun TopBar(
    ink: MinimalInk,
    liked: Boolean,
    likeDisabled: Boolean,
    trackKey: String,
    onLyricsPage: Boolean,
    commands: MinimalPlayerCommands,
    onCollapse: () -> Unit,
    onOpenStage: () -> Unit,
    modifier: Modifier = Modifier,
    landscapeMetadata: (@Composable () -> Unit)? = null,
    tvCastEnabled: Boolean = true,
) {
    val compactStage = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 340 || landscapeMetadata != null
    val collapse: @Composable () -> Unit = {
        TopIcon("收起播放页", onClick = onCollapse) {
            Canvas(Modifier.size(23.dp)) {
                val u = size.minDimension / 23f
                val w = 1.8f * u
                drawLine(ink.ink, Offset(5f * u, 9.5f * u), Offset(11.5f * u, 16f * u), w, StrokeCap.Round)
                drawLine(ink.ink, Offset(11.5f * u, 16f * u), Offset(18f * u, 9.5f * u), w, StrokeCap.Round)
            }
        }
    }
    val actions: @Composable () -> Unit = {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
            io.github.huleixin.tingyu.chrome.TvCastHeaderAction(ink.ink,
                enabled = tvCastEnabled && trackKey.isNotBlank())
            if (trackKey.isNotBlank()) TopIcon("添加到歌单", onClick = { commands.addToPlaylist(trackKey) }) {
                PlaylistAddGlyph(ink.ink, Modifier.size(21.dp))
            }
            TopIcon(
                label = if (liked) "取消喜欢" else "喜欢",
                enabled = true,
                onClick = { commands.like() },
            ) {
                Box(Modifier.graphicsLayer { alpha = if (likeDisabled) 0.55f else 1f }) {
                    LiquidIcon(liked) { shown -> HeartGlyph(shown, if (shown) Color(0xFFFF7B88) else ink.ink, Modifier.size(21.dp)) }
                }
            }

            if (onLyricsPage) {
                val stageInteraction = remember { MutableInteractionSource() }
                Row(Modifier.height(48.dp).width(if (compactStage) 44.dp else 112.dp).semantics { contentDescription = "歌词舞台" }
                    .clickable(interactionSource = stageInteraction, indication = null, onClick = onOpenStage), verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally)) {
                    LyricStageIcon(ink.ink, Modifier.size(28.dp))
                    if (!compactStage) Text("歌词舞台", color = ink.ink, fontSize = 14.sp, maxLines = 1, softWrap = false)
                }
            }
        }
    }
    Row(
        modifier.fillMaxWidth().padding(top = 6.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        if (landscapeMetadata != null) {
            Box(Modifier.weight(1f).padding(start = 10.dp)) { collapse() }
            Row(Modifier.weight(1.3f).padding(start = 26.dp, end = 10.dp),
                verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f).padding(end = 8.dp)) { landscapeMetadata() }
                actions()
            }
        } else {
            Box(Modifier.padding(start = 10.dp)) { collapse() }
            Box(Modifier.padding(end = 10.dp)) { actions() }
        }
    }
}

/** Anchored menu; lets the existing player own entry, exit and back. */
@Composable
internal fun MoreMenu(
    qualityMode: String,
    effectsOn: Boolean,
    shown: Boolean,
    safeBottom: Float,
    safeTop: Float = 0f,
    anchor: Rect? = null,
    backdrop: Color? = null,
    sleepStatus: String = "",
    onExited: () -> Unit,
    onDismiss: () -> Unit,
    onPick: (Int) -> Unit,
) {
    val reduced = io.github.huleixin.tingyu.chrome.LocalLiquidReduced.current
    val progress = remember { Animatable(0f) }
    val openingBackdrop = remember { backdrop }
    BackHandler(enabled = shown) { onDismiss() }
    LaunchedEffect(shown, reduced) {
        if (shown) {
            if (reduced) progress.snapTo(1f)
            else progress.animateTo(1f, TingYuMotion.MiuixPopupEnterSpring)
        } else {
            if (reduced) progress.snapTo(0f)
            else progress.animateTo(0f, TingYuMotion.MiuixPopupExitSpring)
            onExited()
        }
    }
    val density=LocalDensity.current
    var origin by remember{mutableStateOf(Offset.Zero)}
    var panelSize by remember{mutableStateOf(IntSize.Zero)}
    BoxWithConstraints(Modifier.fillMaxSize().zIndex(5f).onGloballyPositioned{origin=it.positionInRoot()}) {
        val viewport=IntSize(constraints.maxWidth,constraints.maxHeight)
        val anchored=if(anchor!=null)Modifier.offset{
            minimalMoreMenuPosition(anchor.translate(-origin),panelSize,viewport,
                with(density){safeTop.dp.roundToPx()},with(density){safeBottom.dp.roundToPx()},
                with(density){12.dp.roundToPx()},with(density){8.dp.roundToPx()})
        }.widthIn(max=(maxWidth-24.dp).coerceAtLeast(0.dp))
            .heightIn(max=(maxHeight-safeTop.dp-safeBottom.dp-24.dp).coerceAtLeast(0.dp))
        else Modifier.align(Alignment.BottomEnd).padding(end=18.dp,bottom=(safeBottom+64f).dp)
        if (shown) {
            Box(
                Modifier
                    .fillMaxSize()
                    .clickable(
                        interactionSource = remember { MutableInteractionSource() },
                        indication = null,
                        onClick = onDismiss,
                    ),
            )
        }
        // 菜单本体拆成独立面板：不建独立 Popup 窗口（避免抢走 Activity windowFocus 导致动画降级），
        // 运动只动这一层 graphicsLayer：位移/缩放/透明度都是渲染线程的图层属性，
        // 不触发面板重绘，更不触发面板重新排版。
        Box(
            anchored.testTag("minimal-more-menu").onSizeChanged{panelSize=it}
                .graphicsLayer {
                    val p = progress.value.coerceIn(0f, 1.08f)
                    alpha = if(anchor!=null&&panelSize==IntSize.Zero)0f else (p * 1.35f).coerceIn(0f, 1f)
                    translationY = 14.dp.toPx() * (1f - p)
                    val scale = 0.84f + 0.16f * p
                    scaleX = scale
                    scaleY = scale
                    transformOrigin = androidx.compose.ui.graphics.TransformOrigin(0.92f, 1f)
                },
        ) {
            Box(if(anchor!=null)Modifier.verticalScroll(rememberScrollState())else Modifier){MoreMenuPanel(qualityMode, effectsOn, openingBackdrop, sleepStatus) { if (shown) onPick(it) }}
        }
    }
}

@Composable
internal fun MoreMenuPanel(
    qualityMode: String,
    effectsOn: Boolean,
    backdrop: Color? = null,
    sleepStatus: String = "",
    onPick: (Int) -> Unit,
) {
    val radius = RoundedCornerShape(17.dp)
    val theme = io.github.huleixin.tingyu.chrome.playerPanelTheme(backdrop)
    val fontScale = LocalDensity.current.fontScale
    Column(Modifier.width((252f + (fontScale - 1f).coerceAtLeast(0f) * 68f).dp)
        .clip(radius).background(theme.surface).border(1.dp, theme.line, radius).padding(6.dp)) {
        PlayerOverlayRows(theme, listOf(
            PlayerOverlayItem(0, "音质选择", "audio-lines", qualityMode),
            PlayerOverlayItem(1, "听屿音效", "sliders-horizontal", if (effectsOn) "已开启" else "已关闭"),
            PlayerOverlayItem(-1, "播放器风格", "panels-top-left", "经典极简", divider = true),
            PlayerOverlayItem(2, "歌词工具", "captions"),
            PlayerOverlayItem(3, "睡眠定时", "timer", sleepStatus, divider = true),
            PlayerOverlayItem(4, "播放设置", "settings-2"),
            PlayerOverlayItem(5, "歌曲操作", "music2", divider = true),
        ), onPick = onPick)
    }
}

@Composable
internal fun HeartGlyph(liked: Boolean, color: Color, modifier: Modifier) {
    Canvas(modifier) {
        val u = size.minDimension / 21f
        val path = Path().apply {
            moveTo(10.5f * u, 17.6f * u)
            cubicTo(3.2f * u, 12.4f * u, 2.2f * u, 8.6f * u, 4.4f * u, 6.3f * u)
            cubicTo(6.4f * u, 4.2f * u, 9.6f * u, 4.9f * u, 10.5f * u, 7.1f * u)
            cubicTo(11.4f * u, 4.9f * u, 14.6f * u, 4.2f * u, 16.6f * u, 6.3f * u)
            cubicTo(18.8f * u, 8.6f * u, 17.8f * u, 12.4f * u, 10.5f * u, 17.6f * u)
            close()
        }
        if (liked) drawPath(path, color) else drawPath(path, color, style = Stroke(1.8f * u, cap = StrokeCap.Round))
    }
}

/** 44dp 命中区 + 44dp 的图标盒；关闭时 0.35 透明度（与 CSS 的 :disabled 一致）。 */
@Composable
private fun TopIcon(
    label: String,
    enabled: Boolean = true,
    onClick: () -> Unit,
    content: @Composable () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val pressScale by animateFloatAsState(
        targetValue = if (pressed && enabled) 0.90f else 1f,
        animationSpec = spring(dampingRatio = 0.72f, stiffness = 950f),
        label = "minimal-top-icon-press",
    )
    Box(
        Modifier
            .size(44.dp)
            .graphicsLayer { scaleX = pressScale; scaleY = pressScale }
            .semantics { contentDescription = label }
            .clickable(interactionSource = interaction, indication = null, enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.graphicsLayer { alpha = if (enabled) 1f else 0.35f }) { content() }
    }
}
