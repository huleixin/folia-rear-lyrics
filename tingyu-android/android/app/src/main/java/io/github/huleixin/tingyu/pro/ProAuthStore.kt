package io.github.huleixin.tingyu.pro

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import io.github.huleixin.tingyu.update.BetaAuthStore
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

// android/app/src/main/java/io/github/huleixin/tingyu/pro/ProAuthStore.kt
// 听屿音效 Pro 独立设备身份与权益本地存储（与 private_beta 完全隔离）：
// 1. 生成独立随机 pro_install_id 与 Android Keystore ECDSA-P256 密钥对（用于服务端 PoP 验签）。
// 2. 使用 AES-256-GCM 加密保存 Pro 设备令牌，绝不保存明文卡密。

/** A device-authenticated server grant, independent of tester identity and legacy individual rights. */
data class UnifiedProGrant(
    val active: Boolean,
    val lifetime: Boolean,
    val expiresAtMs: Long?,
    val source: String,
    val verifiedAtMs: Long,
) {
    fun fresh(now: Long): Boolean = verifiedAtMs > 0 && now >= verifiedAtMs &&
        now - verifiedAtMs < MAX_OFFLINE_MS

    fun grantsAccess(now: Long): Boolean = fresh(now) && active && source == "paid_full_pro" &&
        ((lifetime && expiresAtMs == null) || (!lifetime && expiresAtMs != null && expiresAtMs > now))

    fun nextDeadline(): Long = minOf(verifiedAtMs + MAX_OFFLINE_MS, expiresAtMs ?: Long.MAX_VALUE)

    fun toJson(): JSONObject = JSONObject().put("active", active).put("lifetime", lifetime)
        .put("expiresAtMs", expiresAtMs ?: JSONObject.NULL).put("source", source)
        .put("verifiedAtMs", verifiedAtMs)

    companion object {
        const val MAX_OFFLINE_MS = 72L * 60 * 60 * 1000
        fun read(obj: JSONObject?, verifiedAtMs: Long): UnifiedProGrant? {
            obj ?: return null
            val active = obj.opt("active") as? Boolean ?: return null
            val lifetime = obj.opt("lifetime") as? Boolean ?: return null
            if (!obj.has("expiresAtMs")) return null
            val expiry = if (obj.isNull("expiresAtMs")) null else (obj.opt("expiresAtMs") as? Number)?.toLong() ?: return null
            val source = obj.optString("source")
            if (active) {
                if (source != "paid_full_pro" || lifetime != (expiry == null) || (expiry != null && expiry <= 0L)) return null
            } else if (source != "none" || lifetime || expiry != null) return null
            if (verifiedAtMs <= 0L) return null
            return UnifiedProGrant(active, lifetime, expiry, source, verifiedAtMs)
        }
    }
}

