package io.github.huleixin.tingyu.chrome

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.io.FileOutputStream

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class DiscoveryCoverStorageTest {
    private lateinit var context: Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        DiscoveryCoverStorage.setScope(context, "default")
        DiscoveryCoverStorage.resetAll(context)
    }

    private fun createTempSourceImage(width: Int, height: Int, color: Int): Uri {
        val file = File(context.cacheDir, "src_${width}x${height}.png")
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        bmp.eraseColor(color)
        FileOutputStream(file).use { fos ->
            bmp.compress(Bitmap.CompressFormat.PNG, 100, fos)
        }
        bmp.recycle()
        return Uri.fromFile(file)
    }

    @Test
    fun savesAllFourCoversIndependentlyAndSupportsResetOneAndResetAll() {
        val bannerUri = createTempSourceImage(1600, 900, 0xFF224466.toInt())
        val squareUri = createTempSourceImage(1000, 1000, 0xFF336699.toInt())

        assertTrue(DiscoveryCoverStorage.cropAndSave(context, "roam", bannerUri))
        assertTrue(DiscoveryCoverStorage.cropAndSave(context, "style", squareUri))
        assertTrue(DiscoveryCoverStorage.cropAndSave(context, "time", squareUri))
        assertTrue(DiscoveryCoverStorage.cropAndSave(context, "explore", squareUri))

        for (kind in DiscoveryCoverStorage.ALL_KINDS) {
            assertTrue("Expected custom cover for $kind", DiscoveryCoverStorage.hasCustomCover(context, kind))
            assertNotNull(DiscoveryCoverStorage.resolveCustomFile(context, kind))
        }

        // Reset one without affecting others
        assertTrue(DiscoveryCoverStorage.resetOne(context, "style"))
        assertFalse(DiscoveryCoverStorage.hasCustomCover(context, "style"))
        assertTrue(DiscoveryCoverStorage.hasCustomCover(context, "roam"))
        assertTrue(DiscoveryCoverStorage.hasCustomCover(context, "time"))
        assertTrue(DiscoveryCoverStorage.hasCustomCover(context, "explore"))

        // Reset all
        assertTrue(DiscoveryCoverStorage.resetAll(context))
        for (kind in DiscoveryCoverStorage.ALL_KINDS) {
            assertFalse(DiscoveryCoverStorage.hasCustomCover(context, kind))
        }
    }

    @Test
    fun isolatesCustomCoversByAccountScopeAndSurvivesRestart() {
        val uriA = createTempSourceImage(800, 800, 0xFF112233.toInt())
        DiscoveryCoverStorage.setScope(context, "account-A")
        assertTrue(DiscoveryCoverStorage.cropAndSave(context, "roam", uriA))
        assertTrue(DiscoveryCoverStorage.hasCustomCover(context, "roam"))

        // Switching to account B must not see account A's custom cover
        DiscoveryCoverStorage.setScope(context, "account-B")
        assertFalse(DiscoveryCoverStorage.hasCustomCover(context, "roam"))

        // Switching back to account A (simulating restart/restore) preserves account A's cover
        DiscoveryCoverStorage.setScope(context, "account-A")
        assertTrue(DiscoveryCoverStorage.hasCustomCover(context, "roam"))
    }

    @Test
    fun fallsBackToNullOnCorruptedOrEmptyCustomFile() {
        val file = DiscoveryCoverStorage.coverFile(context, "time")
        file.parentFile?.mkdirs()
        file.writeBytes(byteArrayOf(1, 2, 3)) // < 64 bytes corrupted stub
        assertNull(DiscoveryCoverStorage.resolveCustomFile(context, "time"))
        assertFalse(DiscoveryCoverStorage.hasCustomCover(context, "time"))
    }

    @Test
    fun computesBoundedCropRectsForBannerAndSquare() {
        val bannerRect = DiscoveryCoverStorage.computeCropRect(1600, 1200, 2.2f, 0.5f, 0.5f, 1.5f)
        assertTrue(bannerRect.left >= 0 && bannerRect.top >= 0)
        assertTrue(bannerRect.right <= 1600 && bannerRect.bottom <= 1200)
        assertTrue(bannerRect.width() > bannerRect.height())

        val squareRect = DiscoveryCoverStorage.computeCropRect(1600, 900, 1.0f, 0.5f, 0.5f, 1.0f)
        assertEquals(900, squareRect.width())
        assertEquals(900, squareRect.height())
    }

    @Test
    fun stagesDecodesCropsAndPersistsPngJpegAndWebpForAllFourCovers() {
        val formats = listOf(
            "roam" to android.graphics.Bitmap.CompressFormat.PNG,
            "style" to android.graphics.Bitmap.CompressFormat.JPEG,
            "time" to android.graphics.Bitmap.CompressFormat.WEBP_LOSSY,
            "explore" to android.graphics.Bitmap.CompressFormat.JPEG,
        )
        val tmpDir = File(context.cacheDir, "test_inputs").apply { mkdirs() }
        for ((kind, fmt) in formats) {
            val src = android.graphics.Bitmap.createBitmap(1080, 1920, android.graphics.Bitmap.Config.ARGB_8888)
            val inputFile = File(tmpDir, "$kind.img")
            inputFile.outputStream().use { src.compress(fmt, 90, it) }
            src.recycle()

            val uri = android.net.Uri.fromFile(inputFile)
            val decoded = DiscoveryCoverStorage.decodeOrientedBitmap(context, uri, maxEdge = 1280)
            assertNotNull("decode failed for $kind ($fmt)", decoded)
            decoded?.recycle()

            val saved = DiscoveryCoverStorage.cropAndSave(context, kind, uri, 0.5f, 0.5f, 1.2f)
            assertTrue("cropAndSave failed for $kind", saved)
            assertTrue(DiscoveryCoverStorage.hasCustomCover(context, kind))
        }
        assertTrue(DiscoveryCoverStorage.resetOne(context, "style"))
        assertFalse(DiscoveryCoverStorage.hasCustomCover(context, "style"))
        assertTrue(DiscoveryCoverStorage.hasCustomCover(context, "roam"))
        assertTrue(DiscoveryCoverStorage.resetAll(context))
        for (kind in DiscoveryCoverStorage.ALL_KINDS) {
            assertFalse(DiscoveryCoverStorage.hasCustomCover(context, kind))
        }
    }
}
