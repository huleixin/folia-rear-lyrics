package io.github.huleixin.tingyu.chrome

import org.junit.Assert.*
import org.junit.Test

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/SupportLinksTest.kt
// The support sheets must never jump into a wrong QQ group: an unconfigured or
// non-numeric id yields no join URI at all, default & parsed multi-group configs preserve
// exact join URLs and sort order, and the sheet copy parser degrades cleanly.
class SupportLinksTest {
    private val exactGroup2Url =
        "https://qun.qq.com/universal-share/share?ac=1&authKey=Nf17lO2cjTsWoq83J43ob3RCJNipHxntV8GKkFd3gOjWFoqdvDPQdcx9HKPwuxST&busi_data=eyJncm91cENvZGUiOiIxMDUzOTg0OTg3IiwidG9rZW4iOiJTTVBBS3FCSVVocEROamxwNkNqTGU1eGZnZUtURzJHMDhxTnR2cWhtVkJKYU5lZk4zUnRuenhQWnl2a3hsWGt3IiwidWluIjoiMjQ3MzI5NzA1MyJ9&data=7VYXLnC3VGmfWYwWrV0GNd0yMLOX4xluHOibFyZA-ava7KPffp8aruaQv1glPPeBBTK7PGygf3eN11bR3WXbNA&svctype=4&tempid=h5_group_info"

    @Test fun unconfiguredGroupYieldsNoJoinUri() {
        assertNull(SupportLinks.groupJoinUri(""))
        assertNull(SupportLinks.groupJoinUri("   "))
        assertNull(SupportLinks.groupJoinUri("未配置"))
    }

    @Test fun joinUriKeepsOnlyDigitsAndEncodesTheGroupCardContract() {
        val uri = SupportLinks.groupJoinUri(" 123 456789 ")!!
        assertTrue(uri.startsWith("mqqapi://card/show_pslcard?"))
        assertTrue(uri.contains("uin=123456789"))
        assertTrue(uri.contains("card_type=group"))
        assertFalse(uri.contains(" "))
    }

    @Test fun normalizingPastedLabelsKeepsThePlainNumber() {
        assertEquals("123456789", SupportLinks.normalizeGroupId("群号：123456789"))
        assertEquals("", SupportLinks.normalizeGroupId("群号："))
    }

    @Test fun sheetCopyParserFallsBackInsteadOfThrowing() {
        val fallback = parseSupportCopy(null)
        assertEquals("请作者喝杯咖啡", fallback.coffeeTitle)
        assertEquals("一键加入 QQ 群", fallback.joinGroup)
        assertEquals(fallback, parseSupportCopy("not json at all"))
        val parsed = parseSupportCopy("""{"coffeeTitle":"Buy a coffee","qrMissing":"coming soon"}""")
        assertEquals("Buy a coffee", parsed.coffeeTitle)
        assertEquals("coming soon", parsed.qrMissing)
        assertEquals(fallback.joinFallback, parsed.joinFallback)
    }

    @Test fun defaultGroupsMatchConfiguredSeedAndPreserveExactUrls() {
        val defaults = SupportConfig.defaultCommunityGroups
        assertEquals(2, defaults.size)

        val g2 = defaults[0]
        assertEquals("听屿合伙人 2 群", g2.name)
        assertEquals("1053984987", g2.groupNumber)
        assertEquals(CommunityGroupStatus.RECOMMENDED, g2.status)
        assertEquals(1, g2.sortOrder)
        assertEquals(exactGroup2Url, g2.joinUrl)

        val g1 = defaults[1]
        assertEquals("听屿合伙人 1 群", g1.name)
        assertEquals("991539402", g1.groupNumber)
        assertEquals(CommunityGroupStatus.NEARLY_FULL, g1.status)
        assertEquals(2, g1.sortOrder)
        assertEquals("https://qm.qq.com/q/F8DX8ixdD2", g1.joinUrl)

        val plan2 = SupportLinks.resolveJoinPlan(g2)
        assertEquals(exactGroup2Url, plan2.inviteUrl)
        assertEquals(exactGroup2Url, plan2.browserUrl)
        assertEquals("mqqapi://card/show_pslcard?src_type=internal&version=1&uin=1053984987&card_type=group&source=qrcode", plan2.qqProtocolUri)
    }

    @Test fun parseCommunityGroupsSortsFiltersAndRejectsMalformedJson() {
        assertNull(SupportLinks.parseCommunityGroupsPayload(null))
        assertNull(SupportLinks.parseCommunityGroupsPayload("{bad"))
        assertNull(SupportLinks.parseCommunityGroupsPayload("""{"ok":true}"""))

        val payload = """
            {
              "revision": 7,
              "footerHint": "各交流群交流内容一致，无需重复加入。",
              "groups": [
                { "id": "g1", "name": "听屿合伙人 1 群", "groupNumber": "991539402", "status": "full", "sortOrder": 3, "visible": true, "joinUrl": "https://qm.qq.com/q/F8DX8ixdD2" },
                { "id": "hidden", "name": "隐藏群", "groupNumber": "111222333", "status": "normal", "sortOrder": 1, "visible": false },
                { "id": "g2", "name": "听屿合伙人 2 群", "groupNumber": "1053984987", "status": "recommended", "sortOrder": 2, "visible": true, "joinUrl": "$exactGroup2Url" }
              ]
            }
        """.trimIndent()
        val parsed = SupportLinks.parseCommunityGroupsPayload(payload)!!
        assertEquals(7L, parsed.revision)
        assertEquals(2, parsed.groups.size)
        assertEquals("g2", parsed.groups[0].id)
        assertEquals(exactGroup2Url, parsed.groups[0].joinUrl)
        assertEquals("g1", parsed.groups[1].id)
        assertEquals(CommunityGroupStatus.FULL, parsed.groups[1].status)
    }
}