data class ProEntitlementRecord(
    val accountId: String = "",
    val deviceToken: String = "",
    val tier: String = "free", // "free" | "pro"
    val isPro: Boolean = false,
    val isLifetime: Boolean = false,
    val proExpiresAtMs: Long = 0L,
    val aiCallsRemaining: Int = 0,
    val paidAiCallsRemaining: Int = 0,
    val promoAiCallsRemaining: Int = 0,
    val promoCampaignId: String = "",
    val promoExpiresAtMs: Long = 0L,
    val entitlementSource: String = "free", // "free" | "promo_trial" | "paid_pro" | "internal_test"
    val aiTokensRemaining: Int = 0,
    val maxDevices: Int = 2,
    val isInternalTester: Boolean = false,
    val workshopAccess: Boolean = false,
    val hifiProActive: Boolean = false,
    val hifiIsLifetime: Boolean = false,
    val hifiExpiresAtMs: Long = 0L,
    val hifiSource: String = "free", // "free" | "hifi_card" | "full_pro" | "internal_test"
    val lastVerifiedAtMs: Long = 0L,
    val rearQualitySource: String = "",
    val rearQualityExpiresAtMs: Long = 0L,
    val recoveryRevision: Long = 0L,
    val stageProExpiresAtMs: Long = 0L, // -1 permanent; 0 no grant
    val unifiedProGrant: UnifiedProGrant? = null,
    val unifiedProGrantGeneration: Long = 0L,
    val deviceBindingEnabled: Boolean = false,
    val convenienceRestored: Boolean = false,
    val deviceBindingEligible: Boolean? = null,
) {
    fun hasUnifiedPro(nowMs: Long = System.currentTimeMillis()): Boolean =
        accountId.isNotBlank() && deviceToken.isNotBlank() && unifiedProGrant?.grantsAccess(nowMs) == true

    fun unifiedProPending(now: Long = System.currentTimeMillis()): Boolean =
        accountId.isNotBlank() && deviceToken.isNotBlank() &&
            (unifiedProGrant == null || !unifiedProGrant.fresh(now))

    fun hasStagePro(nowMs: Long = System.currentTimeMillis()): Boolean =
        accountId.isNotBlank() && deviceToken.isNotBlank() &&
            (hasUnifiedPro(nowMs) || stageProExpiresAtMs == -1L || stageProExpiresAtMs > nowMs)

    fun hasRearQuality(now: Long = System.currentTimeMillis()): Boolean =
        accountId.isNotBlank() && deviceToken.isNotBlank() && rearQualitySource.isNotBlank() &&
            (rearQualityExpiresAtMs == 0L || rearQualityExpiresAtMs > now)

    fun hasPermanentRearQuality() = hasRearQuality() && rearQualityExpiresAtMs == 0L

    fun isCurrentlyPro(nowMs: Long = System.currentTimeMillis()): Boolean =
        isPro && tier == "pro" && (isLifetime || proExpiresAtMs == 0L || proExpiresAtMs > nowMs || promoExpiresAtMs > nowMs)

    fun isCurrentlyHifiPro(nowMs: Long = System.currentTimeMillis()): Boolean =
        isInternalTester || (hifiProActive && (hifiIsLifetime || hifiExpiresAtMs == 0L || hifiExpiresAtMs > nowMs))

    fun effectiveEntitlementScope(nowMs: Long = System.currentTimeMillis()): String {
        val sound = isCurrentlyPro(nowMs)
        val hifi = isCurrentlyHifiPro(nowMs)
        return when {
            sound && hifi -> "full_pro"
            hifi -> "hifi_pro"
            sound -> "sound_pro"
            else -> "free"
        }
    }

    fun effectiveHifiSource(nowMs: Long = System.currentTimeMillis()): String {
        if (isInternalTester) return "internal_test"
        if (!isCurrentlyHifiPro(nowMs)) return "free"
        return hifiSource.ifBlank { "hifi_card" }
    }

    fun effectivePromoCallsRemaining(nowMs: Long = System.currentTimeMillis()): Int =
        if (promoExpiresAtMs > nowMs) promoAiCallsRemaining.coerceAtLeast(0) else 0

    fun effectivePaidCallsRemaining(): Int =
        if (paidAiCallsRemaining > 0 || entitlementSource == "promo_trial") {
            paidAiCallsRemaining.coerceAtLeast(0)
        } else {
            (aiCallsRemaining - promoAiCallsRemaining).coerceAtLeast(0)
        }

    fun effectiveAiCallsRemaining(nowMs: Long = System.currentTimeMillis()): Int {
        if (promoCampaignId.isNotBlank() && promoExpiresAtMs > 0L && promoExpiresAtMs <= nowMs) {
            return effectivePaidCallsRemaining()
        }
        return aiCallsRemaining.coerceAtLeast(0)
    }

    fun effectiveEntitlementSource(nowMs: Long = System.currentTimeMillis()): String {
        if (isInternalTester) return "internal_test"
        if (!isCurrentlyPro(nowMs)) return "free"
        if (entitlementSource == "promo_trial" && promoExpiresAtMs <= nowMs) return "free"
        return entitlementSource.ifBlank { "paid_pro" }
    }

    fun toJson(nowMs: Long = System.currentTimeMillis()): JSONObject = JSONObject().apply {
        val active = isCurrentlyPro(nowMs)
        val src = effectiveEntitlementSource(nowMs)
        val hifiActive = isCurrentlyHifiPro(nowMs)
        val hifiSrc = effectiveHifiSource(nowMs)
        val scope = effectiveEntitlementScope(nowMs)
        put("accountId", accountId)
        unifiedProGrant?.takeIf { it.fresh(nowMs) }?.let {
            val currentGrant = if (hasUnifiedPro(nowMs)) it else UnifiedProGrant(false,false,null,"none",it.verifiedAtMs)
            put("unifiedProGrant", currentGrant.toJson())
        }
        put("tier", if (active) "pro" else "free")
        put("isPro", active)
        put("isLifetime", isLifetime)
        put("proExpiresAt", proExpiresAtMs)
        put("aiCallsRemaining", effectiveAiCallsRemaining(nowMs))
        put("paidAiCallsRemaining", effectivePaidCallsRemaining())
        put("promoAiCallsRemaining", effectivePromoCallsRemaining(nowMs))
        put("promoCampaignId", promoCampaignId)
        put("promoExpiresAt", promoExpiresAtMs)
        put("entitlementSource", src)
        put("aiTokensRemaining", aiTokensRemaining)
        put("maxDevices", maxDevices)
        put("isInternalTester", isInternalTester)
        put("workshopAccess", hasUnifiedPro(nowMs))
        put("stageProEntitled", hasStagePro(nowMs))
        put("stageProExpiresAt", stageProExpiresAtMs)
        put("rearQualityEntitled", hasRearQuality())
        put("rearQualitySource", rearQualitySource)
        put("rearQualityExpiresAt", rearQualityExpiresAtMs)
        put("hifiProActive", hifiActive)
        put("hifiIsLifetime", hifiIsLifetime || (hifiActive && hifiExpiresAtMs == 0L))
        put("hifiExpiresAt", hifiExpiresAtMs)
        put("hifiSource", hifiSrc)
        put("entitlementScope", scope)
        put("lastVerifiedAt", lastVerifiedAtMs)
        put("hasBoundDevice", deviceToken.isNotBlank())
        put("deviceBindingEnabled", deviceBindingEnabled)
        put("convenienceRestored", convenienceRestored)
    }
}

