package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.minimal.MinimalLyricLine
import io.github.huleixin.tingyu.minimal.MinimalLyrics
import io.github.huleixin.tingyu.minimal.MinimalLyricsStatus
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class Round2PerformanceTest {

    private fun appRoot(): File {
        var dir = File(System.getProperty("user.dir") ?: ".")
        repeat(4) {
            val candidate = File(dir, "src/main/java/io/github/huleixin/tingyu/chrome")
            if (candidate.isDirectory) return dir
            val appSub = File(dir, "app/src/main/java/io/github/huleixin/tingyu/chrome")
            if (appSub.isDirectory) return File(dir, "app")
            dir = dir.parentFile ?: dir
        }
        error("Could not locate app directory from ${System.getProperty("user.dir")}")
    }

    @Test
    fun compactDataCacheKeyStaysBoundedAndSeparatesSizes() {
        val hugeDataUrl = "data:image/jpeg;base64," + "A".repeat(16_384)
        val defaultKey = compactDataCacheKey(hugeDataUrl, maxSizePx = 0, allowRgb565 = false)
        val thumbKey = compactDataCacheKey(hugeDataUrl, maxSizePx = 140, allowRgb565 = true)
        assertTrue(defaultKey.length < 64)
        assertTrue(thumbKey.length < 64)
        assertFalse(defaultKey == thumbKey)
        assertEquals(defaultKey, compactDataCacheKey(hugeDataUrl, maxSizePx = 0, allowRgb565 = false))
    }

    @Test
    fun miniLyricWakeMsCapsFrameWakeupsBetweenLines() {
        val lyrics = MinimalLyrics(
            songKey = "s1",
            status = MinimalLyricsStatus.READY,
            lines = listOf(
                MinimalLyricLine(startSec = 5.0, endSec = 10.0, text = "Line 1"),
                MinimalLyricLine(startSec = 10.0, endSec = 14.0, text = "Line 2"),
            ),
        )
        assertEquals(4000L, nextMiniLyricWakeMs(lyrics, 1.0, 1f))
        assertEquals(85L, nextMiniLyricWakeMs(lyrics, 4.915, 1f))
        assertEquals(2000L, nextMiniLyricWakeMs(lyrics, 6.0, 2f))
        assertEquals(125L, nextMiniLyricWakeMs(lyrics, 9.875, 1f))
        assertEquals(null, nextMiniLyricWakeMs(lyrics, 11.0, 1f))
        assertEquals(null, nextMiniLyricWakeMs(lyrics, Double.NaN, 1f))
    }

    @Test
    fun selectiveRgb565AndBaselineProfileContractsHold() {
        val app = appRoot()
        val chrome = File(app, "src/main/java/io/github/huleixin/tingyu/chrome")
        val cacheSrc = File(chrome, "NativeArtworkCache.kt").readText()
        assertFalse(
            "Global ImageLoader must not force allowRgb565(true) for large artworks/backdrops",
            cacheSrc.contains(".allowRgb565(true)"),
        )
        assertTrue(
            "DataUriFetcherFactory should decode data URIs off the UI thread",
            cacheSrc.contains("class DataUriFetcherFactory"),
        )

        val widgetsSrc = File(chrome, "NativePageWidgets.kt").readText()
        assertTrue(widgetsSrc.contains("allowRgb565: Boolean = false"))
        assertTrue(widgetsSrc.contains("!LocalChromeRendering.current"))

        val profileSrc = File(app, "src/main/baseline-prof.txt").readText()
        assertTrue(profileSrc.contains("Lio/github/huleixin/tingyu/chrome/ComposeChromeHost;->**(**)**"))
        assertTrue(profileSrc.contains("HSPLandroidx/profileinstaller/**->**(**)**"))

        val gradleSrc = File(app, "build.gradle").readText()
        assertTrue(gradleSrc.contains("androidx.profileinstaller:profileinstaller:"))
    }
}
