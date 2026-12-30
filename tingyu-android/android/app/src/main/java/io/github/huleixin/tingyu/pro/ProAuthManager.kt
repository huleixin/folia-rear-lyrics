package io.github.huleixin.tingyu.pro

import android.content.Context
import android.os.Build
import io.github.huleixin.tingyu.BuildConfig
import io.github.huleixin.tingyu.update.BetaAuthStore
import io.github.huleixin.tingyu.update.BetaAuthManager
import io.github.huleixin.tingyu.update.UpdateApi
import io.github.huleixin.tingyu.update.UpdateTrustAnchors
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.UUID
import java.util.Locale
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.atomic.AtomicLong

// android/app/src/main/java/io/github/huleixin/tingyu/pro/ProAuthManager.kt
// 听屿音效 Pro 权益与云端 AI 签名管理器：卡密兑换、换机恢复、设备解绑、状态刷新与受保护豆包 AI 调用。

class ProAuthManager(
    context: Context,
    private val httpClient: OkHttpClient = UpdateApi.defaultHttpClient(),
    private val betaStore: BetaAuthStore = BetaAuthStore(context),
    private val entitlementOrigins: List<String> =
        if (BetaShop.enabled) listOf(BetaShop.origin) else UpdateTrustAnchors.betaBaseUrls(),
    private val bindingScopeProvider: (Context, ProAuthStore) -> String? = { ctx, authStore ->
        if (authStore.hasKeystoreDeviceKey()) DeviceScope.read(ctx) else null
    },
) {
    private val appContext = context.applicationContext
    private val store = ProAuthStore(context)
    private val betaAi by lazy { BetaAuthManager(context.applicationContext, httpClient) }
    private val bindingHttpClient by lazy { httpClient.newBuilder().followRedirects(false).followSslRedirects(false).callTimeout(6, java.util.concurrent.TimeUnit.SECONDS).build() }
    private val shopHttpClient by lazy { httpClient.newBuilder().followRedirects(false).followSslRedirects(false).build() }
    private val paletteRequests by lazy {
        context.applicationContext.getSharedPreferences("tingyu_palette_requests" + BetaShop.storageSuffix, Context.MODE_PRIVATE)
    }
    private val redemptionRequests by lazy {
        context.applicationContext.getSharedPreferences("tingyu_redemption_requests" + BetaShop.storageSuffix, Context.MODE_PRIVATE)
    }

    private val catalogCache by lazy {
        context.applicationContext.getSharedPreferences("tingyu_pro_catalog" + BetaShop.storageSuffix, Context.MODE_PRIVATE)
    }

    fun cachedProducts(): JSONObject? = catalogCache.getString("catalog", null)?.let {
        runCatching { JSONObject(it) }.getOrNull()
    }

    fun hasFreshCachedProducts(now: Long = System.currentTimeMillis()): Boolean =
        now - catalogCache.getLong("catalogVerifiedAt", 0L) in 0L until 5L * 60 * 1000 &&
            cachedProducts() != null

    suspend fun readProducts(): JSONObject? = withContext(Dispatchers.IO) {
        for (origin in entitlementOrigins) {
            try {
                val (_, json) = executeJsonRequest(Request.Builder().url(origin.trimEnd('/') + "/api/pro/products").get().build())
                if ((json?.optJSONArray("products")?.length() ?: 0) > 0) {
                    catalogCache.edit().putString("catalog", json.toString())
                        .putLong("catalogVerifiedAt", System.currentTimeMillis()).apply()
                    return@withContext json
                }
            } catch (cancelled: kotlinx.coroutines.CancellationException) { throw cancelled }
              catch (_: Exception) { /* Try the existing backup endpoint. */ }
        }
        null
    }

    fun getEntitlementSnapshot(): ProEntitlementRecord =
        store.loadEntitlement().also { publishEntitlement(it) }

    suspend fun loadInitialAuthoritativeState(): Pair<ProEntitlementRecord, SharedAiQuotaSnapshot> =
        withContext(Dispatchers.IO) {
            sharedAiLock.withLock {
                if (redemptionRequests.all.isEmpty() && store.beginAutomaticRestore()) {
                    val restored=restoreBoundDeviceLocked()
                    store.markAutomaticRestoreOutcome(restored.optString("code")=="network_error")
                }
                val ent = store.loadEntitlement()
                publishEntitlement(ent)
                val snapshot = hydrateQuotaStateLocked(ent)
                ent to snapshot
            }
        }

    fun getCurrentSharedAiSnapshotSync(): SharedAiQuotaSnapshot = synchronized(quotaStateGuard) {
        val existing = sharedAiStateFlow.value
        val ent = store.loadEntitlement()
        val beta = betaStore.loadAuthorization()?.takeIf { it.isCurrentlyValid() }
        val actorKey = resolveActorKey(ent, beta)
        if (existing.revision > 0L && existing.actorKey == actorKey) {
            existing
        } else {
            buildHydratedSnapshot(ent, beta, actorKey)
        }
    }

    private fun Request.Builder.selectEntitlementsVersion(origin: String): Request.Builder {
        if (!BetaShop.enabled && betaStore.loadAuthorization()?.isCurrentlyValid() == true) addEntitlementVersionOverride(origin)
        return this
    }

    suspend fun redeemCard(
        code: String,
        baseUrls: List<String> = entitlementOrigins,
        enableDeviceBinding: Boolean = store.deviceBindingRequested(),
    ): JSONObject = withContext(Dispatchers.IO) {
        sharedAiLock.withLock {
            val normalized = code.uppercase(Locale.ROOT).filter { it in 'A'..'Z' || it in '0'..'9' }
            if (normalized.length !in 12..32) {
                return@withLock JSONObject().put("ok", false).put("code", "card_invalid").put("message", "请输入有效的卡密")
            }
            val fingerprint = sha256Hex(normalized)
            val requestId = redemptionRequests.getString(fingerprint, null) ?: UUID.randomUUID().toString().also {
                if (!redemptionRequests.edit().putString(fingerprint, it).commit()) {
                    return@withLock JSONObject().put("ok", false).put("message", "暂时无法保存兑换请求，请重试")
                }
            }
            val installId = store.getOrCreateProInstallId().lowercase(Locale.ROOT)
            val payload = JSONObject().apply {
                put("code", normalized)
                put("installId", installId)
                put("publicKeySpki", store.getOrCreateDevicePublicKeySpki())
                put("deviceModel", Build.MODEL ?: "Android")
                put("appVersionName", BuildConfig.VERSION_NAME)
                put("appVersionCode", BuildConfig.VERSION_CODE)
                put("redeemRequestId", requestId)
                put("redeemProof", store.signPopPayload("redeem|$installId|$normalized|$requestId"))
            }
            val res = postUnsigned("/api/pro/redemptions/redeem", payload.toString(), baseUrls)
            if (res.optBoolean("ok", false)) {
                val epoch = authEpoch.incrementAndGet()
                persistServerEntitlement(res)
                if (enableDeviceBinding && !store.loadEntitlement().deviceBindingEnabled) {
                    store.requestDeviceBinding(true)
                    val binding = enrollDeviceBindingLocked(baseUrls)
                    res.put("deviceBindingEnabled", binding.optBoolean("ok"))
                    res.put("entitlement",store.loadEntitlement().toJson())
                } else if (!store.loadEntitlement().deviceBindingEnabled) store.requestDeviceBinding(false)
                inheritBetaRearQuality(res, baseUrls)
                fetchSharedAiStatusLocked(baseUrls, epoch, invalidateCacheOnError = true)
            }
            if (res.optBoolean("ok") || res.optString("code") in finalRedemptionCodes) {
                redemptionRequests.edit().remove(fingerprint).apply()
            }
            if (res.optString("code") == "recovery_proof_required") res.put("message", recoveryErrorMessage("recovery_proof_required"))
            if (res.optString("code") == "network_error") {
                res.put("message", "网络异常，重试将继续同一次兑换")
            }
            res
        }
    }

    /** Enrollment requires existing valid PoP and explicit informed action in the entitlement UI. */
    suspend fun enableDeviceBinding(): JSONObject = withContext(Dispatchers.IO) {
        sharedAiLock.withLock {
            store.requestDeviceBinding(true)
            enrollDeviceBindingLocked(entitlementOrigins)
        }
    }

    private fun canEnroll(current: ProEntitlementRecord): Boolean = current.deviceToken.isNotBlank() &&
        !current.convenienceRestored && (current.deviceBindingEligible ?:
        (!current.isInternalTester && (current.hasUnifiedPro() || current.effectiveEntitlementSource()=="paid_pro" ||
         current.isCurrentlyHifiPro() || current.hasRearQuality())))

    private fun enrollDeviceBindingLocked(baseUrls: List<String>): JSONObject {
        val current = store.loadEntitlement()
        if (!canEnroll(current)) return recoveryFailure("device_restore_unavailable")
        store.markBindingAttempt(System.currentTimeMillis())
        val digest = bindingScopeProvider(appContext, store) ?: return recoveryFailure("device_restore_unsupported")
        val r = postSigned("/api/pro/device-binding/enroll", JSONObject().put("deviceScopeHash",digest).put("consent",true).put("product","tingyu_android").put("legacySeedSupported",true),baseUrls)
        if (r.optBoolean("ok") && r.optBoolean("bindingEnabled")) {
            val nextRevision = r.optLong("recoveryRevision").takeIf { it > 0L } ?: current.recoveryRevision
            val next = current.copy(deviceBindingEnabled = true, recoveryRevision = nextRevision)
            store.saveEntitlement(next, legacySeed = r.optBoolean("recoveryRevisionLegacySeed"))
            publishEntitlement(next)
        }
        return r
    }

    suspend fun disableDeviceBinding(): JSONObject = withContext(Dispatchers.IO) {
        sharedAiLock.withLock {
            val r = postSigned("/api/pro/device-binding/disable",JSONObject(),entitlementOrigins)
            if (r.optBoolean("ok")) {
                store.requestDeviceBinding(false)
                val next=store.loadEntitlement().copy(deviceBindingEnabled=false)
                store.saveEntitlement(next); publishEntitlement(next)
            }
            r
        }
    }

    /** No card/passphrase required, but only an already enrolled same-device slot is eligible. */
    suspend fun restoreBoundDevice(): JSONObject = withContext(Dispatchers.IO) {
        sharedAiLock.withLock { restoreBoundDeviceLocked() }
    }

    suspend fun retryAutomaticRestoreIfNeeded(): Unit = withContext(Dispatchers.IO) {
        sharedAiLock.withLock {
            if (store.isAutomaticRestorePending() && redemptionRequests.all.isEmpty() && store.beginAutomaticRestore()) {
                val result=restoreBoundDeviceLocked()
                store.markAutomaticRestoreOutcome(result.optString("code")=="network_error")
            }
        }
    }

    private suspend fun restoreBoundDeviceLocked(): JSONObject {
            if (store.loadEntitlement().deviceToken.isNotBlank()) return recoveryFailure("device_restore_unavailable")
            val digest=DeviceScope.read(appContext) ?: return recoveryFailure("device_restore_unsupported")
            val (installId,requestId)=store.prepareDeviceRestore() ?: return recoveryFailure("local_storage_error")
            val ts=System.currentTimeMillis()
            val publicKey=runCatching { store.getOrCreateDevicePublicKeySpki(requireKeystore=true) }.getOrNull()
                ?: return recoveryFailure("device_restore_unsupported")
            val proof=runCatching { store.signPopPayload("mobile-device-restore|$digest|$installId|$requestId|$ts",requireKeystore=true) }.getOrNull()
                ?: return recoveryFailure("device_restore_unsupported")
            val payload=JSONObject().put("product","tingyu_android").put("deviceScopeHash",digest)
                .put("installId",installId).put("requestId",requestId).put("timestamp",ts)
                .put("publicKeySpki",publicKey).put("proof",proof)
            val reply=postUnsigned("/api/pro/device-binding/restore",payload.toString(),entitlementOrigins)
            if (reply.optBoolean("ok") && reply.optString("deviceToken").isNotBlank() &&
                !reply.optJSONObject("entitlement")?.optString("accountId").isNullOrBlank()) {
                val epoch=authEpoch.incrementAndGet()
                persistServerEntitlement(reply)
                store.finishDeviceRestore()
                fetchSharedAiStatusLocked(entitlementOrigins,epoch,invalidateCacheOnError=true)
            } else if (reply.optBoolean("ok")) return recoveryFailure("recovery_response_invalid")
            return reply
    }

    internal suspend fun listRedemptions(beforeAt: Long = 0, beforeId: String = ""): JSONObject = withContext(Dispatchers.IO) {
        val payload = JSONObject().apply {
            if (beforeAt > 0L) put("beforeAt", beforeAt).put("beforeId", beforeId)
        }
        postSigned("/api/pro/redemptions", payload, entitlementOrigins)
    }

    suspend fun recoverAccount(
        recoveryCode: String,
        baseUrls: List<String> = entitlementOrigins,
    ): JSONObject = withContext(Dispatchers.IO) {
        val trimmed = recoveryCode.trim()
        val normalized = canonicalRecoveryInput(trimmed)
        if (normalized.length !in 10..64 || trimmed.length > 128) {
            return@withContext recoveryFailure("invalid_recovery_input")
        }
        sharedAiLock.withLock {
            val fingerprint = sha256Hex(normalized)
            val retryKey = "recover_" + fingerprint
            val requestId = redemptionRequests.getString(retryKey, null) ?: UUID.randomUUID().toString().also {
                if (!redemptionRequests.edit().putString(retryKey, it).commit()) {
                    return@withLock recoveryFailure("local_storage_error")
                }
            }
            val installId = store.getOrCreateProInstallId().lowercase(Locale.ROOT)
            val payload = JSONObject().apply {
                put("recoveryCode", trimmed)
                put("installId", installId)
                put("publicKeySpki", store.getOrCreateDevicePublicKeySpki())
                put("deviceModel", Build.MODEL ?: "Android")
                put("appVersionName", BuildConfig.VERSION_NAME)
                put("appVersionCode", BuildConfig.VERSION_CODE)
                put("recoverRequestId", requestId)
                put("recoverProof", store.signPopPayload("recover|$installId|$normalized|$requestId"))
            }
            val res = postUnsigned("/api/pro/recover", payload.toString(), baseUrls)
            if (res.optBoolean("ok", false)) {
                if (res.optJSONObject("entitlement")?.optString("accountId").isNullOrBlank() || res.optString("deviceToken").isBlank()) {
                    return@withLock recoveryFailure("recovery_response_invalid")
                }
                val epoch = authEpoch.incrementAndGet()
                persistServerEntitlement(res)
                if (store.deviceBindingRequested()) enrollDeviceBindingLocked(baseUrls)
                inheritBetaRearQuality(res, baseUrls)
                fetchSharedAiStatusLocked(baseUrls, epoch, invalidateCacheOnError = true)
                // Keep retry identity if local secure persistence failed after the server issued a replacement.
                if (!res.has("recoveryCode") || res.optBoolean("recoverySavedLocally")) {
                    redemptionRequests.edit().remove(retryKey).apply()
                }
            } else {
                if (res.optString("code") in recoveryTerminalCodes) redemptionRequests.edit().remove(retryKey).apply()
                res.put("message", recoveryErrorMessage(res.optString("code")))
            }
            res
        }
    }

    suspend fun refreshStatus(
        baseUrls: List<String> = entitlementOrigins,
        force: Boolean = true,
    ): JSONObject = withContext(Dispatchers.IO) {
        sharedAiLock.withLock {
            val current = store.loadEntitlement()
            val now = System.currentTimeMillis()
            val grant = current.unifiedProGrant
            if (!force && current.deviceToken.isNotBlank() && grant != null &&
                !((current.deviceBindingEligible == null || canEnroll(current)) && !current.deviceBindingEnabled && !current.convenienceRestored && store.shouldAttemptBinding(now)) &&
                grant.fresh(now) && now - grant.verifiedAtMs < 5L * 60 * 1000) {
                publishEntitlement(current)
                return@withLock JSONObject().put("ok", true).put("entitlement", current.toJson())
            }
            val owner = Triple(current.accountId, current.deviceToken, baseUrls.joinToString("|"))
            if (!force && lastStatusAttemptOwner == owner && now - lastStatusAttemptAtMs in 0L until 30_000L) {
                return@withLock JSONObject().put("ok", false).put("code", "status_refresh_recent")
            }
            lastStatusAttemptOwner = owner
            lastStatusAttemptAtMs = now
            val res = postSigned("/api/pro/status", JSONObject().put("legacySeedSupported",true), baseUrls)
            if (res.optBoolean("ok", false)) {
                persistServerEntitlement(res)
                if (store.shouldAttemptBinding(now, force) && canEnroll(store.loadEntitlement()) && !store.loadEntitlement().deviceBindingEnabled) {
                    val enrollment = enrollDeviceBindingLocked(baseUrls)
                    if (enrollment.optBoolean("ok") && enrollment.optBoolean("bindingEnabled")) {
                        res.put("bindingEnabled", true)
                        res.put("recoveryRevision", store.loadEntitlement().recoveryRevision)
                        res.put("recoveryRevisionLegacySeed", enrollment.optBoolean("recoveryRevisionLegacySeed"))
                    }
                }
                inheritBetaRearQuality(res, baseUrls)
                reconcileQuotaWithEntitlementLocked(store.loadEntitlement())
                res.put("entitlement",store.loadEntitlement().toJson())
            } else if (res.optString("code") in setOf("device_revoked", "pro_device_revoked", "pro_device_unbound", "pro_device_not_bound", "pro_token_invalid", "pro_account_inactive") &&
                current.deviceToken.isNotBlank()) {
                authEpoch.incrementAndGet()
                store.clearDeviceBinding()
                store.clearSharedAiQuota()
                publishEntitlement(ProEntitlementRecord())
            }
            res
        }
    }

    suspend fun unbindCurrentDevice(
        baseUrls: List<String> = entitlementOrigins,
        expectedRecoveryRevision: Long? = null,
    ): JSONObject = withContext(Dispatchers.IO) {
        sharedAiLock.withLock {
            val payload = JSONObject()
            val revision = expectedRecoveryRevision ?: store.loadEntitlement().recoveryRevision
            if (revision > 0L) payload.put("expectedRecoveryRevision", revision)
            val res = postSigned("/api/pro/unbind", payload, baseUrls)
            if (res.optBoolean("ok", false)) {
                val epoch = authEpoch.incrementAndGet()
                store.clearDeviceBinding()
                store.clearSharedAiQuota()
                publishEntitlement(ProEntitlementRecord())
                val beta = betaStore.loadAuthorization()?.takeIf { it.isCurrentlyValid() }
                if (beta != null) {
                    fetchSharedAiStatusLocked(baseUrls, epoch, invalidateCacheOnError = true)
                } else {
                    publishQuotaSnapshot(
                        SharedAiQuotaSnapshot(
                            actorKey = "",
                            status = SharedAiQuotaStatus.UNAVAILABLE,
                            availableQuota = 0,
                            accountTotalQuota = 0,
                            entitled = false,
                            remoteEnabled = false,
                            verifiedAtMs = System.currentTimeMillis(),
                            revision = quotaRevision.incrementAndGet(),
                        ),
                        persist = false,
                    )
                }
            }
            res
        }
    }

    suspend fun resetRecoveryCode(
        baseUrls: List<String> = entitlementOrigins,
    ): JSONObject = withContext(Dispatchers.IO) {
        sharedAiLock.withLock {
            val res = postSigned("/api/pro/reset-recovery", JSONObject(), baseUrls)
            if (res.optBoolean("ok")) {
                val issued = res.optString("recoveryCode")
                if (issued.isBlank()) return@withLock recoveryFailure("recovery_response_invalid")
                val existing = store.loadEntitlement()
                val updated = existing.copy(recoveryRevision = res.optLong("recoveryRevision", 0L), deviceBindingEnabled = false)
                res.put("recoverySavedLocally", store.saveEntitlement(updated, issued))
                publishEntitlement(updated)
            } else res.put("message", recoveryErrorMessage(res.optString("code")))
            res
        }
    }

    suspend fun getPromoStatus(
        baseUrls: List<String> = entitlementOrigins,
    ): JSONObject = withContext(Dispatchers.IO) {
        sharedAiLock.withLock {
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
                reconcileQuotaWithEntitlementLocked(store.loadEntitlement())
            }
            res
        }
    }

    suspend fun claimPromoCampaign(
        campaignId: String = "",
        baseUrls: List<String> = entitlementOrigins,
    ): JSONObject = withContext(Dispatchers.IO) {
        sharedAiLock.withLock {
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
                val epoch = authEpoch.incrementAndGet()
                persistServerEntitlement(res)
                inheritBetaRearQuality(res, baseUrls)
                fetchSharedAiStatusLocked(baseUrls, epoch, invalidateCacheOnError = true)
            }
            res
        }
    }

    suspend fun callProtectedAiTuner(
        payload: JSONObject,
        baseUrls: List<String> = entitlementOrigins,
    ): JSONObject = callSharedAi("/api/ai/tuner", payload, baseUrls)

    internal fun hasPendingPaletteRequest(prompt: String): Boolean =
        prompt.isNotBlank() && pendingPaletteKey(paletteRequestSlot(prompt)) != null

    internal suspend fun generateThemePalettes(prompt: String): JSONObject = withContext(Dispatchers.IO) {
        paletteRequestLock.withLock {
            val slot = paletteRequestSlot(prompt)
            val key = pendingPaletteKey(slot) ?: UUID.randomUUID().toString().also { next ->
                val now = System.currentTimeMillis()
                val editor = paletteRequests.edit()
                paletteRequests.all.forEach { (name, value) ->
                    val created = (value as? String)?.substringBefore(':')?.toLongOrNull()
                    if (created == null || now - created >= PALETTE_RETRY_TTL_MS) editor.remove(name)
                }
                if (!editor.putString(slot, "$now:$next").commit()) {
                    return@withLock JSONObject().put("ok", false).put("message", "暂时无法保留配色请求，请重试。")
                }
            }
            val reply = callSharedAi("/api/ai/palette", JSONObject().put("prompt", prompt).put("idempotencyKey", key))
            if (reply.optBoolean("ok") || reply.optString("code") !in paletteRetryCodes) {
                paletteRequests.edit().remove(slot).commit()
            }
            reply
        }
    }

    private fun paletteRequestSlot(prompt: String): String {
        val entitlement = store.loadEntitlement()
        val actor = if (entitlement.deviceToken.isNotBlank()) "pro:${entitlement.accountId}"
            else "beta:${betaStore.loadAuthorization()?.deviceId.orEmpty()}"
        return sha256Hex("$actor\n${prompt.trim()}")
    }

    private fun pendingPaletteKey(slot: String): String? {
        val record = paletteRequests.getString(slot, null) ?: return null
        val created = record.substringBefore(':').toLongOrNull() ?: return null
        return record.substringAfter(':').takeIf { System.currentTimeMillis() - created < PALETTE_RETRY_TTL_MS }
    }

    private suspend fun callSharedAi(
        path: String,
        payload: JSONObject,
        baseUrls: List<String> = entitlementOrigins,
    ): JSONObject = withContext(Dispatchers.IO) {
        if (BetaShop.enabled) return@withContext JSONObject().put("ok", false)
            .put("code", "beta_shop_ai_disabled").put("message", "画质购买内测环境暂不调用云端 AI")
        sharedAiLock.withLock {
            val existing = store.loadEntitlement()
            val beta = betaStore.loadAuthorization()?.takeIf { it.isCurrentlyValid() }
            val actorKey = resolveActorKey(existing, beta)
            val prevSnapshot = currentSnapshotForActorLocked(existing, beta, actorKey)
            val res = if (existing.deviceToken.isNotBlank()) postSigned(path, payload, baseUrls)
                else betaAi.callSharedAi(path, payload, baseUrls)
            if (res.optBoolean("ok", false) && (res.has("remainingQuota") || res.has("availableQuota"))) {
                authEpoch.incrementAndGet()
                val now = System.currentTimeMillis()
                val accountTotal = if (existing.deviceToken.isNotBlank()) {
                    res.optInt("remainingQuota", existing.aiCallsRemaining).coerceAtLeast(0)
                } else {
                    res.optInt("availableQuota", res.optInt("remainingQuota", 0)).coerceAtLeast(0)
                }
                val available = if (res.has("availableQuota")) {
                    res.optInt("availableQuota").coerceAtLeast(0)
                } else if (existing.deviceToken.isNotBlank() && prevSnapshot.availableQuota != null) {
                    minOf(accountTotal, (prevSnapshot.availableQuota - 1).coerceAtLeast(0))
                } else {
                    accountTotal
                }
                val updated = if (existing.deviceToken.isNotBlank()) {
                    if (existing.entitlementSource == "promo_trial") {
                        existing.copy(
                            aiCallsRemaining = accountTotal,
                            promoAiCallsRemaining = accountTotal,
                            lastVerifiedAtMs = now,
                        )
                    } else {
                        existing.copy(aiCallsRemaining = accountTotal, lastVerifiedAtMs = now)
                    }
                } else {
                    existing
                }
                if (existing.deviceToken.isNotBlank()) {
                    store.saveEntitlement(updated)
                    entitlementStateFlow.value = updated
                }
                val nextDaily = if (res.has("remainingDailyQuota")) {
                    res.optInt("remainingDailyQuota").coerceAtLeast(0)
                } else {
                    prevSnapshot.dailyRemaining?.let { (it - 1).coerceAtLeast(0) }
                }
                val nextMonthly = if (res.has("remainingMonthlyQuota")) {
                    res.optInt("remainingMonthlyQuota").coerceAtLeast(0)
                } else {
                    prevSnapshot.monthlyRemaining?.let { (it - 1).coerceAtLeast(0) }
                }
                publishQuotaSnapshot(
                    SharedAiQuotaSnapshot(
                        actorKey = actorKey,
                        status = SharedAiQuotaStatus.READY,
                        availableQuota = available,
                        accountTotalQuota = accountTotal,
                        promoRemaining = if (existing.deviceToken.isNotBlank()) updated.effectivePromoCallsRemaining(now) else 0,
                        promoExpiresAtMs = if (existing.deviceToken.isNotBlank()) updated.promoExpiresAtMs else 0L,
                        dailyRemaining = nextDaily,
                        monthlyRemaining = nextMonthly,
                        entitled = true,
                        remoteEnabled = true,
                        paletteSupported = true,
                        entitlementSource = prevSnapshot.entitlementSource.ifBlank {
                            if (existing.deviceToken.isNotBlank()) updated.effectiveEntitlementSource(now) else "internal_test"
                        },
                        verifiedAtMs = now,
                        syncError = "",
                        revision = quotaRevision.incrementAndGet(),
                    ),
                    persist = actorKey.isNotBlank(),
                )
            }
            res
        }
    }

    suspend fun sharedAiStatus(baseUrls: List<String> = entitlementOrigins): JSONObject {
        val requestKey = baseUrls.joinToString("|")
        var existingWait: CompletableDeferred<JSONObject>? = null
        var ownedDeferred: CompletableDeferred<JSONObject>? = null
        val startEpoch = authEpoch.get()
        synchronized(inFlightGuard) {
            val active = inFlightStatus
            if (active != null && active.epoch == startEpoch && active.urlsKey == requestKey && !active.deferred.isCompleted) {
                existingWait = active.deferred
            } else {
                ownedDeferred = CompletableDeferred()
                inFlightStatus = InFlightStatus(startEpoch, requestKey, ownedDeferred!!)
            }
        }
        existingWait?.let { return it.await() }
        val deferred = ownedDeferred!!
        return try {
            val result = withContext(Dispatchers.IO) {
                sharedAiLock.withLock {
                    fetchSharedAiStatusLocked(baseUrls, authEpoch.get(), invalidateCacheOnError = false)
                }
            }
            deferred.complete(result)
            result
        } catch (_: Throwable) {
            val fallback = JSONObject().put("ok", false).put("code", "network_error").put("message", "网络异常，暂无法确认可用次数")
            deferred.complete(fallback)
            fallback
        } finally {
            synchronized(inFlightGuard) {
                if (inFlightStatus?.deferred === deferred) inFlightStatus = null
            }
        }
    }

    private suspend fun fetchSharedAiStatusLocked(
        baseUrls: List<String>,
        expectedEpoch: Long,
        invalidateCacheOnError: Boolean,
    ): JSONObject {
        val now = System.currentTimeMillis()
        val existing = store.loadEntitlement()
        entitlementStateFlow.value = existing
        val beta = betaStore.loadAuthorization()?.takeIf { it.isCurrentlyValid(now) }
        val actorKey = resolveActorKey(existing, beta)
        val prev = currentSnapshotForActorLocked(existing, beta, actorKey)

        if (actorKey.isBlank()) {
            val emptySnap = SharedAiQuotaSnapshot(
                actorKey = "",
                status = SharedAiQuotaStatus.UNAVAILABLE,
                availableQuota = 0,
                accountTotalQuota = 0,
                entitled = false,
                remoteEnabled = false,
                verifiedAtMs = now,
                revision = quotaRevision.incrementAndGet(),
            )
            publishQuotaSnapshot(emptySnap, persist = false)
            return JSONObject().put("ok", true)
                .put("entitled", false)
                .put("remoteEnabled", false)
                .put("paletteSupported", true)
                .put("availableQuota", 0)
                .put("remainingQuota", 0)
                .put("accountTotalQuota", 0)
                .put("hasConfirmedQuota", false)
                .put("status", emptySnap.status.name.lowercase(Locale.ROOT))
        }

        val res = if (existing.deviceToken.isNotBlank()) {
            postSigned("/api/ai/tuner/status", JSONObject(), baseUrls)
        } else if (BetaShop.enabled) {
            JSONObject().put("ok", true).put("entitled", false).put("remoteEnabled", false)
                .put("availableQuota", 0).put("remainingQuota", 0)
        } else {
            betaAi.callSharedAi("/api/ai/tuner/status", JSONObject(), baseUrls)
        }

        // Discard stale response if an account/quota mutation happened after this request started.
        if (authEpoch.get() != expectedEpoch) {
            return sharedAiStateFlow.value.toJson().put("ok", false).put("code", "stale_epoch_discarded")
        }

        if (res.optBoolean("ok", false)) {
            val entitled = res.optBoolean("entitled", false)
            val remoteEnabled = res.optBoolean("remoteEnabled", false)
            val paletteSupported = res.optBoolean("paletteSupported", true)
            val accountTotal = when {
                res.has("accountAiCallsRemaining") -> res.optInt("accountAiCallsRemaining").coerceAtLeast(0)
                existing.deviceToken.isNotBlank() -> existing.effectiveAiCallsRemaining(now)
                else -> res.optInt("remainingQuota", 0).coerceAtLeast(0)
            }
            val rawAvailable = when {
                res.has("availableQuota") -> res.optInt("availableQuota").coerceAtLeast(0)
                res.has("remainingQuota") -> res.optInt("remainingQuota").coerceAtLeast(0)
                res.has("remainingDailyQuota") && res.has("remainingMonthlyQuota") -> minOf(
                    res.optInt("remainingDailyQuota").coerceAtLeast(0),
                    res.optInt("remainingMonthlyQuota").coerceAtLeast(0),
                    if (existing.deviceToken.isNotBlank()) accountTotal else Int.MAX_VALUE,
                )
                else -> null
            }
            val effectiveAvailable = if (!entitled || !remoteEnabled) 0 else rawAvailable
            if (!res.has("remainingQuota") && effectiveAvailable != null) {
                res.put("remainingQuota", effectiveAvailable)
            }
            if (effectiveAvailable != null) {
                res.put("availableQuota", effectiveAvailable)
            }
            val promoCalls = when {
                res.has("promoAiCallsRemaining") -> res.optInt("promoAiCallsRemaining").coerceAtLeast(0)
                existing.deviceToken.isNotBlank() -> existing.effectivePromoCallsRemaining(now)
                else -> 0
            }
            val nextStatus = when {
                !entitled || !remoteEnabled -> SharedAiQuotaStatus.UNAVAILABLE
                effectiveAvailable != null -> SharedAiQuotaStatus.READY
                else -> SharedAiQuotaStatus.UNCONFIRMED
            }
            val nextSnap = SharedAiQuotaSnapshot(
                actorKey = actorKey,
                status = nextStatus,
                availableQuota = effectiveAvailable,
                accountTotalQuota = accountTotal,
                promoRemaining = promoCalls,
                promoExpiresAtMs = existing.promoExpiresAtMs,
                dailyRemaining = if (res.has("remainingDailyQuota")) res.optInt("remainingDailyQuota").coerceAtLeast(0) else null,
                monthlyRemaining = if (res.has("remainingMonthlyQuota")) res.optInt("remainingMonthlyQuota").coerceAtLeast(0) else null,
                entitled = entitled,
                remoteEnabled = remoteEnabled,
                paletteSupported = paletteSupported,
                entitlementSource = res.optString("entitlementSource", existing.effectiveEntitlementSource(now)),
                verifiedAtMs = now,
                syncError = "",
                revision = quotaRevision.incrementAndGet(),
            )
            publishQuotaSnapshot(nextSnap, persist = true)
            res.put("status", nextSnap.status.name.lowercase(Locale.ROOT))
            res.put("hasConfirmedQuota", nextSnap.hasConfirmedQuota)
            res.put("accountTotalQuota", accountTotal)
            return res
        }

        val errCode = res.optString("code", "network_error")
        val errMsg = res.optString("message", "").ifBlank { "网络异常，暂无法同步最新额度" }
        val unauthorized = errCode == "unauthorized" || errCode == "pro_device_not_bound" || errCode == "device_revoked"
        if (unauthorized) {
            val unavail = SharedAiQuotaSnapshot(
                actorKey = actorKey,
                status = SharedAiQuotaStatus.UNAVAILABLE,
                availableQuota = 0,
                accountTotalQuota = 0,
                entitled = false,
                remoteEnabled = false,
                verifiedAtMs = now,
                syncError = errMsg,
                revision = quotaRevision.incrementAndGet(),
            )
            store.clearSharedAiQuota()
            publishQuotaSnapshot(unavail, persist = false)
            return res
        }

        val canKeepCache = !invalidateCacheOnError && prev.actorKey == actorKey && prev.availableQuota != null &&
            (prev.status == SharedAiQuotaStatus.READY || prev.status == SharedAiQuotaStatus.STALE_SYNC_ERROR)
        val fallbackSnap = if (canKeepCache) {
            prev.copy(
                accountTotalQuota = if (existing.deviceToken.isNotBlank()) existing.effectiveAiCallsRemaining(now) else prev.accountTotalQuota,
                status = SharedAiQuotaStatus.STALE_SYNC_ERROR,
                syncError = errMsg,
                revision = quotaRevision.incrementAndGet(),
            )
        } else {
            if (invalidateCacheOnError) store.clearSharedAiQuota()
            SharedAiQuotaSnapshot(
                actorKey = actorKey,
                status = SharedAiQuotaStatus.UNCONFIRMED,
                availableQuota = null,
                accountTotalQuota = if (existing.deviceToken.isNotBlank()) existing.effectiveAiCallsRemaining(now) else 0,
                promoRemaining = if (existing.deviceToken.isNotBlank()) existing.effectivePromoCallsRemaining(now) else 0,
                promoExpiresAtMs = existing.promoExpiresAtMs,
                entitled = existing.isCurrentlyPro(now) || existing.isInternalTester || beta != null,
                remoteEnabled = true,
                entitlementSource = existing.effectiveEntitlementSource(now),
                verifiedAtMs = 0L,
                syncError = errMsg,
                revision = quotaRevision.incrementAndGet(),
            )
        }
        publishQuotaSnapshot(fallbackSnap, persist = false)
        if (fallbackSnap.hasConfirmedQuota && fallbackSnap.availableQuota != null) {
            res.put("hasCachedQuota", true)
            res.put("cachedAvailableQuota", fallbackSnap.availableQuota)
            res.put("cachedAccountTotalQuota", fallbackSnap.accountTotalQuota)
            res.put("cachedVerifiedAt", fallbackSnap.verifiedAtMs)
        }
        res.put("status", fallbackSnap.status.name.lowercase(Locale.ROOT))
        return res
    }

    private fun resolveActorKey(ent: ProEntitlementRecord, beta: io.github.huleixin.tingyu.update.BetaAuthorizationRecord?): String {
        if (ent.deviceToken.isNotBlank()) {
            return if (ent.accountId.isNotBlank()) "pro:${ent.accountId}" else "pro:install:${store.getOrCreateProInstallId()}"
        }
        if (beta != null && beta.isCurrentlyValid()) {
            return "beta:${beta.deviceId}"
        }
        return ""
    }

    private fun hydrateQuotaStateLocked(ent: ProEntitlementRecord): SharedAiQuotaSnapshot {
        val beta = betaStore.loadAuthorization()?.takeIf { it.isCurrentlyValid() }
        val actorKey = resolveActorKey(ent, beta)
        val snap = buildHydratedSnapshot(ent, beta, actorKey)
        publishQuotaSnapshot(snap, persist = false)
        return snap
    }

    private fun buildHydratedSnapshot(
        ent: ProEntitlementRecord,
        beta: io.github.huleixin.tingyu.update.BetaAuthorizationRecord?,
        actorKey: String,
    ): SharedAiQuotaSnapshot {
        val now = System.currentTimeMillis()
        if (actorKey.isBlank()) {
            return SharedAiQuotaSnapshot(
                actorKey = "",
                status = SharedAiQuotaStatus.UNAVAILABLE,
                availableQuota = 0,
                accountTotalQuota = 0,
                entitled = false,
                remoteEnabled = false,
                verifiedAtMs = 0L,
                revision = quotaRevision.incrementAndGet(),
            )
        }
        val persisted = store.loadSharedAiQuota()?.takeIf { it.actorKey == actorKey }
        val accountTotal = if (ent.deviceToken.isNotBlank()) ent.effectiveAiCallsRemaining(now) else (persisted?.accountTotalQuota ?: 0)
        return if (persisted != null && persisted.availableQuota != null &&
            (persisted.status == SharedAiQuotaStatus.READY || persisted.status == SharedAiQuotaStatus.UNAVAILABLE)
        ) {
            val cappedAvailable = if (ent.deviceToken.isNotBlank() && persisted.status == SharedAiQuotaStatus.READY) {
                minOf(persisted.availableQuota, accountTotal)
            } else {
                persisted.availableQuota
            }
            persisted.copy(
                availableQuota = cappedAvailable,
                accountTotalQuota = accountTotal,
                promoRemaining = if (ent.deviceToken.isNotBlank()) ent.effectivePromoCallsRemaining(now) else persisted.promoRemaining,
                promoExpiresAtMs = if (ent.deviceToken.isNotBlank()) ent.promoExpiresAtMs else persisted.promoExpiresAtMs,
                revision = quotaRevision.incrementAndGet(),
            )
        } else {
            SharedAiQuotaSnapshot(
                actorKey = actorKey,
                status = SharedAiQuotaStatus.UNCONFIRMED,
                availableQuota = null,
                accountTotalQuota = accountTotal,
                promoRemaining = if (ent.deviceToken.isNotBlank()) ent.effectivePromoCallsRemaining(now) else 0,
                promoExpiresAtMs = if (ent.deviceToken.isNotBlank()) ent.promoExpiresAtMs else 0L,
                entitled = ent.isCurrentlyPro(now) || ent.isInternalTester || beta != null,
                remoteEnabled = true,
                entitlementSource = if (ent.deviceToken.isNotBlank()) ent.effectiveEntitlementSource(now) else "internal_test",
                verifiedAtMs = 0L,
                revision = quotaRevision.incrementAndGet(),
            )
        }
    }

    private fun currentSnapshotForActorLocked(
        ent: ProEntitlementRecord,
        beta: io.github.huleixin.tingyu.update.BetaAuthorizationRecord?,
        actorKey: String,
    ): SharedAiQuotaSnapshot {
        val current = sharedAiStateFlow.value
        return if (current.revision > 0L && current.actorKey == actorKey) current
        else buildHydratedSnapshot(ent, beta, actorKey)
    }

    private fun reconcileQuotaWithEntitlementLocked(ent: ProEntitlementRecord) {
        val now = System.currentTimeMillis()
        val beta = betaStore.loadAuthorization()?.takeIf { it.isCurrentlyValid(now) }
        val actorKey = resolveActorKey(ent, beta)
        val current = currentSnapshotForActorLocked(ent, beta, actorKey)
        val accountTotal = if (ent.deviceToken.isNotBlank()) ent.effectiveAiCallsRemaining(now) else current.accountTotalQuota
        val updated = current.copy(
            accountTotalQuota = accountTotal,
            promoRemaining = if (ent.deviceToken.isNotBlank()) ent.effectivePromoCallsRemaining(now) else current.promoRemaining,
            promoExpiresAtMs = if (ent.deviceToken.isNotBlank()) ent.promoExpiresAtMs else current.promoExpiresAtMs,
            availableQuota = current.availableQuota?.let { prevAvail ->
                if (ent.deviceToken.isNotBlank()) minOf(prevAvail, accountTotal) else prevAvail
            },
            revision = quotaRevision.incrementAndGet(),
        )
        publishQuotaSnapshot(updated, persist = updated.status == SharedAiQuotaStatus.READY)
    }

    private fun publishQuotaSnapshot(snapshot: SharedAiQuotaSnapshot, persist: Boolean) {
        if (persist && snapshot.actorKey.isNotBlank()) {
            store.saveSharedAiQuota(snapshot)
        }
        synchronized(quotaStateGuard) {
            sharedAiStateFlow.value = snapshot
            val legacyValue = when {
                snapshot.hasConfirmedQuota -> snapshot.availableQuota
                snapshot.status == SharedAiQuotaStatus.UNAVAILABLE -> 0
                else -> null
            }
            sharedAiRemaining.value = legacyValue
        }
        sharedAiSnapshotListeners.forEach { it(snapshot) }
        val legacyInt = when {
            snapshot.hasConfirmedQuota -> snapshot.availableQuota
            snapshot.status == SharedAiQuotaStatus.UNAVAILABLE -> 0
            else -> null
        }
        if (legacyInt != null) {
            sharedAiListeners.forEach { it(legacyInt) }
        }
    }

    // Older deployments do not expose the distinct Stage Pro field yet.
    // Reuse device-authenticated redemption history only when the user opens Stage Pro.
    suspend fun refreshLegacyStagePro(): Unit = withContext(Dispatchers.IO) {
        sharedAiLock.withLock {
            val local = store.loadEntitlement()
            if (local.deviceToken.isBlank()) return@withLock
            val status = postSigned("/api/pro/status", JSONObject(), entitlementOrigins)
            if (!status.optBoolean("ok")) return@withLock
            val statusEntitlement = status.optJSONObject("entitlement") ?: return@withLock
            val authoritative = statusEntitlement.has("stageProExpiresAt")
            persistServerEntitlement(status)
            val account = store.loadEntitlement()
            if (authoritative || account.accountId != local.accountId || account.deviceToken.isBlank()) return@withLock
            if (!account.isCurrentlyPro() || !account.isCurrentlyHifiPro()) {
                val next = account.copy(stageProExpiresAtMs = 0L)
                store.saveEntitlement(next)
                publishEntitlement(next)
                return@withLock
            }
            val receipts = mutableListOf<StageComboReceipt>()
            val seen = mutableSetOf<String>()
            var beforeAt = 0L
            var beforeId = ""
            repeat(20) {
                val params = JSONObject().apply {
                    if (beforeAt > 0L) put("beforeAt", beforeAt).put("beforeId", beforeId)
                }
                val page = postSigned("/api/pro/redemptions", params, entitlementOrigins)
                if (!page.optBoolean("ok")) return@withLock
                val rows = page.optJSONArray("receipts") ?: return@withLock
                for (index in 0 until rows.length()) {
                    val item = rows.optJSONObject(index) ?: continue
                    val id = item.optString("id")
                    if (id.isNotEmpty() && seen.add(id)) {
                        receipts += StageComboReceipt(item.optString("cardType"), item.optString("entitlementScope"),
                            item.optLong("redeemedAt"), item.optInt("durationDays", -1))
                    }
                }
                if (!page.optBoolean("hasMore")) {
                    val next = account.copy(stageProExpiresAtMs = stageComboExpiry(receipts))
                    store.saveEntitlement(next)
                    publishEntitlement(next)
                    return@withLock
                }
                val last = rows.optJSONObject(rows.length() - 1) ?: return@withLock
                val nextAt = last.optLong("redeemedAt")
                val nextId = last.optString("id")
                if (nextAt <= 0L || nextId.isBlank() || (nextAt == beforeAt && nextId == beforeId)) return@withLock
                beforeAt = nextAt
                beforeId = nextId
            }
        }
    }

    private fun inheritBetaRearQuality(res: JSONObject, baseUrls: List<String>) {
        if (res.optBoolean("rearQualityAuthoritative") || betaStore.loadAuthorization()?.isCurrentlyValid() != true) return
        val account = store.loadEntitlement()
        if (account.deviceToken.isBlank() || account.hasRearQuality()) return
        var cursorAt = 0L
        var cursorId = ""
        while (true) {
            val body = JSONObject()
            if (cursorAt > 0) body.put("beforeAt", cursorAt).put("beforeId", cursorId)
            val page = postSigned("/api/pro/redemptions", body, baseUrls)
            val receipts = page.optJSONArray("receipts") ?: return
            for (i in 0 until receipts.length()) {
                val receipt = receipts.optJSONObject(i) ?: continue
                if (!RearQualityHistory.qualifies(receipt.optString("cardType"), receipt.optString("entitlementScope"), receipt.optLong("redeemedAt"))) continue
                val granted = account.copy(rearQualitySource = "legacy_beta")
                store.saveEntitlement(granted)
                publishEntitlement(granted)
                res.put("entitlement", granted.toJson())
                return
            }
            if (!page.optBoolean("hasMore")) return
            val last = receipts.optJSONObject(receipts.length() - 1) ?: return
            val nextAt = last.optLong("redeemedAt")
            val nextId = last.optString("id")
            if (nextAt <= 0 || nextId.isBlank() || nextAt == cursorAt && nextId == cursorId) return
            cursorAt = nextAt
            cursorId = nextId
        }
    }

    private fun publishEntitlement(record: ProEntitlementRecord) {
        val changed = entitlementStateFlow.value.hasRearQuality() != record.hasRearQuality()
        entitlementStateFlow.value = record
        rearQualityHandler.removeCallbacks(expireRearQuality)
        if (record.hasRearQuality() && record.rearQualityExpiresAtMs > 0L) {
            rearQualityHandler.postDelayed(expireRearQuality, (record.rearQualityExpiresAtMs - System.currentTimeMillis()).coerceAtLeast(1L))
        }
        rearQualityHandler.removeCallbacks(expireUnifiedPro)
        val grant = record.unifiedProGrant
        if (grant != null && grant.fresh(System.currentTimeMillis())) {
            val now = System.currentTimeMillis()
            val next = if (record.hasUnifiedPro(now)) grant.nextDeadline() else grant.verifiedAtMs + UnifiedProGrant.MAX_OFFLINE_MS
            rearQualityHandler.postDelayed(expireUnifiedPro, (next-now).coerceAtLeast(1L))
        }
        rearQualityHandler.removeCallbacks(expireStagePro)
        if (record.hasStagePro() && record.stageProExpiresAtMs > 0L) {
            rearQualityHandler.postDelayed(expireStagePro, (record.stageProExpiresAtMs - System.currentTimeMillis()).coerceAtLeast(1L))
        }
        if (changed) io.github.huleixin.tingyu.RearLyricsState.qualityAccessChanged()
    }

    private fun persistServerEntitlement(res: JSONObject) {
        val ent = res.optJSONObject("entitlement") ?: return
        val existing = store.loadEntitlement()
        val accountId = ent.optString("accountId", existing.accountId)
        val nextToken = res.optString("deviceToken", "").ifBlank {
            existing.deviceToken.takeIf { accountId == existing.accountId }.orEmpty()
        }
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
        val rearSource = if (ent.has("rearQualitySource")) {
            res.put("rearQualityAuthoritative", true)
            ent.optString("rearQualitySource")
        } else if (accountId == existing.accountId) existing.rearQualitySource else ""
        val nextRecoveryRevision = if (ent.has("recoveryRevision") || res.has("recoveryRevision"))
            ent.optLong("recoveryRevision", res.optLong("recoveryRevision", 0L))
            else if (accountId == existing.accountId) existing.recoveryRevision else 0L
        val grant = if (accountId.isBlank() || nextToken.isBlank()) null
            else if (ent.has("unifiedProGrant"))
                UnifiedProGrant.read(ent.optJSONObject("unifiedProGrant"), System.currentTimeMillis())
            else if (accountId == existing.accountId && nextToken == existing.deviceToken &&
                nextRecoveryRevision == existing.recoveryRevision && ent.optBoolean("isPro") && hifiActive)
                existing.unifiedProGrant
            else null
        val record = ProEntitlementRecord(
            accountId = accountId,
            unifiedProGrant = grant,
            stageProExpiresAtMs = if (ent.has("stageProExpiresAt")) ent.optLong("stageProExpiresAt")
                else if (accountId == existing.accountId) existing.stageProExpiresAtMs else 0L,
            rearQualitySource = rearSource,
            rearQualityExpiresAtMs = if (ent.has("rearQualitySource")) ent.optLong("rearQualityExpiresAt")
                else if (accountId == existing.accountId) existing.rearQualityExpiresAtMs else 0L,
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
            recoveryRevision = nextRecoveryRevision,
            deviceBindingEnabled = if (res.has("bindingEnabled")) res.optBoolean("bindingEnabled") else existing.deviceBindingEnabled && nextToken == existing.deviceToken && nextRecoveryRevision == existing.recoveryRevision,
            convenienceRestored = if (res.has("autoRestored")) res.optBoolean("autoRestored") else existing.convenienceRestored && nextToken == existing.deviceToken,
            deviceBindingEligible = (res.opt("deviceBindingEligible") as? Boolean) ?: existing.deviceBindingEligible.takeIf { accountId == existing.accountId && nextToken == existing.deviceToken },
        )
        val issuedRecovery = res.optString("recoveryCode").takeIf { it.isNotBlank() }
        val saved = store.saveEntitlement(record, issuedRecovery, legacySeed = res.optBoolean("recoveryRevisionLegacySeed"))
        if (issuedRecovery != null) res.put("recoverySavedLocally", saved)
        publishEntitlement(record)
        res.put("entitlement", record.toJson())
    }

    private fun executeJsonRequest(req: Request): Pair<Int, JSONObject?> {
        val request = if (BetaShop.enabled) BetaShop.authorize(req, betaStore)
            ?: return 401 to JSONObject().put("ok", false).put("code", "beta_shop_auth_required")
                .put("message", "请先激活听屿内测资格")
        else req
        val client = if (BetaShop.enabled) shopHttpClient else if (req.url.encodedPath.startsWith("/api/pro/device-binding/")) bindingHttpClient else httpClient
        client.newCall(request).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val parsed = if (raw.isNotBlank()) runCatching { JSONObject(raw) }.getOrNull() else null
            return resp.code to parsed
        }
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
        var lastServerError: JSONObject? = null
        for (origin in baseUrls) {
            try {
                val builder = Request.Builder()
                    .url(origin.trimEnd('/') + path)
                    .selectEntitlementsVersion(origin)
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
                val (code, parsed) = executeJsonRequest(builder.build())
                if (parsed != null) {
                    if (code < 500) return parsed
                    lastServerError = parsed
                }
            } catch (_: Throwable) {
                // try next mirror
            }
        }
        return lastServerError ?: JSONObject().put("ok", false).put("code", "network_error").put("message", "网络不可用，已保留当前本地音效")
    }

    private fun postUnsigned(path: String, bodyJson: String, baseUrls: List<String>): JSONObject {
        var lastServerError: JSONObject? = null
        for (origin in baseUrls) {
            try {
                val req = Request.Builder()
                    .url(origin.trimEnd('/') + path)
                    .selectEntitlementsVersion(origin)
                    .post(bodyJson.toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                val (code, parsed) = executeJsonRequest(req)
                if (parsed != null) {
                    if (code < 500) return parsed
                    lastServerError = parsed
                }
            } catch (_: Throwable) {
                // try next mirror
            }
        }
        return lastServerError ?: JSONObject().put("ok", false).put("code", "network_error").put("message", "网络不可用，已保留当前本地音效")
    }

    private fun postSigned(path: String, bodyObj: JSONObject, baseUrls: List<String>): JSONObject {
        val record = store.loadEntitlement()
        if (record.deviceToken.isBlank()) {
            return JSONObject().put("ok", false).put("code", "pro_device_not_bound").put("message", "当前设备尚未激活 Pro 卡密")
        }
        val installId = store.getOrCreateProInstallId()
        val rawBody = JSONObject(bodyObj.toString()).put("installId", installId).toString()
        val bodySha = sha256Hex(rawBody)

        var lastServerError: JSONObject? = null
        for (origin in baseUrls) {
            try {
                val ts = System.currentTimeMillis()
                val nonce = UUID.randomUUID().toString().replace("-", "").take(20)
                val sig = store.signPopPayload("POST|$path|$installId|$ts|$nonce|$bodySha")
                val req = Request.Builder()
                    .url(origin.trimEnd('/') + path)
                    .selectEntitlementsVersion(origin)
                    .header("X-Pro-Token", record.deviceToken)
                    .header("X-Pro-Timestamp", ts.toString())
                    .header("X-Pro-Nonce", nonce)
                    .header("X-Pro-Signature", sig)
                    .post(rawBody.toRequestBody(JSON_MEDIA_TYPE))
                    .build()
                val (code, parsed) = executeJsonRequest(req)
                if (parsed != null) {
                    if (code < 500) return parsed
                    lastServerError = parsed
                }
            } catch (_: Throwable) {
                // try next mirror
            }
        }
        return lastServerError ?: JSONObject().put("ok", false).put("code", "network_error").put("message", "网络不可用，已保留当前本地音效")
    }

    private fun sha256Hex(value: String): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(value.toByteArray(StandardCharsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    private data class InFlightStatus(
        val epoch: Long,
        val urlsKey: String,
        val deferred: CompletableDeferred<JSONObject>,
    )

    companion object {
        @JvmStatic fun stageProEntitled() = entitlementStateFlow.value.hasStagePro()
        @JvmStatic fun rearQualityEntitled() = entitlementStateFlow.value.hasRearQuality()
        private val sharedAiLock = Mutex()
        // Accessed under sharedAiLock. A failed automatic refresh cannot enqueue repeated requests on every navigation.
        private var lastStatusAttemptOwner: Triple<String,String,String>? = null
        private var lastStatusAttemptAtMs = 0L
        private val paletteRequestLock = Mutex()
        private val quotaStateGuard = Any()
        private val inFlightGuard = Any()
        private var inFlightStatus: InFlightStatus? = null
        private val authEpoch = AtomicLong(0L)
        private val quotaRevision = AtomicLong(0L)
        private const val PALETTE_RETRY_TTL_MS = 86_400_000L
        private val paletteRetryCodes = setOf("network_error", "rate_limited", "request_failed")
        private val finalRedemptionCodes = setOf("card_invalid", "card_unavailable", "card_already_used", "card_disabled", "card_expired")
        private val sharedAiStateFlow = MutableStateFlow(SharedAiQuotaSnapshot())
        internal val sharedAiState: StateFlow<SharedAiQuotaSnapshot> = sharedAiStateFlow.asStateFlow()
        private val rearQualityHandler by lazy { android.os.Handler(android.os.Looper.getMainLooper()) }
        private val expireRearQuality = Runnable {
            val record = entitlementStateFlow.value
            if (record.rearQualityExpiresAtMs > 0L && !record.hasRearQuality()) {
                entitlementStateFlow.value = record.copy(rearQualitySource = "")
                io.github.huleixin.tingyu.RearLyricsState.qualityAccessChanged()
            }
        }
        private val expireUnifiedPro = object : Runnable {
            override fun run() {
                val record = entitlementStateFlow.value
                val grant = record.unifiedProGrant ?: return
                val now = System.currentTimeMillis()
                if (!record.hasUnifiedPro(now)) {
                    entitlementStateFlow.compareAndSet(record, record.copy(unifiedProGrantGeneration = record.unifiedProGrantGeneration + 1))
                    if (grant.fresh(now)) rearQualityHandler.postDelayed(this, (grant.verifiedAtMs + UnifiedProGrant.MAX_OFFLINE_MS - now).coerceAtLeast(1L))
                } else rearQualityHandler.postDelayed(this, (grant.nextDeadline() - now).coerceAtLeast(1L))
            }
        }
        private val expireStagePro = Runnable {
            val record = entitlementStateFlow.value
            if (record.stageProExpiresAtMs > 0L && !record.hasStagePro()) {
                entitlementStateFlow.compareAndSet(record, record.copy(stageProExpiresAtMs = 0L))
            }
        }
        private val entitlementStateFlow = MutableStateFlow(ProEntitlementRecord())
        internal val entitlementState: StateFlow<ProEntitlementRecord> = entitlementStateFlow.asStateFlow()
        internal val sharedAiRemaining = MutableStateFlow<Int?>(null)
        internal val sharedAiListeners = CopyOnWriteArraySet<(Int) -> Unit>()
        internal val sharedAiSnapshotListeners = CopyOnWriteArraySet<(SharedAiQuotaSnapshot) -> Unit>()
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}