enum class SharedAiQuotaStatus {
    UNCONFIRMED,
    READY,
    STALE_SYNC_ERROR,
    UNAVAILABLE,
}

/** 唯一权威的 AI 通用权益额度快照（由 ProAuthManager 维护、ProAuthStore 持久化，供权益页/AI调音/AI配色共用）。 */
data class SharedAiQuotaSnapshot(
    val actorKey: String = "",
    val status: SharedAiQuotaStatus = SharedAiQuotaStatus.UNCONFIRMED,
    val availableQuota: Int? = null,
    val accountTotalQuota: Int = 0,
    val promoRemaining: Int = 0,
    val promoExpiresAtMs: Long = 0L,
    val dailyRemaining: Int? = null,
    val monthlyRemaining: Int? = null,
    val entitled: Boolean = false,
    val remoteEnabled: Boolean = false,
    val paletteSupported: Boolean = true,
    val entitlementSource: String = "free",
    val verifiedAtMs: Long = 0L,
    val syncError: String = "",
    val revision: Long = 0L,
) {
    val hasConfirmedQuota: Boolean
        get() = (status == SharedAiQuotaStatus.READY || status == SharedAiQuotaStatus.STALE_SYNC_ERROR) &&
            availableQuota != null && entitled && remoteEnabled

    fun toJson(): JSONObject = JSONObject().apply {
        put("actorKey", actorKey)
        put("status", status.name.lowercase(java.util.Locale.ROOT))
        put("hasConfirmedQuota", hasConfirmedQuota)
        if (availableQuota != null) {
            put("availableQuota", availableQuota)
            put("remainingQuota", availableQuota)
        }
        put("accountTotalQuota", accountTotalQuota)
        put("accountAiCallsRemaining", accountTotalQuota)
        put("promoAiCallsRemaining", promoRemaining)
        put("promoExpiresAt", promoExpiresAtMs)
        if (dailyRemaining != null) put("remainingDailyQuota", dailyRemaining)
        if (monthlyRemaining != null) put("remainingMonthlyQuota", monthlyRemaining)
        put("entitled", entitled)
        put("remoteEnabled", remoteEnabled)
        put("paletteSupported", paletteSupported)
        put("entitlementSource", entitlementSource)
        put("verifiedAt", verifiedAtMs)
        put("syncError", syncError)
        put("revision", revision)
    }
}

