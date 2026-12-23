package io.github.huleixin.tingyu.chrome

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class NativePlayerSettingsOriginTest {
    private fun origin(route: String = "stage", web: Boolean = false, pending: Boolean = false,
        dualPane: Boolean = false, stage: Boolean = false, minimal: Boolean = true) =
        nativeUsbSettingsOrigin(route, web, pending, dualPane, stage, minimal)

    @Test fun actualWebStageBeatsUnderlyingMinimalPager() {
        assertEquals(NativePlayerSettingsOrigin.WEB_STAGE, origin(stage = true))
        assertEquals(NativePlayerSettingsOrigin.WEB_STAGE, origin(stage = true, minimal = false))
        assertEquals(NativePlayerSettingsOrigin.NATIVE_MINIMAL, origin())
        assertNull(origin(minimal = false))
    }

    @Test fun nonPlayerAndPendingOriginsRemainUntouched() {
        for (route in listOf("home", "collection", "search", "settings", "web")) {
            assertNull(origin(route = route, stage = true))
        }
        assertNull(origin(web = true, stage = true))
        assertNull(origin(pending = true, stage = true))
        assertNull(origin(dualPane = true, stage = true))
    }
}
