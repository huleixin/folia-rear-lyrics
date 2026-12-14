package io.github.huleixin.tingyu.chrome

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

// Verifies the collection bridge preserves a provider notice and its native action.
class LibraryFavoriteNoticeModelTest {
    @Test fun collectionPacketPreservesProviderRetry() {
        val page = NativePage.parse(JSONObject("""{
            "id":"collection", "session":"library-session", "enabled":true,
            "model":{"key":"library:all", "sections":[
                {"id":"favorite-notice:qq", "layout":"inlineNotice",
                 "text":"QQ 音乐收藏同步失败", "more":"favorite-retry:qq", "moreLabel":"重试"},
                {"id":"provider:qq", "layout":"rows", "items":[]}
            ]}
        }"""))

        val notice = page.sections.first()
        assertEquals("library-session", page.session)
        assertEquals("favorite-notice:qq", notice.id)
        assertEquals("inlineNotice", notice.layout)
        assertEquals("QQ 音乐收藏同步失败", notice.text)
        assertEquals("favorite-retry:qq", notice.more)
        assertEquals("重试", notice.moreLabel)
        assertEquals("provider:qq", page.sections[1].id)
    }
}
