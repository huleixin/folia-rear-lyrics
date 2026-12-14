package io.github.huleixin.tingyu.pro

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ProRecoveryClientTest {
    @Test fun syntheticRecoveryRetriesSameRequestAndRestoresAuthoritativeEntitlements() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val store = ProAuthStore(context)
        store.clearDeviceBinding()
        store.clearSharedAiQuota()
        val attempts = mutableListOf<JSONObject>()
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val req = chain.request()
            val (http, response) = if (req.url.encodedPath == "/api/pro/recover") {
                val buffer = Buffer(); req.body!!.writeTo(buffer)
                attempts.add(JSONObject(buffer.readUtf8()))
                if (attempts.size == 1) 429 to JSONObject().put("ok", false).put("code", "rate_limit").put("message", "synthetic upstream details")
                else 200 to JSONObject().put("ok", true).put("deviceToken", "synthetic-device-token")
                    .put("recoveryCode", "TYR-SYNTHETIC-NEW").put("recoveryRevision", 200L)
                    .put("entitlement", JSONObject().put("accountId", "fixture-account").put("tier", "pro")
                        .put("isPro", true).put("isLifetime", true).put("hifiProActive", true).put("hifiIsLifetime", true)
                        .put("rearQualitySource", "legacy_sound_pro").put("paidAiCallsRemaining", 4).put("aiCallsRemaining", 4))
            } else if (req.url.encodedPath == "/api/pro/unbind") {
                val buffer = Buffer(); req.body!!.writeTo(buffer)
                assertEquals(200L, JSONObject(buffer.readUtf8()).optLong("expectedRecoveryRevision"))
                assertTrue(!req.header("X-Pro-Signature").isNullOrBlank())
                409 to JSONObject().put("ok", false).put("code", "recovery_conflict")
            } else 200 to JSONObject().put("ok", true).put("remoteEnabled", false).put("entitled", false)
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(http).message("fixture")
                .body(response.toString().toResponseBody("application/json".toMediaType())).build()
        }.build()
        val manager = ProAuthManager(context, httpClient = client, entitlementOrigins = listOf("https://recovery.invalid"))
        assertFalse(manager.recoverAccount("  TYR-SYNTHETIC-OLD  ").optBoolean("ok"))
        assertEquals("操作过于频繁，请稍后重试", recoveryErrorMessage("rate_limit"))
        val result = manager.recoverAccount("tyr-synthetic-old")
        assertTrue(result.optBoolean("ok"))
        assertEquals(2, attempts.size)
        assertEquals("TYR-SYNTHETIC-OLD", attempts.first().optString("recoveryCode"))
        assertEquals(attempts.first().optString("recoverRequestId"), attempts.last().optString("recoverRequestId"))
        assertTrue(attempts.last().optString("recoverProof").isNotBlank())
        val recovered = store.loadEntitlement()
        assertTrue(recovered.isCurrentlyPro())
        assertTrue(recovered.isCurrentlyHifiPro())
        assertTrue(recovered.hasRearQuality())
        assertEquals(200L, recovered.recoveryRevision)
        assertEquals("TYR-SYNTHETIC-NEW", result.optString("recoveryCode"))
        assertFalse(manager.unbindCurrentDevice(expectedRecoveryRevision = 200L).optBoolean("ok"))
        assertTrue(store.loadEntitlement().isCurrentlyPro())
        // JVM lacks a real AndroidKeyStore. It must not create a plaintext recovery cache.
        val prefs = context.getSharedPreferences("tingyu_pro_entitlement_v1" + BetaShop.storageSuffix, Context.MODE_PRIVATE)
        assertFalse(prefs.all.values.any { it.toString().contains("TYR-SYNTHETIC-") })
        if (result.optBoolean("recoverySavedLocally")) assertEquals("TYR-SYNTHETIC-NEW", store.loadSavedRecovery())
        else assertNull(store.loadSavedRecovery())
        store.clearDeviceBinding()
        assertNull(store.loadSavedRecovery())
    }

    @Test fun canonicalInputAndErrorMessagesAreFixed() {
        assertEquals("TYRSYNTHETICOLD", canonicalRecoveryInput("  tyr-synthetic-old  "))
        assertEquals("已达到设备数量上限，请在原设备解绑后再试", recoveryErrorMessage("device_limit_reached"))
        assertEquals("恢复码无效或已失效，请使用最新保存的恢复码", recoveryErrorMessage("recovery_consumed"))
        assertEquals("操作未完成，请稍后重试或联系开发者", recoveryErrorMessage("unknown upstream detail"))
    }
}
