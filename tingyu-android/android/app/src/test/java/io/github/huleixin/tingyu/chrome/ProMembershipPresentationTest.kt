package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import io.github.huleixin.tingyu.pro.UnifiedProGrant
import org.junit.Assert.*
import org.junit.Test

class ProMembershipPresentationTest {
    private val day = 86_400_000L
    private val now = 1_800_000_000_000L
    private val full = UnifiedProGrant(true,true,null,"paid_full_pro",now-day)
    private val none = UnifiedProGrant(false,false,null,"none",now-day)
    private val active = ProEntitlementRecord(
        accountId = "fixture-account", deviceToken = "fixture-device",
        tier = "pro", isPro = true, isLifetime = true,
        hifiProActive = true, hifiIsLifetime = true, hifiSource = "full_pro",
        rearQualitySource = "bundle", stageProExpiresAtMs = -1L,
        unifiedProGrant = full,
    )
    private val permanent = ProMembershipReceipt("permanent","full_lifetime","full_pro",now-day,0)
    private fun classify(account: ProEntitlementRecord, vararg receipts: ProMembershipReceipt) =
        resolveProMembership(account, receipts.toList(), now)

    @Test fun authoritativeLifetimeDoesNotDependOnHistoryOrTesterIdentity() {
        for (record in listOf(active,active.copy(isInternalTester=true,entitlementSource="internal_test",hifiSource="internal_test"))) {
            val ui = classify(record)
            assertEquals(ProMembershipStatus.PERMANENT,ui.status)
            assertTrue(ui.features.all { it.active })
            assertEquals(ui.status,classify(record,permanent).status)
        }
    }
    @Test fun receiptAndFlagsNeverConferUnifiedProWithoutServerGrant() {
        assertEquals(ProMembershipStatus.UNKNOWN,classify(active.copy(unifiedProGrant=null),permanent).status)
        assertEquals(ProMembershipStatus.PARTIAL,classify(active.copy(unifiedProGrant=none),permanent).status)
        assertEquals(ProMembershipStatus.NOT_OPEN,classify(ProEntitlementRecord(),permanent).status)
    }
    @Test fun finiteGrantAndOfflineDeadline() {
        val term = full.copy(lifetime=false,expiresAtMs=now+day)
        assertEquals(now+day,classify(active.copy(unifiedProGrant=term)).expiresAt)
        assertEquals(ProMembershipStatus.ACTIVE_TERM,classify(active.copy(unifiedProGrant=term)).status)
        assertEquals(ProMembershipStatus.UNKNOWN,classify(active.copy(unifiedProGrant=full.copy(verifiedAtMs=now-4*day))).status)
        assertFalse(active.copy(unifiedProGrant=term.copy(expiresAtMs=now)).hasUnifiedPro(now))
    }
    @Test fun actualPartialExpiredAndUnboundRemainDistinct() {
        val free = active.copy(tier="free",isPro=false,isLifetime=false,hifiProActive=false,
            hifiIsLifetime=false,rearQualitySource="",stageProExpiresAtMs=0,unifiedProGrant=none)
        assertEquals(ProMembershipStatus.NOT_OPEN,classify(free).status)
        assertEquals(ProMembershipStatus.EXPIRED,classify(free.copy(proExpiresAtMs=now-day)).status)
        assertEquals(ProMembershipStatus.PARTIAL,classify(free.copy(rearQualitySource="legacy_sound_pro")).status)
        assertEquals(ProMembershipStatus.NOT_OPEN,classify(active.copy(deviceToken="")).status)
    }
    @Test fun privateStageTrialIsOnlyPartial() {
        val stageOnly = ProEntitlementRecord(accountId="qa",deviceToken="fixture",stageProExpiresAtMs=now+day,unifiedProGrant=none)
        assertEquals(ProMembershipStatus.PARTIAL,classify(stageOnly).status)
        assertEquals(listOf(false,false,false,true),classify(stageOnly).features.map { it.active })
    }
}
