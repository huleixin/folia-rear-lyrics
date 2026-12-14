package io.github.huleixin.tingyu.chrome

import android.graphics.Bitmap
import androidx.activity.compose.setContent
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.pro.ProAuthStore
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.After
import org.junit.Rule
import org.junit.Test
import java.io.File

/** Uses real Android UI, device signatures and the local shop Worker fixture. */
class RearQualityRedemptionDeviceTest {
    @get:Rule val ui = createAndroidComposeRule<RearSettingsPreviewActivity>()

    private var usedStaging = false

    @After fun clearStagingBinding() {
        if (usedStaging) ProAuthStore(ui.activity).clearDeviceBinding()
    }

    @Test fun redeemAndRestoreRearQuality() {
        val arguments = InstrumentationRegistry.getArguments()
        val code = arguments.getString("rearCard").orEmpty()
        val aiCard = arguments.getString("aiCard").orEmpty()
        val oldCard = arguments.getString("oldCard").orEmpty()
        val comboCard = arguments.getString("comboCard").orEmpty()
        org.junit.Assume.assumeTrue("Local staging fixtures required", listOf(code, aiCard, oldCard, comboCard).all(String::isNotBlank))
        val manager = ProAuthManager(ui.activity, entitlementOrigins = listOf("http://127.0.0.1:41796"))
        usedStaging = true
        ProAuthStore(ui.activity).clearDeviceBinding()
        var screen by mutableStateOf("home")
        var applied by mutableStateOf(false)
        fun shot(name: String) {
            ui.waitForIdle()
            val file = File(ui.activity.externalCacheDir, name)
            InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()
                .let { bitmap -> file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) } }
        }
        ui.runOnUiThread {
            ui.activity.setContent {
                MaterialTheme {
                    key(screen) {
                        if (screen == "auto") androidx.compose.material3.Text("自动")
                        else EntitlementsSettingsPage(onClose = { screen = "auto" },
                            onRearQualityAcquired = if (screen == "offer") ({ applied = true }) else null,
                            managerOverride = manager)
                    }
                }
            }
        }
        ui.onNodeWithText("我的权益").assertIsDisplayed()
        shot("entitlements-home.png")
        ui.onNodeWithText("价格与购买 ›").performClick()
        ui.onNodeWithTag("pro-product-full-year").performScrollTo().performClick()
        ui.onNodeWithText("联系购买 全功能 Pro 组合 年卡 · ¥19.9").performClick()
        ui.onNodeWithText("听屿全功能 Pro 年卡").assertExists()
        ui.onNodeWithContentDescription("返回商品列表").performClick()
        ui.onNodeWithTag("pro-product-ai-5").performScrollTo().performClick()
        ui.onNodeWithText("联系购买 5 次 · ¥3.9").performClick()
        ui.onNodeWithText("听屿 AI 通用次数 5 次").assertExists()
        ui.onNodeWithContentDescription("关闭").performClick()
        ui.runOnIdle { screen = "offer" }
        ui.onNodeWithText("购买背屏画质永久卡 · ¥3.9").assertIsDisplayed()
        shot("entitlements-prices.png")
        ui.onNodeWithContentDescription("关闭").performClick()
        ui.onNodeWithText("自动").assertIsDisplayed()
        assertFalse(applied)
        ui.runOnIdle { screen = "offer" }
        ui.onNodeWithText("购买背屏画质永久卡 · ¥3.9").performClick()
        ui.onNodeWithText("听屿背屏画质永久卡").assertIsDisplayed()
        ui.waitUntil(15000) { ui.onAllNodesWithText("复制 QQ 号").fetchSemanticsNodes().isNotEmpty() }
        ui.onNodeWithText("1234567890").assertIsDisplayed()
        shot("entitlements-contact.png")
        ui.onNodeWithText("已有卡密？去兑换").performClick()
        fun redeem(card: String) {
            ui.onAllNodes(hasSetTextAction())[0].performTextReplacement(card)
            ui.onNodeWithText("立即兑换").performClick()
        }
        redeem(aiCard)
        ui.waitUntil(30000) { manager.getEntitlementSnapshot().aiCallsRemaining == 5 }
        assertFalse(applied)
        assertFalse(manager.getEntitlementSnapshot().hasRearQuality())
        ui.waitUntil(30000) { ui.onAllNodesWithText("立即兑换").fetchSemanticsNodes().isNotEmpty() }
        ui.waitUntil(30000) { ui.onAllNodesWithText("立即兑换").fetchSemanticsNodes().isNotEmpty() }
        redeem(code)
        ui.waitUntil(30000) { manager.getEntitlementSnapshot().hasRearQuality() }
        if (ui.onAllNodesWithText("已保存恢复码，使用背屏画质").fetchSemanticsNodes().isNotEmpty()) {
            ui.onNodeWithText("已保存恢复码，使用背屏画质").performScrollTo().performClick()
        }
        ui.waitUntil(30000) { applied }
        val redeemed = manager.getEntitlementSnapshot()
        assertEquals("card", redeemed.rearQualitySource)
        assertFalse(redeemed.isCurrentlyPro())
        assertFalse(redeemed.isCurrentlyHifiPro())
        assertEquals(5, redeemed.aiCallsRemaining)
        shot("entitlements-redeemed.png")

        runBlocking {
            assertTrue(manager.unbindCurrentDevice().optBoolean("ok"))
            val old = manager.redeemCard(oldCard)
            assertTrue(old.optBoolean("ok"))
            assertTrue(manager.refreshStatus().optBoolean("ok"))
            val inherited = manager.getEntitlementSnapshot()
            assertEquals("legacy_sound_pro", inherited.rearQualitySource)
            assertFalse(inherited.isCurrentlyPro())
            assertTrue(inherited.hasRearQuality())
            assertTrue(manager.unbindCurrentDevice().optBoolean("ok"))
            assertTrue(manager.recoverAccount(old.optString("recoveryCode")).optBoolean("ok"))
            assertEquals("legacy_sound_pro", manager.getEntitlementSnapshot().rearQualitySource)
            assertTrue(manager.unbindCurrentDevice().optBoolean("ok"))
            val combo = manager.redeemCard(comboCard)
            assertTrue(combo.optBoolean("ok"))
            val bundle = manager.getEntitlementSnapshot()
            assertEquals("bundle", bundle.rearQualitySource)
            assertEquals(10, bundle.aiCallsRemaining)
            assertTrue(bundle.isCurrentlyHifiPro() && bundle.isCurrentlyPro())
            assertEquals(bundle.proExpiresAtMs, bundle.rearQualityExpiresAtMs)
        }
    }
}
