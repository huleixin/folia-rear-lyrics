package io.github.huleixin.tingyu.chrome

import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowDialog
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-420dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class EntitlementProductsRenderTest {
    private val ui = createAndroidComposeRule<ComponentActivity>()
    @get:Rule val rules = releaseComposeHost(ui)

    private val opened = mutableListOf<String>()
    private val bundled get() = ProCatalog.bundled(ui.activity)
    private val bought get() = ProEntitlementRecord(
        accountId = "preview-account", deviceToken = "fixture",
        tier = "pro", isPro = true, isLifetime = true,
        hifiProActive = true, hifiIsLifetime = true, rearQualitySource = "bundle", stageProExpiresAtMs = -1L,
    )

    private fun show(
        account: ProEntitlementRecord, initialId: String = "",
        catalog: ProCatalog = bundled.copy(qq = "1234567890"),
        light: Boolean = true, fontScale: Float = 1f,
    ) {
        ui.setContent {
            val palette = InterfacePalette(light, "glacier")
            CompositionLocalProvider(
                LocalInterfacePalette provides palette,
                LocalUriHandler provides object : UriHandler { override fun openUri(uri: String) { opened.add(uri) } },
                LocalDensity provides Density(LocalDensity.current.density, fontScale),
            ) {
                MaterialTheme(colorScheme = interfaceMaterialScheme(palette, MaterialTheme.colorScheme)) {
                    EntitlementProductsSheet(catalog, account, initialId, {}, {})
                }
            }
        }
    }

    private fun shot(name: String) {
        val dir = System.getenv("TINGYU_LAYOUT_SCREENSHOTS") ?: return
        ui.onNodeWithTag("pro-purchase-sheet").assertIsDisplayed()
        ui.runOnIdle {
            val view = requireNotNull(ShadowDialog.getLatestDialog().window).decorView
            val frame = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            try {
                view.draw(android.graphics.Canvas(frame))
                // Keep the actual dialog pixels and omit the empty test-host scrim above the sheet.
                val center = frame.width / 2
                val scrim = frame.getPixel(center, 0)
                val top = (1 until frame.height).firstOrNull { frame.getPixel(center, it) != scrim } ?: 0
                val sheet = Bitmap.createBitmap(frame, 0, top, frame.width, frame.height - top)
                try {
                    File(dir, name).outputStream().use { sheet.compress(Bitmap.CompressFormat.PNG, 100, it) }
                } finally {
                    if (sheet !== frame) sheet.recycle()
                }
            } finally {
                frame.recycle()
            }
        }
    }

    private fun copied(): String = ui.runOnIdle {
        ui.activity.getSystemService(ClipboardManager::class.java).primaryClip?.getItemAt(0)?.text.toString()
    }

    @Test fun unifiedMembershipShowsOnlyTwoPlansWithoutUnsubstantiatedReferencePrices() {
        show(ProEntitlementRecord(), initialId = "sound-life")
        shot("01-prices.png")
        listOf("rear", "sound", "hifi", "stage", "ai").forEach {
            ui.onNodeWithTag("pro-group-$it").assertDoesNotExist()
        }
        ui.onNodeWithTag("pro-product-full-year").assertIsDisplayed().assertHasNoClickAction()
        ui.onNodeWithTag("pro-product-full-life").assertIsDisplayed().assertHasNoClickAction()
        ui.onNodeWithText("¥19.90").assertIsDisplayed()
        ui.onNodeWithText("¥24.90").assertIsDisplayed()
        ui.onNodeWithText("参考价", substring = true).assertDoesNotExist()
        ui.onNodeWithTag("pro-reference-full-year").assertDoesNotExist()
        ui.onNodeWithTag("pro-reference-full-life").assertDoesNotExist()
        ui.onNodeWithTag("pro-buy-full").performClick()
        assertEquals(listOf("https://afdian.com/item/79e34418f23811f1b4ae525400c8052f"), opened)
        ui.onNodeWithTag("pro-go-redeem").assertIsDisplayed()
    }

    @Test fun contactPurchaseUsesUnifiedNameAndSelectedTerm() {
        show(ProEntitlementRecord())
        ui.onNodeWithTag("pro-open-contact").performClick()
        ui.onNodeWithTag("pro-contact-product-picker").assertDoesNotExist()
        ui.onNodeWithTag("pro-product-full-year").performScrollTo().performClick()
        ui.onNodeWithContentDescription("复制好友申请备注").performScrollTo().performClick()
        assertEquals("听屿 Pro 年卡 ¥19.90", copied())
        ui.onNodeWithTag("pro-product-full-life").performScrollTo().performClick()
        ui.onNodeWithText("听屿 Pro · 永久").performScrollTo().assertIsDisplayed()
        ui.onNodeWithContentDescription("复制好友申请备注").performScrollTo().performClick()
        assertEquals("听屿 Pro 永久卡 ¥24.90", copied())
        ui.onNodeWithText("复制 QQ 号").performClick()
        assertEquals("1234567890", copied())
        shot("02-qq-purchase.png")
        ui.onNodeWithContentDescription("返回商品列表").performClick()
        ui.onNodeWithTag("pro-group-full").assertIsDisplayed()
    }

    @Test fun permanentMembershipFoldsWithoutOfferingDuplicatePurchase() {
        show(bought, initialId = "rear-life")
        ui.onNodeWithTag("pro-buy-full").assertDoesNotExist()
        ui.onNodeWithTag("pro-owned-entitlements").performClick()
        ui.onNodeWithText("年卡 ¥19.90 · 赠 10 次 AI").performScrollTo().assertIsDisplayed()
        ui.onNodeWithTag("pro-owned-full").assertIsDisplayed()
        shot("03-owned.png")
    }

    @Test fun aiRefillIsAvailableFromItsDedicatedEntryWithoutMembershipUpsells() {
        show(bought, initialId = "ai-5")
        ui.onNodeWithText("补充 AI 次数").assertIsDisplayed()
        ui.onNodeWithTag("pro-group-full").assertDoesNotExist()
        ui.onNodeWithTag("pro-buy-ai").performScrollTo().performClick()
        assertEquals("https://afdian.com/item/2c5a2b20f23911f1a26852540083324c", opened.single())
        ui.onNodeWithTag("pro-open-contact").performClick()
        ui.onNodeWithTag("pro-product-ai-5").performScrollTo().performClick()
        ui.onNodeWithContentDescription("复制好友申请备注").performScrollTo().performClick()
        assertEquals("听屿 AI 通用次数 5 次 ¥3.90", copied())
    }

    @Test fun twoPlanPricesAlignAndClearFixedFooter() {
        show(ProEntitlementRecord())
        fun bounds(tag: String) = ui.onNodeWithTag(tag).fetchSemanticsNode().boundsInRoot
        val footerTop = bounds("pro-purchase-footer").top
        assertEquals(bounds("pro-product-full-year").top, bounds("pro-product-full-life").top)
        assertTrue(bounds("pro-product-full-year").left < bounds("pro-product-full-life").left)
        assertTrue(bounds("pro-group-full").bottom <= footerTop)
    }

    @Test @Config(qualifiers = "w320dp-h620dp-night-160dpi")
    fun narrowDarkLargeTextKeepsRenewalAndRedemptionReachable() {
        val end = System.currentTimeMillis() + 7 * 24 * 3600 * 1000L
        show(ProEntitlementRecord(accountId = "partial", deviceToken = "test-device", tier = "pro", isPro = true, proExpiresAtMs = end,
            hifiProActive = true, hifiExpiresAtMs = end, rearQualitySource = "bundle", rearQualityExpiresAtMs = end,
            stageProExpiresAtMs = end), light = false, fontScale = 1.45f)
        ui.onNodeWithTag("pro-buy-full").performScrollTo().assertIsDisplayed()
        ui.onAllNodesWithText("有效至", substring = true).assertCountEquals(1)
        ui.onNodeWithTag("pro-go-redeem").assertIsDisplayed()
        shot("04-narrow-dark.png")
        ui.onNodeWithTag("pro-open-contact").performClick()
        ui.onNodeWithTag("pro-product-full-life").performScrollTo().performClick()
        ui.onNodeWithText("听屿 Pro · 永久").performScrollTo().assertIsDisplayed()
        ui.onNodeWithTag("pro-go-redeem").assertIsDisplayed()
    }

    @Test fun suspendedUnifiedProductDoesNotFallBackToLegacyGoods() {
        val channels = bundled.channels + ("full" to ProPurchaseChannel(enabled = false))
        show(ProEntitlementRecord(), "rear-life", catalog = bundled.copy(qq = "", channels = channels))
        ui.onNodeWithText("暂未开放购买").assertIsDisplayed()
        listOf("full", "rear", "sound", "hifi").forEach { ui.onNodeWithTag("pro-buy-$it").assertDoesNotExist() }
        ui.onNodeWithTag("pro-open-contact").assertIsNotEnabled()
    }

    @Test fun configuredContactFromTheRealPageReturnsToTheExistingCardField() {
        val fixture = ui.activity.assets.open("pro-products.json").bufferedReader().use {
            JSONObject(it.readText()).apply {
                put("contacts", JSONObject().put("qq", "0123456789"))
                val products = getJSONArray("products")
                val year = (0 until products.length()).first { products.getJSONObject(it).optString("id") == "full-year" }
                products.getJSONObject(year).put("priceCents", 2090)
            }.toString()
        }
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val body = if (chain.request().url.encodedPath == "/api/pro/products") fixture else """{"ok":false}"""
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body(body.toResponseBody("application/json".toMediaType())).build()
        }.build()
        val manager = ProAuthManager(ui.activity, httpClient = client, entitlementOrigins = listOf("https://shop.test"))
        ui.setContent { EntitlementsSettingsPage(onClose = {}, managerOverride = manager) }
        ui.onNodeWithTag("pro-membership-purchase").performScrollTo().performClick()
        ui.waitUntil(5000) { ui.onAllNodesWithText("¥20.90").fetchSemanticsNodes().isNotEmpty() }
        ui.onNodeWithTag("pro-buy-sound").assertDoesNotExist()
        ui.onNodeWithTag("pro-open-contact").performClick()
        ui.onNodeWithTag("pro-product-full-year").performScrollTo().performClick()
        ui.onNodeWithText("0123456789").performScrollTo().assertIsDisplayed()
        ui.onNodeWithText("已有卡密？去兑换").performClick()
        ui.onNode(hasSetTextAction()).assertIsFocused()
        ui.onNodeWithText("通过 QQ 购买").assertDoesNotExist()
    }

    @Test fun oldSplitCatalogCannotReturnIndependentProductsOrMisclassifyPartialOwners() {
        val payload = ui.activity.assets.open("pro-products.json").bufferedReader().use { JSONObject(it.readText()) }
        val rows = payload.getJSONArray("products")
        for (i in 0 until rows.length()) rows.getJSONObject(i).remove("saleEnabled")
        val catalog = requireNotNull(ProCatalog.parse(payload))
        for (id in listOf("", "stage-pro", "stage-life", "sound-life", "hifi-life", "rear-life")) {
            val sections = catalog.sections(bought.copy(stageProExpiresAtMs = 0L), id)
            assertEquals(listOf("full"), sections.available.map { it.kind })
            assertEquals(listOf("full-year", "full-life"), sections.available.single().options.map { it.id })
            assertTrue(sections.owned.isEmpty())
        }
        rows.getJSONObject((0 until rows.length()).first { rows.getJSONObject(it).getString("id") == "full-year" })
            .put("referencePriceCents", 2990)
        assertTrue(ProCatalog.parse(payload)?.product("full-year") != null)
    }

    @Test fun purchaseCatalogPrefersTheConfiguredAlternateDomain() {
        val payload = ui.activity.assets.open("pro-products.json").bufferedReader().use { JSONObject(it.readText()) }
        val rear = payload.getJSONObject("groups").getJSONObject("full")
        val original = rear.getString("afdianUrl")
        val preferred = original.replace("afdian.com", "ifdian.net")
        rear.put("purchaseUrl", preferred)
        assertEquals(preferred, ProCatalog.parse(payload)?.channels?.get("full")?.afdianUrl)
        rear.put("purchaseUrl", preferred.replace("ifdian.net", "ifdian.net.example"))
        assertEquals(original, ProCatalog.parse(payload)?.channels?.get("full")?.afdianUrl)
    }
}
