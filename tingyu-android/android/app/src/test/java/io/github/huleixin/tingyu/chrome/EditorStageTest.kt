package io.github.huleixin.tingyu.chrome

import androidx.compose.ui.unit.IntSize
import org.junit.Assert.*
import org.junit.Test

class EditorStageTest {
    @Test fun supersededCompletionsCannotRevealEvenAfterReturningToTheSameStyle() {
        val requests = EditorRequests()
        assertTrue(requests.update("A"))
        val old = requests.ticket
        assertFalse(requests.update("A"))
        assertTrue(requests.update("B"))
        assertTrue(requests.update("A"))
        assertFalse(requests.accepts(old))
        assertTrue(requests.accepts(requests.ticket))
    }

    @Test fun returningGestureInvalidatesWorkAndCancellationResumesLatest() {
        val requests = EditorRequests()
        assertFalse(requests.update(null))
        requests.update("initial")
        val before = requests.ticket
        requests.update(null)
        assertFalse(requests.accepts(before))
        assertFalse(requests.accepts(requests.ticket))
        requests.update("changed")
        assertFalse(requests.accepts(before))
        assertTrue(requests.accepts(requests.ticket))
    }

    @Test fun singleFrameIsBoundedAndMatchesConfigurationAndGeometry() {
        val frame = EditorFrameKey("original", IntSize(656,512),320,16,1f)
        assertTrue(frame.cacheable)
        assertNotEquals(frame,frame.copy(payload="new font"))
        assertNotEquals(frame,frame.copy(size=IntSize(512,656)))
        assertNotEquals(frame,frame.copy(density=420))
        assertNotEquals(frame,frame.copy(night=32))
        assertFalse(frame.copy(size=IntSize.Zero).cacheable)
        assertFalse(frame.copy(size=IntSize(3000,1500)).cacheable)
    }

    @Test fun detachedDocumentCannotAcknowledgeANewOwner() {
        val first = EditorRequests().apply { update("A") }
        val stale = first.ticket
        first.update(null)
        val next = EditorRequests().apply { update("A") }
        assertTrue(next.ticket > first.ticket)
        assertFalse(next.accepts(stale))
    }

    @Test fun onlyTheOriginalFontRequestsCanLeaveTheLocalOrigin() {
        val url = "https://cdn.jsdmirror.cn/npm/@fontsource/noto-serif-sc@5.2.9/files/noto-serif-sc-chinese-simplified-400-normal.woff2"
        assertTrue(editorTypeface(url))
        assertTrue(editorTypeface(url.replace("400","500")))
        assertFalse(editorTypeface(url + "?redirect=1"))
        assertFalse(editorTypeface(url.replace("400","600")))
        assertFalse(editorTypeface("https://localhost/index.html"))
    }

    @Test fun localPreviewCannotNavigateToAppOrEscapeAssets() {
        assertEquals("public/editor-stage.html",editorAsset("/editor-stage.html"))
        assertEquals("public/assets/test.js",editorAsset("/assets/test.js"))
        listOf(null,"","/../secret","/index.html","/rear-lyrics.html","file://abc").forEach {
            assertNull(editorAsset(it))
        }
    }
}
