package io.github.huleixin.tingyu.chrome

import android.content.Context
import android.graphics.Bitmap
import androidx.test.core.app.ApplicationProvider
import io.github.huleixin.tingyu.minimal.cover.CoverStackArtwork
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class CoverPresentationQualityTest {
    @Test fun physicalPixelBucketsRoundUpAndStayBounded() {
        assertEquals(0, coverDecodeBucket(0))
        assertEquals(192, coverDecodeBucket(165))
        assertEquals(1152, coverDecodeBucket(1110))
        assertEquals(2048, coverDecodeBucket(4320))
    }
    @Test fun sameSongSeedUpgradesPreviewAndNeverDowngradesSameSource() {
        val covers = CoverStackArtwork(ApplicationProvider.getApplicationContext<Context>())
        try {
            val preview = Bitmap.createBitmap(80,80,Bitmap.Config.ARGB_8888)
            val full = Bitmap.createBitmap(390,390,Bitmap.Config.ARGB_8888)
            covers.seed("track",preview,"source:thumb")
            covers.seed("track",full,"source:original")
            assertEquals(390,covers.of("track")!!.width)
            covers.seed("track",preview,"source:original")
            assertEquals(390,covers.of("track")!!.width)
            assertNull(covers.of("other"))
        } finally { covers.release() }
    }
    @Test fun previousListeningHistoryIsNotAnUnboundedBitmapCache() {
        val covers = CoverStackArtwork(ApplicationProvider.getApplicationContext<Context>())
        try {
            val sample = Bitmap.createBitmap(16,16,Bitmap.Config.ARGB_8888)
            repeat(20) { covers.seed("track-$it",sample,"source-$it") }
            assertNull(covers.of("track-0"))
            assertNotNull(covers.of("track-19"))
            assertEquals(8,(0 until 20).count { covers.of("track-$it") != null })
        } finally { covers.release() }
    }
}
