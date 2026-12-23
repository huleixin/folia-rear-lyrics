package io.github.huleixin.tingyu.chrome

import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34])
class TingyuProPlansPreviewTest {
    private val planJson = """{"schema":1,"plans":[{"term":"month","days":30,"priceCents":390},{"term":"year","days":365,"priceCents":1990},{"term":"lifetime","days":null,"priceCents":3990}]}"""

    @Test fun fullPreviewUsesConfiguredYuanAndThreeDurations() {
        val plans = TingyuProPreviewPlan.parse(planJson)
        assertEquals(listOf("¥3.90","¥19.90","¥39.90"),plans.map { it.displayPrice })
        assertEquals(listOf("30 天","365 天","永久有效"),plans.map { it.duration })
        assertEquals("lifetime",plans.last().term)
    }

    @Test fun invalidConfigAndExternalLinksFailClosed() {
        val invalid = listOf(planJson.replace("lifetime","year"),planJson.replace("365","360"),
            planJson.replace("390","0"),planJson.replace("1990","19.90"),
            planJson.replace("\"term\":\"month\"","\"term\":\"month\",\"url\":\"https://example.invalid\""))
        invalid.forEach { assertTrue(it,TingyuProPreviewPlan.parse(it).isEmpty()) }
    }
}
