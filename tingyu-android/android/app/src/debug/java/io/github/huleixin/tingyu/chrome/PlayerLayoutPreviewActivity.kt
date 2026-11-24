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
                    controls = MinimalControls(canPrevious = true, canNext = true, bound = true, quality = "FLAC", qualityLevel = "flac", light = light, likeDisabled = false),
                    palette = buildMinimalPalette(artwork.colors, light))) }
                val commands = remember { BridgeMinimalCommands(MinimalCommandSender { action, value ->
                    when (action) {
                        MinimalActions.TOGGLE -> state = state.copy(playback = state.playback.copy(playing = !state.playback.playing, anchorElapsedMs = SystemClock.elapsedRealtime()))
                        MinimalActions.SEEK -> state = state.copy(playback = state.playback.copy(anchorPositionMs = (value * 1000).toLong(), anchorElapsedMs = SystemClock.elapsedRealtime()))
                    }
                    android.util.Log.i("TingyuLayoutFixture", action)
                    true
                }, { true }) }
                CompositionLocalProvider(LocalPadWindow provides PadWindow(maxWidth.value, maxHeight.value),
                    LocalInterfacePalette provides InterfacePalette(light), LocalNativePageBottomPx provides 0f) {
                    if (immersive) ImmersivePlayerHost(state, artwork, commands, MinimalQueue(), true, 0, {}, {}, {}, {},
                        Modifier.fillMaxSize(), initialPage = if (lyrics) MeloXNowPlayingPage.Lyrics else MeloXNowPlayingPage.Artwork)
                    else MinimalPlayerScreen(state, artwork, commands, initialPage = if (lyrics) 1 else 0,
                        light = light, safeTop = 0f, safeBottom = 0f, detour = false, onCollapse = {}, onOpenStage = {}, modifier = Modifier.fillMaxSize())
                }
            }
        }
    }
}
