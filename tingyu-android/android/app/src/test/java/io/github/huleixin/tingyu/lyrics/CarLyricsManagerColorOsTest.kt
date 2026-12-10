package io.github.huleixin.tingyu.lyrics

import android.media.MediaMetadata
import android.os.Bundle
import io.github.huleixin.tingyu.coloros.ColorOsLyricBridge
import io.github.huleixin.tingyu.minimal.MinimalPlayerRuntime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CarLyricsManagerColorOsTest {
    private fun baseMetadata(lyricInfo: String? = null): MediaMetadata {
        val builder = MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_MEDIA_ID, "track:1")
            .putString(MediaMetadata.METADATA_KEY_TITLE, "Song")
            .putString(MediaMetadata.METADATA_KEY_ARTIST, "Artist")
            .putString(MediaMetadata.METADATA_KEY_ALBUM, "Album")
            .putLong(MediaMetadata.METADATA_KEY_DURATION, 180_000L)
        if (lyricInfo != null) {
            builder.putString(ColorOsLyricBridge.METADATA_KEY_LYRIC_INFO, lyricInfo)
        }
        return builder.build()
    }

    @Test
    fun canonicalRepublishesWhenOnlyColorOsLyricInfoChanges() {
        val context = RuntimeEnvironment.getApplication()
        val published = mutableListOf<MediaMetadata>()
        val sink = object : CarLyricsSessionSink {
            override fun publishMetadata(metadata: MediaMetadata, syncQueue: Boolean) {
                published += metadata
            }

            override fun publishSessionExtras(extras: Bundle) = Unit
        }
        val prefs = LyricsPreferences.get(context)
        prefs.update { LyricsPreferencesState(bluetooth = false) }
        val runtime = MinimalPlayerRuntime.get(context)
        val source = LyricsProjectionSource(runtime)
        val devices = A2dpLyricsDevices(context)
        val manager = CarLyricsManager(context, source, sink, prefs, devices)

        try {
            manager.canonical(baseMetadata())
            ShadowLooper.idleMainLooper()
            assertEquals(1, published.size)

            // Same metadata without lyricInfo changes should not re-publish needlessly.
            manager.canonical(baseMetadata())
            ShadowLooper.idleMainLooper()
            assertEquals(1, published.size)

            // Async ColorOS lyricInfo arrival only touches METADATA_KEY_LYRIC_INFO and must re-publish.
            val firstLyric = "[00:05.00]First line"
            manager.canonical(baseMetadata(firstLyric))
            ShadowLooper.idleMainLooper()
            assertEquals(2, published.size)
            assertEquals(firstLyric, published.last().getString(ColorOsLyricBridge.METADATA_KEY_LYRIC_INFO))

            // Updating lyricInfo text on the same track must also re-publish.
            val updatedLyric = "[00:05.00]First line\n[00:10.00]Second line"
            manager.canonical(baseMetadata(updatedLyric))
            ShadowLooper.idleMainLooper()
            assertEquals(3, published.size)
            assertEquals(updatedLyric, published.last().getString(ColorOsLyricBridge.METADATA_KEY_LYRIC_INFO))
        } finally {
            manager.close()
        }
    }

    @Test
    fun attachHonorsColorOsSessionToggleWithoutClearingRearTimeline() {
        ColorOsLyricBridge.clear()
        ColorOsLyricBridge.setPending("""{"lyric":"[00:01.000]hi"}""", false, "song-toggle")

        val hidden = MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_MEDIA_ID, "song-toggle")
        ColorOsLyricBridge.attach(hidden, "song-toggle", false)
        assertNull(hidden.build().getString(ColorOsLyricBridge.METADATA_KEY_LYRIC_INFO))
        // Disabling MediaSession attachment keeps Rear Display's cached timeline intact.
        assertEquals("""{"lyric":"[00:01.000]hi"}""", ColorOsLyricBridge.lyricInfoFor("song-toggle"))

        val shown = MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_MEDIA_ID, "song-toggle")
        ColorOsLyricBridge.attach(shown, "song-toggle", true)
        assertEquals("""{"lyric":"[00:01.000]hi"}""", shown.build().getString(ColorOsLyricBridge.METADATA_KEY_LYRIC_INFO))
    }
}
