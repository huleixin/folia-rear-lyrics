package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import org.junit.Assert.*
import org.junit.Test

class ProMembershipPresentationTest {
    private val day = 86_400_000L
    private val now = 1_800_000_000_000L
    private val active = ProEntitlementRecord(
        accountId = "fixture-account", deviceToken = "fixture-device",
        tier = "pro", isPro = true, isLifetime = true,
        hifiProActive = true, hifiIsLifetime = true,
        hifiSource = "full_pro", rearQualitySource = "bundle", stageProExpiresAtMs = -1L,
    )
    private val permanent = ProMembershipReceipt("permanent", "full_lifetime", "full_pro", now-day, 0)
    private fun classify(account: ProEntitlementRecord, vararg receipts: ProMembershipReceipt) =
        resolveProMembership(account, receipts.toList(), now)

    @Test fun oldLifetimeComboNeedsNoNewGrant() {
        val ui = classify(active, permanent)
        assertEquals(ProMembershipStatus.PERMANENT, ui.status)
        assertEquals(0L, ui.expiresAt)
        assertTrue(ui.features.all { it.active })
        assertEquals(active, active.copy())
    }

    @Test fun allFlagsAreNotAReceiptAndLegacyCapabilitiesRemainVisible() {
        val legacy = classify(active,
            permanent.copy(id="sound",type="lifetime",scope="sound_pro"),
            permanent.copy(id="hifi",type="hifi_lifetime",scope="hifi_pro"),
            permanent.copy(id="rear",type="rear_quality_lifetime",scope="rear_quality"),
            permanent.copy(id="stage",type="stage_lifetime",scope="stage_pro"))
        assertEquals(ProMembershipStatus.PARTIAL, legacy.status)
        assertTrue(legacy.features.all { it.active })
        assertEquals("测试授权",legacy.features.last().source)
        assertEquals(ProMembershipStatus.PARTIAL, classify(active).status)
    }

    @Test fun termAccumulatesOncePerReceiptAndStaysWithinCurrentState() {
        val term = permanent.copy(id="first",type="full_monthly",redeemedAt=now-10*day,durationDays=30)
        val renewal = term.copy(id="renewed",redeemedAt=now-day)
        val bounded = active.copy(isLifetime=false, proExpiresAtMs=now+25*day,
            hifiIsLifetime=false,hifiExpiresAtMs=now+35*day)
        val ui = classify(bounded,renewal,term,renewal)
        assertEquals(ProMembershipStatus.ACTIVE_TERM,ui.status)
        assertEquals(now+25*day,ui.expiresAt)
        assertEquals(now+50*day,classify(active,renewal,term,renewal).expiresAt)
    }

    @Test fun lateOrUnauthenticatedRecordDoesNotBecomePermanent() {
        assertEquals(ProMembershipStatus.PARTIAL,classify(active,permanent.copy(redeemedAt=now+day)).status)
        assertEquals(ProMembershipStatus.NOT_OPEN,classify(ProEntitlementRecord(),permanent).status)
        assertEquals(ProMembershipStatus.PARTIAL,classify(active,permanent.copy(type="internal_test")).status)
        val stale = active.copy(isLifetime=false,proExpiresAtMs=now-day,hifiProActive=false,
            rearQualitySource="",stageProExpiresAtMs=0L)
        assertEquals(ProMembershipStatus.EXPIRED,classify(stale,permanent).status)
    }

    @Test fun inactiveExpiredReceiptAndFirstTimeUserAreDifferent() {
        val free = active.copy(tier="free",isPro=false,isLifetime=false,hifiProActive=false,
            hifiIsLifetime=false,rearQualitySource="",stageProExpiresAtMs=0)
        assertEquals(ProMembershipStatus.NOT_OPEN,classify(free).status)
        val old = permanent.copy(type="full_yearly",redeemedAt=now-400*day,durationDays=365)
        assertEquals(ProMembershipStatus.EXPIRED,classify(free,old).status)
        assertEquals(ProMembershipStatus.PARTIAL,classify(free.copy(rearQualitySource="legacy_sound_pro"),old).status)
        assertEquals(ProMembershipStatus.EXPIRED,classify(free,old.copy(type="monthly",scope="sound_pro",durationDays=30)).status)
        assertEquals(ProMembershipStatus.NOT_OPEN,classify(free,old.copy(type="ai_topup",scope="sound_pro",durationDays=30)).status)
    }

    @Test fun stageTrialIsOnlyPartialAndDoesNotOwnAnotherCapability() {
        val stageOnly = ProEntitlementRecord(accountId="qa",deviceToken="fixture",stageProExpiresAtMs=now+day)
        val ui = classify(stageOnly, permanent.copy(type="stage_trial",scope="stage_pro",durationDays=7))
        assertEquals(ProMembershipStatus.PARTIAL,ui.status)
        assertEquals(listOf(false,false,false,true),ui.features.map { it.active })
        assertEquals("测试授权",ui.features.last().source)
    }
}
