package io.github.huleixin.tingyu.chrome

import org.junit.Assert.*
import org.junit.Test

class SettingsQualityMotionTest {
    @Test fun qualityChoiceUsesTheSamePanelKindAsItsPlacementForEveryNetworkAndProvider() {
        for (network in listOf("wifi", "mobile")) for (provider in listOf("default", "qq", "netease", "kugou", "bodian", "qishui")) {
            val retainedKey = "settings-flow:options:playback:destination:streamingQualityProfiles:modal:streaming-quality%3A$network%3A$provider"
            assertTrue(isStreamingQualityModal(retainedKey))
            assertEquals("sheet", settingsModalMotionKind(retainedKey, false))
            assertEquals("dialog", settingsModalMotionKind(retainedKey, true))
        }
    }

    @Test fun unrelatedSettingsModalsRetainTheirExistingMotionContract() {
        for (key in listOf(null, "settings-flow:appearance:modal", "settings-flow:audioQualityQuick:modal")) {
            assertFalse(isStreamingQualityModal(key))
            assertNull(settingsModalMotionKind(key,false))
            assertNull(settingsModalMotionKind(key,true))
        }
    }
}