class ProAuthStore(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME + BetaShop.storageSuffix, Context.MODE_PRIVATE)
    private val betaStore = if (BetaShop.enabled) BetaAuthStore(context.applicationContext) else null
    private val popKeyAlias = KEYSTORE_EC_ALIAS + BetaShop.storageSuffix
    private val aesKeyAlias = KEYSTORE_AES_ALIAS + BetaShop.storageSuffix
    @Volatile private var cachedRawJson: String? = null
    @Volatile private var cachedEncToken: String? = null
    @Volatile private var cachedEntitlement: ProEntitlementRecord? = null

    @Synchronized
    fun getOrCreateProInstallId(): String {
        val existing = prefs.getString(KEY_PRO_INSTALL_ID, null)
        if (!existing.isNullOrBlank() && UUID_V4_REGEX.matches(existing)) {
            return existing
        }
        val generated = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_PRO_INSTALL_ID, generated).apply()
        return generated
    }

    @Synchronized
    fun getOrCreateDevicePublicKeySpki(requireKeystore: Boolean = false): String = getOrCreateEcKeyPair(!requireKeystore).spkiBase64

    @Synchronized fun hasKeystoreDeviceKey(): Boolean = runCatching {
        val ks=KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        ks.getKey(popKeyAlias,null) is PrivateKey && ks.getCertificate(popKeyAlias)!=null
    }.getOrDefault(false)

    @Synchronized
    fun signPopPayload(payload: String, requireKeystore: Boolean = false): String {
        val kp = getOrCreateEcKeyPair(!requireKeystore)
        val sig = Signature.getInstance("SHA256withECDSA")
        sig.initSign(kp.privateKey)
        sig.update(payload.toByteArray(StandardCharsets.UTF_8))
        return Base64.encodeToString(sig.sign(), Base64.NO_WRAP)
    }

    @Synchronized
    fun saveEntitlement(record: ProEntitlementRecord, issuedRecovery: String? = null, legacySeed: Boolean = false): Boolean {
        // A legacy revision seed starts tracking an unchanged server verifier; it is not a rotation.
        // Preserve a previously issued code only on the exact same authenticated account/device.
        val migratedRecovery = if (issuedRecovery.isNullOrBlank() && legacySeed && record.recoveryRevision == 1L) {
            val old = loadEntitlement()
            if (old.recoveryRevision == 0L && old.accountId == record.accountId && old.deviceToken.isNotBlank() &&
                old.deviceToken == record.deviceToken) loadSavedRecovery(old, requireExactRevision = true) else null
        } else null
        val recoveryToPersist = issuedRecovery?.takeIf { it.isNotBlank() } ?: migratedRecovery
        val obj = JSONObject().apply {
            put("accountId", record.accountId)
            put("tier", record.tier)
            put("isPro", record.isPro)
            put("isLifetime", record.isLifetime)
            put("proExpiresAtMs", record.proExpiresAtMs)
            put("aiCallsRemaining", record.aiCallsRemaining)
            put("paidAiCallsRemaining", record.paidAiCallsRemaining)
            put("promoAiCallsRemaining", record.promoAiCallsRemaining)
            put("promoCampaignId", record.promoCampaignId)
            put("promoExpiresAtMs", record.promoExpiresAtMs)
            put("entitlementSource", record.entitlementSource)
            put("aiTokensRemaining", record.aiTokensRemaining)
            put("maxDevices", record.maxDevices)
            put("isInternalTester", record.isInternalTester)
            put("workshopAccess", record.workshopAccess)
            put("stageProExpiresAt", record.stageProExpiresAtMs)
            put("rearQualitySource", record.rearQualitySource)
            put("rearQualityExpiresAt", record.rearQualityExpiresAtMs)
            put("hifiProActive", record.hifiProActive)
            put("hifiIsLifetime", record.hifiIsLifetime)
            put("hifiExpiresAtMs", record.hifiExpiresAtMs)
            put("hifiSource", record.hifiSource)
            put("lastVerifiedAtMs", record.lastVerifiedAtMs)
            put("recoveryRevision", record.recoveryRevision)
            put("deviceBindingEnabled", record.deviceBindingEnabled)
            put("convenienceRestored", record.convenienceRestored)
            record.deviceBindingEligible?.let { put("deviceBindingEligible",it) }
            if (record.accountId.isNotBlank() && record.deviceToken.isNotBlank()) {
                record.unifiedProGrant?.let { grant ->
                    val secured = JSONObject().put("accountId", record.accountId).put("deviceToken", record.deviceToken)
                        .put("recoveryRevision", record.recoveryRevision).put("grant", grant.toJson())
                    put("encUnifiedProGrant", encryptSecret(secured.toString()))
                }
            }
        }
        val rawObj = obj.toString()
        val encToken = if (record.deviceToken.isNotBlank()) encryptSecret(record.deviceToken) else ""
        cachedRawJson = rawObj
        cachedEncToken = encToken
        cachedEntitlement = record
        val previous = loadSavedRecovery(record)
        val editor = prefs.edit().putString(KEY_ENTITLEMENT_JSON, rawObj).putString(KEY_ENC_DEVICE_TOKEN, encToken)
        if (!recoveryToPersist.isNullOrBlank() && record.accountId.isNotBlank() && record.deviceToken.isNotBlank()) {
            // Recovery secrets are persisted only with real Android Keystore encryption, not the JVM fallback.
            val encrypted = runCatching {
                encryptSecret(JSONObject().put("accountId", record.accountId)
                    .put("revision", record.recoveryRevision).put("code", recoveryToPersist).toString(), allowFallback = false)
            }.getOrNull()
            if (encrypted != null) editor.putString(KEY_ENC_RECOVERY, encrypted) else editor.remove(KEY_ENC_RECOVERY)
            val committed = editor.commit()
            return committed && encrypted != null
        }
        if (previous == null) editor.remove(KEY_ENC_RECOVERY)
        editor.apply()
        return true
    }

    /** Only an issued code of the same bound account and known revision may be shown again. */
    @Synchronized
    fun loadSavedRecovery(record: ProEntitlementRecord = loadEntitlement(), requireExactRevision: Boolean = false): String? {
        if (record.accountId.isBlank() || record.deviceToken.isBlank()) return null
        val encoded = prefs.getString(KEY_ENC_RECOVERY, null) ?: return null
        val raw = decryptSecret(encoded, allowFallback = false) ?: return null
        return runCatching {
            val data = JSONObject(raw)
            val revision = data.optLong("revision")
            data.optString("code").takeIf { it.isNotBlank() && data.optString("accountId") == record.accountId &&
                (revision == record.recoveryRevision || (!requireExactRevision && record.recoveryRevision == 0L)) }
        }.getOrNull()
    }

    /** Observe server refresh/revocation without exposing the encrypted device token. */
    fun observeEntitlement(onChanged: () -> Unit): SharedPreferences.OnSharedPreferenceChangeListener {
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
            if (key == KEY_ENTITLEMENT_JSON || key == null) onChanged()
        }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        return listener
    }

    fun stopObservingEntitlement(listener: SharedPreferences.OnSharedPreferenceChangeListener) {
        prefs.unregisterOnSharedPreferenceChangeListener(listener)
    }

    @Synchronized
    fun loadEntitlement(): ProEntitlementRecord {
        if (betaStore != null && betaStore.loadAuthorization()?.isCurrentlyValid() != true) {
            return ProEntitlementRecord()
        }
        val rawJson = prefs.getString(KEY_ENTITLEMENT_JSON, null) ?: run {
            cachedRawJson = null
            cachedEncToken = null
            cachedEntitlement = null
            return ProEntitlementRecord()
        }
        val encTok = prefs.getString(KEY_ENC_DEVICE_TOKEN, null).orEmpty()
        cachedEntitlement?.let { cached ->
            if (rawJson == cachedRawJson && encTok == cachedEncToken) return cached
        }
        val token = if (encTok.isNotBlank()) decryptSecret(encTok).orEmpty() else ""
        return try {
            val obj = JSONObject(rawJson)
            // Restored backup metadata is not an authorization. Missing/unreadable Keystore token
            // fails closed for every persisted feature, without deleting the remote entitlement.
            if (obj.optString("accountId").isNotBlank() && token.isBlank()) return ProEntitlementRecord()
            ProEntitlementRecord(
                accountId = obj.optString("accountId", ""),
                deviceToken = token,
                tier = obj.optString("tier", "free"),
                isPro = obj.optBoolean("isPro", false),
                isLifetime = obj.optBoolean("isLifetime", false),
                proExpiresAtMs = obj.optLong("proExpiresAtMs", 0L),
                aiCallsRemaining = obj.optInt("aiCallsRemaining", 0),
                paidAiCallsRemaining = obj.optInt("paidAiCallsRemaining", 0),
                promoAiCallsRemaining = obj.optInt("promoAiCallsRemaining", 0),
                promoCampaignId = obj.optString("promoCampaignId", ""),
                promoExpiresAtMs = obj.optLong("promoExpiresAtMs", 0L),
                entitlementSource = obj.optString("entitlementSource", "free"),
                aiTokensRemaining = obj.optInt("aiTokensRemaining", 0),
                maxDevices = obj.optInt("maxDevices", 2),
                isInternalTester = obj.optBoolean("isInternalTester", false),
                workshopAccess = obj.optBoolean("workshopAccess", false),
                stageProExpiresAtMs = obj.optLong("stageProExpiresAt"),
                rearQualitySource = obj.optString("rearQualitySource"),
                rearQualityExpiresAtMs = obj.optLong("rearQualityExpiresAt"),
                hifiProActive = obj.optBoolean("hifiProActive", false),
                hifiIsLifetime = obj.optBoolean("hifiIsLifetime", false),
                hifiExpiresAtMs = obj.optLong("hifiExpiresAtMs", 0L),
                hifiSource = obj.optString("hifiSource", "free"),
                lastVerifiedAtMs = obj.optLong("lastVerifiedAtMs", 0L),
                recoveryRevision = obj.optLong("recoveryRevision", 0L),
                deviceBindingEnabled = obj.optBoolean("deviceBindingEnabled"),
                convenienceRestored = obj.optBoolean("convenienceRestored"),
                deviceBindingEligible = obj.opt("deviceBindingEligible") as? Boolean,
                unifiedProGrant = runCatching {
                    if (token.isBlank()) return@runCatching null
                    val secured = JSONObject(decryptSecret(obj.optString("encUnifiedProGrant")) ?: return@runCatching null)
                    if (secured.optString("accountId") != obj.optString("accountId") ||
                        secured.optString("deviceToken") != token ||
                        secured.optLong("recoveryRevision") != obj.optLong("recoveryRevision")) return@runCatching null
                    val grant = secured.optJSONObject("grant") ?: return@runCatching null
                    UnifiedProGrant.read(grant, grant.optLong("verifiedAtMs"))
                }.getOrNull(),
            ).also {
                cachedRawJson = rawJson
                cachedEncToken = encTok
                cachedEntitlement = it
            }
        } catch (_: Throwable) {
            ProEntitlementRecord()
        }
    }

    @Synchronized
    fun prepareDeviceRestore(): Pair<String, String>? {
        if (loadEntitlement().deviceToken.isNotBlank()) return null
        val previous = prefs.getString("device_restore_request", null)
        val installId = prefs.getString(KEY_PRO_INSTALL_ID, null)
        if (!previous.isNullOrBlank() && !installId.isNullOrBlank()) return installId to previous
        // A backup may have retained an old install ID but not its Keystore. Never overwrite that
        // slot by ID alone; use a new install ID with a new proof and the server's enrolled match.
        val fresh = if (prefs.contains(KEY_ENTITLEMENT_JSON) || installId.isNullOrBlank()) UUID.randomUUID().toString() else installId
        val request = UUID.randomUUID().toString()
        return if (prefs.edit().putString(KEY_PRO_INSTALL_ID,fresh).putString("device_restore_request",request).commit()) fresh to request else null
    }

    @Synchronized fun finishDeviceRestore() { prefs.edit().remove("device_restore_request").commit() }
    @Synchronized fun deviceBindingRequested(): Boolean = prefs.getBoolean("device_binding_requested", true)
    @Synchronized fun requestDeviceBinding(value: Boolean) { prefs.edit().putBoolean("device_binding_requested",value).remove("device_binding_attempt_at").commit() }
    @Synchronized fun shouldAttemptBinding(now: Long, force: Boolean = false): Boolean =
        deviceBindingRequested() && (force || !prefs.contains("device_binding_attempt_at") ||
            now - prefs.getLong("device_binding_attempt_at", 0L) !in 0L until 30_000L)
    @Synchronized fun markBindingAttempt(now: Long) { prefs.edit().putLong("device_binding_attempt_at",now).apply() }
    @Synchronized fun beginAutomaticRestore(now: Long = System.currentTimeMillis()): Boolean {
        if (loadEntitlement().deviceToken.isNotBlank()) return false
        val attempts=prefs.getInt("device_restore_attempt_count",0)
        if (prefs.getBoolean("device_restore_attempted",false) &&
            (!prefs.getBoolean("device_restore_pending",false) || attempts>=2 || now-prefs.getLong("device_restore_last",0L)<15000)) return false
        return prefs.edit().putBoolean("device_restore_attempted",true).putInt("device_restore_attempt_count",attempts+1)
            .putLong("device_restore_last",now).putBoolean("device_restore_pending",false).commit()
    }
    @Synchronized fun markAutomaticRestoreOutcome(networkFailure: Boolean) { prefs.edit().putBoolean("device_restore_pending",networkFailure).apply() }
    @Synchronized fun isAutomaticRestorePending(): Boolean = prefs.getBoolean("device_restore_pending",false)


    @Synchronized
    fun clearDeviceBinding() {
        cachedRawJson = null
        cachedEncToken = null
        cachedEntitlement = null
        prefs.edit().remove(KEY_ENTITLEMENT_JSON).remove(KEY_ENC_DEVICE_TOKEN).remove(KEY_ENC_RECOVERY).remove("device_restore_request").putBoolean("device_binding_requested",false).putBoolean("device_restore_attempted",true).putBoolean("device_restore_pending",false).apply()
    }

    @Synchronized
    fun saveSharedAiQuota(snapshot: SharedAiQuotaSnapshot) {
        val statusToStore = when (snapshot.status) {
            SharedAiQuotaStatus.STALE_SYNC_ERROR -> SharedAiQuotaStatus.READY
            else -> snapshot.status
        }
        val obj = JSONObject().apply {
            put("actorKey", snapshot.actorKey)
            put("status", statusToStore.name)
            if (snapshot.availableQuota != null) put("availableQuota", snapshot.availableQuota)
            put("accountTotalQuota", snapshot.accountTotalQuota)
            put("promoRemaining", snapshot.promoRemaining)
            put("promoExpiresAtMs", snapshot.promoExpiresAtMs)
            if (snapshot.dailyRemaining != null) put("dailyRemaining", snapshot.dailyRemaining)
            if (snapshot.monthlyRemaining != null) put("monthlyRemaining", snapshot.monthlyRemaining)
            put("entitled", snapshot.entitled)
            put("remoteEnabled", snapshot.remoteEnabled)
            put("paletteSupported", snapshot.paletteSupported)
            put("entitlementSource", snapshot.entitlementSource)
            put("verifiedAtMs", snapshot.verifiedAtMs)
            put("revision", snapshot.revision)
        }
        prefs.edit().putString(KEY_SHARED_AI_QUOTA_JSON, obj.toString()).apply()
    }

    @Synchronized
    fun loadSharedAiQuota(): SharedAiQuotaSnapshot? {
        val raw = prefs.getString(KEY_SHARED_AI_QUOTA_JSON, null) ?: return null
        return try {
            val obj = JSONObject(raw)
            val status = runCatching {
                SharedAiQuotaStatus.valueOf(obj.optString("status", SharedAiQuotaStatus.UNCONFIRMED.name))
            }.getOrDefault(SharedAiQuotaStatus.UNCONFIRMED)
            SharedAiQuotaSnapshot(
                actorKey = obj.optString("actorKey", ""),
                status = status,
                availableQuota = if (obj.has("availableQuota")) obj.optInt("availableQuota").coerceAtLeast(0) else null,
                accountTotalQuota = obj.optInt("accountTotalQuota", 0).coerceAtLeast(0),
                promoRemaining = obj.optInt("promoRemaining", 0).coerceAtLeast(0),
                promoExpiresAtMs = obj.optLong("promoExpiresAtMs", 0L),
                dailyRemaining = if (obj.has("dailyRemaining")) obj.optInt("dailyRemaining").coerceAtLeast(0) else null,
                monthlyRemaining = if (obj.has("monthlyRemaining")) obj.optInt("monthlyRemaining").coerceAtLeast(0) else null,
                entitled = obj.optBoolean("entitled", false),
                remoteEnabled = obj.optBoolean("remoteEnabled", false),
                paletteSupported = obj.optBoolean("paletteSupported", true),
                entitlementSource = obj.optString("entitlementSource", "free"),
                verifiedAtMs = obj.optLong("verifiedAtMs", 0L),
                syncError = "",
                revision = obj.optLong("revision", 0L),
            )
        } catch (_: Throwable) {
            null
        }
    }

    @Synchronized
    fun clearSharedAiQuota() {
        prefs.edit().remove(KEY_SHARED_AI_QUOTA_JSON).apply()
    }

    private data class EcKeyMaterial(val privateKey: PrivateKey, val spkiBase64: String)

    private fun getOrCreateEcKeyPair(allowFallback: Boolean = true): EcKeyMaterial {
        try {
            val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val existingPriv = ks.getKey(popKeyAlias, null) as? PrivateKey
            val existingCert = ks.getCertificate(popKeyAlias)
            if (existingPriv != null && existingCert != null) {
                return EcKeyMaterial(existingPriv, Base64.encodeToString(existingCert.publicKey.encoded, Base64.NO_WRAP))
            }
            val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, ANDROID_KEYSTORE)
            val spec = KeyGenParameterSpec.Builder(popKeyAlias, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .build()
            kpg.initialize(spec)
            val kp: KeyPair = kpg.generateKeyPair()
            return EcKeyMaterial(kp.private, Base64.encodeToString(kp.public.encoded, Base64.NO_WRAP))
        } catch (failure: Throwable) {
            if (!allowFallback) throw failure
            // JVM 单元测试降级路径（无 AndroidKeyStore）
            val savedPriv = prefs.getString(KEY_FALLBACK_EC_PRIV, null)
            val savedPub = prefs.getString(KEY_FALLBACK_EC_PUB, null)
            if (!savedPriv.isNullOrBlank() && !savedPub.isNullOrBlank()) {
                val kf = KeyFactory.getInstance("EC")
                val priv = kf.generatePrivate(PKCS8EncodedKeySpec(Base64.decode(savedPriv, Base64.NO_WRAP)))
                return EcKeyMaterial(priv, savedPub)
            }
            val gen = KeyPairGenerator.getInstance("EC")
            gen.initialize(ECGenParameterSpec("secp256r1"))
            val kp = gen.generateKeyPair()
            val pubB64 = Base64.encodeToString(kp.public.encoded, Base64.NO_WRAP)
            val privB64 = Base64.encodeToString(kp.private.encoded, Base64.NO_WRAP)
            prefs.edit().putString(KEY_FALLBACK_EC_PUB, pubB64).putString(KEY_FALLBACK_EC_PRIV, privB64).apply()
            return EcKeyMaterial(kp.private, pubB64)
        }
    }

    private fun getOrCreateAesKey(allowFallback: Boolean = true): SecretKey {
        return try {
            val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val existing = ks.getKey(aesKeyAlias, null) as? SecretKey
            if (existing != null) return existing
            val kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
            kg.init(
                KeyGenParameterSpec.Builder(aesKeyAlias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build(),
            )
            kg.generateKey()
        } catch (failure: Throwable) {
            if (!allowFallback) throw failure
            val saved = prefs.getString(KEY_FALLBACK_AES, null)
            if (!saved.isNullOrBlank()) {
                return javax.crypto.spec.SecretKeySpec(Base64.decode(saved, Base64.NO_WRAP), "AES")
            }
            val kg = KeyGenerator.getInstance("AES")
            kg.init(256)
            val sk = kg.generateKey()
            prefs.edit().putString(KEY_FALLBACK_AES, Base64.encodeToString(sk.encoded, Base64.NO_WRAP)).apply()
            sk
        }
    }

    private fun encryptSecret(plain: String, allowFallback: Boolean = true): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateAesKey(allowFallback))
        val iv = cipher.iv
        val ct = cipher.doFinal(plain.toByteArray(StandardCharsets.UTF_8))
        return Base64.encodeToString(iv, Base64.NO_WRAP) + "." + Base64.encodeToString(ct, Base64.NO_WRAP)
    }

    private fun decryptSecret(encoded: String, allowFallback: Boolean = true): String? = try {
        val parts = encoded.split(".")
        if (parts.size != 2) null
        else {
            val iv = Base64.decode(parts[0], Base64.NO_WRAP)
            val ct = Base64.decode(parts[1], Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateAesKey(allowFallback), GCMParameterSpec(128, iv))
            String(cipher.doFinal(ct), StandardCharsets.UTF_8)
        }
    } catch (_: Throwable) {
        null
    }

    companion object {
        private const val PREFS_NAME = "tingyu_pro_entitlement_v1"
        private const val KEY_PRO_INSTALL_ID = "pro_install_id"
        private const val KEY_ENTITLEMENT_JSON = "entitlement_json"
        private const val KEY_ENC_DEVICE_TOKEN = "enc_device_token"
        private const val KEY_ENC_RECOVERY = "enc_recovery_code"
        private const val KEY_SHARED_AI_QUOTA_JSON = "shared_ai_quota_json"
        private const val KEY_FALLBACK_EC_PRIV = "fallback_ec_priv"
        private const val KEY_FALLBACK_EC_PUB = "fallback_ec_pub"
        private const val KEY_FALLBACK_AES = "fallback_aes"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEYSTORE_EC_ALIAS = "tingyu_pro_pop_ecdsa_v1"
        private const val KEYSTORE_AES_ALIAS = "tingyu_pro_aes_v1"
        private val UUID_V4_REGEX = Regex("^[0-9a-fA-F-]{36}$")
    }
}
