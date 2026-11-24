package io.github.huleixin.tingyu.pro

import android.content.Context
import android.os.Build
import io.github.huleixin.tingyu.BuildConfig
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

    suspend fun callProtectedAiTuner(
        payload: JSONObject,
        baseUrls: List<String> = UpdateTrustAnchors.betaBaseUrls(),
    ): JSONObject = withContext(Dispatchers.IO) {
        val res = postSigned("/api/ai/tuner", payload, baseUrls)
        if (res.optBoolean("ok", false) && res.has("remainingQuota")) {
            val existing = store.loadEntitlement()
            val nextCalls = res.optInt("remainingQuota", existing.aiCallsRemaining).coerceAtLeast(0)
            store.saveEntitlement(existing.copy(aiCallsRemaining = nextCalls, lastVerifiedAtMs = System.currentTimeMillis()))
        }
        res
    }

    private fun persistServerEntitlement(res: JSONObject) {
        val ent = res.optJSONObject("entitlement") ?: return
        val existing = store.loadEntitlement()
        val nextToken = res.optString("deviceToken", "").ifBlank { existing.deviceToken }
        store.saveEntitlement(
            ProEntitlementRecord(
                accountId = ent.optString("accountId", existing.accountId),
                deviceToken = nextToken,
                tier = ent.optString("tier", "free"),
                isPro = ent.optBoolean("isPro", false),
                isLifetime = ent.optBoolean("isLifetime", false),
                proExpiresAtMs = ent.optLong("proExpiresAt", 0L),
                aiCallsRemaining = ent.optInt("aiCallsRemaining", 0),
                aiTokensRemaining = ent.optInt("aiTokensRemaining", 0),
                maxDevices = ent.optInt("maxDevices", 2),
                isInternalTester = ent.optBoolean("isInternalTester", false),
                workshopAccess = ent.optBoolean("workshopAccess", false),
                lastVerifiedAtMs = System.currentTimeMillis(),
            ),
        )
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
