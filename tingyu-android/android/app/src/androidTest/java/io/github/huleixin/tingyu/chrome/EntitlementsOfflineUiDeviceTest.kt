package io.github.huleixin.tingyu.chrome

import android.content.ClipData
import android.content.ClipboardManager
import android.graphics.Bitmap
import android.view.WindowManager
import androidx.activity.compose.setContent
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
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
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

/** Uses the app's real Compose page and Android IME only in the isolated motion-test application. */
@RunWith(AndroidJUnit4::class)
class EntitlementsOfflineUiDeviceTest {
    @get:Rule val ui = createAndroidComposeRule<RearSettingsPreviewActivity>()

    @Test fun actualImeRecoveryHistoryPasteRetryAndMutationIsolation() {
        val context = ui.activity.applicationContext
        check(context.packageName == "io.github.huleixin.tingyu.motiontest") { "No account fixtures in the ordinary package" }
        val now = System.currentTimeMillis()
        val store = ProAuthStore(context)
        val oldAccount = store.loadEntitlement()
        val attempts = AtomicInteger()
        val quotaCalls = AtomicInteger()
        val succeeding = AtomicBoolean(false)
        val allowFailure = CountDownLatch(1)
        val firstHistoryPage = AtomicBoolean(false)
        val allowStatus = CountDownLatch(1)
        val statusAttempts = AtomicInteger()
        val fixtureAccount = ProEntitlementRecord(
            accountId = "offline-entitlements-fixture", deviceToken = "offline-fixture-only",
            tier = "pro", isPro = true, isLifetime = true, hifiProActive = true, hifiIsLifetime = true,
            unifiedProGrant = UnifiedProGrant(true, true, null, "paid_full_pro", now - 10 * 60_000L),
            isInternalTester = true, deviceBindingEnabled = true,
            hifiSource = "full_pro", rearQualitySource = "bundle", aiCallsRemaining = 200, paidAiCallsRemaining = 200,
        )
        val firstReceipt = JSONObject().put("id", "fixture-lifetime").put("cardType", "full_lifetime")
            .put("entitlementScope", "full_pro").put("durationDays", -1).put("redeemedAt", now - 100L)
        val olderReceipt = JSONObject().put("id", "fixture-topup").put("cardType", "ai_topup")
            .put("aiCallsGranted", 5).put("entitlementScope", "ai").put("redeemedAt", now - 200L)
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val request = chain.request()
            check(request.url.host == "shop.test")
            val reply = when (val path = request.url.encodedPath) {
                "/api/pro/redemptions/redeem" -> {
                    attempts.incrementAndGet()
                    if (succeeding.get()) JSONObject().put("ok", true)
                    else {
                        check(allowFailure.await(30, TimeUnit.SECONDS))
                        JSONObject().put("ok", false).put("code", "fixture_retry").put("message", "测试网络异常，请重试")
                    }
                }
                "/api/ai/tuner/status" -> {
                    quotaCalls.incrementAndGet()
                    JSONObject().put("ok", true).put("remoteEnabled", true).put("entitled", true)
                        .put("availableQuota", 200).put("accountAiCallsRemaining", 200)
                }
                "/api/pro/status" -> {
                    statusAttempts.incrementAndGet()
                    check(allowStatus.await(30, TimeUnit.SECONDS))
                    JSONObject().put("ok", false).put("code", "fixture_offline")
                }
                "/api/pro/products" -> JSONObject().put("ok", false).put("code", "fixture_offline")
                else -> error("Unexpected endpoint in offline fixture: $path")
            }
            Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(200).message("Local fixture")
                .body(reply.toString().toResponseBody("application/json".toMediaType())).build()
        }.build()
        try {
            store.saveEntitlement(fixtureAccount)
            val manager = ProAuthManager(context, httpClient = client, entitlementOrigins = listOf("https://shop.test"))
            ui.runOnUiThread {
                WindowCompat.setDecorFitsSystemWindows(ui.activity.window, false)
                ui.activity.window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
                ui.activity.setContent {
                    CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(true, "glacier")) {
                        EntitlementsSettingsPage(onClose = {}, managerOverride = manager, historyReader = { _, id ->
                            if (id.isEmpty()) firstHistoryPage.set(true)
                            JSONObject().put("ok", true).put("hasMore", id.isEmpty()).put(
                                "receipts", JSONArray().put(if (id.isEmpty()) firstReceipt else olderReceipt),
                            )
                        })
                    }
                }
            }
            ui.waitUntil(10_000) {
                ui.onAllNodesWithText("永久有效").fetchSemanticsNodes().isNotEmpty() &&
                ui.onAllNodesWithTag("entitlements-quota-value").fetchSemanticsNodes().isNotEmpty() }
            ui.waitUntil(8_000) { statusAttempts.get() > 0 }
            ui.onNodeWithText("持有部分历史权益").assertDoesNotExist()
            assertTrue("History must be loaded only after user opens it", !firstHistoryPage.get())
            allowStatus.countDown()
            ui.waitUntil(10_000) { quotaCalls.get() > 0 }
            ui.onNodeWithTag("entitlements-quota-value").assertTextEquals("200")
            screenshot("09-device-permanent.png")

