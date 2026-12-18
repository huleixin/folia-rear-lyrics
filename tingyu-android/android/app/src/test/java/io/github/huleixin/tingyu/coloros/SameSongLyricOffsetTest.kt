package io.github.huleixin.tingyu.coloros

import android.os.Looper
import io.github.huleixin.tingyu.minimal.MinimalPlayerRuntime
import io.github.huleixin.tingyu.playback.LyricTimelineOffset
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class SameSongLyricOffsetTest {
    @Test fun refreshesReadyRowsWithoutChangingThePausedPlaybackClock() {
        val app = RuntimeEnvironment.getApplication()
        val runtime = MinimalPlayerRuntime.get(app)
        val key = "local:lyric-offset-regression"
        LyricTimelineOffset.resetForTest()
        ColorOsLyricBridge.setPending(
            JSONObject().put("lyric", "[00:12.000]first\n[00:20.000]second").toString(),
            false, key,
        )
        runtime.start()
        try {
            runtime.onBridgeFrame(JSONObject().put("session", "lyric-offset-test")
                .put("trackKey", key).put("title", "Fixture").put("position", 15.0).put("playing", false))
            awaitStart(runtime, 12.0)
            val playback = runtime.state.value.playback

            FoliaColorOsLyricsPlugin.applyLyricOffset(app, key, 60_000)
            awaitStart(runtime, 72.0)
            FoliaColorOsLyricsPlugin.applyLyricOffset(app, "local:other-song", 20_000)
            FoliaColorOsLyricsPlugin.applyLyricOffset(app, key, -4_000)
            awaitStart(runtime, 8.0)
            FoliaColorOsLyricsPlugin.applyLyricOffset(app, key, 0)
            awaitStart(runtime, 12.0)

            assertEquals(playback, runtime.state.value.playback)
        } finally {
            runtime.stop()
            runtime.clearBridge()
            ColorOsLyricBridge.setPending(null, false, key)
            LyricTimelineOffset.resetForTest()
        }
    }

    private fun awaitStart(runtime: MinimalPlayerRuntime, expected: Double) {
        val end = System.nanoTime() + 4_000_000_000L
        do {
            shadowOf(Looper.getMainLooper()).idle()
            if (runtime.state.value.lyrics.lines.firstOrNull()?.startSec == expected) return
            Thread.sleep(10)
        } while (System.nanoTime() < end)
        assertEquals(expected, runtime.state.value.lyrics.lines.firstOrNull()?.startSec ?: -1.0, 0.001)
    }
}
