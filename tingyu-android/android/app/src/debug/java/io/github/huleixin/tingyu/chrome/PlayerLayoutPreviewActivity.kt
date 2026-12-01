package io.github.huleixin.tingyu.chrome

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.os.Bundle
import android.os.SystemClock
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import io.github.huleixin.tingyu.minimal.*
import io.github.huleixin.tingyu.minimal.ui.MinimalPlayerScreen
import io.github.huleixin.tingyu.minimal.immersive.ImmersivePlayerHost
import io.github.huleixin.tingyu.minimal.immersive.port.MeloXNowPlayingPage

// PlayerLayoutPreviewActivity.kt: debug-only fixtures rendered by the real player components.
// These commands update fixture state only; they do not certify audio or USB hardware.
class PlayerLayoutPreviewActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val light = intent.getBooleanExtra("light", false)
        val immersive = intent.getStringExtra("style") != "classic"
        val lyrics = intent.getBooleanExtra("lyrics", false)
        val playing = intent.getBooleanExtra("playing", false)
        val showQueue = intent.getBooleanExtra("queue", false)
        val staleTransport = intent.getBooleanExtra("staleTransport", false)
        val initialQuality = intent.getStringExtra("quality") ?: "FLAC"
        val bitmap = Bitmap.createBitmap(640, 640, Bitmap.Config.ARGB_8888).apply {
            val canvas = Canvas(this)
            canvas.drawColor(if (light) 0xffdce7ed.toInt() else 0xff234966.toInt())
            val paint = Paint(Paint.ANTI_ALIAS_FLAG)
            paint.color = if (light) 0xffaacbd5.toInt() else 0xff527ca0.toInt()
            canvas.drawCircle(450f, 155f, 125f, paint)
            paint.color = if (light) 0xff497980.toInt() else 0xff102d49.toInt()
            canvas.drawRect(0f, 400f, 640f, 640f, paint)
        }
        val artwork = MinimalArtwork("ui-fixture", bitmap = bitmap, colors = coverColorsOf(bitmap), settled = true)
        val lines = listOf("夜色落在海面", "远处亮起一颗星", "风吹过安静的岛屿", "我们听见潮汐", "把旋律留在此刻", "让时间缓缓前行", "明天仍有新的光", "在听屿与你相遇")
            .mapIndexed { i, text -> MinimalLyricLine(i * 8.0, (i + 1) * 8.0, text,
                words = text.mapIndexed { j, c -> MinimalLyricWord(c.toString(), i * 8.0 + j * 8.0 / text.length, i * 8.0 + (j + 1) * 8.0 / text.length) }) }
        setContent {
            BoxWithConstraints(Modifier.fillMaxSize()) {
                var state by remember { mutableStateOf(MinimalPlayerState(
                    playback = MinimalPlayback(MinimalTrack("ui-fixture", "星光与潮汐", "听屿 · 布局验收样本", durationMs = 180000),
                        anchorPositionMs = 26000, anchorElapsedMs = SystemClock.elapsedRealtime(), playing = playing, source = MinimalClockSource.BRIDGE, epoch = "fixture"),
                    lyrics = MinimalLyrics("ui-fixture", "fixture", "fixture", MinimalLyricsStatus.READY, lines, true),
                    controls = MinimalControls(canPrevious = true, canNext = true, bound = true, quality = initialQuality, light = light, likeDisabled = false),
                    palette = buildMinimalPalette(artwork.colors, light))) }
                var queue by remember { mutableStateOf(MinimalQueue(version = 1, currentIndex = 0, currentKey = "ui-fixture-0", mode = "off", total = 30,
                    items = (0 until 30).map { MinimalQueueItem("ui-fixture-$it#0", "ui-fixture-$it", "队列样本 %02d".format(it + 1), "听屿 · 交互验收") })) }
                val queueCommands = remember { BridgeMinimalCommands(MinimalCommandSender { action, value ->
                    fun move(from: Int, to: Int) {
                        if (from !in queue.items.indices || to !in queue.items.indices) return
                        val current = queue.currentKey
                        val items = queue.items.toMutableList().apply { add(to, removeAt(from)) }
                        queue = queue.copy(items = items, version = queue.version + 1, currentIndex = items.indexOfFirst { it.songKey == current })
                    }
                    when (action) {
                        MinimalActions.TOGGLE -> state = state.copy(playback = state.playback.copy(playing = !state.playback.playing, anchorElapsedMs = SystemClock.elapsedRealtime()))
                        MinimalActions.SEEK -> state = state.copy(playback = state.playback.copy(anchorPositionMs = (value * 1000).toLong(), anchorElapsedMs = SystemClock.elapsedRealtime()))
                        MinimalActions.PLAYBACK_MODE, MinimalActions.LOOP -> {
                            val modes = listOf("off", "all", "one", "shuffle")
                            val mode = modes[(modes.indexOf(queue.mode) + 1) % modes.size]
                            queue = queue.copy(mode = mode)
                            state = state.copy(controls = state.controls.copy(mode = mode))
                        }
                        MinimalActions.QUEUE_PLAY -> {
                            val i = value.toInt()
                            queue.items.getOrNull(i)?.let { item ->
                                queue = queue.copy(currentIndex = i, currentKey = item.songKey)
                                state = state.copy(playback = state.playback.copy(track = state.playback.track.copy(key = item.songKey, title = item.title)))
                            }
                        }
                        MinimalActions.QUEUE_REMOVE -> {
                            val items = queue.items.filterIndexed { i, _ -> i != value.toInt() }
                            queue = queue.copy(items = items, total = items.size, version = queue.version + 1, currentIndex = items.indexOfFirst { it.songKey == queue.currentKey })
                        }
                        MinimalActions.QUEUE_NEXT -> move(value.toInt(), (queue.currentIndex + 1).coerceAtMost(queue.items.lastIndex))
                        MinimalActions.QUEUE_END -> move(value.toInt(), queue.items.lastIndex)
                        MinimalActions.QUEUE_REORDER -> {
                            val packed = value.toLong()
                            if (packed / 100000000 == queue.version) move((packed % 100000000 / 10000).toInt(), (packed % 10000).toInt())
                        }
                        MinimalActions.NEXT, MinimalActions.PREVIOUS -> {
                            val labels = listOf("MP3", "FLAC", "Hi-Res")
                            state = state.copy(controls = state.controls.copy(quality = labels[(labels.indexOf(state.controls.quality) + 1) % labels.size]))
                        }
                    }
                    android.util.Log.i("TingyuLayoutFixture", "$action value=$value mode=${queue.mode} current=${queue.currentIndex} version=${queue.version} first=${queue.items.firstOrNull()?.uid}")
                    true
                }, { true }) }
                val commands = remember { object : MinimalPlayerCommands by queueCommands { override val available get() = !staleTransport } }
                CompositionLocalProvider(LocalPadWindow provides PadWindow(maxWidth.value, maxHeight.value),
                    LocalInterfacePalette provides InterfacePalette(light), LocalNativePageBottomPx provides 0f) {
                    if (immersive) ImmersivePlayerHost(state, artwork, commands, queue, true, 0, {}, {}, {}, {},
                        Modifier.fillMaxSize(), queueCommands = queueCommands, initialPage = if (showQueue) MeloXNowPlayingPage.Queue else if (lyrics) MeloXNowPlayingPage.Lyrics else MeloXNowPlayingPage.Artwork)
                    else MinimalPlayerScreen(state, artwork, commands, initialPage = if (lyrics) 1 else 0,
                        light = light, safeTop = 0f, safeBottom = 0f, detour = false, onCollapse = {}, onOpenStage = {}, modifier = Modifier.fillMaxSize())
                }
            }
        }
    }
}
