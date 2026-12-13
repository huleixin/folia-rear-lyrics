package io.github.huleixin.tingyu.chrome

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class StageMenuDispatchTest {
    private fun menu(session: String, revision: Long) = TyPanel.parse(
        JSONObject().put("id", "stage-menu").put("kind", "menu").put("enabled", true)
            .put("session", session).put("revision", revision).put("title", "更多")
    )

    @Test fun aSingleSelectionRetiresOnlyThatOpening() {
        val host = TyPanelHost()
        var deliveries = 0
        host.onAction = { _, _, _, _, _, _ -> deliveries++ }
        assertTrue(host.update(menu("first", 1)))
        host.stageMenuPresent = true
        repeat(2) { host.dispatch(TyPanelEvent.action("appearance"), "", 0.0) }
        assertEquals(1, deliveries)
        assertNull(host.panel)
        assertTrue(host.isPresent)
        assertFalse(host.update(menu("first", 2)))
        host.stageMenuPresent = false
        assertFalse(host.isPresent)
        assertTrue(host.update(menu("next", 1)))
        host.remove("stage-menu", "first")
        assertEquals("next", host.panel?.session)
    }
}