            ui.onNodeWithTag("entitlements-manage-device").performScrollTo().assertIsDisplayed()
            ui.onNodeWithText("本机重装恢复已开启").assertDoesNotExist()
            ui.onNodeWithText("本机重装恢复未开启").assertDoesNotExist()
            screenshot("09-device-management-compact.png")
            ui.onNodeWithTag("entitlements-manage-device").performClick()
            ui.onNodeWithText("设备及恢复码").assertIsDisplayed()
            ui.onNodeWithText("关闭本机重装恢复").assertIsDisplayed()
            screenshot("09-device-management-dialog.png")
            ui.onNodeWithText("使用恢复码", substring = false).performClick()
            ui.onNodeWithText("使用恢复码找回权益").assertIsDisplayed()
            ui.onNodeWithText("取消").performClick()

            ui.onNodeWithTag("entitlements-history").performScrollTo().performClick()
            ui.waitUntil(8_000) { firstHistoryPage.get() }
            ui.onNodeWithText("加载更多").performScrollTo().performClick()
            ui.onNodeWithText("AI 通用次数补充").performScrollTo().assertIsDisplayed()
            screenshot("10-device-bottom.png")
            ui.onNodeWithTag("entitlements-history").performScrollTo().performClick()

            val input = ui.onNodeWithTag("entitlements-card-input")
            val submit = ui.onNodeWithTag("entitlements-card-submit")
            input.performScrollTo().performClick().assertIsFocused()
            ui.waitUntil(7_000) {
                ui.activity.window.decorView.rootWindowInsets?.let {
                    WindowInsetsCompat.toWindowInsetsCompat(it, ui.activity.window.decorView).isVisible(WindowInsetsCompat.Type.ime())
                } == true
            }
            submit.performScrollTo().assertIsDisplayed().assertIsNotEnabled()
            assertTrue(submit.fetchSemanticsNode().boundsInRoot.height >= 47.5f * context.resources.displayMetrics.density)
            screenshot("11-device-ime.png")
            val synthetic = "Test-AbcD-0000-9999"
            ui.runOnIdle {
                context.getSystemService(ClipboardManager::class.java)
                    .setPrimaryClip(ClipData.newPlainText("fixture", "  $synthetic  "))
            }
            ui.onNodeWithTag("entitlements-card-paste").performScrollTo().performClick()
            input.assertTextContains(synthetic)
            submit.performScrollTo().assertIsEnabled().performClick()
            ui.waitUntil(8_000) { attempts.get() == 1 }
            submit.assertIsNotEnabled().performTouchInput { click() }
            assertEquals(1, attempts.get())
            allowFailure.countDown()
            ui.waitUntil(8_000) { ui.onAllNodesWithText("测试网络异常，请重试").fetchSemanticsNodes().isNotEmpty() }
            input.assertTextContains(synthetic)

            val quotaBeforeRetry = quotaCalls.get()
            succeeding.set(true)
            submit.performScrollTo().performClick()
            ui.waitUntil(8_000) { ui.onAllNodesWithText("兑换成功，权益已更新").fetchSemanticsNodes().isNotEmpty() }
            submit.assertIsNotEnabled()
            assertEquals(2, attempts.get())
            assertEquals(quotaBeforeRetry + 1, quotaCalls.get())
            ui.onNodeWithText("永久有效").assertExists()
            screenshot("12-device-redeemed.png")
        } finally {
            allowFailure.countDown()
            allowStatus.countDown()
            val clipboard = context.getSystemService(ClipboardManager::class.java)
            if (clipboard.primaryClipDescription?.label == "fixture") clipboard.clearPrimaryClip()
            store.saveEntitlement(oldAccount)
        }
    }

    private fun screenshot(name: String) {
        ui.waitForIdle()
        val bitmap = InstrumentationRegistry.getInstrumentation().uiAutomation.takeScreenshot()
        checkNotNull(bitmap)
        try {
            ui.activity.filesDir.resolve(name).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        } finally { bitmap.recycle() }
    }
}
