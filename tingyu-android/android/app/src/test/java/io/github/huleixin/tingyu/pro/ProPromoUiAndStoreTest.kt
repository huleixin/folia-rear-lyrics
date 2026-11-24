package io.github.huleixin.tingyu.pro

import android.content.Context
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ApplicationProvider
import io.github.huleixin.tingyu.chrome.InterfacePalette
import io.github.huleixin.tingyu.chrome.LocalInterfacePalette
import io.github.huleixin.tingyu.minimal.MinimalEffectsState
import io.github.huleixin.tingyu.minimal.MinimalProEntitlementState
import io.github.huleixin.tingyu.minimal.MinimalPromoCampaignState
import io.github.huleixin.tingyu.minimal.MinimalSoundscapeCard
import io.github.huleixin.tingyu.minimal.MinimalToolActions
import io.github.huleixin.tingyu.minimal.MinimalTools
import io.github.huleixin.tingyu.minimal.ui.MinimalEffectsSheet
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ProPromoUiAndStoreTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun `pro auth store handles promo trial expiry and preserves permanent paid rights`() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val store = ProAuthStore(context)
        val now = 1_800_000_000_000L

        val promoRecord = ProEntitlementRecord(
            accountId = "pro_promo_acc",
            deviceToken = "tok_1234567890",
            tier = "pro",
            isPro = true,
            isLifetime = false,
            proExpiresAtMs = now + 7 * 86400_000L,
            aiCallsRemaining = 2,
            paidAiCallsRemaining = 0,
            promoAiCallsRemaining = 2,
            promoCampaignId = "promo_initial_7d",
            promoExpiresAtMs = now + 7 * 86400_000L,
            entitlementSource = "promo_trial",
            workshopAccess = false,
        )
        store.saveEntitlement(promoRecord)
        val activeJson = store.loadEntitlement().toJson(now)
        assertTrue(activeJson.getBoolean("isPro"))
        assertEquals("promo_trial", activeJson.getString("entitlementSource"))
        assertEquals(2, activeJson.getInt("aiCallsRemaining"))
        assertFalse(activeJson.getBoolean("workshopAccess"))

        val afterExpiryJson = promoRecord.toJson(now + 8 * 86400_000L)
        assertFalse(afterExpiryJson.getBoolean("isPro"))
        assertEquals("free", afterExpiryJson.getString("entitlementSource"))
        assertEquals(0, afterExpiryJson.getInt("aiCallsRemaining"))

        val paidLifetimeWithPromo = ProEntitlementRecord(
            accountId = "pro_paid_acc",
            deviceToken = "tok_9999999999",
            tier = "pro",
            isPro = true,
            isLifetime = true,
            proExpiresAtMs = 0L,
            aiCallsRemaining = 52,
            paidAiCallsRemaining = 50,
            promoAiCallsRemaining = 2,
            promoCampaignId = "promo_initial_7d",
            promoExpiresAtMs = now - 1000L,
            entitlementSource = "paid_pro",
            workshopAccess = true,
        )
        val paidAfterPromoExpiry = paidLifetimeWithPromo.toJson(now)
        assertTrue(paidAfterPromoExpiry.getBoolean("isPro"))
        assertTrue(paidAfterPromoExpiry.getBoolean("isLifetime"))
        assertTrue(paidAfterPromoExpiry.getBoolean("workshopAccess"))
        assertEquals("paid_pro", paidAfterPromoExpiry.getString("entitlementSource"))
        assertEquals(50, paidAfterPromoExpiry.getInt("aiCallsRemaining"))
    }

    @Test
    fun `minimal tools snapshot parses promo and pro fields accurately`() {
        val raw = JSONObject().apply {
            put("v", 1)
            put("page", "effects")
            put("quality", JSONObject())
            put("lyrics", JSONObject())
            put("lx", JSONObject())
            put("effects", JSONObject().apply {
                put("gains", org.json.JSONArray(List(10) { 0 }))
                put("effects", org.json.JSONArray(List(9) { 0.0 }))
                put("pro", JSONObject().apply {
                    put("tier", "pro")
                    put("isPro", true)
                    put("entitlementSource", "promo_trial")
                    put("promoAiCallsRemaining", 2)
                })
                put("promo", JSONObject().apply {
                    put("visible", true)
                    put("active", true)
                    put("claimed", false)
                    put("campaignId", "promo_initial_7d")
                    put("name", "听屿音效 Pro · 限免体验")
                    put("remainingClaims", 88)
                    put("maxClaims", 100)
                    put("trialDays", 7)
                    put("aiCallsPerClaim", 2)
                })
            })
        }
        val parsed = MinimalTools.parse(raw)!!
        assertTrue(parsed.effects.promo.visible)
        assertTrue(parsed.effects.promo.active)
        assertEquals(88, parsed.effects.promo.remainingClaims)
        assertEquals("promo_trial", parsed.effects.pro.entitlementSource)
        assertEquals(2, parsed.effects.pro.promoAiCallsRemaining)
    }

    @Test
    fun `effects sheet hides closed promo, opens dialog on tap, claims, and navigates to ai tuner`() {
        val events = mutableListOf<Pair<String, String>>()
        val actions = object : MinimalToolActions {
            override val available = true
            override fun send(action: String, value: Double): Boolean {
                events += action to value.toString()
                return true
            }
            override fun sendText(action: String, text: String): Boolean {
                events += action to text
                return true
            }
        }
        val cards = listOf(
            MinimalSoundscapeCard("official-galaxy", "银河漫游", "Galaxy", "空间开阔", "开阔声场"),
            MinimalSoundscapeCard("official-pulse", "深海律动", "Pulse", "紧致低频", "弹性节奏"),
        )
        var promoState by mutableStateOf(MinimalPromoCampaignState(visible = false, active = false))
        var proState by mutableStateOf(MinimalProEntitlementState())

        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(true, "glacier")) {
                MinimalEffectsSheet(
                    tools = MinimalTools(
                        effects = MinimalEffectsState(
                            enabled = true,
                            officialSoundscapes = cards,
                            pro = proState,
                            promo = promoState,
                        ),
                    ),
                    light = true,
                    actions = actions,
                    onClose = {},
                )
            }
        }

        // 未开放活动时不误导显示「限免体验」入口
        compose.onAllNodesWithText("限免体验").assertCountEquals(0)

        // 管理员发布开启后显示「限免体验」入口，点击弹出原生限免弹窗
        compose.runOnIdle {
            promoState = MinimalPromoCampaignState(
                visible = true,
                active = true,
                claimed = false,
                campaignId = "promo_initial_7d",
                name = "听屿音效 Pro · 首批限免",
                subtitle = "限时领取 7 天鲜明声境与 2 次 AI 调音",
                maxClaims = 100,
                claimedCount = 12,
                remainingClaims = 88,
                trialDays = 7,
                aiCallsPerClaim = 2,
            )
        }
        compose.onNodeWithText("限免体验").performClick()
        compose.onNodeWithText("听屿音效 Pro · 首批限免").assertExists()
        compose.onNodeWithText("88/100").assertExists()
        compose.onNodeWithText("立即领取").performClick()
        assertTrue(events.any { it.first == "effectsPromoClaim" && it.second == "promo_initial_7d" })

        // 领取成功后更新弹窗状态并可一键展开 AI 调音师
        compose.runOnIdle {
            promoState = promoState.copy(claimed = true, remainingClaims = 87, claimedCount = 13)
            proState = proState.copy(tier = "pro", isPro = true, entitlementSource = "promo_trial", promoAiCallsRemaining = 2, aiCallsRemaining = 2)
        }
        compose.onNodeWithText("已领取 · 立即前往 AI 调音师").performClick()
        compose.onNodeWithText("今天想听到什么感觉？").assertExists()
    }
}
