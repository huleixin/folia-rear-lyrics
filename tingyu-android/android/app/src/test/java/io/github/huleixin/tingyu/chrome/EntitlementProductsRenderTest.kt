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
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    private val opened = mutableListOf<String>()
    private val bundled get() = ProCatalog.bundled(ui.activity)
    private val bought get() = ProEntitlementRecord(
        accountId = "preview-account", deviceToken = "fixture",
        tier = "pro", isPro = true, isLifetime = true,
        hifiProActive = true, hifiIsLifetime = true, rearQualitySource = "legacy_sound_pro",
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

    private fun chooseQqProduct(kind: String) {
        ui.onNodeWithTag("pro-contact-product-picker").performScrollTo().performClick()
        ui.onNodeWithTag("pro-contact-$kind").performClick()
    }

    @Test fun allFiveGoodsOpenTheirOwnLinksWithoutSelectingAVariant() {
        show(ProEntitlementRecord())
        shot("01-prices.png")
        val expected = mapOf(
            "rear" to "5cda263cf22111f1abbe52540083324c",
            "sound" to "362032c8f23711f1b9a4525400c8052f",
            "hifi" to "da8c4522f23711f1a8fa52540083324c",
            "full" to "79e34418f23811f1b4ae525400c8052f",
            "ai" to "2c5a2b20f23911f1a26852540083324c",
        )
        for ((kind, id) in expected) {
            val button = ui.onNodeWithTag("pro-buy-$kind").performScrollTo().assertIsDisplayed()
            button.performClick()
            assertEquals("https://afdian.com/item/$id", opened.last())
            ui.onNodeWithText("价格与购买").assertIsDisplayed()
            ui.onNodeWithText("通过 QQ 购买").assertDoesNotExist()
        }
        assertEquals(5, opened.size)
        bundled.products.forEach { product ->
            ui.onNodeWithTag("pro-product-${product.id}", useUnmergedTree = true).performScrollTo().assertIsDisplayed().assertHasNoClickAction()
        }
        ui.onNodeWithTag("pro-go-redeem").assertIsDisplayed()
    }

    @Test fun qqKeepsSelectedProductAndPriceDistinctAndReturnsToTheList() {
        show(ProEntitlementRecord())
        val ai = ui.onNodeWithTag("pro-buy-ai").performScrollTo()
        val previousPosition = ai.fetchSemanticsNode().boundsInRoot.top
        ui.onNodeWithTag("pro-open-contact").performClick()
        chooseQqProduct("rear")
        ui.onNodeWithText("背屏画质 Pro · 永久").assertIsDisplayed()
        ui.onNodeWithContentDescription("复制好友申请备注").performClick()
        assertEquals("听屿 背屏画质 Pro 永久卡 ¥3.90", copied())
        chooseQqProduct("ai")
        ui.onNodeWithText("通过 QQ 购买").assertIsDisplayed()
        ui.onNodeWithText("复制 QQ 号").assertIsNotEnabled()
        ui.onNodeWithTag("pro-product-ai-5").performScrollTo().performClick()
        ui.onNodeWithText("AI 通用次数 · 5 次").performScrollTo().assertIsDisplayed()
        ui.onNodeWithContentDescription("复制好友申请备注").performScrollTo().performClick()
        assertEquals("听屿 AI 通用次数 5 次 ¥3.90", copied())
        ui.onNodeWithText("复制 QQ 号").performClick()
        assertEquals("1234567890", copied())
        shot("02-qq-purchase.png")
        ui.onNodeWithContentDescription("返回商品列表").performClick()
        assertEquals(previousPosition, ai.fetchSemanticsNode().boundsInRoot.top)
    }

    @Test fun permanentAndGiftedGoodsFoldWhileAiStaysPurchasable() {
        show(bought, initialId = "rear-life")
        ui.onNodeWithText("音效 Pro 已赠送").assertDoesNotExist()
        listOf("rear", "sound", "hifi", "full").forEach { ui.onNodeWithTag("pro-buy-$it").assertDoesNotExist() }
        val sheet = ui.onNodeWithTag("pro-purchase-sheet").fetchSemanticsNode().boundsInRoot
        assertTrue("AI-only sheet should fit its content", sheet.height < 1600f)
        shot("03-ai-only.png")
        ui.onNodeWithTag("pro-owned-entitlements").performClick()
        ui.onNodeWithText("音效 Pro 已赠送").performScrollTo().assertIsDisplayed()
        ui.onNodeWithText("年卡 ¥19.90 · 赠 10 次 AI").performScrollTo().assertIsDisplayed()
    }

    @Test fun pricesFormRowsAndLastCardClearsFixedFooter() {
        show(ProEntitlementRecord())
        fun bounds(tag: String) = ui.onNodeWithTag(tag).fetchSemanticsNode().boundsInRoot
        val headerTop = bounds("pro-purchase-header").top
        val footerTop = bounds("pro-purchase-footer").top
        ui.onNodeWithTag("pro-product-sound-life").performScrollTo()
        assertEquals(bounds("pro-product-sound-month").top, bounds("pro-product-sound-life").top)
        assertTrue(bounds("pro-product-sound-month").left < bounds("pro-product-sound-year").left)
        assertTrue(bounds("pro-product-sound-year").left < bounds("pro-product-sound-life").left)
        ui.onNodeWithTag("pro-group-ai").performScrollTo().assertIsDisplayed()
        assertEquals(headerTop, bounds("pro-purchase-header").top)
        assertEquals(footerTop, bounds("pro-purchase-footer").top)
        assertTrue(bounds("pro-group-ai").bottom <= footerTop)
        assertEquals(bounds("pro-product-ai-5").top, bounds("pro-product-ai-20").top)
        assertEquals(bounds("pro-product-ai-50").top, bounds("pro-product-ai-100").top)
        assertTrue(bounds("pro-product-ai-100").bottom < footerTop)
    }

    @Test @Config(qualifiers = "w320dp-h620dp-night-160dpi")
    fun narrowDarkLargeTextKeepsRenewalAndRedemptionReachable() {
        val end = System.currentTimeMillis() + 7 * 24 * 3600 * 1000L
        show(ProEntitlementRecord(accountId = "partial", deviceToken = "test-device", tier = "pro", isPro = true, proExpiresAtMs = end,
            hifiProActive = true, hifiExpiresAtMs = end, rearQualitySource = "legacy_sound_pro"), light = false, fontScale = 1.45f)
        ui.onNodeWithTag("pro-buy-sound").performScrollTo().assertIsDisplayed()
        ui.onAllNodesWithText("有效至", substring = true).assertCountEquals(2)
        val footer = ui.onNodeWithTag("pro-go-redeem")
        val top = footer.fetchSemanticsNode().boundsInRoot.top
        ui.onNodeWithTag("pro-group-ai").performScrollTo().assertIsDisplayed()
        assertEquals(top, footer.fetchSemanticsNode().boundsInRoot.top)
        ui.onNodeWithTag("pro-buy-rear").assertDoesNotExist()
        ui.onNodeWithTag("pro-owned-entitlements").performScrollTo().assertIsDisplayed()
        shot("04-narrow-dark.png")
        ui.onNodeWithTag("pro-open-contact").performClick()
        chooseQqProduct("ai")
        ui.onNodeWithTag("pro-product-ai-100").performScrollTo().performClick()
        ui.onNodeWithText("AI 通用次数 · 100 次").performScrollTo().assertIsDisplayed()
        footer.assertIsDisplayed()
    }

    @Test fun suspendedProductAndMissingContactRemainIndependent() {
        val channels = bundled.channels + ("rear" to ProPurchaseChannel(enabled = false))
        show(ProEntitlementRecord(), "rear-life", catalog = bundled.copy(qq = "", channels = channels))
        ui.onNodeWithText("暂未开放购买").assertIsDisplayed()
        ui.onNodeWithTag("pro-buy-rear").assertDoesNotExist()
        ui.onNodeWithTag("pro-buy-sound").performScrollTo().assertIsEnabled()
        ui.onNodeWithTag("pro-open-contact").assertIsNotEnabled()
    }

    @Test fun configuredContactFromTheRealPageReturnsToTheExistingCardField() {
        val fixture = ui.activity.assets.open("pro-products.json").bufferedReader().use {
            JSONObject(it.readText()).apply {
                put("contacts", JSONObject().put("qq", "0123456789"))
                getJSONArray("products").getJSONObject(0).put("priceCents", 490)
            }.toString()
        }
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val body = if (chain.request().url.encodedPath == "/api/pro/products") fixture else """{"ok":false}"""
            Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                .body(body.toResponseBody("application/json".toMediaType())).build()
        }.build()
        val manager = ProAuthManager(ui.activity, httpClient = client, entitlementOrigins = listOf("https://shop.test"))
        ui.setContent { EntitlementsSettingsPage(onClose = {}, managerOverride = manager) }
        ui.onNodeWithText("价格与购买 ›").performClick()
        ui.waitUntil(5000) {
            ui.onAllNodesWithText("¥4.90").fetchSemanticsNodes().isNotEmpty()
        }
        ui.onNodeWithTag("pro-open-contact").performClick()
        chooseQqProduct("rear")
        ui.onNodeWithText("0123456789").assertIsDisplayed()
        ui.onNodeWithText("¥4.90").assertIsDisplayed()
        ui.onNodeWithText("已有卡密？去兑换").performClick()
        ui.onNode(hasSetTextAction()).assertIsFocused()
        ui.onNodeWithText("通过 QQ 购买").assertDoesNotExist()
    }

    @Test fun purchaseCatalogPrefersTheConfiguredAlternateDomain() {
        val payload = ui.activity.assets.open("pro-products.json").bufferedReader().use { JSONObject(it.readText()) }
        val rear = payload.getJSONObject("groups").getJSONObject("rear")
        val original = rear.getString("afdianUrl")
        val preferred = original.replace("afdian.com", "ifdian.net")
        rear.put("purchaseUrl", preferred)
        assertEquals(preferred, ProCatalog.parse(payload)?.channels?.get("rear")?.afdianUrl)
        rear.put("purchaseUrl", preferred.replace("ifdian.net", "ifdian.net.example"))
        assertEquals(original, ProCatalog.parse(payload)?.channels?.get("rear")?.afdianUrl)
    }
}
