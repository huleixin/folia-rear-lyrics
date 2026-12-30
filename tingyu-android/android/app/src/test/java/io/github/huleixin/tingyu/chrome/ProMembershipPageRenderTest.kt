package io.github.huleixin.tingyu.chrome

import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.*
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import io.github.huleixin.tingyu.pro.SharedAiQuotaSnapshot
import io.github.huleixin.tingyu.pro.SharedAiQuotaStatus

import androidx.compose.ui.test.junit4.createAndroidComposeRule
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.pro.ProAuthStore
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import io.github.huleixin.tingyu.pro.UnifiedProGrant
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.rules.RuleChain
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ProMembershipPageRenderTest {
    private val ui = createAndroidComposeRule<ComponentActivity>()

    // ui-test-manifest is debug-only. Register the empty host in Robolectric for Release
    // tests rather than shipping it in the real Release manifest.
    @get:Rule val rules: RuleChain = RuleChain.outerRule(object : ExternalResource() {
        override fun before() {
            val app = RuntimeEnvironment.getApplication()
            Shadows.shadowOf(app.packageManager).addOrUpdateActivity(ActivityInfo().apply {
                name = ComponentActivity::class.java.name
                packageName = app.packageName
                applicationInfo = app.applicationInfo
                exported = true
                enabled = true
            })
        }
    }).around(ui)
    private val now = System.currentTimeMillis()
    private val day = 86_400_000L
    private val account = ProEntitlementRecord(accountId = "local-fixture", deviceToken = "local-fixture-token",
        tier = "pro", isPro = true, isLifetime = true, hifiSource = "full_pro", hifiProActive = true,
        hifiIsLifetime = true, rearQualitySource = "bundle", unifiedProGrant = UnifiedProGrant(true,true,null,"paid_full_pro",now))

    private fun receipt(type: String, days: Int) = JSONObject()
        .put("id", type).put("cardType", type).put("entitlementScope", "full_pro")
        .put("durationDays", days).put("redeemedAt", now - day).put("rearQualityIncluded", true)

    private fun show(
        record: ProEntitlementRecord, status: String, shot: String, history: JSONObject? = null, older: Boolean = false,
        light: Boolean = true,
    ) {
        ProAuthStore(ui.activity.applicationContext).saveEntitlement(record)
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val request = chain.request()
            check(request.url.host == "shop.test") { "Membership UI must use only fixture transport" }
            val fixture = JSONObject().put("ok", false).put("code", "fixture_offline")
            Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(200).message("Fixture")
                .body(fixture.toString().toResponseBody("application/json".toMediaType())).build()
        }.build()
        val manager = ProAuthManager(ui.activity, httpClient = client, entitlementOrigins = listOf("https://shop.test"))
        ui.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(light, "glacier")) {
                EntitlementsSettingsPage(onClose = {}, managerOverride = manager,
                    historyReader = { _, cursor ->
                        val firstPage = older && cursor.isEmpty()
                        JSONObject().put("ok", true).put("hasMore", firstPage)
                            .put("receipts", JSONArray().apply {
                                if (firstPage) put(receipt("ai_topup", 0).put("entitlementScope", "ai"))
                                else if (history != null) put(history)
                            })
                    })
            }
        }
        ui.waitUntil(10_000) { ui.onAllNodesWithText(status, substring = true).fetchSemanticsNodes().isNotEmpty() }
        ui.onAllNodesWithTag("pro-membership-status", useUnmergedTree = true).assertCountEquals(1)
        (0..3).forEach { ui.onNodeWithTag("pro-feature-$it", useUnmergedTree = true).assertIsDisplayed() }
        ui.onNodeWithText("AI 通用额度").assertExists()
        ui.onNodeWithTag("entitlements-card-submit").assertIsNotEnabled()
        ui.onNode(hasSetTextAction()).assertExists()
        ui.onNodeWithText("全功能组合卡", substring = true).assertDoesNotExist()
        screenshot(shot)
        if (shot == "01-permanent.png") {
            val frame = ui.onNodeWithTag("native-settings-fullscreen")
            repeat(2) { frame.performTouchInput { swipeUp() } }
            ui.waitForIdle()
            screenshot("01-permanent-bottom.png")
        }
    }

    @Test fun boundDeviceManagementRowHasNoRedundantStatusAndKeepsDisableAction() {
        show(account.copy(deviceBindingEnabled = true), "永久有效", "device-management-bound.png")
        ui.onNodeWithText("本机重装恢复已开启").assertDoesNotExist()
        ui.onNodeWithText("本机重装恢复未开启").assertDoesNotExist()
        ui.onNodeWithTag("entitlements-manage-device").performScrollTo().performClick()
        ui.onNodeWithText("设备及恢复码").assertIsDisplayed()
        ui.onNodeWithText("关闭本机重装恢复").assertIsDisplayed()
        ui.onNodeWithText("使用恢复码").assertIsDisplayed()
        ui.onNodeWithText("重置恢复码").assertIsDisplayed()
        ui.onNodeWithText("解绑本设备").assertIsDisplayed()
    }

    @Test fun unboundRecoveryEnrollmentRowHasNoRedundantStatusAndKeepsEnableAction() {
        show(account.copy(deviceBindingEnabled = false), "永久有效", "device-management-unenrolled.png")
        ui.onNodeWithText("本机重装恢复已开启").assertDoesNotExist()
        ui.onNodeWithText("本机重装恢复未开启").assertDoesNotExist()
        ui.onNodeWithTag("entitlements-manage-device").performScrollTo().performClick()
        ui.onNodeWithText("开启本机重装恢复").assertIsDisplayed()
        ui.onNodeWithText("使用恢复码").assertIsDisplayed()
    }

    private fun screenshot(shot: String) {
        val target = System.getenv("TINGYU_MEMBERSHIP_SCREENSHOTS") ?: return
        ui.runOnIdle {
            val dir = File(target).also { it.mkdirs() }
            val view = ui.activity.window.decorView
            val frame = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            try {
                view.draw(android.graphics.Canvas(frame))
                File(dir, shot).outputStream().use { frame.compress(Bitmap.CompressFormat.PNG, 100, it) }
            } finally { frame.recycle() }
        }
    }

    @Test fun permanent() {
        show(account, "永久有效", "01-permanent.png", receipt("full_lifetime", -1), older = true)
        ui.onNodeWithText("价格与购买", substring = true).assertDoesNotExist()
    }

    @Test fun activeTerm() {
        show(account.copy(isLifetime = false, hifiIsLifetime = false, proExpiresAtMs = now + 20 * day,
            hifiExpiresAtMs = now + 20 * day, unifiedProGrant = UnifiedProGrant(true,false,now+20*day,"paid_full_pro",now)), "有效至", "02-term.png", receipt("full_monthly", 30))
    }

    @Test fun unopened() = show(ProEntitlementRecord(), "未开通", "03-unopened.png")

    @Test fun expired() = show(
        account.copy(isLifetime = false, hifiIsLifetime = false, proExpiresAtMs = now - day, hifiExpiresAtMs = now - day, rearQualitySource = "", unifiedProGrant = UnifiedProGrant(false,false,null,"none",now)),
        "已到期", "06-expired.png",
    )

    @Test fun permanentDarkAndNavigation() {
        show(account, "永久有效", "05-permanent-dark.png", receipt("full_lifetime", -1), light = false)
        ui.onNodeWithTag("pro-membership-details").performScrollTo().performClick()
        ui.onNodeWithText("权益详情").assertIsDisplayed()
        ui.onNodeWithText("完成").performClick()
        ui.onNodeWithTag("entitlements-quota-details").performScrollTo().performClick()
        ui.onNodeWithText("AI 调音师与 AI 灵感配色共用").assertIsDisplayed()
        ui.onNodeWithText("完成").performClick()
        ui.onNodeWithTag("entitlements-buy-ai").performScrollTo().performClick()
        ui.onNodeWithTag("pro-purchase-sheet").assertExists()
    }

    @Test fun narrowLargeFontKeepsCardFeaturesAndLongDates() {
        ui.setContent {
            CompositionLocalProvider(
                LocalInterfacePalette provides InterfacePalette(true, "glacier"),
                LocalDensity provides Density(LocalDensity.current.density, 1.55f),
            ) {
                Box(Modifier.width(278.dp)) {
                    val view = resolveProMembership(
                        account.copy(isLifetime = false, hifiIsLifetime = false, proExpiresAtMs = now + 20 * day, hifiExpiresAtMs = now + 20 * day, unifiedProGrant = UnifiedProGrant(true,false,now+20*day,"paid_full_pro",now)),
                        listOfNotNull(ProMembershipReceipt.read(receipt("full_monthly", 30))), now
                    )
                    TingyuProMembershipCard(view, settingsFlowTheme(), onDetails = {}, onPurchase = {})
                }
            }
        }
        ui.onNodeWithText("有效至", substring = true).assertIsDisplayed()
        (0..3).forEach { ui.onNodeWithTag("pro-feature-$it", useUnmergedTree = true).assertIsDisplayed() }
        screenshot("08-narrow-large-text.png")
    }

    @Test fun quotaZeroNormalAndLargeRemainRealValues() {
        val quota = androidx.compose.runtime.mutableIntStateOf(0)
        ui.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(true, "glacier")) {
                SharedAiQuotaSummary(account, SharedAiQuotaSnapshot(status = SharedAiQuotaStatus.READY,
                    availableQuota = quota.intValue, entitled = true, remoteEnabled = true, verifiedAtMs = now),
                    refreshing = false, theme = settingsFlowTheme(), onPurchase = {})
            }
        }
        for (value in intArrayOf(0, 200, 1_000_000_000)) {
            ui.runOnIdle { quota.intValue = value }
            ui.onNodeWithTag("entitlements-quota-value").assertTextEquals(value.toString()).assertIsDisplayed()
        }
    }

    @Test fun historicalOnly() {
        show(account.copy(unifiedProGrant = UnifiedProGrant(false,false,null,"none",now), hifiIsLifetime = false, hifiProActive = false, hifiSource = "", rearQualitySource = ""),
            "持有部分历史权益", "04-historical.png")
    }
}
