package io.github.huleixin.tingyu.pro

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StageComboReceiptTest {
    private val day = 86_400_000L
    private val now = 500L * day

    @Test fun legacyComboUsesOnlyGenuineComboHistory() {
        val unrelated = listOf(
            StageComboReceipt("hifi_lifetime", "hifi_pro", now - 5 * day, 0),
            StageComboReceipt("lifetime", "sound_pro", now - 3 * day, 0),
            StageComboReceipt("internal_test", "full_pro", now - day, 0),
            StageComboReceipt("full_lifetime", "sound_pro", now - day, 0),
            StageComboReceipt("full_lifetime", "full_pro", now + day, 0),
        )
        assertEquals(0L, stageComboExpiry(unrelated, now))
        assertEquals(-1L, stageComboExpiry(unrelated + StageComboReceipt("full_lifetime", "full_pro", now - day, 0), now))
    }

    @Test fun renewalExtendsPriorWindowThenRestartsAfterGap() {
        val older = StageComboReceipt("full_monthly", "full_pro", now - 60 * day, 30)
        val earlierRenewal = StageComboReceipt("full_monthly", "full_pro", now - 40 * day, 30)
        val restart = StageComboReceipt("full_monthly", "full_pro", now - 2 * day, 30)
        assertEquals(now, stageComboExpiry(listOf(earlierRenewal, older), now))
        assertEquals(now + 28 * day, stageComboExpiry(listOf(restart, older), now))
    }

    @Test fun stageIsIndependentAndBoundToAccount() {
        val free = ProEntitlementRecord()
        val stage = free.copy(accountId="account", deviceToken="binding", stageProExpiresAtMs=-1L)
        assertTrue(stage.hasStagePro(now))
        assertFalse(stage.isCurrentlyPro(now))
        assertFalse(stage.isCurrentlyHifiPro(now))
        assertFalse(stage.hasRearQuality(now))
        assertFalse(stage.copy(deviceToken="").hasStagePro(now))
        assertFalse(stage.copy(stageProExpiresAtMs=now).hasStagePro(now))
        assertTrue(stage.copy(stageProExpiresAtMs=now+1L).hasStagePro(now))
    }
}
