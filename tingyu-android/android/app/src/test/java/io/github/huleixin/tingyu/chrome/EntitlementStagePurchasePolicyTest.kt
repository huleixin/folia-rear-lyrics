package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import org.junit.Assert.*
import org.junit.Test

class EntitlementStagePurchasePolicyTest {
    private fun product(id: String, group: String) = ProProduct(id,group,"test","test","永久",1690,0)
    private val catalog = ProCatalog(
        listOf(product("sound-life","sound"), product("full-life","full"), product("rear-life","rear"),
            product("hifi-life","hifi"), product("ai-5","ai"), product("stage-life","stage"),
            product("stage-pro","full"), product("stage-mock","stage")), "",
        mapOf("full" to ProPurchaseChannel("https://example.invalid/legacy-combo", true),
            "stage" to ProPurchaseChannel("https://example.invalid/retired-test-stage", true)),
    )

    @Test fun oldStagePurchaseRoutesOnlyToExistingComboWithoutChangingOtherGroups() {
        val groups = catalog.sections(ProEntitlementRecord(),"stage-life").available
        assertEquals("full",groups.first().kind)
        assertEquals(listOf("full-life"),groups.first().options.map { it.id })
        assertEquals("https://example.invalid/legacy-combo",groups.first().channel.afdianUrl)
        assertEquals(setOf("full"),groups.map { it.kind }.toSet())
    }

    @Test fun stageTestReceiptDoesNotOwnAUnifiedOrOtherPermanentProduct() {
        val snapshot = ProEntitlementRecord(accountId="fixture",deviceToken="fixture",
            stageProExpiresAtMs=System.currentTimeMillis()+60_000)
        val sections = catalog.sections(snapshot,"stage-pro")
        assertTrue(snapshot.hasStagePro())
        assertTrue(sections.owned.isEmpty())
        assertTrue(sections.available.any { it.kind == "full" && !it.permanent })
        assertFalse(sections.available.any { it.kind == "stage" })
    }
}
