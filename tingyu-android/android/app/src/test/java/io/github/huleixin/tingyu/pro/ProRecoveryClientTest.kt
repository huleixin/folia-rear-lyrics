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

    @Test fun unifiedGrantRefreshCoalescesAndNeverSurvivesExplicitRevocationOrOwnerChange() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val store = ProAuthStore(context)
        store.clearDeviceBinding()
        store.clearSharedAiQuota()
        store.saveEntitlement(ProEntitlementRecord(accountId="grant-owner", deviceToken="fixture-device", recoveryRevision=11))
        var mode = "paid"
        var requests = 0
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val req = chain.request()
            val body = JSONObject()
            val code = if (req.url.encodedPath == "/api/pro/status") {
                ++requests
                when (mode) {
                    "offline" -> { body.put("ok",false).put("code","network_error"); 503 }
                    "revoked" -> { body.put("ok",false).put("code","pro_device_revoked"); 403 }
                    else -> {
                        val ent = JSONObject().put("accountId",if (mode=="owner_change") "other" else "grant-owner")
                            .put("tier","pro").put("isPro",true).put("isLifetime",true)
                            .put("hifiProActive",true).put("hifiIsLifetime",true)
                            .put("isInternalTester",true).put("entitlementSource","internal_test")
                            .put("hifiSource","internal_test").put("recoveryRevision",11)
                        if (mode=="paid") ent.put("unifiedProGrant", JSONObject().put("active",true)
                            .put("lifetime",true).put("expiresAtMs",JSONObject.NULL).put("source","paid_full_pro"))
                        if (mode=="none") ent.put("unifiedProGrant", JSONObject().put("active",false)
                            .put("lifetime",false).put("expiresAtMs",JSONObject.NULL).put("source","none"))
                        body.put("ok", true).put("entitlement",ent); 200
                    }
                }
            } else { body.put("ok",false); 200 }
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(code).message("fixture")
                .body(body.toString().toResponseBody("application/json".toMediaType())).build()
        }.build()
        val mgr = ProAuthManager(context,httpClient=client,entitlementOrigins=listOf("https://grant.invalid"))
        assertTrue(mgr.refreshStatus().optBoolean("ok"))
        val original = ProAuthStore(context).loadEntitlement().unifiedProGrant!!
        assertTrue(store.loadEntitlement().hasUnifiedPro())
        mgr.refreshStatus(force=false)
        assertEquals(1,requests)
        mode="offline"
        assertFalse(mgr.refreshStatus().optBoolean("ok"))
        assertEquals(original,store.loadEntitlement().unifiedProGrant)
        mode="legacy"
        assertTrue(mgr.refreshStatus().optBoolean("ok"))
        assertEquals(original,store.loadEntitlement().unifiedProGrant)
        mode="none"
        assertTrue(mgr.refreshStatus().optBoolean("ok"))
        assertFalse(store.loadEntitlement().hasUnifiedPro())
        mode="legacy"
        assertTrue(mgr.refreshStatus().optBoolean("ok"))
        assertFalse(store.loadEntitlement().hasUnifiedPro())
        mode="paid"
        mgr.refreshStatus()
        mode="revoked"
        assertFalse(mgr.refreshStatus().optBoolean("ok"))
        assertTrue(store.loadEntitlement().deviceToken.isBlank())
        store.saveEntitlement(ProEntitlementRecord(accountId="grant-owner",deviceToken="fixture-device",unifiedProGrant=original))
        mode="owner_change"
        mgr.refreshStatus()
        assertNull(store.loadEntitlement().unifiedProGrant)
        assertTrue(store.loadEntitlement().deviceToken.isBlank())
        store.clearDeviceBinding()
    }

    @Test fun existingPaidMemberAutomaticallyEnrollsAndForceRefreshRetriesWithoutLyingAboutBinding() = runBlocking {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val prefs = context.getSharedPreferences("tingyu_pro_entitlement_v1" + BetaShop.storageSuffix, Context.MODE_PRIVATE)
        prefs.edit().clear().commit()
        val store = ProAuthStore(context)
        val now = System.currentTimeMillis()
        store.saveEntitlement(ProEntitlementRecord(accountId="legacy-owner", deviceToken="fixture-token",
            tier="pro", isPro=true, isLifetime=true, lastVerifiedAtMs=now, aiCallsRemaining=200,
            unifiedProGrant=UnifiedProGrant(true,true,null,"paid_full_pro",now)))
        assertTrue(store.deviceBindingRequested())
        var attempts = 0
        var enabled = false
        var statusCount = 0
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val req = chain.request()
            val (http, result) = when (req.url.encodedPath) {
                "/api/pro/status" -> {
                    ++statusCount
                    200 to JSONObject().put("ok", true).put("deviceBindingEligible", true)
                        .put("bindingEnabled", enabled).put("recoveryRevision", if (enabled) 1L else JSONObject.NULL)
                        .put("recoveryRevisionLegacySeed", enabled)
                        .put("entitlement", JSONObject().put("accountId","legacy-owner").put("tier","pro")
                            .put("isPro",true).put("isLifetime",true).put("aiCallsRemaining",200)
                            .put("paidAiCallsRemaining",200).put("entitlementSource","paid_pro"))
                }
                "/api/pro/device-binding/enroll" -> {
                    assertFalse(req.header("X-Pro-Signature").isNullOrBlank())
                    ++attempts
                    if (attempts == 1) 503 to JSONObject().put("ok",false).put("code","network_error")
                    else {
                        enabled = true
                        200 to JSONObject().put("ok",true).put("bindingEnabled",true)
                            .put("recoveryRevision",1L).put("recoveryRevisionLegacySeed",true)
                    }
                }
                "/api/pro/device-binding/disable" -> {
                    enabled = false
                    200 to JSONObject().put("ok",true)
                }
                else -> 200 to JSONObject().put("ok",true).put("remoteEnabled",false).put("entitled",false)
            }
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(http).message("fixture")
                .body(result.toString().toResponseBody("application/json".toMediaType())).build()
        }.build()
        val mgr = ProAuthManager(context, httpClient = client, entitlementOrigins = listOf("https://binding.invalid"),
            bindingScopeProvider = { _, _ -> DeviceScope.digest("1234567890abcdef") })
        assertTrue(mgr.refreshStatus(force=false).optBoolean("ok"))
        assertEquals(1, statusCount)
        assertEquals(1, attempts)
        assertFalse(store.loadEntitlement().deviceBindingEnabled)
        assertFalse(store.shouldAttemptBinding(System.currentTimeMillis()))
        val retry = mgr.refreshStatus(force=true)
        assertTrue(retry.optBoolean("bindingEnabled"))
        assertEquals(2, attempts)
        val restored = store.loadEntitlement()
        assertTrue(restored.deviceBindingEnabled)
        assertEquals(1L, restored.recoveryRevision)
        assertTrue(restored.isLifetime)
        assertEquals(200, restored.aiCallsRemaining)
        assertTrue(mgr.disableDeviceBinding().optBoolean("ok"))
        assertFalse(store.deviceBindingRequested())
        assertTrue(mgr.refreshStatus(force=true).optBoolean("ok"))
        assertEquals(2, attempts)
        assertFalse(store.loadEntitlement().deviceBindingEnabled)
        store.clearDeviceBinding()
    }
}
