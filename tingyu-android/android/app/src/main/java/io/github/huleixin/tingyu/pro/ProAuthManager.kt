package io.github.huleixin.tingyu.pro

import android.content.Context
import android.os.Build
import io.github.huleixin.tingyu.BuildConfig
import io.github.huleixin.tingyu.update.BetaAuthStore
import io.github.huleixin.tingyu.update.UpdateApi
import io.github.huleixin.tingyu.update.UpdateTrustAnchors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.UUID

// android/app/src/main/java/io/github/huleixin/tingyu/pro/ProAuthManager.kt
// 听屿音效 Pro 权益与云端 AI 签名管理器：卡密兑换、换机恢复、设备解绑、状态刷新与受保护豆包 AI 调用。

class ProAuthManager(
    context: Context,
    private val httpClient: OkHttpClient = UpdateApi.defaultHttpClient(),
    private val betaStore: BetaAuthStore = BetaAuthStore(context),
) {
    private val store = ProAuthStore(context)

    fun getEntitlementSnapshot(): ProEntitlementRecord = store.loadEntitlement()

    suspend fun redeemCard(
        code: String,
        baseUrls: List<String> = UpdateTrustAnchors.betaBaseUrls(),
    ): JSONObject = withContext(Dispatchers.IO) {
        val trimmed = code.trim()
        if (trimmed.length < 12) {
            return@withContext JSONObject().put("ok", false).put("code", "card_invalid").put("message", "请输入有效的 Pro 卡密")
        }
        val payload = JSONObject().apply {
            put("code", trimmed)
            put("installId", store.getOrCreateProInstallId())
            put("publicKeySpki", store.getOrCreateDevicePublicKeySpki())
            put("deviceModel", Build.MODEL ?: "Android")
            put("appVersionName", BuildConfig.VERSION_NAME)
            put("appVersionCode", BuildConfig.VERSION_CODE)
        }
        val res = postUnsigned("/api/pro/redeem", payload.toString(), baseUrls)
        if (res.optBoolean("ok", false)) {
            persistServerEntitlement(res)
        }
        res
    }

    suspend fun recoverAccount(
        recoveryCode: String,
        baseUrls: List<String> = UpdateTrustAnchors.betaBaseUrls(),
    ): JSONObject = withContext(Dispatchers.IO) {
        val trimmed = recoveryCode.trim()
        if (trimmed.length < 10) {
            return@withContext JSONObject().put("ok", false).put("code", "invalid_recovery_input").put("message", "请输入有效的账户恢复码")
        }
        val payload = JSONObject().apply {
            put("recoveryCode", trimmed)
            put("installId", store.getOrCreateProInstallId())
            put("publicKeySpki", store.getOrCreateDevicePublicKeySpki())
            put("deviceModel", Build.MODEL ?: "Android")
            put("appVersionName", BuildConfig.VERSION_NAME)
            put("appVersionCode", BuildConfig.VERSION_CODE)
        }
        val res = postUnsigned("/api/pro/recover", payload.toString(), baseUrls)
        if (res.optBoolean("ok", false)) {
            persistServerEntitlement(res)
        }
        res
    }

    suspend fun refreshStatus(
        baseUrls: List<String> = UpdateTrustAnchors.betaBaseUrls(),
    ): JSONObject = withContext(Dispatchers.IO) {
        val res = postSigned("/api/pro/status", JSONObject(), baseUrls)
        if (res.optBoolean("ok", false)) {
            persistServerEntitlement(res)
        }
        res
    }

    suspend fun unbindCurrentDevice(
        baseUrls: List<String> = UpdateTrustAnchors.betaBaseUrls(),
    ): JSONObject = withContext(Dispatchers.IO) {
        val res = postSigned("/api/pro/unbind", JSONObject(), baseUrls)
        if (res.optBoolean("ok", false)) {
            store.clearDeviceBinding()
        }
        res
    }

    suspend fun resetRecoveryCode(
        baseUrls: List<String> = UpdateTrustAnchors.betaBaseUrls(),
    ): JSONObject = withContext(Dispatchers.IO) {
        postSigned("/api/pro/reset-recovery", JSONObject(), baseUrls)
    }

    suspend fun getPromoStatus(
        baseUrls: List<String> = UpdateTrustAnchors.betaBaseUrls(),
    ): JSONObject = withContext(Dispatchers.IO) {
        val existing = store.loadEntitlement()
        val betaRec = betaStore.loadAuthorization()?.takeIf { it.isCurrentlyValid() }
        val payload = JSONObject().apply {
            put("installId", store.getOrCreateProInstallId())
            if (betaRec != null) {
                put("betaInstallId", betaStore.getOrCreateBetaInstallId())
            }
        }
        val res = postPromoStatus(payload, existing.deviceToken, betaRec?.deviceToken.orEmpty(), baseUrls)
        if (res.optBoolean("ok", false) && res.has("entitlement")) {
            persistServerEntitlement(res)
        }
        res
    }

    suspend fun claimPromoCampaign(
        campaignId: String = "",
        baseUrls: List<String> = UpdateTrustAnchors.betaBaseUrls(),
    ): JSONObject = withContext(Dispatchers.IO) {
        val payload = JSONObject().apply {
            if (campaignId.isNotBlank()) put("campaignId", campaignId.trim())
            put("installId", store.getOrCreateProInstallId())
            put("publicKeySpki", store.getOrCreateDevicePublicKeySpki())
            put("deviceModel", Build.MODEL ?: "Android")
            put("appVersionName", BuildConfig.VERSION_NAME)
            put("appVersionCode", BuildConfig.VERSION_CODE)
        }
        val existing = store.loadEntitlement()
        val res = if (existing.deviceToken.isNotBlank()) {
            postSigned("/api/pro/promo/claim", payload, baseUrls)
        } else {
            postUnsigned("/api/pro/promo/claim", payload.toString(), baseUrls)
        }
        if (res.optBoolean("ok", false)) {
            persistServerEntitlement(res)
        }
        res
    }

    suspend fun callProtectedAiTuner(
        payload: JSONObject,
        baseUrls: List<String> = UpdateTrustAnchors.betaBaseUrls(),
    ): JSONObject = withContext(Dispatchers.IO) {
        val res = postSigned("/api/ai/tuner", payload, baseUrls)
        if (res.optBoolean("ok", false) && res.has("remainingQuota")) {
            val existing = store.loadEntitlement()
            val nextCalls = res.optInt("remainingQuota", existing.aiCallsRemaining).coerceAtLeast(0)
            val updated = if (existing.entitlementSource == "promo_trial") {
                existing.copy(
                    aiCallsRemaining = nextCalls,
                    promoAiCallsRemaining = nextCalls,
                    lastVerifiedAtMs = System.currentTimeMillis(),
                )
            } else {
                existing.copy(aiCallsRemaining = nextCalls, lastVerifiedAtMs = System.currentTimeMillis())
            }
            store.saveEntitlement(updated)
        }
        res
    }

    private fun persistServerEntitlement(res: JSONObject) {
        val ent = res.optJSONObject("entitlement") ?: return
        val existing = store.loadEntitlement()
        val nextToken = res.optString("deviceToken", "").ifBlank { existing.deviceToken }
        val totalCalls = ent.optInt("aiCallsRemaining", 0)
        val promoCalls = ent.optInt("promoAiCallsRemaining", 0)
        val paidCalls = if (ent.has("paidAiCallsRemaining")) {
            ent.optInt("paidAiCallsRemaining", 0)
        } else {
            (totalCalls - promoCalls).coerceAtLeast(0)
        }
        val hifiObj = ent.optJSONObject("hifiPro")
        val hifiActive = if (ent.has("hifiProActive")) {
            ent.optBoolean("hifiProActive", false)
        } else {
            hifiObj?.optBoolean("active", false) ?: existing.hifiProActive
        }
        val hifiExpires = if (ent.has("hifiExpiresAt")) {
            ent.optLong("hifiExpiresAt", 0L)
        } else {
            hifiObj?.optLong("expiresAt", 0L) ?: existing.hifiExpiresAtMs
        }
        val hifiLifetime = if (ent.has("hifiIsLifetime")) {
            ent.optBoolean("hifiIsLifetime", false)
        } else {
            hifiObj?.optBoolean("isLifetime", hifiActive && hifiExpires == 0L) ?: (hifiActive && hifiExpires == 0L)
        }
        val hifiSource = if (ent.has("hifiSource")) {
            ent.optString("hifiSource", "free")
        } else {
            hifiObj?.optString("source", if (hifiActive) "hifi_card" else "free") ?: existing.hifiSource
        }
        val record = ProEntitlementRecord(
            accountId = ent.optString("accountId", existing.accountId),
            deviceToken = nextToken,
            tier = ent.optString("tier", "free"),
            isPro = ent.optBoolean("isPro", false),
            isLifetime = ent.optBoolean("isLifetime", false),
            proExpiresAtMs = ent.optLong("proExpiresAt", 0L),
            aiCallsRemaining = totalCalls,
            paidAiCallsRemaining = paidCalls,
            promoAiCallsRemaining = promoCalls,
            promoCampaignId = ent.optString("promoCampaignId", ""),
            promoExpiresAtMs = ent.optLong("promoExpiresAt", 0L),
            entitlementSource = ent.optString("entitlementSource", "free"),
            aiTokensRemaining = ent.optInt("aiTokensRemaining", 0),
            maxDevices = ent.optInt("maxDevices", 2),
            isInternalTester = ent.optBoolean("isInternalTester", false),
            workshopAccess = ent.optBoolean("workshopAccess", false),
            hifiProActive = hifiActive,
            hifiIsLifetime = hifiLifetime,
            hifiExpiresAtMs = hifiExpires,
            hifiSource = hifiSource,
            lastVerifiedAtMs = System.currentTimeMillis(),
        )
        store.saveEntitlement(record)
        res.put("entitlement", record.toJson())
    }

    private fun postPromoStatus(
        payload: JSONObject,
        proToken: String,
        betaToken: String,
        baseUrls: List<String>,
    ): JSONObject {
        val path = "/api/pro/promo/status"
        val rawBody = payload.toString()
        val bodySha = sha256Hex(rawBody)
        val proInstallId = payload.optString("installId")
        val betaInstallId = payload.optString("betaInstallId")
        for (origin in baseUrls) {
            try {
                val builder = Request.Builder()
                    .url(origin.trimEnd('/') + path)
                    .post(rawBody.toRequestBody(JSON_MEDIA_TYPE))
                if (proToken.isNotBlank() && proInstallId.isNotBlank()) {
                    val proTs = System.currentTimeMillis()
                    val proNonce = UUID.randomUUID().toString().replace("-", "").take(20)
                    val proCanonical = "POST|$path|$proInstallId|$proTs|$proNonce|$bodySha"
                    builder
                        .header("X-Pro-Token", proToken)
                        .header("X-Pro-Timestamp", proTs.toString())
                        .header("X-Pro-Nonce", proNonce)
                        .header("X-Pro-Signature", store.signPopPayload(proCanonical))
                }
                if (betaToken.isNotBlank() && betaInstallId.isNotBlank()) {
                    val betaTs = System.currentTimeMillis()
                    val betaNonce = UUID.randomUUID().toString()
                    val betaCanonical = "POST|$path|$betaInstallId|$betaTs|$betaNonce|$bodySha"
                    builder
                        .header("X-Beta-Token", betaToken)
                        .header("X-Beta-Timestamp", betaTs.toString())
                        .header("X-Beta-Nonce", betaNonce)
                        .header("X-Beta-Signature", betaStore.signPopPayload(betaCanonical))
                }
                httpClient.newCall(builder.build()).execute().use { resp ->
                    val raw = resp.body?.string().orEmpty()
                    if (raw.isNotBlank()) return JSONObject(raw)
                }
            } catch (_: Throwable) {
                // try next mirror
            }
        }
        return JSONObject().put("ok", false).put("code", "network_error").put("message", "网络不可用，已保留当前本地音效")
    }

    private fun postUnsigned(path: String, bodyJson: String, baseUrls: List<String>): JSONObject {
        for (origin in baseUrls) {
            try {
                val req = Request.Builder()
                    .url(origin.trimEnd('/') + path)
                    .post(bodyJson.toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                httpClient.newCall(req).execute().use { resp ->
                    val raw = resp.body?.string().orEmpty()
                    if (raw.isNotBlank()) return JSONObject(raw)
                }
            } catch (_: Throwable) {
                // try next mirror
            }
        }
        return JSONObject().put("ok", false).put("code", "network_error").put("message", "网络不可用，已保留当前本地音效")
    }

    private fun postSigned(path: String, bodyObj: JSONObject, baseUrls: List<String>): JSONObject {
        val record = store.loadEntitlement()
        if (record.deviceToken.isBlank()) {
            return JSONObject().put("ok", false).put("code", "pro_device_not_bound").put("message", "当前设备尚未激活 Pro 卡密")
        }
        val installId = store.getOrCreateProInstallId()
        val rawBody = JSONObject(bodyObj.toString()).put("installId", installId).toString()
        val ts = System.currentTimeMillis()
        val nonce = UUID.randomUUID().toString().replace("-", "").take(20)
        val bodySha = sha256Hex(rawBody)
        val canonical = "POST|$path|$installId|$ts|$nonce|$bodySha"
        val sig = store.signPopPayload(canonical)

        for (origin in baseUrls) {
            try {
                val req = Request.Builder()
                    .url(origin.trimEnd('/') + path)
                    .header("X-Pro-Token", record.deviceToken)
                    .header("X-Pro-Timestamp", ts.toString())
                    .header("X-Pro-Nonce", nonce)
                    .header("X-Pro-Signature", sig)
                    .post(rawBody.toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                httpClient.newCall(req).execute().use { resp ->
                    val raw = resp.body?.string().orEmpty()
                    if (raw.isNotBlank()) return JSONObject(raw)
                }
            } catch (_: Throwable) {
                // try next mirror
            }
        }
        return JSONObject().put("ok", false).put("code", "network_error").put("message", "网络不可用，已保留当前本地音效")
    }

    private fun sha256Hex(value: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    companion object {
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}
