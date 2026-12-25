package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.playback.ArtworkRenditionFallback.Mode
import org.junit.Assert.*
import org.junit.Test

class PageArtworkRenditionCacheTest {
    private val source = "https://y.gtimg.cn/music/photo_new/T002R500x500M000synthetic.jpg"

    @Test fun fallbackPixelsDoNotReplacePreferredSizeOrAnotherAlbum() {
        val smallPrimary = pageArtworkMemoryKey(source, 192, false, Mode.NONE)
        val smallFallback = pageArtworkMemoryKey(source, 192, false, Mode.SOURCE)
        assertNotEquals(smallPrimary, smallFallback)
        assertNotEquals(pageArtworkMemoryKey(source, 512, false, Mode.NONE), smallFallback)
        assertNotEquals(pageArtworkMemoryKey(source, 512, false, Mode.SOURCE), smallFallback)
        assertNotEquals(pageArtworkMemoryKey(source, 192, true, Mode.SOURCE), smallFallback)
        assertNotEquals(pageArtworkMemoryKey(source.replace("synthetic", "other"), 192, false, Mode.SOURCE), smallFallback)
        // Once decoded, an exact-input fallback can also satisfy cache-only recovery.
        assertEquals(smallFallback, pageArtworkMemoryKey(source, 192, false, Mode.CACHE_ONLY))
    }

    @Test fun normalRequestsKeepTheirExistingSizeScopedCacheIdentity() {
        assertEquals("$source#px=192", pageArtworkMemoryKey(source, 192, false, Mode.NONE))
        assertEquals("$source#px=512#565", pageArtworkMemoryKey(source, 512, true, Mode.NONE))
        assertEquals(source, pageArtworkMemoryKey(source, 0, false, Mode.NONE))
    }
}
